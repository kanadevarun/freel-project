package carrier_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
)

// Sample payloads matching the official MSC Referential v1.0 Swagger specification
const (
	sampleEquipmentActivityCodesSwaggerArray = `[
		{
			"Description": "Gate in empty to terminal",
			"Glossary": "Gate-in empty",
			"DcsaSetup": {
				"EventType": "EQUIPMENT",
				"EventClassifier": "ACT",
				"TransportMode": "TRUCK",
				"FacilityType": "POTE",
				"EquipmentStatus": "E1",
				"ShipmentStatus": null
			},
			"EdiMappings": [
				{
					"EdiStandard": "EDIFACT",
					"EquipmentStatusCode": "36"
				},
				{
					"EdiStandard": "X12",
					"EquipmentStatusCode": "I"
				}
			]
		},
		{
			"Description": "Loaded on board vessel",
			"Glossary": "Loaded",
			"DcsaSetup": {
				"EventType": "TRANSPORT",
				"EventClassifier": "ACT",
				"TransportMode": "VESSEL",
				"FacilityType": "POTE",
				"EquipmentStatus": "LD",
				"ShipmentStatus": "CONF"
			},
			"EdiMappings": [
				{
					"EdiStandard": "EDIFACT",
					"EquipmentStatusCode": 21
				}
			]
		}
	]`

	sampleVesselSwaggerObject = `{
		"vesselImoNumber": 9147095,
		"vesselName": "MSC ARINA",
		"vesselFlag": "PA",
		"vesselCallSignNumber": "H8ZW",
		"status": "Active"
	}`

	sampleVesselSwaggerArray = `[
		{
			"vesselImoNumber": "9147095",
			"vesselName": "MSC ARINA",
			"vesselFlag": "PA",
			"vesselCallSignNumber": "H8ZW",
			"status": "Active"
		},
		{
			"vesselImoNumber": "9398383",
			"vesselName": "MSC DANIELA",
			"vesselFlag": "LR",
			"vesselCallSignNumber": "3EGH6",
			"status": "Active"
		}
	]`

	sampleUNLocationCodeSwaggerObject = `{
		"UNLocationCode": "USNYC",
		"countryCode": "US",
		"locationCode": "NYC",
		"locationName": "New York",
		"status": "Active"
	}`

	sampleHarmonizedSystemCodeSwaggerObject = `{
		"harmonizedSystemCode": "010121",
		"codeDescription": "Pure-bred breeding horses",
		"status": "Active"
	}`
)

// =============================================================================
// 1. Query Validation Tests
// =============================================================================

