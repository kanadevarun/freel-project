package reports

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/freel/backend/internal/contracts"
	"github.com/freel/backend/internal/invoices"
	"github.com/jmoiron/sqlx"
)

// firstErr runs summary queries and keeps the first failure, so a broken
// query is reported instead of silently showing 0.
type firstErr struct{ err error }

func (f *firstErr) get(ctx context.Context, db *sqlx.DB, dst interface{}, q string, args ...interface{}) {
	if f.err != nil {
		return
	}
	if err := db.GetContext(ctx, dst, q, args...); err != nil {
		f.err = err
	}
}

type Repository interface {
	GetOperationalVolumeMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error)
	GetRevenueFinanceMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error)
	GetCommercialFunnelMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error)
	GetContractComplianceMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error)

	SaveReportSnapshot(ctx context.Context, s *AnalyticsReportSnapshot) error
	GetReportSnapshot(ctx context.Context, orgID, id int64) (*AnalyticsReportSnapshot, error)
	ListReportSnapshots(ctx context.Context, orgID int64, limit int) ([]AnalyticsReportSnapshot, error)

	SaveExportRequest(ctx context.Context, req *ReportExportRequest) error
	SaveDistributionRequest(ctx context.Context, req *ReportDistributionRequest) error
	ListDistributionRequests(ctx context.Context, orgID int64, limit int) ([]ReportDistributionRequest, error)
	CreateApprovalForDistribution(ctx context.Context, orgID, userID int64, userName, reportType, recipients, notes, corrID string) (int64, error)
}

type sqlRepository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &sqlRepository{db: db}
}

func (r *sqlRepository) GetOperationalVolumeMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error) {
	series := make([]HistoricalDataPointDTO, 0)
	metrics := make(map[string]interface{})

	// 1. Monthly shipment volume series
	querySeries := `
		SELECT DATE_FORMAT(created_at, '%Y-%m') AS period, COUNT(*) AS volume
		FROM shipments
		WHERE org_id = ? AND created_at >= ? AND created_at <= ?
		GROUP BY DATE_FORMAT(created_at, '%Y-%m')
		ORDER BY period ASC
	`
	rows, err := r.db.QueryContext(ctx, querySeries, orgID, start, end)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var period string
			var vol int
			if err := rows.Scan(&period, &vol); err == nil {
				v := vol
				series = append(series, HistoricalDataPointDTO{
					Period: period,
					Value:  float64(vol),
					Volume: &v,
					Unit:   "shipments",
				})
			}
		}
	}

	// 2. Summary: shipments created in the period, and where shipments stand now.
	var totalShipments, inTransitCount, deliveredCount, problemCount int
	var fe firstErr
	fe.get(ctx, r.db, &totalShipments, `SELECT COUNT(*) FROM shipments WHERE org_id = ? AND created_at >= ? AND created_at <= ?`, orgID, start, end)
	fe.get(ctx, r.db, &inTransitCount, `SELECT COUNT(*) FROM shipments WHERE org_id = ? AND status = 'IN_TRANSIT'`, orgID)
	fe.get(ctx, r.db, &deliveredCount, `SELECT COUNT(*) FROM shipments WHERE org_id = ? AND status = 'DELIVERED'`, orgID)
	fe.get(ctx, r.db, &problemCount, `SELECT COUNT(*) FROM shipments WHERE org_id = ? AND status IN ('EXCEPTION', 'DELAYED')`, orgID)
	if fe.err != nil {
		return nil, nil, fe.err
	}

	metrics["total_shipments"] = totalShipments
	metrics["in_transit"] = inTransitCount
	metrics["delivered"] = deliveredCount
	metrics["with_problems"] = problemCount
	// Delivery dates aren't recorded, so an on-time rate can't be worked out.
	// It used to show a fixed 92.5% / 94.2%.
	metrics["on_time_delivery_rate"] = nil

	// Carrier performance distribution
	carrierRows, err := r.db.QueryContext(ctx, `
		SELECT COALESCE(carrier_scac, 'UNKNOWN') AS carrier, COUNT(*) AS count
		FROM shipments
		WHERE org_id = ? AND created_at >= ? AND created_at <= ?
		GROUP BY carrier_scac
		ORDER BY count DESC
		LIMIT 5
	`, orgID, start, end)
	carrierDist := make(map[string]int)
	if err == nil {
		defer carrierRows.Close()
		for carrierRows.Next() {
			var scac string
			var count int
			if err := carrierRows.Scan(&scac, &count); err == nil {
				carrierDist[scac] = count
			}
		}
	}
	metrics["top_carriers"] = carrierDist

	return series, metrics, nil
}

