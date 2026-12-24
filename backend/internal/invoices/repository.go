package invoices

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

type Repository interface {
	GetInvoices(ctx context.Context, orgID int64, params ListInvoiceParams, currentUserID int64) ([]*Invoice, int, error)
	GetInvoiceByID(ctx context.Context, orgID int64, id int64) (*Invoice, error)
	GetKPIStats(ctx context.Context, orgID int64) (*InvoiceKPIStats, error)
	CreateInvoice(ctx context.Context, inv *Invoice, items []InvoiceItem) (*Invoice, error)
	UpdateInvoice(ctx context.Context, inv *Invoice, items []InvoiceItem) (*Invoice, error)
	UpdateInvoiceStatus(ctx context.Context, orgID int64, id int64, status string) error
	ToggleBookmark(ctx context.Context, orgID int64, id int64) (bool, error)
	GetInvoiceItems(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceItem, error)
	GetInvoicePayments(ctx context.Context, orgID int64, invoiceID int64) ([]InvoicePayment, error)
	GetInvoiceDocuments(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceDocument, error)
	GetInvoiceHistory(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceHistory, error)
	AddHistory(ctx context.Context, orgID int64, invoiceID int64, title string, description string, userName string) error
	CreateApprovalRequestForInvoice(ctx context.Context, inv *Invoice, userName string) error
	RecordPayment(ctx context.Context, orgID int64, invoiceID int64, payment *InvoicePayment, newPaidAmount float64, newBalanceDue float64, newStatus string, historyTitle string, historyDesc string, userName string) (*Invoice, error)
	GetAllPayments(ctx context.Context, orgID int64) ([]InvoicePayment, error)
	AddDocument(ctx context.Context, orgID int64, invoiceID int64, doc *InvoiceDocument) error
	GenerateInvoiceNumber(ctx context.Context, orgID int64) (string, error)
	ResolveUserName(ctx context.Context, userID int64) (string, error)

	// Debit Note methods
	InsertDebitNote(ctx context.Context, dn *DebitNote, items []DebitNoteItem) (*DebitNote, error)
	ListDebitNotes(ctx context.Context, orgID int64, params ListDebitNoteParams) ([]*DebitNote, int, error)
	GetDebitNoteByID(ctx context.Context, orgID int64, id int64) (*DebitNote, error)
	UpdateDebitNoteStatus(ctx context.Context, orgID int64, id int64, status string) error
	GetDebitNoteKPIStats(ctx context.Context, orgID int64) (*DebitNoteKPIStats, error)
	ResolveDebitNoteLinks(ctx context.Context, orgID int64, in *CreateDebitNoteInput) error
	CheckInvoiceLinks(ctx context.Context, orgID int64, in *CreateInvoiceInput) error
	GenerateDebitNoteNumber(ctx context.Context, orgID int64) (string, error)
}

type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &repository{db: db}
}

func (r *repository) GetInvoices(ctx context.Context, orgID int64, params ListInvoiceParams, currentUserID int64) ([]*Invoice, int, error) {
	whereClauses := []string{"org_id = ?"}
	args := []interface{}{orgID}

	if params.PrimaryTab == "MY" && currentUserID > 0 {
		whereClauses = append(whereClauses, "(created_by_id = ? OR is_my_invoice = true)")
		args = append(args, currentUserID)
	}

	if params.CustomerID > 0 {
		whereClauses = append(whereClauses, "customer_id = ?")
		args = append(args, params.CustomerID)
	}

	if params.ShipmentID > 0 {
		whereClauses = append(whereClauses, "shipment_id = ?")
		args = append(args, params.ShipmentID)
	}

	if params.BookingID > 0 {
		whereClauses = append(whereClauses, "booking_id = ?")
		args = append(args, params.BookingID)
	}

	if params.QuotationID > 0 {
		whereClauses = append(whereClauses, "quotation_id = ?")
		args = append(args, params.QuotationID)
	}

	if params.Status != "" && params.Status != "All" {
		whereClauses = append(whereClauses, effectiveStatusSQL+" = ?")
		args = append(args, params.Status)
	}

	if params.Search != "" {
		q := "%" + strings.TrimSpace(params.Search) + "%"
		whereClauses = append(whereClauses, "(invoice_number LIKE ? OR customer_name LIKE ? OR shipment_number LIKE ? OR route LIKE ?)")
		args = append(args, q, q, q, q)
	}

	whereSQL := strings.Join(whereClauses, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM customer_invoices WHERE %s", whereSQL)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, err
	}

	page := params.Page
	if page < 1 {
		page = 1
	}
	pageSize := params.PageSize
	if pageSize < 1 {
		pageSize = 10
	}
	offset := (page - 1) * pageSize

	selectQuery := fmt.Sprintf("SELECT * FROM customer_invoices WHERE %s ORDER BY created_at DESC LIMIT %d OFFSET %d", whereSQL, pageSize, offset)
	var list []*Invoice
	if err := r.db.SelectContext(ctx, &list, selectQuery, args...); err != nil {
		return nil, 0, err
	}

	return list, total, nil
}

