package domain

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// OneContractRateRequest encapsulates the parameters required by ONE Contract Rate API (POST /pricing/simulation/rateDetails).
type OneContractRateRequest struct {
	PorCode              string      `json:"porCode"`
	ReceiveTerm          string      `json:"receiveTerm"`
	PolCode              string      `json:"polCode,omitempty"`
	PodCode              string      `json:"podCode,omitempty"`
	DelCode              string      `json:"delCode"`
	DeliveryTerm         string      `json:"deliveryTerm"`
	EffectiveDate        string      `json:"effectiveDate"`
	ExpirationDate       string      `json:"expirationDate,omitempty"`
	ContractNumber       string      `json:"contractNumber,omitempty"`
	CargoType            string      `json:"cargoType"`
	ContainerSize        []string    `json:"containerSize"`
	Commodity            string      `json:"commodity,omitempty"`
	CommodityCode        string      `json:"commodityCode,omitempty"`
	NamedAccountCustomer string      `json:"namedAccountCustomer,omitempty"`
	Amendment            interface{} `json:"amendment,omitempty"` // string or number
}

// OneContractRateSearchRequest encapsulates an inquiry request along with persistence and caching flags.
type OneContractRateSearchRequest struct {
	OneContractRateRequest
	Persist     bool `json:"persist"`
	BypassCache bool `json:"bypassCache"`
}