func (r *sqlRepository) GetRevenueFinanceMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error) {
	series := make([]HistoricalDataPointDTO, 0)
	metrics := make(map[string]interface{})
	// Real invoices live in customer_invoices (the old "invoices" table is unused).
	// Drafts, invoices waiting for approval and cancelled ones are not revenue.
	issued := invoices.EffectiveStatusSQL + ` NOT IN ('Draft', 'Pending Approval', 'Cancelled')`
	invDate := `COALESCE(invoice_date, DATE(created_at))`

	var currencies []string
	if err := r.db.SelectContext(ctx, &currencies, `SELECT DISTINCT UPPER(currency) FROM customer_invoices WHERE org_id = ? AND currency <> '' AND `+issued, orgID); err != nil {
		return nil, nil, err
	}
	unit := "USD"
	if len(currencies) == 1 {
		unit = currencies[0]
	} else if len(currencies) > 1 {
		unit = "mixed currencies"
	}

	rows, err := r.db.QueryContext(ctx, `
		SELECT DATE_FORMAT(`+invDate+`, '%Y-%m') AS period, COALESCE(SUM(total_amount), 0.0), COUNT(*)
		FROM customer_invoices
		WHERE org_id = ? AND `+invDate+` >= DATE(?) AND `+invDate+` <= DATE(?) AND `+issued+`
		GROUP BY period ORDER BY period ASC`, orgID, start, end)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var period string
		var amt float64
		var cnt int
		if err := rows.Scan(&period, &amt, &cnt); err == nil {
			c := cnt
			series = append(series, HistoricalDataPointDTO{Period: period, Value: amt, Volume: &c, Unit: unit})
		}
	}

	var totalInvoiced, totalCollected, totalDue float64
	var invoiceCount int
	var fe firstErr
	inPeriod := ` AND ` + invDate + ` >= DATE(?) AND ` + invDate + ` <= DATE(?)`
	fe.get(ctx, r.db, &totalInvoiced, `SELECT COALESCE(SUM(total_amount), 0.0) FROM customer_invoices WHERE org_id = ? AND `+issued+inPeriod, orgID, start, end)
	fe.get(ctx, r.db, &invoiceCount, `SELECT COUNT(*) FROM customer_invoices WHERE org_id = ? AND `+issued+inPeriod, orgID, start, end)
	fe.get(ctx, r.db, &totalCollected, `SELECT COALESCE(SUM(amount), 0.0) FROM customer_invoice_payments WHERE org_id = ? AND payment_date >= DATE(?) AND payment_date <= DATE(?)`, orgID, start, end)
	// What customers owe right now, whatever the period.
	fe.get(ctx, r.db, &totalDue, `SELECT COALESCE(SUM(balance_due), 0.0) FROM customer_invoices WHERE org_id = ? AND `+issued, orgID)

	// Unpaid balances by how far past the due date they are.
	var notDue, age0_30, age31_60, age61_90, age90Plus float64
	owed := `SELECT COALESCE(SUM(balance_due), 0.0) FROM customer_invoices WHERE org_id = ? AND balance_due > 0 AND ` + issued + ` AND `
	fe.get(ctx, r.db, &notDue, owed+`(due_date IS NULL OR due_date >= CURDATE())`, orgID)
	fe.get(ctx, r.db, &age0_30, owed+`DATEDIFF(CURDATE(), due_date) BETWEEN 1 AND 30`, orgID)
	fe.get(ctx, r.db, &age31_60, owed+`DATEDIFF(CURDATE(), due_date) BETWEEN 31 AND 60`, orgID)
	fe.get(ctx, r.db, &age61_90, owed+`DATEDIFF(CURDATE(), due_date) BETWEEN 61 AND 90`, orgID)
	fe.get(ctx, r.db, &age90Plus, owed+`DATEDIFF(CURDATE(), due_date) > 90`, orgID)
	if fe.err != nil {
		return nil, nil, fe.err
	}

	metrics["currency"] = unit
	metrics["total_invoiced_usd"] = totalInvoiced
	metrics["total_collected_usd"] = totalCollected
	metrics["outstanding_receivables_usd"] = totalDue
	metrics["total_invoices_issued"] = invoiceCount
	metrics["aging_buckets"] = map[string]float64{
		"not_yet_due":  notDue,
		"0_30_days":    age0_30,
		"31_60_days":   age31_60,
		"61_90_days":   age61_90,
		"90_plus_days": age90Plus,
	}
	return series, metrics, nil
}

