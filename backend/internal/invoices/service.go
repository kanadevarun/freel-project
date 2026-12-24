package invoices

import (
	"context"
	"errors"
	"fmt"
	"github.com/freel/backend/internal/audit"
	"github.com/freel/backend/internal/audit/domain"
	"math"
	"math/rand"
	"strings"
	"time"
)

var (
	ErrInvoiceNotFound = errors.New("invoice not found")
	ErrInvalidCustomer = errors.New("customer ID is required and must be valid")
	// ErrLinkNotFound means a linked customer, shipment or invoice is not in this company.
	ErrLinkNotFound = errors.New("one of the linked records was not found in your company")
	ErrInvalidAmount   = errors.New("invoice amounts must be non-negative")
)

type Service interface {
	GetInvoices(ctx context.Context, orgID int64, params ListInvoiceParams, currentUserID int64) ([]*Invoice, int, error)
	GetInvoiceByID(ctx context.Context, orgID int64, id int64) (*Invoice, error)
	GetKPIStats(ctx context.Context, orgID int64) (*InvoiceKPIStats, error)
	CreateInvoice(ctx context.Context, orgID int64, currentUserID int64, creatorName string, input CreateInvoiceInput) (*Invoice, error)
	UpdateDraftInvoice(ctx context.Context, orgID int64, id int64, input CreateInvoiceInput, userName string) (*Invoice, error)
	IssueInvoice(ctx context.Context, orgID int64, id int64, userName string) (*Invoice, error)
	SubmitForApproval(ctx context.Context, orgID int64, id int64, userName string) (*Invoice, error)
	UpdateInvoiceStatus(ctx context.Context, orgID int64, id int64, status string, userName string) error
	ToggleBookmark(ctx context.Context, orgID int64, id int64) (bool, error)
	CancelInvoice(ctx context.Context, orgID int64, id int64, reason string, userName string) error
	RecordPayment(ctx context.Context, orgID int64, invoiceID int64, input RecordPaymentInput, userName string) (*Invoice, error)
	GetAllPayments(ctx context.Context, orgID int64) ([]InvoicePayment, error)
	AddDocument(ctx context.Context, orgID int64, invoiceID int64, docName, fileSize, fileType, s3Key string) (*InvoiceDocument, error)
	ResolveUserName(ctx context.Context, userID int64) string

	// Debit Note operations
	CreateDebitNote(ctx context.Context, orgID int64, userID int64, input CreateDebitNoteInput) (*DebitNote, error)
	ListDebitNotes(ctx context.Context, orgID int64, params ListDebitNoteParams) ([]*DebitNote, int, error)
	GetDebitNote(ctx context.Context, orgID int64, id int64) (*DebitNote, error)
	IssueDebitNote(ctx context.Context, orgID int64, id int64) error
	VoidDebitNote(ctx context.Context, orgID int64, id int64) error
	GetDebitNoteKPIStats(ctx context.Context, orgID int64) (*DebitNoteKPIStats, error)
}

type service struct {
	repo Repository
}

func NewService(repo Repository) Service {
	return &service{repo: repo}
}

func (s *service) GetInvoices(ctx context.Context, orgID int64, params ListInvoiceParams, currentUserID int64) ([]*Invoice, int, error) {
	list, total, err := s.repo.GetInvoices(ctx, orgID, params, currentUserID)
	if list == nil {
		list = []*Invoice{}
	}
	now := time.Now()
	for _, inv := range list {
		applyEffective(inv, now)
	}
	return list, total, err
}

func (s *service) GetInvoiceByID(ctx context.Context, orgID int64, id int64) (*Invoice, error) {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}
	applyEffective(inv, time.Now())
	return inv, nil
}

func (s *service) GetKPIStats(ctx context.Context, orgID int64) (*InvoiceKPIStats, error) {
	return s.repo.GetKPIStats(ctx, orgID)
}

