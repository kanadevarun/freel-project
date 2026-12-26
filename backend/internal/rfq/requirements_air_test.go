package rfq

import (
	"testing"

	"github.com/freel/backend/internal/rfq/spec"
)

func TestRequirementsForAirRFQ(t *testing.T) {
	fca := "FCA"
	res := EvaluateRequirements(&spec.RFQ{TransportMode: "AIR", Incoterms: &fca})

	byID := map[string]spec.Requirement{}
	for _, g := range res.Groups {
		for _, r := range g.Requirements {
			byID[r.ID] = r
		}
	}
	if got := byID["origin"].Title; got != "Origin Airport" {
		t.Errorf("origin title = %q, want Origin Airport", got)
	}
	if got := byID["container_type"].Status; got != spec.ReqStatusNotApplicable {
		t.Errorf("container check on an air RFQ = %q, want not applicable", got)
	}
	if got := deriveTransportModeHint(&spec.RFQ{TransportMode: "AIR", Incoterms: &fca}); got != "Air freight" {
		t.Errorf("mode hint = %q, want Air freight", got)
	}

	docs := map[string]bool{}
	for _, d := range res.DocumentRequirements {
		docs[d.DocType] = true
	}
	if docs[spec.ReqDocBillOfLading] || docs[spec.ReqDocHBL] || docs[spec.ReqDocMBL] {
		t.Error("air RFQ still lists bills of lading")
	}
	if !docs[spec.ReqDocAirWaybill] {
		t.Error("air RFQ lost the air waybill")
	}

	// Sea RFQs keep their bills of lading.
	sea := EvaluateRequirements(&spec.RFQ{TransportMode: "SEA", Incoterms: &fca})
	found := false
	for _, d := range sea.DocumentRequirements {
		found = found || d.DocType == spec.ReqDocBillOfLading
	}
	if !found {
		t.Error("sea RFQ lost the bill of lading")
	}
}
