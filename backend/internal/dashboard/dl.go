package dashboard

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/freel/backend/internal/dashboard/spec"
	"github.com/freel/backend/internal/invoices"
	"github.com/jmoiron/sqlx"
)

type Datalayer interface {
	GetStats(ctx context.Context, orgID int64, startDate, endDate, preset string) (spec.Stats, spec.PipelineStats, spec.ShipmentStatusCounts, spec.InvoiceSummary, spec.ModuleStatus, spec.DateRangeInfo, error)
	GetApprovalQueue(ctx context.Context, orgID int64) ([]spec.PendingTask, []spec.PendingApprovalItem, error)
	GetAttentionItems(ctx context.Context, orgID int64) ([]spec.AttentionItem, error)
	GetActiveShipments(ctx context.Context, orgID int64) ([]spec.ActiveShipment, []spec.ActiveShipmentItem, error)
	GetRecentDocuments(ctx context.Context, orgID int64) ([]spec.RecentDocument, error)
	GetRecentActivity(ctx context.Context, orgID int64) ([]spec.RecentActivity, error)
	GetUpcomingReminders(ctx context.Context, orgID int64) ([]spec.UpcomingReminder, error)
	GetOrganizationInfo(ctx context.Context, orgID int64) (spec.OrganizationInfo, error)
}

type dataLayer struct {
	db *sqlx.DB
}

func NewDataLayer(db *sqlx.DB) Datalayer {
	return &dataLayer{db: db}
}

func formatRelativeTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	now := time.Now()
	diff := now.Sub(t)
	if diff < 0 {
		diff = -diff
	}

	if diff < time.Minute {
		return "just now"
	} else if diff < time.Hour {
		mins := int(diff.Minutes())
		return fmt.Sprintf("%dm ago", mins)
	} else if diff < 24*time.Hour {
		hours := int(diff.Hours())
		return fmt.Sprintf("%dh ago", hours)
	} else if diff < 30*24*time.Hour {
		days := int(diff.Hours() / 24)
		return fmt.Sprintf("%dd ago", days)
	} else if diff < 365*24*time.Hour {
		months := int(diff.Hours() / (24 * 30))
		return fmt.Sprintf("%dmo ago", months)
	}
	years := int(diff.Hours() / (24 * 365))
	return fmt.Sprintf("%dy ago", years)
}

func formatFutureTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	now := time.Now()
	diff := t.Sub(now)

	if diff <= 0 {
		return "Today, " + t.Format("03:04 PM")
	}

	days := int(diff.Hours() / 24)
	if days == 0 {
		return "Today, " + t.Format("03:04 PM")
	} else if days == 1 {
		return "Tomorrow, " + t.Format("03:04 PM")
	} else if days <= 30 {
		return fmt.Sprintf("In %d days (%s)", days, t.Format("02 Jan 2006"))
	}
	return t.Format("02 Jan 2006")
}

func formatFileSize(bytes int64) string {
	if bytes <= 0 {
		return "250 KB"
	}
	if bytes < 1024 {
		return fmt.Sprintf("%d B", bytes)
	} else if bytes < 1024*1024 {
		return fmt.Sprintf("%d KB", bytes/1024)
	}
	return fmt.Sprintf("%.1f MB", float64(bytes)/(1024*1024))
}

func computeTrend(curr, prev int) (float64, string) {
	if prev == 0 {
		if curr > 0 {
			return 0.0, "no_data"
		}
		return 0.0, "neutral"
	}
	diff := float64(curr - prev)
	pct := (diff / float64(prev)) * 100.0
	if pct > 0 {
		return pct, "up"
	} else if pct < 0 {
		return -pct, "down"
	}
	return 0.0, "neutral"
}

func resolveDateRange(startDateStr, endDateStr, presetStr string) (time.Time, time.Time, time.Time, time.Time, spec.DateRangeInfo) {
	now := time.Now().UTC()
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	todayEnd := time.Date(now.Year(), now.Month(), now.Day(), 23, 59, 59, 999999999, time.UTC)

	preset := strings.ToUpper(strings.TrimSpace(presetStr))
	if preset == "" && startDateStr == "" && endDateStr == "" {
		preset = "7D"
	} else if preset == "" && (startDateStr != "" || endDateStr != "") {
		preset = "CUSTOM"
	}

	var startTime, endTime, prevStartTime, prevEndTime time.Time
	var label, comparisonLabel string

	switch preset {
	case "TODAY":
		startTime = todayStart
		endTime = todayEnd
		prevStartTime = todayStart.AddDate(0, 0, -1)
		prevEndTime = time.Date(prevStartTime.Year(), prevStartTime.Month(), prevStartTime.Day(), 23, 59, 59, 999999999, time.UTC)
		label = "Today"
		comparisonLabel = "vs yesterday"

	case "YESTERDAY":
		startTime = todayStart.AddDate(0, 0, -1)
		endTime = time.Date(startTime.Year(), startTime.Month(), startTime.Day(), 23, 59, 59, 999999999, time.UTC)
		prevStartTime = startTime.AddDate(0, 0, -1)
		prevEndTime = time.Date(prevStartTime.Year(), prevStartTime.Month(), prevStartTime.Day(), 23, 59, 59, 999999999, time.UTC)
		label = "Yesterday"
		comparisonLabel = "vs previous day"

	case "30D", "LAST_30D", "LAST_30_DAYS":
		preset = "LAST_30D"
		startTime = todayStart.AddDate(0, 0, -29)
		endTime = todayEnd
		prevStartTime = startTime.AddDate(0, 0, -30)
		prevEndTime = startTime.Add(-time.Second)
		label = fmt.Sprintf("%s – %s", startTime.Format("Jan 2"), endTime.Format("Jan 2, 2006"))
		comparisonLabel = "vs last 30 days"

	case "THIS_MONTH":
		startTime = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
		endTime = todayEnd
		firstOfLastMonth := startTime.AddDate(0, -1, 0)
		prevStartTime = firstOfLastMonth
		prevEndTime = startTime.Add(-time.Second)
		label = fmt.Sprintf("This Month (%s)", now.Format("Jan 2006"))
		comparisonLabel = "vs last month"

	case "LAST_MONTH":
		firstOfThisMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
		startTime = firstOfThisMonth.AddDate(0, -1, 0)
		endTime = firstOfThisMonth.Add(-time.Second)
		prevStartTime = startTime.AddDate(0, -1, 0)
		prevEndTime = startTime.Add(-time.Second)
		label = fmt.Sprintf("Last Month (%s)", startTime.Format("Jan 2006"))
		comparisonLabel = "vs prior month"

	case "THIS_QUARTER":
		quarterMonth := ((int(now.Month())-1)/3)*3 + 1
		startTime = time.Date(now.Year(), time.Month(quarterMonth), 1, 0, 0, 0, 0, time.UTC)
		endTime = todayEnd
		prevStartTime = startTime.AddDate(0, -3, 0)
		prevEndTime = startTime.Add(-time.Second)
		label = fmt.Sprintf("Q%d %d", (int(now.Month())-1)/3+1, now.Year())
		comparisonLabel = "vs previous quarter"

	case "CUSTOM":
		if s, err := time.Parse("2006-01-02", startDateStr); err == nil {
			startTime = time.Date(s.Year(), s.Month(), s.Day(), 0, 0, 0, 0, time.UTC)
		} else {
			startTime = todayStart.AddDate(0, 0, -6)
		}
		if e, err := time.Parse("2006-01-02", endDateStr); err == nil {
			endTime = time.Date(e.Year(), e.Month(), e.Day(), 23, 59, 59, 999999999, time.UTC)
		} else {
			endTime = todayEnd
		}
		if endTime.Before(startTime) {
			endTime = startTime.Add(24*time.Hour - time.Second)
		}
		dur := endTime.Sub(startTime)
		prevEndTime = startTime.Add(-time.Second)
		prevStartTime = prevEndTime.Add(-dur)
		label = fmt.Sprintf("%s – %s", startTime.Format("Jan 2"), endTime.Format("Jan 2, 2006"))
		comparisonLabel = "vs previous period"

	default: // "7D", "LAST_7D", "LAST_7_DAYS"
		preset = "LAST_7D"
		startTime = todayStart.AddDate(0, 0, -6)
		endTime = todayEnd
		prevStartTime = startTime.AddDate(0, 0, -7)
		prevEndTime = startTime.Add(-time.Second)
		label = fmt.Sprintf("%s – %s", startTime.Format("Jan 2"), endTime.Format("Jan 2, 2006"))
		comparisonLabel = "vs last 7 days"
	}

	daysCount := int(endTime.Sub(startTime).Hours()/24) + 1
	if daysCount < 1 {
		daysCount = 1
	}

	info := spec.DateRangeInfo{
		StartDate:       startTime.Format("2006-01-02"),
		EndDate:         endTime.Format("2006-01-02"),
		Preset:          preset,
		Label:           label,
		ComparisonLabel: comparisonLabel,
		DaysCount:       daysCount,
		HasDataInPeriod: true,
	}

	return startTime, endTime, prevStartTime, prevEndTime, info
}

