package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// sampleOneContractRateResponseJSON provides a realistic production-like ONE Contract Rate response.
const sampleOneContractRateResponseJSON = `{
  "contents": [
    [
      {
        "contract": {
          "contractNumber": "SINN00782A",
          "contractCustomerName": "ACME GLOBAL FORWARDING",
          "carrierName": "Ocean Network Express",
          "carrierCode": "ONEY",
          "amendment": 475,
          "contractEffectiveDate": "2024-01-01",
          "contractExpirationDate": "2024-12-31",
          "namedAccountCustomer": "ACME"
        },
        "internalInformation": {
          "routeSequence": 1,
          "end2EndRoute": "CNANJ-NLRTM",
          "routeType": "Direct",
          "serviceScope": "TP"
        },
        "route": {
          "placeOfReceipt": "CNANJ",
          "delivery": "NLRTM",
          "receiveTerm": "CY",
          "deliveryTerm": "CY",
          "transitTime": 28,
          "routeNote": "CNANJ-WATER-CNSHA-FE4-NLRTM",
          "originVia": ["CNSHA"],
          "destinationVia": ["NLRTM"]
        },
        "groupCommodity": {
          "groupCommodityCode": "GC01",
          "groupCommodityName": "General Cargo",
          "commodity": [
            {
              "commodityName": "ELECTRONICS",
              "commodityCode": "847130"
            }
          ]
        },
        "rate": [
          {
            "oceanFreight": 1610.0,
            "oftCurrency": "USD",
            "ratingUnit": "D2",
            "freightTerm": "P",
            "chargeCode": "OFT",
            "rateEffectiveDate": "2024-01-01",
            "rateExpirationDate": "9999-12-31",
            "originArbitrary": [
              {
                "chargeAmount": 150.0,
                "currency": "USD",
                "chargeCode": "OAR",
                "ratingUnit": "D2",
                "freightTerm": "P"
              }
            ],
            "destinationArbitrary": [
              {
                "chargeAmount": 200.0,
                "currency": "USD",
                "chargeCode": "DAR",
                "ratingUnit": "D2",
                "freightTerm": "P"
              }
            ],
            "surcharge": [
              {
                "inclusive": "Y",
                "chargeCode": "OBS",
                "chargeAmount": 180.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 180.0,
                "ratingUnit": "BX",
                "freightTerm": "P",
                "surchargeEffectiveDate": "2024-01-01",
                "surchargeExpirationDate": "9999-12-31"
              },
              {
                "inclusive": "N",
                "chargeCode": "THL",
                "chargeAmount": 120.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 120.0,
                "ratingUnit": "BX",
                "freightTerm": "P",
                "surchargeEffectiveDate": "2024-01-01",
                "surchargeExpirationDate": "9999-12-31"
              },
              {
                "inclusive": "N",
                "chargeCode": "THD",
                "chargeAmount": 130.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 130.0,
                "ratingUnit": "BX",
                "freightTerm": "P",
                "surchargeEffectiveDate": "2024-01-01",
                "surchargeExpirationDate": "9999-12-31"
              },
              {
                "inclusive": "N",
                "chargeCode": "DOC",
                "chargeAmount": 50.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 50.0,
                "ratingUnit": "BL",
                "freightTerm": "P",
                "surchargeEffectiveDate": "2024-01-01",
                "surchargeExpirationDate": "9999-12-31"
              }
            ]
          },
          {
            "oceanFreight": 2100.0,
            "oftCurrency": "USD",
            "ratingUnit": "D4",
            "freightTerm": "P",
            "chargeCode": "OFT",
            "rateEffectiveDate": "2024-01-01",
            "rateExpirationDate": "9999-12-31",
            "surcharge": [
              {
                "inclusive": "Y",
                "chargeCode": "OBS",
                "chargeAmount": 250.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 250.0,
                "ratingUnit": "BX",
                "freightTerm": "P"
              }
            ]
          },
          {
            "oceanFreight": 2250.0,
            "oftCurrency": "USD",
            "ratingUnit": "D5",
            "freightTerm": "P",
            "chargeCode": "OFT",
            "rateEffectiveDate": "2024-01-01",
            "rateExpirationDate": "9999-12-31",
            "surcharge": [
              {
                "inclusive": "Y",
                "chargeCode": "OBS",
                "chargeAmount": 250.0,
                "currency": "USD",
                "exchangeRatio": 1.0,
                "usdChargeAmount": 250.0,
                "ratingUnit": "BX",
                "freightTerm": "P"
              }
            ]
          }
        ],
        "demurrageDetention": [
          {
            "tariffType": "Combined Detention & Demurrage",
            "source": "Contract",
            "dmtCallSequence": 1,
            "freeTime": 14,
            "freeTimeExclusion": "None",
            "effectiveDate": "2024-01-01",
            "expirationDate": ""
          }
        ]
      }
    ]
  ]
}`

