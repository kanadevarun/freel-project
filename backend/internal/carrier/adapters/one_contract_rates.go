package adapters

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
)

// OneContractRatesSimulationPath is the proprietary ONE endpoint for contract rate inquiry.
const OneContractRatesSimulationPath = "/pricing/simulation/rateDetails"

// Default ONE contract rate request values per Swagger v1.3.0.
const (
	DefaultOneCargoType    = "GC" // General Cargo
	DefaultOneReceiveTerm  = "CY" // Container Yard
	DefaultOneDeliveryTerm = "CY" // Container Yard
)

// oneRateErrorDTO represents possible error envelopes returned by ONE pricing gateway.
type oneRateErrorDTO struct {
	Error            string `json:"error,omitempty"`
	ErrorDescription string `json:"error_description,omitempty"`
	Message          string `json:"message,omitempty"`
	Code             string `json:"code,omitempty"`
	Details          string `json:"details,omitempty"`
	Errors           []struct {
		ErrorCodeMessage string `json:"errorCodeMessage,omitempty"`
		Property         string `json:"property,omitempty"`
	} `json:"errors,omitempty"`
	StatusCodeMessage string `json:"statusCodeMessage,omitempty"`
}

// GetOneContractRates executes the proprietary ONE Contract Rate API simulation endpoint (POST /pricing/simulation/rateDetails).
// It verifies capability, performs pre-flight request validation, retrieves/refreshes OAuth2 and HS256 JWT tokens,
// executes HTTP execution with automatic 401 token refresh retry, and maps responses and errors.
func (a *OneAdapter) GetOneContractRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.OneContractRateRequest) (*domain.OneContractRateResponse, error) {
	// 1. Capability Verification
	if err := a.CheckCapability(domain.CapContractRates); err != nil {
		return nil, err
	}

	// 2. Pre-flight Validation
	validatedReq, err := domain.ValidateOneContractRateRequest(req)
	if err != nil {
		return nil, err
	}

	// 3. Resolve Base URL
	baseURL, err := a.GetContractRatesBaseURL(creds, env)
	if err != nil {
		return nil, err
	}

	// 4. Negotiate initial Bearer token and JWT
	bearerToken, err := a.GetContractRatesAccessToken(ctx, creds, env)
	if err != nil {
		return nil, err
	}

	jwtToken, err := a.SignContractRateJWT(creds, nil)
	if err != nil {
		return nil, err
	}

	// 5. Serialize request payload
	reqBody, err := json.Marshal(validatedReq)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_CONTRACT_RATES",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Failed to serialize ONE Contract Rate request: %v", err),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	// 6. Build Headers and Execute
	headers := a.BuildContractRatesHeaders(creds, bearerToken, jwtToken)
	client := a.getHTTPClient(baseURL)

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodPost, OneContractRatesSimulationPath, headers, reqBody)

	// 7. Automatic 401 Token Refresh with Exactly One Retry
	if statusCode == http.StatusUnauthorized {
		_, clientID, _ := a.getCredentials(creds)
		a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)

		freshToken, tokenErr := a.GetContractRatesAccessToken(ctx, creds, env)
		if tokenErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_CONTRACT_RATES",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE Contract Rates token refresh failed after 401 Unauthorized: %s", domain.SanitizeError(tokenErr)),
				http.StatusUnauthorized,
				false,
				tokenErr,
			)
		}

		freshJWT, jwtErr := a.SignContractRateJWT(creds, nil)
		if jwtErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_CONTRACT_RATES",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE Contract Rates JWT signing failed during 401 retry: %s", domain.SanitizeError(jwtErr)),
				http.StatusUnauthorized,
				false,
				jwtErr,
			)
		}

		retryHeaders := a.BuildContractRatesHeaders(creds, freshToken, freshJWT)
		retryRespBody, retryStatus, _, retryErr := client.ExecuteWithHeaders(ctx, http.MethodPost, OneContractRatesSimulationPath, retryHeaders, reqBody)
		if retryErr != nil {
			if retryStatus > 0 {
				return nil, a.handleContractRatesHTTPError("GET_CONTRACT_RATES", retryStatus, retryRespBody, retryErr)
			}
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_CONTRACT_RATES",
				domain.ErrCodeUnavailable,
				fmt.Sprintf("Failed to contact ONE Contract Rates gateway on retry: %s", domain.SanitizeError(retryErr)),
				http.StatusBadGateway,
				true,
				retryErr,
			)
		}

		respBody = retryRespBody
		statusCode = retryStatus
	} else if err != nil {
		if statusCode > 0 {
			return nil, a.handleContractRatesHTTPError("GET_CONTRACT_RATES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_CONTRACT_RATES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact ONE Contract Rates gateway: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	// 8. Handle non-2xx status codes
	if statusCode < 200 || statusCode >= 300 {
		return nil, a.handleContractRatesHTTPError("GET_CONTRACT_RATES", statusCode, respBody, fmt.Errorf("unexpected status code %d", statusCode))
	}

	// 9. Parse and validate response JSON
	return domain.ParseOneContractRateResponse(respBody)
}

// GetContractRates satisfies the generic LogisticsHQ CarrierAdapter interface for ONE.
// It maps the canonical ContractRateRequest to OneContractRateRequest, executes GetOneContractRates,
// and normalizes the response into canonical NormalizedCarrierRate structures.
func (a *OneAdapter) GetContractRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error) {
	if err := a.CheckCapability(domain.CapContractRates); err != nil {
		return nil, err
	}

	originPort := strings.ToUpper(strings.TrimSpace(req.OriginPort))
	destPort := strings.ToUpper(strings.TrimSpace(req.DestinationPort))

	if originPort == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_CONTRACT_RATES",
			domain.ErrCodeInvalidRequest,
			"OriginPort (UN/LOCODE) is required for ONE Contract Rates inquiry",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing OriginPort"),
		)
	}
	if destPort == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_CONTRACT_RATES",
			domain.ErrCodeInvalidRequest,
			"DestinationPort (UN/LOCODE) is required for ONE Contract Rates inquiry",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing DestinationPort"),
		)
	}

	effDate := time.Now().UTC().Format("2006-01-02")
	if !req.ValidDate.IsZero() {
		effDate = req.ValidDate.Format("2006-01-02")
	}

	containerSizes := MapCanonicalEquipmentToONECodes(req.EquipmentType)

	oneReq := domain.OneContractRateRequest{
		PorCode:              originPort,
		DelCode:              destPort,
		ReceiveTerm:          DefaultOneReceiveTerm,
		DeliveryTerm:         DefaultOneDeliveryTerm,
		EffectiveDate:        effDate,
		ContractNumber:       strings.TrimSpace(req.ContractNumber),
		NamedAccountCustomer: strings.TrimSpace(req.AccountID),
		CargoType:            DefaultOneCargoType,
		ContainerSize:        containerSizes,
		Commodity:            strings.TrimSpace(req.Commodity),
	}

	resp, err := a.GetOneContractRates(ctx, creds, env, oneReq)
	if err != nil {
		return nil, err
	}

	return NormalizeOneContractRates(a.CarrierSCAC, resp, &req), nil
}