func (r *repository) GetInvoiceByID(ctx context.Context, orgID int64, id int64) (*Invoice, error) {
	var inv Invoice
	err := r.db.GetContext(ctx, &inv, "SELECT * FROM customer_invoices WHERE id = ? AND org_id = ?", id, orgID)
	if err != nil {
		return nil, err
	}

	// Fetch related items, payments, docs, history
	items, _ := r.GetInvoiceItems(ctx, orgID, id)
	inv.LineItems = items

	payments, _ := r.GetInvoicePayments(ctx, orgID, id)
	inv.Payments = payments

	docs, _ := r.GetInvoiceDocuments(ctx, orgID, id)
	inv.Documents = docs

	hist, _ := r.GetInvoiceHistory(ctx, orgID, id)
	inv.History = hist

	return &inv, nil
}

func (r *repository) GetKPIStats(ctx context.Context, orgID int64) (*InvoiceKPIStats, error) {
	type Aggregate struct {
		TotalCount       int     `db:"total_count"`
		TotalSum         float64 `db:"total_sum"`
		OutstandingCount int     `db:"outstanding_count"`
		OutstandingSum   float64 `db:"outstanding_sum"`
		OverdueCount     int     `db:"overdue_count"`
		OverdueSum       float64 `db:"overdue_sum"`
	}

	// Cards use the same status rule as the list (effectiveStatusSQL), so a
	// card and its filter always agree. Cancelled invoices are left out.
	query := `
		SELECT
			COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS total_count,
			COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) AS total_sum,
			COALESCE(SUM(CASE WHEN ` + effectiveStatusSQL + ` IN ('Issued', 'Partially Paid', 'Overdue') THEN 1 ELSE 0 END), 0) AS outstanding_count,
			COALESCE(SUM(CASE WHEN ` + effectiveStatusSQL + ` IN ('Issued', 'Partially Paid', 'Overdue') THEN balance_due ELSE 0 END), 0) AS outstanding_sum,
			COALESCE(SUM(CASE WHEN ` + effectiveStatusSQL + ` = 'Overdue' THEN 1 ELSE 0 END), 0) AS overdue_count,
			COALESCE(SUM(CASE WHEN ` + effectiveStatusSQL + ` = 'Overdue' THEN balance_due ELSE 0 END), 0) AS overdue_sum
		FROM customer_invoices
		WHERE org_id = ?
	`
	var agg Aggregate
	if err := r.db.GetContext(ctx, &agg, query, orgID); err != nil {
		return nil, err
	}

	// "Paid this month" is money actually received this calendar month.
	var paid struct {
		Count int     `db:"cnt"`
		Sum   float64 `db:"total"`
	}
	_ = r.db.GetContext(ctx, &paid, `
		SELECT COUNT(DISTINCT p.invoice_id) AS cnt, COALESCE(SUM(p.amount), 0) AS total
		FROM customer_invoice_payments p
		JOIN customer_invoices i ON i.id = p.invoice_id AND i.org_id = p.org_id
		WHERE p.org_id = ? AND i.status != 'Cancelled'
		  AND p.payment_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`, orgID)

	// Show amounts in the invoices' currency; with several currencies the
	// totals are only a rough sum, so say so instead of guessing a symbol.
	var currencies []string
	_ = r.db.SelectContext(ctx, &currencies, "SELECT DISTINCT currency FROM customer_invoices WHERE org_id = ? AND status != 'Cancelled' AND currency <> ''", orgID)
	prefix := "USD "
	if len(currencies) == 1 {
		prefix = strings.ToUpper(currencies[0]) + " "
	} else if len(currencies) > 1 {
		prefix = "Mixed currencies "
	}

	formatShort := func(val float64) string {
		switch {
		case val >= 1000000:
			return fmt.Sprintf("%s%.2fM", prefix, val/1000000.0)
		case val >= 1000:
			return fmt.Sprintf("%s%.2fK", prefix, val/1000.0)
		default:
			return fmt.Sprintf("%s%.2f", prefix, val)
		}
	}
	card := func(sum float64, count int) KPICardMetric {
		return KPICardMetric{
			Amount:        fmt.Sprintf("%s%.2f", prefix, sum),
			DisplayAmount: formatShort(sum),
			Count:         count,
			Label:         fmt.Sprintf("%d %s", count, plural(count, "invoice")),
		}
	}

	return &InvoiceKPIStats{
		TotalInvoices: card(agg.TotalSum, agg.TotalCount),
		Outstanding:   card(agg.OutstandingSum, agg.OutstandingCount),
		PaidThisMonth: card(paid.Sum, paid.Count),
		Overdue:       card(agg.OverdueSum, agg.OverdueCount),
	}, nil
}

