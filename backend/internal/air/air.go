// Package air holds the rules every air shipment follows, whichever airline or
// marketplace it is booked through: air waybill numbers, chargeable weight and
// the standard IATA status codes.
package air

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
)

// Transport modes stored on RFQs, bookings and shipments.
const (
	ModeSea = "SEA"
	ModeAir = "AIR"
)

// NormalizeMode returns AIR for "AIR" or text naming air ("Air Freight", the
// form quotations store) and SEA for anything else, including empty, so records
// created before air existed keep working.
func NormalizeMode(m string) string {
	if strings.Contains(strings.ToUpper(m), ModeAir) {
		return ModeAir
	}
	return ModeSea
}

// ErrUnknownAirline: an air booking named a carrier that is not an airline in the carriers table.
var ErrUnknownAirline = errors.New("choose an airline from the list: this carrier is not set up for air bookings")

var ErrInvalidAWB = errors.New("air waybill number must be 11 digits: a 3-digit airline prefix and an 8-digit serial whose last digit is the check digit")

// NormalizeAWB checks an air waybill number and returns it as "PPP-SSSSSSSS".
// It accepts spaces or a dash. The last serial digit must equal the first
// seven serial digits modulo 7 (IATA Resolution 600a).
func NormalizeAWB(s string) (string, error) {
	digits := make([]byte, 0, 11)
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c >= '0' && c <= '9':
			digits = append(digits, c)
		case c == ' ' || c == '-':
		default:
			return "", ErrInvalidAWB
		}
	}
	if len(digits) != 11 {
		return "", ErrInvalidAWB
	}
	serial := 0
	for _, c := range digits[3:10] {
		serial = serial*10 + int(c-'0')
	}
	if serial%7 != int(digits[10]-'0') {
		return "", ErrInvalidAWB
	}
	return string(digits[:3]) + "-" + string(digits[3:]), nil
}

// VolumetricDivisor is the common IATA factor: cm³ ÷ 6000 = volumetric kg.
// shortcut: one factor for every airline; some carriers or express products use 5000, take it per carrier when quotes come from APIs.
const VolumetricDivisor = 6000.0

// ChargeableWeightKg is the higher of actual and volumetric weight, rounded up
// to the next half kilogram as airlines bill it.
func ChargeableWeightKg(actualKg, volumeCbm float64) float64 {
	volumetric := volumeCbm * 1_000_000 / VolumetricDivisor
	w := math.Max(math.Max(actualKg, volumetric), 0)
	return math.Ceil(w*2) / 2
}

// Status is one standard IATA cargo status (FSU) code.
type Status struct {
	Code  string `json:"code"`
	Label string `json:"label"`
}

// Statuses lists the FSU codes a shipment's timeline shows, in journey order.
// Every airline's or marketplace's own statuses are mapped onto these.
var Statuses = []Status{
	{"BKD", "Booked"},
	{"RCS", "Received from shipper"},
	{"MAN", "Manifested"},
	{"DEP", "Departed"},
	{"ARR", "Arrived"},
	{"RCF", "Received at destination"},
	{"NFD", "Ready for pickup"},
	{"DLV", "Delivered"},
}

// StatusLabel returns the plain label for an FSU code, or "" if unknown.
func StatusLabel(code string) string {
	code = strings.ToUpper(strings.TrimSpace(code))
	for _, s := range Statuses {
		if s.Code == code {
			return s.Label
		}
	}
	return ""
}

var ErrInvalidFlight = errors.New("flight number must be a 2-character airline code and 1 to 4 digits, like QR 557")