// ValidateOneContractRateRequest enforces mandatory field presence, formatting, and constraints per Swagger 1.3.0.
func ValidateOneContractRateRequest(req OneContractRateRequest) (*OneContractRateRequest, error) {
	por := strings.ToUpper(strings.TrimSpace(req.PorCode))
	del := strings.ToUpper(strings.TrimSpace(req.DelCode))
	recTerm := strings.ToUpper(strings.TrimSpace(req.ReceiveTerm))
	delTerm := strings.ToUpper(strings.TrimSpace(req.DeliveryTerm))
	effDate := strings.TrimSpace(req.EffectiveDate)
	cargo := strings.ToUpper(strings.TrimSpace(req.CargoType))

	// 1. Mandatory Place of Receipt (UN/LOCODE, max 5)
	if por == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"porCode (Place of Receipt UN/LOCODE) is required",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing porCode"),
		)
	}
	if len(por) > 5 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("porCode '%s' exceeds maximum length of 5 characters", por),
			http.StatusBadRequest,
			false,
			fmt.Errorf("porCode length %d > 5", len(por)),
		)
	}

	// 2. Mandatory Place of Delivery (UN/LOCODE, max 5)
	if del == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"delCode (Place of Delivery UN/LOCODE) is required",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing delCode"),
		)
	}
	if len(del) > 5 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("delCode '%s' exceeds maximum length of 5 characters", del),
			http.StatusBadRequest,
			false,
			fmt.Errorf("delCode length %d > 5", len(del)),
		)
	}

	// 3. Receive Term: documented values CY, DOOR
	if recTerm == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"receiveTerm is required (allowed: 'CY', 'DOOR')",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing receiveTerm"),
		)
	}
	if recTerm != "CY" && recTerm != "DOOR" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid receiveTerm '%s'. Documented values: 'CY', 'DOOR'", recTerm),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid receiveTerm %s", recTerm),
		)
	}

	// 4. Delivery Term: documented values CY, DOOR
	if delTerm == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"deliveryTerm is required (allowed: 'CY', 'DOOR')",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing deliveryTerm"),
		)
	}
	if delTerm != "CY" && delTerm != "DOOR" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid deliveryTerm '%s'. Documented values: 'CY', 'DOOR'", delTerm),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid deliveryTerm %s", delTerm),
		)
	}

	// 5. Effective Date: YYYY-MM-DD
	if effDate == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"effectiveDate is required (format: YYYY-MM-DD)",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing effectiveDate"),
		)
	}
	parsedEff, err := time.Parse("2006-01-02", effDate)
	if err != nil {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid effectiveDate '%s'. Must be in YYYY-MM-DD format", effDate),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	// 6. Optional Expiration Date: YYYY-MM-DD and >= effectiveDate
	expDate := strings.TrimSpace(req.ExpirationDate)
	if expDate != "" {
		parsedExp, expErr := time.Parse("2006-01-02", expDate)
		if expErr != nil {
			return nil, NewIntegrationError(
				"ONE",
				"VALIDATE_RATE_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid expirationDate '%s'. Must be in YYYY-MM-DD format", expDate),
				http.StatusBadRequest,
				false,
				expErr,
			)
		}
		if parsedExp.Before(parsedEff) {
			return nil, NewIntegrationError(
				"ONE",
				"VALIDATE_RATE_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("expirationDate '%s' cannot be before effectiveDate '%s'", expDate, effDate),
				http.StatusBadRequest,
				false,
				fmt.Errorf("expiration before effective"),
			)
		}
	}

	// 7. Cargo Type: max 2 chars (e.g. DR, RF)
	if cargo == "" {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"cargoType is required (e.g. 'DR', 'RF')",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing cargoType"),
		)
	}
	if len(cargo) > 2 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("cargoType '%s' exceeds maximum length of 2 characters (e.g. 'DR', 'RF')", cargo),
			http.StatusBadRequest,
			false,
			fmt.Errorf("cargoType length %d > 2", len(cargo)),
		)
	}

	// 8. Container Size: non-empty array
	if len(req.ContainerSize) == 0 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"containerSize array must contain at least one size (e.g. ['20', '40', '40HC'])",
			http.StatusBadRequest,
			false,
			fmt.Errorf("empty containerSize array"),
		)
	}
	cleanSizes := make([]string, 0, len(req.ContainerSize))
	for _, sz := range req.ContainerSize {
		szClean := strings.TrimSpace(sz)
		if szClean != "" {
			cleanSizes = append(cleanSizes, szClean)
		}
	}
	if len(cleanSizes) == 0 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			"containerSize array cannot contain only empty strings",
			http.StatusBadRequest,
			false,
			fmt.Errorf("no valid containerSize values"),
		)
	}

	// 9. Optional fields length validation
	pol := strings.ToUpper(strings.TrimSpace(req.PolCode))
	if len(pol) > 5 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("polCode '%s' exceeds maximum length of 5 characters", pol),
			http.StatusBadRequest,
			false,
			fmt.Errorf("polCode length %d > 5", len(pol)),
		)
	}

	pod := strings.ToUpper(strings.TrimSpace(req.PodCode))
	if len(pod) > 5 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("podCode '%s' exceeds maximum length of 5 characters", pod),
			http.StatusBadRequest,
			false,
			fmt.Errorf("podCode length %d > 5", len(pod)),
		)
	}

	contractNum := strings.TrimSpace(req.ContractNumber)
	if len(contractNum) > 20 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("contractNumber '%s' exceeds maximum length of 20 characters", contractNum),
			http.StatusBadRequest,
			false,
			fmt.Errorf("contractNumber length %d > 20", len(contractNum)),
		)
	}

	commodityCode := strings.TrimSpace(req.CommodityCode)
	if len(commodityCode) > 6 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("commodityCode '%s' exceeds maximum length of 6 characters", commodityCode),
			http.StatusBadRequest,
			false,
			fmt.Errorf("commodityCode length %d > 6", len(commodityCode)),
		)
	}

	namedAccount := strings.TrimSpace(req.NamedAccountCustomer)
	if len(namedAccount) > 100 {
		return nil, NewIntegrationError(
			"ONE",
			"VALIDATE_RATE_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("namedAccountCustomer exceeds maximum length of 100 characters"),
			http.StatusBadRequest,
			false,
			fmt.Errorf("namedAccountCustomer length %d > 100", len(namedAccount)),
		)
	}

	return &OneContractRateRequest{
		PorCode:              por,
		ReceiveTerm:          recTerm,
		PolCode:              pol,
		PodCode:              pod,
		DelCode:              del,
		DeliveryTerm:         delTerm,
		EffectiveDate:        effDate,
		ExpirationDate:       expDate,
		ContractNumber:       contractNum,
		CargoType:            cargo,
		ContainerSize:        cleanSizes,
		Commodity:            strings.TrimSpace(req.Commodity),
		CommodityCode:        commodityCode,
		NamedAccountCustomer: namedAccount,
		Amendment:            req.Amendment,
	}, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// Response Models: ONE Contract Rate API (v1.3.0)
// ─────────────────────────────────────────────────────────────────────────────

// OneContractRateResponse represents the top-level 2D array envelope from POST /pricing/simulation/rateDetails.
type OneContractRateResponse struct {
	Contents [][]OneContractRateRecord `json:"contents"`
	RawJSON  []byte                    `json:"-"`
}

