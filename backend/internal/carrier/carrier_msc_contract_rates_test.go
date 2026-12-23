package carrier_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
)

// sampleMscOfferSwaggerArray is the exact JSON excerpt from the official MSC Contract Rates Swagger v1.0.
const sampleMscOfferSwaggerArray = `[
  {
    "Reference": "FYKWYM47X.00004",
    "Version": 4,
    "ExternalReference": "QUO-998877",
    "RateCardType": "General",
    "TariffTier": 1,
    "RateHolders": [
      {
        "Code": "RH-10023",
        "Name": "ACME GLOBAL LOGISTICS"
      }
    ],
    "NacCodes": [
      {
        "RateHolders": [
          {
            "Code": "NAC-001",
            "Name": "ACME SHANGHAI"
          }
        ],
        "Baskets": [
          {
            "NacCode": "BASKET-A",
            "NamedAccounts": [
              {
                "Code": "ACC-5544",
                "Name": "ACME IMPORTERS"
              }
            ]
          }
        ]
      }
    ],
    "ShipmentTerms": "CY/CY",
    "OriginShipmentMethod": "Merchant",
    "DestinationShipmentMethod": "Carrier",
    "PortsOfLoading": [
      {
        "UnCode": "CNSHA"
      }
    ],
    "PortsOfDischarge": [
      {
        "UnCode": "USLAX"
      }
    ],
    "Origins": [
      {
        "UnCode": "CNSHA",
        "LocationName": "Shanghai Port"
      }
    ],
    "Destinations": [
      {
        "UnCode": "USLAX",
        "LocationName": "Los Angeles Port"
      }
    ],
    "OriginModeOfTransport": "Vessel",
    "DestinationModeOfTransport": "Truck",
    "ContainerSpecifications": [
      {
        "ContainerSizeTypeId": 12,
        "IsNonOperatingReefer": false,
        "SizeAndType": "40HC"
      }
    ],
    "ContainerIsEmpty": false,
    "ContainerIsShipperOwned": false,
    "CargoIsDangerous": false,
    "CommodityHarmonizedSystemCodes": [
      {
        "NomenclatureCode": "847130"
      }
    ],
    "AccessorialCharges": [
      {
        "Code": "CSF",
        "LongDisplayName": "Carrier Security Fee",
        "Group": "Ocean",
        "Applicability": "AsFreight",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": false,
        "IsPaidWithFreight": true,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": true,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 11,
            "CalculationMethod": {
              "Amount": 11,
              "CalculationMethodDescription": "Per Equipment",
              "ChargeLevel": "Equipment",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2019-06-03T12:00:00.0000000+00:00"
          }
        ]
      },
      {
        "Code": "DRT",
        "LongDisplayName": "Origin Drayage",
        "Group": "Ocean",
        "Applicability": "AtOrigin",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": true,
        "IsPaidWithFreight": false,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": false,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 6,
            "CalculationMethod": {
              "Amount": 6,
              "CalculationMethodDescription": "Origin Drayage Tier 1",
              "ChargeLevel": "Equipment",
              "Currency": "GBP",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2020-10-01T12:00:00.0000000+00:00"
          },
          {
            "Amount": 7,
            "CalculationMethod": {
              "Amount": 7,
              "CalculationMethodDescription": "Origin Drayage Tier 2",
              "ChargeLevel": "Equipment",
              "Currency": "GBP",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2022-04-15T12:00:00.0000000+00:00"
          }
        ]
      },
      {
        "Code": "THC",
        "LongDisplayName": "Terminal Handling Charge Origin",
        "Group": "Ocean",
        "Applicability": "AtOrigin",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": true,
        "IsPaidWithFreight": false,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": true,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 152,
            "CalculationMethod": {
              "Amount": 152,
              "CalculationMethodDescription": "Origin THC 2021",
              "ChargeLevel": "Equipment",
              "Currency": "GBP",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2021-01-01T12:00:00.0000000+00:00"
          }
        ]
      },
      {
        "Code": "DHF",
        "LongDisplayName": "Documentation Handling Fee Destination",
        "Group": "Ocean",
        "Applicability": "AtDestination",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": true,
        "IsPaidWithFreight": false,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": false,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 36,
            "CalculationMethod": {
              "Amount": 36,
              "CalculationMethodDescription": "Destination Documentation",
              "ChargeLevel": "BillOfLading",
              "Currency": "MYR",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2020-01-10T12:00:00.0000000+00:00"
          }
        ]
      },
      {
        "Code": "BRC",
        "LongDisplayName": "Bunker Recovery Charge",
        "Group": "Ocean",
        "Applicability": "AsFreight",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": false,
        "IsPaidWithFreight": true,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": true,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 154,
            "CalculationMethod": {
              "Amount": 77,
              "CalculationMethodDescription": "Feb 2021 BRC",
              "ChargeLevel": "Teu",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2021-02-01T12:00:00.0000000+00:00",
            "ValidTo": "2021-02-28T23:59:59.0000000+00:00"
          },
          {
            "Amount": 154,
            "CalculationMethod": {
              "Amount": 77,
              "CalculationMethodDescription": "Mar 2021 BRC",
              "ChargeLevel": "Teu",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2021-03-01T12:00:00.0000000+00:00",
            "ValidTo": "2021-03-31T23:59:59.0000000+00:00"
          }
        ]
      }
    ],
    "ContainerRentalFreeDays": 14,
    "ValidFrom": "2021-02-10T12:00:00.0000000+00:00",
    "ValidTo": null,
    "MinWeight": null,
    "MaxWeight": 28000,
    "WeightUnit": "KGM",
    "OverallMinWeight": null,
    "OverallMaxWeight": null,
    "OverallWeightUnit": "KGM",
    "FrtAmount": 70000,
    "FrtAmountWithInvoicedAllIn": 70000,
    "TotalAmountPerBillOfLading": null,
    "TotalAmountPerEquipment": null,
    "FrtCurrency": "USD",
    "PaymentMethods": "Prepaid",
    "PublicationChannel": "API"
  }
]`