func (r *sqlRepository) GetCommercialFunnelMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error) {
	series := make([]HistoricalDataPointDTO, 0)
	metrics := make(map[string]interface{})

	// 1. Monthly won quotes series
	querySeries := `
		SELECT DATE_FORMAT(created_at, '%Y-%m') AS period, COUNT(*) AS cnt
		FROM quotations
		WHERE org_id = ? AND created_at >= ? AND created_at <= ? AND status IN ('ACCEPTED', 'BOOKED', 'WON')
		GROUP BY DATE_FORMAT(created_at, '%Y-%m')
		ORDER BY period ASC
	`
	rows, err := r.db.QueryContext(ctx, querySeries, orgID, start, end)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var period string
			var cnt int
			if err := rows.Scan(&period, &cnt); err == nil {
				c := cnt
				series = append(series, HistoricalDataPointDTO{
					Period: period,
					Value:  float64(cnt),
					Volume: &c,
					Unit:   "won_quotes",
				})
			}
		}
	}

	// 2. Authoritative funnel counts
	var totalLeads, totalRFQs, totalQuotes, totalWonQuotes int
	var fe firstErr
	period := ` AND created_at >= ? AND created_at <= ?`
	fe.get(ctx, r.db, &totalLeads, `SELECT COUNT(*) FROM leads WHERE org_id = ?`+period, orgID, start, end)
	fe.get(ctx, r.db, &totalRFQs, `SELECT COUNT(*) FROM rfqs WHERE org_id = ?`+period, orgID, start, end)
	fe.get(ctx, r.db, &totalQuotes, `SELECT COUNT(*) FROM quotations WHERE org_id = ?`+period, orgID, start, end)
	fe.get(ctx, r.db, &totalWonQuotes, `SELECT COUNT(*) FROM quotations WHERE org_id = ? AND status IN ('ACCEPTED', 'BOOKED', 'WON')`+period, orgID, start, end)
	// Conversion counts records that actually moved on, so rates never pass 100%.
	var leadsWithRFQ, rfqsWithQuote int
	fe.get(ctx, r.db, &leadsWithRFQ, `SELECT COUNT(DISTINCT l.id) FROM leads l JOIN rfqs q ON q.lead_id = l.id AND q.org_id = l.org_id
		WHERE l.org_id = ? AND l.created_at >= ? AND l.created_at <= ?`, orgID, start, end)
	fe.get(ctx, r.db, &rfqsWithQuote, `SELECT COUNT(DISTINCT r.id) FROM rfqs r JOIN quotations q ON q.rfq_id = r.id AND q.org_id = r.org_id
		WHERE r.org_id = ? AND r.created_at >= ? AND r.created_at <= ?`, orgID, start, end)
	if fe.err != nil {
		return nil, nil, fe.err
	}

	metrics["total_leads"] = totalLeads
	metrics["total_rfqs"] = totalRFQs
	metrics["total_quotes"] = totalQuotes
	metrics["total_won_quotes"] = totalWonQuotes

	metrics["leads_with_rfq"] = leadsWithRFQ
	metrics["rfqs_with_quote"] = rfqsWithQuote
	leadToRFQ := 0.0
	if totalLeads > 0 {
		leadToRFQ = float64(leadsWithRFQ) / float64(totalLeads) * 100.0
	}
	rfqToQuote := 0.0
	if totalRFQs > 0 {
		rfqToQuote = float64(rfqsWithQuote) / float64(totalRFQs) * 100.0
	}
	winRate := 0.0
	if totalQuotes > 0 {
		winRate = float64(totalWonQuotes) / float64(totalQuotes) * 100.0
	}

	metrics["lead_conversion_rate"] = fmt.Sprintf("%.1f%%", leadToRFQ)
	metrics["rfq_conversion_rate"] = fmt.Sprintf("%.1f%%", rfqToQuote)
	metrics["overall_win_rate"] = fmt.Sprintf("%.1f%%", winRate)

	return series, metrics, nil
}