func TestMscReferential_QueryValidation(t *testing.T) {
	t.Run("VesselQuery_SingleParameter_Name_Success", func(t *testing.T) {
		q, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselName: "  MSC ARINA  ",
		})
		require.NoError(t, err)
		assert.Equal(t, "MSC ARINA", q.VesselName)
		assert.Empty(t, q.VesselImoNumber)
		assert.Empty(t, q.VesselCallSign)
	})

	t.Run("VesselQuery_SingleParameter_IMO_Success", func(t *testing.T) {
		q, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselImoNumber: "  9147095 ",
		})
		require.NoError(t, err)
		assert.Equal(t, "9147095", q.VesselImoNumber)
		assert.Empty(t, q.VesselName)
		assert.Empty(t, q.VesselCallSign)
	})

	t.Run("VesselQuery_SingleParameter_CallSign_Success", func(t *testing.T) {
		q, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselCallSign: " H8ZW ",
		})
		require.NoError(t, err)
		assert.Equal(t, "H8ZW", q.VesselCallSign)
		assert.Empty(t, q.VesselName)
		assert.Empty(t, q.VesselImoNumber)
	})

	t.Run("VesselQuery_AllEmpty_Fails", func(t *testing.T) {
		_, err := domain.ValidateVesselQuery(domain.VesselQuery{})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "At least one query parameter is required")
	})

	t.Run("VesselQuery_MultipleParameters_NameAndIMO_FailsMutualExclusivity", func(t *testing.T) {
		_, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselName:      "MSC ARINA",
			VesselImoNumber: "9147095",
		})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "Only one query parameter is allowed per request")
	})

	t.Run("VesselQuery_MultipleParameters_AllThree_FailsMutualExclusivity", func(t *testing.T) {
		_, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselName:      "MSC ARINA",
			VesselImoNumber: "9147095",
			VesselCallSign:  "H8ZW",
		})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "Only one query parameter is allowed per request")
	})

	t.Run("VesselQuery_InvalidLength_IMOTooShort", func(t *testing.T) {
		_, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselImoNumber: "12345",
		})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "vesselImoNumber length must be between 7 and 8 characters")
	})

	t.Run("VesselQuery_InvalidLength_CallSignTooLong", func(t *testing.T) {
		_, err := domain.ValidateVesselQuery(domain.VesselQuery{
			VesselCallSign: "ABCDEFGHIJKLM",
		})
		require.Error(t, err)
		assert.Contains(t, err.Error(), "vesselCallSign length must be between 1 and 10 characters")
	})

	t.Run("UNLocationCodeQuery_ValidCode_Success", func(t *testing.T) {
		code, err := domain.ValidateUNLocationCodeQuery("  usnyc ")
		require.NoError(t, err)
		assert.Equal(t, "USNYC", code)
	})

	t.Run("UNLocationCodeQuery_Empty_Fails", func(t *testing.T) {
		_, err := domain.ValidateUNLocationCodeQuery("   ")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "UNLocationCode is required and cannot be empty")
	})

	t.Run("UNLocationCodeQuery_InvalidLength_Fails", func(t *testing.T) {
		_, err := domain.ValidateUNLocationCodeQuery("USN")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "must be exactly 5 uppercase characters")
	})

	t.Run("UNLocationCodeQuery_InvalidPattern_Fails", func(t *testing.T) {
		_, err := domain.ValidateUNLocationCodeQuery("12345")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "conforming to pattern")
	})

	t.Run("HarmonizedSystemCodeQuery_ValidCode_Success", func(t *testing.T) {
		code, err := domain.ValidateHarmonizedSystemCodeQuery("  010121 ")
		require.NoError(t, err)
		assert.Equal(t, "010121", code)
	})

	t.Run("HarmonizedSystemCodeQuery_Empty_Fails", func(t *testing.T) {
		_, err := domain.ValidateHarmonizedSystemCodeQuery("   ")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "harmonizedSystemCode is required and cannot be empty")
	})

	t.Run("HarmonizedSystemCodeQuery_InvalidLength_Fails", func(t *testing.T) {
		_, err := domain.ValidateHarmonizedSystemCodeQuery("0101")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "must be exactly 6 numeric digits")
	})

	t.Run("HarmonizedSystemCodeQuery_NonNumeric_Fails", func(t *testing.T) {
		_, err := domain.ValidateHarmonizedSystemCodeQuery("01012A")
		require.Error(t, err)
		assert.Contains(t, err.Error(), "must be exactly 6 numeric digits")
	})
}

// =============================================================================
// 2. Polymorphic Parsing & Deserialization Tests
// =============================================================================

