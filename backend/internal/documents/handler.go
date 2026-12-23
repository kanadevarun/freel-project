package documents

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"

	audit "github.com/freel/backend/internal/audit"
	auditDomain "github.com/freel/backend/internal/audit/domain"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/utils"
	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
)

type Handler struct {
	svc Service
	db  *sqlx.DB
}

// SetDB gives the handler the database it needs to check that linked records
// belong to the caller's company and to update review status.
func (h *Handler) SetDB(db *sqlx.DB) { h.db = db }

func NewHandler(svc Service) *Handler {
	return &Handler{svc: svc}
}

// UploadGeneralDocument handles POST /api/v1/documents/upload
func (h *Handler) UploadGeneralDocument(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	if err := r.ParseMultipartForm(25 << 20); err != nil {
		utils.Error(w, http.StatusBadRequest, "File too large (max 25MB)", "FILE_TOO_LARGE")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Missing 'file' parameter", "MISSING_FILE")
		return
	}
	defer file.Close()

	if header.Size <= 0 {
		utils.Error(w, http.StatusBadRequest, "Uploaded file cannot be empty (0 bytes)", "EMPTY_FILE")
		return
	}
	if header.Size > 25<<20 {
		utils.Error(w, http.StatusBadRequest, "File too large (max 25MB)", "FILE_TOO_LARGE")
		return
	}

	safeFilename := filepath.Base(header.Filename)
	if safeFilename == "" || safeFilename == "." || safeFilename == ".." || strings.Contains(header.Filename, "..") || strings.Contains(header.Filename, "\\") {
		utils.Error(w, http.StatusBadRequest, "Invalid filename path traversal attempt", "INVALID_FILENAME")
		return
	}

	// Sniff magic bytes to reject executables and inspect MIME
	buf := make([]byte, 512)
	n, _ := file.Read(buf)
	if n >= 2 && bytes.Equal(buf[:2], []byte{0x4D, 0x5A}) { // DOS / Windows PE executable
		utils.Error(w, http.StatusBadRequest, "File rejected: executable binaries are not permitted", "DANGEROUS_FILE")
		return
	}
	if n >= 4 && bytes.Equal(buf[:4], []byte{0x7F, 0x45, 0x4C, 0x46}) { // Linux ELF executable
		utils.Error(w, http.StatusBadRequest, "File rejected: executable binaries are not permitted", "DANGEROUS_FILE")
		return
	}

	// Reconstruct stream reader from peeked buffer + remaining file
	fullReader := io.MultiReader(bytes.NewReader(buf[:n]), file)

	docType := strings.TrimSpace(r.FormValue("doc_type"))
	if docType == "" {
		docType = "OTHER"
	}

	var shipmentIDPtr, customerIDPtr, leadIDPtr, bookingIDPtr *int64

	if sIDStr := r.FormValue("shipment_id"); sIDStr != "" {
		if id, err := strconv.ParseInt(sIDStr, 10, 64); err == nil && id > 0 {
			shipmentIDPtr = &id
		}
	}
	if cIDStr := r.FormValue("customer_id"); cIDStr != "" {
		if id, err := strconv.ParseInt(cIDStr, 10, 64); err == nil && id > 0 {
			customerIDPtr = &id
		}
	}
	if lIDStr := r.FormValue("lead_id"); lIDStr != "" {
		if id, err := strconv.ParseInt(lIDStr, 10, 64); err == nil && id > 0 {
			leadIDPtr = &id
		}
	}
	if bIDStr := r.FormValue("booking_id"); bIDStr != "" {
		if id, err := strconv.ParseInt(bIDStr, 10, 64); err == nil && id > 0 {
			bookingIDPtr = &id
		}
	}

	if !h.linksBelongToOrg(r, userCtx.OrgID, map[string]*int64{
		"shipments": shipmentIDPtr, "customers": customerIDPtr, "leads": leadIDPtr, "bookings": bookingIDPtr,
	}) {
		utils.Error(w, http.StatusBadRequest, "The shipment, customer, lead or booking you linked was not found.", "INVALID_LINK")
		return
	}

	// Documents drafted in the app (HBL, shipping instructions, arrival notice,
	// delivery order) are saved as DRAFT or ISSUED with the form they came from.
	status := StatusPendingVerification
	switch strings.ToUpper(strings.TrimSpace(r.FormValue("status"))) {
	case "DRAFT":
		status = "DRAFT"
	case "ISSUED":
		status = "ISSUED"
	}
	var formData json.RawMessage
	if raw := strings.TrimSpace(r.FormValue("form_data")); raw != "" {
		if len(raw) > 64<<10 || !json.Valid([]byte(raw)) {
			utils.Error(w, http.StatusBadRequest, "The document details could not be read.", "INVALID_FORM_DATA")
			return
		}
		formData = json.RawMessage(raw)
	}

	ext := filepath.Ext(safeFilename)
	fileType := strings.ToUpper(strings.TrimPrefix(ext, "."))
	if fileType == "" {
		fileType = "UNKNOWN"
	}
	mimeType := header.Header.Get("Content-Type")
	if mimeType == "" || mimeType == "application/octet-stream" {
		mimeType = http.DetectContentType(buf[:n])
	}

	origName := safeFilename
	doc := &ShipmentDocument{
		OrgID:            userCtx.OrgID,
		ShipmentID:       shipmentIDPtr,
		CustomerID:       customerIDPtr,
		LeadID:           leadIDPtr,
		BookingID:        bookingIDPtr,
		DocType:          strings.ToUpper(docType),
		FileName:         safeFilename,
		OriginalFileName: &origName,
		FileType:         fileType,
		MIMEType:         &mimeType,
		FileSize:         header.Size,
		Status:           status,
		ExtractedData:    formData,
	}

	savedDoc, err := h.svc.UploadGeneralDocument(r.Context(), userCtx.OrgID, doc, fullReader)
	if err != nil {
		log.Printf("documents: upload failed for org %d: %v", userCtx.OrgID, err)
		utils.Error(w, http.StatusInternalServerError, "The document could not be saved. Please try again.", "INTERNAL_ERROR")
		return
	}

	actorID := userCtx.UserID
	_, _ = audit.Record(r.Context(), auditDomain.CreateAuditLogParams{
		OrgID:        userCtx.OrgID,
		ActorID:      &actorID,
		ActorRole:    userCtx.Role,
		Action:       auditDomain.ActionCreate,
		Module:       auditDomain.ModuleDocuments,
		ResourceType: "DOCUMENT",
		ResourceID:   savedDoc.ID,
		ResourceName: header.Filename,
		Description:  fmt.Sprintf("Uploaded document %s (%s)", header.Filename, strings.ToUpper(docType)),
		Result:       auditDomain.ResultSuccess,
		Metadata: map[string]interface{}{
			"doc_type":  docType,
			"file_name": header.Filename,
			"file_size": header.Size,
		},
	})

	utils.Success(w, http.StatusCreated, "Document uploaded successfully", savedDoc)
}