// handleContractRatesHTTPError inspects the HTTP response body and maps error codes to LogisticsHQ integration errors.
func (a *OneAdapter) handleContractRatesHTTPError(op string, statusCode int, respBody []byte, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)
	bodyStr := strings.TrimSpace(string(respBody))

	var detailMsg string
	if bodyStr != "" && strings.HasPrefix(bodyStr, "{") {
		var errDTO oneRateErrorDTO
		if err := json.Unmarshal(respBody, &errDTO); err == nil {
			if len(errDTO.Errors) > 0 {
				detailMsg = errDTO.Errors[0].ErrorCodeMessage
				if errDTO.Errors[0].Property != "" {
					detailMsg = fmt.Sprintf("%s (property: %s)", detailMsg, errDTO.Errors[0].Property)
				}
			} else if errDTO.ErrorDescription != "" {
				detailMsg = errDTO.ErrorDescription
			} else if errDTO.Message != "" {
				detailMsg = errDTO.Message
			} else if errDTO.Details != "" {
				detailMsg = errDTO.Details
			} else if errDTO.StatusCodeMessage != "" {
				detailMsg = errDTO.StatusCodeMessage
			}
		}
	}

	if detailMsg == "" && bodyStr != "" {
		if len(bodyStr) > 300 {
			detailMsg = bodyStr[:300] + "..."
		} else {
			detailMsg = bodyStr
		}
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "ONE rejected contract rate request as invalid (400)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		} else if sanitizedMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, sanitizedMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeInvalidRequest, msg, http.StatusBadRequest, false, originalErr)

	case http.StatusUnauthorized:
		msg := "ONE Contract Rate API authentication failed (401)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeAuthFailed, msg, http.StatusUnauthorized, false, originalErr)

	case http.StatusForbidden:
		msg := "ONE Contract Rate API access forbidden (403): check subscription permissions, API key, and contract rights"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeForbidden, msg, http.StatusForbidden, false, originalErr)

	case http.StatusNotFound:
		msg := "No contracted rates found matching specified criteria (404)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeNotFound, msg, http.StatusNotFound, false, originalErr)

	case http.StatusUnprocessableEntity: // 422
		msg := "ONE Contract Rate request unprocessable (422)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeInvalidRequest, msg, http.StatusUnprocessableEntity, false, originalErr)

	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeRateLimited, "ONE Contract Rate API rate limit exceeded. Please retry later.", http.StatusTooManyRequests, true, originalErr)

	case http.StatusBadGateway, http.StatusServiceUnavailable:
		msg := "ONE Contract Rate gateway unavailable"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeUnavailable, msg, statusCode, true, originalErr)

	case http.StatusGatewayTimeout:
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeTimeout, "ONE Contract Rate gateway timed out (504)", http.StatusGatewayTimeout, true, originalErr)

	default:
		msg := fmt.Sprintf("ONE Contract Rate gateway returned HTTP %d", statusCode)
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeUnavailable, msg, statusCode, statusCode >= 500, originalErr)
	}
}