func TestMscReferential_ResponseParsing(t *testing.T) {
	t.Run("EquipmentActivityCodes_ArrayShape_SwaggerExample_Success", func(t *testing.T) {
		list, err := domain.ParseEquipmentActivityCodesResponse([]byte(sampleEquipmentActivityCodesSwaggerArray))
		require.NoError(t, err)
		require.Len(t, list, 2)

		// Item 1
		assert.Equal(t, "Gate in empty to terminal", list[0].Description)
		assert.Equal(t, "Gate-in empty", list[0].Glossary)
		require.NotNil(t, list[0].DcsaSetup)
		assert.Equal(t, "EQUIPMENT", list[0].DcsaSetup.EventType)
		assert.Equal(t, "ACT", list[0].DcsaSetup.EventClassifier)
		assert.Equal(t, "TRUCK", list[0].DcsaSetup.TransportMode)
		assert.Equal(t, "POTE", list[0].DcsaSetup.FacilityType)
		assert.Equal(t, "E1", list[0].DcsaSetup.EquipmentStatus)
		assert.Nil(t, list[0].DcsaSetup.ShipmentStatus)

		require.Len(t, list[0].EdiMappings, 2)
		assert.Equal(t, "EDIFACT", list[0].EdiMappings[0].EdiStandard)
		assert.Equal(t, "36", list[0].EdiMappings[0].EquipmentStatusCode)
		assert.Equal(t, "X12", list[0].EdiMappings[1].EdiStandard)
		assert.Equal(t, "I", list[0].EdiMappings[1].EquipmentStatusCode)

		// Item 2 with numeric status code
		assert.Equal(t, "Loaded on board vessel", list[1].Description)
		require.NotNil(t, list[1].DcsaSetup.ShipmentStatus)
		assert.Equal(t, "CONF", *list[1].DcsaSetup.ShipmentStatus)
		require.Len(t, list[1].EdiMappings, 1)
		assert.Equal(t, "21", list[1].EdiMappings[0].EquipmentStatusCode)
	})

	t.Run("EquipmentActivityCodes_SingleObjectShape_Success", func(t *testing.T) {
		singleJSON := `{
			"description": "Discharged from vessel",
			"glossary": "Discharged",
			"dcsaSetup": {
				"eventType": "EQUIPMENT",
				"eventClassifier": "ACT",
				"transportMode": "VESSEL",
				"facilityType": "POTE",
				"equipmentStatus": "DS"
			}
		}`
		list, err := domain.ParseEquipmentActivityCodesResponse([]byte(singleJSON))
		require.NoError(t, err)
		require.Len(t, list, 1)
		assert.Equal(t, "Discharged from vessel", list[0].Description)
		assert.Equal(t, "Discharged", list[0].Glossary)
	})

	t.Run("EquipmentActivityCodes_EmptyOrMalformed_Fails", func(t *testing.T) {
		_, err := domain.ParseEquipmentActivityCodesResponse([]byte(""))
		require.Error(t, err)
		assert.Contains(t, err.Error(), "empty response body")

		_, err = domain.ParseEquipmentActivityCodesResponse([]byte("{invalid-json"))
		require.Error(t, err)
	})

	t.Run("Vessels_SingleObjectShape_IntegerIMO_Success", func(t *testing.T) {
		list, err := domain.ParseVesselsResponse([]byte(sampleVesselSwaggerObject))
		require.NoError(t, err)
		require.Len(t, list, 1)
		assert.Equal(t, "9147095", list[0].VesselImoNumber)
		assert.Equal(t, "MSC ARINA", list[0].VesselName)
		assert.Equal(t, "PA", list[0].VesselFlag)
		assert.Equal(t, "H8ZW", list[0].VesselCallSignNumber)
		assert.Equal(t, "Active", list[0].Status)
	})

	t.Run("Vessels_ArrayShape_StringIMO_Success", func(t *testing.T) {
		list, err := domain.ParseVesselsResponse([]byte(sampleVesselSwaggerArray))
		require.NoError(t, err)
		require.Len(t, list, 2)
		assert.Equal(t, "9147095", list[0].VesselImoNumber)
		assert.Equal(t, "MSC ARINA", list[0].VesselName)
		assert.Equal(t, "9398383", list[1].VesselImoNumber)
		assert.Equal(t, "MSC DANIELA", list[1].VesselName)
	})

	t.Run("Vessels_EmptyOrMalformed_Fails", func(t *testing.T) {
		_, err := domain.ParseVesselsResponse([]byte("   "))
		require.Error(t, err)
		assert.Contains(t, err.Error(), "empty response body")

		_, err = domain.ParseVesselsResponse([]byte("[{malformed"))
		require.Error(t, err)
	})

	t.Run("UNLocationCodes_SingleObject_Success", func(t *testing.T) {
		list, err := domain.ParseUNLocationCodesResponse([]byte(sampleUNLocationCodeSwaggerObject))
		require.NoError(t, err)
		require.Len(t, list, 1)
		assert.Equal(t, "USNYC", list[0].UNLocationCode)
		assert.Equal(t, "US", list[0].CountryCode)
		assert.Equal(t, "NYC", list[0].LocationCode)
		assert.Equal(t, "New York", list[0].LocationName)
		assert.Equal(t, "Active", list[0].Status)
	})

	t.Run("UNLocationCodes_ArrayShape_Success", func(t *testing.T) {
		arrJSON := `[
			{"UNLocationCode": "USNYC", "countryCode": "US", "locationCode": "NYC", "locationName": "New York", "status": "Active"},
			{"UNLocationCode": "CNSHA", "countryCode": "CN", "locationCode": "SHA", "locationName": "Shanghai", "status": "Active"}
		]`
		list, err := domain.ParseUNLocationCodesResponse([]byte(arrJSON))
		require.NoError(t, err)
		require.Len(t, list, 2)
		assert.Equal(t, "USNYC", list[0].UNLocationCode)
		assert.Equal(t, "CNSHA", list[1].UNLocationCode)
	})

	t.Run("HarmonizedSystemCodes_SingleObject_Success", func(t *testing.T) {
		list, err := domain.ParseHarmonizedSystemCodesResponse([]byte(sampleHarmonizedSystemCodeSwaggerObject))
		require.NoError(t, err)
		require.Len(t, list, 1)
		assert.Equal(t, "010121", list[0].HarmonizedSystemCode)
		assert.Equal(t, "Pure-bred breeding horses", list[0].CodeDescription)
		assert.Equal(t, "Active", list[0].Status)
	})

	t.Run("HarmonizedSystemCodes_ArrayShape_Success", func(t *testing.T) {
		arrJSON := `[
			{"harmonizedSystemCode": "010121", "codeDescription": "Pure-bred breeding horses", "status": "Active"},
			{"harmonizedSystemCode": "847130", "codeDescription": "Laptops & portable data processing machines", "status": "Active"}
		]`
		list, err := domain.ParseHarmonizedSystemCodesResponse([]byte(arrJSON))
		require.NoError(t, err)
		require.Len(t, list, 2)
		assert.Equal(t, "010121", list[0].HarmonizedSystemCode)
		assert.Equal(t, "847130", list[1].HarmonizedSystemCode)
	})
}

