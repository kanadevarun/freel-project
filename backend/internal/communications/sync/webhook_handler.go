package sync

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/freel/backend/internal/communications/repository"
)

// GraphNotificationItem represents an individual change notification event from Microsoft Graph.
type GraphNotificationItem struct {
	SubscriptionID                 string `json:"subscriptionId"`
	SubscriptionExpirationDateTime string `json:"subscriptionExpirationDateTime"`
	ClientState                    string `json:"clientState"`
	ChangeType                     string `json:"changeType"`
	Resource                       string `json:"resource"`
	TenantID                       string `json:"tenantId"`
	ResourceData                   struct {
		ID        string `json:"id"`
		ODataType string `json:"@odata.type"`
	} `json:"resourceData"`
}

// GraphNotificationPayload models the top-level payload dispatched by Microsoft Graph webhooks.
type GraphNotificationPayload struct {
	Value []GraphNotificationItem `json:"value"`
}

// WebhookHandler handles Microsoft Graph webhook lifecycle: validation tokens and change notifications.
type WebhookHandler struct {
	repo       repository.Repository
	subManager *SubscriptionManager
	worker     *SyncWorker
}

// NewWebhookHandler instantiates a new WebhookHandler.
func NewWebhookHandler(repo repository.Repository, subManager *SubscriptionManager, worker *SyncWorker) *WebhookHandler {
	return &WebhookHandler{
		repo:       repo,
		subManager: subManager,
		worker:     worker,
	}
}