func (s *service) CreateInvoice(ctx context.Context, orgID int64, currentUserID int64, creatorName string, input CreateInvoiceInput) (*Invoice, error) {
	if input.CustomerID <= 0 && input.CustomerName == "" {
		return nil, ErrInvalidCustomer
	}
	if err := s.repo.CheckInvoiceLinks(ctx, orgID, &input); err != nil {
		return nil, err
	}

	invNum, err := s.repo.GenerateInvoiceNumber(ctx, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to generate invoice number: %w", err)
	}

	// Parse dates
	invDate := time.Now()
	if input.InvoiceDate != "" {
		if t, err := time.Parse("2006-01-02", input.InvoiceDate); err == nil {
			invDate = t
		}
	}

	dueDate := invDate.AddDate(0, 0, 15)
	if input.DueDate != "" {
		if t, err := time.Parse("2006-01-02", input.DueDate); err == nil {
			dueDate = t
		}
	}

	daysDiff := int(math.Ceil(dueDate.Sub(time.Now()).Hours() / 24))
	daysLeft := fmt.Sprintf("%d days left", daysDiff)
	if daysDiff < 0 {
		daysLeft = "Overdue"
	}

	// Calculate totals safely
	var subtotal float64
	var items []InvoiceItem
	for _, item := range input.LineItems {
		itemAmt := item.Quantity * item.UnitPrice
		subtotal += itemAmt
		items = append(items, InvoiceItem{
			Description:     item.Description,
			ServiceCategory: item.ServiceCategory,
			Quantity:        item.Quantity,
			UnitPrice:       item.UnitPrice,
			TotalAmount:     itemAmt,
		})
	}

	// The subtotal comes from the line items; a sent subtotal is used only when
	// there are no lines (it used to replace the lines' sum).
	if len(input.LineItems) == 0 && input.Subtotal > 0 {
		subtotal = input.Subtotal
	}

	totalAmount := subtotal + input.TaxAmount - input.DiscountAmount
	if totalAmount < 0 {
		totalAmount = 0
	}
	balanceDue := totalAmount

	currency := input.Currency
	if currency == "" {
		currency = "USD"
	}

	creator := creatorName
	if creator == "" {
		creator = "<IdentifiedUser>"
	}

	// A new invoice starts as a draft or is issued straight away. Any other
	// status (for example "Paid") used to be stored as sent, and a status the
	// rules didn't recognise ("DRAFT") let payments be recorded on an
	// invoice nobody had issued.
	issueNow := false
	switch strings.ToLower(strings.TrimSpace(input.Status)) {
	case "", "draft":
	case "issued":
		issueNow = true
	default:
		return nil, fmt.Errorf("a new invoice starts as a draft or is issued straight away")
	}
	status := "Draft"

	inv := &Invoice{
		OrgID:           orgID,
		InvoiceNumber:   invNum,
		CustomerID:      input.CustomerID,
		CustomerName:    input.CustomerName,
		CustomerCountry: input.CustomerCountry,
		ShipmentID:      input.ShipmentID,
		ShipmentNumber:  input.ShipmentNumber,
		BookingID:       input.BookingID,
		BookingNumber:   input.BookingNumber,
		QuotationID:     input.QuotationID,
		QuoteNumber:     input.QuoteNumber,
		Route:           input.Route,
		Origin:          input.Origin,
		Destination:     input.Destination,
		InvoiceDate:     invDate,
		DueDate:         dueDate,
		DaysLeft:        daysLeft,
		Currency:        currency,
		Subtotal:        subtotal,
		TaxAmount:       input.TaxAmount,
		DiscountAmount:  input.DiscountAmount,
		TotalAmount:     totalAmount,
		PaidAmount:      0.00,
		BalanceDue:      balanceDue,
		Status:          status,
		Type:            "CUSTOMER_AR",
		Bookmarked:      false,
		IsMyInvoice:     true,
		CreatorName:     "By " + creator,
		CreatedByID:     &currentUserID,
	}

	created, err := s.repo.CreateInvoice(ctx, inv, items)
	if err != nil {
		return nil, err
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorID:      &currentUserID,
		ActorName:    creatorName,
		Action:       domain.ActionCreate,
		Module:       domain.ModuleInvoices,
		ResourceType: "INVOICE",
		ResourceID:   fmt.Sprintf("%d", created.ID),
		ResourceName: created.InvoiceNumber,
		Description:  fmt.Sprintf("Created invoice %s for %s (%s %.2f)", created.InvoiceNumber, created.CustomerName, created.Currency, created.TotalAmount),
		Result:       domain.ResultSuccess,
	})

	if issueNow {
		// Issue through the usual step so the same checks, history and audit apply.
		return s.IssueInvoice(ctx, orgID, created.ID, creatorName)
	}

	applyEffective(created, time.Now())
	return created, nil
}