// sampleMscOfferSingleObject is the exact JSON structure for single object responses.
const sampleMscOfferSingleObject = `{
  "Reference": "FYKWYM47X.SINGLE",
  "Version": 1,
  "ShipmentTerms": "CY/CY",
  "PortsOfLoading": [
    {
      "UnCode": "NLRTM"
    }
  ],
  "PortsOfDischarge": [
    {
      "UnCode": "USNYC"
    }
  ],
  "ContainerSpecifications": [
    {
      "SizeAndType": "20GP"
    }
  ],
  "FrtAmount": 2500,
  "FrtAmountWithInvoicedAllIn": 2500,
  "FrtCurrency": "USD",
  "ContainerRentalFreeDays": 7,
  "ValidFrom": "2026-03-01T00:00:00Z",
  "ValidTo": "2026-06-30T23:59:59Z"
}`

// =============================================================================
// TEST SUITE: MSC Contract Rates Go Backend Implementation
// =============================================================================

// 1. Query Validation Tests
func TestMscContractRates_QueryValidation(t *testing.T) {
	t.Run("ValidQuery_Success", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "FYKWYM47X.00004",
			RateHolderCode: "RH-10023",
			Reason:         "RateInquiry",
		}
		validated, err := domain.ValidateMscContractRateQuery(q)
		require.NoError(t, err)
		assert.Equal(t, "FYKWYM47X.00004", validated.OfferReference)
		assert.Equal(t, "RH-10023", validated.RateHolderCode)
		assert.Equal(t, "RateInquiry", validated.Reason)
	})

	t.Run("WhitespaceTrimming_Success", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "  FYKWYM47X.00004  ",
			RateHolderCode: "   RH-10023\t",
			Reason:         "  RateInquiry\n",
		}
		validated, err := domain.ValidateMscContractRateQuery(q)
		require.NoError(t, err)
		assert.Equal(t, "FYKWYM47X.00004", validated.OfferReference)
		assert.Equal(t, "RH-10023", validated.RateHolderCode)
		assert.Equal(t, "RateInquiry", validated.Reason)
	})

	t.Run("MissingOfferReference_Fails", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "",
			RateHolderCode: "RH-10023",
			Reason:         "RateInquiry",
		}
		_, err := domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "offerReference is mandatory")

		// Whitespace only
		q.OfferReference = "   "
		_, err = domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "offerReference is mandatory")
	})

	t.Run("MissingRateHolderCode_Fails", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "FYKWYM47X.00004",
			RateHolderCode: "",
			Reason:         "RateInquiry",
		}
		_, err := domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "rateHolderCode is mandatory")

		// Whitespace only
		q.RateHolderCode = "   \t"
		_, err = domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "rateHolderCode is mandatory")
	})

	t.Run("MissingReason_Fails", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "FYKWYM47X.00004",
			RateHolderCode: "RH-10023",
			Reason:         "",
		}
		_, err := domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "reason is mandatory")

		// Whitespace only
		q.Reason = "   \n"
		_, err = domain.ValidateMscContractRateQuery(q)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "reason is mandatory")
	})
}

