package carrier_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestOneAdapter_Registry_And_Capabilities verifies adapter registration and strict capability enforcement.
func TestOneAdapter_Registry_And_Capabilities(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	require.NotNil(t, registry)

	// SCAC and Code resolution
	adapterBySCAC := registry.GetAdapterBySCAC("ONEY")
	require.NotNil(t, adapterBySCAC, "ONEY must be registered in the default registry")
	assert.Equal(t, "ONE", adapterBySCAC.ProviderCode())
	assert.Equal(t, "ONEY", adapterBySCAC.SCAC())

	adapterByCode, ok := registry.GetAdapter("ONE")
	require.True(t, ok, "ONE must be registered in the default registry")
	assert.Equal(t, adapterBySCAC, adapterByCode)

	// Capability Matrix: Track & Trace and Commercial Schedules
	caps := adapterBySCAC.SupportedCapabilities()
	assert.Contains(t, caps, domain.CapTracking)
	assert.Contains(t, caps, domain.CapCommercialSchedules)
	assert.True(t, adapterBySCAC.SupportsCapability(domain.CapTracking))
	assert.True(t, adapterBySCAC.SupportsCapability(domain.CapCommercialSchedules))
	assert.False(t, adapterBySCAC.SupportsCapability(domain.CapRates))
	assert.False(t, adapterBySCAC.SupportsCapability(domain.CapBooking))
	assert.False(t, adapterBySCAC.SupportsCapability(domain.CapDocuments))

	// Unsupported method calls return ErrCapabilityNotImplemented safely
	ctx := context.Background()
	dummyCreds := domain.DecryptedCredentials{APIKey: "k", ClientID: "c", ClientSecret: "s"}
	_, err := adapterBySCAC.GetRates(ctx, dummyCreds, domain.EnvSandbox, domain.RateRequest{})
	require.Error(t, err)
	assert.ErrorIs(t, err, adapters.ErrCapabilityNotImplemented)
	assert.Contains(t, err.Error(), "does not currently support RATES")

	_, err = adapterBySCAC.CreateBooking(ctx, dummyCreds, domain.EnvSandbox, domain.BookingRequest{})
	require.Error(t, err)
	assert.ErrorIs(t, err, adapters.ErrCapabilityNotImplemented)
	assert.Contains(t, err.Error(), "does not currently support BOOKING")
}

// TestOneAdapter_Tracking_Authentication_Headers verifies ONE's dual-header authentication:
// 1. Token negotiation with Basic Auth + apikey + query grant_type
// 2. Tracking request with Bearer token + apikey header
func TestOneAdapter_Tracking_Authentication_Headers(t *testing.T) {
	var tokenCalls int32
	var trackingCalls int32
	var capturedAuthToken string
	var capturedAPIKeyToken string
	var capturedAuthTracking string
	var capturedAPIKeyTracking string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			atomic.AddInt32(&tokenCalls, 1)
			capturedAuthToken = r.Header.Get("Authorization")
			capturedAPIKeyToken = r.Header.Get("apikey")

			assert.Equal(t, "client_credentials", r.URL.Query().Get("grant_type"))

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"access_token": "one-bearer-token-live-xyz",
				"token_type": "Bearer",
				"expires_in": "3599"
			}`))
			return
		}

		if r.URL.Path == "/v2/events" {
			atomic.AddInt32(&trackingCalls, 1)
			capturedAuthTracking = r.Header.Get("Authorization")
			capturedAPIKeyTracking = r.Header.Get("apikey")

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[]`))
			return
		}

		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "one-test-api-key-9988",
		ClientID:     "one-test-client-id-1122",
		ClientSecret: "one-test-client-secret-3344",
	}

	req := domain.TrackingRequest{
		ContainerNumber: "ONEY1234567",
	}

	res, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, res)

	assert.Equal(t, int32(1), atomic.LoadInt32(&tokenCalls))
	assert.Equal(t, int32(1), atomic.LoadInt32(&trackingCalls))

	// Verify Token negotiation headers
	expectedBasic := "Basic " + base64.StdEncoding.EncodeToString([]byte("one-test-client-id-1122:one-test-client-secret-3344"))
	assert.Equal(t, expectedBasic, capturedAuthToken)
	assert.Equal(t, "one-test-api-key-9988", capturedAPIKeyToken)

	// Verify Tracking operational request headers
	assert.Equal(t, "Bearer one-bearer-token-live-xyz", capturedAuthTracking)
	assert.Equal(t, "one-test-api-key-9988", capturedAPIKeyTracking)
}