func ValidateStatusTransition(current, next string) error {
	if current == next {
		return nil
	}

	switch current {
	case "Draft":
		if next == "Issued" || next == "Pending Approval" || next == "Cancelled" {
			return nil
		}
	case "Pending Approval":
		if next == "Issued" || next == "Draft" || next == "Cancelled" {
			return nil
		}
	case "Issued":
		if next == "Partially Paid" || next == "Paid" || next == "Overdue" || next == "Cancelled" {
			return nil
		}
	case "Partially Paid":
		if next == "Paid" || next == "Overdue" {
			return nil
		}
	case "Overdue":
		if next == "Partially Paid" || next == "Paid" || next == "Cancelled" || next == "Issued" {
			return nil
		}
	case "Paid":
		return errors.New("paid invoices are locked and cannot change status directly")
	case "Cancelled":
		return errors.New("cancelled invoices are read-only and cannot change status")
	}

	return fmt.Errorf("invalid invoice status transition from '%s' to '%s'", current, next)
}

func (s *service) UpdateDraftInvoice(ctx context.Context, orgID int64, id int64, input CreateInvoiceInput, userName string) (*Invoice, error) {
	existing, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}

	if existing.Status != "Draft" {
		return nil, fmt.Errorf("only draft invoices can be edited (current status: %s)", existing.Status)
	}

	if input.CustomerID <= 0 {
		input.CustomerID = existing.CustomerID
	}
	if input.CustomerName == "" {
		input.CustomerName = existing.CustomerName
		input.CustomerCountry = existing.CustomerCountry
	}

	invDate := existing.InvoiceDate
	if input.InvoiceDate != "" {
		if t, err := time.Parse("2006-01-02", input.InvoiceDate); err == nil {
			invDate = t
		}
	}

	dueDate := existing.DueDate
	if input.DueDate != "" {
		if t, err := time.Parse("2006-01-02", input.DueDate); err == nil {
			dueDate = t
		}
	}

	daysDiff := int(math.Ceil(dueDate.Sub(time.Now()).Hours() / 24))
	daysLeft := fmt.Sprintf("%d days left", daysDiff)
	if daysDiff < 0 {
		daysLeft = "Overdue"
	}

	var subtotal float64
	var items []InvoiceItem
	for _, item := range input.LineItems {
		itemAmt := item.Quantity * item.UnitPrice
		subtotal += itemAmt
		items = append(items, InvoiceItem{
			Description:     item.Description,
			ServiceCategory: item.ServiceCategory,
			Quantity:        item.Quantity,
			UnitPrice:       item.UnitPrice,
			TotalAmount:     itemAmt,
		})
	}

	if len(input.LineItems) == 0 && input.Subtotal > 0 {
		subtotal = input.Subtotal
	}

	totalAmount := subtotal + input.TaxAmount - input.DiscountAmount
	if totalAmount < 0 {
		totalAmount = 0
	}

	existing.CustomerID = input.CustomerID
	if input.CustomerName != "" {
		existing.CustomerName = input.CustomerName
	}
	if input.CustomerCountry != "" {
		existing.CustomerCountry = input.CustomerCountry
	}
	if input.Route != "" {
		existing.Route = input.Route
	}
	existing.InvoiceDate = invDate
	existing.DueDate = dueDate
	existing.DaysLeft = daysLeft
	if input.Currency != "" {
		existing.Currency = input.Currency
	}
	existing.Subtotal = subtotal
	existing.TaxAmount = input.TaxAmount
	existing.DiscountAmount = input.DiscountAmount
	existing.TotalAmount = totalAmount
	existing.BalanceDue = totalAmount - existing.PaidAmount

	updated, err := s.repo.UpdateInvoice(ctx, existing, items)
	if err != nil {
		return nil, fmt.Errorf("failed to update draft invoice: %w", err)
	}

	_ = s.repo.AddHistory(ctx, orgID, id, "Draft Updated", "Draft invoice details and line items were updated", userName)
	applyEffective(updated, time.Now())
	return updated, nil
}