// 2. Dual-Shape Polymorphic Parser Tests
func TestMscContractRates_PolymorphicParser(t *testing.T) {
	t.Run("ArrayShape_SwaggerExample_Success", func(t *testing.T) {
		result, err := domain.ParseMscOfferResponse([]byte(sampleMscOfferSwaggerArray))
		require.NoError(t, err)
		require.NotNil(t, result)
		assert.True(t, result.IsArray)
		assert.Equal(t, 1, result.OffersCount)
		require.Len(t, result.Offers, 1)

		offer := result.Offers[0]
		assert.Equal(t, "FYKWYM47X.00004", offer.Reference)
		assert.Equal(t, 4, offer.Version)
		assert.Equal(t, 70000.0, offer.FrtAmount)
		assert.Equal(t, "USD", offer.FrtCurrency)
		assert.Equal(t, "CY/CY", offer.ShipmentTerms)
		require.NotNil(t, offer.ContainerRentalFreeDays)
		assert.Equal(t, 14, *offer.ContainerRentalFreeDays)

		// Null field handling
		assert.Nil(t, offer.ValidTo)
		assert.Nil(t, offer.MinWeight)
		assert.Nil(t, offer.OverallMinWeight)
		assert.Nil(t, offer.OverallMaxWeight)

		// Accessorial charges verification
		require.Len(t, offer.AccessorialCharges, 5)

		// Check multi-currency preservation
		currencies := make(map[string]bool)
		for _, ch := range offer.AccessorialCharges {
			for _, r := range ch.Rates {
				if r.CalculationMethod != nil {
					currencies[r.CalculationMethod.Currency] = true
				}
			}
		}
		assert.True(t, currencies["USD"], "Must contain USD freight charge")
		assert.True(t, currencies["GBP"], "Must contain GBP origin charge")
		assert.True(t, currencies["MYR"], "Must contain MYR destination charge")

		// Time-series intervals check for BRC
		var brcCharge *domain.MscAccessorialCharge
		for i := range offer.AccessorialCharges {
			if offer.AccessorialCharges[i].Code == "BRC" {
				brcCharge = &offer.AccessorialCharges[i]
				break
			}
		}
		require.NotNil(t, brcCharge)
		assert.Len(t, brcCharge.Rates, 2, "BRC must contain discrete rate intervals")
		assert.Equal(t, "USD", brcCharge.Rates[0].CalculationMethod.Currency)
		assert.Equal(t, "Teu", brcCharge.Rates[0].CalculationMethod.ChargeLevel)
	})

	t.Run("SingleObjectShape_Success", func(t *testing.T) {
		result, err := domain.ParseMscOfferResponse([]byte(sampleMscOfferSingleObject))
		require.NoError(t, err)
		require.NotNil(t, result)
		assert.False(t, result.IsArray)
		assert.Equal(t, 1, result.OffersCount)
		require.NotNil(t, result.Offer)
		assert.Equal(t, "FYKWYM47X.SINGLE", result.Offer.Reference)
		assert.Equal(t, 2500.0, result.Offer.FrtAmount)
		assert.Equal(t, "USD", result.Offer.FrtCurrency)
	})

	t.Run("EmptyResponse_Fails", func(t *testing.T) {
		_, err := domain.ParseMscOfferResponse([]byte(""))
		require.Error(t, err)
		assert.Contains(t, err.Error(), "empty response body")

		_, err = domain.ParseMscOfferResponse([]byte("   \n\t"))
		require.Error(t, err)
		assert.Contains(t, err.Error(), "empty response body")
	})

	t.Run("MalformedJSON_Fails", func(t *testing.T) {
		_, err := domain.ParseMscOfferResponse([]byte("{ invalid-json-payload"))
		require.Error(t, err)
		assert.Contains(t, err.Error(), "failed to parse")
	})
}