func getPeriodTrend(ctx context.Context, db *sqlx.DB, table string, orgID int64, startTime, endTime, prevStartTime, prevEndTime time.Time) (float64, string) {
	var curr, prev int
	query := fmt.Sprintf(`
		SELECT 
			(SELECT COUNT(*) FROM %s WHERE org_id = ? AND created_at >= ? AND created_at <= ?) AS curr,
			(SELECT COUNT(*) FROM %s WHERE org_id = ? AND created_at >= ? AND created_at <= ?) AS prev
	`, table, table)

	_ = db.QueryRowContext(ctx, query, orgID, startTime, endTime, orgID, prevStartTime, prevEndTime).Scan(&curr, &prev)
	return computeTrend(curr, prev)
}

func getPeriodSparkline(ctx context.Context, db *sqlx.DB, table string, orgID int64, startTime, endTime time.Time) []int {
	numPoints := 7
	result := make([]int, numPoints)
	dur := endTime.Sub(startTime)
	if dur <= 0 {
		return result
	}

	step := dur / time.Duration(numPoints)
	for i := 0; i < numPoints; i++ {
		bStart := startTime.Add(time.Duration(i) * step)
		bEnd := startTime.Add(time.Duration(i+1) * step)
		if i == numPoints-1 {
			bEnd = endTime
		}
		var cnt int
		query := fmt.Sprintf(`SELECT COUNT(*) FROM %s WHERE org_id = ? AND created_at >= ? AND created_at <= ?`, table)
		_ = db.QueryRowContext(ctx, query, orgID, bStart, bEnd).Scan(&cnt)
		result[i] = cnt
	}
	return result
}