func (r *repository) CreateInvoice(ctx context.Context, inv *Invoice, items []InvoiceItem) (*Invoice, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	query := `
		INSERT INTO customer_invoices (
			org_id, invoice_number, customer_id, customer_name, customer_country,
			shipment_id, shipment_number, booking_id, booking_number, quotation_id, quote_number,
			route, origin, destination, invoice_date, due_date, days_left, currency,
			subtotal, tax_amount, discount_amount, total_amount, paid_amount, balance_due,
			status, type, bookmarked, is_my_invoice, creator_name, created_by_id, created_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?, ?,
			?, ?, ?, ?, ?, ?, ?,
			?, ?, ?, ?, ?, ?,
			?, ?, ?, ?, ?, ?, NOW(), NOW()
		)
	`
	res, err := tx.ExecContext(ctx, query,
		inv.OrgID, inv.InvoiceNumber, inv.CustomerID, inv.CustomerName, inv.CustomerCountry,
		inv.ShipmentID, inv.ShipmentNumber, inv.BookingID, inv.BookingNumber, inv.QuotationID, inv.QuoteNumber,
		inv.Route, inv.Origin, inv.Destination, inv.InvoiceDate, inv.DueDate, inv.DaysLeft, inv.Currency,
		inv.Subtotal, inv.TaxAmount, inv.DiscountAmount, inv.TotalAmount, inv.PaidAmount, inv.BalanceDue,
		inv.Status, inv.Type, inv.Bookmarked, inv.IsMyInvoice, inv.CreatorName, inv.CreatedByID,
	)
	if err != nil {
		return nil, err
	}

	id, err := res.LastInsertId()
	if err != nil {
		return nil, err
	}
	inv.ID = id

	// Insert line items
	for i, item := range items {
		item.OrgID = inv.OrgID
		item.InvoiceID = inv.ID
		item.DisplayOrder = i + 1
		itemQuery := `
			INSERT INTO customer_invoice_items (
				org_id, invoice_id, description, service_category, quantity, unit_price, total_amount, display_order, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
		`
		if _, err := tx.ExecContext(ctx, itemQuery, item.OrgID, item.InvoiceID, item.Description, item.ServiceCategory, item.Quantity, item.UnitPrice, item.TotalAmount, item.DisplayOrder); err != nil {
			return nil, err
		}
	}

	// Insert initial history item
	histQuery := `
		INSERT INTO customer_invoice_history (org_id, invoice_id, title, description, user_name, created_at)
		VALUES (?, ?, ?, ?, ?, NOW())
	`
	_, _ = tx.ExecContext(ctx, histQuery, inv.OrgID, inv.ID, "Draft Created", "Invoice created", inv.CreatorName)

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return r.GetInvoiceByID(ctx, inv.OrgID, inv.ID)
}