// 3. HTTP Client, URL Construction, and Header Authentication Tests
func TestMscAdapter_GetMscContractRates_URLAndHeaders(t *testing.T) {
	var capturedPath string
	var capturedSubKey string
	var capturedQuery url.Values

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.Path
		capturedQuery = r.URL.Query()
		capturedSubKey = r.Header.Get("Ocp-Apim-Subscription-Key")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMscOfferSwaggerArray))
	}))
	defer server.Close()

	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	creds := domain.DecryptedCredentials{
		APIKey: "test-secret-subscription-key-12345",
		ExtraOptions: map[string]interface{}{
			"contract_rates_base_url": server.URL,
		},
	}

	query := domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "RH-10023",
		Reason:         "RateInquiry",
	}

	result, err := adapter.GetMscContractRates(context.Background(), creds, domain.EnvProduction, query)
	require.NoError(t, err)
	require.NotNil(t, result)

	// Verify exact URL path and parameters
	assert.Equal(t, "/mscOffer", capturedPath)
	assert.Equal(t, "FYKWYM47X.00004", capturedQuery.Get("offerReference"))
	assert.Equal(t, "RH-10023", capturedQuery.Get("rateHolderCode"))
	assert.Equal(t, "RateInquiry", capturedQuery.Get("reason"))

	// Verify header-based authentication
	assert.Equal(t, "test-secret-subscription-key-12345", capturedSubKey)
	assert.Empty(t, capturedQuery.Get("subscription-key"), "Query-parameter subscription-key must NOT be sent when header auth is active")
}

