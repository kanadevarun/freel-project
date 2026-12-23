package graph

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGraphClient_GetMe_Success(t *testing.T) {
	var receivedImmutableHeader string
	var receivedAuthHeader string

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedImmutableHeader = r.Header.Get(HeaderPrefer)
		receivedAuthHeader = r.Header.Get(HeaderAuthorization)

		assert.Equal(t, "/me", r.URL.Path)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"id": "azure-user-id-9988",
			"displayName": "Alex Morgan",
			"mail": "alex.morgan@freel-logistics.com",
			"userPrincipalName": "alex.morgan@freel-logistics.onmicrosoft.com"
		}`))
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	profile, err := client.GetMe(context.Background(), "mock-access-token")

	require.NoError(t, err)
	assert.Equal(t, HeaderImmutableID, receivedImmutableHeader)
	assert.Equal(t, "Bearer mock-access-token", receivedAuthHeader)
	assert.Equal(t, "azure-user-id-9988", profile.ID)
	assert.Equal(t, "Alex Morgan", profile.DisplayName)
	assert.Equal(t, "alex.morgan@freel-logistics.com", profile.EffectiveEmail())
}

func TestGraphClient_GetMe_FallbackToUPN(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"id": "azure-user-id-1122",
			"displayName": "Logistics Dispatcher",
			"mail": "",
			"userPrincipalName": "dispatch@freel-freight.com"
		}`))
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	profile, err := client.GetMe(context.Background(), "mock-token")

	require.NoError(t, err)
	assert.Equal(t, "dispatch@freel-freight.com", profile.EffectiveEmail())
}

func TestGraphClient_401Unauthorized(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{
			"error": {
				"code": "InvalidAuthenticationToken",
				"message": "Access token has expired or is invalid."
			}
		}`))
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	profile, err := client.GetMe(context.Background(), "expired-token")

	assert.Error(t, err)
	assert.ErrorIs(t, err, ErrGraphUnauthorized)
	assert.Nil(t, profile)
}

func TestGraphClient_429Throttling_WithRetry(t *testing.T) {
	var attempts int32

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&attempts, 1)
		if count == 1 {
			w.Header().Set(HeaderRetryAfter, "1")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error": {"code": "ActivityLimitReached", "message": "Throttled"}}`))
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id": "user-ok", "displayName": "Retry User", "mail": "retry@test.com"}`))
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	client.baseBackoff = 10 * time.Millisecond

	profile, err := client.GetMe(context.Background(), "token")
	require.NoError(t, err)
	assert.Equal(t, "retry@test.com", profile.EffectiveEmail())
	assert.Equal(t, int32(2), atomic.LoadInt32(&attempts))
}

func TestGraphClient_5xxServerError_WithBackoff(t *testing.T) {
	var attempts int32

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&attempts, 1)
		if count < 3 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id": "user-5xx", "displayName": "Recovered", "mail": "recovered@test.com"}`))
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	client.baseBackoff = 10 * time.Millisecond

	profile, err := client.GetMe(context.Background(), "token")
	require.NoError(t, err)
	assert.Equal(t, "recovered@test.com", profile.EffectiveEmail())
	assert.Equal(t, int32(3), atomic.LoadInt32(&attempts))
}