func (r *sqlRepository) GetContractComplianceMetrics(ctx context.Context, orgID int64, start, end time.Time) ([]HistoricalDataPointDTO, map[string]interface{}, error) {
	series := make([]HistoricalDataPointDTO, 0)
	metrics := make(map[string]interface{})

	// 1. Monthly active contracts trend
	querySeries := `
		SELECT DATE_FORMAT(created_at, '%Y-%m') AS period, COUNT(*) AS cnt
		FROM contracts
		WHERE org_id = ? AND created_at >= ? AND created_at <= ?
		GROUP BY DATE_FORMAT(created_at, '%Y-%m')
		ORDER BY period ASC
	`
	rows, err := r.db.QueryContext(ctx, querySeries, orgID, start, end)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var period string
			var cnt int
			if err := rows.Scan(&period, &cnt); err == nil {
				c := cnt
				series = append(series, HistoricalDataPointDTO{
					Period: period,
					Value:  float64(cnt),
					Volume: &c,
					Unit:   "contracts",
				})
			}
		}
	}

	// 2. Authoritative summary metrics
	var activeContracts, expiring30, expiring60, expiring90, expired int
	var fe firstErr
	active := `archived_at IS NULL AND ` + contracts.EffectiveStatusSQL + ` = 'ACTIVE'`
	soon := func(days int) string {
		return fmt.Sprintf(` AND expiry_date IS NOT NULL AND DATEDIFF(expiry_date, CURDATE()) BETWEEN 0 AND %d`, days)
	}
	fe.get(ctx, r.db, &activeContracts, `SELECT COUNT(*) FROM contracts WHERE org_id = ? AND `+active, orgID)
	fe.get(ctx, r.db, &expiring30, `SELECT COUNT(*) FROM contracts WHERE org_id = ? AND `+active+soon(30), orgID)
	fe.get(ctx, r.db, &expiring60, `SELECT COUNT(*) FROM contracts WHERE org_id = ? AND `+active+soon(60), orgID)
	fe.get(ctx, r.db, &expiring90, `SELECT COUNT(*) FROM contracts WHERE org_id = ? AND `+active+soon(90), orgID)
	fe.get(ctx, r.db, &expired, `SELECT COUNT(*) FROM contracts WHERE org_id = ? AND archived_at IS NULL AND `+contracts.EffectiveStatusSQL+` = 'EXPIRED'`, orgID)

	metrics["active_contracts"] = activeContracts
	metrics["expiring_within_30d"] = expiring30
	metrics["expiring_within_60d"] = expiring60
	metrics["expiring_within_90d"] = expiring90
	metrics["expired_contracts"] = expired

	var complianceReviews, highRiskFlags int
	fe.get(ctx, r.db, &complianceReviews, `SELECT COUNT(*) FROM ai_contract_compliance_reviews WHERE org_id = ?`, orgID)
	fe.get(ctx, r.db, &highRiskFlags, `SELECT COUNT(*) FROM ai_contract_compliance_reviews WHERE org_id = ? AND risk_level IN ('HIGH', 'CRITICAL')`, orgID)
	if fe.err != nil {
		return nil, nil, fe.err
	}

	metrics["compliance_reviews_completed"] = complianceReviews
	metrics["high_risk_compliance_flags"] = highRiskFlags

	return series, metrics, nil
}