// =============================================================================
// 3. HTTP Client, URL Construction, and Header Authentication Tests
// =============================================================================

func TestMscAdapter_Referential_Endpoints_URLAndHeaders(t *testing.T) {
	var capturedPath string
	var capturedQuery url.Values
	var capturedSubKey string
	var capturedAccept string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.Path
		capturedQuery = r.URL.Query()
		capturedSubKey = r.Header.Get("Ocp-Apim-Subscription-Key")
		capturedAccept = r.Header.Get("Accept")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)

		switch r.URL.Path {
		case "/equipment-activity-codes":
			_, _ = w.Write([]byte(sampleEquipmentActivityCodesSwaggerArray))
		case "/vessels":
			_, _ = w.Write([]byte(sampleVesselSwaggerObject))
		case "/unlocationcodes":
			_, _ = w.Write([]byte(sampleUNLocationCodeSwaggerObject))
		case "/harmonizedsystemcodes":
			_, _ = w.Write([]byte(sampleHarmonizedSystemCodeSwaggerObject))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	creds := domain.DecryptedCredentials{
		APIKey: "test-secret-subscription-key-referential",
		ExtraOptions: map[string]interface{}{
			"referential_base_url": server.URL,
		},
	}

	t.Run("GetEquipmentActivityCodes_URLAndHeaders", func(t *testing.T) {
		items, err := adapter.GetEquipmentActivityCodes(context.Background(), creds, domain.EnvProduction)
		require.NoError(t, err)
		require.Len(t, items, 2)

		assert.Equal(t, "/equipment-activity-codes", capturedPath)
		assert.Empty(t, capturedQuery)
		assert.Equal(t, "test-secret-subscription-key-referential", capturedSubKey)
		assert.Equal(t, "application/json", capturedAccept)
	})

	t.Run("GetVessels_ByName_URLAndHeaders", func(t *testing.T) {
		items, err := adapter.GetVessels(context.Background(), creds, domain.EnvProduction, domain.VesselQuery{
			VesselName: "MSC ARINA",
		})
		require.NoError(t, err)
		require.Len(t, items, 1)

		assert.Equal(t, "/vessels", capturedPath)
		assert.Equal(t, "MSC ARINA", capturedQuery.Get("vesselName"))
		assert.Empty(t, capturedQuery.Get("vesselImoNumber"))
		assert.Empty(t, capturedQuery.Get("vesselCallSign"))
		assert.Equal(t, "test-secret-subscription-key-referential", capturedSubKey)
	})

	t.Run("GetVessels_ByIMO_URLAndHeaders", func(t *testing.T) {
		items, err := adapter.GetVessels(context.Background(), creds, domain.EnvProduction, domain.VesselQuery{
			VesselImoNumber: "9147095",
		})
		require.NoError(t, err)
		require.Len(t, items, 1)

		assert.Equal(t, "/vessels", capturedPath)
		assert.Equal(t, "9147095", capturedQuery.Get("vesselImoNumber"))
		assert.Empty(t, capturedQuery.Get("vesselName"))
		assert.Empty(t, capturedQuery.Get("vesselCallSign"))
	})

	t.Run("GetUNLocationCodes_URLAndHeaders", func(t *testing.T) {
		items, err := adapter.GetUNLocationCodes(context.Background(), creds, domain.EnvProduction, "USNYC")
		require.NoError(t, err)
		require.Len(t, items, 1)

		assert.Equal(t, "/unlocationcodes", capturedPath)
		assert.Equal(t, "USNYC", capturedQuery.Get("UNLocationCode"))
		assert.Equal(t, "test-secret-subscription-key-referential", capturedSubKey)
	})

	t.Run("GetHarmonizedSystemCodes_URLAndHeaders", func(t *testing.T) {
		items, err := adapter.GetHarmonizedSystemCodes(context.Background(), creds, domain.EnvProduction, "010121")
		require.NoError(t, err)
		require.Len(t, items, 1)

		assert.Equal(t, "/harmonizedsystemcodes", capturedPath)
		assert.Equal(t, "010121", capturedQuery.Get("harmonizedSystemCode"))
		assert.Equal(t, "test-secret-subscription-key-referential", capturedSubKey)
	})
}