// TestOneAdapter_Tracking_ReferenceFilters verifies mapping and validation of reference query parameters.
func TestOneAdapter_Tracking_ReferenceFilters(t *testing.T) {
	tests := []struct {
		name          string
		req           domain.TrackingRequest
		extraOptions  map[string]interface{}
		expectedQuery map[string]string
		expectError   bool
		errContains   string
	}{
		{
			name: "Container lookup (equipmentReference) takes priority per ONE recommendation",
			req: domain.TrackingRequest{
				ContainerNumber: "ONEY9988776",
				BookingNumber:   "BKG-IGNORED",
			},
			expectedQuery: map[string]string{
				"equipmentReference": "ONEY9988776",
				"limit":              "100",
			},
		},
		{
			name: "Booking reference lookup",
			req: domain.TrackingRequest{
				BookingNumber: "ONE-BKG-889900",
			},
			expectedQuery: map[string]string{
				"carrierBookingReference": "ONE-BKG-889900",
				"limit":                   "100",
			},
		},
		{
			name: "Transport document reference lookup (MBL)",
			req: domain.TrackingRequest{
				MBLNumber: "ONEYBL123456",
			},
			expectedQuery: map[string]string{
				"transportDocumentReference": "ONEYBL123456",
				"limit":                      "100",
			},
		},
		{
			name: "Optional eventType, sort, and custom limit",
			req: domain.TrackingRequest{
				ContainerNumber: "ONEY1111222",
			},
			extraOptions: map[string]interface{}{
				"event_type": "EQUIPMENT",
				"sort":       "eventDateTime:ASC",
				"limit":      "50",
			},
			expectedQuery: map[string]string{
				"equipmentReference": "ONEY1111222",
				"eventType":          "EQUIPMENT",
				"sort":               "eventDateTime:ASC",
				"limit":              "50",
			},
		},
		{
			name: "Empty request with no identifiers rejected safely",
			req: domain.TrackingRequest{
				CarrierSCAC: "ONEY",
			},
			expectError: true,
			errContains: "Tracking identifier required",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var capturedQuery url.Values

			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/v1/oauth/accesstoken" {
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write([]byte(`{"access_token": "dummy-token", "expires_in": "3600"}`))
					return
				}
				if r.URL.Path == "/v2/events" {
					capturedQuery = r.URL.Query()
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write([]byte(`[]`))
					return
				}
				http.NotFound(w, r)
			}))
			defer server.Close()

			mgr := token.NewTokenManager(server.Client())
			adapter := adapters.NewOneAdapterWithTokenManager(mgr)

			creds := domain.DecryptedCredentials{
				BaseURL:      server.URL,
				APIKey:       "key",
				ClientID:     "id",
				ClientSecret: "secret",
				ExtraOptions: tc.extraOptions,
			}

			res, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, tc.req)
			if tc.expectError {
				require.Error(t, err)
				assert.Contains(t, err.Error(), tc.errContains)
				assert.Nil(t, res)
			} else {
				require.NoError(t, err)
				require.NotNil(t, res)
				for k, v := range tc.expectedQuery {
					assert.Equal(t, v, capturedQuery.Get(k), "Query param %s mismatch", k)
				}
			}
		})
	}
}