func (s *service) IssueInvoice(ctx context.Context, orgID int64, id int64, userName string) (*Invoice, error) {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}

	if err := ValidateStatusTransition(inv.Status, "Issued"); err != nil {
		return nil, err
	}

	if inv.TotalAmount <= 0 && len(inv.LineItems) == 0 {
		return nil, errors.New("cannot issue an invoice without valid line items or total amount")
	}

	if err := s.repo.UpdateInvoiceStatus(ctx, orgID, id, "Issued"); err != nil {
		return nil, fmt.Errorf("failed to issue invoice: %w", err)
	}

	_ = s.repo.AddHistory(ctx, orgID, id, "Invoice Issued", "Invoice transitioned from Draft to Issued", userName)

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorName:    userName,
		Action:       domain.ActionSend,
		Module:       domain.ModuleInvoices,
		ResourceType: "INVOICE",
		ResourceID:   fmt.Sprintf("%d", id),
		ResourceName: inv.InvoiceNumber,
		Description:  fmt.Sprintf("Issued invoice %s for customer %s", inv.InvoiceNumber, inv.CustomerName),
		Result:       domain.ResultSuccess,
	})

	return s.GetInvoiceByID(ctx, orgID, id)
}

func (s *service) SubmitForApproval(ctx context.Context, orgID int64, id int64, userName string) (*Invoice, error) {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}

	if err := ValidateStatusTransition(inv.Status, "Pending Approval"); err != nil {
		return nil, err
	}

	if err := s.repo.UpdateInvoiceStatus(ctx, orgID, id, "Pending Approval"); err != nil {
		return nil, fmt.Errorf("failed to submit invoice for approval: %w", err)
	}

	_ = s.repo.CreateApprovalRequestForInvoice(ctx, inv, userName)
	_ = s.repo.AddHistory(ctx, orgID, id, "Submitted for Approval", "Invoice submitted for manager approval", userName)
	return s.GetInvoiceByID(ctx, orgID, id)
}

func (s *service) UpdateInvoiceStatus(ctx context.Context, orgID int64, id int64, status string, userName string) error {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return ErrInvoiceNotFound
	}

	if !manualStatuses[status] {
		return errors.New("paid, partly paid and overdue follow from recorded payments and the due date; record a payment instead")
	}
	current := EffectiveStatus(inv, time.Now())
	if err := ValidateStatusTransition(current, status); err != nil {
		return err
	}

	if err := s.repo.UpdateInvoiceStatus(ctx, orgID, id, status); err != nil {
		return err
	}

	_ = s.repo.AddHistory(ctx, orgID, id, fmt.Sprintf("Status updated to %s", status), fmt.Sprintf("Invoice status changed from %s to %s", current, status), userName)
	return nil
}

func (s *service) ToggleBookmark(ctx context.Context, orgID int64, id int64) (bool, error) {
	return s.repo.ToggleBookmark(ctx, orgID, id)
}

