package carrier_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ─────────────────────────────────────────────────────────────────────────────
// Test Helpers & Mock Fixtures for ONE Contract Rates Persistence
// ─────────────────────────────────────────────────────────────────────────────

func setupOneContractRatesTestEnv(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock, carrierRepo.CarrierRepository, carrierService.CarrierService, string) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)

	db := sqlx.NewDb(mockDB, "sqlmock")
	encKey := "TestCarrierKey32BytesLongSecret!"
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)
	svc.SetDB(db)

	return db, mock, repo, svc, encKey
}

func mockOneRatesIntegrationRow(orgID, integrationID int64, encKey string, baseURL string) *sqlmock.Rows {
	creds := map[string]interface{}{
		"client_id":     "one-test-client-id",
		"client_secret": "one-test-client-secret",
		"api_key":       "one-test-api-key",
		"token_url":     baseURL + "/v1/oauth/accesstoken",
		"base_url":      baseURL,
	}
	credsJSON, _ := json.Marshal(creds)
	encryptedCreds, _ := crypto.Encrypt(string(credsJSON), encKey)
	capsJSON := `["CONTRACT_RATES", "COMMERCIAL_SCHEDULES", "TRACKING"]`

	return sqlmock.NewRows([]string{
		"id", "org_id", "carrier_provider_id", "carrier_scac", "carrier_name", "connection_method",
		"environment", "connection_status", "is_active", "credentials_json", "encrypted_credentials",
		"credential_mask", "capabilities", "config_options", "sync_status", "last_synced_at",
		"last_success_at", "last_failure_at", "last_error", "failed_attempts", "error_details",
		"next_retry_time", "created_at", "updated_at",
	}).AddRow(
		integrationID, orgID, nil, "ONEY", "Ocean Network Express", "API",
		"SANDBOX", "CONNECTED", true, nil, encryptedCreds,
		`{"client_id": "one-test-client-id"}`, capsJSON, "{}", "IDLE", nil,
		nil, nil, nil, 0, nil, nil, time.Now(), time.Now(),
	)
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Data Mapping: Nested Response & Grouping Preservation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_DataMapping(t *testing.T) {
	resp, err := domain.ParseOneContractRateResponse([]byte(sampleOneContractRateResponseJSON))
	require.NoError(t, err)

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-01-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2", "D4", "D5"},
	}

	inqTime := time.Date(2024, 5, 1, 10, 0, 0, 0, time.UTC)
	inqID := "INQ-TEST-001"
	integrationID := int64(42)

	records := domain.MapOneRateResponseToDbRecords(100, &integrationID, "ONE", "ONEY", inqID, req, resp, inqTime)
	require.Len(t, records, 1)

	rec := records[0]

	// 1. Verify Rate Record Header
	assert.Equal(t, int64(100), rec.Rate.OrgID)
	assert.Equal(t, &integrationID, rec.Rate.CarrierIntegrationID)
	assert.Equal(t, inqID, rec.Rate.InquiryID)
	assert.Equal(t, "ONE", rec.Rate.CarrierCode)
	assert.Equal(t, "ONEY", rec.Rate.CarrierSCAC)
	assert.Equal(t, 0, rec.Rate.GroupIndex)
	assert.Equal(t, 0, rec.Rate.RecordIndex)
	assert.Equal(t, "SINN00782A", rec.Rate.ContractNumber)
	assert.Equal(t, float64(475), rec.Rate.Amendment)
	assert.Equal(t, "ACME GLOBAL FORWARDING", *rec.Rate.CustomerName)
	assert.Equal(t, "ACME", *rec.Rate.NamedAccount)
	assert.Equal(t, "CNANJ", rec.Rate.PlaceOfReceipt)
	assert.Equal(t, "NLRTM", rec.Rate.PlaceOfDelivery)
	assert.Equal(t, "CY", rec.Rate.ReceiveTerm)
	assert.Equal(t, "CY", rec.Rate.DeliveryTerm)
	assert.Equal(t, "GC", rec.Rate.CargoType)
	assert.Equal(t, 28, *rec.Rate.TransitTimeDays)
	assert.Equal(t, "CNANJ-WATER-CNSHA-FE4-NLRTM", *rec.Rate.RouteNote)
	assert.Equal(t, "CNSHA", *rec.Rate.OriginVia)
	assert.Equal(t, "NLRTM", *rec.Rate.DestinationVia)
	assert.Equal(t, "CNANJ-NLRTM", *rec.Rate.EndToEndRoute)
	assert.Equal(t, "Direct", *rec.Rate.RouteType)
	assert.Equal(t, "TP", *rec.Rate.ServiceScope)
	assert.Equal(t, "GC01", *rec.Rate.GroupCommodityCode)
	assert.Equal(t, "General Cargo", *rec.Rate.GroupCommodityName)
	assert.NotEmpty(t, rec.Rate.CommoditiesJSON)
	assert.NotEmpty(t, rec.Rate.DemurrageDetentionJSON)
	assert.NotEmpty(t, rec.Rate.RequestParamsJSON)
	assert.NotEmpty(t, rec.Rate.RawResponseJSON)
	assert.Equal(t, inqTime, rec.Rate.InquiryTime)

	// 2. Verify Rate Details (Container sizes: D2, D4, D5)
	require.Len(t, rec.Details, 3)

	d2 := rec.Details[0].Detail
	assert.Equal(t, "D2", d2.RatingUnit)
	assert.Equal(t, "20GP", d2.EquipmentType)
	assert.Equal(t, 1610.0, d2.OceanFreight)
	assert.Equal(t, "USD", d2.Currency)
	assert.Equal(t, "P", d2.FreightTerm)
	assert.Equal(t, "OFT", d2.ChargeCode)
	assert.Equal(t, 9999, d2.RateExpirationDate.Year())

	// 3. Verify Itemized Charges for D2
	// 1 origin arbitrary, 1 dest arbitrary, 4 surcharges = 6 charges
	require.Len(t, rec.Details[0].Charges, 6)

	// Origin arbitrary
	assert.Equal(t, "ORIGIN_ARBITRARY", rec.Details[0].Charges[0].ChargeCategory)
	assert.Equal(t, "OAR", rec.Details[0].Charges[0].ChargeCode)
	assert.Equal(t, 150.0, rec.Details[0].Charges[0].ChargeAmount)

	// Dest arbitrary
	assert.Equal(t, "DESTINATION_ARBITRARY", rec.Details[0].Charges[1].ChargeCategory)
	assert.Equal(t, "DAR", rec.Details[0].Charges[1].ChargeCode)
	assert.Equal(t, 200.0, rec.Details[0].Charges[1].ChargeAmount)

	// Inclusive surcharge (OBS)
	obs := rec.Details[0].Charges[2]
	assert.Equal(t, "SURCHARGE", obs.ChargeCategory)
	assert.Equal(t, "OBS", obs.ChargeCode)
	assert.Equal(t, 180.0, obs.ChargeAmount)
	assert.Equal(t, "Y", obs.Inclusive, "OBS surcharge must be marked inclusive Y")

	// Subject-to surcharge (THL)
	thl := rec.Details[0].Charges[3]
	assert.Equal(t, "SURCHARGE", thl.ChargeCategory)
	assert.Equal(t, "THL", thl.ChargeCode)
	assert.Equal(t, 120.0, thl.ChargeAmount)
	assert.Equal(t, "N", thl.Inclusive, "THL surcharge must be marked non-inclusive N")
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Repository: SaveOneContractRates with Transaction & Details
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_SaveRepository(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	records := []domain.OneContractRateFullRecord{
		{
			Rate: domain.OneContractRateDbRecord{
				OrgID:          1,
				InquiryID:      "INQ-100",
				CarrierCode:    "ONE",
				CarrierSCAC:    "ONEY",
				ContractNumber: "SINN00782A",
				PlaceOfReceipt: "CNANJ",
				PlaceOfDelivery: "NLRTM",
				RawResponseJSON: []byte(`{"contents":[]}`),
			},
			Details: []domain.OneContractRateDetailAggregate{
				{
					Detail: domain.OneContractRateDetailDbRecord{
						RatingUnit:    "D2",
						EquipmentType: "20GP",
						OceanFreight:  1610.0,
						Currency:      "USD",
					},
					Charges: []domain.OneContractRateChargeDbRecord{
						{
							ChargeCategory: "SURCHARGE",
							ChargeCode:     "THL",
							ChargeAmount:   120.0,
							Currency:       "USD",
							Inclusive:      "N",
						},
					},
				},
			},
		},
	}

	// Expect transaction begin
	mock.ExpectBegin()

	// Expect insert carrier_one_contract_rates
	mock.ExpectExec("INSERT INTO carrier_one_contract_rates").
		WillReturnResult(sqlmock.NewResult(101, 1))

	// Expect delete previous details
	mock.ExpectExec("DELETE FROM carrier_one_contract_rate_details WHERE contract_rate_id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnResult(sqlmock.NewResult(0, 0))

	// Expect insert detail D2
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_details").
		WillReturnResult(sqlmock.NewResult(201, 1))

	// Expect insert charge THL
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_charges").
		WillReturnResult(sqlmock.NewResult(301, 1))

	// Expect transaction commit
	mock.ExpectCommit()

	err := repo.SaveOneContractRates(context.Background(), records)
	require.NoError(t, err)
	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Repository: Transaction Rollback on Failure
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_TransactionRollback(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	records := []domain.OneContractRateFullRecord{
		{
			Rate: domain.OneContractRateDbRecord{
				OrgID:          1,
				InquiryID:      "INQ-100",
				ContractNumber: "SINN00782A",
				PlaceOfReceipt: "CNANJ",
				PlaceOfDelivery: "NLRTM",
			},
			Details: []domain.OneContractRateDetailAggregate{
				{
					Detail: domain.OneContractRateDetailDbRecord{
						RatingUnit: "D2",
					},
				},
			},
		},
	}

	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO carrier_one_contract_rates").
		WillReturnResult(sqlmock.NewResult(101, 1))
	mock.ExpectExec("DELETE FROM carrier_one_contract_rate_details").
		WithArgs(int64(101), int64(1)).
		WillReturnError(errors.New("deadlock encountered"))
	mock.ExpectRollback()

	err := repo.SaveOneContractRates(context.Background(), records)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "deadlock encountered")
	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Repository: GetOneContractRateByID with Tenant Isolation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_GetByID_TenantIsolation(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	rateCols := []string{
		"id", "org_id", "carrier_integration_id", "inquiry_id", "carrier_code", "carrier_scac",
		"group_index", "record_index", "contract_number", "amendment", "customer_name",
		"named_account", "place_of_receipt", "place_of_delivery", "receive_term", "delivery_term",
		"cargo_type", "transit_time_days", "route_note", "origin_via", "destination_via",
		"end_to_end_route", "route_type", "service_scope", "canal", "group_commodity_code",
		"group_commodity_name", "commodities", "demurrage_detention", "contract_effective_date",
		"contract_expiration_date", "request_params", "raw_response", "inquiry_time",
		"created_at", "updated_at",
	}

	// Case 1: Tenant 1 queries ID 101 -> FOUND
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rates WHERE id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnRows(sqlmock.NewRows(rateCols).AddRow(
			101, 1, nil, "INQ-100", "ONE", "ONEY",
			0, 0, "SINN00782A", 475.0, "ACME",
			"ACME", "CNANJ", "NLRTM", "CY", "CY",
			"GC", 28, "Direct note", nil, nil,
			"CNANJ-NLRTM", "Direct", "TP", nil, "GC01",
			"General Cargo", `[]`, `[]`, nil,
			nil, `{}`, `{}`, time.Now(),
			time.Now(), time.Now(),
		))

	detailCols := []string{
		"id", "contract_rate_id", "org_id", "rating_unit", "equipment_type", "ocean_freight",
		"currency", "freight_term", "charge_code", "rate_effective_date", "rate_expiration_date",
		"rate_note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_details WHERE contract_rate_id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnRows(sqlmock.NewRows(detailCols).AddRow(
			201, 101, 1, "D2", "20GP", 1610.0,
			"USD", "P", "OFT", time.Now(), time.Now(),
			nil, time.Now(),
		))

	chargeCols := []string{
		"id", "contract_rate_detail_id", "contract_rate_id", "org_id", "charge_category",
		"charge_code", "charge_amount", "currency", "exchange_ratio", "usd_charge_amount",
		"rating_unit", "freight_term", "inclusive", "effective_date", "expiration_date",
		"note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_charges WHERE contract_rate_id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnRows(sqlmock.NewRows(chargeCols).AddRow(
			301, 201, 101, 1, "SURCHARGE",
			"THL", 120.0, "USD", 1.0, 120.0,
			"BX", "P", "N", nil, nil,
			nil, time.Now(),
		))

	fullRec, err := repo.GetOneContractRateByID(context.Background(), 1, 101)
	require.NoError(t, err)
	require.NotNil(t, fullRec)
	assert.Equal(t, int64(101), fullRec.Rate.ID)
	assert.Equal(t, int64(1), fullRec.Rate.OrgID)
	require.Len(t, fullRec.Details, 1)
	assert.Equal(t, "20GP", fullRec.Details[0].Detail.EquipmentType)
	require.Len(t, fullRec.Details[0].Charges, 1)
	assert.Equal(t, "THL", fullRec.Details[0].Charges[0].ChargeCode)

	// Case 2: Tenant 2 tries to query ID 101 (Tenant 1's record) -> ErrNotFound
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rates WHERE id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(2)).
		WillReturnError(sql.ErrNoRows)

	fullRec2, err2 := repo.GetOneContractRateByID(context.Background(), 2, 101)
	require.Error(t, err2)
	assert.Nil(t, fullRec2)
	assert.Equal(t, carrierRepo.ErrNotFound, err2)

	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Repository: GetOneContractRatesByInquiry (Batch Loading)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_GetByInquiry_BatchLoading(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	rateCols := []string{
		"id", "org_id", "carrier_integration_id", "inquiry_id", "carrier_code", "carrier_scac",
		"group_index", "record_index", "contract_number", "amendment", "customer_name",
		"named_account", "place_of_receipt", "place_of_delivery", "receive_term", "delivery_term",
		"cargo_type", "transit_time_days", "route_note", "origin_via", "destination_via",
		"end_to_end_route", "route_type", "service_scope", "canal", "group_commodity_code",
		"group_commodity_name", "commodities", "demurrage_detention", "contract_effective_date",
		"contract_expiration_date", "request_params", "raw_response", "inquiry_time",
		"created_at", "updated_at",
	}

	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rates WHERE org_id = \\? AND inquiry_id = \\?").
		WithArgs(int64(1), "INQ-MULTI-100").
		WillReturnRows(sqlmock.NewRows(rateCols).
			AddRow(
				101, 1, nil, "INQ-MULTI-100", "ONE", "ONEY",
				0, 0, "SINN00782A", 475.0, "ACME",
				"ACME", "CNANJ", "NLRTM", "CY", "CY",
				"GC", 28, nil, nil, nil,
				nil, nil, nil, nil, nil,
				nil, `[]`, `[]`, nil,
				nil, `{}`, `{}`, time.Now(),
				time.Now(), time.Now(),
			).
			AddRow(
				102, 1, nil, "INQ-MULTI-100", "ONE", "ONEY",
				0, 1, "SINN00782B", 476.0, "ACME",
				"ACME", "CNANJ", "NLRTM", "CY", "CY",
				"GC", 30, nil, nil, nil,
				nil, nil, nil, nil, nil,
				nil, `[]`, `[]`, nil,
				nil, `{}`, `{}`, time.Now(),
				time.Now(), time.Now(),
			))

	detailCols := []string{
		"id", "contract_rate_id", "org_id", "rating_unit", "equipment_type", "ocean_freight",
		"currency", "freight_term", "charge_code", "rate_effective_date", "rate_expiration_date",
		"rate_note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_details WHERE contract_rate_id IN \\(\\?, \\?\\) AND org_id = \\?").
		WithArgs(int64(101), int64(102), int64(1)).
		WillReturnRows(sqlmock.NewRows(detailCols).
			AddRow(201, 101, 1, "D2", "20GP", 1610.0, "USD", "P", "OFT", time.Now(), time.Now(), nil, time.Now()).
			AddRow(202, 102, 1, "D4", "40GP", 2100.0, "USD", "P", "OFT", time.Now(), time.Now(), nil, time.Now()))

	chargeCols := []string{
		"id", "contract_rate_detail_id", "contract_rate_id", "org_id", "charge_category",
		"charge_code", "charge_amount", "currency", "exchange_ratio", "usd_charge_amount",
		"rating_unit", "freight_term", "inclusive", "effective_date", "expiration_date",
		"note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_charges WHERE contract_rate_id IN \\(\\?, \\?\\) AND org_id = \\?").
		WithArgs(int64(101), int64(102), int64(1)).
		WillReturnRows(sqlmock.NewRows(chargeCols).
			AddRow(301, 201, 101, 1, "SURCHARGE", "THL", 120.0, "USD", 1.0, 120.0, "BX", "P", "N", nil, nil, nil, time.Now()).
			AddRow(302, 202, 102, 1, "SURCHARGE", "THD", 130.0, "USD", 1.0, 130.0, "BX", "P", "N", nil, nil, nil, time.Now()))

	records, err := repo.GetOneContractRatesByInquiry(context.Background(), 1, "INQ-MULTI-100")
	require.NoError(t, err)
	require.Len(t, records, 2)
	assert.Equal(t, int64(101), records[0].Rate.ID)
	assert.Equal(t, int64(102), records[1].Rate.ID)
	assert.Equal(t, "20GP", records[0].Details[0].Detail.EquipmentType)
	assert.Equal(t, "40GP", records[1].Details[0].Detail.EquipmentType)

	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Repository: ListOneContractRates & Expired Rate Filtering
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_ListAndFilter(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	// Filter with ActiveOnly = true
	filter := domain.OneContractRateFilter{
		ContractNumber:  "SINN00782A",
		PlaceOfReceipt:  "CNANJ",
		PlaceOfDelivery: "NLRTM",
		ActiveOnly:      true,
		Limit:           10,
		Offset:          0,
	}

	// 1. Count query
	mock.ExpectQuery("SELECT COUNT\\(\\*\\) FROM carrier_one_contract_rates WHERE org_id = \\? AND contract_number = \\? AND place_of_receipt = \\? AND place_of_delivery = \\? AND \\(contract_expiration_date IS NULL OR contract_expiration_date >= CURRENT_DATE\\)").
		WithArgs(int64(1), "SINN00782A", "CNANJ", "NLRTM").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))

	// 2. Select query
	rateCols := []string{
		"id", "org_id", "carrier_integration_id", "inquiry_id", "carrier_code", "carrier_scac",
		"group_index", "record_index", "contract_number", "amendment", "customer_name",
		"named_account", "place_of_receipt", "place_of_delivery", "receive_term", "delivery_term",
		"cargo_type", "transit_time_days", "route_note", "origin_via", "destination_via",
		"end_to_end_route", "route_type", "service_scope", "canal", "group_commodity_code",
		"group_commodity_name", "commodities", "demurrage_detention", "contract_effective_date",
		"contract_expiration_date", "request_params", "raw_response", "inquiry_time",
		"created_at", "updated_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rates WHERE org_id = \\? AND contract_number = \\? AND place_of_receipt = \\? AND place_of_delivery = \\? AND \\(contract_expiration_date IS NULL OR contract_expiration_date >= CURRENT_DATE\\) ORDER BY inquiry_time DESC, id DESC LIMIT \\? OFFSET \\?").
		WithArgs(int64(1), "SINN00782A", "CNANJ", "NLRTM", 10, 0).
		WillReturnRows(sqlmock.NewRows(rateCols).AddRow(
			101, 1, nil, "INQ-ACTIVE-1", "ONE", "ONEY",
			0, 0, "SINN00782A", 475.0, "ACME",
			"ACME", "CNANJ", "NLRTM", "CY", "CY",
			"GC", 28, nil, nil, nil,
			nil, nil, nil, nil, nil,
			nil, `[]`, `[]`, nil,
			nil, `{}`, `{}`, time.Now(),
			time.Now(), time.Now(),
		))

	// 3. Batch details & charges
	detailCols := []string{
		"id", "contract_rate_id", "org_id", "rating_unit", "equipment_type", "ocean_freight",
		"currency", "freight_term", "charge_code", "rate_effective_date", "rate_expiration_date",
		"rate_note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_details WHERE contract_rate_id IN \\(\\?\\) AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnRows(sqlmock.NewRows(detailCols).
			AddRow(201, 101, 1, "D2", "20GP", 1610.0, "USD", "P", "OFT", time.Now(), time.Now(), nil, time.Now()))

	chargeCols := []string{
		"id", "contract_rate_detail_id", "contract_rate_id", "org_id", "charge_category",
		"charge_code", "charge_amount", "currency", "exchange_ratio", "usd_charge_amount",
		"rating_unit", "freight_term", "inclusive", "effective_date", "expiration_date",
		"note", "created_at",
	}
	mock.ExpectQuery("SELECT .+ FROM carrier_one_contract_rate_charges WHERE contract_rate_id IN \\(\\?\\) AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnRows(sqlmock.NewRows(chargeCols))

	results, total, err := repo.ListOneContractRates(context.Background(), 1, filter)
	require.NoError(t, err)
	assert.Equal(t, 1, total)
	require.Len(t, results, 1)
	assert.Equal(t, int64(101), results[0].Rate.ID)

	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Repository: DeleteOneContractRatesByInquiry
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_DeleteByInquiry(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	mock.ExpectExec("DELETE FROM carrier_one_contract_rates WHERE org_id = \\? AND inquiry_id = \\?").
		WithArgs(int64(1), "INQ-TO-DELETE").
		WillReturnResult(sqlmock.NewResult(0, 3))

	err := repo.DeleteOneContractRatesByInquiry(context.Background(), 1, "INQ-TO-DELETE")
	require.NoError(t, err)
	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Service: SearchOneContractRates End-to-End with Persistence
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Service_SearchAndPersist(t *testing.T) {
	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "accesstoken") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "one-svc-test-token",
				"token_type":   "BearerToken",
				"expires_in":   "3600",
			})
			return
		}

		if r.URL.Path == adapters.OneContractRatesSimulationPath {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(sampleOneContractRateResponseJSON))
			return
		}

		w.WriteHeader(http.StatusNotFound)
	}))
	defer mockServer.Close()

	_, mock, _, svc, encKey := setupOneContractRatesTestEnv(t)

	// 1. Mock integration resolution query
	mock.ExpectQuery("SELECT .+ FROM carrier_integrations").
		WithArgs(int64(1), int64(42)).
		WillReturnRows(mockOneRatesIntegrationRow(1, 42, encKey, mockServer.URL))

	// 2. Mock persistence transaction
	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO carrier_one_contract_rates").
		WillReturnResult(sqlmock.NewResult(101, 1))
	mock.ExpectExec("DELETE FROM carrier_one_contract_rate_details WHERE contract_rate_id = \\? AND org_id = \\?").
		WithArgs(int64(101), int64(1)).
		WillReturnResult(sqlmock.NewResult(0, 0))

	// 3 details: D2, D4, D5
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_details").
		WillReturnResult(sqlmock.NewResult(201, 1))
	// 6 charges for D2
	for i := 0; i < 6; i++ {
		mock.ExpectExec("INSERT INTO carrier_one_contract_rate_charges").
			WillReturnResult(sqlmock.NewResult(int64(301+i), 1))
	}
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_details").
		WillReturnResult(sqlmock.NewResult(202, 1))
	// 1 charge for D4
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_charges").
		WillReturnResult(sqlmock.NewResult(307, 1))
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_details").
		WillReturnResult(sqlmock.NewResult(203, 1))
	// 1 charge for D5
	mock.ExpectExec("INSERT INTO carrier_one_contract_rate_charges").
		WillReturnResult(sqlmock.NewResult(308, 1))

	mock.ExpectCommit()

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		ReceiveTerm:   "CY",
		DeliveryTerm:  "CY",
		EffectiveDate: "2024-01-01",
		CargoType:     "GC",
		ContainerSize: []string{"D2", "D4", "D5"},
	}

	apiResp, savedRecords, err := svc.SearchOneContractRates(context.Background(), 1, 42, req, true, true)
	require.NoError(t, err)
	require.NotNil(t, apiResp)
	require.Len(t, apiResp.Contents, 1)

	require.Len(t, savedRecords, 1)
	assert.Equal(t, int64(1), savedRecords[0].Rate.OrgID)
	assert.Equal(t, "SINN00782A", savedRecords[0].Rate.ContractNumber)
	require.Len(t, savedRecords[0].Details, 3)

	assert.NoError(t, mock.ExpectationsWereMet())
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Cache: Tenant Isolation & Invalidation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Service_CacheTenantIsolation(t *testing.T) {
	cache := carrierService.NewScheduleCache(true)

	req := domain.OneContractRateRequest{
		PorCode:       "CNANJ",
		DelCode:       "NLRTM",
		EffectiveDate: "2024-01-01",
		ContractNumber: "SINN00782A",
		CargoType:     "GC",
		ContainerSize: []string{"D2", "D4"},
	}

	// Build key for Org 1 and Org 2
	keyOrg1 := cache.BuildOneContractRatesKey(1, "ONEY", req)
	keyOrg2 := cache.BuildOneContractRatesKey(2, "ONEY", req)

	assert.NotEmpty(t, keyOrg1)
	assert.NotEmpty(t, keyOrg2)
	assert.NotEqual(t, keyOrg1, keyOrg2, "Cache keys must differ across organizations")
	assert.Contains(t, keyOrg1, "one_cr:1:ONEY")
	assert.Contains(t, keyOrg2, "one_cr:2:ONEY")

	sampleResp, _ := domain.ParseOneContractRateResponse([]byte(sampleOneContractRateResponseJSON))

	// Store for Org 1
	cache.SetOneContractRates(keyOrg1, sampleResp, 10*time.Minute)

	// Org 1 hits cache
	cached1, hit1 := cache.GetOneContractRates(keyOrg1)
	assert.True(t, hit1)
	assert.NotNil(t, cached1)

	// Org 2 misses cache (tenant isolation verified!)
	cached2, hit2 := cache.GetOneContractRates(keyOrg2)
	assert.False(t, hit2)
	assert.Nil(t, cached2)

	// Invalidate Org 1
	cache.InvalidateOneContractRates(1, "ONEY")
	_, hit1After := cache.GetOneContractRates(keyOrg1)
	assert.False(t, hit1After, "Org 1 cache must be invalidated")
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. Financial Data Integrity: Multiple Currencies & Inclusive Preservation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_FinancialIntegrityAndCurrencies(t *testing.T) {
	multiCurrencyJSON := []byte(`{
		"contents": [[{
			"contract": {"contractNumber": "CTR-CURR-TEST"},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{
				"oceanFreight": 2500.0,
				"oftCurrency": "USD",
				"ratingUnit": "D2",
				"surcharge": [
					{
						"inclusive": "Y",
						"chargeCode": "OBS",
						"chargeAmount": 150.0,
						"currency": "USD"
					},
					{
						"inclusive": "N",
						"chargeCode": "EUR_TERMINAL",
						"chargeAmount": 180.0,
						"currency": "EUR",
						"exchangeRatio": 1.08,
						"usdChargeAmount": 194.4
					},
					{
						"inclusive": "N",
						"chargeCode": "JPY_CUSTOMS",
						"chargeAmount": 15000.0,
						"currency": "JPY"
					}
				]
			}]
		}]]
	}`)

	resp, err := domain.ParseOneContractRateResponse(multiCurrencyJSON)
	require.NoError(t, err)

	records := domain.MapOneRateResponseToDbRecords(1, nil, "ONE", "ONEY", "INQ-CURR", domain.OneContractRateRequest{}, resp, time.Now())
	require.Len(t, records, 1)

	charges := records[0].Details[0].Charges
	require.Len(t, charges, 3)

	// OBS (USD, Inclusive Y)
	assert.Equal(t, "USD", charges[0].Currency)
	assert.Equal(t, 150.0, charges[0].ChargeAmount)
	assert.Equal(t, "Y", charges[0].Inclusive)

	// EUR_TERMINAL (EUR, Non-inclusive N, with USD equivalent and exchange ratio)
	assert.Equal(t, "EUR", charges[1].Currency)
	assert.Equal(t, 180.0, charges[1].ChargeAmount)
	assert.Equal(t, "N", charges[1].Inclusive)
	require.NotNil(t, charges[1].ExchangeRatio)
	assert.Equal(t, 1.08, *charges[1].ExchangeRatio)
	require.NotNil(t, charges[1].UsdChargeAmount)
	assert.Equal(t, 194.4, *charges[1].UsdChargeAmount)

	// JPY_CUSTOMS (JPY, Non-inclusive N, native JPY preserved without conversion)
	assert.Equal(t, "JPY", charges[2].Currency)
	assert.Equal(t, 15000.0, charges[2].ChargeAmount)
	assert.Equal(t, "N", charges[2].Inclusive)
	assert.Nil(t, charges[2].ExchangeRatio)
	assert.Nil(t, charges[2].UsdChargeAmount)
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. Empty Demurrage/Detention Expiration Date Preservation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_DemurrageDetentionEmptyExpiration(t *testing.T) {
	jsonWithEmptyDND := []byte(`{
		"contents": [[{
			"contract": {"contractNumber": "CTR-DND-TEST"},
			"route": {"placeOfReceipt": "CNANJ", "delivery": "NLRTM"},
			"rate": [{"oceanFreight": 1000.0, "oftCurrency": "USD", "ratingUnit": "D2"}],
			"demurrageDetention": [
				{
					"tariffType": "Tariff Free Time",
					"source": "Tariff",
					"freeTime": 7,
					"expirationDate": ""
				},
				{
					"tariffType": "Contract Free Time",
					"source": "Contract",
					"freeTime": 14,
					"expirationDate": "2024-12-31"
				}
			]
		}]]
	}`)

	resp, err := domain.ParseOneContractRateResponse(jsonWithEmptyDND)
	require.NoError(t, err)

	records := domain.MapOneRateResponseToDbRecords(1, nil, "ONE", "ONEY", "INQ-DND", domain.OneContractRateRequest{}, resp, time.Now())
	require.Len(t, records, 1)

	var dndRules []domain.OneContractDemurrageDetention
	err = json.Unmarshal(records[0].Rate.DemurrageDetentionJSON, &dndRules)
	require.NoError(t, err)
	require.Len(t, dndRules, 2)

	assert.Equal(t, float64(7), dndRules[0].FreeTime)
	assert.Equal(t, "", dndRules[0].ExpirationDate, "Empty expirationDate string must be preserved without parse failure")
	assert.Equal(t, float64(14), dndRules[1].FreeTime)
	assert.Equal(t, "2024-12-31", dndRules[1].ExpirationDate)
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. Regression Safety: MSC Contract Rates Persistence Unaffected
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Persistence_RegressionSafety(t *testing.T) {
	_, mock, repo, _, _ := setupOneContractRatesTestEnv(t)

	// Verify MSC contract rate save works as before
	mscOffer := &domain.MscContractRateRecord{
		OrgID:          1,
		OfferReference: "MSC-OFFER-REGRESSION",
		Version:        1,
		RateHolderCode: "REG_HOLDER",
		FreightAmount:  1800.0,
		FreightCurrency: "USD",
		RawResponseJSON: []byte(`{}`),
	}

	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO carrier_msc_contract_rates").
		WillReturnResult(sqlmock.NewResult(501, 1))
	mock.ExpectExec("DELETE FROM carrier_msc_contract_rate_charges WHERE contract_rate_id = \\? AND org_id = \\?").
		WithArgs(int64(501), int64(1)).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectCommit()

	err := repo.SaveContractRateOffer(context.Background(), mscOffer, nil)
	require.NoError(t, err)
	assert.NoError(t, mock.ExpectationsWereMet())
}