// 4. Provider Error Translation Tests
func TestMscAdapter_GetMscContractRates_ErrorHandling(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	creds := domain.DecryptedCredentials{
		APIKey: "test-sub-key",
	}

	tests := []struct {
		name         string
		statusCode   int
		respBody     string
		expectedCode string
		expectRetry  bool
		errSubstring string
	}{
		{
			name:         "400_ValidationIssue_Single",
			statusCode:   http.StatusBadRequest,
			respBody:     `{"PropertyName": "offerReference", "ErrorMessage": "Offer reference not found"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
			errSubstring: "offerReference: Offer reference not found",
		},
		{
			name:         "400_ValidationIssue_Array",
			statusCode:   http.StatusBadRequest,
			respBody:     `[{"PropertyName": "rateHolderCode", "ErrorMessage": "Invalid rate holder code"}]`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
			errSubstring: "rateHolderCode: Invalid rate holder code",
		},
		{
			name:         "401_Unauthorized",
			statusCode:   http.StatusUnauthorized,
			respBody:     `{"statusCode": 401, "message": "Access token is missing or invalid"}`,
			expectedCode: domain.ErrCodeAuthFailed,
			expectRetry:  false,
			errSubstring: "MSC Contract Rates authentication failed (401)",
		},
		{
			name:         "403_Forbidden",
			statusCode:   http.StatusForbidden,
			respBody:     `{"statusCode": 403, "message": "User not authorized"}`,
			expectedCode: domain.ErrCodeForbidden,
			expectRetry:  false,
			errSubstring: "MSC Contract Rates access forbidden (403)",
		},
		{
			name:         "404_NotFound",
			statusCode:   http.StatusNotFound,
			respBody:     `Resource not found`,
			expectedCode: domain.ErrCodeNotFound,
			expectRetry:  false,
			errSubstring: "MSC Contract Rates resource not found (404)",
		},
		{
			name:         "422_UnprocessableEntity",
			statusCode:   http.StatusUnprocessableEntity,
			respBody:     `{"message": "Offer not found, validation error"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
			errSubstring: "422",
		},
		{
			name:         "424_FailedDependency",
			statusCode:   424,
			respBody:     `{"message": "Pricing service failed dependency"}`,
			expectedCode: domain.ErrCodeUnavailable,
			expectRetry:  true,
			errSubstring: "dependency failure (424)",
		},
		{
			name:         "429_RateLimited",
			statusCode:   http.StatusTooManyRequests,
			respBody:     `{"message": "Rate limit exceeded"}`,
			expectedCode: domain.ErrCodeRateLimited,
			expectRetry:  true,
			errSubstring: "rate limit exceeded (429)",
		},
		{
			name:         "500_InternalServerError",
			statusCode:   http.StatusInternalServerError,
			respBody:     `{"message": "Internal gateway failure"}`,
			expectedCode: domain.ErrCodeInternal,
			expectRetry:  true,
			errSubstring: "500",
		},
		{
			name:         "504_GatewayTimeout",
			statusCode:   http.StatusGatewayTimeout,
			respBody:     `Gateway timeout`,
			expectedCode: "AMBIGUOUS_TIMEOUT",
			expectRetry:  false,
			errSubstring: "gateway timeout (504)",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.respBody))
			}))
			defer server.Close()

			testCreds := creds
			testCreds.ExtraOptions = map[string]interface{}{
				"contract_rates_base_url": server.URL,
			}

			_, err := adapter.GetMscContractRates(context.Background(), testCreds, domain.EnvProduction, domain.MscContractRateQuery{
				OfferReference: "FYKWYM47X.00004",
				RateHolderCode: "RH-10023",
				Reason:         "RateInquiry",
			})

			require.Error(t, err)
			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, tc.expectedCode, intErr.ErrorCode)
			assert.Equal(t, tc.expectRetry, intErr.Retryable)
			assert.Contains(t, intErr.UserMessage, tc.errSubstring)
		})
	}
}

