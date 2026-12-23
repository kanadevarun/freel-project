package carrier_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
)

// Sample Swagger response payload for MSC Reporting API v1.0
const sampleMSCReportingResponseJSON = `{
  "data": [
    {
      "ApiName": "TrackAndTrace",
      "ClientId": "911dca70-5235-4696-88ea-20229686fb4d",
      "Caller": "MSC-Postman_NATIVE",
      "TotalCount": "79",
      "SuccessCount": "79",
      "PercentageOfSuccess": "100",
      "FailedRequestsCount": "0",
      "PercentageOfError": "0"
    },
    {
      "ApiName": "MSCRoutingSailings",
      "ClientId": "911dca70-5235-4696-88ea-20229686fb4d",
      "Caller": "MSC-Postman_NATIVE",
      "TotalCount": "33",
      "SuccessCount": "0",
      "PercentageOfSuccess": "0",
      "FailedRequestsCount": "33",
      "PercentageOfError": "100"
    }
  ]
}`

const sampleMSCReportingEmptyJSON = `{"data": []}`

const sampleMSCReportingErrorJSON = `{
  "httpMethod": "GET",
  "requestUri": "/report/Today",
  "errors": [
    {
      "reason": "INVALID_SUBSCRIPTION_KEY",
      "message": "The provided subscription key has expired or is invalid."
    }
  ],
  "statusCode": 401,
  "statusCodeText": "Unauthorized",
  "errorDateTime": "2026-11-04T10:00:00Z"
}`

func TestMscAdapter_GetConsumptionReport_CustomDateRange_Success(t *testing.T) {
	var requestedPath, requestedKey string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestedPath = r.URL.RequestURI()
		requestedKey = r.Header.Get("Ocp-Apim-Subscription-Key")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "test-sub-key-12345",
	}

	filter := domain.ConsumptionFilter{
		Carrier:   "MSC",
		Period:    domain.PeriodCustom,
		StartDate: "2021-04-07",
		EndDate:   "2021-04-20",
	}

	report, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.NoError(t, err)
	require.NotNil(t, report)

	assert.Equal(t, "/report?EndDate=2021-04-20&StartDate=2021-04-07", requestedPath)
	assert.Equal(t, "test-sub-key-12345", requestedKey)

	assert.Equal(t, "MSC", report.CarrierCode)
	assert.Equal(t, domain.SourceProviderReported, report.ReportingSource)
	assert.Equal(t, domain.PeriodCustom, report.Period)
	assert.Equal(t, int64(112), report.TotalRequests) // 79 + 33
	assert.Equal(t, int64(79), report.SuccessfulRequests)
	assert.Equal(t, int64(33), report.FailedRequests)
	assert.Equal(t, 70.54, report.SuccessPercentage) // (79/112)*100
	assert.Equal(t, 29.46, report.ErrorPercentage)   // (33/112)*100

	require.Len(t, report.Endpoints, 2)
	assert.Equal(t, "TrackAndTrace", report.Endpoints[0].APIName)
	assert.Equal(t, int64(79), report.Endpoints[0].TotalCount)
	assert.Equal(t, int64(79), report.Endpoints[0].SuccessCount)
	assert.Equal(t, int64(0), report.Endpoints[0].FailedCount)
	assert.Equal(t, 100.0, report.Endpoints[0].SuccessPercentage)
	assert.Equal(t, "MSC-Postman_NATIVE", report.Endpoints[0].Caller)
	assert.Equal(t, "911dca70-5235-4696-88ea-20229686fb4d", report.Endpoints[0].ClientID)

	assert.Equal(t, "MSCRoutingSailings", report.Endpoints[1].APIName)
	assert.Equal(t, int64(33), report.Endpoints[1].TotalCount)
	assert.Equal(t, int64(0), report.Endpoints[1].SuccessCount)
	assert.Equal(t, int64(33), report.Endpoints[1].FailedCount)
	assert.Equal(t, 0.0, report.Endpoints[1].SuccessPercentage)
	assert.Equal(t, 100.0, report.Endpoints[1].ErrorPercentage)
}

func TestMscAdapter_GetConsumptionReport_PredefinedPeriods(t *testing.T) {
	testCases := []struct {
		period       domain.ConsumptionPeriod
		expectedPath string
	}{
		{domain.PeriodToday, "/report/1"},
		{domain.PeriodYesterday, "/report/2"},
		{domain.PeriodCurrentWeek, "/report/3"},
		{domain.PeriodLastWeek, "/report/4"},
		{domain.PeriodCurrentMonth, "/report/5"},
		{domain.PeriodLastMonth, "/report/6"},
	}

	for _, tc := range testCases {
		t.Run(string(tc.period), func(t *testing.T) {
			var requestedPath string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requestedPath = r.URL.Path
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "test-key",
			}

			filter := domain.ConsumptionFilter{
				Carrier: "MSC",
				Period:  tc.period,
			}

			report, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
			require.NoError(t, err)
			require.NotNil(t, report)
			assert.Equal(t, tc.expectedPath, requestedPath)
			assert.Equal(t, tc.period, report.Period)
		})
	}
}

