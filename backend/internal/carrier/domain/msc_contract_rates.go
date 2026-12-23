package domain

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// MscContractRateQuery encapsulates verified parameters for querying MSC Contract Rates.
type MscContractRateQuery struct {
	OfferReference string `json:"offer_reference"`
	RateHolderCode string `json:"rate_holder_code"`
	Reason         string `json:"reason"`
}

// ValidateMscContractRateQuery enforces mandatory parameter checks and trims accidental whitespace.
// As established in Task 1 audit, CustomerOfferQueryDto requires OfferReference, RateHolderCode, and Reason.
func ValidateMscContractRateQuery(q MscContractRateQuery) (*MscContractRateQuery, error) {
	offerRef := strings.TrimSpace(q.OfferReference)
	rateHolder := strings.TrimSpace(q.RateHolderCode)
	reason := strings.TrimSpace(q.Reason)

	if offerRef == "" {
		return nil, NewIntegrationError(
			"MSC",
			"VALIDATE_REQUEST",
			ErrCodeInvalidRequest,
			"offerReference is mandatory and cannot be empty",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if rateHolder == "" {
		return nil, NewIntegrationError(
			"MSC",
			"VALIDATE_REQUEST",
			ErrCodeInvalidRequest,
			"rateHolderCode is mandatory and cannot be empty",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if reason == "" {
		return nil, NewIntegrationError(
			"MSC",
			"VALIDATE_REQUEST",
			ErrCodeInvalidRequest,
			"reason is mandatory and cannot be empty",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	return &MscContractRateQuery{
		OfferReference: offerRef,
		RateHolderCode: rateHolder,
		Reason:         reason,
	}, nil
}

// MscCustomerOffer represents the root contract rate offer model defined by MSC Rate Integration API v1.0.
type MscCustomerOffer struct {
	Reference                               string                         `json:"Reference"`
	Version                                 int                            `json:"Version"`
	ExternalReference                       string                         `json:"ExternalReference,omitempty"`
	RateCardType                            string                         `json:"RateCardType,omitempty"`
	TariffTier                              *int64                         `json:"TariffTier,omitempty"`
	RateHolders                             []MscRateHolder                `json:"RateHolders,omitempty"`
	NacCodes                                []MscNacCodes                  `json:"NacCodes,omitempty"`
	ShipmentTerms                           string                         `json:"ShipmentTerms,omitempty"`
	OriginShipmentMethod                    string                         `json:"OriginShipmentMethod,omitempty"`
	DestinationShipmentMethod               string                         `json:"DestinationShipmentMethod,omitempty"`
	PortsOfLoading                          []MscPort                      `json:"PortsOfLoading,omitempty"`
	PortsOfDischarge                        []MscPort                      `json:"PortsOfDischarge,omitempty"`
	OriginDryPorts                          []MscLocation                  `json:"OriginDryPorts,omitempty"`
	Origins                                 []MscLocation                  `json:"Origins,omitempty"`
	DestinationDryports                     []MscLocation                  `json:"DestinationDryports,omitempty"`
	Destinations                            []MscLocation                  `json:"Destinations,omitempty"`
	OriginModeOfTransport                   string                         `json:"OriginModeOfTransport,omitempty"`
	DestinationModeOfTransport              string                         `json:"DestinationModeOfTransport,omitempty"`
	ContainerSpecifications                 []MscContainerSpecification    `json:"ContainerSpecifications,omitempty"`
	ContainerIsEmpty                        bool                           `json:"ContainerIsEmpty"`
	ContainerIsShipperOwned                 bool                           `json:"ContainerIsShipperOwned"`
	CargoIsDangerous                        bool                           `json:"CargoIsDangerous"`
	CommodityHarmonizedSystemCodes          []MscCommodityHarmonizedSystem `json:"CommodityHarmonizedSystemCodes,omitempty"`
	CommodityHarmonizedSystemCodesExclusions []MscCommodityHarmonizedSystem `json:"CommodityHarmonizedSystemCodesExclusions,omitempty"`
	DangerousCargoSubstances                []MscDangerousCargoSubstance   `json:"DangerousCargoSubstances,omitempty"`
	DangerousCargoClass                     []MscDangerousCargoClass       `json:"DangerousCargoClass,omitempty"`
	AccessorialCharges                      []MscAccessorialCharge         `json:"AccessorialCharges,omitempty"`
	InlandTranshipmentDetails               []interface{}                  `json:"InlandTranshipmentDetails,omitempty"`
	ContainerRentalFreeDays                 *int                           `json:"ContainerRentalFreeDays,omitempty"`
	ScheduleDetails                         []interface{}                  `json:"ScheduleDetails,omitempty"`
	QuoteExpirationDate                     *string                        `json:"QuoteExpirationDate,omitempty"`
	ValidFrom                               *string                        `json:"ValidFrom,omitempty"`
	ValidTo                                 *string                        `json:"ValidTo,omitempty"`
	MinWeight                               interface{}                    `json:"MinWeight,omitempty"`
	MaxWeight                               interface{}                    `json:"MaxWeight,omitempty"`
	WeightUnit                              string                         `json:"WeightUnit,omitempty"`
	OverallMinWeight                        interface{}                    `json:"OverallMinWeight,omitempty"`
	OverallMaxWeight                        interface{}                    `json:"OverallMaxWeight,omitempty"`
	OverallWeightUnit                       string                         `json:"OverallWeightUnit,omitempty"`
	FrtAmount                               float64                        `json:"FrtAmount"`
	FrtAmountWithInvoicedAllIn              float64                        `json:"FrtAmountWithInvoicedAllIn"`
	TotalAmountPerBillOfLading              *float64                       `json:"TotalAmountPerBillOfLading,omitempty"`
	TotalAmountPerEquipment                 *float64                       `json:"TotalAmountPerEquipment,omitempty"`
	FrtCurrency                             string                         `json:"FrtCurrency"`
	PaymentMethods                          string                         `json:"PaymentMethods,omitempty"`
	PaymentMethodsAgencies                  string                         `json:"PaymentMethodsAgencies,omitempty"`
	PublicationChannel                      string                         `json:"PublicationChannel,omitempty"`
	TemperatureUnit                         string                         `json:"TemperatureUnit,omitempty"`
	MinTemperature                          string                         `json:"MinTemperature,omitempty"`
	MaxTemperature                          string                         `json:"MaxTemperature,omitempty"`
	RefrigerationType                       string                         `json:"RefrigerationType,omitempty"`
}

// MscRateHolder represents an entity authorized to book under an MSC rate agreement.
type MscRateHolder struct {
	MscCode string `json:"MscCode"`
	Code    string `json:"Code,omitempty"`
	Name    string `json:"Name"`
}

// MscNacCodes contains named account associations and basket groups.
type MscNacCodes struct {
	RateHolders []MscRateHolder `json:"RateHolders,omitempty"`
	Baskets     []MscBaskets    `json:"Baskets,omitempty"`
}

// MscBaskets represents named account basket references.
type MscBaskets struct {
	NacCode       string          `json:"NacCode"`
	NamedAccounts []MscRateHolder `json:"NamedAccounts,omitempty"`
}

// MscPort specifies port of loading or discharge.
type MscPort struct {
	UnCode string `json:"UnCode"`
}

// MscLocation defines inland, dry port, or terminal locations.
type MscLocation struct {
	UnCode       string `json:"UnCode"`
	LocationName string `json:"LocationName,omitempty"`
}

// MscContainerSpecification details equipment size, ISO type, and reefer attributes.
type MscContainerSpecification struct {
	ContainerSizeTypeId  int64  `json:"ContainerSizeTypeId,omitempty"`
	IsNonOperatingReefer bool   `json:"IsNonOperatingReefer"`
	SizeAndType          string `json:"SizeAndType"`
}

// MscCommodityHarmonizedSystem holds commodity HS classification codes.
type MscCommodityHarmonizedSystem struct {
	NomenclatureCode string `json:"NomenclatureCode"`
}

// MscDangerousCargoSubstance identifies dangerous cargo chemical or substance names.
type MscDangerousCargoSubstance struct {
	Name string `json:"Name"`
}

// MscDangerousCargoClass identifies IMDG hazard classes.
type MscDangerousCargoClass struct {
	PrimaryHazardClass string `json:"PrimaryHazardClass"`
}

// MscAccessorialCharge describes linked freight, origin, and destination surcharges.
type MscAccessorialCharge struct {
	Code                         string                  `json:"Code"`
	LongDisplayName              string                  `json:"LongDisplayName"`
	Group                        string                  `json:"Group"`
	Applicability                string                  `json:"Applicability"`                // "AsFreight", "AtOrigin", "AtDestination"
	ApplicabilityToFreightAmount string                  `json:"ApplicabilityToFreightAmount"` // "SubjectTo", "InclusiveOf"
	IsInvoicedAsAllIn            bool                    `json:"IsInvoicedAsAllIn"`
	IsLocal                      bool                    `json:"IsLocal"`
	IsPaidWithFreight            bool                    `json:"IsPaidWithFreight"`
	IsWaived                     bool                    `json:"IsWaived"`
	IsVatos                      bool                    `json:"IsVatos"`
	VisibleOnManifest            bool                    `json:"VisibleOnManifest"`
	Dtx                          string                  `json:"Dtx,omitempty"`
	Reference                    string                  `json:"Reference,omitempty"`
	HasRemainingConditions       bool                    `json:"HasRemainingConditions"`
	RemainingConditions          *MscRemainingConditions `json:"RemainingConditions,omitempty"`
	PaymentMethods               string                  `json:"PaymentMethods,omitempty"`
	PaymentMethodsAgencies       string                  `json:"PaymentMethodsAgencies,omitempty"`
	CalculatedAmountAsOfDate     *float64                `json:"CalculatedAmountAsOfDate,omitempty"`
	CalculatedAmountCurrency     string                  `json:"CalculatedAmountCurrency,omitempty"`
	Rates                        []MscRate               `json:"Rates,omitempty"`
}

// MscRate represents a specific rate tier and calculation method within an accessorial charge.
type MscRate struct {
	Amount                float64                   `json:"Amount"`
	CalculationMethod     *MscCalculationMethod     `json:"CalculationMethod,omitempty"`
	ConditionalAmounts    []MscConditionalAmount    `json:"ConditionalAmounts,omitempty"`
	CalculationBreakdowns []MscCalculationBreakdown `json:"CalculationBreakdowns,omitempty"`
	ValidFrom             *string                   `json:"ValidFrom,omitempty"`
	ValidTo               *string                   `json:"ValidTo,omitempty"`
}

// MscCalculationMethod describes how an accessorial fee is calculated (fixed, per-TEU, percentage).
type MscCalculationMethod struct {
	Amount                       float64          `json:"Amount"`
	CalculationMethodDescription string           `json:"CalculationMethodDescription"`
	ChargeLevel                  string           `json:"ChargeLevel"` // "Equipment", "BillOfLading", "Teu"
	Currency                     string           `json:"Currency"`
	Type                         string           `json:"Type"` // "FixedAmount", "PercentageOfAmount", "FreightTonsTimes", "NumberTimes", "AsPerInlandTariff", "AmountPerVessel"
	OriginBaseChargeGroups       []string         `json:"OriginBaseChargeGroups,omitempty"`
	FreightBaseChargeGroups      []string         `json:"FreightBaseChargeGroups,omitempty"`
	DestinationBaseChargeGroups  []string         `json:"DestinationBaseChargeGroups,omitempty"`
	BaseCharges                  *MscBaseCharges  `json:"BaseCharges,omitempty"`
	OtherBasis                   string           `json:"OtherBasis,omitempty"`
}

// MscRemainingConditions specifies contextual constraints, weight boundaries, or date limits.
type MscRemainingConditions struct {
	MinWeight                      *float64                     `json:"MinWeight,omitempty"`
	MaxWeight                      *float64                     `json:"MaxWeight,omitempty"`
	WeightUnit                     string                       `json:"WeightUnit,omitempty"`
	ValidFrom                      *string                      `json:"ValidFrom,omitempty"`
	ValidTo                        *string                      `json:"ValidTo,omitempty"`
	OriginDryPorts                 *MscComposedGeographicalArea `json:"OriginDryPorts,omitempty"`
	DestinationDryPorts            *MscComposedGeographicalArea `json:"DestinationDryPorts,omitempty"`
	InTransit                      []MscCargoInTransit          `json:"InTransit,omitempty"`
	ModeOfTransport                string                       `json:"ModeOfTransport,omitempty"`
	CanalPassage                   string                       `json:"CanalPassage,omitempty"`
	DangerousSubstancesClass       string                       `json:"DangerousSubstancesClass,omitempty"`
	DangerousSubstances            string                       `json:"DangerousSubstances,omitempty"`
	BookingSourceType              string                       `json:"BookingSourceType,omitempty"`
	ShippingInstructionsSourceType string                       `json:"ShippingInstructionsSourceType,omitempty"`
	ElectronicBillOfLading         bool                         `json:"ElectronicBillOfLading"`
	PackingGroup                   string                       `json:"PackingGroup,omitempty"`
}

// MscComposedGeographicalArea defines geographical regions or ports in remaining conditions.
type MscComposedGeographicalArea struct {
	Type string `json:"Type"` // "Region", "Country", "Port", "Location"
	Name string `json:"Name"`
}

// MscCargoInTransit specifies cargo transit routing conditions.
type MscCargoInTransit struct {
	Name string `json:"Name"`
	Type string `json:"Type"`
}

// MscBaseCharges aggregates base charges used in percentage calculations.
type MscBaseCharges struct {
	OriginBaseCharges      []string `json:"OriginBaseCharges,omitempty"`
	FreightBaseCharges     []string `json:"FreightBaseCharges,omitempty"`
	DestinationBaseCharges []string `json:"DestinationBaseCharges,omitempty"`
}

// MscConditionalAmount defines tier-dependent amounts based on container size.
type MscConditionalAmount struct {
	Amount        int `json:"Amount"`
	ContainerSize int `json:"ContainerSize"`
}

// MscCalculationBreakdown provides precalculated fee breakdown as of query date.
type MscCalculationBreakdown struct {
	CalculatedAmountAsOfDate float64 `json:"CalculatedAmountAsOfDate"`
	CalculatedAmountCurrency string  `json:"CalculatedAmountCurrency"`
	CalculatedDateFrom       *string `json:"CalculatedDateFrom,omitempty"`
	CalculatedValidTo         *string `json:"CalculatedValidTo,omitempty"`
}

// MscValidationIssue represents HTTP 400 validation error items returned by MSC Rate Integration.
type MscValidationIssue struct {
	PropertyName string      `json:"PropertyName"`
	Value        interface{} `json:"Value"`
	ErrorMessage string      `json:"ErrorMessage"`
}

// MscCustomerOfferResult wraps parsed offer responses, supporting both single-object and array shapes.
type MscCustomerOfferResult struct {
	Offer       *MscCustomerOffer  `json:"offer,omitempty"`
	Offers      []MscCustomerOffer `json:"offers,omitempty"`
	IsArray     bool               `json:"is_array"`
	OffersCount int                `json:"offers_count"`
	RawJSON     []byte             `json:"raw_json,omitempty"`
	RetrievedAt time.Time          `json:"retrieved_at"`
}

// ParseMscOfferResponse performs dual-shape polymorphic JSON deserialization.
// It gracefully accommodates both the OpenAPI schema definition (Single Object) and
// the Swagger example response (JSON Array of Objects), protecting against upstream shape mutations.
func ParseMscOfferResponse(raw []byte) (*MscCustomerOfferResult, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC rate gateway")
	}

	result := &MscCustomerOfferResult{
		RawJSON:     trimmed,
		RetrievedAt: time.Now().UTC(),
	}

	// 1. Array shape check (Swagger example response: [ { ... } ])
	if trimmed[0] == '[' {
		var offers []MscCustomerOffer
		if err := json.Unmarshal(trimmed, &offers); err != nil {
			return nil, fmt.Errorf("failed to parse MSC contract rates array response: %w", err)
		}
		result.IsArray = true
		result.Offers = offers
		result.OffersCount = len(offers)
		if len(offers) > 0 {
			result.Offer = &offers[0]
		}
		return result, nil
	}

	// 2. Object shape check (OpenAPI schema definition: { ... })
	var single MscCustomerOffer
	if err := json.Unmarshal(trimmed, &single); err != nil {
		// Fallback attempt: sometimes JSON arrays are preceded by unexpected whitespace or non-standard characters
		var fallbackOffers []MscCustomerOffer
		if fallbackErr := json.Unmarshal(trimmed, &fallbackOffers); fallbackErr == nil {
			result.IsArray = true
			result.Offers = fallbackOffers
			result.OffersCount = len(fallbackOffers)
			if len(fallbackOffers) > 0 {
				result.Offer = &fallbackOffers[0]
			}
			return result, nil
		}
		return nil, fmt.Errorf("failed to parse MSC contract rate offer response: %w", err)
	}

	result.IsArray = false
	result.Offer = &single
	result.Offers = []MscCustomerOffer{single}
	result.OffersCount = 1
	return result, nil
}

// =============================================================================
// Database & Internal API Models (Task 3)
// =============================================================================

// MscContractRateRecord represents a persisted MSC contract rate offer in carrier_msc_contract_rates.
type MscContractRateRecord struct {
	ID                     int64      `db:"id" json:"id"`
	OrgID                  int64      `db:"org_id" json:"org_id"`
	CarrierIntegrationID   *int64     `db:"carrier_integration_id" json:"carrier_integration_id,omitempty"`
	CarrierCode            string     `db:"carrier_code" json:"carrier_code"`
	CarrierSCAC            string     `db:"carrier_scac" json:"carrier_scac"`
	OfferReference         string     `db:"offer_reference" json:"offer_reference"`
	Version                int        `db:"version" json:"version"`
	ExternalReference      *string    `db:"external_reference" json:"external_reference,omitempty"`
	RateCardType           *string    `db:"rate_card_type" json:"rate_card_type,omitempty"`
	TariffTier             *int64     `db:"tariff_tier" json:"tariff_tier,omitempty"`
	RateHolderCode         string     `db:"rate_holder_code" json:"rate_holder_code"`
	RateHolderName         *string    `db:"rate_holder_name" json:"rate_holder_name,omitempty"`
	OriginPort             *string    `db:"origin_port" json:"origin_port,omitempty"`
	DestinationPort        *string    `db:"destination_port" json:"destination_port,omitempty"`
	OriginName             *string    `db:"origin_name" json:"origin_name,omitempty"`
	DestinationName        *string    `db:"destination_name" json:"destination_name,omitempty"`
	EquipmentType          *string    `db:"equipment_type" json:"equipment_type,omitempty"`
	ShipmentTerms          *string    `db:"shipment_terms" json:"shipment_terms,omitempty"`
	FreightAmount          float64    `db:"freight_amount" json:"freight_amount"`
	FreightCurrency        string     `db:"freight_currency" json:"freight_currency"`
	FreeDays               *int       `db:"free_days" json:"free_days,omitempty"`
	ValidFrom              *time.Time `db:"valid_from" json:"valid_from,omitempty"`
	ValidTo                *time.Time `db:"valid_to" json:"valid_to,omitempty"`
	QuoteExpirationDate    *time.Time `db:"quote_expiration_date" json:"quote_expiration_date,omitempty"`
	AccessorialChargesJSON []byte     `db:"accessorial_charges" json:"accessorial_charges,omitempty"`
	ContainerSpecsJSON     []byte     `db:"container_specifications" json:"container_specifications,omitempty"`
	RawResponseJSON        []byte     `db:"raw_response" json:"raw_response"`
	CreatedAt              time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt              time.Time  `db:"updated_at" json:"updated_at"`
}

// MscContractRateChargeRecord represents a normalized accessorial charge in carrier_msc_contract_rate_charges.
type MscContractRateChargeRecord struct {
	ID                     int64     `db:"id" json:"id"`
	ContractRateID         int64     `db:"contract_rate_id" json:"contract_rate_id"`
	OrgID                  int64     `db:"org_id" json:"org_id"`
	ChargeCode             string    `db:"charge_code" json:"charge_code"`
	ChargeName             *string   `db:"charge_name" json:"charge_name,omitempty"`
	ChargeGroup            *string   `db:"charge_group" json:"charge_group,omitempty"`
	Applicability          *string   `db:"applicability" json:"applicability,omitempty"`
	ApplicabilityToFreight *string   `db:"applicability_to_freight" json:"applicability_to_freight,omitempty"`
	IsInvoicedAsAllIn      bool      `db:"is_invoiced_as_all_in" json:"is_invoiced_as_all_in"`
	IsLocal                bool      `db:"is_local" json:"is_local"`
	IsWaived               bool      `db:"is_waived" json:"is_waived"`
	Currency               string    `db:"currency" json:"currency"`
	Amount                 float64   `db:"amount" json:"amount"`
	ChargeLevel            *string   `db:"charge_level" json:"charge_level,omitempty"`
	CalculationType        *string   `db:"calculation_type" json:"calculation_type,omitempty"`
	RatesDetailJSON        []byte    `db:"rates_detail" json:"rates_detail,omitempty"`
	CreatedAt              time.Time `db:"created_at" json:"created_at"`
}

// ContractRateSearchRequest defines internal API request payload for searching MSC contract rates.
type ContractRateSearchRequest struct {
	OfferReference string `json:"offerReference"`
	RateHolderCode string `json:"rateHolderCode"`
	Reason         string `json:"reason"`
	Persist        bool   `json:"persist"`
	BypassCache    bool   `json:"bypassCache"`
}

// UnmarshalJSON implements custom JSON deserialization supporting both camelCase and snake_case properties.
func (r *ContractRateSearchRequest) UnmarshalJSON(data []byte) error {
	type Alias ContractRateSearchRequest
	aux := struct {
		*Alias
		OfferRefSnake   string `json:"offer_reference"`
		RateHolderSnake string `json:"rate_holder_code"`
		BypassSnake     *bool  `json:"bypass_cache"`
	}{
		Alias: (*Alias)(r),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	if strings.TrimSpace(r.OfferReference) == "" && strings.TrimSpace(aux.OfferRefSnake) != "" {
		r.OfferReference = strings.TrimSpace(aux.OfferRefSnake)
	}
	if strings.TrimSpace(r.RateHolderCode) == "" && strings.TrimSpace(aux.RateHolderSnake) != "" {
		r.RateHolderCode = strings.TrimSpace(aux.RateHolderSnake)
	}
	if aux.BypassSnake != nil && !r.BypassCache {
		r.BypassCache = *aux.BypassSnake
	}
	return nil
}

// ContractRateOfferFilter encapsulates filtering and pagination for listing contract rate offers.
type ContractRateOfferFilter struct {
	OfferReference string `json:"offerReference,omitempty"`
	RateHolderCode string `json:"rateHolderCode,omitempty"`
	Search         string `json:"search,omitempty"`
	Limit          int    `json:"limit,omitempty"`
	Offset         int    `json:"offset,omitempty"`
}

// ContractRateOfferDetails returns the comprehensive view of a contract rate offer with its charges.
type ContractRateOfferDetails struct {
	Offer   *MscContractRateRecord        `json:"offer"`
	Charges []MscContractRateChargeRecord `json:"charges"`
}