// NormalizeFlight returns a flight number as "QR 557": the 2-character airline
// designator, a space, then 1–4 digits and an optional letter.
func NormalizeFlight(s string) (string, error) {
	f := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(s), " ", ""))
	if len(f) < 3 || len(f) > 7 || !isAlnum(f[0]) || !isAlnum(f[1]) {
		return "", ErrInvalidFlight
	}
	if isDigit(f[0]) && isDigit(f[1]) { // airline codes have at least one letter (6E, QR)
		return "", ErrInvalidFlight
	}
	num := f[2:]
	if last := num[len(num)-1]; last >= 'A' && last <= 'Z' {
		num = num[:len(num)-1]
	}
	if len(num) < 1 || len(num) > 4 {
		return "", ErrInvalidFlight
	}
	for i := 0; i < len(num); i++ {
		if num[i] < '0' || num[i] > '9' {
			return "", ErrInvalidFlight
		}
	}
	return f[:2] + " " + f[2:], nil
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func isAlnum(c byte) bool { return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') }

func isAirportCode(s string) bool {
	if len(s) != 3 {
		return false
	}
	for i := 0; i < 3; i++ {
		if s[i] < 'A' || s[i] > 'Z' {
			return false
		}
	}
	return true
}

// FlightLeg is one flight of an air shipment's journey.
type FlightLeg struct {
	Flight string     `json:"flight_number"`
	From   string     `json:"origin_airport"`
	To     string     `json:"destination_airport"`
	ETD    *time.Time `json:"etd,omitempty"`
	ETA    *time.Time `json:"eta,omitempty"`
}

// MaxLegs: real air routings rarely have more than two or three connections.
const MaxLegs = 6

// ValidateLegs checks and tidies a shipment's flights. The legs must join up
// (each leaves from where the last landed), run from the shipment's origin to its
// destination when those are airport codes, and keep their times in order.
func ValidateLegs(origin, destination string, legs []FlightLeg) ([]FlightLeg, error) {
	if len(legs) > MaxLegs {
		return nil, fmt.Errorf("a shipment can have at most %d flights", MaxLegs)
	}
	origin, destination = strings.ToUpper(strings.TrimSpace(origin)), strings.ToUpper(strings.TrimSpace(destination))
	out := make([]FlightLeg, len(legs))
	for i, l := range legs {
		n := i + 1
		f, err := NormalizeFlight(l.Flight)
		if err != nil {
			return nil, fmt.Errorf("flight %d: %w", n, err)
		}
		from, to := strings.ToUpper(strings.TrimSpace(l.From)), strings.ToUpper(strings.TrimSpace(l.To))
		if !isAirportCode(from) || !isAirportCode(to) {
			return nil, fmt.Errorf("flight %d: airports must be 3-letter IATA codes, like DEL", n)
		}
		if from == to {
			return nil, fmt.Errorf("flight %d: departure and arrival airport are the same", n)
		}
		if l.ETD != nil && l.ETA != nil && !l.ETA.After(*l.ETD) {
			return nil, fmt.Errorf("flight %d: arrival must be after departure", n)
		}
		if i > 0 {
			prev := out[i-1]
			if from != prev.To {
				return nil, fmt.Errorf("flight %d leaves %s, but flight %d lands at %s", n, from, i, prev.To)
			}
			if prev.ETA != nil && l.ETD != nil && l.ETD.Before(*prev.ETA) {
				return nil, fmt.Errorf("flight %d leaves before flight %d lands", n, i)
			}
		}
		out[i] = FlightLeg{Flight: f, From: from, To: to, ETD: l.ETD, ETA: l.ETA}
	}
	if len(out) > 0 {
		if isAirportCode(origin) && out[0].From != origin {
			return nil, fmt.Errorf("the first flight must leave from the shipment's origin, %s", origin)
		}
		if isAirportCode(destination) && out[len(out)-1].To != destination {
			return nil, fmt.Errorf("the last flight must land at the shipment's destination, %s", destination)
		}
	}
	return out, nil
}

var ErrInvalidHAWB = errors.New("house air waybill must be 1 to 30 letters, digits, dashes or slashes")

// NormalizeHAWB checks a house air waybill. Each forwarder numbers its own, so
// only the characters and length are checked, not an airline check digit.
func NormalizeHAWB(s string) (string, error) {
	h := strings.ToUpper(strings.TrimSpace(s))
	if len(h) == 0 || len(h) > 30 {
		return "", ErrInvalidHAWB
	}
	for i := 0; i < len(h); i++ {
		if !isAlnum(h[i]) && h[i] != '-' && h[i] != '/' {
			return "", ErrInvalidHAWB
		}
	}
	return h, nil
}
