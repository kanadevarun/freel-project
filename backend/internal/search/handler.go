package search

import (
	"context"
	"net/http"
	"strconv"

	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/utils"
)

type Handler struct {
	svc     Service
	canRead func(ctx context.Context, resource string) bool
}

func NewHandler(svc Service) *Handler {
	return &Handler{svc: svc}
}

// SetReadChecker makes search drop result groups the user may not read.
// Without one, every group is returned.
func (h *Handler) SetReadChecker(fn func(ctx context.Context, resource string) bool) {
	h.canRead = fn
}

// categoryResource maps each result group to the RBAC resource that guards it.
var categoryResource = map[Category]string{
	CategoryShipment:  "SHIPMENTS",
	CategoryBooking:   "SHIPMENTS",
	CategoryTracking:  "SHIPMENTS",
	CategoryRFQ:       "RFQS",
	CategoryQuotation: "OPPORTUNITIES",
	CategoryCustomer:  "COMPANIES",
	CategoryInvoice:   "FINANCE",
	CategoryLead:      "LEADS",
	CategoryContract:  "DOCUMENTS",
	CategoryDocument:  "DOCUMENTS",
}

// FilterByPermission keeps only the groups whose resource canRead allows.
// Groups with no known resource are dropped.
func FilterByPermission(ctx context.Context, res *SearchResponse, canRead func(context.Context, string) bool) {
	if res == nil || canRead == nil {
		return
	}
	allowed := map[string]bool{}
	kept := res.Groups[:0]
	total := 0
	for _, g := range res.Groups {
		resource, known := categoryResource[g.Category]
		if !known {
			continue
		}
		ok, seen := allowed[resource]
		if !seen {
			ok = canRead(ctx, resource)
			allowed[resource] = ok
		}
		if ok {
			kept = append(kept, g)
			total += g.Count
		}
	}
	res.Groups = kept
	res.TotalMatches = total
}

func (h *Handler) HandleGlobalSearch(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	query := r.URL.Query().Get("q")
	entityType := r.URL.Query().Get("type")
	limitStr := r.URL.Query().Get("limit")
	limit := 30
	if limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	res, err := h.svc.Search(r.Context(), userCtx.OrgID, query, entityType, limit)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, "Search failed", "SEARCH_ERROR")
		return
	}

	FilterByPermission(r.Context(), res, h.canRead)
	utils.Success(w, http.StatusOK, "Search results retrieved", res)
}