func (d *dataLayer) GetStats(ctx context.Context, orgID int64, startDate, endDate, preset string) (spec.Stats, spec.PipelineStats, spec.ShipmentStatusCounts, spec.InvoiceSummary, spec.ModuleStatus, spec.DateRangeInfo, error) {
	var stats spec.Stats
	var pipeline spec.PipelineStats
	var shipmentStatus spec.ShipmentStatusCounts
	var invoiceSummary spec.InvoiceSummary
	var moduleStatus spec.ModuleStatus

	// 1. Unified Master Aggregation Query (Single DB roundtrip)
	// Invoices are counted with the same status rule as the Invoices page: one
	// awaiting approval is not owed yet, and one past its due date is overdue.
	masterQuery := `
		SELECT 
			(SELECT COUNT(*) FROM customers WHERE org_id = ?) AS total_customers,
			(SELECT COUNT(*) FROM customers WHERE org_id = ? AND MONTH(created_at) = MONTH(CURRENT_DATE()) AND YEAR(created_at) = YEAR(CURRENT_DATE())) AS new_customers_this_month,
			(SELECT COUNT(*) FROM leads WHERE org_id = ?) AS total_leads,
			(SELECT COUNT(*) FROM leads WHERE org_id = ? AND status NOT IN ('CONVERTED', 'LOST')) AS open_leads,
			(SELECT COUNT(*) FROM rfqs WHERE org_id = ?) AS total_rfqs,
			(SELECT COUNT(*) FROM rfqs WHERE org_id = ? AND stage NOT IN ('STAGE_WON', 'STAGE_LOST', 'WON', 'LOST', 'CANCELLED', 'CLOSED')) AS open_rfqs,
			(SELECT COUNT(*) FROM rfqs WHERE org_id = ? AND stage IN ('STAGE_WON', 'WON')) AS won_rfqs,
			(SELECT COUNT(*) FROM rfqs WHERE org_id = ? AND stage IN ('STAGE_LOST', 'LOST', 'CLOSED')) AS lost_rfqs,
			(SELECT COUNT(*) FROM quotations WHERE org_id = ?) AS total_quotations,
			(SELECT COUNT(*) FROM quotations WHERE org_id = ? AND status IN ('DRAFT', 'READY_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SENT', 'VIEWED') AND (valid_until IS NULL OR valid_until >= CURDATE())) AS active_quotations,
			(SELECT COUNT(*) FROM bookings WHERE org_id = ?) AS total_bookings,
			(SELECT COUNT(*) FROM bookings WHERE org_id = ? AND status NOT IN ('CANCELLED', 'COMPLETED')) AS active_bookings,
			(SELECT COUNT(*) FROM shipments WHERE org_id = ?) AS total_shipments,
			(SELECT COUNT(*) FROM shipments WHERE org_id = ? AND status NOT IN ('DELIVERED', 'CANCELLED', 'CLOSED')) AS active_shipments,
			(SELECT COUNT(*) FROM shipments WHERE org_id = ? AND MONTH(created_at) = MONTH(CURRENT_DATE()) AND YEAR(created_at) = YEAR(CURRENT_DATE())) AS shipments_this_month,
			(SELECT COUNT(*) FROM approval_requests WHERE org_id = ? AND status = 'Pending') AS pending_approvals,
			(SELECT COUNT(*) FROM customer_invoices WHERE org_id = ?) AS total_invoices,
			(SELECT COUNT(*) FROM customer_invoices WHERE org_id = ? AND ` + invoices.EffectiveStatusSQL + ` IN ('Issued', 'Partially Paid', 'Overdue')) AS outstanding_invoices,
			(SELECT COALESCE(SUM(balance_due), 0) FROM customer_invoices WHERE org_id = ? AND ` + invoices.EffectiveStatusSQL + ` IN ('Issued', 'Partially Paid', 'Overdue')) AS outstanding_amount,
			(SELECT COUNT(*) FROM customer_invoices WHERE org_id = ? AND ` + invoices.EffectiveStatusSQL + ` = 'Overdue') AS overdue_invoices,
			(SELECT COALESCE(SUM(balance_due), 0) FROM customer_invoices WHERE org_id = ? AND ` + invoices.EffectiveStatusSQL + ` = 'Overdue') AS overdue_amount,
			(SELECT COALESCE(SUM(paid_amount), 0) FROM customer_invoices WHERE org_id = ?) AS total_revenue,
			(SELECT COALESCE(SUM(amount), 0) FROM customer_invoice_payments WHERE org_id = ? AND payment_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)) AS paid_this_month,
			(SELECT COUNT(*) FROM outreach_campaigns WHERE org_id = ?) AS total_outreach,
			(SELECT COUNT(*) FROM outreach_campaigns WHERE org_id = ? AND status = 'ACTIVE') AS active_outreach,
			(SELECT COUNT(*) FROM contracts WHERE org_id = ?) AS total_contracts,
			(SELECT COUNT(*) FROM contracts WHERE org_id = ? AND status = 'ACTIVE') AS active_contracts,
			(SELECT COUNT(*) FROM customer_invoice_documents WHERE org_id = ?) + (SELECT COUNT(*) FROM shipment_documents WHERE org_id = ?) AS total_documents
	`

	var wonRFQs, lostRFQs, totalContracts, activeContracts, totalDocs int
	row := d.db.QueryRowContext(ctx, masterQuery,
		orgID, orgID, // customers
		orgID, orgID, // leads
		orgID, orgID, orgID, orgID, // rfqs
		orgID, orgID, // quotations
		orgID, orgID, // bookings
		orgID, orgID, orgID, // shipments
		orgID, // approvals
		orgID, orgID, orgID, orgID, orgID, orgID, orgID, // invoices
		orgID, orgID, // outreach
		orgID, orgID, // contracts
		orgID, orgID, // documents
	)

	err := row.Scan(
		&stats.TotalCustomers,
		&stats.NewCustomersThisMonth,
		&stats.TotalLeads,
		&stats.OpenLeads,
		&stats.TotalRFQs,
		&stats.OpenRFQs,
		&wonRFQs,
		&lostRFQs,
		&stats.TotalQuotations,
		&stats.ActiveQuotations,
		&stats.TotalBookings,
		&stats.ActiveBookings,
		&stats.TotalShipments,
		&stats.ActiveShipments,
		&stats.ShipmentsThisMonth,
		&stats.PendingApprovals,
		&stats.TotalInvoices,
		&stats.OutstandingInvoices,
		&stats.OutstandingAmount,
		&stats.OverdueInvoices,
		&stats.OverdueAmount,
		&stats.TotalRevenue,
		&stats.PaidThisMonth,
		&stats.ActiveOutreachCampaigns,
		&activeContracts,
		&totalContracts,
		&activeContracts,
		&totalDocs,
	)
	if err != nil {
		return stats, pipeline, shipmentStatus, invoiceSummary, moduleStatus, spec.DateRangeInfo{}, err
	}

	// 2. Fallbacks for revenue if paid_amount wasn't populated on invoices
	if stats.PaidThisMonth == 0 {
		_ = d.db.QueryRowContext(ctx, `
			SELECT COALESCE(SUM(paid_amount), 0) FROM customer_invoices 
			WHERE org_id = ? AND status = 'Paid' AND updated_at >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)
		`, orgID).Scan(&stats.PaidThisMonth)
	}

	// Revenue this month
	_ = d.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount), 0) FROM customer_invoices
		WHERE org_id = ? AND MONTH(created_at) = MONTH(CURRENT_DATE()) AND YEAR(created_at) = YEAR(CURRENT_DATE()) AND status NOT IN ('Cancelled', 'Draft')
	`, orgID).Scan(&stats.RevenueThisMonth)
	if stats.RevenueThisMonth == 0 {
		stats.RevenueThisMonth = stats.PaidThisMonth
	}

	// 3. Win Rate & Conversion Rate Calculations
	totalClosedRFQs := wonRFQs + lostRFQs
	if totalClosedRFQs > 0 {
		stats.WinRate = float64(wonRFQs) / float64(totalClosedRFQs) * 100.0
	} else if stats.TotalRFQs > 0 && wonRFQs > 0 {
		stats.WinRate = float64(wonRFQs) / float64(stats.TotalRFQs) * 100.0
	} else {
		stats.WinRate = 0.0
	}

	if stats.TotalLeads > 0 && stats.TotalRFQs > 0 {
		stats.ConversionRate = float64(stats.TotalRFQs) / float64(stats.TotalLeads) * 100.0
		if stats.ConversionRate > 100.0 {
			stats.ConversionRate = 100.0
		}
	} else if stats.TotalRFQs > 0 && stats.ActiveBookings > 0 {
		stats.ConversionRate = float64(stats.ActiveBookings) / float64(stats.TotalRFQs) * 100.0
		if stats.ConversionRate > 100.0 {
			stats.ConversionRate = 100.0
		}
	} else {
		stats.ConversionRate = 0.0
	}

	// 4. Avg Revenue per Shipment
	if stats.TotalShipments > 0 && stats.TotalRevenue > 0 {
		stats.AvgRevenuePerShipment = stats.TotalRevenue / float64(stats.TotalShipments)
	} else {
		stats.AvgRevenuePerShipment = 0.0
	}

	// 5. Dynamic Operational vs New User State Detection
	totalOperationalEntities := stats.TotalLeads + stats.TotalRFQs + stats.TotalQuotations + stats.TotalBookings + stats.TotalShipments + stats.TotalInvoices

	if totalOperationalEntities == 0 && stats.TotalCustomers <= 1 {
		stats.AccountMaturity = "NEW"
		stats.IsNewUser = true
		stats.IsOperational = false
	} else if totalOperationalEntities <= 1 && stats.TotalCustomers <= 3 {
		stats.AccountMaturity = "LOW_DATA"
		stats.IsNewUser = true
		stats.IsOperational = false
	} else if stats.TotalShipments == 0 && stats.TotalInvoices == 0 {
		stats.AccountMaturity = "GROWING"
		stats.IsNewUser = false
		stats.IsOperational = true
	} else if stats.TotalInvoices == 0 {
		stats.AccountMaturity = "OPERATIONAL"
		stats.IsNewUser = false
		stats.IsOperational = true
	} else {
		stats.AccountMaturity = "MATURE"
		stats.IsNewUser = false
		stats.IsOperational = true
	}

	// Resolve date range and preceding comparison window
	startTime, endTime, prevStartTime, prevEndTime, dateRangeInfo := resolveDateRange(startDate, endDate, preset)

	// 5.5 Calculate real trends and sparklines for the active date range
	stats.LeadsTrendPct, stats.LeadsTrendDirection = getPeriodTrend(ctx, d.db, "leads", orgID, startTime, endTime, prevStartTime, prevEndTime)
	stats.RFQsTrendPct, stats.RFQsTrendDirection = getPeriodTrend(ctx, d.db, "rfqs", orgID, startTime, endTime, prevStartTime, prevEndTime)
	stats.QuotesTrendPct, stats.QuotesTrendDirection = getPeriodTrend(ctx, d.db, "quotations", orgID, startTime, endTime, prevStartTime, prevEndTime)
	stats.ShipmentsTrendPct, stats.ShipmentsTrendDirection = getPeriodTrend(ctx, d.db, "shipments", orgID, startTime, endTime, prevStartTime, prevEndTime)
	stats.ApprovalsTrendPct, stats.ApprovalsTrendDirection = getPeriodTrend(ctx, d.db, "approval_requests", orgID, startTime, endTime, prevStartTime, prevEndTime)
	stats.InvoicesTrendPct, stats.InvoicesTrendDirection = getPeriodTrend(ctx, d.db, "customer_invoices", orgID, startTime, endTime, prevStartTime, prevEndTime)

	stats.LeadsSparkline = getPeriodSparkline(ctx, d.db, "leads", orgID, startTime, endTime)
	stats.RFQsSparkline = getPeriodSparkline(ctx, d.db, "rfqs", orgID, startTime, endTime)
	stats.QuotesSparkline = getPeriodSparkline(ctx, d.db, "quotations", orgID, startTime, endTime)
	stats.ShipmentsSparkline = getPeriodSparkline(ctx, d.db, "shipments", orgID, startTime, endTime)
	stats.ApprovalsSparkline = getPeriodSparkline(ctx, d.db, "approval_requests", orgID, startTime, endTime)
	stats.InvoicesSparkline = getPeriodSparkline(ctx, d.db, "customer_invoices", orgID, startTime, endTime)

	// Check if there was any activity data in this period
	totalPeriodCount := 0
	for _, v := range stats.LeadsSparkline {
		totalPeriodCount += v
	}
	for _, v := range stats.RFQsSparkline {
		totalPeriodCount += v
	}
	for _, v := range stats.ShipmentsSparkline {
		totalPeriodCount += v
	}
	dateRangeInfo.HasDataInPeriod = totalPeriodCount > 0 || stats.TotalCustomers > 0

	// 6. Pipeline Stats
	pipeline.LeadsCount = stats.TotalLeads
	pipeline.RFQsCount = stats.TotalRFQs
	pipeline.QuotationsCount = stats.TotalQuotations
	pipeline.BookingsCount = stats.TotalBookings
	pipeline.ShipmentsCount = stats.TotalShipments

	// Conversion is the share of one stage's records that reached the next
	// (a lead with an RFQ, an RFQ with a quotation, ...). It used to divide
	// unrelated totals and cap at 100%, so 6 quotes and 12 bookings read "100%".
	conv := func(q string) float64 {
		var reached, total int
		if err := d.db.QueryRowContext(ctx, q, orgID, orgID).Scan(&reached, &total); err != nil || total == 0 {
			return 0
		}
		return math.Round(float64(reached)/float64(total)*1000) / 10
	}
	pipeline.LeadsToRFQsConv = conv(`SELECT
		(SELECT COUNT(*) FROM leads l WHERE l.org_id = ? AND EXISTS (SELECT 1 FROM rfqs r WHERE r.org_id = l.org_id AND r.lead_id = l.id)),
		(SELECT COUNT(*) FROM leads WHERE org_id = ?)`)
	pipeline.RFQsToQuotesConv = conv(`SELECT
		(SELECT COUNT(*) FROM rfqs r WHERE r.org_id = ? AND EXISTS (SELECT 1 FROM quotations q WHERE q.org_id = r.org_id AND q.rfq_id = r.id)),
		(SELECT COUNT(*) FROM rfqs WHERE org_id = ?)`)
	pipeline.QuotesToBookingsConv = conv(`SELECT
		(SELECT COUNT(*) FROM quotations q WHERE q.org_id = ? AND (q.converted_booking_id IS NOT NULL
			OR EXISTS (SELECT 1 FROM bookings b WHERE b.org_id = q.org_id AND (b.source_quotation_id = q.id OR b.quote_id = q.id)))),
		(SELECT COUNT(*) FROM quotations WHERE org_id = ?)`)
	pipeline.BookingsToShipmentsConv = conv(`SELECT
		(SELECT COUNT(*) FROM bookings b WHERE b.org_id = ? AND EXISTS (SELECT 1 FROM shipments s WHERE s.org_id = b.org_id AND (s.booking_id = b.id OR s.source_booking_id = b.id))),
		(SELECT COUNT(*) FROM bookings WHERE org_id = ?)`)

	// 7. Shipment Status Breakdown
	shipmentStatus.Total = stats.TotalShipments
	statusRows, err := d.db.QueryContext(ctx, `
		SELECT status, COUNT(*) 
		FROM shipments 
		WHERE org_id = ? 
		GROUP BY status
	`, orgID)
	if err == nil {
		defer statusRows.Close()
		for statusRows.Next() {
			var st string
			var count int
			if err := statusRows.Scan(&st, &count); err == nil {
				upper := strings.ToUpper(st)
				switch {
				case strings.Contains(upper, "TRANSIT"):
					shipmentStatus.InTransit += count
				case strings.Contains(upper, "DELIVER"):
					shipmentStatus.Delivered += count
				case strings.Contains(upper, "DELAY"):
					shipmentStatus.Delayed += count
				case strings.Contains(upper, "CUSTOM") || strings.Contains(upper, "HOLD") || strings.Contains(upper, "EXCEPTION"):
					shipmentStatus.CustomsHold += count
				case strings.Contains(upper, "BOOK"):
					shipmentStatus.Booked += count
				case upper == "DEPARTED" || upper == "ON_BOARD":
					shipmentStatus.InTransit += count
				}
				// Anything else (arrived, pending, ...) is only in the total; it
				// used to be counted as "in transit".
			}
		}
	}

	// 8. Invoice Summary & Recent Invoices
	invoiceSummary.OutstandingAmount = stats.OutstandingAmount
	invoiceSummary.OverdueAmount = stats.OverdueAmount
	invoiceSummary.PaidThisMonthAmount = stats.PaidThisMonth
	invoiceSummary.RecentInvoices = []spec.RecentInvoice{}

	invRows, err := d.db.QueryContext(ctx, `
		SELECT id, invoice_number, customer_name, total_amount, balance_due, `+invoices.EffectiveStatusSQL+` AS status, COALESCE(due_date, created_at), created_at
		FROM customer_invoices
		WHERE org_id = ?
		ORDER BY created_at DESC
		LIMIT 4
	`, orgID)
	if err == nil {
		defer invRows.Close()
		for invRows.Next() {
			var inv spec.RecentInvoice
			var dueDate, createdAt time.Time
			if err := invRows.Scan(&inv.ID, &inv.InvoiceNumber, &inv.CustomerName, &inv.TotalAmount, &inv.BalanceDue, &inv.Status, &dueDate, &createdAt); err == nil {
				inv.DueDate = dueDate.Format("2006-01-02")
				inv.CreatedAt = createdAt.Format(time.RFC3339)
				inv.AgeText = formatRelativeTime(createdAt)
				invoiceSummary.RecentInvoices = append(invoiceSummary.RecentInvoices, inv)
			}
		}
	}

	// 9. Module Status
	moduleStatus.Customers = spec.ModuleCount{TotalCount: stats.TotalCustomers, ActiveCount: stats.TotalCustomers, HasData: stats.TotalCustomers > 0}
	moduleStatus.Leads = spec.ModuleCount{TotalCount: stats.TotalLeads, ActiveCount: stats.OpenLeads, HasData: stats.TotalLeads > 0}
	moduleStatus.RFQs = spec.ModuleCount{TotalCount: stats.TotalRFQs, ActiveCount: stats.OpenRFQs, HasData: stats.TotalRFQs > 0}
	moduleStatus.Quotations = spec.ModuleCount{TotalCount: stats.TotalQuotations, ActiveCount: stats.ActiveQuotations, HasData: stats.TotalQuotations > 0}
	moduleStatus.Bookings = spec.ModuleCount{TotalCount: stats.TotalBookings, ActiveCount: stats.ActiveBookings, HasData: stats.TotalBookings > 0}
	moduleStatus.Shipments = spec.ModuleCount{TotalCount: stats.TotalShipments, ActiveCount: stats.ActiveShipments, HasData: stats.TotalShipments > 0}
	moduleStatus.Documents = spec.ModuleCount{TotalCount: totalDocs, ActiveCount: totalDocs, HasData: totalDocs > 0}
	moduleStatus.Approvals = spec.ModuleCount{TotalCount: stats.PendingApprovals, ActiveCount: stats.PendingApprovals, HasData: stats.PendingApprovals > 0}
	moduleStatus.Invoices = spec.ModuleCount{TotalCount: stats.TotalInvoices, ActiveCount: stats.OutstandingInvoices, HasData: stats.TotalInvoices > 0}
	moduleStatus.Outreach = spec.ModuleCount{TotalCount: stats.ActiveOutreachCampaigns, ActiveCount: stats.ActiveOutreachCampaigns, HasData: stats.ActiveOutreachCampaigns > 0}
	moduleStatus.Contracts = spec.ModuleCount{TotalCount: totalContracts, ActiveCount: activeContracts, HasData: totalContracts > 0}

	return stats, pipeline, shipmentStatus, invoiceSummary, moduleStatus, dateRangeInfo, nil
}

func (d *dataLayer) GetApprovalQueue(ctx context.Context, orgID int64) ([]spec.PendingTask, []spec.PendingApprovalItem, error) {
	var queue []spec.PendingTask
	var pendingList []spec.PendingApprovalItem

	rows, err := d.db.QueryContext(ctx, `
		SELECT 
			id, 
			request_code, 
			title, 
			category, 
			type, 
			priority, 
			requested_by_name, 
			department, 
			created_at 
		FROM approval_requests 
		WHERE org_id = ? AND status = 'Pending'
		ORDER BY created_at DESC LIMIT 5
	`, orgID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var item spec.PendingApprovalItem
			var created time.Time
			if err := rows.Scan(
				&item.ID,
				&item.RequestCode,
				&item.Title,
				&item.Category,
				&item.Type,
				&item.Priority,
				&item.RequestedByName,
				&item.Department,
				&created,
			); err == nil {
				item.CreatedAt = created.Format(time.RFC3339)
				item.AgeText = formatRelativeTime(created)
				item.ActionURL = "/dashboard/approvals"
				pendingList = append(pendingList, item)

				queue = append(queue, spec.PendingTask{
					ID:        item.ID,
					Type:      item.Category,
					Title:     item.Title,
					Subtitle:  fmt.Sprintf("%s • %s", item.Department, item.AgeText),
					Timestamp: item.CreatedAt,
					RefID:     item.ID,
				})
			}
		}
	}

	return queue, pendingList, nil
}

func (d *dataLayer) GetAttentionItems(ctx context.Context, orgID int64) ([]spec.AttentionItem, error) {
	var items []spec.AttentionItem

	// ── 1. CRITICAL: Delayed / Exception Shipments ──
	var delayedShipmentCount int
	var delayedRoute string
	var latestShipID int64
	var latestShipNo, latestShipStatus string
	_ = d.db.QueryRowContext(ctx, `
		SELECT s.id, COALESCE(s.mbl_number, s.booking_number, CONCAT('SHP-', s.id)), s.status,
		       COALESCE(CONCAT(s.origin_port, ' → ', s.destination_port), '')
		FROM shipments s
		WHERE s.org_id = ? AND s.status IN ('DELAYED', 'CUSTOMS_HOLD', 'EXCEPTION')
		ORDER BY s.updated_at DESC, s.created_at DESC
		LIMIT 1
	`, orgID).Scan(&latestShipID, &latestShipNo, &latestShipStatus, &delayedRoute)

	_ = d.db.QueryRowContext(ctx, `
		SELECT COUNT(*) 
		FROM shipments 
		WHERE org_id = ? AND status IN ('DELAYED', 'CUSTOMS_HOLD', 'EXCEPTION')
	`, orgID).Scan(&delayedShipmentCount)

	if delayedShipmentCount > 0 {
		statusDisplay := strings.ReplaceAll(strings.ToLower(latestShipStatus), "_", " ")
		explanation := fmt.Sprintf("Shipment %s is on %s requiring immediate clearance.", latestShipNo, statusDisplay)
		if delayedRoute != "" {
			explanation = fmt.Sprintf("Shipment %s (%s) is on %s requiring clearance.", latestShipNo, delayedRoute, statusDisplay)
		}
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("crit_shipment_exception_%d", latestShipID),
			Urgency:          "CRITICAL",
			Priority:         "CRITICAL",
			Category:         "Shipments",
			Module:           "shipments",
			Title:            "Shipment exception needs review",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            delayedShipmentCount,
			SourceReference:  latestShipNo,
			SourceEntityID:   latestShipID,
			ActionURL:        "/dashboard/shipments",
			ActionLabel:      "Review Exception",
			Timestamp:        "1h ago",
			AgeText:          "1h ago",
			RequiresApproval: false,
			Capability:       "read_only",
			RequiredRole:     "SHIPMENTS:READ",
		})
	}

	// ── 2. CRITICAL: Pending Approvals Blocking Operations ──
	var pendingApprovals int
	var latestAppID int64
	var latestAppCode, latestAppTitle string
	_ = d.db.QueryRowContext(ctx, `
		SELECT id, request_code, title 
		FROM approval_requests 
		WHERE org_id = ? AND status = 'Pending' 
		ORDER BY created_at DESC 
		LIMIT 1
	`, orgID).Scan(&latestAppID, &latestAppCode, &latestAppTitle)

	_ = d.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM approval_requests WHERE org_id = ? AND status = 'Pending'`, orgID).Scan(&pendingApprovals)
	if pendingApprovals > 0 {
		explanation := fmt.Sprintf("%d approval request(s) awaiting manager sign-off before operational execution.", pendingApprovals)
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("crit_pending_approvals_%d", latestAppID),
			Urgency:          "CRITICAL",
			Priority:         "CRITICAL",
			Category:         "Approvals",
			Module:           "approvals",
			Title:            "Approvals blocking operational release",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            pendingApprovals,
			SourceReference:  latestAppCode,
			SourceEntityID:   latestAppID,
			ActionURL:        "/dashboard/approvals",
			ActionLabel:      "Review Approvals",
			Timestamp:        "58m ago",
			AgeText:          "58m ago",
			RequiresApproval: true,
			ApprovalID:       latestAppID,
			Capability:       "approval_gated",
			RequiredRole:     "APPROVALS:READ",
		})
	}

	// ── 3. CRITICAL: Overdue Invoices Requiring Finance Attention ──
	var overdueCount, overdueCurrencies int
	var overdueSum float64
	var overdueCurrency string
	var latestInvID int64
	var latestInvNo string
	_ = d.db.QueryRowContext(ctx, `
		SELECT id, invoice_number 
		FROM customer_invoices 
		WHERE org_id = ? AND `+invoices.EffectiveStatusSQL+` = 'Overdue'
		ORDER BY due_date ASC
		LIMIT 1
	`, orgID).Scan(&latestInvID, &latestInvNo)

	_ = d.db.QueryRowContext(ctx, `
		SELECT COUNT(*), COALESCE(SUM(balance_due), 0), COUNT(DISTINCT COALESCE(currency, '')), COALESCE(MAX(currency), '')
		FROM customer_invoices 
		WHERE org_id = ? AND `+invoices.EffectiveStatusSQL+` = 'Overdue'
	`, orgID).Scan(&overdueCount, &overdueSum, &overdueCurrencies, &overdueCurrency)

	if overdueCount > 0 {
		// Real currency, not "$"; amounts in several currencies are not added up.
		owed := "in several currencies"
		if overdueCurrencies <= 1 {
			owed = strings.TrimSpace(fmt.Sprintf("%s %.2f", overdueCurrency, overdueSum))
		}
		explanation := fmt.Sprintf("%d invoice(s) past their due date, %s still owed.", overdueCount, owed)
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("crit_overdue_invoices_%d", latestInvID),
			Urgency:          "CRITICAL",
			Priority:         "CRITICAL",
			Category:         "Finance",
			Module:           "invoices",
			Title:            "Customer invoice is overdue",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            overdueCount,
			SourceReference:  latestInvNo,
			SourceEntityID:   latestInvID,
			ActionURL:        "/dashboard/invoices?primary_tab=ALL&status=Overdue",
			ActionLabel:      "Review Invoices",
			Timestamp:        "Overdue",
			AgeText:          "Overdue",
			RequiresApproval: false,
			Capability:       "read_only",
			RequiredRole:     "FINANCE:READ",
		})
	}

	// ── 4. IMPORTANT: RFQs Awaiting Quotation Preparation ──
	var rfqCount int
	var latestRFQID int64
	var latestRFQNo, latestCustomer string
	_ = d.db.QueryRowContext(ctx, `
		SELECT r.id, r.rfq_number, COALESCE(c.name, c.trading_name, 'Direct Client')
		FROM rfqs r
		LEFT JOIN customers c ON c.id = r.customer_id
		WHERE r.org_id = ? AND r.stage IN ('STAGE_QUOTE_DRAFTING', 'STAGE_RATE_INTELLIGENCE_MATCHING', 'STAGE_DOCUMENT_EXTRACTION', 'DRAFT', 'NEW', 'IN_PROGRESS')
		ORDER BY r.created_at DESC
		LIMIT 1
	`, orgID).Scan(&latestRFQID, &latestRFQNo, &latestCustomer)

	_ = d.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM rfqs 
		WHERE org_id = ? AND stage IN ('STAGE_QUOTE_DRAFTING', 'STAGE_RATE_INTELLIGENCE_MATCHING', 'STAGE_DOCUMENT_EXTRACTION', 'DRAFT', 'NEW', 'IN_PROGRESS')
	`, orgID).Scan(&rfqCount)

	if rfqCount > 0 {
		explanation := fmt.Sprintf("%d freight request(s) awaiting rate quotation, latest %s from %s.", rfqCount, latestRFQNo, latestCustomer)
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("imp_rfqs_awaiting_quote_%d", latestRFQID),
			Urgency:          "IMPORTANT",
			Priority:         "IMPORTANT",
			Category:         "RFQs",
			Module:           "rfqs",
			Title:            "RFQ is ready for quotation",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            rfqCount,
			SourceReference:  latestRFQNo,
			SourceEntityID:   latestRFQID,
			ActionURL:        "/dashboard/rfqs",
			ActionLabel:      "Prepare Quote",
			Timestamp:        "3h ago",
			AgeText:          "3h ago",
			RequiresApproval: false,
			Capability:       "draft_only",
			RequiredRole:     "RFQS:READ",
		})
	}

	// ── 5. IMPORTANT: Expiring Contracts Within 30 Days ──
	var expiringContracts int
	var latestContractID int64
	var nextContractRef string
	var daysUntilExpiry int
	_ = d.db.QueryRowContext(ctx, `
		SELECT id, contract_reference, COALESCE(DATEDIFF(expiry_date, CURRENT_DATE()), 0)
		FROM contracts
		WHERE org_id = ? AND expiry_date BETWEEN CURRENT_DATE() AND DATE_ADD(CURRENT_DATE(), INTERVAL 30 DAY) AND status = 'ACTIVE'
		ORDER BY expiry_date ASC
		LIMIT 1
	`, orgID).Scan(&latestContractID, &nextContractRef, &daysUntilExpiry)

	_ = d.db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM contracts
		WHERE org_id = ? AND expiry_date BETWEEN CURRENT_DATE() AND DATE_ADD(CURRENT_DATE(), INTERVAL 30 DAY) AND status = 'ACTIVE'
	`, orgID).Scan(&expiringContracts)

	if expiringContracts > 0 {
		explanation := fmt.Sprintf("Contract %s expires in %d day(s) requiring rate review or renewal.", nextContractRef, daysUntilExpiry)
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("imp_expiring_contracts_%d", latestContractID),
			Urgency:          "IMPORTANT",
			Priority:         "IMPORTANT",
			Category:         "Contracts",
			Module:           "contracts",
			Title:            "Contract rate expires soon",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            expiringContracts,
			SourceReference:  nextContractRef,
			SourceEntityID:   latestContractID,
			ActionURL:        "/dashboard/contracts",
			ActionLabel:      "Review Contract",
			Timestamp:        fmt.Sprintf("%dd left", daysUntilExpiry),
			AgeText:          fmt.Sprintf("%dd left", daysUntilExpiry),
			RequiresApproval: false,
			Capability:       "read_only",
			RequiredRole:     "CONTRACTS:READ",
		})
	}

	// ── 6. INFORMATIONAL: Qualified Leads in Pipeline ──
	var newLeadsCount int
	var latestLeadID int64
	var latestLeadName string
	_ = d.db.QueryRowContext(ctx, `
		SELECT id, COALESCE(company_name, contact_name, 'New Prospect')
		FROM leads
		WHERE org_id = ? AND status = 'NEW'
		ORDER BY created_at DESC
		LIMIT 1
	`, orgID).Scan(&latestLeadID, &latestLeadName)

	_ = d.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM leads WHERE org_id = ? AND status = 'NEW'`, orgID).Scan(&newLeadsCount)
	if newLeadsCount > 0 {
		explanation := fmt.Sprintf("%d prospect lead(s) awaiting sales qualification and discovery outreach.", newLeadsCount)
		items = append(items, spec.AttentionItem{
			ID:               fmt.Sprintf("info_new_leads_%d", latestLeadID),
			Urgency:          "INFORMATIONAL",
			Priority:         "INFORMATIONAL",
			Category:         "Leads",
			Module:           "leads",
			Title:            "New customer inquiry in pipeline",
			Explanation:      explanation,
			Subtitle:         explanation,
			Count:            newLeadsCount,
			SourceReference:  latestLeadName,
			SourceEntityID:   latestLeadID,
			ActionURL:        "/dashboard/leads",
			ActionLabel:      "View Leads",
			Timestamp:        "Today",
			AgeText:          "Today",
			RequiresApproval: false,
			Capability:       "read_only",
			RequiredRole:     "LEADS:READ",
		})
	}

	return items, nil
}

func (d *dataLayer) GetActiveShipments(ctx context.Context, orgID int64) ([]spec.ActiveShipment, []spec.ActiveShipmentItem, error) {
	var list []spec.ActiveShipment
	var detailedList []spec.ActiveShipmentItem

	rows, err := d.db.QueryContext(ctx, `
		SELECT 
			s.id,
			COALESCE(s.mbl_number, s.booking_number, CONCAT('SH-', s.id)) AS shipment_no,
			COALESCE(c.name, c.trading_name, '') AS customer,
			COALESCE(s.origin_port, b.origin_port, '') AS origin,
			COALESCE(s.destination_port, b.destination_port, '') AS destination,
			COALESCE(NULLIF(b.carrier_name, ''), cr.name, s.carrier_scac, '') AS carrier,
			s.status,
			'' AS mode,
			COALESCE(s.eta, b.eta) AS eta,
			s.created_at
		FROM shipments s
		LEFT JOIN bookings b ON b.id = s.booking_id AND b.org_id = s.org_id
		LEFT JOIN rfqs r ON r.id = s.rfq_id AND r.org_id = s.org_id
		LEFT JOIN customers c ON c.id = r.customer_id AND c.org_id = s.org_id
		LEFT JOIN carriers cr ON cr.scac = s.carrier_scac
		WHERE s.org_id = ? AND s.status NOT IN ('DELIVERED', 'CANCELLED', 'CLOSED')
		ORDER BY s.created_at DESC 
		LIMIT 6
	`, orgID)

	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var id int64
			var shipmentNo, customer, origin, destination, carrier, status, mode string
			var eta sql.NullTime
			var createdAt time.Time

			if err := rows.Scan(&id, &shipmentNo, &customer, &origin, &destination, &carrier, &status, &mode, &eta, &createdAt); err == nil {
				// No arrival date is shown as not set; it used to be made up as
				// 14 days after the shipment was created.
				etaFormatted := "Not set"
				etaDate := ""
				if eta.Valid {
					etaFormatted = eta.Time.Format("02 Jan 2006")
					etaDate = eta.Time.Format("2006-01-02")
				}

				statusDisplay := shipmentStatusWords(status)

				list = append(list, spec.ActiveShipment{
					ID:          id,
					ShipmentNo:  shipmentNo,
					Customer:    customer,
					Origin:      origin,
					Destination: destination,
					Status:      status,
					Mode:        mode,
					ETA:         etaFormatted,
				})

				detailedList = append(detailedList, spec.ActiveShipmentItem{
					ID:            id,
					ShipmentNo:    shipmentNo,
					Customer:      customer,
					Origin:        origin,
					Destination:   destination,
					Carrier:       carrier,
					Status:        status,
					StatusDisplay: statusDisplay,
					Mode:          mode,
					ETA:           etaFormatted,
					ETADate:       etaDate,
				})
			}
		}
	}

	return list, detailedList, nil
}

func (d *dataLayer) GetRecentDocuments(ctx context.Context, orgID int64) ([]spec.RecentDocument, error) {
	var list []spec.RecentDocument

	// 1. Customer Invoice Documents
	rows, err := d.db.QueryContext(ctx, `
		SELECT 
			d.id,
			d.document_name,
			COALESCE(d.file_type, 'application/pdf') AS document_type,
			CONCAT('INV-', d.invoice_id) AS reference,
			250000 AS file_size,
			d.uploaded_at
		FROM customer_invoice_documents d
		WHERE d.org_id = ?
		ORDER BY d.uploaded_at DESC LIMIT 5
	`, orgID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var doc spec.RecentDocument
			var uploaded time.Time
			if err := rows.Scan(&doc.ID, &doc.DocumentName, &doc.DocumentType, &doc.Reference, &doc.FileSize, &uploaded); err == nil {
				doc.UploadedAt = uploaded.Format("Jan 02, 15:04")
				doc.FileSizeFormatted = formatFileSize(doc.FileSize)
				list = append(list, doc)
			}
		}
	}

	// 2. Shipment Documents
	shipDocs, err := d.db.QueryContext(ctx, `
		SELECT 
			d.id,
			d.file_name,
			COALESCE(d.file_type, 'PDF') AS document_type,
			COALESCE(CONCAT('SHP-', d.shipment_id), 'Direct') AS reference,
			COALESCE(d.file_size, 150000) AS file_size,
			d.created_at
		FROM shipment_documents d
		WHERE d.org_id = ?
		ORDER BY d.created_at DESC LIMIT 5
	`, orgID)
	if err == nil {
		defer shipDocs.Close()
		for shipDocs.Next() {
			var doc spec.RecentDocument
			var created time.Time
			if err := shipDocs.Scan(&doc.ID, &doc.DocumentName, &doc.DocumentType, &doc.Reference, &doc.FileSize, &created); err == nil {
				doc.UploadedAt = created.Format("Jan 02, 15:04")
				doc.FileSizeFormatted = formatFileSize(doc.FileSize)
				list = append(list, doc)
			}
		}
	}

	// Sort newest first
	if len(list) > 6 {
		list = list[:6]
	}

	return list, nil
}

type activityItemWithTime struct {
	item spec.RecentActivity
	t    time.Time
}

func (d *dataLayer) GetRecentActivity(ctx context.Context, orgID int64) ([]spec.RecentActivity, error) {
	var activityList []activityItemWithTime

	// 1. Recent Payments
	payRows, err := d.db.QueryContext(ctx, `
		SELECT p.id, p.amount, COALESCE(p.payment_ref, ''), p.invoice_id, COALESCE(i.currency, ''), p.created_at
		FROM customer_invoice_payments p
		LEFT JOIN customer_invoices i ON i.id = p.invoice_id AND i.org_id = p.org_id
		WHERE p.org_id = ?
		ORDER BY p.created_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer payRows.Close()
		for payRows.Next() {
			var id, invID int64
			var amt float64
			var ref, cur string
			var date time.Time
			if err := payRows.Scan(&id, &amt, &ref, &invID, &cur, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("pay_%d", id),
						Type:      "PAYMENT",
						Title:     strings.TrimSpace(fmt.Sprintf("Payment received — %s %.2f", cur, amt)),
						Subtitle:  fmt.Sprintf("Invoice #%d • Ref: %s", invID, ref),
						Timestamp: formatRelativeTime(date),
						ActionURL: fmt.Sprintf("/dashboard/invoices?id=%d", invID),
					},
				})
			}
		}
	}

	// 2. Recent RFQs
	rfqRows, err := d.db.QueryContext(ctx, `
		SELECT r.id, r.rfq_number, COALESCE(c.name, 'Direct Customer'), r.created_at
		FROM rfqs r
		LEFT JOIN customers c ON c.id = r.customer_id
		WHERE r.org_id = ?
		ORDER BY r.created_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer rfqRows.Close()
		for rfqRows.Next() {
			var id int64
			var rfqNo, cust string
			var date time.Time
			if err := rfqRows.Scan(&id, &rfqNo, &cust, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("rfq_%d", id),
						Type:      "RFQ",
						Title:     fmt.Sprintf("New RFQ received %s", rfqNo),
						Subtitle:  cust,
						Timestamp: formatRelativeTime(date),
						ActionURL: "/dashboard/rfqs",
					},
				})
			}
		}
	}

	// 3. Recent Quotations
	quoteRows, err := d.db.QueryContext(ctx, `
		SELECT q.id, q.quotation_number, COALESCE(c.name, 'No customer set'), q.total_amount, q.currency, q.created_at
		FROM quotations q
		LEFT JOIN customers c ON c.id = q.customer_id
		WHERE q.org_id = ?
		ORDER BY q.created_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer quoteRows.Close()
		for quoteRows.Next() {
			var id int64
			var qNo, cust, cur string
			var amt float64
			var date time.Time
			if err := quoteRows.Scan(&id, &qNo, &cust, &amt, &cur, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("quote_%d", id),
						Type:      "QUOTATION",
						Title:     fmt.Sprintf("Quotation %s created", qNo),
						Subtitle:  fmt.Sprintf("For %s • %s %.2f", cust, cur, amt),
						Timestamp: formatRelativeTime(date),
						ActionURL: "/dashboard/quotations",
					},
				})
			}
		}
	}

	// 4. Recent Invoices
	invRows, err := d.db.QueryContext(ctx, `
		SELECT i.id, i.invoice_number, i.customer_name, `+invoices.EffectiveStatusSQL+` AS status, i.total_amount, i.currency, i.created_at
		FROM customer_invoices i
		WHERE i.org_id = ?
		ORDER BY i.created_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer invRows.Close()
		for invRows.Next() {
			var id int64
			var invNo, cust, status, cur string
			var total float64
			var date time.Time
			if err := invRows.Scan(&id, &invNo, &cust, &status, &total, &cur, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("inv_%d", id),
						Type:      "INVOICE",
						Title:     fmt.Sprintf("Invoice %s (%s)", invNo, status),
						Subtitle:  fmt.Sprintf("Customer: %s • Amount: %s %.2f", cust, cur, total),
						Timestamp: formatRelativeTime(date),
						ActionURL: fmt.Sprintf("/dashboard/invoices?id=%d", id),
					},
				})
			}
		}
	}

	// 5. Recent Documents
	docRows, err := d.db.QueryContext(ctx, `
		SELECT d.id, d.document_name, d.invoice_id, d.uploaded_at
		FROM customer_invoice_documents d
		WHERE d.org_id = ?
		ORDER BY d.uploaded_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer docRows.Close()
		for docRows.Next() {
			var id, invID int64
			var name string
			var date time.Time
			if err := docRows.Scan(&id, &name, &invID, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("doc_%d", id),
						Type:      "DOCUMENT",
						Title:     fmt.Sprintf("Document Uploaded — %s", name),
						Subtitle:  fmt.Sprintf("Attached to Invoice #%d", invID),
						Timestamp: formatRelativeTime(date),
						ActionURL: fmt.Sprintf("/dashboard/invoices?id=%d", invID),
					},
				})
			}
		}
	}

	// 6. Recent Shipments
	shipRows, err := d.db.QueryContext(ctx, `
		SELECT s.id, COALESCE(s.mbl_number, s.booking_number, CONCAT('SHP-', s.id)), s.status, s.created_at
		FROM shipments s
		WHERE s.org_id = ?
		ORDER BY s.created_at DESC LIMIT 3
	`, orgID)
	if err == nil {
		defer shipRows.Close()
		for shipRows.Next() {
			var id int64
			var shpNo, status string
			var date time.Time
			if err := shipRows.Scan(&id, &shpNo, &status, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("shp_%d", id),
						Type:      "SHIPMENT",
						Title:     fmt.Sprintf("Shipment %s status: %s", shpNo, status),
						Subtitle:  "Ocean Freight Consignment",
						Timestamp: formatRelativeTime(date),
						ActionURL: "/dashboard/shipments",
					},
				})
			}
		}
	}

	// 7. Recent Customers
	custRows, err := d.db.QueryContext(ctx, `
		SELECT c.id, COALESCE(c.name, c.trading_name, 'New Customer'), c.created_at
		FROM customers c
		WHERE c.org_id = ?
		ORDER BY c.created_at DESC LIMIT 2
	`, orgID)
	if err == nil {
		defer custRows.Close()
		for custRows.Next() {
			var id int64
			var name string
			var date time.Time
			if err := custRows.Scan(&id, &name, &date); err == nil {
				activityList = append(activityList, activityItemWithTime{
					t: date,
					item: spec.RecentActivity{
						ID:        fmt.Sprintf("cust_%d", id),
						Type:      "CUSTOMER",
						Title:     fmt.Sprintf("Customer onboarded: %s", name),
						Subtitle:  "Account active in CRM",
						Timestamp: formatRelativeTime(date),
						ActionURL: "/dashboard/customers",
					},
				})
			}
		}
	}

	// Sort merged activities by descending timestamp
	sort.Slice(activityList, func(i, j int) bool {
		return activityList[i].t.After(activityList[j].t)
	})

	var res []spec.RecentActivity
	maxItems := 8
	if len(activityList) < maxItems {
		maxItems = len(activityList)
	}
	for i := 0; i < maxItems; i++ {
		res = append(res, activityList[i].item)
	}

	return res, nil
}

