package air

import (
	"errors"
	"math"
	"strings"
	"time"
)

// RateCard is one airline's buy rates on one airport pair, by weight break, as an
// airline or its sales agent (GSA) sends them. Rates are per chargeable kg.
type RateCard struct {
	ID            int64     `json:"id" db:"id"`
	AirlineCode   string    `json:"airline_code" db:"airline_code"`
	AirlineName   string    `json:"airline_name" db:"airline_name"`
	Origin        string    `json:"origin_airport" db:"origin_airport"`
	Destination   string    `json:"destination_airport" db:"destination_airport"`
	Currency      string    `json:"currency" db:"currency"`
	MinCharge     float64   `json:"min_charge" db:"min_charge"`
	RateNormal    float64   `json:"rate_normal" db:"rate_normal"` // under 45 kg
	Rate45        *float64  `json:"rate_45" db:"rate_45"`
	Rate100       *float64  `json:"rate_100" db:"rate_100"`
	Rate300       *float64  `json:"rate_300" db:"rate_300"`
	Rate500       *float64  `json:"rate_500" db:"rate_500"`
	Rate1000      *float64  `json:"rate_1000" db:"rate_1000"`
	FuelPerKg     float64   `json:"fuel_per_kg" db:"fuel_per_kg"`
	SecurityPerKg float64   `json:"security_per_kg" db:"security_per_kg"`
	ValidFrom     time.Time `json:"valid_from" db:"valid_from"`
	ValidTo       time.Time `json:"valid_to" db:"valid_to"`
	Source        *string   `json:"source" db:"source"`
	Notes         *string   `json:"notes" db:"notes"`
}

// RateCardPrice is what one rate card charges for a shipment.
type RateCardPrice struct {
	Break     string  // "N" (normal, under 45 kg), "45", "100", "300", "500" or "1000"
	RatePerKg float64 // freight rate of the break used
	Freight   float64 // freight, never below the minimum charge
	Surcharge float64 // fuel and security, per kg
	Total     float64
}

// Price works out the cost of kg chargeable weight on this card. It uses the
// highest weight break the weight reaches that has a rate, and also tries each
// higher break: a heavier break's rate times its threshold can be cheaper than
// the reached break, so the cheapest is charged, as airlines do.
func (c RateCard) Price(kg float64) RateCardPrice {
	breaks := []struct {
		name string
		at   float64
		rate *float64
	}{{"N", 0, &c.RateNormal}, {"45", 45, c.Rate45}, {"100", 100, c.Rate100}, {"300", 300, c.Rate300}, {"500", 500, c.Rate500}, {"1000", 1000, c.Rate1000}}
	best := RateCardPrice{Freight: math.Inf(1)}
	for _, b := range breaks {
		if b.rate == nil || *b.rate <= 0 {
			continue
		}
		freight := math.Max(kg, b.at) * *b.rate
		if freight < best.Freight {
			best = RateCardPrice{Break: b.name, RatePerKg: *b.rate, Freight: freight}
		}
	}
	if math.IsInf(best.Freight, 1) {
		best.Freight = 0
	}
	best.Freight = round2(math.Max(best.Freight, c.MinCharge))
	best.Surcharge = round2(kg * (c.FuelPerKg + c.SecurityPerKg))
	best.Total = round2(best.Freight + best.Surcharge)
	return best
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }

// Validate tidies a rate card from a form or rate sheet and returns a plain
// message for anything a person must fix.
func (c *RateCard) Validate() error {
	c.Origin = strings.ToUpper(strings.TrimSpace(c.Origin))
	c.Destination = strings.ToUpper(strings.TrimSpace(c.Destination))
	c.AirlineCode = strings.ToUpper(strings.TrimSpace(c.AirlineCode))
	c.AirlineName = strings.TrimSpace(c.AirlineName)
	c.Currency = strings.ToUpper(strings.TrimSpace(c.Currency))
	if c.Currency == "" {
		c.Currency = "USD"
	}
	switch {
	case !isAirportCode(c.Origin) || !isAirportCode(c.Destination):
		return errors.New("origin and destination must be 3-letter airport codes, like BOM and DXB")
	case c.Origin == c.Destination:
		return errors.New("origin and destination must be different airports")
	case len(c.AirlineCode) != 2 && len(c.AirlineCode) != 3:
		return errors.New("airline code must be the 2-letter IATA code, like EK or QR")
	case c.AirlineName == "":
		return errors.New("airline name is required")
	case len(c.Currency) != 3:
		return errors.New("currency must be a 3-letter code, like USD or INR")
	case c.RateNormal <= 0:
		return errors.New("the normal rate (under 45 kg) must be more than 0")
	case c.MinCharge < 0 || c.FuelPerKg < 0 || c.SecurityPerKg < 0:
		return errors.New("minimum charge and surcharges cannot be negative")
	case c.ValidFrom.IsZero() || c.ValidTo.IsZero():
		return errors.New("valid from and valid to dates are required")
	case c.ValidTo.Before(c.ValidFrom):
		return errors.New("valid to must be on or after valid from")
	}
	for _, r := range []*float64{c.Rate45, c.Rate100, c.Rate300, c.Rate500, c.Rate1000} {
		if r != nil && *r < 0 {
			return errors.New("weight-break rates cannot be negative")
		}
	}
	return nil
}