// OneContractRateRecord represents a single contracted rate offer option.
type OneContractRateRecord struct {
	Rate                []OneContractRateDetail         `json:"rate"`
	Contract            OneContractInfo                 `json:"contract"`
	InternalInformation *OneContractInternalInfo        `json:"internalInformation,omitempty"`
	Route               OneContractRoute                `json:"route"`
	GroupCommodity      OneContractGroupCommodity       `json:"groupCommodity"`
	DemurrageDetention  []OneContractDemurrageDetention `json:"demurrageDetention"`
}

// OneContractInfo holds contract header attributes.
type OneContractInfo struct {
	ContractNumber         string  `json:"contractNumber"`
	ContractCustomerName   string  `json:"contractCustomerName"`
	CarrierName            string  `json:"carrierName"`
	CarrierCode            string  `json:"carrierCode,omitempty"`
	Amendment              float64 `json:"-"`
	ContractEffectiveDate  string  `json:"contractEffectiveDate,omitempty"`
	ContractExpirationDate string  `json:"contractExpirationDate,omitempty"`
	NamedAccountCustomer   string  `json:"namedAccountCustomer,omitempty"`
}

// UnmarshalJSON custom unmarshaler for OneContractInfo to safely handle amendment as number or string.
func (c *OneContractInfo) UnmarshalJSON(data []byte) error {
	type Alias OneContractInfo
	aux := struct {
		RawAmendment interface{} `json:"amendment"`
		*Alias
	}{
		Alias: (*Alias)(c),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}

	switch v := aux.RawAmendment.(type) {
	case float64:
		c.Amendment = v
	case int64:
		c.Amendment = float64(v)
	case string:
		vTrim := strings.TrimSpace(v)
		if vTrim != "" {
			if f, err := strconv.ParseFloat(vTrim, 64); err == nil {
				c.Amendment = f
			}
		}
	}

	return nil
}

// OneContractInternalInfo contains ONE operational routing classifications.
type OneContractInternalInfo struct {
	RouteSequence  *float64 `json:"routeSequence,omitempty"`
	End2EndRoute   string   `json:"end2EndRoute,omitempty"`
	RouteType      string   `json:"routeType,omitempty"`
	BulletSequence *float64 `json:"bulletSequence,omitempty"`
	ServiceScope   string   `json:"serviceScope,omitempty"`
	Canal          string   `json:"canal,omitempty"`
}

// OneContractRoute encapsulates corridor, transit duration, and transfer routing details.
type OneContractRoute struct {
	PlaceOfReceipt string   `json:"placeOfReceipt"`
	Delivery       string   `json:"delivery"`
	ReceiveTerm    string   `json:"receiveTerm"`
	DeliveryTerm   string   `json:"deliveryTerm"`
	TransitTime    float64  `json:"transitTime"`
	RouteNote      string   `json:"routeNote,omitempty"`
	OriginVia      []string `json:"originVia,omitempty"`
	DestinationVia []string `json:"destinationVia,omitempty"`
}

// OneContractGroupCommodity contains freight classification group and itemized commodities.
type OneContractGroupCommodity struct {
	GroupCommodityCode string                 `json:"groupCommodityCode"`
	GroupCommodityName string                 `json:"groupCommodityName"`
	Commodity          []OneContractCommodity `json:"commodity"`
}

// OneContractCommodity represents a specific commodity line.
type OneContractCommodity struct {
	CommodityName string `json:"commodityName"`
	CommodityCode string `json:"commodityCode"`
}

// OneContractRateDetail represents base ocean freight and itemized surcharges for a specific container size.
type OneContractRateDetail struct {
	OceanFreight         float64                      `json:"oceanFreight"`
	OftCurrency          string                       `json:"oftCurrency"`
	RatingUnit           string                       `json:"ratingUnit"` // e.g. "D2", "D4", "D5"
	FreightTerm          string                       `json:"freightTerm"` // "P" (Prepaid), "C" (Collect)
	ChargeCode           string                       `json:"chargeCode"`  // "OFT"
	RateEffectiveDate    string                       `json:"rateEffectiveDate"`
	RateExpirationDate   string                       `json:"rateExpirationDate"`
	RateNote             string                       `json:"rateNote,omitempty"`
	OriginArbitrary      []OneContractArbitraryCharge `json:"originArbitrary,omitempty"`
	DestinationArbitrary []OneContractArbitraryCharge `json:"destinationArbitrary,omitempty"`
	Surcharge            []OneContractSurcharge       `json:"surcharge"`
}