// TestOneAdapter_Tracking_DCSA_Normalization verifies end-to-end normalization of ONE's DCSA Track & Trace v2.2 response.
func TestOneAdapter_Tracking_DCSA_Normalization(t *testing.T) {
	// Representative ONE Swagger response fixture with minute-precision timestamp and timezone offsets
	oneSwaggerFixture := `[
		{
			"eventID": "one-evt-001",
			"eventType": "EQUIPMENT",
			"eventDateTime": "2024-08-20 04:00",
			"eventClassifierCode": "ACT",
			"equipmentEventTypeCode": "GTIN",
			"equipmentReference": "ONEY9041285",
			"emptyIndicatorCode": "LADEN",
			"carrierBookingReference": "BKG-ONE-12345",
			"eventLocation": {
				"locationName": "Tokyo Container Terminal",
				"UNLocationCode": "JPTYO"
			}
		},
		{
			"eventID": "one-evt-002",
			"eventType": "EQUIPMENT",
			"eventDateTime": "2024-08-21 14:30",
			"eventClassifierCode": "ACT",
			"equipmentEventTypeCode": "LOAD",
			"equipmentReference": "ONEY9041285",
			"carrierBookingReference": "BKG-ONE-12345",
			"transportCall": {
				"carrierVoyageNumber": "2408W",
				"vessel": {
					"vesselName": "ONE APUS",
					"vesselIMONumber": "9806079"
				},
				"location": {
					"locationName": "Port of Tokyo",
					"UNLocationCode": "JPTYO"
				}
			}
		},
		{
			"eventID": "one-evt-003",
			"eventType": "TRANSPORT",
			"eventDateTime": "2024-08-22 08:00",
			"eventClassifierCode": "ACT",
			"transportEventTypeCode": "DEPA",
			"carrierBookingReference": "BKG-ONE-12345",
			"transportCall": {
				"carrierVoyageNumber": "2408W",
				"vessel": {
					"vesselName": "ONE APUS",
					"vesselIMONumber": "9806079"
				},
				"location": {
					"locationName": "Port of Tokyo",
					"UNLocationCode": "JPTYO"
				}
			}
		},
		{
			"eventID": "one-evt-004",
			"eventType": "EQUIPMENT",
			"eventDateTime": "2024-08-28T16:00:00+02:00",
			"eventClassifierCode": "EST",
			"equipmentEventTypeCode": "DISC",
			"equipmentReference": "ONEY9041285",
			"carrierBookingReference": "BKG-ONE-12345",
			"eventLocation": {
				"locationName": "Rotterdam World Gateway",
				"UNLocationCode": "NLRTM"
			}
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "token-norm", "expires_in": "3600"}`))
			return
		}
		if r.URL.Path == "/v2/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(oneSwaggerFixture))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "key",
		ClientID:     "id",
		ClientSecret: "secret",
	}

	req := domain.TrackingRequest{
		ContainerNumber: "ONEY9041285",
	}

	result, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, "ONEY", result.CarrierSCAC)
	assert.Equal(t, "ONEY9041285", result.ContainerNumber)
	assert.Equal(t, "DEPARTED", result.CurrentStatus)
	assert.Len(t, result.Events, 4)

	// Chronological order verification
	assert.Equal(t, "one-evt-001", result.Events[0].EventID)
	assert.Equal(t, "GATE_IN", result.Events[0].MilestoneCode)
	assert.Equal(t, "Tokyo Container Terminal", result.Events[0].Location)

	assert.Equal(t, "one-evt-002", result.Events[1].EventID)
	assert.Equal(t, "LOADED", result.Events[1].MilestoneCode)
	assert.Equal(t, "ONE APUS", result.Events[1].VesselName)
	assert.Equal(t, "2408W", result.Events[1].VoyageNumber)

	assert.Equal(t, "one-evt-003", result.Events[2].EventID)
	assert.Equal(t, "DEPARTED", result.Events[2].MilestoneCode)

	assert.Equal(t, "one-evt-004", result.Events[3].EventID)
	assert.Equal(t, "DISCHARGED", result.Events[3].MilestoneCode)
	assert.Equal(t, "EST", result.Events[3].EventClassifierCode)

	// Vessel and voyage details on events
	assert.Equal(t, "ONE APUS", result.Events[1].VesselName)
	assert.Equal(t, "2408W", result.Events[1].VoyageNumber)
	assert.Equal(t, "ONE APUS", result.Events[2].VesselName)
	assert.Equal(t, "2408W", result.Events[2].VoyageNumber)
	assert.NotNil(t, result.ActualDeparture)
	assert.NotNil(t, result.EstimatedArrival)
}