// ListAllDocuments handles GET /api/v1/documents
func (h *Handler) ListAllDocuments(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	docs, err := h.svc.GetDocumentsByOrg(r.Context(), userCtx.OrgID)
	if err != nil {
		log.Printf("documents: list failed for org %d: %v", userCtx.OrgID, err)
		utils.Error(w, http.StatusInternalServerError, "Documents could not be loaded. Please try again.", "INTERNAL_ERROR")
		return
	}

	customerIDStr := r.URL.Query().Get("customer_id")
	shipmentIDStr := r.URL.Query().Get("shipment_id")
	leadIDStr := r.URL.Query().Get("lead_id")
	bookingIDStr := r.URL.Query().Get("booking_id")

	if customerIDStr != "" || shipmentIDStr != "" || leadIDStr != "" || bookingIDStr != "" {
		filtered := make([]*ShipmentDocument, 0)
		for _, d := range docs {
			if customerIDStr != "" && (d.CustomerID == nil || fmt.Sprintf("%d", *d.CustomerID) != customerIDStr) {
				continue
			}
			if shipmentIDStr != "" && (d.ShipmentID == nil || fmt.Sprintf("%d", *d.ShipmentID) != shipmentIDStr) {
				continue
			}
			if leadIDStr != "" && (d.LeadID == nil || fmt.Sprintf("%d", *d.LeadID) != leadIDStr) {
				continue
			}
			if bookingIDStr != "" && (d.BookingID == nil || fmt.Sprintf("%d", *d.BookingID) != bookingIDStr) {
				continue
			}
			filtered = append(filtered, d)
		}
		docs = filtered
	}

	if docs == nil {
		docs = []*ShipmentDocument{}
	}
	utils.Success(w, http.StatusOK, "Retrieved organization documents successfully", docs)
}