// OneContractArbitraryCharge represents an origin or destination arbitrary charge (feeder/inland).
type OneContractArbitraryCharge struct {
	ChargeAmount                  float64 `json:"chargeAmount,omitempty"`
	Currency                      string  `json:"currency,omitempty"`
	ChargeCode                    string  `json:"chargeCode,omitempty"`
	RatingUnit                    string  `json:"ratingUnit,omitempty"`
	FreightTerm                   string  `json:"freightTerm,omitempty"`
	OriginArbitraryEffectiveDate  string  `json:"originArbitraryEffectiveDate,omitempty"`
	OriginArbitraryExpirationDate string  `json:"originArbitraryExpirationDate,omitempty"`
	ArbitraryNote                 string  `json:"arbitraryNote,omitempty"`
}

// OneContractSurcharge represents an itemized accessorial surcharge.
type OneContractSurcharge struct {
	Inclusive               string  `json:"inclusive"` // "Y" (Inclusive), "N" (Subject to), "C" (Combined)
	ChargeCode              string  `json:"chargeCode"`
	ChargeAmount            float64 `json:"chargeAmount"`
	Currency                string  `json:"currency"`
	ExchangeRatio           float64 `json:"exchangeRatio"`
	UsdChargeAmount         float64 `json:"usdChargeAmount"`
	RatingUnit              string  `json:"ratingUnit"` // e.g. "BX", "BL", "PC", "20", "40"
	FreightTerm             string  `json:"freightTerm"` // "P" (Prepaid), "C" (Collect)
	SurchargeEffectiveDate  string  `json:"surchargeEffectiveDate"`
	SurchargeExpirationDate string  `json:"surchargeExpirationDate"` // e.g. "9999-12-31"
	SurchargeNote           string  `json:"surchargeNote,omitempty"`
}

// OneContractDemurrageDetention represents detention and demurrage free time rules.
type OneContractDemurrageDetention struct {
	TariffType               string  `json:"tariffType"`
	Source                   string  `json:"source"` // "Tariff", "Contract"
	DmtCallSequence          float64 `json:"dmtCallSequence"`
	FreeTime                 float64 `json:"freeTime"`
	FreeTimeExclusion        string  `json:"freeTimeExclusion"`
	EffectiveDate            string  `json:"effectiveDate"`
	ExpirationDate           string  `json:"expirationDate"` // Date or empty string ""
	DemurrageDetentionRemark string  `json:"demurrageDetentionRemark,omitempty"`
}

// ParseOneContractRateResponse parses and validates raw JSON into a OneContractRateResponse struct.
func ParseOneContractRateResponse(data []byte) (*OneContractRateResponse, error) {
	if len(data) == 0 {
		return nil, NewIntegrationError(
			"ONE",
			"PARSE_RATE_RESPONSE",
			ErrCodeInternal,
			"Empty response payload from ONE Contract Rates gateway",
			http.StatusInternalServerError,
			false,
			fmt.Errorf("empty response payload"),
		)
	}

	var resp OneContractRateResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, NewIntegrationError(
			"ONE",
			"PARSE_RATE_RESPONSE",
			ErrCodeInternal,
			fmt.Sprintf("Failed to decode ONE Contract Rates response JSON: %v", err),
			http.StatusInternalServerError,
			false,
			err,
		)
	}

	resp.RawJSON = data
	return &resp, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// Database Persistence Models (Task 4: Rate Persistence & Normalization)
// ─────────────────────────────────────────────────────────────────────────────