func (r *repository) UpdateInvoice(ctx context.Context, inv *Invoice, items []InvoiceItem) (*Invoice, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	query := `
		UPDATE customer_invoices SET
			customer_id = ?, customer_name = ?, customer_country = ?,
			shipment_id = ?, shipment_number = ?, booking_id = ?, booking_number = ?, quotation_id = ?, quote_number = ?,
			route = ?, origin = ?, destination = ?, invoice_date = ?, due_date = ?, days_left = ?, currency = ?,
			subtotal = ?, tax_amount = ?, discount_amount = ?, total_amount = ?, balance_due = ?,
			status = ?, updated_at = NOW()
		WHERE id = ? AND org_id = ?
	`
	_, err = tx.ExecContext(ctx, query,
		inv.CustomerID, inv.CustomerName, inv.CustomerCountry,
		inv.ShipmentID, inv.ShipmentNumber, inv.BookingID, inv.BookingNumber, inv.QuotationID, inv.QuoteNumber,
		inv.Route, inv.Origin, inv.Destination, inv.InvoiceDate, inv.DueDate, inv.DaysLeft, inv.Currency,
		inv.Subtotal, inv.TaxAmount, inv.DiscountAmount, inv.TotalAmount, inv.BalanceDue,
		inv.Status, inv.ID, inv.OrgID,
	)
	if err != nil {
		return nil, err
	}

	if _, err := tx.ExecContext(ctx, "DELETE FROM customer_invoice_items WHERE invoice_id = ? AND org_id = ?", inv.ID, inv.OrgID); err != nil {
		return nil, err
	}

	for i, item := range items {
		item.OrgID = inv.OrgID
		item.InvoiceID = inv.ID
		item.DisplayOrder = i + 1
		itemQuery := `
			INSERT INTO customer_invoice_items (
				org_id, invoice_id, description, service_category, quantity, unit_price, total_amount, display_order, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
		`
		if _, err := tx.ExecContext(ctx, itemQuery, item.OrgID, item.InvoiceID, item.Description, item.ServiceCategory, item.Quantity, item.UnitPrice, item.TotalAmount, item.DisplayOrder); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return r.GetInvoiceByID(ctx, inv.OrgID, inv.ID)
}

func (r *repository) UpdateInvoiceStatus(ctx context.Context, orgID int64, id int64, status string) error {
	_, err := r.db.ExecContext(ctx, "UPDATE customer_invoices SET status = ?, updated_at = NOW() WHERE id = ? AND org_id = ?", status, id, orgID)
	return err
}

func (r *repository) ToggleBookmark(ctx context.Context, orgID int64, id int64) (bool, error) {
	var current bool
	err := r.db.GetContext(ctx, &current, "SELECT bookmarked FROM customer_invoices WHERE id = ? AND org_id = ?", id, orgID)
	if err != nil {
		return false, err
	}
	newVal := !current
	_, err = r.db.ExecContext(ctx, "UPDATE customer_invoices SET bookmarked = ? WHERE id = ? AND org_id = ?", newVal, id, orgID)
	return newVal, err
}

func (r *repository) GetInvoiceItems(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceItem, error) {
	var list []InvoiceItem
	err := r.db.SelectContext(ctx, &list, "SELECT * FROM customer_invoice_items WHERE invoice_id = ? AND org_id = ? ORDER BY display_order ASC", invoiceID, orgID)
	return list, err
}

func (r *repository) GetInvoicePayments(ctx context.Context, orgID int64, invoiceID int64) ([]InvoicePayment, error) {
	var list []InvoicePayment
	err := r.db.SelectContext(ctx, &list, "SELECT * FROM customer_invoice_payments WHERE invoice_id = ? AND org_id = ? ORDER BY payment_date DESC", invoiceID, orgID)
	return list, err
}

func (r *repository) GetInvoiceDocuments(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceDocument, error) {
	var list []InvoiceDocument
	err := r.db.SelectContext(ctx, &list, "SELECT * FROM customer_invoice_documents WHERE invoice_id = ? AND org_id = ? ORDER BY uploaded_at DESC", invoiceID, orgID)
	return list, err
}

func (r *repository) GetInvoiceHistory(ctx context.Context, orgID int64, invoiceID int64) ([]InvoiceHistory, error) {
	var list []InvoiceHistory
	err := r.db.SelectContext(ctx, &list, "SELECT * FROM customer_invoice_history WHERE invoice_id = ? AND org_id = ? ORDER BY created_at DESC", invoiceID, orgID)
	return list, err
}

func (r *repository) AddHistory(ctx context.Context, orgID int64, invoiceID int64, title string, description string, userName string) error {
	_, err := r.db.ExecContext(ctx,
		"INSERT INTO customer_invoice_history (org_id, invoice_id, title, description, user_name, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
		orgID, invoiceID, title, description, userName,
	)
	return err
}

func (r *repository) CreateApprovalRequestForInvoice(ctx context.Context, inv *Invoice, userName string) error {
	var count int
	_ = r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM approval_requests WHERE org_id = ? AND related_entity_type = 'INVOICE' AND related_entity_id = ? AND (status = 'Pending' OR status = 'PENDING')", inv.OrgID, inv.ID)
	if count > 0 {
		return nil
	}

	reqCode := fmt.Sprintf("FIN-APP-%d", 1000+inv.ID)
	title := fmt.Sprintf("Invoice Approval: %s (%s)", inv.InvoiceNumber, inv.CustomerName)
	desc := fmt.Sprintf("Approval requested for Customer Invoice %s totaling $%.2f %s.", inv.InvoiceNumber, inv.TotalAmount, inv.Currency)

	query := `
		INSERT INTO approval_requests (
			org_id, request_code, title, category, type, status, priority,
			related_entity_type, related_entity_id, related_ref, customer_name, customer_id, shipment_id, booking_id,
			requested_by_name, department, avatar, description, created_at, updated_at
		) VALUES (
			?, ?, ?, 'FINANCE', 'Finance Approval', 'Pending', 'HIGH',
			'INVOICE', ?, ?, ?, ?, ?, ?,
			?, 'Finance', 'FS', ?, NOW(), NOW()
		)
	`
	_, err := r.db.ExecContext(ctx, query,
		inv.OrgID, reqCode, title, inv.ID, inv.InvoiceNumber, inv.CustomerName, inv.CustomerID, inv.ShipmentID, inv.BookingID,
		userName, desc,
	)
	return err
}

func (r *repository) RecordPayment(
	ctx context.Context,
	orgID int64,
	invoiceID int64,
	payment *InvoicePayment,
	newPaidAmount float64,
	newBalanceDue float64,
	newStatus string,
	historyTitle string,
	historyDesc string,
	userName string,
) (*Invoice, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	payQuery := `
		INSERT INTO customer_invoice_payments (
			org_id, invoice_id, payment_ref, amount, payment_method, status, payment_date, notes, created_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?, ?, NOW()
		)
	`
	res, err := tx.ExecContext(ctx, payQuery,
		orgID, invoiceID, payment.PaymentRef, payment.Amount, payment.PaymentMethod, payment.Status, payment.PaymentDate, payment.Notes,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to insert payment: %w", err)
	}

	payID, err := res.LastInsertId()
	if err == nil {
		payment.ID = payID
	}

	invQuery := `
		UPDATE customer_invoices SET
			paid_amount = ?, balance_due = ?, status = ?, updated_at = NOW()
		WHERE id = ? AND org_id = ?
	`
	if _, err := tx.ExecContext(ctx, invQuery, newPaidAmount, newBalanceDue, newStatus, invoiceID, orgID); err != nil {
		return nil, fmt.Errorf("failed to update invoice balances: %w", err)
	}

	histQuery := `
		INSERT INTO customer_invoice_history (org_id, invoice_id, title, description, user_name, created_at)
		VALUES (?, ?, ?, ?, ?, NOW())
	`
	if _, err := tx.ExecContext(ctx, histQuery, orgID, invoiceID, historyTitle, historyDesc, userName); err != nil {
		return nil, fmt.Errorf("failed to insert invoice history: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return r.GetInvoiceByID(ctx, orgID, invoiceID)
}

func (r *repository) GetAllPayments(ctx context.Context, orgID int64) ([]InvoicePayment, error) {
	var list []InvoicePayment
	err := r.db.SelectContext(ctx, &list, "SELECT * FROM customer_invoice_payments WHERE org_id = ? ORDER BY payment_date DESC", orgID)
	return list, err
}

func (r *repository) AddDocument(ctx context.Context, orgID int64, invoiceID int64, doc *InvoiceDocument) error {
	query := `
		INSERT INTO customer_invoice_documents (
			org_id, invoice_id, document_name, file_size, file_type, s3_key, uploaded_at
		) VALUES (
			?, ?, ?, ?, ?, ?, NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query, orgID, invoiceID, doc.DocumentName, doc.FileSize, doc.FileType, doc.S3Key)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err == nil {
		doc.ID = id
	}
	return nil
}

func (r *repository) GenerateInvoiceNumber(ctx context.Context, orgID int64) (string, error) {
	var count int
	err := r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM customer_invoices WHERE org_id = ?", orgID)
	if err != nil && err != sql.ErrNoRows {
		return "", err
	}
	nextNum := count + 449
	year := time.Now().Year()
	return fmt.Sprintf("INV-%d-%04d", year, nextNum), nil
}

func (r *repository) ResolveUserName(ctx context.Context, userID int64) (string, error) {
	if userID <= 0 {
		return "", nil
	}
	var name sql.NullString
	query := `
		SELECT NULLIF(TRIM(CONCAT(COALESCE(first_name, ''), ' ', COALESCE(last_name, ''))), '')
		FROM users
		WHERE id = ?
	`
	err := r.db.GetContext(ctx, &name, query, userID)
	if err == nil && name.Valid && name.String != "" {
		return name.String, nil
	}

	var email string
	if err := r.db.GetContext(ctx, &email, "SELECT email FROM users WHERE id = ?", userID); err == nil && email != "" {
		return email, nil
	}

	return "", nil
}

// ──────────────────────────────────────────────────────────────────
// Debit Note repository implementations
// ──────────────────────────────────────────────────────────────────

func (r *repository) GenerateDebitNoteNumber(ctx context.Context, orgID int64) (string, error) {
	var count int
	err := r.db.GetContext(ctx, &count, `SELECT COUNT(*) FROM debit_notes WHERE org_id = ?`, orgID)
	if err != nil {
		count = 0
	}
	date := time.Now().Format("20060102")
	return fmt.Sprintf("DN-%s-%04d", date, count+1), nil
}

func (r *repository) InsertDebitNote(ctx context.Context, dn *DebitNote, items []DebitNoteItem) (*DebitNote, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx, `
		INSERT INTO debit_notes (
			org_id, debit_note_number, customer_id, customer_name, customer_country,
			shipment_id, shipment_number, invoice_id, invoice_number,
			reason, currency, subtotal, tax_amount, total_amount,
			status, issue_date, due_date, notes, created_by_id, created_at, updated_at
		) VALUES (?,?,?,?,?, ?,?,?,?, ?,?,?,?,?, ?,?,?,?,?,NOW(),NOW())
	`,
		dn.OrgID, dn.DebitNoteNumber, dn.CustomerID, dn.CustomerName, dn.CustomerCountry,
		dn.ShipmentID, dn.ShipmentNumber, dn.InvoiceID, dn.InvoiceNumber,
		dn.Reason, dn.Currency, dn.Subtotal, dn.TaxAmount, dn.TotalAmount,
		dn.Status, dn.IssueDate, dn.DueDate, dn.Notes, dn.CreatedByID,
	)
	if err != nil {
		return nil, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, err
	}
	dn.ID = id

	for i, item := range items {
		_, err := tx.ExecContext(ctx, `
			INSERT INTO debit_note_items (
				org_id, debit_note_id, description, service_category,
				quantity, unit_price, total_amount, display_order, created_at
			) VALUES (?,?,?,?, ?,?,?,?,NOW())
		`,
			dn.OrgID, dn.ID, item.Description, item.ServiceCategory,
			item.Quantity, item.UnitPrice, item.TotalAmount, i,
		)
		if err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return dn, nil
}

func (r *repository) ListDebitNotes(ctx context.Context, orgID int64, params ListDebitNoteParams) ([]*DebitNote, int, error) {
	whereClauses := []string{"org_id = ?"}
	args := []interface{}{orgID}

	if params.Status != "" && params.Status != "All" {
		whereClauses = append(whereClauses, "status = ?")
		args = append(args, params.Status)
	}
	if params.CustomerID > 0 {
		whereClauses = append(whereClauses, "customer_id = ?")
		args = append(args, params.CustomerID)
	}
	if params.ShipmentID > 0 {
		whereClauses = append(whereClauses, "shipment_id = ?")
		args = append(args, params.ShipmentID)
	}
	if params.Search != "" {
		q := "%" + strings.TrimSpace(params.Search) + "%"
		whereClauses = append(whereClauses, "(debit_note_number LIKE ? OR customer_name LIKE ? OR invoice_number LIKE ? OR reason LIKE ?)")
		args = append(args, q, q, q, q)
	}

	where := strings.Join(whereClauses, " AND ")

	var total int
	if err := r.db.GetContext(ctx, &total, "SELECT COUNT(*) FROM debit_notes WHERE "+where, args...); err != nil {
		return nil, 0, err
	}

	page := params.Page
	pageSize := params.PageSize
	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	query := fmt.Sprintf(
		"SELECT id, org_id, debit_note_number, customer_id, customer_name, customer_country, "+
			"shipment_id, shipment_number, invoice_id, invoice_number, reason, currency, "+
			"subtotal, tax_amount, total_amount, status, issue_date, due_date, notes, "+
			"created_by_id, created_at, updated_at "+
			"FROM debit_notes WHERE %s ORDER BY created_at DESC LIMIT ? OFFSET ?",
		where,
	)
	args = append(args, pageSize, offset)

	var list []*DebitNote
	if err := r.db.SelectContext(ctx, &list, query, args...); err != nil {
		return nil, 0, err
	}
	return list, total, nil
}

func (r *repository) GetDebitNoteByID(ctx context.Context, orgID int64, id int64) (*DebitNote, error) {
	var dn DebitNote
	err := r.db.GetContext(ctx, &dn,
		`SELECT id, org_id, debit_note_number, customer_id, customer_name, customer_country,
		        shipment_id, shipment_number, invoice_id, invoice_number, reason, currency,
		        subtotal, tax_amount, total_amount, status, issue_date, due_date, notes,
		        created_by_id, created_at, updated_at
		 FROM debit_notes WHERE id = ? AND org_id = ?`,
		id, orgID,
	)
	if err != nil {
		return nil, err
	}

	var items []DebitNoteItem
	_ = r.db.SelectContext(ctx, &items,
		`SELECT id, org_id, debit_note_id, description, service_category,
		        quantity, unit_price, total_amount, display_order, created_at
		 FROM debit_note_items WHERE debit_note_id = ? ORDER BY display_order ASC`,
		id,
	)
	dn.LineItems = items
	return &dn, nil
}

func (r *repository) UpdateDebitNoteStatus(ctx context.Context, orgID int64, id int64, status string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE debit_notes SET status = ?, updated_at = NOW() WHERE id = ? AND org_id = ?`,
		status, id, orgID,
	)
	return err
}

func (r *repository) GetDebitNoteKPIStats(ctx context.Context, orgID int64) (*DebitNoteKPIStats, error) {
	type row struct {
		Status      string  `db:"status"`
		Currency    string  `db:"currency"`
		Cnt         int     `db:"cnt"`
		TotalAmount float64 `db:"total_amount"`
	}
	var rows []row
	err := r.db.SelectContext(ctx, &rows,
		`SELECT status, UPPER(COALESCE(currency, '')) AS currency, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total_amount
		 FROM debit_notes WHERE org_id = ? GROUP BY status, UPPER(COALESCE(currency, ''))`,
		orgID,
	)
	if err != nil {
		return nil, err
	}

	currencies := map[string]bool{}
	type sum struct {
		n   int
		amt float64
	}
	by := map[string]*sum{"DRAFT": {}, "ISSUED": {}, "ACKNOWLEDGED": {}, "VOID": {}}
	for _, row := range rows {
		if row.Currency != "" {
			currencies[row.Currency] = true
		}
		if s, ok := by[row.Status]; ok {
			s.n += row.Cnt
			s.amt += row.TotalAmount
		}
	}
	prefix := "USD "
	if len(currencies) == 1 {
		for c := range currencies {
			prefix = c + " "
		}
	} else if len(currencies) > 1 {
		prefix = "Mixed currencies "
	}
	card := func(n int, amt float64) KPICardMetric {
		return KPICardMetric{
			Amount:        fmt.Sprintf("%.2f", amt),
			DisplayAmount: fmt.Sprintf("%s%.2f", prefix, amt),
			Count:         n,
			Label:         fmt.Sprintf("%d %s", n, plural(n, "debit note")),
		}
	}
	// Issued and acknowledged notes are both still owed by the customer.
	owed := by["ISSUED"].amt + by["ACKNOWLEDGED"].amt
	owedN := by["ISSUED"].n + by["ACKNOWLEDGED"].n
	return &DebitNoteKPIStats{
		TotalIssued: card(owedN, owed),
		Draft:       card(by["DRAFT"].n, by["DRAFT"].amt),
		Outstanding: card(owedN, owed),
		Void:        card(by["VOID"].n, by["VOID"].amt),
	}, nil
}

// ResolveDebitNoteLinks checks that the customer, shipment and invoice a
// debit note points at belong to this company, and fills in their real
// names and numbers instead of trusting what was typed.
func (r *repository) ResolveDebitNoteLinks(ctx context.Context, orgID int64, in *CreateDebitNoteInput) error {
	if in.InvoiceID != nil && *in.InvoiceID > 0 {
		var inv struct {
			Number     string         `db:"invoice_number"`
			CustomerID sql.NullInt64  `db:"customer_id"`
			Customer   sql.NullString `db:"customer_name"`
			ShipmentID sql.NullInt64  `db:"shipment_id"`
			Shipment   sql.NullString `db:"shipment_number"`
			Currency   sql.NullString `db:"currency"`
		}
		err := r.db.GetContext(ctx, &inv, `SELECT invoice_number, customer_id, customer_name, shipment_id, shipment_number, currency
			FROM customer_invoices WHERE id = ? AND org_id = ?`, *in.InvoiceID, orgID)
		if err != nil {
			return ErrLinkNotFound
		}
		in.InvoiceNumber = inv.Number
		if in.CustomerID <= 0 && inv.CustomerID.Valid {
			in.CustomerID = inv.CustomerID.Int64
		}
		if in.CustomerName == "" && inv.Customer.Valid {
			in.CustomerName = inv.Customer.String
		}
		if in.ShipmentID == nil && inv.ShipmentID.Valid {
			id := inv.ShipmentID.Int64
			in.ShipmentID = &id
		}
		if in.ShipmentNumber == "" && inv.Shipment.Valid {
			in.ShipmentNumber = inv.Shipment.String
		}
		if in.Currency == "" && inv.Currency.Valid {
			in.Currency = inv.Currency.String
		}
	}
	if in.CustomerID > 0 {
		var c struct {
			Name    string         `db:"name"`
			Country sql.NullString `db:"country"`
		}
		if err := r.db.GetContext(ctx, &c, `SELECT name, country FROM customers WHERE id = ? AND org_id = ?`, in.CustomerID, orgID); err != nil {
			return ErrLinkNotFound
		}
		in.CustomerName = c.Name
		if c.Country.Valid && c.Country.String != "" {
			in.CustomerCountry = c.Country.String
		}
	}
	if in.ShipmentID != nil && *in.ShipmentID > 0 {
		var n int
		if err := r.db.GetContext(ctx, &n, `SELECT COUNT(*) FROM shipments WHERE id = ? AND org_id = ?`, *in.ShipmentID, orgID); err != nil || n == 0 {
			return ErrLinkNotFound
		}
	}
	return nil
}

// CheckInvoiceLinks checks that the customer, shipment, booking and quote a
// new invoice points at belong to the company. Without it an invoice could be
// linked to another company's shipment or customer.
func (r *repository) CheckInvoiceLinks(ctx context.Context, orgID int64, in *CreateInvoiceInput) error {
	check := func(table string, id int64) error {
		var n int
		if err := r.db.GetContext(ctx, &n, "SELECT COUNT(*) FROM "+table+" WHERE id = ? AND org_id = ?", id, orgID); err != nil || n == 0 {
			return ErrLinkNotFound
		}
		return nil
	}
	if in.CustomerID > 0 {
		if err := check("customers", in.CustomerID); err != nil {
			return err
		}
	}
	for _, link := range []struct {
		table string
		id    *int64
	}{{"shipments", in.ShipmentID}, {"bookings", in.BookingID}, {"quotations", in.QuotationID}} {
		if link.id != nil && *link.id > 0 {
			if err := check(link.table, *link.id); err != nil {
				return err
			}
		}
	}
	return nil
}