// ─────────────────────────────────────────────────────────────────────────────
// 1. Request Construction & Headers Injection
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_RequestConstructionAndHeaders(t *testing.T) {
	var capturedMethod string
	var capturedPath string
	var capturedAuth string
	var capturedJWT string
	var capturedAPIKey string
	var capturedContentType string
	var capturedAccept string
	var capturedBody domain.OneContractRateRequest

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "one-test-token-777",
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == adapters.OneContractRatesSimulationPath {
			capturedMethod = r.Method
			capturedPath = r.URL.Path
			capturedAuth = r.Header.Get("Authorization")
			capturedJWT = r.Header.Get("jwt")
			capturedAPIKey = r.Header.Get("apikey")
			capturedContentType = r.Header.Get("Content-Type")
			capturedAccept = r.Header.Get("Accept")

			bodyBytes, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(bodyBytes, &capturedBody)

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(sampleOneContractRateResponseJSON))
			return
		}

		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "test-one-apikey",
		ClientID:     "test-one-client-id",
		ClientSecret: "test-one-client-secret-very-secure",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"token_url": server.URL + "/oauth/accesstoken",
		},
	}

	req := domain.OneContractRateRequest{
		PorCode:              "CNANJ",
		DelCode:              "NLRTM",
		ReceiveTerm:          "CY",
		DeliveryTerm:         "CY",
		EffectiveDate:        "2024-05-01",
		ContractNumber:       "SINN00782A",
		CargoType:            "GC",
		ContainerSize:        []string{"D2", "D4", "D5"},
		NamedAccountCustomer: "ACME",
	}

	resp, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, resp)

	// Verify HTTP Request details
	assert.Equal(t, http.MethodPost, capturedMethod)
	assert.Equal(t, "/pricing/simulation/rateDetails", capturedPath)
	assert.Equal(t, "Bearer one-test-token-777", capturedAuth)
	assert.NotEmpty(t, capturedJWT, "jwt header must be present")
	assert.Equal(t, "test-one-apikey", capturedAPIKey)
	assert.Equal(t, "application/json", capturedContentType)
	assert.Equal(t, "application/json", capturedAccept)

	// Verify Serialized Body
	assert.Equal(t, "CNANJ", capturedBody.PorCode)
	assert.Equal(t, "NLRTM", capturedBody.DelCode)
	assert.Equal(t, "CY", capturedBody.ReceiveTerm)
	assert.Equal(t, "CY", capturedBody.DeliveryTerm)
	assert.Equal(t, "2024-05-01", capturedBody.EffectiveDate)
	assert.Equal(t, "SINN00782A", capturedBody.ContractNumber)
	assert.Equal(t, "GC", capturedBody.CargoType)
	assert.Equal(t, []string{"D2", "D4", "D5"}, capturedBody.ContainerSize)
	assert.Equal(t, "ACME", capturedBody.NamedAccountCustomer)
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Pre-flight Validation Enforcement
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_PreflightValidation(t *testing.T) {
	tm := token.NewTokenManager(http.DefaultClient)
	adapter := adapters.NewOneAdapterWithTokenManager(tm)
	creds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "id",
		ClientSecret: "sec",
		BaseURL:      "http://localhost:9999",
	}

	validReq := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-05-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2"},
	}

	tests := []struct {
		name        string
		modify      func(r *domain.OneContractRateRequest)
		expectedErr string
	}{
		{
			name:        "Missing porCode",
			modify:      func(r *domain.OneContractRateRequest) { r.PorCode = "" },
			expectedErr: "porCode",
		},
		{
			name:        "porCode exceeds 5 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.PorCode = "CNANJ1" },
			expectedErr: "exceeds maximum length of 5",
		},
		{
			name:        "Missing delCode",
			modify:      func(r *domain.OneContractRateRequest) { r.DelCode = "" },
			expectedErr: "delCode",
		},
		{
			name:        "delCode exceeds 5 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.DelCode = "NLRTM9" },
			expectedErr: "exceeds maximum length of 5",
		},
		{
			name:        "Missing receiveTerm",
			modify:      func(r *domain.OneContractRateRequest) { r.ReceiveTerm = "" },
			expectedErr: "receiveTerm",
		},
		{
			name:        "Invalid receiveTerm",
			modify:      func(r *domain.OneContractRateRequest) { r.ReceiveTerm = "RAMP" },
			expectedErr: "Invalid receiveTerm 'RAMP'",
		},
		{
			name:        "Missing deliveryTerm",
			modify:      func(r *domain.OneContractRateRequest) { r.DeliveryTerm = "" },
			expectedErr: "deliveryTerm is required",
		},
		{
			name:        "Invalid deliveryTerm",
			modify:      func(r *domain.OneContractRateRequest) { r.DeliveryTerm = "PORT" },
			expectedErr: "Invalid deliveryTerm 'PORT'",
		},
		{
			name:        "Missing effectiveDate",
			modify:      func(r *domain.OneContractRateRequest) { r.EffectiveDate = "" },
			expectedErr: "effectiveDate is required",
		},
		{
			name:        "Malformed effectiveDate",
			modify:      func(r *domain.OneContractRateRequest) { r.EffectiveDate = "01-05-2024" },
			expectedErr: "Must be in YYYY-MM-DD format",
		},
		{
			name:        "Malformed expirationDate",
			modify:      func(r *domain.OneContractRateRequest) { r.ExpirationDate = "2024/12/31" },
			expectedErr: "Must be in YYYY-MM-DD format",
		},
		{
			name:        "Missing cargoType",
			modify:      func(r *domain.OneContractRateRequest) { r.CargoType = "" },
			expectedErr: "cargoType is required",
		},
		{
			name:        "cargoType exceeds 2 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.CargoType = "GEN" },
			expectedErr: "exceeds maximum length of 2",
		},
		{
			name:        "Empty containerSize slice",
			modify:      func(r *domain.OneContractRateRequest) { r.ContainerSize = []string{} },
			expectedErr: "containerSize array must contain at least one size",
		},
		{
			name:        "Empty item in containerSize slice",
			modify:      func(r *domain.OneContractRateRequest) { r.ContainerSize = []string{"   "} },
			expectedErr: "containerSize array cannot contain only empty strings",
		},
		{
			name:        "contractNumber exceeds 20 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.ContractNumber = "123456789012345678901" },
			expectedErr: "contractNumber '123456789012345678901' exceeds maximum length of 20 characters",
		},
		{
			name:        "commodityCode exceeds 6 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.CommodityCode = "1234567" },
			expectedErr: "commodityCode '1234567' exceeds maximum length of 6 characters",
		},
		{
			name:        "namedAccountCustomer exceeds 100 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.NamedAccountCustomer = strings.Repeat("A", 101) },
			expectedErr: "namedAccountCustomer exceeds maximum length of 100",
		},
		{
			name:        "polCode exceeds 5 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.PolCode = "TOOLONG" },
			expectedErr: "polCode 'TOOLONG' exceeds maximum length of 5 characters",
		},
		{
			name:        "podCode exceeds 5 characters",
			modify:      func(r *domain.OneContractRateRequest) { r.PodCode = "TOOLONG" },
			expectedErr: "podCode 'TOOLONG' exceeds maximum length of 5 characters",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			reqCopy := validReq
			tc.modify(&reqCopy)
			_, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, reqCopy)
			require.Error(t, err)
			assert.Contains(t, err.Error(), tc.expectedErr)

			integErr, ok := err.(*domain.IntegrationError)
			require.True(t, ok)
			assert.Equal(t, domain.ErrCodeInvalidRequest, integErr.ErrorCode)
			assert.Equal(t, http.StatusBadRequest, integErr.HTTPStatus)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Capability Check Enforcement
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_CapabilityCheck(t *testing.T) {
	// Adapter without CapContractRates
	bareAdapter := &adapters.OneAdapter{
		BaseAdapter: adapters.BaseAdapter{
			Code:         "ONE",
			CarrierSCAC:  "ONEY",
			Capabilities: []domain.Capability{domain.CapTracking},
		},
	}

	creds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "id",
		ClientSecret: "sec",
		BaseURL:      "http://localhost:9999",
	}

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-05-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2"},
	}

	_, err := bareAdapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "CONTRACT_RATES")

	// Same check on GetContractRates
	_, err2 := bareAdapter.GetContractRates(context.Background(), creds, domain.EnvSandbox, domain.ContractRateRequest{
		RateRequest: domain.RateRequest{
			OriginPort:      "CNANJ",
			DestinationPort: "NLRTM",
		},
	})
	require.Error(t, err2)
	assert.Contains(t, err2.Error(), "CONTRACT_RATES")
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Successful Rate Inquiry Full Response Decoding
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_SuccessfulRateInquiry(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "one-test-token-888",
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleOneContractRateResponseJSON))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "test-key",
		ClientID:     "test-id",
		ClientSecret: "test-secret-hs256",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"token_url": server.URL + "/oauth/accesstoken",
		},
	}

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-01-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2", "D4", "D5"},
	}

	resp, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, resp)
	require.Len(t, resp.Contents, 1)
	require.Len(t, resp.Contents[0], 1)

	record := resp.Contents[0][0]

	// Verify Contract
	assert.Equal(t, "SINN00782A", record.Contract.ContractNumber)
	assert.Equal(t, "ACME GLOBAL FORWARDING", record.Contract.ContractCustomerName)
	assert.Equal(t, "Ocean Network Express", record.Contract.CarrierName)
	assert.Equal(t, "ONEY", record.Contract.CarrierCode)
	assert.Equal(t, float64(475), record.Contract.Amendment)
	assert.Equal(t, "2024-01-01", record.Contract.ContractEffectiveDate)
	assert.Equal(t, "2024-12-31", record.Contract.ContractExpirationDate)
	assert.Equal(t, "ACME", record.Contract.NamedAccountCustomer)

	// Verify InternalInformation
	require.NotNil(t, record.InternalInformation)
	assert.Equal(t, "CNANJ-NLRTM", record.InternalInformation.End2EndRoute)
	assert.Equal(t, "Direct", record.InternalInformation.RouteType)
	assert.Equal(t, "TP", record.InternalInformation.ServiceScope)

	// Verify Route
	assert.Equal(t, "CNANJ", record.Route.PlaceOfReceipt)
	assert.Equal(t, "NLRTM", record.Route.Delivery)
	assert.Equal(t, "CY", record.Route.ReceiveTerm)
	assert.Equal(t, "CY", record.Route.DeliveryTerm)
	assert.Equal(t, float64(28), record.Route.TransitTime)
	assert.Equal(t, []string{"CNSHA"}, record.Route.OriginVia)
	assert.Equal(t, []string{"NLRTM"}, record.Route.DestinationVia)

	// Verify GroupCommodity
	assert.Equal(t, "GC01", record.GroupCommodity.GroupCommodityCode)
	assert.Equal(t, "General Cargo", record.GroupCommodity.GroupCommodityName)
	require.Len(t, record.GroupCommodity.Commodity, 1)
	assert.Equal(t, "ELECTRONICS", record.GroupCommodity.Commodity[0].CommodityName)
	assert.Equal(t, "847130", record.GroupCommodity.Commodity[0].CommodityCode)

	// Verify Rates
	require.Len(t, record.Rate, 3)

	// D2 (20ft)
	d2 := record.Rate[0]
	assert.Equal(t, 1610.0, d2.OceanFreight)
	assert.Equal(t, "USD", d2.OftCurrency)
	assert.Equal(t, "D2", d2.RatingUnit)
	assert.Equal(t, "P", d2.FreightTerm)
	assert.Equal(t, "9999-12-31", d2.RateExpirationDate)
	require.Len(t, d2.OriginArbitrary, 1)
	assert.Equal(t, 150.0, d2.OriginArbitrary[0].ChargeAmount)
	require.Len(t, d2.DestinationArbitrary, 1)
	assert.Equal(t, 200.0, d2.DestinationArbitrary[0].ChargeAmount)
	require.Len(t, d2.Surcharge, 4)

	// D4 (40ft)
	d4 := record.Rate[1]
	assert.Equal(t, 2100.0, d4.OceanFreight)
	assert.Equal(t, "D4", d4.RatingUnit)

	// D5 (40HC)
	d5 := record.Rate[2]
	assert.Equal(t, 2250.0, d5.OceanFreight)
	assert.Equal(t, "D5", d5.RatingUnit)

	// Verify DemurrageDetention
	require.Len(t, record.DemurrageDetention, 1)
	assert.Equal(t, float64(14), record.DemurrageDetention[0].FreeTime)
	assert.Equal(t, "Contract", record.DemurrageDetention[0].Source)
	assert.Equal(t, "", record.DemurrageDetention[0].ExpirationDate)
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Polymorphic Amendment & Open-ended Expiration Dates
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_PolymorphicAmendmentAndOpenDates(t *testing.T) {
	// 1. String amendment
	strAmendmentJSON := []byte(`{
		"contents": [[{
			"contract": {
				"contractNumber": "CTR-STR",
				"carrierName": "ONE",
				"amendment": "890"
			},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{"oceanFreight": 1000.0, "oftCurrency": "USD", "ratingUnit": "D2"}]
		}]]
	}`)
	resp1, err1 := domain.ParseOneContractRateResponse(strAmendmentJSON)
	require.NoError(t, err1)
	assert.Equal(t, float64(890), resp1.Contents[0][0].Contract.Amendment)

	// 2. Numeric amendment
	numAmendmentJSON := []byte(`{
		"contents": [[{
			"contract": {
				"contractNumber": "CTR-NUM",
				"carrierName": "ONE",
				"amendment": 123
			},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{"oceanFreight": 1000.0, "oftCurrency": "USD", "ratingUnit": "D2"}]
		}]]
	}`)
	resp2, err2 := domain.ParseOneContractRateResponse(numAmendmentJSON)
	require.NoError(t, err2)
	assert.Equal(t, float64(123), resp2.Contents[0][0].Contract.Amendment)

	// 3. Open-ended "9999-12-31" and empty DemurrageDetention expiration date
	openDatesJSON := []byte(`{
		"contents": [[{
			"contract": {"contractNumber": "CTR-OPEN"},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{
				"oceanFreight": 1500.0,
				"oftCurrency": "USD",
				"ratingUnit": "D2",
				"rateExpirationDate": "9999-12-31"
			}],
			"demurrageDetention": [{
				"freeTime": 21,
				"expirationDate": ""
			}]
		}]]
	}`)
	resp3, err3 := domain.ParseOneContractRateResponse(openDatesJSON)
	require.NoError(t, err3)
	assert.Equal(t, "9999-12-31", resp3.Contents[0][0].Rate[0].RateExpirationDate)
	assert.Equal(t, "", resp3.Contents[0][0].DemurrageDetention[0].ExpirationDate)

	normalized := adapters.NormalizeOneContractRates("ONEY", resp3, nil)
	require.Len(t, normalized, 1)
	assert.Equal(t, 9999, normalized[0].ValidUntil.Year())
	assert.Equal(t, 21, normalized[0].FreeDays)
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Financial Precision & Normalization Rules
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_FinancialPrecisionAndNormalization(t *testing.T) {
	resp, err := domain.ParseOneContractRateResponse([]byte(sampleOneContractRateResponseJSON))
	require.NoError(t, err)

	req := domain.ContractRateRequest{
		RateRequest: domain.RateRequest{
			OriginPort:      "CNANJ",
			DestinationPort: "NLRTM",
			EquipmentType:   "20GP",
		},
		ContractNumber: "SINN00782A",
	}

	normalized := adapters.NormalizeOneContractRates("ONEY", resp, &req)
	require.Len(t, normalized, 3, "should produce rates for D2, D4, D5")

	// Find D2 rate (20GP)
	var d2Rate domain.NormalizedCarrierRate
	var foundD2 bool
	for _, r := range normalized {
		if r.EquipmentType == "20GP" {
			d2Rate = r
			foundD2 = true
			break
		}
	}
	require.True(t, foundD2, "20GP rate must be produced")

	// Verification of D2 Financial Calculation:
	// OceanFreight: 1610.0
	// OriginArbitrary: 150.0
	// DestinationArbitrary: 200.0
	// Surcharges:
	//   OBS: 180.0, inclusive="Y" -> NOT added to TotalBuyPrice or charges
	//   THL: 120.0, inclusive="N" -> originCharges (+120)
	//   THD: 130.0, inclusive="N" -> destCharges (+130)
	//   DOC: 50.0,  inclusive="N" -> otherSubjectTo (+50)
	// Total originCharges: 150 + 120 = 270.0
	// Total destCharges:   200 + 130 = 330.0
	// TotalBuyPrice: 1610 (oceanFreight) + 270 (origin) + 330 (dest) + 50 (doc) = 2260.0
	assert.Equal(t, 1610.0, d2Rate.OceanFreight, "base ocean freight must match")
	assert.Equal(t, 270.0, d2Rate.OriginCharges, "origin charges must include origin arbitrary + THL")
	assert.Equal(t, 330.0, d2Rate.DestinationCharges, "destination charges must include dest arbitrary + THD")
	assert.Equal(t, 2260.0, d2Rate.TotalBuyPrice, "TotalBuyPrice must NOT double-count inclusive OBS ($180)!")
	assert.NotEqual(t, 2440.0, d2Rate.TotalBuyPrice, "TotalBuyPrice must not be 2440 (which double-counts OBS)")

	assert.Equal(t, "USD", d2Rate.Currency)
	assert.Equal(t, "CNANJ", d2Rate.OriginPort)
	assert.Equal(t, "NLRTM", d2Rate.DestinationPort)
	assert.Equal(t, "CNSHA,NLRTM", d2Rate.ViaPort)
	assert.Equal(t, 28, d2Rate.TransitDays)
	assert.Equal(t, 14, d2Rate.FreeDays)
	assert.True(t, d2Rate.IsContractRate)
	assert.Equal(t, "ONEY", d2Rate.CarrierSCAC)
	assert.Equal(t, "Ocean Network Express", d2Rate.CarrierName)

	// Multi-Currency Isolation Check
	multiCurrencyJSON := []byte(`{
		"contents": [[{
			"contract": {"contractNumber": "CTR-MC"},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{
				"oceanFreight": 2000.0,
				"oftCurrency": "USD",
				"ratingUnit": "D2",
				"surcharge": [
					{
						"inclusive": "N",
						"chargeCode": "EUR_FEE",
						"chargeAmount": 100.0,
						"currency": "EUR",
						"usdChargeAmount": 0.0
					},
					{
						"inclusive": "N",
						"chargeCode": "EUR_WITH_USD",
						"chargeAmount": 100.0,
						"currency": "EUR",
						"usdChargeAmount": 110.0
					}
				]
			}]
		}]]
	}`)
	respMC, errMC := domain.ParseOneContractRateResponse(multiCurrencyJSON)
	require.NoError(t, errMC)

	normMC := adapters.NormalizeOneContractRates("ONEY", respMC, nil)
	require.Len(t, normMC, 1)

	// EUR_FEE without usdChargeAmount must NOT be summed (preserving currency boundary)
	// EUR_WITH_USD with usdChargeAmount=110.0 CAN be safely summed
	// TotalBuyPrice = 2000 + 110 = 2110 (NOT 2210!)
	assert.Equal(t, 2110.0, normMC[0].TotalBuyPrice, "must not blindly sum native EUR into USD")
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Multi-Container-Size Mapping
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_MultiContainerSizeMapping(t *testing.T) {
	// Canonical to ONE codes
	assert.Equal(t, []string{"D2"}, adapters.MapCanonicalEquipmentToONECodes("20GP"))
	assert.Equal(t, []string{"D2"}, adapters.MapCanonicalEquipmentToONECodes("20FT"))
	assert.Equal(t, []string{"D4"}, adapters.MapCanonicalEquipmentToONECodes("40GP"))
	assert.Equal(t, []string{"D5"}, adapters.MapCanonicalEquipmentToONECodes("40HC"))
	assert.Equal(t, []string{"D5"}, adapters.MapCanonicalEquipmentToONECodes("40HQ"))
	assert.Equal(t, []string{"R2"}, adapters.MapCanonicalEquipmentToONECodes("20RF"))
	assert.Equal(t, []string{"R5"}, adapters.MapCanonicalEquipmentToONECodes("40HR"))
	assert.Equal(t, []string{"D2"}, adapters.MapCanonicalEquipmentToONECodes("D2"))
	assert.Equal(t, []string{"D4"}, adapters.MapCanonicalEquipmentToONECodes("D4"))
	assert.Equal(t, []string{"D5"}, adapters.MapCanonicalEquipmentToONECodes("D5"))
	assert.Equal(t, []string{"D2", "D4", "D5"}, adapters.MapCanonicalEquipmentToONECodes(""))

	// ONE codes to Canonical
	assert.Equal(t, "20GP", adapters.MapONERatingUnitToCanonicalEquipment("D2"))
	assert.Equal(t, "40GP", adapters.MapONERatingUnitToCanonicalEquipment("D4"))
	assert.Equal(t, "40HC", adapters.MapONERatingUnitToCanonicalEquipment("D5"))
	assert.Equal(t, "20RF", adapters.MapONERatingUnitToCanonicalEquipment("R2"))
	assert.Equal(t, "40HR", adapters.MapONERatingUnitToCanonicalEquipment("R5"))
	assert.Equal(t, "UNKNOWN", adapters.MapONERatingUnitToCanonicalEquipment("UNKNOWN"))
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Automatic 401 Token Refresh & Single Retry
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_Automatic401RefreshAndRetry(t *testing.T) {
	var tokenRequests int32
	var rateRequests int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			count := atomic.AddInt32(&tokenRequests, 1)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": fmt.Sprintf("one-token-gen-%d", count),
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == adapters.OneContractRatesSimulationPath {
			reqNum := atomic.AddInt32(&rateRequests, 1)
			authHeader := r.Header.Get("Authorization")

			// First request with token 1 returns 401 Unauthorized
			if reqNum == 1 {
				assert.Equal(t, "Bearer one-token-gen-1", authHeader)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"error": "invalid_token", "error_description": "The access token expired"}`))
				return
			}

			// Second retry request with refreshed token 2 succeeds
			if reqNum == 2 {
				assert.Equal(t, "Bearer one-token-gen-2", authHeader)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(sampleOneContractRateResponseJSON))
				return
			}

			t.Errorf("Unexpected rate request count: %d", reqNum)
			w.WriteHeader(http.StatusInternalServerError)
			return
		}

		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one-key",
		ClientID:     "one-client-id",
		ClientSecret: "one-secret-for-jwt-signing-001",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"token_url": server.URL + "/oauth/accesstoken",
		},
	}

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-01-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2"},
	}

	resp, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, int32(2), atomic.LoadInt32(&tokenRequests), "must request initial token and exactly 1 refresh token")
	assert.Equal(t, int32(2), atomic.LoadInt32(&rateRequests), "must execute initial request and exactly 1 retry request")
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. 401 Retry Failure (No Infinite Loops)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_401RetryFailure(t *testing.T) {
	var rateRequests int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "one-permanent-bad-token",
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == adapters.OneContractRatesSimulationPath {
			atomic.AddInt32(&rateRequests, 1)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error": "unauthorized", "error_description": "Invalid credentials persistently"}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one-key",
		ClientID:     "one-client-id",
		ClientSecret: "one-secret-for-jwt-signing-002",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"token_url": server.URL + "/oauth/accesstoken",
		},
	}

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-01-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2"},
	}

	_, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
	require.Error(t, err)

	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeAuthFailed, integErr.ErrorCode)
	assert.Equal(t, http.StatusUnauthorized, integErr.HTTPStatus)
	assert.False(t, integErr.Retryable)

	assert.Equal(t, int32(2), atomic.LoadInt32(&rateRequests), "must stop after exactly 1 retry (no infinite loop)")
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. HTTP Error Mapping
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_HTTPErrors(t *testing.T) {
	tests := []struct {
		name             string
		statusCode       int
		responseBody     string
		expectedCode     string
		expectedRetry    bool
		expectedMsgMatch string
	}{
		{
			name:             "HTTP 400 Bad Request with property error",
			statusCode:       http.StatusBadRequest,
			responseBody:     `{"errors": [{"errorCodeMessage": "Invalid place of receipt", "property": "porCode"}]}`,
			expectedCode:     domain.ErrCodeInvalidRequest,
			expectedRetry:    false,
			expectedMsgMatch: "Invalid place of receipt (property: porCode)",
		},
		{
			name:             "HTTP 403 Forbidden",
			statusCode:       http.StatusForbidden,
			responseBody:     `{"message": "Rate inquiry forbidden for this API key"}`,
			expectedCode:     domain.ErrCodeForbidden,
			expectedRetry:    false,
			expectedMsgMatch: "Rate inquiry forbidden",
		},
		{
			name:             "HTTP 404 Not Found",
			statusCode:       http.StatusNotFound,
			responseBody:     `{"details": "No active contract found for SINN00782A on this corridor"}`,
			expectedCode:     domain.ErrCodeNotFound,
			expectedRetry:    false,
			expectedMsgMatch: "No active contract found",
		},
		{
			name:             "HTTP 422 Unprocessable Entity",
			statusCode:       http.StatusUnprocessableEntity,
			responseBody:     `{"message": "Container size D9 is not supported on this trade"}`,
			expectedCode:     domain.ErrCodeInvalidRequest,
			expectedRetry:    false,
			expectedMsgMatch: "Container size D9 is not supported",
		},
		{
			name:             "HTTP 429 Too Many Requests",
			statusCode:       http.StatusTooManyRequests,
			responseBody:     `{"message": "Rate limit exceeded"}`,
			expectedCode:     domain.ErrCodeRateLimited,
			expectedRetry:    true,
			expectedMsgMatch: "rate limit exceeded",
		},
		{
			name:             "HTTP 500 Internal Server Error",
			statusCode:       http.StatusInternalServerError,
			responseBody:     `{"message": "ONE internal tariff engine crashed"}`,
			expectedCode:     domain.ErrCodeUnavailable,
			expectedRetry:    true,
			expectedMsgMatch: "ONE internal tariff engine crashed",
		},
		{
			name:             "HTTP 502 Bad Gateway",
			statusCode:       http.StatusBadGateway,
			responseBody:     `502 Bad Gateway from Cloudflare Proxy`,
			expectedCode:     domain.ErrCodeUnavailable,
			expectedRetry:    true,
			expectedMsgMatch: "502 Bad Gateway",
		},
		{
			name:             "HTTP 503 Service Unavailable",
			statusCode:       http.StatusServiceUnavailable,
			responseBody:     `Maintenance in progress`,
			expectedCode:     domain.ErrCodeUnavailable,
			expectedRetry:    true,
			expectedMsgMatch: "Maintenance in progress",
		},
		{
			name:             "HTTP 504 Gateway Timeout",
			statusCode:       http.StatusGatewayTimeout,
			responseBody:     `Gateway timeout`,
			expectedCode:     domain.ErrCodeTimeout,
			expectedRetry:    true,
			expectedMsgMatch: "timed out",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if strings.Contains(r.URL.Path, "accesstoken") {
					w.Header().Set("Content-Type", "application/json")
					_ = json.NewEncoder(w).Encode(map[string]interface{}{
						"access_token": "one-valid-token",
						"token_type":   "BearerToken",
						"expires_in":   "3600",
					})
					return
				}

				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			tm := token.NewTokenManager(server.Client())
			adapter := adapters.NewOneAdapterWithTokenManager(tm)

			creds := domain.DecryptedCredentials{
				APIKey:       "one-key",
				ClientID:     "one-client-id",
				ClientSecret: "one-secret-for-jwt-signing-003",
				BaseURL:      server.URL,
				ExtraOptions: map[string]interface{}{
					"token_url": server.URL + "/oauth/accesstoken",
				},
			}

			req := domain.OneContractRateRequest{
				PorCode:       "CNANJ",
				DelCode:       "NLRTM",
				ReceiveTerm:   "CY",
				DeliveryTerm:  "CY",
				EffectiveDate: "2024-01-01",
				CargoType:     "GC",
				ContainerSize: []string{"D2"},
			}

			_, err := adapter.GetOneContractRates(context.Background(), creds, domain.EnvSandbox, req)
			require.Error(t, err)

			integErr, ok := err.(*domain.IntegrationError)
			require.True(t, ok, "err must be *domain.IntegrationError")
			assert.Equal(t, tc.expectedCode, integErr.ErrorCode)
			assert.Equal(t, tc.expectedRetry, integErr.Retryable)
			assert.Contains(t, integErr.Error(), tc.expectedMsgMatch)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. CarrierAdapter Generic Interface: GetContractRates
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_CarrierAdapterGenericInterface(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "one-token-generic",
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleOneContractRateResponseJSON))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one-key",
		ClientID:     "one-client-id",
		ClientSecret: "one-secret-for-jwt-signing-generic",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"token_url": server.URL + "/oauth/accesstoken",
		},
	}

	// 1. Missing Origin Port Validation
	_, errMissingOrigin := adapter.GetContractRates(context.Background(), creds, domain.EnvSandbox, domain.ContractRateRequest{
		RateRequest: domain.RateRequest{
			DestinationPort: "NLRTM",
		},
	})
	require.Error(t, errMissingOrigin)
	assert.Contains(t, errMissingOrigin.Error(), "OriginPort (UN/LOCODE) is required")

	// 2. Missing Destination Port Validation
	_, errMissingDest := adapter.GetContractRates(context.Background(), creds, domain.EnvSandbox, domain.ContractRateRequest{
		RateRequest: domain.RateRequest{
			OriginPort: "CNANJ",
		},
	})
	require.Error(t, errMissingDest)
	assert.Contains(t, errMissingDest.Error(), "DestinationPort (UN/LOCODE) is required")

	// 3. Successful Generic Call
	rates, err := adapter.GetContractRates(context.Background(), creds, domain.EnvSandbox, domain.ContractRateRequest{
		RateRequest: domain.RateRequest{
			OriginPort:      "CNANJ",
			DestinationPort: "NLRTM",
			EquipmentType:   "40HC",
			ValidDate:       time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC),
		},
		ContractNumber: "SINN00782A",
		AccountID:      "ACME",
	})
	require.NoError(t, err)
	require.NotEmpty(t, rates)

	assert.Equal(t, "ONEY", rates[0].CarrierSCAC)
	assert.Equal(t, "Ocean Network Express", rates[0].CarrierName)
	assert.Equal(t, "CNANJ", rates[0].OriginPort)
	assert.Equal(t, "NLRTM", rates[0].DestinationPort)
	assert.True(t, rates[0].IsContractRate)
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. Regression Safety: Track & Trace, Schedules, MSC Coexistence
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Adapter_RegressionSafety(t *testing.T) {
	adapter := adapters.NewOneAdapterWithTokenManager(nil)

	// Verify all 3 ONE capabilities are advertised
	assert.True(t, adapter.SupportsCapability(domain.CapTracking))
	assert.True(t, adapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, adapter.SupportsCapability(domain.CapContractRates))
	assert.False(t, adapter.SupportsCapability(domain.CapBooking))

	// Verify MSC adapter also retains capabilities
	mscAdapter := adapters.NewMscAdapter()
	assert.True(t, mscAdapter.SupportsCapability(domain.CapContractRates))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapTracking))
}
