package domain

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	consumptionDateRegex     = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	consumptionDateTimeRegex = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}`)
)

// =============================================================================
// Consumption Enums & Types
// =============================================================================

// ReportingSource distinguishes provider-reported metrics from internally observed telemetry.
type ReportingSource string

const (
	SourceProviderReported ReportingSource = "PROVIDER_REPORTED"
	SourceObservedInternal ReportingSource = "OBSERVED_INTERNAL"
)

func ParseReportingSource(s string) ReportingSource {
	upper := strings.ToUpper(strings.TrimSpace(s))
	switch upper {
	case "PROVIDER", "PROVIDER_REPORTED", "CARRIER":
		return SourceProviderReported
	case "INTERNAL", "OBSERVED", "OBSERVED_INTERNAL", "LOGISTICSHQ":
		return SourceObservedInternal
	default:
		return SourceProviderReported
	}
}

// ConsumptionPeriod represents supported reporting time windows.
type ConsumptionPeriod string

const (
	PeriodToday        ConsumptionPeriod = "TODAY"
	PeriodYesterday    ConsumptionPeriod = "YESTERDAY"
	PeriodCurrentWeek  ConsumptionPeriod = "CURRENT_WEEK"
	PeriodLastWeek     ConsumptionPeriod = "LAST_WEEK"
	PeriodCurrentMonth ConsumptionPeriod = "CURRENT_MONTH"
	PeriodLastMonth    ConsumptionPeriod = "LAST_MONTH"
	PeriodCustom       ConsumptionPeriod = "CUSTOM"
)

// ParseConsumptionPeriod parses and validates a period string.
func ParseConsumptionPeriod(s string) (ConsumptionPeriod, bool) {
	upper := strings.ToUpper(strings.TrimSpace(s))
	switch upper {
	case "TODAY", "1":
		return PeriodToday, true
	case "YESTERDAY", "2":
		return PeriodYesterday, true
	case "CURRENT_WEEK", "CURRENTWEEK", "3":
		return PeriodCurrentWeek, true
	case "LAST_WEEK", "LASTWEEK", "4":
		return PeriodLastWeek, true
	case "CURRENT_MONTH", "CURRENTMONTH", "5":
		return PeriodCurrentMonth, true
	case "LAST_MONTH", "LASTMONTH", "6":
		return PeriodLastMonth, true
	case "CUSTOM", "RANGE", "DATE_RANGE":
		return PeriodCustom, true
	default:
		return "", false
	}
}

// ToMSCPredefinedCode returns the MSC integer enum path string (1-6) and the textual name.
func (p ConsumptionPeriod) ToMSCPredefinedCode() (code string, name string, ok bool) {
	switch p {
	case PeriodToday:
		return "1", "Today", true
	case PeriodYesterday:
		return "2", "Yesterday", true
	case PeriodCurrentWeek:
		return "3", "CurrentWeek", true
	case PeriodLastWeek:
		return "4", "LastWeek", true
	case PeriodCurrentMonth:
		return "5", "CurrentMonth", true
	case PeriodLastMonth:
		return "6", "LastMonth", true
	default:
		return "", "", false
	}
}

// =============================================================================
// Query Filters & Validation
// =============================================================================

// ConsumptionFilter encapsulates parameters for consumption reporting queries.
type ConsumptionFilter struct {
	Carrier     string            `json:"carrier,omitempty"`
	Period      ConsumptionPeriod `json:"period"`
	StartDate   string            `json:"start_date,omitempty"`
	EndDate     string            `json:"end_date,omitempty"`
	Source      ReportingSource   `json:"source,omitempty"`
	APIName     string            `json:"api_name,omitempty"`
	Environment Environment       `json:"environment,omitempty"`
	BypassCache bool              `json:"bypass_cache,omitempty"`
}

// Validate validates the consumption filter parameters.
func (f *ConsumptionFilter) Validate() error {
	if f.Period == "" {
		f.Period = PeriodToday
	}

	period, ok := ParseConsumptionPeriod(string(f.Period))
	if !ok {
		return NewIntegrationError(
			"COMMON",
			"VALIDATE_CONSUMPTION_FILTER",
			ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid reporting period: '%s'. Allowed: TODAY, YESTERDAY, CURRENT_WEEK, LAST_WEEK, CURRENT_MONTH, LAST_MONTH, CUSTOM", f.Period),
			http.StatusBadRequest,
			false,
			nil,
		)
	}
	f.Period = period

	if f.Source == "" {
		f.Source = SourceProviderReported
	}

	// Validate date range for custom period
	if f.Period == PeriodCustom {
		start := strings.TrimSpace(f.StartDate)
		end := strings.TrimSpace(f.EndDate)

		if start == "" || end == "" {
			return NewIntegrationError(
				"COMMON",
				"VALIDATE_CONSUMPTION_FILTER",
				ErrCodeInvalidRequest,
				"Both start_date and end_date are required when period is CUSTOM",
				http.StatusBadRequest,
				false,
				nil,
			)
		}

		startTime, err := parseFlexDate(start)
		if err != nil {
			return NewIntegrationError(
				"COMMON",
				"VALIDATE_CONSUMPTION_FILTER",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid start_date format '%s'. Expected YYYY-MM-DD or RFC 3339", start),
				http.StatusBadRequest,
				false,
				err,
			)
		}

		endTime, err := parseFlexDate(end)
		if err != nil {
			return NewIntegrationError(
				"COMMON",
				"VALIDATE_CONSUMPTION_FILTER",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid end_date format '%s'. Expected YYYY-MM-DD or RFC 3339", end),
				http.StatusBadRequest,
				false,
				err,
			)
		}

		if startTime.After(endTime) {
			return NewIntegrationError(
				"COMMON",
				"VALIDATE_CONSUMPTION_FILTER",
				ErrCodeInvalidRequest,
				fmt.Sprintf("start_date (%s) cannot be after end_date (%s)", start, end),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
	}

	return nil
}

func parseFlexDate(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if consumptionDateRegex.MatchString(s) {
		return time.Parse("2006-01-02", s)
	}
	if consumptionDateTimeRegex.MatchString(s) {
		t, err := time.Parse(time.RFC3339, s)
		if err == nil {
			return t, nil
		}
		return time.Parse("2006-01-02T15:04:05", s)
	}
	return time.Time{}, fmt.Errorf("unrecognized date format: %s", s)
}

// =============================================================================
// MSC Raw DTOs (per OpenAPI 3.0.1 Specification)
// =============================================================================

// MSCTransactionsStatisticsResult represents an individual API metric item returned by MSC Reporting.
// Note: TotalCount, SuccessCount, PercentageOfSuccess, FailedRequestsCount, and PercentageOfError
// are string-typed in the OpenAPI specification.
type MSCTransactionsStatisticsResult struct {
	ApiName             string `json:"ApiName"`
	ClientID            string `json:"ClientId"`
	Caller              string `json:"Caller"`
	TotalCount          string `json:"TotalCount"`
	SuccessCount        string `json:"SuccessCount"`
	PercentageOfSuccess string `json:"PercentageOfSuccess"`
	FailedRequestsCount string `json:"FailedRequestsCount"`
	PercentageOfError   string `json:"PercentageOfError"`
}

func (r *MSCTransactionsStatisticsResult) UnmarshalJSON(data []byte) error {
	type Alias MSCTransactionsStatisticsResult
	aux := struct {
		*Alias
		AltApiName             string `json:"apiName"`
		AltClientID            string `json:"clientId"`
		AltCaller              string `json:"caller"`
		AltTotalCount          string `json:"totalCount"`
		AltSuccessCount        string `json:"successCount"`
		AltPercentageOfSuccess string `json:"percentageOfSuccess"`
		AltFailedRequestsCount string `json:"failedRequestsCount"`
		AltPercentageOfError   string `json:"percentageOfError"`
	}{
		Alias: (*Alias)(r),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	if r.ApiName == "" && aux.AltApiName != "" {
		r.ApiName = aux.AltApiName
	}
	if r.ClientID == "" && aux.AltClientID != "" {
		r.ClientID = aux.AltClientID
	}
	if r.Caller == "" && aux.AltCaller != "" {
		r.Caller = aux.AltCaller
	}
	if r.TotalCount == "" && aux.AltTotalCount != "" {
		r.TotalCount = aux.AltTotalCount
	}
	if r.SuccessCount == "" && aux.AltSuccessCount != "" {
		r.SuccessCount = aux.AltSuccessCount
	}
	if r.PercentageOfSuccess == "" && aux.AltPercentageOfSuccess != "" {
		r.PercentageOfSuccess = aux.AltPercentageOfSuccess
	}
	if r.FailedRequestsCount == "" && aux.AltFailedRequestsCount != "" {
		r.FailedRequestsCount = aux.AltFailedRequestsCount
	}
	if r.PercentageOfError == "" && aux.AltPercentageOfError != "" {
		r.PercentageOfError = aux.AltPercentageOfError
	}
	return nil
}

// MSCReportSearchByResponse is the envelope returned by GET /report and GET /report/{Date}.
type MSCReportSearchByResponse struct {
	Data []MSCTransactionsStatisticsResult `json:"data"`
}

// MSCReportSubError is a single granular error returned by MSC.
type MSCReportSubError struct {
	Reason  string `json:"reason"`
	Message string `json:"message"`
}

// MSCReportError represents the error response schema defined by MSC Reporting.
type MSCReportError struct {
	HTTPMethod     string              `json:"httpMethod"`
	RequestURI     string              `json:"requestUri"`
	Errors         []MSCReportSubError `json:"errors"`
	StatusCode     int                 `json:"statusCode"`
	StatusCodeText string              `json:"statusCodeText"`
	ErrorDateTime  string              `json:"errorDateTime"`
}

// =============================================================================
// Normalized Carrier-Independent Domain Models
// =============================================================================

// APIEndpointMetric represents normalized consumption metrics for a specific API endpoint.
type APIEndpointMetric struct {
	APIName           string  `json:"api_name"`
	ClientID          string  `json:"client_id,omitempty"`
	Caller            string  `json:"caller,omitempty"`
	TotalCount        int64   `json:"total_count"`
	SuccessCount      int64   `json:"success_count"`
	FailedCount       int64   `json:"failed_count"`
	SuccessPercentage float64 `json:"success_percentage"`
	ErrorPercentage   float64 `json:"error_percentage"`

	// Raw provider values preserved for exact audit traceability
	RawTotalCount          string `json:"raw_total_count,omitempty"`
	RawSuccessCount        string `json:"raw_success_count,omitempty"`
	RawFailedRequestsCount string `json:"raw_failed_requests_count,omitempty"`
	RawPercentageOfSuccess string `json:"raw_percentage_of_success,omitempty"`
	RawPercentageOfError   string `json:"raw_percentage_of_error,omitempty"`
}

// NormalizedConsumptionReport represents normalized consumption statistics for a carrier.
type NormalizedConsumptionReport struct {
	CarrierCode        string              `json:"carrier_code"`
	CarrierName        string              `json:"carrier_name"`
	ReportingSource    ReportingSource     `json:"reporting_source"`
	Period             ConsumptionPeriod   `json:"period"`
	StartDate          *string             `json:"start_date,omitempty"`
	EndDate            *string             `json:"end_date,omitempty"`
	TotalRequests      int64               `json:"total_requests"`
	SuccessfulRequests int64               `json:"successful_requests"`
	FailedRequests     int64               `json:"failed_requests"`
	SuccessPercentage  float64             `json:"success_percentage"`
	ErrorPercentage    float64             `json:"error_percentage"`
	Endpoints          []APIEndpointMetric `json:"endpoints"`
	LastUpdated        time.Time           `json:"last_updated"`
}

// ConsumptionOverview represents a consolidated summary across all active carrier integrations.
type ConsumptionOverview struct {
	TotalRequests      int64                         `json:"total_requests"`
	SuccessfulRequests int64                         `json:"successful_requests"`
	FailedRequests     int64                         `json:"failed_requests"`
	SuccessPercentage  float64                       `json:"success_percentage"`
	ErrorPercentage    float64                       `json:"error_percentage"`
	Period             ConsumptionPeriod             `json:"period"`
	StartDate          *string                       `json:"start_date,omitempty"`
	EndDate            *string                       `json:"end_date,omitempty"`
	CarrierSummaries   []NormalizedConsumptionReport `json:"carrier_summaries"`
	LastUpdated        time.Time                     `json:"last_updated"`
}

// =============================================================================
// Response Parsing & Normalization
// =============================================================================

// ParseMSCReportResponse unmarshals and normalizes the MSC Reporting JSON response.
func ParseMSCReportResponse(raw []byte, period ConsumptionPeriod, startDate, endDate *string) (*NormalizedConsumptionReport, error) {
	if len(raw) == 0 {
		return nil, NewIntegrationError(
			"MSC",
			"PARSE_REPORT_RESPONSE",
			ErrCodeInternal,
			"Received empty response payload from MSC Reporting API",
			http.StatusBadGateway,
			false,
			nil,
		)
	}

	var resp MSCReportSearchByResponse
	if err := json.Unmarshal(raw, &resp); err != nil || resp.Data == nil {
		// Attempt to parse as raw array directly for compatibility
		var directArray []MSCTransactionsStatisticsResult
		if errArray := json.Unmarshal(raw, &directArray); errArray == nil {
			resp.Data = directArray
		} else {
			// Attempt to parse as error structure for better messaging
			var errResp MSCReportError
			if errJson := json.Unmarshal(raw, &errResp); errJson == nil && len(errResp.Errors) > 0 {
				reasons := make([]string, len(errResp.Errors))
				for i, e := range errResp.Errors {
					reasons[i] = fmt.Sprintf("[%s] %s", e.Reason, e.Message)
				}
				return nil, NewIntegrationError(
					"MSC",
					"PARSE_REPORT_RESPONSE",
					ErrCodeInvalidRequest,
					fmt.Sprintf("MSC Reporting error (%d %s): %s", errResp.StatusCode, errResp.StatusCodeText, strings.Join(reasons, "; ")),
					http.StatusBadRequest,
					false,
					err,
				)
			}
			return nil, NewIntegrationError(
				"MSC",
				"PARSE_REPORT_RESPONSE",
				ErrCodeInternal,
				fmt.Sprintf("Failed to parse MSC Reporting JSON: %v", err),
				http.StatusBadGateway,
				false,
				err,
			)
		}
	}

	report := &NormalizedConsumptionReport{
		CarrierCode:     "MSC",
		CarrierName:     "Mediterranean Shipping Company",
		ReportingSource: SourceProviderReported,
		Period:          period,
		StartDate:       startDate,
		EndDate:         endDate,
		Endpoints:       make([]APIEndpointMetric, 0, len(resp.Data)),
		LastUpdated:     time.Now().UTC(),
	}

	if len(resp.Data) == 0 {
		// Valid empty results
		return report, nil
	}

	var totalCalls int64
	var totalSuccess int64
	var totalFailed int64

	for idx, item := range resp.Data {
		total, errTotal := parseSafeInt(item.TotalCount)
		success, errSuccess := parseSafeInt(item.SuccessCount)
		failed, errFailed := parseSafeInt(item.FailedRequestsCount)

		if errTotal != nil || errSuccess != nil || errFailed != nil {
			return nil, NewIntegrationError(
				"MSC",
				"PARSE_REPORT_RESPONSE",
				ErrCodeInternal,
				fmt.Sprintf("Invalid numeric string at item %d (TotalCount='%s', SuccessCount='%s', FailedRequestsCount='%s')",
					idx, item.TotalCount, item.SuccessCount, item.FailedRequestsCount),
				http.StatusBadGateway,
				false,
				nil,
			)
		}

		pctSuccess, errPctS := parseSafeFloat(item.PercentageOfSuccess)
		pctError, errPctE := parseSafeFloat(item.PercentageOfError)

		// If percentages were invalid or omitted, calculate accurately
		if errPctS != nil || errPctE != nil {
			if total > 0 {
				pctSuccess = roundFloat((float64(success)/float64(total))*100.0, 2)
				pctError = roundFloat((float64(failed)/float64(total))*100.0, 2)
			} else {
				pctSuccess = 0.0
				pctError = 0.0
			}
		}

		metric := APIEndpointMetric{
			APIName:                item.ApiName,
			ClientID:               item.ClientID,
			Caller:                 item.Caller,
			TotalCount:             total,
			SuccessCount:           success,
			FailedCount:            failed,
			SuccessPercentage:      pctSuccess,
			ErrorPercentage:        pctError,
			RawTotalCount:          item.TotalCount,
			RawSuccessCount:        item.SuccessCount,
			RawFailedRequestsCount: item.FailedRequestsCount,
			RawPercentageOfSuccess: item.PercentageOfSuccess,
			RawPercentageOfError:   item.PercentageOfError,
		}

		totalCalls += total
		totalSuccess += success
		totalFailed += failed

		report.Endpoints = append(report.Endpoints, metric)
	}

	report.TotalRequests = totalCalls
	report.SuccessfulRequests = totalSuccess
	report.FailedRequests = totalFailed

	if totalCalls > 0 {
		report.SuccessPercentage = roundFloat((float64(totalSuccess)/float64(totalCalls))*100.0, 2)
		report.ErrorPercentage = roundFloat((float64(totalFailed)/float64(totalCalls))*100.0, 2)
	} else {
		report.SuccessPercentage = 0.0
		report.ErrorPercentage = 0.0
	}

	return report, nil
}

func parseSafeInt(s string) (int64, error) {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return 0, nil
	}
	val, err := strconv.ParseInt(trimmed, 10, 64)
	if err != nil {
		return 0, err
	}
	return val, nil
}

func parseSafeFloat(s string) (float64, error) {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return 0.0, nil
	}
	val, err := strconv.ParseFloat(trimmed, 64)
	if err != nil {
		return 0.0, err
	}
	if math.IsNaN(val) || math.IsInf(val, 0) {
		return 0.0, nil
	}
	return roundFloat(val, 2), nil
}

func roundFloat(val float64, precision uint) float64 {
	ratio := math.Pow(10, float64(precision))
	return math.Round(val*ratio) / ratio
}

// =============================================================================
// Database Record Models (Migration 135)
// =============================================================================

// ConsumptionSnapshotRecord represents a persisted consumption summary snapshot in carrier_consumption_snapshots.
type ConsumptionSnapshotRecord struct {
	ID                 int64                     `json:"id" db:"id"`
	OrgID              int64                     `json:"org_id" db:"org_id"`
	CarrierCode        string                    `json:"carrier_code" db:"carrier_code"`
	ReportingSource    ReportingSource           `json:"reporting_source" db:"reporting_source"`
	Period             ConsumptionPeriod         `json:"period" db:"period"`
	StartDate          *string                   `json:"start_date,omitempty" db:"start_date"`
	EndDate            *string                   `json:"end_date,omitempty" db:"end_date"`
	TotalRequests      int64                     `json:"total_requests" db:"total_requests"`
	SuccessfulRequests int64                     `json:"successful_requests" db:"successful_requests"`
	FailedRequests     int64                     `json:"failed_requests" db:"failed_requests"`
	SuccessPercentage  float64                   `json:"success_percentage" db:"success_percentage"`
	ErrorPercentage    float64                   `json:"error_percentage" db:"error_percentage"`
	SyncStatus         string                    `json:"sync_status" db:"sync_status"`
	LastError          *string                   `json:"last_error,omitempty" db:"last_error"`
	RawPayload         *string                   `json:"raw_payload,omitempty" db:"raw_payload"`
	FetchedAt          time.Time                 `json:"fetched_at" db:"fetched_at"`
	CreatedAt          time.Time                 `json:"created_at" db:"created_at"`
	UpdatedAt          time.Time                 `json:"updated_at" db:"updated_at"`
	Endpoints          []APIEndpointMetricRecord `json:"endpoints,omitempty"`
}

// APIEndpointMetricRecord represents an individual API endpoint record in carrier_consumption_endpoint_metrics.
type APIEndpointMetricRecord struct {
	ID                int64     `json:"id" db:"id"`
	SnapshotID        int64     `json:"snapshot_id" db:"snapshot_id"`
	OrgID             int64     `json:"org_id" db:"org_id"`
	CarrierCode       string    `json:"carrier_code" db:"carrier_code"`
	APIName           string    `json:"api_name" db:"api_name"`
	ClientID          *string   `json:"client_id,omitempty" db:"client_id"`
	Caller            *string   `json:"caller,omitempty" db:"caller"`
	TotalCount        int64     `json:"total_count" db:"total_count"`
	SuccessCount      int64     `json:"success_count" db:"success_count"`
	FailedCount       int64     `json:"failed_count" db:"failed_count"`
	SuccessPercentage float64   `json:"success_percentage" db:"success_percentage"`
	ErrorPercentage   float64   `json:"error_percentage" db:"error_percentage"`
	CreatedAt         time.Time `json:"created_at" db:"created_at"`
}

// ConsumptionSyncMetadataRecord represents synchronization status in carrier_consumption_sync_metadata.
type ConsumptionSyncMetadataRecord struct {
	ID              int64           `json:"id" db:"id"`
	OrgID           int64           `json:"org_id" db:"org_id"`
	CarrierCode     string          `json:"carrier_code" db:"carrier_code"`
	ReportingSource ReportingSource `json:"reporting_source" db:"reporting_source"`
	Status          string          `json:"status" db:"status"`
	LastSyncedAt    *time.Time      `json:"last_synced_at,omitempty" db:"last_synced_at"`
	LastError       *string         `json:"last_error,omitempty" db:"last_error"`
	CreatedAt       time.Time       `json:"created_at" db:"created_at"`
	UpdatedAt       time.Time       `json:"updated_at" db:"updated_at"`
}

// ConsumptionSyncResponse represents the response after triggering on-demand synchronization.
type ConsumptionSyncResponse struct {
	Status          string          `json:"status"`
	CarrierCode     string          `json:"carrier_code"`
	ReportingSource ReportingSource `json:"reporting_source"`
	TotalRequests   int64           `json:"total_requests"`
	Message         string          `json:"message"`
	SyncedAt        time.Time       `json:"synced_at"`
}

// APIBreakdownItem represents aggregated consumption grouped by carrier and API endpoint name.
type APIBreakdownItem struct {
	CarrierCode        string            `json:"carrier_code"`
	APIName            string            `json:"api_name"`
	ReportingSource    ReportingSource   `json:"reporting_source"`
	Period             ConsumptionPeriod `json:"period"`
	TotalRequests      int64             `json:"total_requests"`
	SuccessfulRequests int64             `json:"successful_requests"`
	FailedRequests     int64             `json:"failed_requests"`
	SuccessPercentage  float64           `json:"success_percentage"`
	ErrorPercentage    float64           `json:"error_percentage"`
	CallerCount        int               `json:"caller_count"`
}

// ConsumptionAPIBreakdownResponse represents the response containing API-level breakdowns.
type ConsumptionAPIBreakdownResponse struct {
	Period             ConsumptionPeriod  `json:"period"`
	ReportingSource    ReportingSource    `json:"reporting_source"`
	TotalAPIs          int                `json:"total_apis"`
	TotalRequests      int64              `json:"total_requests"`
	SuccessfulRequests int64              `json:"successful_requests"`
	FailedRequests     int64              `json:"failed_requests"`
	SuccessPercentage  float64            `json:"success_percentage"`
	ErrorPercentage    float64            `json:"error_percentage"`
	APIs               []APIBreakdownItem `json:"apis"`
	LastUpdated        time.Time          `json:"last_updated"`
}

// ToNormalizedReport converts a database snapshot record to a NormalizedConsumptionReport.
func (rec *ConsumptionSnapshotRecord) ToNormalizedReport() *NormalizedConsumptionReport {
	report := &NormalizedConsumptionReport{
		CarrierCode:        rec.CarrierCode,
		ReportingSource:    rec.ReportingSource,
		Period:             rec.Period,
		StartDate:          rec.StartDate,
		EndDate:            rec.EndDate,
		TotalRequests:      rec.TotalRequests,
		SuccessfulRequests: rec.SuccessfulRequests,
		FailedRequests:     rec.FailedRequests,
		SuccessPercentage:  rec.SuccessPercentage,
		ErrorPercentage:    rec.ErrorPercentage,
		LastUpdated:        rec.FetchedAt,
		Endpoints:          make([]APIEndpointMetric, 0, len(rec.Endpoints)),
	}

	for _, ep := range rec.Endpoints {
		var clientID, caller string
		if ep.ClientID != nil {
			clientID = *ep.ClientID
		}
		if ep.Caller != nil {
			caller = *ep.Caller
		}
		report.Endpoints = append(report.Endpoints, APIEndpointMetric{
			APIName:           ep.APIName,
			ClientID:          clientID,
			Caller:            caller,
			TotalCount:        ep.TotalCount,
			SuccessCount:      ep.SuccessCount,
			FailedCount:       ep.FailedCount,
			SuccessPercentage: ep.SuccessPercentage,
			ErrorPercentage:   ep.ErrorPercentage,
		})
	}

	return report
}

// FromNormalizedReport constructs a ConsumptionSnapshotRecord from a NormalizedConsumptionReport.
func FromNormalizedReport(orgID int64, report *NormalizedConsumptionReport) *ConsumptionSnapshotRecord {
	snapshot := &ConsumptionSnapshotRecord{
		OrgID:              orgID,
		CarrierCode:        report.CarrierCode,
		ReportingSource:    report.ReportingSource,
		Period:             report.Period,
		StartDate:          report.StartDate,
		EndDate:            report.EndDate,
		TotalRequests:      report.TotalRequests,
		SuccessfulRequests: report.SuccessfulRequests,
		FailedRequests:     report.FailedRequests,
		SuccessPercentage:  report.SuccessPercentage,
		ErrorPercentage:    report.ErrorPercentage,
		SyncStatus:         "SUCCESS",
		FetchedAt:          report.LastUpdated,
		Endpoints:          make([]APIEndpointMetricRecord, 0, len(report.Endpoints)),
	}

	for _, ep := range report.Endpoints {
		var clientIDPtr, callerPtr *string
		if ep.ClientID != "" {
			cID := ep.ClientID
			clientIDPtr = &cID
		}
		if ep.Caller != "" {
			c := ep.Caller
			callerPtr = &c
		}

		snapshot.Endpoints = append(snapshot.Endpoints, APIEndpointMetricRecord{
			OrgID:             orgID,
			CarrierCode:       report.CarrierCode,
			APIName:           ep.APIName,
			ClientID:          clientIDPtr,
			Caller:            callerPtr,
			TotalCount:        ep.TotalCount,
			SuccessCount:      ep.SuccessCount,
			FailedCount:       ep.FailedCount,
			SuccessPercentage: ep.SuccessPercentage,
			ErrorPercentage:   ep.ErrorPercentage,
		})
	}

	return snapshot
}