// TestOneAdapter_Tracking_401_Automatic_Refresh_And_Retry verifies:
// 1. First tracking call fails with 401 Unauthorized
// 2. Token is invalidated from cache
// 3. Fresh token is requested from token server
// 4. Exactly one retry is executed with the fresh token
// 5. Successful response is normalized and returned
func TestOneAdapter_Tracking_401_Automatic_Refresh_And_Retry(t *testing.T) {
	var tokenCalls int32
	var trackingCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			count := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": fmt.Sprintf("bearer-token-v%d", count),
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == "/v2/events" {
			count := atomic.AddInt32(&trackingCalls, 1)
			authHeader := r.Header.Get("Authorization")

			// First call arrives with expired token-v1 -> reject with 401
			if count == 1 {
				assert.Equal(t, "Bearer bearer-token-v1", authHeader)
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"message": "The access token has expired"}`))
				return
			}

			// Second retry arrives with refreshed token-v2 -> accept with 200
			assert.Equal(t, "Bearer bearer-token-v2", authHeader)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[
				{
					"eventID": "retried-evt-001",
					"eventType": "EQUIPMENT",
					"eventDateTime": "2024-08-20 04:00",
					"eventClassifierCode": "ACT",
					"equipmentEventTypeCode": "GTIN",
					"equipmentReference": "ONEY9988776"
				}
			]`))
			return
		}

		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "one-key",
		ClientID:     "one-client",
		ClientSecret: "one-secret",
	}

	req := domain.TrackingRequest{
		ContainerNumber: "ONEY9988776",
	}

	result, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, int32(2), atomic.LoadInt32(&tokenCalls), "Token must be negotiated twice (initial + refresh)")
	assert.Equal(t, int32(2), atomic.LoadInt32(&trackingCalls), "Tracking endpoint must be called twice (initial 401 + retry)")
	assert.Equal(t, "GATE_IN", result.CurrentStatus)
}