func TestMscAdapter_GetConsumptionReport_EmptyResponse(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingEmptyJSON))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{
		Carrier: "MSC",
		Period:  domain.PeriodToday,
	}

	report, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.NoError(t, err)
	require.NotNil(t, report)
	assert.Equal(t, int64(0), report.TotalRequests)
	assert.Equal(t, int64(0), report.SuccessfulRequests)
	assert.Equal(t, int64(0), report.FailedRequests)
	assert.Equal(t, 0.0, report.SuccessPercentage)
	assert.Equal(t, 0.0, report.ErrorPercentage)
	assert.Empty(t, report.Endpoints)
}

func TestMscAdapter_GetConsumptionReport_MissingOptionalFields(t *testing.T) {
	payload := `{
		"data": [
			{
				"ApiName": "Referential",
				"TotalCount": "10",
				"SuccessCount": "10",
				"PercentageOfSuccess": "100",
				"FailedRequestsCount": "0",
				"PercentageOfError": "0"
			}
		]
	}`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(payload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	report, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.NoError(t, err)
	require.Len(t, report.Endpoints, 1)
	assert.Equal(t, "Referential", report.Endpoints[0].APIName)
	assert.Empty(t, report.Endpoints[0].Caller)
	assert.Empty(t, report.Endpoints[0].ClientID)
	assert.Equal(t, int64(10), report.Endpoints[0].TotalCount)
}

func TestMscAdapter_GetConsumptionReport_InvalidNumericStrings(t *testing.T) {
	payload := `{
		"data": [
			{
				"ApiName": "TrackAndTrace",
				"TotalCount": "NOT_A_NUMBER",
				"SuccessCount": "79",
				"FailedRequestsCount": "0"
			}
		]
	}`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(payload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Invalid numeric string")
}

func TestMscAdapter_GetConsumptionReport_MalformedJSON(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("INVALID_NON_JSON_CONTENT{{{"))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Failed to parse MSC Reporting JSON")
}

func TestMscAdapter_GetConsumptionReport_HTTP400BadRequest(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{
			"httpMethod": "GET",
			"requestUri": "/report",
			"errors": [{"reason": "INVALID_DATE", "message": "StartDate cannot be in the future"}],
			"statusCode": 400,
			"statusCodeText": "Bad Request"
		}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodCustom, StartDate: "2026-12-01", EndDate: "2026-12-10"}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, http.StatusBadRequest, intErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
	assert.Contains(t, intErr.UserMessage, "StartDate cannot be in the future")
}

func TestMscAdapter_GetConsumptionReport_HTTP401AuthenticationError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(sampleMSCReportingErrorJSON))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "expired-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, http.StatusUnauthorized, intErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeAuthFailed, intErr.ErrorCode)
}

func TestMscAdapter_GetConsumptionReport_HTTP403Forbidden(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"errors":[{"reason":"FORBIDDEN","message":"Subscription does not have access to reporting"}]}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, http.StatusForbidden, intErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeForbidden, intErr.ErrorCode)
}

func TestMscAdapter_GetConsumptionReport_HTTP404NotFound(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"message":"Endpoint not found"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, http.StatusNotFound, intErr.HTTPStatus)
}

func TestMscAdapter_GetConsumptionReport_HTTP500ServerError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"message":"Internal MSC Gateway Error"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey: "test-key",
	}

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(context.Background(), creds, domain.EnvSandbox, filter)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, http.StatusInternalServerError, intErr.HTTPStatus)
}

func TestMscAdapter_GetConsumptionReport_TimeoutAndConnectionFailure(t *testing.T) {
	// Point to dead listener
	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: "http://127.0.0.1:54321", // unused port
		APIKey: "test-key",
	}

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()

	filter := domain.ConsumptionFilter{Carrier: "MSC", Period: domain.PeriodToday}
	_, err := adapter.GetConsumptionReport(ctx, creds, domain.EnvSandbox, filter)
	require.Error(t, err)
}

func TestMscAdapter_SupportsProviderReporting(t *testing.T) {
	adapter := adapters.NewMscAdapter()
	assert.True(t, adapter.SupportsProviderReporting())
	assert.True(t, adapter.HasCapability(domain.CapReporting))
}
