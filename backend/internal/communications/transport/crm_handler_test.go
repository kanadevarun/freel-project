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

func TestHandler_CRMTask8Endpoints(t *testing.T) {
	mockSvc := &mockService{}
	router := setupRouter(mockSvc)

	t.Run("POST /threads/{threadId}/rfq-associations success", func(t *testing.T) {
		body, _ := json.Marshal(map[string]interface{}{
			"rfq_id":           301,
			"association_type": "MANUAL_LINK",
		})
		req, _ := http.NewRequest(http.MethodPost, "/threads/100/rfq-associations", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusCreated, rr.Code)

		var resp map[string]interface{}
		err := json.Unmarshal(rr.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp["success"].(bool))
	})

	t.Run("DELETE /threads/{threadId}/lead-associations/{leadId} success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodDelete, "/threads/100/lead-associations/104", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)
	})

	t.Run("DELETE /threads/{threadId}/customer-associations/{customerId} success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodDelete, "/threads/100/customer-associations/202", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)
	})

	t.Run("DELETE /threads/{threadId}/rfq-associations/{rfqId} success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodDelete, "/threads/100/rfq-associations/301", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)
	})

	t.Run("GET /crm/leads/{leadId}/threads success", func(t *testing.T) {
		mockSvc.threads = []domain.EmailThread{
			{ID: 100, Subject: "Rate query for Lead #104"},
		}
		req, _ := http.NewRequest(http.MethodGet, "/crm/leads/104/threads", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)

		var resp map[string]interface{}
		err := json.Unmarshal(rr.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp["success"].(bool))
	})

	t.Run("GET /crm/customers/{customerId}/threads success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, "/crm/customers/202/threads", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)
	})

	t.Run("GET /crm/rfqs/{rfqId}/threads success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, "/crm/rfqs/301/threads", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)
	})

	t.Run("GET /crm/search success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, "/crm/search?type=LEAD&q=Apex", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)

		var resp map[string]interface{}
		err := json.Unmarshal(rr.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp["success"].(bool))
	})

	t.Run("GET /accounts/{id}/threads/{threadId}/suggestions success", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, "/accounts/1/threads/100/suggestions", nil)
		rr := httptest.NewRecorder()

		router.ServeHTTP(rr, req)
		assert.Equal(t, http.StatusOK, rr.Code)

		var resp map[string]interface{}
		err := json.Unmarshal(rr.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp["success"].(bool))
	})
}