// OneContractRateDbRecord represents a persisted ONE contract rate offer option in carrier_one_contract_rates.
type OneContractRateDbRecord struct {
	ID                     int64      `db:"id" json:"id"`
	OrgID                  int64      `db:"org_id" json:"org_id"`
	CarrierIntegrationID   *int64     `db:"carrier_integration_id" json:"carrier_integration_id,omitempty"`
	InquiryID              string     `db:"inquiry_id" json:"inquiry_id"`
	CarrierCode            string     `db:"carrier_code" json:"carrier_code"`
	CarrierSCAC            string     `db:"carrier_scac" json:"carrier_scac"`
	GroupIndex             int        `db:"group_index" json:"group_index"`
	RecordIndex            int        `db:"record_index" json:"record_index"`
	ContractNumber         string     `db:"contract_number" json:"contract_number"`
	Amendment              float64    `db:"amendment" json:"amendment"`
	CustomerName           *string    `db:"customer_name" json:"customer_name,omitempty"`
	NamedAccount           *string    `db:"named_account" json:"named_account,omitempty"`
	PlaceOfReceipt         string     `db:"place_of_receipt" json:"place_of_receipt"`
	PlaceOfDelivery        string     `db:"place_of_delivery" json:"place_of_delivery"`
	ReceiveTerm            string     `db:"receive_term" json:"receive_term"`
	DeliveryTerm           string     `db:"delivery_term" json:"delivery_term"`
	CargoType              string     `db:"cargo_type" json:"cargo_type"`
	TransitTimeDays        *int       `db:"transit_time_days" json:"transit_time_days,omitempty"`
	RouteNote              *string    `db:"route_note" json:"route_note,omitempty"`
	OriginVia              *string    `db:"origin_via" json:"origin_via,omitempty"`
	DestinationVia         *string    `db:"destination_via" json:"destination_via,omitempty"`
	EndToEndRoute          *string    `db:"end_to_end_route" json:"end_to_end_route,omitempty"`
	RouteType              *string    `db:"route_type" json:"route_type,omitempty"`
	ServiceScope           *string    `db:"service_scope" json:"service_scope,omitempty"`
	Canal                  *string    `db:"canal" json:"canal,omitempty"`
	GroupCommodityCode     *string    `db:"group_commodity_code" json:"group_commodity_code,omitempty"`
	GroupCommodityName     *string    `db:"group_commodity_name" json:"group_commodity_name,omitempty"`
	CommoditiesJSON        []byte     `db:"commodities" json:"commodities,omitempty"`
	DemurrageDetentionJSON []byte     `db:"demurrage_detention" json:"demurrage_detention,omitempty"`
	ContractEffectiveDate  *time.Time `db:"contract_effective_date" json:"contract_effective_date,omitempty"`
	ContractExpirationDate *time.Time `db:"contract_expiration_date" json:"contract_expiration_date,omitempty"`
	RequestParamsJSON      []byte     `db:"request_params" json:"request_params,omitempty"`
	RawResponseJSON        []byte     `db:"raw_response" json:"raw_response"`
	InquiryTime            time.Time  `db:"inquiry_time" json:"inquiry_time"`
	CreatedAt              time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt              time.Time  `db:"updated_at" json:"updated_at"`
}

// OneContractRateDetailDbRecord represents a persisted container rating unit in carrier_one_contract_rate_details.
type OneContractRateDetailDbRecord struct {
	ID                 int64     `db:"id" json:"id"`
	ContractRateID     int64     `db:"contract_rate_id" json:"contract_rate_id"`
	OrgID              int64     `db:"org_id" json:"org_id"`
	RatingUnit         string    `db:"rating_unit" json:"rating_unit"`
	EquipmentType      string    `db:"equipment_type" json:"equipment_type"`
	OceanFreight       float64   `db:"ocean_freight" json:"ocean_freight"`
	Currency           string    `db:"currency" json:"currency"`
	FreightTerm        string    `db:"freight_term" json:"freight_term"`
	ChargeCode         string    `db:"charge_code" json:"charge_code"`
	RateEffectiveDate  time.Time `db:"rate_effective_date" json:"rate_effective_date"`
	RateExpirationDate time.Time `db:"rate_expiration_date" json:"rate_expiration_date"`
	RateNote           *string   `db:"rate_note" json:"rate_note,omitempty"`
	CreatedAt          time.Time `db:"created_at" json:"created_at"`
}

// OneContractRateChargeDbRecord represents an accessorial surcharge or arbitrary in carrier_one_contract_rate_charges.
type OneContractRateChargeDbRecord struct {
	ID                   int64      `db:"id" json:"id"`
	ContractRateDetailID int64      `db:"contract_rate_detail_id" json:"contract_rate_detail_id"`
	ContractRateID       int64      `db:"contract_rate_id" json:"contract_rate_id"`
	OrgID                int64      `db:"org_id" json:"org_id"`
	ChargeCategory       string     `db:"charge_category" json:"charge_category"` // 'SURCHARGE', 'ORIGIN_ARBITRARY', 'DESTINATION_ARBITRARY'
	ChargeCode           string     `db:"charge_code" json:"charge_code"`
	ChargeAmount         float64    `db:"charge_amount" json:"charge_amount"`
	Currency             string     `db:"currency" json:"currency"`
	ExchangeRatio        *float64   `db:"exchange_ratio" json:"exchange_ratio,omitempty"`
	UsdChargeAmount      *float64   `db:"usd_charge_amount" json:"usd_charge_amount,omitempty"`
	RatingUnit           *string    `db:"rating_unit" json:"rating_unit,omitempty"`
	FreightTerm          *string    `db:"freight_term" json:"freight_term,omitempty"`
	Inclusive            string     `db:"inclusive" json:"inclusive"` // 'Y', 'N', 'C'
	EffectiveDate        *time.Time `db:"effective_date" json:"effective_date,omitempty"`
	ExpirationDate       *time.Time `db:"expiration_date" json:"expiration_date,omitempty"`
	Note                 *string    `db:"note" json:"note,omitempty"`
	CreatedAt            time.Time  `db:"created_at" json:"created_at"`
}

