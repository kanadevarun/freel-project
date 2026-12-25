// Package air holds the rules every air shipment follows, whichever airline or
// marketplace it is booked through: air waybill numbers, chargeable weight and
// the standard IATA status codes.
package air

import (
	"errors"
	"math"
	"strings"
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
