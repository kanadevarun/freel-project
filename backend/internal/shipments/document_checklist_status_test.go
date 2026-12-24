package shipments

import (
	"testing"

	"github.com/freel/backend/internal/shipments/spec"
)

// A file uploaded through the company documents service is stored as
// PENDING_VERIFICATION; the shipment checklist must count it as received.
func TestChecklistCountsFilesFromDocumentsService(t *testing.T) {
	sh := &spec.Shipment{ID: 1}
	docs := []*spec.ShipmentDocument{
		{ID: 1, DocType: "MBL", Status: "PENDING_VERIFICATION"},
		{ID: 2, DocType: "COMMERCIAL_INVOICE", Status: "VERIFIED"},
		{ID: 3, DocType: "PACKING_LIST", Status: "REQUIRES_ATTENTION"},
	}
	sum := EvaluateDocumentCompliance(sh, docs)
	byType := map[string]*spec.MissingDocumentRequirement{}
	for _, m := range sum.MissingDocuments {
		byType[m.DocType] = m
	}
	if m := byType["MBL"]; m == nil || m.IsMissing || m.Status != spec.DocStatusUnderReview {
		t.Fatalf("MBL should be received and under review, got %+v", m)
	}
	if m := byType["COMMERCIAL_INVOICE"]; m == nil || m.IsMissing || m.Status != spec.DocStatusApproved {
		t.Fatalf("invoice should be approved, got %+v", m)
	}
	if m := byType["PACKING_LIST"]; m == nil || !m.IsMissing || m.Status != spec.DocStatusRejected {
		t.Fatalf("packing list needing attention should count as missing, got %+v", m)
	}
	if sum.Approved != 1 || sum.UnderReview != 1 || sum.Rejected != 1 {
		t.Fatalf("counts wrong: %+v", sum)
	}
}
