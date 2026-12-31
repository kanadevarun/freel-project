package air

import (
	"context"
	"errors"
	"hash/fnv"
	"math"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

// OfferRequest is what an airline marketplace needs to price a shipment.
type OfferRequest struct {
	Origin, Destination string    // IATA airport codes
	ReadyDate           time.Time // when the cargo can fly
	ChargeableKg        float64
}

// Offer is one airline's price and routing for the shipment.
type Offer struct {
	Airline     string    `json:"airline"`
	AirlineCode string    `json:"airline_code"`
	Flights     []string  `json:"flights"`
	Via         string    `json:"via,omitempty"`    // connection airport, empty for a direct flight
	Departs     time.Time `json:"departs,omitzero"` // not known for a rate card
	Arrives     time.Time `json:"arrives,omitzero"`
	RatePerKg   float64   `json:"rate_per_kg"`
	Currency    string    `json:"currency"`
	Total       float64   `json:"total"`
	ValidUntil  time.Time `json:"valid_until"`
	// Source is RATE_CARD for the company's own rate cards, MARKETPLACE otherwise.
	Source      string  `json:"source"`
	RateCardID  int64   `json:"rate_card_id,omitempty"`
	WeightBreak string  `json:"weight_break,omitempty"` // rate card break used: N, 45, 100, …
	Surcharges  float64 `json:"surcharges,omitempty"`   // rate card fuel and security, included in Total
}

// RateCardOffers prices kg on each rate card, as offers the user can pick from.
func RateCardOffers(cards []RateCard, kg float64) []Offer {
	offers := make([]Offer, 0, len(cards))
	for _, c := range cards {
		p := c.Price(kg)
		offers = append(offers, Offer{
			Airline: c.AirlineName, AirlineCode: c.AirlineCode, Flights: []string{},
			RatePerKg: p.RatePerKg, Currency: c.Currency, Total: p.Total,
			ValidUntil: c.ValidTo.Add(12 * time.Hour), Source: "RATE_CARD", // noon UTC: the same calendar day from UTC-11 to UTC+11
			RateCardID: c.ID, WeightBreak: p.Break, Surcharges: p.Surcharge,
		})
	}
	return offers
}

// TransitHours is the time from departure to arrival.
func (o Offer) TransitHours() float64 { return o.Arrives.Sub(o.Departs).Hours() }

// OfferProvider is one source of airline offers: a booking marketplace (cargo.one,
// CargoAi, WebCargo) or an airline's own API.
type OfferProvider interface {
	Name() string
	Offers(ctx context.Context, req OfferRequest) ([]Offer, error)
}

// ErrNoOfferProvider means no airline marketplace is connected in this environment.
var ErrNoOfferProvider = errors.New("airline offers are not connected yet: add your own airline rate as a manual quote")

// ResolveOfferProvider returns the offer source for this environment. The chosen
// marketplace's adapter plugs in here. Until then only development and test get
// the simulator, so production never shows made-up prices.
func ResolveOfferProvider() (OfferProvider, error) {
	env := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	provider := strings.ToLower(strings.TrimSpace(os.Getenv("AIR_OFFERS_PROVIDER")))
	if (env == "development" || env == "test") && (provider == "" || provider == "simulated") {
		return SimulatedOffers{Now: time.Now}, nil
	}
	return nil, ErrNoOfferProvider
}

// SimulatedOffers makes believable, repeatable offers for a route. Development and
// test only (see ResolveOfferProvider); every price it returns is made up.
type SimulatedOffers struct {
	Now func() time.Time
}

func (SimulatedOffers) Name() string { return "AIR_OFFERS_SIMULATED" }

var simCarriers = []struct{ name, code, hub string }{
	{"Qatar Airways Cargo", "QR", "DOH"},
	{"Emirates SkyCargo", "EK", "DXB"},
	{"Air India Cargo", "AI", "DEL"}, // a Europe hub would double back on India–Gulf lanes
	{"Turkish Cargo", "TK", "IST"},
	{"Etihad Cargo", "EY", "AUH"},
}

func (s SimulatedOffers) Offers(_ context.Context, req OfferRequest) ([]Offer, error) {
	o, d := strings.ToUpper(req.Origin), strings.ToUpper(req.Destination)
	if !isAirportCode(o) || !isAirportCode(d) || o == d {
		return nil, errors.New("airline offers need 3-letter origin and destination airport codes, like DEL and DXB")
	}
	if req.ChargeableKg <= 0 {
		return nil, errors.New("add the cargo's weight or volume to the RFQ to get airline offers")
	}
	now := s.Now().UTC()
	ready := req.ReadyDate.UTC()
	if ready.Before(now) {
		ready = now
	}
	h := fnv.New32a()
	h.Write([]byte(o + d))
	seed := h.Sum32()

	var out []Offer
	for i, c := range simCarriers {
		r := (seed >> (i * 3)) % 97 // 0..96, different per airline, same every time for this route
		var via string
		flights := []string{c.code + " " + strconv.Itoa(100+int(r)*7)}
		hours := 3 + float64((seed>>i)%6) // a direct flight
		if c.hub != o && c.hub != d {
			via = c.hub
			flights = append(flights, c.code+" "+strconv.Itoa(200+int(r)*5))
			hours += 4 + float64(r%5) // time at the hub plus the second flight
		}
		dep := time.Date(ready.Year(), ready.Month(), ready.Day(), 2+int(r%18), 0, 0, 0, time.UTC).Add(24 * time.Hour * time.Duration(i%3))
		if dep.Before(now) {
			dep = dep.Add(24 * time.Hour)
		}
		rate := math.Round((2.2+float64(r)/30)*100) / 100 // USD per kg
		out = append(out, Offer{
			Airline: c.name, AirlineCode: c.code, Flights: flights, Via: via,
			Departs: dep, Arrives: dep.Add(time.Duration(hours * float64(time.Hour))),
			RatePerKg: rate, Currency: "USD",
			// shortcut: no airline minimum charge or surcharges (fuel, security); the real marketplace returns them.
			Total:      math.Round(rate*req.ChargeableKg*100) / 100,
			ValidUntil: now.Add(48 * time.Hour),
		})
	}
	sort.Slice(out, func(a, b int) bool { return out[a].Total < out[b].Total })
	return out, nil
}