// 5. Canonical CarrierAdapter.GetContractRates Normalization Tests
func TestMscAdapter_GetContractRates_CanonicalNormalization(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMscOfferSwaggerArray))
	}))
	defer server.Close()

	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, adapter)

	creds := domain.DecryptedCredentials{
		APIKey: "test-api-key",
		ExtraOptions: map[string]interface{}{
			"contract_rates_base_url": server.URL,
		},
	}

	t.Run("ValidRequest_NormalizesCorrectly", func(t *testing.T) {
		req := domain.ContractRateRequest{
			ContractNumber: "FYKWYM47X.00004",
			AccountID:      "RH-10023",
			RateRequest: domain.RateRequest{
				OriginPort:      "CNSHA",
				DestinationPort: "USLAX",
				EquipmentType:   "40HC",
			},
		}

		rates, err := adapter.GetContractRates(context.Background(), creds, domain.EnvProduction, req)
		require.NoError(t, err)
		require.Len(t, rates, 1)

		rate := rates[0]
		assert.Equal(t, "FYKWYM47X.00004", rate.RateID)
		assert.Equal(t, "MSCU", rate.CarrierSCAC)
		assert.Equal(t, "Mediterranean Shipping Company", rate.CarrierName)
		assert.Equal(t, "CNSHA", rate.OriginPort)
		assert.Equal(t, "USLAX", rate.DestinationPort)
		assert.Equal(t, "40HC", rate.EquipmentType)
		assert.Equal(t, "USD", rate.Currency)
		assert.Equal(t, 70000.0, rate.OceanFreight)
		assert.Equal(t, 14, rate.FreeDays)
		assert.True(t, rate.IsContractRate)

		// Multi-currency boundary verification:
		// Origin charges were in GBP (6 + 7 + 152), Destination was MYR (36), Freight was USD.
		// Surcharges with non-matching currency (GBP, MYR) MUST NOT be blindly summed into USD!
		assert.Equal(t, 0.0, rate.OriginCharges, "Origin charges in GBP must not corrupt USD origin_charges field")
		assert.Equal(t, 0.0, rate.DestinationCharges, "Destination charges in MYR must not corrupt USD destination_charges field")
		assert.Equal(t, 70000.0, rate.TotalBuyPrice, "Total buy price matches USD ocean freight strictly")
	})

	t.Run("MissingContractNumber_Fails", func(t *testing.T) {
		req := domain.ContractRateRequest{
			ContractNumber: "",
			AccountID:      "RH-10023",
		}
		_, err := adapter.GetContractRates(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "ContractNumber (offerReference) is required")
	})

	t.Run("MissingAccountID_Fails", func(t *testing.T) {
		req := domain.ContractRateRequest{
			ContractNumber: "FYKWYM47X.00004",
			AccountID:      "",
		}
		_, err := adapter.GetContractRates(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "AccountID (rateHolderCode) is required")
	})
}

// 6. Security & Secret Redaction Verification
func TestMscContractRates_SecurityAndRedaction(t *testing.T) {
	secretKey := "super-secret-msc-ocp-key-9999"

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"message": "Unauthorized access token"}`))
	}))
	defer server.Close()

	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)
	require.NotNil(t, adapter)

	creds := domain.DecryptedCredentials{
		APIKey: secretKey,
		ExtraOptions: map[string]interface{}{
			"contract_rates_base_url": server.URL,
		},
	}

	_, err := adapter.GetMscContractRates(context.Background(), creds, domain.EnvProduction, domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "RH-10023",
		Reason:         "RateInquiry",
	})

	require.Error(t, err)
	errMsg := err.Error()

	// CRITICAL: The secret API key must never be leaked in error messages or logs
	assert.False(t, strings.Contains(errMsg, secretKey), "Error message must never contain the secret API key")
}

// 7. Retry Behavior and Transient Failures
func TestMscContractRates_RetryBehavior(t *testing.T) {
	var attempts int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&attempts, 1)
		if count < 2 {
			w.WriteHeader(http.StatusServiceUnavailable) // 503 triggers retry
			_, _ = w.Write([]byte(`{"message": "Gateway temporarily overloaded"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMscOfferSwaggerArray))
	}))
	defer server.Close()

	registry := adapters.GetDefaultRegistry()
	adapter := registry.GetAdapterBySCAC("MSCU").(*adapters.MscAdapter)

	creds := domain.DecryptedCredentials{
		APIKey: "test-retry-key",
		ExtraOptions: map[string]interface{}{
			"contract_rates_base_url": server.URL,
		},
	}

	result, err := adapter.GetMscContractRates(context.Background(), creds, domain.EnvProduction, domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "RH-10023",
		Reason:         "RateInquiry",
	})

	require.NoError(t, err)
	require.NotNil(t, result)
	assert.Equal(t, int32(2), atomic.LoadInt32(&attempts), "HTTP client should have retried the transient 503 error once")
}