func (s *service) CancelInvoice(ctx context.Context, orgID int64, id int64, reason string, userName string) error {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, id)
	if err != nil {
		return ErrInvoiceNotFound
	}

	if err := ValidateStatusTransition(EffectiveStatus(inv, time.Now()), "Cancelled"); err != nil {
		return err
	}

	if err := s.repo.UpdateInvoiceStatus(ctx, orgID, id, "Cancelled"); err != nil {
		return err
	}

	desc := "Invoice has been cancelled"
	if reason != "" {
		desc = fmt.Sprintf("Invoice cancelled. Reason: %s", reason)
	}

	_ = s.repo.AddHistory(ctx, orgID, id, "Invoice Cancelled", desc, userName)

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorName:    userName,
		Action:       domain.ActionDelete,
		Module:       domain.ModuleInvoices,
		ResourceType: "INVOICE",
		ResourceID:   fmt.Sprintf("%d", id),
		ResourceName: inv.InvoiceNumber,
		Description:  desc,
		Result:       domain.ResultSuccess,
	})

	return nil
}

func (s *service) RecordPayment(ctx context.Context, orgID int64, invoiceID int64, input RecordPaymentInput, userName string) (*Invoice, error) {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, invoiceID)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}

	switch EffectiveStatus(inv, time.Now()) {
	case "Draft", "Pending Approval":
		return nil, fmt.Errorf("issue the invoice before recording payments")
	case "Cancelled":
		return nil, fmt.Errorf("cannot record payments on cancelled invoices")
	case "Paid":
		return nil, fmt.Errorf("invoice is already fully paid")
	}
	if input.Amount <= 0 {
		return nil, fmt.Errorf("payment amount must be greater than zero")
	}
	if input.Amount > inv.BalanceDue+0.01 {
		return nil, fmt.Errorf("payment amount ($%.2f) exceeds remaining balance due ($%.2f)", input.Amount, inv.BalanceDue)
	}

	payDate := time.Now()
	if input.PaymentDate != "" {
		if parsed, err := time.Parse("2006-01-02", input.PaymentDate); err == nil {
			payDate = parsed
		} else if parsed, err := time.Parse(time.RFC3339, input.PaymentDate); err == nil {
			payDate = parsed
		}
	}

	payRef := strings.TrimSpace(input.PaymentRef)
	if payRef == "" {
		payRef = fmt.Sprintf("PAY-%d-%04d", time.Now().Year(), rand.Intn(9000)+1000)
	}

	payMethod := strings.TrimSpace(input.PaymentMethod)
	if payMethod == "" {
		payMethod = "Wire Transfer"
	}

	newPaidAmount := inv.PaidAmount + input.Amount
	newBalanceDue := inv.TotalAmount - newPaidAmount
	if newBalanceDue < 0 {
		newBalanceDue = 0
	}

	var newStatus string
	if newBalanceDue <= 0.001 {
		newStatus = "Paid"
	} else {
		newStatus = "Partially Paid"
	}

	paymentRecord := &InvoicePayment{
		OrgID:         orgID,
		InvoiceID:     invoiceID,
		PaymentRef:    payRef,
		Amount:        input.Amount,
		PaymentMethod: payMethod,
		Status:        "Completed",
		PaymentDate:   payDate,
	}
	if input.Notes != "" {
		notes := input.Notes
		paymentRecord.Notes = &notes
	}

	var histTitle, histDesc string
	if newStatus == "Paid" {
		histTitle = "Invoice Paid in Full"
		histDesc = fmt.Sprintf("Recorded final payment of $%.2f via %s (Ref: %s). Balance is now $0.00", input.Amount, payMethod, payRef)
	} else {
		histTitle = "Partial Payment Received"
		histDesc = fmt.Sprintf("Recorded partial payment of $%.2f via %s (Ref: %s). Remaining balance: $%.2f", input.Amount, payMethod, payRef, newBalanceDue)
	}

	res, err := s.repo.RecordPayment(ctx, orgID, invoiceID, paymentRecord, newPaidAmount, newBalanceDue, newStatus, histTitle, histDesc, userName)
	if err != nil {
		return nil, err
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorName:    userName,
		Action:       domain.ActionCreate,
		Module:       domain.ModulePayments,
		ResourceType: "PAYMENT",
		ResourceID:   fmt.Sprintf("%d", invoiceID),
		ResourceName: inv.InvoiceNumber,
		Description:  fmt.Sprintf("Recorded payment of %s %.2f for invoice %s", inv.Currency, input.Amount, inv.InvoiceNumber),
		After: map[string]interface{}{
			"amount":         input.Amount,
			"payment_method": payMethod,
			"payment_ref":    payRef,
		},
		Result: domain.ResultSuccess,
	})

	applyEffective(res, time.Now())
	return res, nil
}