// HandleMicrosoftWebhook serves GET/POST requests for validation handshakes and change events.
func (h *WebhookHandler) HandleMicrosoftWebhook(w http.ResponseWriter, r *http.Request) {
	// 1. Validation Token Handshake (Microsoft Graph Subscription Verification)
	// Graph sends ?validationToken=... to ensure the endpoint is live before finalizing subscriptions.
	validationToken := r.URL.Query().Get("validationToken")
	if validationToken != "" {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(validationToken))
		return
	}

	// 2. Reject non-POST requests for actual notifications
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Read and decode JSON notification body (limited to 1MB to prevent DOS)
	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 1024*1024))
	if err != nil {
		http.Error(w, "Failed to read request body", http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	var payload GraphNotificationPayload
	if err := json.Unmarshal(bodyBytes, &payload); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	// Process each change notification event
	ctx := r.Context()
	for _, item := range payload.Value {
		if strings.TrimSpace(item.SubscriptionID) == "" {
			continue
		}

		// Lookup subscription
		sub, err := h.repo.GetSubscriptionByProviderSubscriptionID(ctx, item.SubscriptionID)
		if err != nil || sub == nil {
			log.Printf("[COMM_WEBHOOK] Received notification for unknown subscription: %s", item.SubscriptionID)
			continue
		}

		// Security Check: Verify clientState against encrypted secret
		if !h.subManager.ValidateClientState(sub.ClientStateEncrypted, item.ClientState) {
			log.Printf("[COMM_WEBHOOK_SECURITY] Invalid clientState received for subscription %s; rejecting notification", item.SubscriptionID)
			continue
		}

		// Deduplication: Generate unique event identifier
		eventID := item.ResourceData.ID
		if strings.TrimSpace(eventID) == "" {
			hash := sha256.Sum256([]byte(fmt.Sprintf("%s:%s:%s", item.SubscriptionID, item.Resource, item.ChangeType)))
			eventID = hex.EncodeToString(hash[:16])
		}

		isNew, err := h.repo.RecordWebhookEvent(ctx, sub.OrgID, sub.AccountID, sub.ProviderSubscriptionID, eventID, item.ChangeType, item.Resource)
		if err != nil {
			log.Printf("[COMM_WEBHOOK] Error recording telemetry for event %s: %v", eventID, err)
			continue
		}

		if !isNew {
			// Duplicate notification already received and recorded; skip re-enqueue
			continue
		}

		// Enqueue delta synchronization for the target mailbox
		if h.worker != nil {
			h.worker.Enqueue(sub.AccountID, sub.OrgID, false)
		}

		_ = h.repo.MarkWebhookEventProcessed(ctx, sub.OrgID, sub.AccountID, sub.ProviderSubscriptionID, eventID, "PROCESSED", nil)
	}

	// Microsoft Graph requires immediate 202 Accepted response upon notification receipt
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	_, _ = w.Write([]byte(`{"status":"accepted"}`))
}

// PubSubPushNotification models a Google Cloud Pub/Sub push notification envelope for Gmail watch.
type PubSubPushNotification struct {
	Message struct {
		Data        string `json:"data"`
		MessageID   string `json:"messageId"`
		PublishTime string `json:"publishTime"`
	} `json:"message"`
	Subscription string `json:"subscription"`
}

// GmailWatchPayload is the base64-decoded data payload dispatched by Gmail.
type GmailWatchPayload struct {
	EmailAddress string `json:"emailAddress"`
	HistoryID    uint64 `json:"historyId"`
}

// HandleGmailWebhook handles Google Cloud Pub/Sub push notifications for Gmail mailbox updates.
func (h *WebhookHandler) HandleGmailWebhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Anyone could post here and start mailbox syncs. Pub/Sub now has to send
	// the shared token set up in its push address (?token=...).
	if !gmailWebhookAuthorized(r) {
		log.Printf("[COMM_GMAIL_WEBHOOK] Rejected push without a valid token from %s", r.RemoteAddr)
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 1024*1024))
	if err != nil {
		http.Error(w, "Failed to read body", http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	var pushMsg PubSubPushNotification
	if err := json.Unmarshal(bodyBytes, &pushMsg); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	if pushMsg.Message.Data == "" {
		// Acknowledge empty ping
		w.WriteHeader(http.StatusOK)
		return
	}

	decodedData, err := base64.StdEncoding.DecodeString(pushMsg.Message.Data)
	if err != nil {
		http.Error(w, "Failed to decode base64 data", http.StatusBadRequest)
		return
	}

	var watchData GmailWatchPayload
	if err := json.Unmarshal(decodedData, &watchData); err != nil {
		http.Error(w, "Invalid watch data payload", http.StatusBadRequest)
		return
	}

	if watchData.EmailAddress == "" {
		w.WriteHeader(http.StatusOK)
		return
	}

	// Lookup active account by email address across orgs
	account, err := h.repo.GetAccountByEmailGlobal(r.Context(), watchData.EmailAddress)
	if err != nil || account == nil {
		log.Printf("[COMM_GMAIL_WEBHOOK] Received push notification for unknown or inactive email: %s", watchData.EmailAddress)
		// Return 200 to acknowledge PubSub and avoid redelivery
		w.WriteHeader(http.StatusOK)
		return
	}

	// Enqueue incremental delta sync
	if h.worker != nil {
		h.worker.Enqueue(account.ID, account.OrgID, false)
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`{"status":"enqueued"}`))
}

// gmailWebhookAuthorized checks the token Pub/Sub sends in the push address
// (?token=...) against GMAIL_WEBHOOK_TOKEN. Without a token set, only
// development and test servers accept pushes.
func gmailWebhookAuthorized(r *http.Request) bool {
	want := strings.TrimSpace(os.Getenv("GMAIL_WEBHOOK_TOKEN"))
	if want == "" {
		return isDevOrTestEnv()
	}
	got := r.URL.Query().Get("token")
	if got == "" {
		got = r.Header.Get("X-Goog-Webhook-Token")
	}
	return subtle.ConstantTimeCompare([]byte(got), []byte(want)) == 1
}

func isDevOrTestEnv() bool {
	for _, k := range []string{"APP_ENV", "ENV", "ENVIRONMENT"} {
		switch strings.ToLower(strings.TrimSpace(os.Getenv(k))) {
		case "development", "dev", "local", "test", "testing":
			return true
		case "":
			continue
		default:
			return false
		}
	}
	return false
}