// TestOneAdapter_Tracking_401_Repeated_Failure verifies that when a 401 occurs again on retry,
// the adapter terminates immediately and returns ErrCodeAuthFailed without an infinite loop.
func TestOneAdapter_Tracking_401_Repeated_Failure(t *testing.T) {
	var tokenCalls int32
	var trackingCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			count := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": fmt.Sprintf("always-rejected-tok-%d", count),
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == "/v2/events" {
			atomic.AddInt32(&trackingCalls, 1)
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"message": "Access token rejected unconditionally"}`))
			return
		}

		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "one-key",
		ClientID:     "one-client",
		ClientSecret: "one-secret",
	}

	req := domain.TrackingRequest{
		ContainerNumber: "ONEY9988776",
	}

	result, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.Error(t, err)
	assert.Nil(t, result)

	// Must stop after 2 tracking calls and 2 token calls (initial + exactly 1 retry)
	assert.Equal(t, int32(2), atomic.LoadInt32(&tokenCalls))
	assert.Equal(t, int32(2), atomic.LoadInt32(&trackingCalls))

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, domain.ErrCodeAuthFailed, intErr.ErrorCode)
}

// TestOneAdapter_Tracking_Error_Statuses verifies mapping of HTTP errors and secret redaction.
func TestOneAdapter_Tracking_Error_Statuses(t *testing.T) {
	secretToProtect := "super-confidential-one-secret-xyz"
	apiKeyToProtect := "ultra-secret-one-api-key-123"

	tests := []struct {
		status          int
		expectedCode    string
		expectedRetry   bool
		expectedMessage string
	}{
		{
			status:          http.StatusBadRequest,
			expectedCode:    domain.ErrCodeInvalidRequest,
			expectedRetry:   false,
			expectedMessage: "ONE API rejected tracking request as invalid (400)",
		},
		{
			status:          http.StatusForbidden,
			expectedCode:    domain.ErrCodeForbidden,
			expectedRetry:   false,
			expectedMessage: "ONE API access forbidden (403)",
		},
		{
			status:          http.StatusNotFound,
			expectedCode:    domain.ErrCodeNotFound,
			expectedRetry:   false,
			expectedMessage: "No tracking events found for the requested ONE reference",
		},
		{
			status:          http.StatusTooManyRequests,
			expectedCode:    domain.ErrCodeRateLimited,
			expectedRetry:   true,
			expectedMessage: "ONE Track & Trace rate limit exceeded",
		},
		{
			status:          http.StatusBadGateway,
			expectedCode:    domain.ErrCodeUnavailable,
			expectedRetry:   true,
			expectedMessage: "ONE API gateway is temporarily unavailable (502)",
		},
		{
			status:          http.StatusServiceUnavailable,
			expectedCode:    domain.ErrCodeUnavailable,
			expectedRetry:   true,
			expectedMessage: "ONE API gateway is temporarily unavailable (503)",
		},
	}

	for _, tc := range tests {
		t.Run(fmt.Sprintf("Status_%d", tc.status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/v1/oauth/accesstoken" {
					w.Header().Set("Content-Type", "application/json")
					_, _ = w.Write([]byte(`{"access_token": "valid-token", "expires_in": "3600"}`))
					return
				}
				if r.URL.Path == "/v2/events" {
					w.WriteHeader(tc.status)
					_, _ = w.Write([]byte(fmt.Sprintf(`{"error": "status %d error details"}`, tc.status)))
					return
				}
				http.NotFound(w, r)
			}))
			defer server.Close()

			mgr := token.NewTokenManager(server.Client())
			adapter := adapters.NewOneAdapterWithTokenManager(mgr)

			creds := domain.DecryptedCredentials{
				BaseURL:      server.URL,
				APIKey:       apiKeyToProtect,
				ClientID:     "client-id",
				ClientSecret: secretToProtect,
			}

			req := domain.TrackingRequest{
				ContainerNumber: "ONEY1234567",
			}

			res, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
			assert.Nil(t, res)
			require.Error(t, err)

			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, tc.expectedCode, intErr.ErrorCode)
			assert.Equal(t, tc.expectedRetry, intErr.Retryable)
			assert.Contains(t, intErr.UserMessage, tc.expectedMessage)

			// Error message and string formatting must never leak secrets
			fullErrStr := intErr.Error()
			assert.NotContains(t, fullErrStr, secretToProtect)
			assert.NotContains(t, fullErrStr, apiKeyToProtect)
		})
	}
}

// TestOneAdapter_Tracking_Empty_And_Malformed_Responses verifies safe handling of empty and broken responses.
func TestOneAdapter_Tracking_Empty_And_Malformed_Responses(t *testing.T) {
	t.Run("Empty JSON array returns empty result with IN_TRANSIT status", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "tok", "expires_in": "3600"}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "k",
			ClientID:     "c",
			ClientSecret: "s",
		}
		res, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, domain.TrackingRequest{ContainerNumber: "ONEY111"})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "IN_TRANSIT", res.CurrentStatus)
		assert.Empty(t, res.Events)
	})

	t.Run("Malformed JSON returns ErrCodeInternal without panic", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "tok", "expires_in": "3600"}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{not-valid-json`))
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "k",
			ClientID:     "c",
			ClientSecret: "s",
		}
		res, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, domain.TrackingRequest{ContainerNumber: "ONEY111"})
		assert.Nil(t, res)
		require.Error(t, err)

		var intErr *domain.IntegrationError
		require.ErrorAs(t, err, &intErr)
		assert.Equal(t, domain.ErrCodeInternal, intErr.ErrorCode)
	})
}