// =============================================================================
// 4. Provider Error Translation Tests
// =============================================================================

func TestMscAdapter_Referential_ErrorHandling(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	tests := []struct {
		name         string
		statusCode   int
		respBody     string
		expectedCode string
		expectRetry  bool
		errSubstring string
	}{
		{
			name:         "400_ValidationResponse_MutualExclusivity",
			statusCode:   http.StatusBadRequest,
			respBody:     `{"message": "Only one query parameter is allowed per request. Please don't provide a combination.", "errors": [{"property": "vesselName", "Value": "MSC ARINA", "message": "Mutual exclusivity violation"}]}`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
			errSubstring: "Only one query parameter is allowed per request",
		},
		{
			name:         "400_ValidationResponse_ArrayOfErrors",
			statusCode:   http.StatusBadRequest,
			respBody:     `[{"property": "UNLocationCode", "Value": "INVALID", "message": "Format invalid"}]`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
			errSubstring: "UNLocationCode: Format invalid",
		},
		{
			name:         "401_Unauthorized_InvalidKey",
			statusCode:   http.StatusUnauthorized,
			respBody:     `{"statusCode": 401, "message": "Access denied due to invalid subscription key."}`,
			expectedCode: domain.ErrCodeAuthFailed,
			expectRetry:  false,
			errSubstring: "MSC Referential authentication failed (401)",
		},
		{
			name:         "403_Forbidden_QuotaExceeded",
			statusCode:   http.StatusForbidden,
			respBody:     `{"statusCode": 403, "message": "Out of call volume quota. Quota will be replenished in 08:15:55."}`,
			expectedCode: domain.ErrCodeForbidden,
			expectRetry:  false,
			errSubstring: "Out of call volume quota",
		},
		{
			name:         "404_NotFound_Vessel",
			statusCode:   http.StatusNotFound,
			respBody:     `{"statusCode": 404, "message": "Vessel not found with the provided identifier"}`,
			expectedCode: domain.ErrCodeNotFound,
			expectRetry:  false,
			errSubstring: "Vessel not found",
		},
		{
			name:         "429_RateLimited_Burst",
			statusCode:   http.StatusTooManyRequests,
			respBody:     `{"statusCode": 429, "message": "Rate limit is exceeded. Try again in 1 seconds."}`,
			expectedCode: domain.ErrCodeRateLimited,
			expectRetry:  true,
			errSubstring: "rate limit exceeded",
		},
		{
			name:         "500_InternalServerError",
			statusCode:   http.StatusInternalServerError,
			respBody:     `{"statusCode": 500, "message": "An unexpected error occurred while processing your request"}`,
			expectedCode: domain.ErrCodeInternal,
			expectRetry:  true,
			errSubstring: "An unexpected error occurred",
		},
		{
			name:         "504_GatewayTimeout",
			statusCode:   http.StatusGatewayTimeout,
			respBody:     `{"statusCode": 504, "message": "Gateway timeout from upstream server"}`,
			expectedCode: "AMBIGUOUS_TIMEOUT",
			expectRetry:  false,
			errSubstring: "MSC Referential gateway timeout (504)",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tt.statusCode)
				_, _ = w.Write([]byte(tt.respBody))
			}))
			defer server.Close()

			creds := domain.DecryptedCredentials{
				APIKey: "test-key",
				ExtraOptions: map[string]interface{}{
					"referential_base_url": server.URL,
				},
			}

			_, err := adapter.GetVessels(context.Background(), creds, domain.EnvProduction, domain.VesselQuery{
				VesselName: "MSC ARINA",
			})
			require.Error(t, err)

			integrationErr, ok := err.(*domain.IntegrationError)
			require.True(t, ok, "Expected *domain.IntegrationError, got %T", err)
			assert.Equal(t, tt.expectedCode, integrationErr.ErrorCode)
			assert.Equal(t, tt.expectRetry, integrationErr.Retryable)
			if tt.errSubstring != "" {
				assert.Contains(t, integrationErr.UserMessage, tt.errSubstring)
			}
		})
	}
}