func (s *service) GetAllPayments(ctx context.Context, orgID int64) ([]InvoicePayment, error) {
	return s.repo.GetAllPayments(ctx, orgID)
}

func (s *service) AddDocument(ctx context.Context, orgID int64, invoiceID int64, docName, fileSize, fileType, s3Key string) (*InvoiceDocument, error) {
	inv, err := s.repo.GetInvoiceByID(ctx, orgID, invoiceID)
	if err != nil {
		return nil, ErrInvoiceNotFound
	}
	_ = inv

	if docName == "" {
		docName = "Payment Receipt.pdf"
	}
	if fileSize == "" {
		fileSize = "250 KB"
	}
	if fileType == "" {
		fileType = "application/pdf"
	}

	doc := &InvoiceDocument{
		OrgID:        orgID,
		InvoiceID:    invoiceID,
		DocumentName: docName,
		FileSize:     fileSize,
		FileType:     fileType,
		S3Key:        &s3Key,
	}

	if err := s.repo.AddDocument(ctx, orgID, invoiceID, doc); err != nil {
		return nil, err
	}

	_ = s.repo.AddHistory(ctx, orgID, invoiceID, "Document Attached", fmt.Sprintf("Attached supporting document '%s'", docName), "System")

	return doc, nil
}

func (s *service) ResolveUserName(ctx context.Context, userID int64) string {
	if userID <= 0 {
		return "<IdentifiedUser>"
	}
	if name, err := s.repo.ResolveUserName(ctx, userID); err == nil && name != "" {
		return name
	}
	return fmt.Sprintf("User #%d", userID)
}

// ──────────────────────────────────────────────────────────────────
// Debit Note service implementations
// ──────────────────────────────────────────────────────────────────

func (s *service) CreateDebitNote(ctx context.Context, orgID int64, userID int64, input CreateDebitNoteInput) (*DebitNote, error) {
	if err := s.repo.ResolveDebitNoteLinks(ctx, orgID, &input); err != nil {
		return nil, err
	}
	if input.CustomerID <= 0 && strings.TrimSpace(input.CustomerName) == "" {
		return nil, errors.New("choose the customer this debit note is for")
	}
	if err := validateDebitNoteInput(input); err != nil {
		return nil, err
	}

	dnNum, err := s.repo.GenerateDebitNoteNumber(ctx, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to generate debit note number: %w", err)
	}

	currency := input.Currency
	if currency == "" {
		currency = "USD"
	}

	dn := &DebitNote{
		OrgID:           orgID,
		DebitNoteNumber: dnNum,
		CustomerID:      input.CustomerID,
		CustomerName:    input.CustomerName,
		CustomerCountry: input.CustomerCountry,
		ShipmentID:      input.ShipmentID,
		ShipmentNumber:  input.ShipmentNumber,
		InvoiceID:       input.InvoiceID,
		InvoiceNumber:   input.InvoiceNumber,
		Reason:          input.Reason,
		Currency:        currency,
		TaxAmount:       input.TaxAmount,
		Status:          "DRAFT",
	}
	if userID > 0 {
		dn.CreatedByID = &userID
	}
	if input.Notes != "" {
		dn.Notes = &input.Notes
	}
	if input.IssueDate != "" {
		t, _ := time.Parse("2006-01-02", input.IssueDate)
		dn.IssueDate = &t
	}
	if input.DueDate != "" {
		t, _ := time.Parse("2006-01-02", input.DueDate)
		dn.DueDate = &t
	}

	// Build line items and calculate totals
	var items []DebitNoteItem
	var subtotal float64
	for i, li := range input.LineItems {
		qty := li.Quantity
		if qty <= 0 {
			qty = 1
		}
		lineTotal := math.Round(qty*li.UnitPrice*100) / 100
		subtotal += lineTotal
		items = append(items, DebitNoteItem{
			OrgID:           orgID,
			Description:     li.Description,
			ServiceCategory: li.ServiceCategory,
			Quantity:        qty,
			UnitPrice:       li.UnitPrice,
			TotalAmount:     lineTotal,
			DisplayOrder:    i,
		})
	}
	subtotal = math.Round(subtotal*100) / 100
	dn.Subtotal = subtotal
	dn.TotalAmount = math.Round((subtotal+input.TaxAmount)*100) / 100

	if input.IssueImmediately {
		dn.Status = "ISSUED"
		if dn.IssueDate == nil {
			now := time.Now()
			dn.IssueDate = &now
		}
	}

	return s.repo.InsertDebitNote(ctx, dn, items)
}