// OneContractRateDetailAggregate aggregates a container rate detail and its itemized charges.
type OneContractRateDetailAggregate struct {
	Detail  OneContractRateDetailDbRecord   `json:"detail"`
	Charges []OneContractRateChargeDbRecord `json:"charges"`
}

// OneContractRateFullRecord represents a complete contract rate offer record with nested details and charges.
type OneContractRateFullRecord struct {
	Rate    OneContractRateDbRecord          `json:"rate"`
	Details []OneContractRateDetailAggregate `json:"details"`
}

// OneContractRateFilter defines query filters for listing persisted ONE contract rates.
type OneContractRateFilter struct {
	ContractNumber  string     `json:"contract_number,omitempty"`
	PlaceOfReceipt  string     `json:"place_of_receipt,omitempty"`
	PlaceOfDelivery string     `json:"place_of_delivery,omitempty"`
	InquiryID       string     `json:"inquiry_id,omitempty"`
	ActiveOnly      bool       `json:"active_only,omitempty"`
	EffectiveDate   *time.Time `json:"effective_date,omitempty"`
	Limit           int        `json:"limit,omitempty"`
	Offset          int        `json:"offset,omitempty"`
}

// MapOneRateResponseToDbRecords converts an API OneContractRateResponse and OneContractRateRequest into persisted database entities.
// It preserves original 2D array envelope grouping, itemized rate details, arbitaries, surcharges, and raw payloads.
func MapOneRateResponseToDbRecords(
	orgID int64,
	integrationID *int64,
	carrierCode, carrierSCAC string,
	inquiryID string,
	req OneContractRateRequest,
	resp *OneContractRateResponse,
	inquiryTime time.Time,
) []OneContractRateFullRecord {
	if resp == nil || len(resp.Contents) == 0 {
		return nil
	}

	cCode := strings.TrimSpace(carrierCode)
	if cCode == "" {
		cCode = "ONE"
	}
	scac := strings.TrimSpace(carrierSCAC)
	if scac == "" {
		scac = "ONEY"
	}
	inqID := strings.TrimSpace(inquiryID)
	if inqID == "" {
		inqID = fmt.Sprintf("INQ-ONE-%d", time.Now().UnixNano())
	}
	inqTime := inquiryTime
	if inqTime.IsZero() {
		inqTime = time.Now().UTC()
	}

	reqParamsBytes, _ := json.Marshal(req)

	var fullRecords []OneContractRateFullRecord

	for gIdx, group := range resp.Contents {
		for rIdx, record := range group {
			contract := record.Contract
			route := record.Route
			groupComm := record.GroupCommodity

			commBytes, _ := json.Marshal(groupComm.Commodity)
			ddBytes, _ := json.Marshal(record.DemurrageDetention)

			var transitDays *int
			if route.TransitTime > 0 {
				td := int(route.TransitTime)
				transitDays = &td
			}

			var originVia *string
			if len(route.OriginVia) > 0 {
				v := strings.Join(route.OriginVia, ",")
				originVia = &v
			}

			var destVia *string
			if len(route.DestinationVia) > 0 {
				v := strings.Join(route.DestinationVia, ",")
				destVia = &v
			}

			var end2End *string
			var routeType *string
			var serviceScope *string
			var canal *string
			if record.InternalInformation != nil {
				if record.InternalInformation.End2EndRoute != "" {
					end2End = &record.InternalInformation.End2EndRoute
				}
				if record.InternalInformation.RouteType != "" {
					routeType = &record.InternalInformation.RouteType
				}
				if record.InternalInformation.ServiceScope != "" {
					serviceScope = &record.InternalInformation.ServiceScope
				}
				if record.InternalInformation.Canal != "" {
					canal = &record.InternalInformation.Canal
				}
			}

			var custName *string
			if contract.ContractCustomerName != "" {
				custName = &contract.ContractCustomerName
			}
			var namedAcct *string
			if contract.NamedAccountCustomer != "" {
				namedAcct = &contract.NamedAccountCustomer
			}
			var rNote *string
			if route.RouteNote != "" {
				rNote = &route.RouteNote
			}
			var gCommCode *string
			if groupComm.GroupCommodityCode != "" {
				gCommCode = &groupComm.GroupCommodityCode
			}
			var gCommName *string
			if groupComm.GroupCommodityName != "" {
				gCommName = &groupComm.GroupCommodityName
			}

			contractEff := parseDatePtr(contract.ContractEffectiveDate)
			contractExp := parseDatePtr(contract.ContractExpirationDate)

			rateDb := OneContractRateDbRecord{
				OrgID:                  orgID,
				CarrierIntegrationID:   integrationID,
				InquiryID:              inqID,
				CarrierCode:            cCode,
				CarrierSCAC:            scac,
				GroupIndex:             gIdx,
				RecordIndex:            rIdx,
				ContractNumber:         strings.TrimSpace(contract.ContractNumber),
				Amendment:              contract.Amendment,
				CustomerName:           custName,
				NamedAccount:           namedAcct,
				PlaceOfReceipt:         strings.TrimSpace(route.PlaceOfReceipt),
				PlaceOfDelivery:        strings.TrimSpace(route.Delivery),
				ReceiveTerm:            strings.TrimSpace(route.ReceiveTerm),
				DeliveryTerm:           strings.TrimSpace(route.DeliveryTerm),
				CargoType:              strings.TrimSpace(req.CargoType),
				TransitTimeDays:        transitDays,
				RouteNote:              rNote,
				OriginVia:              originVia,
				DestinationVia:         destVia,
				EndToEndRoute:          end2End,
				RouteType:              routeType,
				ServiceScope:           serviceScope,
				Canal:                  canal,
				GroupCommodityCode:     gCommCode,
				GroupCommodityName:     gCommName,
				CommoditiesJSON:        commBytes,
				DemurrageDetentionJSON: ddBytes,
				ContractEffectiveDate:  contractEff,
				ContractExpirationDate: contractExp,
				RequestParamsJSON:      reqParamsBytes,
				RawResponseJSON:        resp.RawJSON,
				InquiryTime:            inqTime,
			}

			var detailAggs []OneContractRateDetailAggregate

			for _, detail := range record.Rate {
				rUnit := strings.TrimSpace(detail.RatingUnit)
				equipType := MapONERatingUnitToCanonicalEquipment(rUnit)
				curr := strings.TrimSpace(detail.OftCurrency)
				if curr == "" {
					curr = "USD"
				}
				fTerm := strings.TrimSpace(detail.FreightTerm)
				if fTerm == "" {
					fTerm = "P"
				}
				cCode := strings.TrimSpace(detail.ChargeCode)
				if cCode == "" {
					cCode = "OFT"
				}

				rateEff := parseDateValue(detail.RateEffectiveDate, contractEff, inqTime)
				rateExp := parseDateValue(detail.RateExpirationDate, contractExp, rateEff.AddDate(1, 0, 0))

				var rateNote *string
				if detail.RateNote != "" {
					rateNote = &detail.RateNote
				}

				detailDb := OneContractRateDetailDbRecord{
					OrgID:              orgID,
					RatingUnit:         rUnit,
					EquipmentType:      equipType,
					OceanFreight:       detail.OceanFreight,
					Currency:           curr,
					FreightTerm:        fTerm,
					ChargeCode:         cCode,
					RateEffectiveDate:  rateEff,
					RateExpirationDate: rateExp,
					RateNote:           rateNote,
				}

				var chargesDb []OneContractRateChargeDbRecord

				// Origin Arbitraries
				for _, oa := range detail.OriginArbitrary {
					var oaUnit *string
					if oa.RatingUnit != "" {
						oaUnit = &oa.RatingUnit
					}
					var oaTerm *string
					if oa.FreightTerm != "" {
						oaTerm = &oa.FreightTerm
					}
					var oaNote *string
					if oa.ArbitraryNote != "" {
						oaNote = &oa.ArbitraryNote
					}
					oaCurr := strings.TrimSpace(oa.Currency)
					if oaCurr == "" {
						oaCurr = curr
					}
					chargesDb = append(chargesDb, OneContractRateChargeDbRecord{
						OrgID:          orgID,
						ChargeCategory: "ORIGIN_ARBITRARY",
						ChargeCode:     strings.TrimSpace(oa.ChargeCode),
						ChargeAmount:   oa.ChargeAmount,
						Currency:       oaCurr,
						RatingUnit:     oaUnit,
						FreightTerm:    oaTerm,
						Inclusive:      "N",
						EffectiveDate:  parseDatePtr(oa.OriginArbitraryEffectiveDate),
						ExpirationDate: parseDatePtr(oa.OriginArbitraryExpirationDate),
						Note:           oaNote,
					})
				}

				// Destination Arbitraries
				for _, da := range detail.DestinationArbitrary {
					var daUnit *string
					if da.RatingUnit != "" {
						daUnit = &da.RatingUnit
					}
					var daTerm *string
					if da.FreightTerm != "" {
						daTerm = &da.FreightTerm
					}
					var daNote *string
					if da.ArbitraryNote != "" {
						daNote = &da.ArbitraryNote
					}
					daCurr := strings.TrimSpace(da.Currency)
					if daCurr == "" {
						daCurr = curr
					}
					chargesDb = append(chargesDb, OneContractRateChargeDbRecord{
						OrgID:          orgID,
						ChargeCategory: "DESTINATION_ARBITRARY",
						ChargeCode:     strings.TrimSpace(da.ChargeCode),
						ChargeAmount:   da.ChargeAmount,
						Currency:       daCurr,
						RatingUnit:     daUnit,
						FreightTerm:    daTerm,
						Inclusive:      "N",
						EffectiveDate:  parseDatePtr(da.OriginArbitraryEffectiveDate),
						ExpirationDate: parseDatePtr(da.OriginArbitraryExpirationDate),
						Note:           daNote,
					})
				}

				// Surcharges
				for _, sc := range detail.Surcharge {
					var scUnit *string
					if sc.RatingUnit != "" {
						scUnit = &sc.RatingUnit
					}
					var scTerm *string
					if sc.FreightTerm != "" {
						scTerm = &sc.FreightTerm
					}
					var scNote *string
					if sc.SurchargeNote != "" {
						scNote = &sc.SurchargeNote
					}
					var exRatio *float64
					if sc.ExchangeRatio > 0 {
						r := sc.ExchangeRatio
						exRatio = &r
					}
					var usdAmount *float64
					if sc.UsdChargeAmount > 0 {
						u := sc.UsdChargeAmount
						usdAmount = &u
					}
					incl := strings.ToUpper(strings.TrimSpace(sc.Inclusive))
					if incl == "" {
						incl = "N"
					}
					scCurr := strings.TrimSpace(sc.Currency)
					if scCurr == "" {
						scCurr = curr
					}

					chargesDb = append(chargesDb, OneContractRateChargeDbRecord{
						OrgID:           orgID,
						ChargeCategory:  "SURCHARGE",
						ChargeCode:      strings.TrimSpace(sc.ChargeCode),
						ChargeAmount:    sc.ChargeAmount,
						Currency:        scCurr,
						ExchangeRatio:   exRatio,
						UsdChargeAmount: usdAmount,
						RatingUnit:      scUnit,
						FreightTerm:     scTerm,
						Inclusive:       incl,
						EffectiveDate:   parseDatePtr(sc.SurchargeEffectiveDate),
						ExpirationDate:  parseDatePtr(sc.SurchargeExpirationDate),
						Note:            scNote,
					})
				}

				detailAggs = append(detailAggs, OneContractRateDetailAggregate{
					Detail:  detailDb,
					Charges: chargesDb,
				})
			}

			fullRecords = append(fullRecords, OneContractRateFullRecord{
				Rate:    rateDb,
				Details: detailAggs,
			})
		}
	}

	return fullRecords
}