func (r *sqlRepository) SaveReportSnapshot(ctx context.Context, s *AnalyticsReportSnapshot) error {
	query := `
		INSERT INTO analytics_report_snapshots (
			org_id, user_id, report_type, date_range, start_date, end_date,
			metrics_payload, forecast_payload, ai_narrative, confidence_score,
			is_forecast_available, correlation_id, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
	`
	res, err := r.db.ExecContext(ctx, query,
		s.OrgID, s.UserID, s.ReportType, s.DateRange, s.StartDate, s.EndDate,
		s.MetricsPayload, s.ForecastPayload, s.AINarrative, s.ConfidenceScore,
		s.IsForecastAvailable, s.CorrelationID,
	)
	if err != nil {
		return fmt.Errorf("failed to save report snapshot: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		s.ID = id
	}
	return nil
}

func (r *sqlRepository) GetReportSnapshot(ctx context.Context, orgID, id int64) (*AnalyticsReportSnapshot, error) {
	query := `
		SELECT id, org_id, user_id, report_type, date_range, start_date, end_date,
		       metrics_payload, forecast_payload, ai_narrative, confidence_score,
		       is_forecast_available, correlation_id, created_at, updated_at
		FROM analytics_report_snapshots
		WHERE org_id = ? AND id = ?
		LIMIT 1
	`
	var s AnalyticsReportSnapshot
	err := r.db.GetContext(ctx, &s, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get report snapshot: %w", err)
	}
	return &s, nil
}

func (r *sqlRepository) ListReportSnapshots(ctx context.Context, orgID int64, limit int) ([]AnalyticsReportSnapshot, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	query := `
		SELECT id, org_id, user_id, report_type, date_range, start_date, end_date,
		       metrics_payload, forecast_payload, ai_narrative, confidence_score,
		       is_forecast_available, correlation_id, created_at, updated_at
		FROM analytics_report_snapshots
		WHERE org_id = ?
		ORDER BY created_at DESC
		LIMIT ?
	`
	var snapshots []AnalyticsReportSnapshot
	err := r.db.SelectContext(ctx, &snapshots, query, orgID, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to list report snapshots: %w", err)
	}
	return snapshots, nil
}

func (r *sqlRepository) SaveExportRequest(ctx context.Context, req *ReportExportRequest) error {
	query := `
		INSERT INTO report_export_requests (
			org_id, user_id, report_type, export_format, status,
			export_content, file_name, correlation_id, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
	`
	res, err := r.db.ExecContext(ctx, query,
		req.OrgID, req.UserID, req.ReportType, req.ExportFormat, req.Status,
		req.ExportContent, req.FileName, req.CorrelationID,
	)
	if err != nil {
		return fmt.Errorf("failed to save report export: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		req.ID = id
	}
	return nil
}

func (r *sqlRepository) SaveDistributionRequest(ctx context.Context, req *ReportDistributionRequest) error {
	query := `
		INSERT INTO report_distribution_requests (
			org_id, user_id, report_type, recipient_emails, distribution_channel,
			approval_id, status, notes, correlation_id, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
	`
	res, err := r.db.ExecContext(ctx, query,
		req.OrgID, req.UserID, req.ReportType, req.RecipientEmails, req.DistributionChannel,
		req.ApprovalID, req.Status, req.Notes, req.CorrelationID,
	)
	if err != nil {
		return fmt.Errorf("failed to save distribution request: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		req.ID = id
	}
	return nil
}

func (r *sqlRepository) ListDistributionRequests(ctx context.Context, orgID int64, limit int) ([]ReportDistributionRequest, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	query := `
		SELECT id, org_id, user_id, report_type, recipient_emails, distribution_channel,
		       approval_id, status, notes, correlation_id, created_at, updated_at
		FROM report_distribution_requests
		WHERE org_id = ?
		ORDER BY created_at DESC
		LIMIT ?
	`
	var dists []ReportDistributionRequest
	err := r.db.SelectContext(ctx, &dists, query, orgID, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to list distribution requests: %w", err)
	}
	return dists, nil
}

// CreateApprovalForDistribution inserts a pending approval request into approval_requests for HITL gating
func (r *sqlRepository) CreateApprovalForDistribution(ctx context.Context, orgID, userID int64, userName, reportType, recipients, notes, corrID string) (int64, error) {
	requestCode := fmt.Sprintf("APR-REP-%d", time.Now().UnixNano()%1000000)
	payloadMap := map[string]interface{}{
		"report_type":      reportType,
		"recipient_emails": recipients,
		"notes":            notes,
	}
	payloadJSON, _ := json.Marshal(payloadMap)
	payloadStr := string(payloadJSON)

	query := `
		INSERT INTO approval_requests (
			org_id, request_code, title, category, type, status, priority,
			requested_by_id, requested_by_name, description,
			actor_type, source, action_name, risk_level, proposed_payload,
			correlation_id, created_at, updated_at
		) VALUES (
			?, ?, ?, 'COMMERCIAL', 'Report Distribution Approval', 'Pending', 'MEDIUM',
			?, ?, ?,
			'AI_REPORTING', 'REPORTING', 'reports.distribute_external', 'MEDIUM', ?,
			?, NOW(), NOW()
		)
	`
	title := fmt.Sprintf("Approve External Distribution: %s Report", strings.ReplaceAll(reportType, "_", " "))
	desc := fmt.Sprintf("User %s requested external distribution of %s to: %s", userName, reportType, recipients)

	res, err := r.db.ExecContext(ctx, query,
		orgID, requestCode, title,
		userID, userName, desc,
		payloadStr, corrID,
	)
	if err != nil {
		return 0, fmt.Errorf("failed to create approval request: %w", err)
	}
	return res.LastInsertId()
}