// DeleteDocument handles DELETE /api/v1/documents/{id}
func (h *Handler) DeleteDocument(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		utils.Error(w, http.StatusBadRequest, "Missing document id", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	err := h.svc.DeleteDocument(r.Context(), userCtx.OrgID, id)
	if err != nil {
		log.Printf("documents: delete %s failed for org %d: %v", id, userCtx.OrgID, err)
		utils.Error(w, http.StatusInternalServerError, "The document could not be deleted. Please try again.", "INTERNAL_ERROR")
		return
	}

	actorID := userCtx.UserID
	_, _ = audit.Record(r.Context(), auditDomain.CreateAuditLogParams{
		OrgID:        userCtx.OrgID,
		ActorID:      &actorID,
		ActorRole:    userCtx.Role,
		Action:       auditDomain.ActionDelete,
		Module:       auditDomain.ModuleDocuments,
		ResourceType: "DOCUMENT",
		ResourceID:   id,
		Description:  fmt.Sprintf("Deleted document #%s", id),
		Result:       auditDomain.ResultSuccess,
	})

	utils.Success(w, http.StatusOK, "Document deleted successfully", nil)
}

// GetDocument handles GET /api/v1/documents/{id}
func (h *Handler) GetDocument(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		utils.Error(w, http.StatusBadRequest, "Missing document id", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	doc, err := h.svc.GetDocumentByID(r.Context(), userCtx.OrgID, id)
	if err != nil || doc == nil {
		utils.Error(w, http.StatusNotFound, "Document not found", "NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "Document retrieved successfully", doc)
}

// DownloadDocument handles GET /api/v1/documents/{id}/download
func (h *Handler) DownloadDocument(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		utils.Error(w, http.StatusBadRequest, "Missing document id", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	data, contentType, fileName, err := h.svc.GetDocumentFile(r.Context(), userCtx.OrgID, id)
	if err != nil {
		log.Printf("documents: download %s failed for org %d: %v", id, userCtx.OrgID, err)
		utils.Error(w, http.StatusNotFound, "The file for this document was not found.", "NOT_FOUND")
		return
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	safeName := filepath.Base(fileName)
	if safeName == "" || safeName == "." {
		safeName = fmt.Sprintf("document_%s.pdf", id)
	}

	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", safeName))
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)

	actorID := userCtx.UserID
	_, _ = audit.Record(r.Context(), auditDomain.CreateAuditLogParams{
		OrgID:        userCtx.OrgID,
		ActorID:      &actorID,
		ActorRole:    userCtx.Role,
		Action:       auditDomain.ActionExport,
		Module:       auditDomain.ModuleDocuments,
		ResourceType: "DOCUMENT",
		ResourceID:   id,
		ResourceName: safeName,
		Description:  fmt.Sprintf("Downloaded document #%s (%s)", id, safeName),
		Result:       auditDomain.ResultSuccess,
	})
}

// UploadDocument handles POST /api/v1/shipments/{id}/documents/upload
func (h *Handler) UploadDocument(w http.ResponseWriter, r *http.Request) {
	shipmentIDStr := chi.URLParam(r, "id")
	shipmentID, err := strconv.ParseInt(shipmentIDStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment id parameter", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	var req struct {
		DocType  string `json:"doc_type"`
		S3Key    string `json:"s3_key"`
		FileName string `json:"file_name"`
		FileType string `json:"file_type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "INVALID_PAYLOAD")
		return
	}

	if req.DocType == "" || req.S3Key == "" || req.FileName == "" {
		utils.Error(w, http.StatusBadRequest, "doc_type, s3_key, and file_name are required", "MISSING_PARAM")
		return
	}

	doc, err := h.svc.UploadDocument(r.Context(), userCtx.OrgID, shipmentID, req.DocType, req.S3Key, req.FileName, req.FileType)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	actorID := userCtx.UserID
	_, _ = audit.Record(r.Context(), auditDomain.CreateAuditLogParams{
		OrgID:        userCtx.OrgID,
		ActorID:      &actorID,
		ActorRole:    userCtx.Role,
		Action:       auditDomain.ActionCreate,
		Module:       auditDomain.ModuleDocuments,
		ResourceType: "DOCUMENT",
		ResourceID:   doc.ID,
		ResourceName: req.FileName,
		Description:  fmt.Sprintf("Uploaded %s for shipment #%d", req.FileName, shipmentID),
		Result:       auditDomain.ResultSuccess,
		Metadata: map[string]interface{}{
			"shipment_id": shipmentID,
			"doc_type":    req.DocType,
			"file_name":   req.FileName,
		},
	})

	utils.Success(w, http.StatusOK, "Document uploaded and enqueued for compliance validation", doc)
}

// ListDocuments handles GET /api/v1/shipments/{id}/documents
func (h *Handler) ListDocuments(w http.ResponseWriter, r *http.Request) {
	shipmentIDStr := chi.URLParam(r, "id")
	shipmentID, err := strconv.ParseInt(shipmentIDStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment id parameter", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	docs, err := h.svc.GetDocumentsByShipment(r.Context(), userCtx.OrgID, shipmentID)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	discrepancies, err := h.svc.GetDiscrepancies(r.Context(), userCtx.OrgID, shipmentID)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Retrieved shipment compliance documents details", map[string]interface{}{
		"documents":     docs,
		"discrepancies": discrepancies,
	})
}

// ResolveDiscrepancy handles POST /api/v1/shipments/discrepancies/{id}/resolve
func (h *Handler) ResolveDiscrepancy(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid discrepancy id parameter", "INVALID_PARAM")
		return
	}

	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}

	err = h.svc.ResolveDiscrepancy(r.Context(), userCtx.OrgID, id, userCtx.UserID)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Discrepancy marked as resolved successfully", nil)
}

// CallbackInternal handles POST /internal/compliance/callback
func (h *Handler) CallbackInternal(w http.ResponseWriter, r *http.Request) {
	var req struct {
		OrgID         int64                          `json:"org_id"`
		ShipmentID    int64                          `json:"shipment_id"`
		DocStatusList map[string]string              `json:"doc_status_list"` // docID -> JSON payload
		Discrepancies []*ShipmentDocumentDiscrepancy `json:"discrepancies"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "INVALID_PAYLOAD")
		return
	}

	if req.OrgID <= 0 || req.ShipmentID <= 0 {
		utils.Error(w, http.StatusBadRequest, "org_id and shipment_id are required", "MISSING_PARAM")
		return
	}

	// Idempotency: Complete compliance audit records transactional saving
	err := h.svc.CompleteVerification(r.Context(), req.OrgID, req.ShipmentID, req.DocStatusList, req.Discrepancies)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Compliance validation callback complete", nil)
}

// ListDocumentsInternal handles GET /internal/shipments/{id}/documents
func (h *Handler) ListDocumentsInternal(w http.ResponseWriter, r *http.Request) {
	shipmentIDStr := chi.URLParam(r, "id")
	shipmentID, err := strconv.ParseInt(shipmentIDStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment id parameter", "INVALID_PARAM")
		return
	}

	orgIDStr := r.URL.Query().Get("org_id")
	orgID, err := strconv.ParseInt(orgIDStr, 10, 64)
	if err != nil || orgID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Missing or invalid org_id query parameter", "MISSING_PARAM")
		return
	}

	docs, err := h.svc.GetDocumentsByShipment(r.Context(), orgID, shipmentID)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	discrepancies, err := h.svc.GetDiscrepancies(r.Context(), orgID, shipmentID)
	if err != nil {
		log.Printf("documents: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Retrieved shipment compliance documents details", map[string]interface{}{
		"documents":     docs,
		"discrepancies": discrepancies,
	})
}

// Document review statuses. An upload starts as waiting for review; a person
// marks it verified, or flags it when something is wrong.
const (
	StatusPendingVerification = "PENDING_VERIFICATION"
	StatusVerified            = "VERIFIED"
	StatusRequiresAttention   = "REQUIRES_ATTENTION"
)

// linksBelongToOrg checks every linked record exists in the caller's company,
// so a document can never be attached to another company's shipment or customer.
func (h *Handler) linksBelongToOrg(r *http.Request, orgID int64, links map[string]*int64) bool {
	if h.db == nil {
		return true
	}
	for table, id := range links {
		if id == nil {
			continue
		}
		var n int
		// table names come from the fixed map above, never from the request
		if err := h.db.GetContext(r.Context(), &n, "SELECT COUNT(*) FROM "+table+" WHERE id = ? AND org_id = ?", *id, orgID); err != nil || n == 0 {
			return false
		}
	}
	return true
}

// UpdateDocumentStatus handles PUT /api/v1/documents/{id}/status
func (h *Handler) UpdateDocumentStatus(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	userCtx, ok := r.Context().Value(middleware.UserContextKey).(middleware.UserContext)
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Missing or invalid authorization user context", "UNAUTHORIZED")
		return
	}
	var body struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body); err != nil {
		utils.Error(w, http.StatusBadRequest, "Send a status.", "INVALID_BODY")
		return
	}
	status := strings.ToUpper(strings.TrimSpace(body.Status))
	if status != StatusVerified && status != StatusRequiresAttention && status != StatusPendingVerification {
		utils.Error(w, http.StatusBadRequest, "Status must be VERIFIED, REQUIRES_ATTENTION or PENDING_VERIFICATION.", "INVALID_STATUS")
		return
	}
	if h.db == nil {
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_ERROR")
		return
	}
	res, err := h.db.ExecContext(r.Context(), `UPDATE shipment_documents SET status = ?, updated_at = NOW() WHERE id = ? AND org_id = ?`, status, id, userCtx.OrgID)
	if err != nil {
		log.Printf("documents: status update %s failed for org %d: %v", id, userCtx.OrgID, err)
		utils.Error(w, http.StatusInternalServerError, "The status could not be saved. Please try again.", "INTERNAL_ERROR")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		var exists int
		_ = h.db.GetContext(r.Context(), &exists, `SELECT COUNT(*) FROM shipment_documents WHERE id = ? AND org_id = ?`, id, userCtx.OrgID)
		if exists == 0 {
			utils.Error(w, http.StatusNotFound, "Document not found.", "NOT_FOUND")
			return
		}
	}
	actorID := userCtx.UserID
	_, _ = audit.Record(r.Context(), auditDomain.CreateAuditLogParams{
		OrgID:        userCtx.OrgID,
		ActorID:      &actorID,
		ActorRole:    userCtx.Role,
		Action:       auditDomain.ActionUpdate,
		Module:       auditDomain.ModuleDocuments,
		ResourceType: "DOCUMENT",
		ResourceID:   id,
		Description:  fmt.Sprintf("Document #%s marked %s", id, status),
		Result:       auditDomain.ResultSuccess,
		Metadata:     map[string]interface{}{"status": status, "note": body.Note},
	})
	doc, err := h.svc.GetDocumentByID(r.Context(), userCtx.OrgID, id)
	if err != nil {
		utils.Success(w, http.StatusOK, "Status updated", map[string]string{"id": id, "status": status})
		return
	}
	utils.Success(w, http.StatusOK, "Status updated", doc)
}
