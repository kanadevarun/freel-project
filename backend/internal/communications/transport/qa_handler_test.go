package transport_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/communications/transport"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHandler_QAResultsEndpoints(t *testing.T) {
	mockSvc := &mockService{}
	h := transport.NewCommunicationsHandler(mockSvc)

	r := chi.NewRouter()
	r.Route("/api/v1/communications", func(cr chi.Router) {
		h.RegisterRoutes(cr)
	})

	t.Run("GET /qa-results/summary returns metrics and blockers", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/communications/qa-results/summary", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                   `json:"success"`
			Data    map[string]interface{} `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)

		dataMap := resp.Data
		assert.Greater(t, int(dataMap["total_discovered"].(float64)), 0)
		assert.Greater(t, int(dataMap["total_passed"].(float64)), 0)
		assert.Equal(t, float64(0), dataMap["total_failed"].(float64))
		assert.Greater(t, int(dataMap["total_blocked"].(float64)), 0)

		// Check Release Blockers
		blockers, ok := dataMap["release_blockers"].([]interface{})
		require.True(t, ok)
		assert.GreaterOrEqual(t, len(blockers), 10)
	})

	t.Run("GET /qa-results returns tests with filtering and pagination", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/communications/qa-results?status=PASS&limit=10", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                   `json:"success"`
			Data    map[string]interface{} `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)

		dataMap := resp.Data
		tests, ok := dataMap["tests"].([]interface{})
		require.True(t, ok)
		assert.NotEmpty(t, tests)

		for _, item := range tests {
			tObj := item.(map[string]interface{})
			assert.Equal(t, "PASS", tObj["status"])
		}
	})

	t.Run("GET /qa-results search works correctly", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/communications/qa-results?search=TokenCipher", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                   `json:"success"`
			Data    map[string]interface{} `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)

		dataMap := resp.Data
		tests, ok := dataMap["tests"].([]interface{})
		require.True(t, ok)
		assert.NotEmpty(t, tests)
	})

	t.Run("GET /qa-results/runs returns historical execution logs", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/communications/qa-results/runs", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool          `json:"success"`
			Data    []interface{} `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)

		assert.GreaterOrEqual(t, len(resp.Data), 1)
	})
}