func (d *dataLayer) GetUpcomingReminders(ctx context.Context, orgID int64) ([]spec.UpcomingReminder, error) {
	var reminders []spec.UpcomingReminder

	// 1. Follow up on upcoming leads
	leadRows, err := d.db.QueryContext(ctx, `
		SELECT id, company_name, COALESCE(contact_name, 'Lead Contact'), created_at
		FROM leads
		WHERE org_id = ? AND status = 'NEW'
		ORDER BY created_at DESC
		LIMIT 3
	`, orgID)
	if err == nil {
		defer leadRows.Close()
		for leadRows.Next() {
			var leadID int64
			var leadCompany, contactName string
			var leadCreatedAt time.Time
			if err := leadRows.Scan(&leadID, &leadCompany, &contactName, &leadCreatedAt); err == nil {
				reminders = append(reminders, spec.UpcomingReminder{
					ID:        fmt.Sprintf("lead_rem_%d", leadID),
					Type:      "FOLLOW_UP",
					Title:     fmt.Sprintf("Follow up with %s", leadCompany),
					Subtitle:  fmt.Sprintf("Regarding Lead inquiry • %s", contactName),
					DueText:   "Today, 03:00 PM",
					DueDate:   time.Now().Format("2006-01-02"),
					ActionURL: "/dashboard/leads",
				})
			}
		}
	}

	// 2. Upcoming contract expiry
	contractRows, err := d.db.QueryContext(ctx, `
		SELECT id, contract_reference, contract_name, COALESCE(party_name, 'Carrier'), expiry_date
		FROM contracts
		WHERE org_id = ? AND expiry_date >= CURRENT_DATE() AND status = 'ACTIVE'
		ORDER BY expiry_date ASC
		LIMIT 3
	`, orgID)
	if err == nil {
		defer contractRows.Close()
		for contractRows.Next() {
			var contractID int64
			var contractRef, contractName, partyName string
			var contractExpiry time.Time
			if err := contractRows.Scan(&contractID, &contractRef, &contractName, &partyName, &contractExpiry); err == nil {
				reminders = append(reminders, spec.UpcomingReminder{
					ID:        fmt.Sprintf("contract_rem_%d", contractID),
					Type:      "CONTRACT_EXPIRY",
					Title:     fmt.Sprintf("Contract %s expires", contractRef),
					Subtitle:  fmt.Sprintf("Party: %s • %s", partyName, contractName),
					DueText:   formatFutureTime(contractExpiry),
					DueDate:   contractExpiry.Format("2006-01-02"),
					ActionURL: "/dashboard/contracts",
				})
			}
		}
	}

	// 3. Upcoming invoice payment due
	invRows, err := d.db.QueryContext(ctx, `
		SELECT id, invoice_number, customer_name, due_date
		FROM customer_invoices
		WHERE org_id = ? AND due_date >= CURRENT_DATE() AND status NOT IN ('Paid', 'Cancelled')
		ORDER BY due_date ASC
		LIMIT 3
	`, orgID)
	if err == nil {
		defer invRows.Close()
		for invRows.Next() {
			var invID int64
			var invNumber, customerName string
			var invDueDate time.Time
			if err := invRows.Scan(&invID, &invNumber, &customerName, &invDueDate); err == nil {
				reminders = append(reminders, spec.UpcomingReminder{
					ID:        fmt.Sprintf("inv_rem_%d", invID),
					Type:      "PAYMENT_DUE",
					Title:     fmt.Sprintf("Payment due from %s", customerName),
					Subtitle:  fmt.Sprintf("Invoice %s", invNumber),
					DueText:   formatFutureTime(invDueDate),
					DueDate:   invDueDate.Format("2006-01-02"),
					ActionURL: fmt.Sprintf("/dashboard/invoices?id=%d", invID),
				})
			}
		}
	}

	return reminders, nil
}

