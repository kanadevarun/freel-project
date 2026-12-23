package adapters

import (
	"fmt"
	"regexp"
	"strings"
)

var isoEquipmentCodePattern = regexp.MustCompile(`^[A-Z0-9]{4}$`)

// NormalizeToISOEquipmentCode converts commercial container descriptions and shorthand aliases
// (e.g. "40HC", "20GP", "40RH") into compliant 4-character ISO 6346 equipment size/type codes.
func NormalizeToISOEquipmentCode(commercial string) (string, error) {
	cleaned := strings.ToUpper(strings.TrimSpace(commercial))
	if cleaned == "" {
		return "", fmt.Errorf("equipment code cannot be empty")
	}

	// Direct alias mappings
	switch cleaned {
	// Standard Dry Containers (General Purpose)
	case "20GP", "20DC", "20DV", "20FT", "20'", "20 DRY", "20 STANDARD":
		return "22G1", nil
	case "40GP", "40DC", "40DV", "40FT", "40'", "40 DRY", "40 STANDARD":
		return "42G1", nil
	case "40HC", "40HQ", "40 HIGH CUBE", "40' HIGH CUBE", "40' HC":
		return "45G1", nil
	case "45HC", "45HQ", "45 HIGH CUBE", "45' HIGH CUBE", "45' HC":
		return "L5G1", nil

	// Refrigerated Containers (Reefer)
	case "20RF", "20RE", "20 REEFER", "20' REEFER":
		return "22R1", nil
	case "40RF", "40RE", "40 REEFER", "40' REEFER":
		return "42R1", nil
	case "40RH", "40HR", "40 REEFER HC", "40' REEFER HIGH CUBE", "40' HR":
		return "45R1", nil

	// Open Top
	case "20OT", "20 OPEN TOP", "20' OPEN TOP":
		return "22U1", nil
	case "40OT", "40 OPEN TOP", "40' OPEN TOP":
		return "42U1", nil

	// Flat Rack
	case "20FR", "20 FLAT RACK", "20' FLAT RACK":
		return "22P1", nil
	case "40FR", "40 FLAT RACK", "40' FLAT RACK":
		return "42P1", nil

	// Tank Containers
	case "20TK", "20 TANK", "20' TANK", "ISO TANK":
		return "22T1", nil

	default:
		// Check if it's already a valid 4-character ISO 6346 code
		if isoEquipmentCodePattern.MatchString(cleaned) {
			return cleaned, nil
		}
		return "", fmt.Errorf("unrecognized equipment code %q: must be a known commercial alias (e.g. 40HC, 20GP) or 4-char ISO code (e.g. 45G1)", commercial)
	}
}

// NormalizeFromISOEquipmentCode maps a 4-character ISO 6346 code back to a familiar commercial alias.
func NormalizeFromISOEquipmentCode(isoCode string) string {
	cleaned := strings.ToUpper(strings.TrimSpace(isoCode))
	switch cleaned {
	case "22G1":
		return "20GP"
	case "42G1":
		return "40GP"
	case "45G1":
		return "40HC"
	case "L5G1":
		return "45HC"
	case "22R1":
		return "20RF"
	case "42R1":
		return "40RF"
	case "45R1":
		return "40RH"
	case "22U1":
		return "20OT"
	case "42U1":
		return "40OT"
	case "22P1":
		return "20FR"
	case "42P1":
		return "40FR"
	case "22T1":
		return "20TK"
	default:
		if cleaned != "" {
			return cleaned
		}
		return "UNKNOWN"
	}
}
