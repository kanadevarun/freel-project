package transport_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHandler_SendEmail(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	body := map[string]interface{}{
		"to": []map[string]string{
			{"name": "Client", "email": "client@example.com"},
		},
		"subject":   "Rate Confirmation",
		"body_html": "<p>Please sign attached.</p>",
	}
	bodyBytes, _ := json.Marshal(body)

	req := httptest.NewRequest("POST", "/accounts/1/send", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", "idemp-test-999")
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusAccepted, rec.Code)
	var resp struct {
		Success bool                          `json:"success"`
		Data    domain.EmailOutboundOperation `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, "idemp-test-999", resp.Data.IdempotencyKey)
	assert.Equal(t, domain.OpStatusSucceeded, resp.Data.Status)
}

func TestHandler_DraftLifecycle(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	// 1. Create Draft
	draftBody := map[string]interface{}{
		"subject":   "Pending Dispatch Proposal",
		"body_html": "<p>Draft notes</p>",
	}
	bodyBytes, _ := json.Marshal(draftBody)
	req := httptest.NewRequest("POST", "/accounts/1/drafts", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusCreated, rec.Code)

	// 2. List Drafts
	req = httptest.NewRequest("GET", "/accounts/1/drafts", nil)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 3. Get Draft Detail
	req = httptest.NewRequest("GET", "/accounts/1/drafts/10", nil)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 4. Update Draft
	req = httptest.NewRequest("PUT", "/accounts/1/drafts/10", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 5. Send Draft
	req = httptest.NewRequest("POST", "/accounts/1/drafts/10/send", nil)
	req.Header.Set("Idempotency-Key", "send-draft-key-1")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusAccepted, rec.Code)

	// 6. Delete Draft
	req = httptest.NewRequest("DELETE", "/accounts/1/drafts/10", nil)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
}

func TestHandler_ReplyAndForward(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	// Reply
	replyBody, _ := json.Marshal(map[string]interface{}{
		"comment": "<p>Acknowledged and approved.</p>",
	})
	req := httptest.NewRequest("POST", "/accounts/1/messages/50/reply", bytes.NewReader(replyBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusCreated, rec.Code)

	// Reply All
	req = httptest.NewRequest("POST", "/accounts/1/messages/50/reply-all", bytes.NewReader(replyBody))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusCreated, rec.Code)

	// Forward
	fwdBody, _ := json.Marshal(map[string]interface{}{
		"comment": "<p>FYI see below</p>",
		"to": []map[string]string{
			{"name": "Manager", "email": "manager@company.com"},
		},
	})
	req = httptest.NewRequest("POST", "/accounts/1/messages/50/forward", bytes.NewReader(fwdBody))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusCreated, rec.Code)
}

func TestHandler_DownloadAttachment(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/accounts/1/attachments/77/download", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "application/pdf", rec.Header().Get("Content-Type"))
	assert.Contains(t, rec.Header().Get("Content-Disposition"), "attachment; filename=\"test.pdf\"")
	assert.Equal(t, "dummy pdf content", rec.Body.String())
}

func TestHandler_GetOutboundOperation(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/accounts/1/operations/idemp-op-123", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool                          `json:"success"`
		Data    domain.EmailOutboundOperation `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.Equal(t, "idemp-op-123", resp.Data.IdempotencyKey)
}

func TestHandler_ThreadActionsAndFiltering(t *testing.T) {
	mockSvc := &mockService{
		threads: []domain.EmailThread{
			{ID: 10, Subject: "Rate Quote MSC", UnreadCount: 1, IsArchived: false, IsStarred: false},
		},
	}
	r := setupRouter(mockSvc)

	// 1. Filter Threads with search query
	req := httptest.NewRequest("GET", "/accounts/1/threads?q=MSC&unread=true&sort=date_desc", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 2. Archive Thread
	body, _ := json.Marshal(map[string]bool{"is_archived": true})
	req = httptest.NewRequest("POST", "/accounts/1/threads/10/archive", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 3. Star Thread
	body, _ = json.Marshal(map[string]bool{"is_starred": true})
	req = httptest.NewRequest("POST", "/accounts/1/threads/10/star", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	// 4. Mark Message Read
	body, _ = json.Marshal(map[string]bool{"is_read": true})
	req = httptest.NewRequest("POST", "/accounts/1/messages/50/read", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)
}