func TestGraphClient_GetMailFolders_Pagination(t *testing.T) {
	var reqCount int32
	var tsURL string

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&reqCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)

		if count == 1 {
			// Page 1 with nextLink
			_, _ = w.Write([]byte(fmt.Sprintf(`{
				"value": [
					{"id": "fld-1", "displayName": "Inbox", "wellKnownName": "inbox", "unreadItemCount": 3, "totalItemCount": 15},
					{"id": "fld-2", "displayName": "Sent Items", "wellKnownName": "sentitems", "unreadItemCount": 0, "totalItemCount": 42}
				],
				"@odata.nextLink": "%s/me/mailFolders?page=2"
			}`, tsURL)))
			return
		}

		// Page 2 (Final)
		_, _ = w.Write([]byte(`{
			"value": [
				{"id": "fld-3", "displayName": "Archive", "wellKnownName": "archive", "unreadItemCount": 0, "totalItemCount": 100},
				{"id": "fld-4", "displayName": "Custom Rates", "wellKnownName": "", "unreadItemCount": 1, "totalItemCount": 5}
			]
		}`))
	}))
	defer ts.Close()
	tsURL = ts.URL

	client := NewGraphClient(ts.URL, ts.Client())
	folders, err := client.GetMailFolders(context.Background(), "token")

	require.NoError(t, err)
	assert.Len(t, folders, 4)
	assert.Equal(t, int32(2), atomic.LoadInt32(&reqCount))

	// Verify normalization
	assert.Equal(t, domain.FolderTypeInbox, folders[0].NormalizeFolderType())
	assert.Equal(t, domain.FolderTypeSent, folders[1].NormalizeFolderType())
	assert.Equal(t, domain.FolderTypeArchive, folders[2].NormalizeFolderType())
	assert.Equal(t, domain.FolderTypeCustom, folders[3].NormalizeFolderType())
}

func TestGraphClient_GetMessages_And_Detail(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)

		if r.URL.Path == "/me/mailFolders/inbox/messages" {
			_, _ = w.Write([]byte(`{
				"value": [
					{
						"id": "msg-1",
						"conversationId": "conv-101",
						"subject": "Booking Confirmation: MSC ULYSSES",
						"bodyPreview": "Your booking MSCBK8849201 is confirmed.",
						"isRead": false,
						"hasAttachments": true,
						"receivedDateTime": "2026-11-09T10:00:00Z"
					}
				],
				"@odata.nextLink": "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$skiptoken=skip-token-99"
			}`))
			return
		}

		if r.URL.Path == "/me/messages/msg-1" {
			_, _ = w.Write([]byte(`{
				"id": "msg-1",
				"conversationId": "conv-101",
				"subject": "Booking Confirmation: MSC ULYSSES",
				"body": {
					"contentType": "html",
					"content": "<p>Your booking MSCBK8849201 is confirmed.</p>"
				},
				"from": {
					"emailAddress": {"name": "MSC Booking Desk", "address": "bookings@msc.com"}
				},
				"hasAttachments": true,
				"isRead": true
			}`))
			return
		}

		if r.URL.Path == "/me/messages/msg-1/attachments" {
			_, _ = w.Write([]byte(`{
				"value": [
					{
						"id": "att-1",
						"name": "Booking_MSCBK8849201.pdf",
						"contentType": "application/pdf",
						"size": 425600,
						"isInline": false
					}
				]
			}`))
			return
		}

		http.NotFound(w, r)
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())

	// 1. Get messages list
	messages, nextSkipToken, err := client.GetMessages(context.Background(), "inbox", 50, "", "token")
	require.NoError(t, err)
	assert.Len(t, messages, 1)
	assert.Equal(t, "skip-token-99", nextSkipToken)
	assert.Equal(t, "Booking Confirmation: MSC ULYSSES", messages[0].Subject)

	// 2. Get message detail
	detail, err := client.GetMessageDetail(context.Background(), "msg-1", "token")
	require.NoError(t, err)
	assert.Equal(t, "msg-1", detail.ID)
	assert.Equal(t, "html", detail.Body.ContentType)
	assert.Contains(t, detail.Body.Content, "MSCBK8849201")

	// 3. Get attachments
	attachments, err := client.GetMessageAttachments(context.Background(), "msg-1", "token")
	require.NoError(t, err)
	assert.Len(t, attachments, 1)
	assert.Equal(t, "Booking_MSCBK8849201.pdf", attachments[0].Name)
	assert.Equal(t, int64(425600), attachments[0].Size)
}

func TestGraphClient_ContextCancellation(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))
	defer ts.Close()

	client := NewGraphClient(ts.URL, ts.Client())
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	_, err := client.GetMe(ctx, "token")
	assert.Error(t, err)
	assert.ErrorIs(t, err, context.DeadlineExceeded)
}