// MapONERatingUnitToCanonicalEquipment maps ONE rating unit codes (e.g. D2, D4, D5) to LogisticsHQ canonical equipment types.
func MapONERatingUnitToCanonicalEquipment(unit string) string {
	u := strings.ToUpper(strings.TrimSpace(unit))
	switch u {
	case "D2", "20", "20GP":
		return "20GP"
	case "D4", "40", "40GP":
		return "40GP"
	case "D5", "40HC", "40HQ":
		return "40HC"
	case "R2", "20RF":
		return "20RF"
	case "R5", "40HR", "40RF":
		return "40HR"
	default:
		return u
	}
}

func parseDatePtr(s string) *time.Time {
	tStr := strings.TrimSpace(s)
	if tStr == "" {
		return nil
	}
	if t, err := time.Parse("2006-01-02", tStr); err == nil {
		return &t
	}
	return nil
}

func parseDateValue(s string, fallbackDate *time.Time, fallbackDefault time.Time) time.Time {
	tStr := strings.TrimSpace(s)
	if tStr != "" {
		if t, err := time.Parse("2006-01-02", tStr); err == nil {
			return t
		}
	}
	if fallbackDate != nil && !fallbackDate.IsZero() {
		return *fallbackDate
	}
	return fallbackDefault
}