// TestOneAdapter_TestConnection verifies connection test scenarios across valid, probe 404, invalid auth, and missing creds.
func TestOneAdapter_TestConnection(t *testing.T) {
	t.Run("Scenario A: Valid credentials and tracking probe succeeds (200 OK)", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "tok-valid", "expires_in": "3600"}`))
				return
			}
			if r.URL.Path == "/v2/events" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`[]`))
				return
			}
			http.NotFound(w, r)
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "valid-key",
			ClientID:     "valid-client",
			ClientSecret: "valid-secret",
		}

		res, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.True(t, res.Success)
		assert.Equal(t, http.StatusOK, res.HTTPStatus)
		assert.Contains(t, res.Message, "Successfully authenticated")
	})

	t.Run("Scenario B: Tracking probe returns 404 Not Found (valid gateway routing and auth)", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "tok-valid", "expires_in": "3600"}`))
				return
			}
			if r.URL.Path == "/v2/events" {
				w.WriteHeader(http.StatusNotFound)
				_, _ = w.Write([]byte(`{"errors": [{"message": "Reference not found"}]}`))
				return
			}
			http.NotFound(w, r)
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "valid-key",
			ClientID:     "valid-client",
			ClientSecret: "valid-secret",
		}

		res, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.True(t, res.Success, "404 on probe reference confirms gateway authentication and routing")
		assert.Equal(t, http.StatusOK, res.HTTPStatus)
	})

	t.Run("Scenario C: Missing required credentials returns 400 safely", func(t *testing.T) {
		mgr := token.NewTokenManager(nil)
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			APIKey:   "key-only",
			ClientID: "",
		}

		res, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.False(t, res.Success)
		assert.Equal(t, domain.ErrCodeInvalidConfig, res.ErrorCode)
		assert.Equal(t, http.StatusBadRequest, res.HTTPStatus)
	})

	t.Run("Scenario D: Token negotiation failure returns 401", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error": "invalid_client"}`))
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "bad-key",
			ClientID:     "bad-client",
			ClientSecret: "bad-secret",
		}

		res, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.False(t, res.Success)
		assert.Equal(t, domain.ErrCodeAuthFailed, res.ErrorCode)
		assert.Equal(t, http.StatusUnauthorized, res.HTTPStatus)
	})

	t.Run("Scenario E: Tracking endpoint rejects API Key with 403 Forbidden", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "tok-valid", "expires_in": "3600"}`))
				return
			}
			if r.URL.Path == "/v2/events" {
				w.WriteHeader(http.StatusForbidden)
				_, _ = w.Write([]byte(`{"message": "API key not subscribed to Track and Trace API"}`))
				return
			}
			http.NotFound(w, r)
		}))
		defer server.Close()

		mgr := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(mgr)

		creds := domain.DecryptedCredentials{
			BaseURL:      server.URL,
			APIKey:       "unsubscribed-key",
			ClientID:     "client",
			ClientSecret: "secret",
		}

		res, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.False(t, res.Success)
		assert.Equal(t, domain.ErrCodeAuthFailed, res.ErrorCode)
		assert.Equal(t, http.StatusForbidden, res.HTTPStatus)
	})
}

// TestOneAdapter_Token_Cache_Reuse verifies that subsequent tracking calls within token TTL reuse the token without extra HTTP requests.
func TestOneAdapter_Token_Cache_Reuse(t *testing.T) {
	var tokenCalls int32
	var trackingCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "reusable-token", "expires_in": "3600"}`))
			return
		}
		if r.URL.Path == "/v2/events" {
			atomic.AddInt32(&trackingCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "key",
		ClientID:     "client",
		ClientSecret: "secret",
	}

	req := domain.TrackingRequest{ContainerNumber: "ONEY111222"}

	// First call -> Negotiates token (tokenCalls=1, trackingCalls=1)
	_, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	assert.Equal(t, int32(1), atomic.LoadInt32(&tokenCalls))
	assert.Equal(t, int32(1), atomic.LoadInt32(&trackingCalls))

	// Second call -> Reuses cached token (tokenCalls=1, trackingCalls=2)
	_, err = adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	assert.Equal(t, int32(1), atomic.LoadInt32(&tokenCalls), "Token must be reused from cache without extra HTTP call")
	assert.Equal(t, int32(2), atomic.LoadInt32(&trackingCalls))
}
