// Package airrates stores a company's airline buy rates by weight break (air rate
// cards), typed in or imported from the rate sheets airlines and their sales agents send.
package airrates

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
)

const maxImportRows = 2000

type Handler struct{ db *sqlx.DB }

func NewHandler(db *sqlx.DB) *Handler { return &Handler{db: db} }

// Routes mounts the handlers; the caller adds auth and permission checks.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/", h.List)
	r.Post("/", h.Create)
	r.Post("/import", h.Import)
	r.Delete("/{id:[0-9]+}", h.Delete)
}

// cardInput is a rate card as a form or rate sheet sends it, with plain dates.
type cardInput struct {
	air.RateCard
	ValidFrom string `json:"valid_from"`
	ValidTo   string `json:"valid_to"`
}

func (in cardInput) toCard() (air.RateCard, error) {
	c := in.RateCard
	var err error
	if c.ValidFrom, err = parseDate(in.ValidFrom); err != nil {
		return c, fmt.Errorf("valid from: %w", err)
	}
	if c.ValidTo, err = parseDate(in.ValidTo); err != nil {
		return c, fmt.Errorf("valid to: %w", err)
	}
	return c, c.Validate()
}

func parseDate(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	for _, layout := range []string{"2006-01-02", "02/01/2006", "02-01-2006", "2-Jan-2006", "02 Jan 2006"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("%q is not a date; use YYYY-MM-DD, like 2027-01-31", s)
}

const cardColumns = `id, airline_code, airline_name, origin_airport, destination_airport, currency,
	min_charge, rate_normal, rate_45, rate_100, rate_300, rate_500, rate_1000,
	fuel_per_kg, security_per_kg, valid_from, valid_to, source, notes`

// ValidCards returns the company's cards on a lane that are valid on the given day.
// The RFQ airline offers use it.
func ValidCards(ctx context.Context, db sqlx.QueryerContext, orgID int64, origin, destination string, on time.Time) ([]air.RateCard, error) {
	var cards []air.RateCard
	err := sqlx.SelectContext(ctx, db, &cards, `SELECT `+cardColumns+` FROM air_rate_cards
		WHERE org_id = ? AND origin_airport = ? AND destination_airport = ? AND valid_from <= ? AND valid_to >= ?
		ORDER BY airline_name`, orgID, strings.ToUpper(origin), strings.ToUpper(destination), on.Format("2006-01-02"), on.Format("2006-01-02"))
	return cards, err
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	orgID, ok := org(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	where, args := []string{"org_id = ?"}, []interface{}{orgID}
	for param, col := range map[string]string{"origin": "origin_airport", "destination": "destination_airport", "airline": "airline_code"} {
		if v := strings.ToUpper(strings.TrimSpace(q.Get(param))); v != "" {
			where, args = append(where, col+" = ?"), append(args, v)
		}
	}
	today := time.Now().UTC().Format("2006-01-02")
	switch q.Get("status") {
	case "valid":
		where, args = append(where, "valid_from <= ? AND valid_to >= ?"), append(args, today, today)
	case "expired":
		where, args = append(where, "valid_to < ?"), append(args, today)
	}
	cards := []air.RateCard{}
	if err := h.db.SelectContext(r.Context(), &cards, `SELECT `+cardColumns+` FROM air_rate_cards WHERE `+
		strings.Join(where, " AND ")+` ORDER BY origin_airport, destination_airport, airline_name, valid_to DESC LIMIT 1000`, args...); err != nil {
		writeError(w, http.StatusInternalServerError, "could not load rate cards")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"data": cards})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	orgID, ok := org(w, r)
	if !ok {
		return
	}
	var in cardInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "could not read the rate card")
		return
	}
	card, err := in.toCard()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := insert(r.Context(), h.db, orgID, &card); err != nil {
		writeError(w, http.StatusInternalServerError, "could not save the rate card")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]interface{}{"data": card})
}

// Import saves every row of a rate sheet, or none: a sheet with any row to fix is
// sent back with each problem and its row number.
func (h *Handler) Import(w http.ResponseWriter, r *http.Request) {
	orgID, ok := org(w, r)
	if !ok {
		return
	}
	var body struct {
		Source string      `json:"source"`
		Cards  []cardInput `json:"cards"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "could not read the rate sheet")
		return
	}
	if len(body.Cards) == 0 || len(body.Cards) > maxImportRows {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("a rate sheet needs 1 to %d rows", maxImportRows))
		return
	}
	cards, problems := make([]air.RateCard, 0, len(body.Cards)), []map[string]interface{}{}
	for i, in := range body.Cards {
		card, err := in.toCard()
		if err != nil {
			problems = append(problems, map[string]interface{}{"row": i + 1, "error": err.Error()})
			continue
		}
		if card.Source == nil && strings.TrimSpace(body.Source) != "" {
			src := strings.TrimSpace(body.Source)
			card.Source = &src
		}
		cards = append(cards, card)
	}
	if len(problems) > 0 {
		writeJSON(w, http.StatusBadRequest, map[string]interface{}{"success": false, "error": "some rows need fixing; nothing was saved", "problems": problems})
		return
	}
	tx, err := h.db.BeginTxx(r.Context(), nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save the rate sheet")
		return
	}
	defer tx.Rollback()
	for i := range cards {
		if err := insert(r.Context(), tx, orgID, &cards[i]); err != nil {
			writeError(w, http.StatusInternalServerError, "could not save the rate sheet")
			return
		}
	}
	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not save the rate sheet")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]interface{}{"data": map[string]int{"imported": len(cards)}})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	orgID, ok := org(w, r)
	if !ok {
		return
	}
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	res, err := h.db.ExecContext(r.Context(), `DELETE FROM air_rate_cards WHERE id = ? AND org_id = ?`, id, orgID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete the rate card")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "rate card not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"success": true})
}

func insert(ctx context.Context, db sqlx.ExecerContext, orgID int64, c *air.RateCard) error {
	res, err := db.ExecContext(ctx, `INSERT INTO air_rate_cards (org_id, airline_code, airline_name, origin_airport,
		destination_airport, currency, min_charge, rate_normal, rate_45, rate_100, rate_300, rate_500, rate_1000,
		fuel_per_kg, security_per_kg, valid_from, valid_to, source, notes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		orgID, c.AirlineCode, c.AirlineName, c.Origin, c.Destination, c.Currency, c.MinCharge, c.RateNormal,
		c.Rate45, c.Rate100, c.Rate300, c.Rate500, c.Rate1000, c.FuelPerKg, c.SecurityPerKg,
		c.ValidFrom.Format("2006-01-02"), c.ValidTo.Format("2006-01-02"), c.Source, c.Notes)
	if err != nil {
		return err
	}
	c.ID, err = res.LastInsertId()
	return err
}

func org(w http.ResponseWriter, r *http.Request) (int64, bool) {
	u, ok := middleware.GetUserContext(r.Context())
	if !ok || u.OrgID <= 0 {
		writeError(w, http.StatusUnauthorized, "Unauthorized")
		return 0, false
	}
	return u.OrgID, true
}

func writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]interface{}{"success": false, "error": message})
}