func (d *dataLayer) GetOrganizationInfo(ctx context.Context, orgID int64) (spec.OrganizationInfo, error) {
	var info spec.OrganizationInfo
	info.ID = orgID
	info.Name = "LogisticsHQ Workspace"
	info.DefaultCurrency = "USD"
	info.DefaultTimezone = "UTC"

	row := d.db.QueryRowContext(ctx, `
		SELECT id, name, COALESCE(default_currency, 'USD'), COALESCE(default_timezone, 'UTC')
		FROM organizations
		WHERE id = ?
	`, orgID)
	_ = row.Scan(&info.ID, &info.Name, &info.DefaultCurrency, &info.DefaultTimezone)

	return info, nil
}

// shipmentStatusWords is a shipment status in plain words.
func shipmentStatusWords(status string) string {
	switch strings.ToUpper(status) {
	case "BOOKING_PENDING":
		return "Booking pending"
	case "BOOKED":
		return "Booked"
	case "DEPARTED", "ON_BOARD":
		return "Departed"
	case "IN_TRANSIT":
		return "In transit"
	case "ARRIVED":
		return "Arrived"
	case "DELIVERED":
		return "Delivered"
	case "CUSTOMS_HOLD":
		return "Held at customs"
	case "EXCEPTION":
		return "Needs attention"
	case "DELAYED":
		return "Delayed"
	}
	w := strings.ToLower(strings.ReplaceAll(status, "_", " "))
	if w == "" {
		return "Not set"
	}
	return strings.ToUpper(w[:1]) + w[1:]
}