func (s *service) ListDebitNotes(ctx context.Context, orgID int64, params ListDebitNoteParams) ([]*DebitNote, int, error) {
	list, total, err := s.repo.ListDebitNotes(ctx, orgID, params)
	if list == nil {
		list = []*DebitNote{}
	}
	return list, total, err
}

// validateDebitNoteInput rejects notes that would print nonsense: no charges,
// zero or negative amounts, negative tax, unreadable or backwards dates.
func validateDebitNoteInput(in CreateDebitNoteInput) error {
	if len(in.LineItems) == 0 {
		return errors.New("add at least one charge")
	}
	var total float64
	for _, li := range in.LineItems {
		if strings.TrimSpace(li.Description) == "" {
			return errors.New("every charge needs a description")
		}
		if li.UnitPrice <= 0 || li.Quantity < 0 {
			return errors.New("charge amounts must be greater than zero")
		}
		q := li.Quantity
		if q == 0 {
			q = 1
		}
		total += q * li.UnitPrice
	}
	if in.TaxAmount < 0 {
		return errors.New("tax can't be negative")
	}
	if total <= 0 {
		return errors.New("the debit note total must be greater than zero")
	}
	var issue, due time.Time
	var err error
	if in.IssueDate != "" {
		if issue, err = time.Parse("2006-01-02", in.IssueDate); err != nil {
			return errors.New("the issue date isn't a valid date")
		}
	}
	if in.DueDate != "" {
		if due, err = time.Parse("2006-01-02", in.DueDate); err != nil {
			return errors.New("the due date isn't a valid date")
		}
	}
	if !issue.IsZero() && !due.IsZero() && due.Before(issue) {
		return errors.New("the due date can't be before the issue date")
	}
	return nil
}

func (s *service) GetDebitNote(ctx context.Context, orgID int64, id int64) (*DebitNote, error) {
	dn, err := s.repo.GetDebitNoteByID(ctx, orgID, id)
	if err != nil {
		return nil, errors.New("debit note not found")
	}
	return dn, nil
}

func (s *service) IssueDebitNote(ctx context.Context, orgID int64, id int64) error {
	dn, err := s.repo.GetDebitNoteByID(ctx, orgID, id)
	if err != nil {
		return errors.New("debit note not found")
	}
	if dn.Status != "DRAFT" {
		return errors.New("only draft debit notes can be issued")
	}
	return s.repo.UpdateDebitNoteStatus(ctx, orgID, id, "ISSUED")
}

func (s *service) VoidDebitNote(ctx context.Context, orgID int64, id int64) error {
	dn, err := s.repo.GetDebitNoteByID(ctx, orgID, id)
	if err != nil {
		return errors.New("debit note not found")
	}
	if dn.Status == "VOID" {
		return errors.New("debit note is already void")
	}
	return s.repo.UpdateDebitNoteStatus(ctx, orgID, id, "VOID")
}

func (s *service) GetDebitNoteKPIStats(ctx context.Context, orgID int64) (*DebitNoteKPIStats, error) {
	return s.repo.GetDebitNoteKPIStats(ctx, orgID)
}