// =============================================================================
// 5. Security & Redaction Tests
// =============================================================================

func TestMscReferential_SecurityAndRedaction(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	t.Run("MissingCredentials_FailsBeforeNetworkCall", func(t *testing.T) {
		creds := domain.DecryptedCredentials{} // Empty API key
		_, err := adapter.GetEquipmentActivityCodes(context.Background(), creds, domain.EnvProduction)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "Missing MSC Subscription Key")
	})

	t.Run("SecretsNotExposedInErrors", func(t *testing.T) {
		secretKey := "super-confidential-msc-apim-secret-xyz99"
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"message": "Invalid subscription key"}`))
		}))
		defer server.Close()

		creds := domain.DecryptedCredentials{
			APIKey: secretKey,
			ExtraOptions: map[string]interface{}{
				"referential_base_url": server.URL,
			},
		}

		_, err := adapter.GetEquipmentActivityCodes(context.Background(), creds, domain.EnvProduction)
		require.Error(t, err)
		assert.NotContains(t, err.Error(), secretKey, "Subscription key must NEVER be leaked in error message string")
	})
}

// =============================================================================
// 6. Capability and Registry Resolution Tests
// =============================================================================

func TestMscReferential_CapabilityAndRegistry(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, adapter)

	// Check capability declaration
	assert.True(t, adapter.HasCapability(domain.CapReferential), "MSC adapter must declare CapReferential")
	assert.True(t, adapter.SupportsCapability(domain.CapReferential))

	// Verify CapReferential enum parsing
	capParsed, ok := domain.ParseCapability("REFERENTIAL")
	assert.True(t, ok)
	assert.Equal(t, domain.CapReferential, capParsed)

	capParsed2, ok2 := domain.ParseCapability("MASTER_DATA")
	assert.True(t, ok2)
	assert.Equal(t, domain.CapReferential, capParsed2)

	// Verify all other adapters (e.g. Maersk) return not-implemented for referential methods without crash
	maerskAdapter := registry.GetAdapterBySCAC("MAEU")
	if maerskAdapter != nil {
		assert.False(t, maerskAdapter.HasCapability(domain.CapReferential))
		_, err := maerskAdapter.GetEquipmentActivityCodes(context.Background(), domain.DecryptedCredentials{}, domain.EnvProduction)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "does not currently support REFERENTIAL")
	}
}

// =============================================================================
// 7. Retry Behavior and Transient Failures
// =============================================================================

func TestMscReferential_RetryBehavior(t *testing.T) {
	t.Run("Transient503_RetriesAndSucceeds", func(t *testing.T) {
		var attempts int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			count := atomic.AddInt32(&attempts, 1)
			if count < 2 {
				w.WriteHeader(http.StatusServiceUnavailable)
				_, _ = w.Write([]byte(`{"message": "Gateway temporarily overloaded"}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(sampleEquipmentActivityCodesSwaggerArray))
		}))
		defer server.Close()

		registry := adapters.GetDefaultRegistry()
		adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)

		creds := domain.DecryptedCredentials{
			APIKey: "test-retry-key",
			ExtraOptions: map[string]interface{}{
				"referential_base_url": server.URL,
			},
		}

		res, err := adapter.GetEquipmentActivityCodes(context.Background(), creds, domain.EnvProduction)
		require.NoError(t, err)
		require.Len(t, res, 2)
		assert.Equal(t, int32(2), atomic.LoadInt32(&attempts), "Should have retried transient 503 error once")
	})

	t.Run("NonRetryable403_QuotaExceeded_FailsImmediatelyWithoutRetry", func(t *testing.T) {
		var attempts int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&attempts, 1)
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"statusCode": 403, "message": "Out of call volume quota. Quota will be replenished in 08:15:55."}`))
		}))
		defer server.Close()

		registry := adapters.GetDefaultRegistry()
		adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)

		creds := domain.DecryptedCredentials{
			APIKey: "test-quota-key",
			ExtraOptions: map[string]interface{}{
				"referential_base_url": server.URL,
			},
		}

		_, err := adapter.GetEquipmentActivityCodes(context.Background(), creds, domain.EnvProduction)
		require.Error(t, err)
		assert.Equal(t, int32(1), atomic.LoadInt32(&attempts), "HTTP client must NOT retry 403 Quota Exceeded error")
	})

	t.Run("NonRetryable400_BadRequest_FailsImmediatelyWithoutRetry", func(t *testing.T) {
		var attempts int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&attempts, 1)
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"message": "Only one query parameter is allowed per request."}`))
		}))
		defer server.Close()

		registry := adapters.GetDefaultRegistry()
		adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)

		creds := domain.DecryptedCredentials{
			APIKey: "test-badreq-key",
			ExtraOptions: map[string]interface{}{
				"referential_base_url": server.URL,
			},
		}

		_, err := adapter.GetVessels(context.Background(), creds, domain.EnvProduction, domain.VesselQuery{
			VesselName: "MSC ARINA",
		})
		require.Error(t, err)
		assert.Equal(t, int32(1), atomic.LoadInt32(&attempts), "HTTP client must NOT retry 400 Bad Request error")
	})
}