// MapCanonicalEquipmentToONECodes maps canonical LogisticsHQ container equipment types to ONE rating units.
func MapCanonicalEquipmentToONECodes(equipType string) []string {
	normalized := strings.ToUpper(strings.TrimSpace(equipType))
	switch normalized {
	case "20GP", "20FT", "20", "20G1":
		return []string{"D2"}
	case "40GP", "40FT", "40", "40G1":
		return []string{"D4"}
	case "40HC", "40HQ", "40H1":
		return []string{"D5"}
	case "20RF", "20REEFER":
		return []string{"R2"}
	case "40HR", "40RF", "40REEFER":
		return []string{"R5"}
	case "D2":
		return []string{"D2"}
	case "D4":
		return []string{"D4"}
	case "D5":
		return []string{"D5"}
	case "":
		return []string{"D2", "D4", "D5"}
	default:
		return []string{normalized}
	}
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

// NormalizeOneContractRates maps raw ONE Contract Rate response models into canonical NormalizedCarrierRate structs.
// It strictly respects financial calculation rules:
// - Inclusive surcharges (inclusive: "Y") are ALREADY included in OceanFreight and are NOT double-counted.
// - Non-inclusive surcharges (inclusive: "N" or other) are attributed to origin, destination, or general surcharges.
// - Multi-currency charges are preserved at their currency boundaries and never blindly summed across currencies.
// - Open-ended validity dates ("9999-12-31") are parsed cleanly.
func NormalizeOneContractRates(carrierSCAC string, resp *domain.OneContractRateResponse, req *domain.ContractRateRequest) []domain.NormalizedCarrierRate {
	if resp == nil || len(resp.Contents) == 0 {
		return []domain.NormalizedCarrierRate{}
	}

	scac := strings.TrimSpace(carrierSCAC)
	if scac == "" {
		scac = "ONEY"
	}

	var normalized []domain.NormalizedCarrierRate

	for _, group := range resp.Contents {
		for _, record := range group {
			contract := record.Contract
			route := record.Route

			carrierName := strings.TrimSpace(contract.CarrierName)
			if carrierName == "" {
				carrierName = "Ocean Network Express"
			}
			recordSCAC := strings.TrimSpace(contract.CarrierCode)
			if recordSCAC == "" {
				recordSCAC = scac
			}

			originPort := strings.TrimSpace(route.PlaceOfReceipt)
			if originPort == "" && req != nil {
				originPort = req.OriginPort
			}
			destPort := strings.TrimSpace(route.Delivery)
			if destPort == "" && req != nil {
				destPort = req.DestinationPort
			}

			// Via port synthesis
			var viaParts []string
			for _, v := range route.OriginVia {
				vTrim := strings.TrimSpace(v)
				if vTrim != "" {
					viaParts = append(viaParts, vTrim)
				}
			}
			for _, v := range route.DestinationVia {
				vTrim := strings.TrimSpace(v)
				if vTrim != "" {
					viaParts = append(viaParts, vTrim)
				}
			}
			viaPort := strings.Join(viaParts, ",")

			// Free days computation from DemurrageDetention
			freeDays := 0
			for _, dd := range record.DemurrageDetention {
				if int(dd.FreeTime) > freeDays {
					freeDays = int(dd.FreeTime)
				}
			}

			transitDays := int(route.TransitTime)

			// Process rate details (per container size / rating unit)
			for _, detail := range record.Rate {
				baseCurrency := strings.TrimSpace(detail.OftCurrency)
				if baseCurrency == "" {
					baseCurrency = "USD"
				}

				oceanFreight := detail.OceanFreight
				var originCharges float64
				var destCharges float64
				var otherSubjectToCharges float64

				// Sum Origin Arbitraries matching base currency
				for _, oa := range detail.OriginArbitrary {
					oaCurr := strings.TrimSpace(oa.Currency)
					if oaCurr == "" || strings.EqualFold(oaCurr, baseCurrency) {
						originCharges += oa.ChargeAmount
					}
				}

				// Sum Destination Arbitraries matching base currency
				for _, da := range detail.DestinationArbitrary {
					daCurr := strings.TrimSpace(da.Currency)
					if daCurr == "" || strings.EqualFold(daCurr, baseCurrency) {
						destCharges += da.ChargeAmount
					}
				}

				// Surcharge Breakdown & Currency Isolation
				for _, sc := range detail.Surcharge {
					// 1. Inclusive surcharges are ALREADY in OceanFreight -> DO NOT ADD
					if strings.EqualFold(strings.TrimSpace(sc.Inclusive), "Y") {
						continue
					}

					// 2. Check Currency Isolation
					scCurr := strings.TrimSpace(sc.Currency)
					scAmount := sc.ChargeAmount
					isSameCurrency := strings.EqualFold(scCurr, baseCurrency) || (scCurr == "" && scAmount > 0)

					// Allow USD converted amount only when base currency is USD and native currency differs
					if !isSameCurrency && strings.EqualFold(baseCurrency, "USD") && sc.UsdChargeAmount > 0 {
						scAmount = sc.UsdChargeAmount
						isSameCurrency = true
					}

					// Preserve multi-currency boundary: never blindly sum differing currencies
					if !isSameCurrency {
						continue
					}

					// 3. Categorize charge by code or rating unit
					codeUpper := strings.ToUpper(strings.TrimSpace(sc.ChargeCode))
					switch {
					case codeUpper == "THL" || codeUpper == "OTHC" || codeUpper == "ORC" || strings.HasPrefix(codeUpper, "OTHC") || strings.HasPrefix(codeUpper, "ORIGIN"):
						originCharges += scAmount
					case codeUpper == "THD" || codeUpper == "DTHC" || strings.HasPrefix(codeUpper, "DTHC") || strings.HasPrefix(codeUpper, "DEST"):
						destCharges += scAmount
					default:
						otherSubjectToCharges += scAmount
					}
				}

				totalBuy := oceanFreight + originCharges + destCharges + otherSubjectToCharges
				if totalBuy == 0 && oceanFreight > 0 {
					totalBuy = oceanFreight
				}

				// Dates Parsing
				validFrom := parseRateDate(detail.RateEffectiveDate, contract.ContractEffectiveDate, time.Now().UTC())
				validUntil := parseRateExpirationDate(detail.RateExpirationDate, contract.ContractExpirationDate, validFrom.AddDate(1, 0, 0))

				equipType := MapONERatingUnitToCanonicalEquipment(detail.RatingUnit)

				contractNum := strings.TrimSpace(contract.ContractNumber)
				rateID := fmt.Sprintf("ONEY-CR-%s-%s-%s", contractNum, detail.RatingUnit, validFrom.Format("20060102"))
				if contractNum == "" {
					rateID = fmt.Sprintf("ONEY-CR-%s-%d", detail.RatingUnit, time.Now().UnixNano())
				}

				normalized = append(normalized, domain.NormalizedCarrierRate{
					RateID:             rateID,
					CarrierSCAC:        recordSCAC,
					CarrierName:        carrierName,
					OriginPort:         originPort,
					DestinationPort:    destPort,
					ViaPort:            viaPort,
					EquipmentType:      equipType,
					Currency:           baseCurrency,
					OceanFreight:       oceanFreight,
					OriginCharges:      originCharges,
					DestinationCharges: destCharges,
					TotalBuyPrice:      totalBuy,
					TransitDays:        transitDays,
					FreeDays:           freeDays,
					ValidFrom:          validFrom,
					ValidUntil:         validUntil,
					IsContractRate:     true,
				})
			}
		}
	}

	return normalized
}

// parseRateDate parses standard YYYY-MM-DD dates, falling back to contract date or default.
func parseRateDate(primary, secondary string, fallback time.Time) time.Time {
	p := strings.TrimSpace(primary)
	if p != "" {
		if t, err := time.Parse("2006-01-02", p); err == nil {
			return t
		}
	}
	s := strings.TrimSpace(secondary)
	if s != "" {
		if t, err := time.Parse("2006-01-02", s); err == nil {
			return t
		}
	}
	return fallback
}

// parseRateExpirationDate parses standard YYYY-MM-DD dates with special support for open-ended "9999-12-31".
func parseRateExpirationDate(primary, secondary string, fallback time.Time) time.Time {
	p := strings.TrimSpace(primary)
	if p != "" {
		if t, err := time.Parse("2006-01-02", p); err == nil {
			return t
		}
	}
	s := strings.TrimSpace(secondary)
	if s != "" {
		if t, err := time.Parse("2006-01-02", s); err == nil {
			return t
		}
	}
	return fallback
}
