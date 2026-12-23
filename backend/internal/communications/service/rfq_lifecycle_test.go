package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/middleware"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockLifecycleRepo struct {
	changes        map[int64]*domain.ShipmentChange
	rfqQuotes      map[int64]*domain.PrepareQuotationDraftResponse
	appliedChanges map[string]string
}

func newMockLifecycleRepo() *mockLifecycleRepo {
	return &mockLifecycleRepo{
		changes:        make(map[int64]*domain.ShipmentChange),
		rfqQuotes:      make(map[int64]*domain.PrepareQuotationDraftResponse),
		appliedChanges: make(map[string]string),
	}
}

func (m *mockLifecycleRepo) GetShipmentChangeByID(ctx context.Context, orgID int64, id int64) (*domain.ShipmentChange, error) {
	if sc, ok := m.changes[id]; ok && sc.OrgID == orgID {
		return sc, nil
	}
	return nil, domain.ErrShipmentChangeNotFound
}

func (m *mockLifecycleRepo) UpdateShipmentChangeStatus(ctx context.Context, orgID int64, id int64, status string, reviewerUserID int64, applied bool) error {
	sc, ok := m.changes[id]
	if !ok || sc.OrgID != orgID {
		return domain.ErrShipmentChangeNotFound
	}
	sc.Status = status
	sc.ReviewedByUserID = &reviewerUserID
	now := time.Now()
	sc.ReviewedAt = &now
	if applied {
		sc.AppliedAt = &now
	}
	return nil
}

func (m *mockLifecycleRepo) UpdateShipmentChangeValue(ctx context.Context, orgID int64, id int64, newValue string) error {
	sc, ok := m.changes[id]
	if !ok || sc.OrgID != orgID {
		return domain.ErrShipmentChangeNotFound
	}
	sc.NewValue = newValue
	return nil
}

func (m *mockLifecycleRepo) ApplyShipmentChangeToRFQ(ctx context.Context, orgID int64, rfqID int64, fieldName string, newValue string) error {
	m.appliedChanges[fieldName] = newValue
	return nil
}

func (m *mockLifecycleRepo) ListShipmentChangesByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.ShipmentChange, error) {
	var list []domain.ShipmentChange
	for _, sc := range m.changes {
		if sc.OrgID == orgID && sc.RFQID == rfqID {
			list = append(list, *sc)
		}
	}
	return list, nil
}

func (m *mockLifecycleRepo) ListShipmentChangesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.ShipmentChange, error) {
	var list []domain.ShipmentChange
	for _, sc := range m.changes {
		if sc.OrgID == orgID && sc.ThreadID == threadID {
			list = append(list, *sc)
		}
	}
	return list, nil
}

func (m *mockLifecycleRepo) CreateShipmentChange(ctx context.Context, sc *domain.ShipmentChange) error {
	sc.ID = int64(len(m.changes) + 1)
	m.changes[sc.ID] = sc
	return nil
}

func (m *mockLifecycleRepo) GetRFQQuotationDetails(ctx context.Context, orgID int64, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error) {
	if resp, ok := m.rfqQuotes[rfqID]; ok {
		return resp, nil
	}
	return nil, domain.ErrNotFound
}

func TestRFQLifecycle_PrepareQuotationDraft(t *testing.T) {
	ctx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  101,
		UserID: 202,
		Role:   "OPERATIONS",
	})

	repo := newMockLifecycleRepo()
	repo.rfqQuotes[55] = &domain.PrepareQuotationDraftResponse{
		RFQID:           55,
		RFQNumber:       "RFQ-2026-0055",
		QuoteID:         1001,
		Carrier:         "MSC Mediterranean Shipping Company",
		Origin:          "INNSA",
		Destination:     "NLRTM",
		Incoterms:       "FOB",
		Currency:        "USD",
		TotalBuyPrice:   1800.0,
		TotalSellPrice:  2100.0,
		OceanFreight:    1700.0,
		OriginCharges:   200.0,
		DestCharges:     200.0,
		TransitTimeDays: 24,
		FreeDays:        7,
		ValidUntil:      "2026-12-01",
		Subject:         "Freight Quotation Proposal — RFQ-2026-0055 (INNSA to NLRTM)",
		RecipientEmail:  "shipper@oceanfreight.com",
		RecipientName:   "Acme Global Shipping",
	}

	// Verify quote detail retrieval
	resp, err := repo.GetRFQQuotationDetails(ctx, 101, 55, 1001)
	require.NoError(t, err)
	assert.Equal(t, "RFQ-2026-0055", resp.RFQNumber)
	assert.Equal(t, "MSC Mediterranean Shipping Company", resp.Carrier)
	assert.Equal(t, 2100.0, resp.TotalSellPrice)
	assert.Equal(t, "shipper@oceanfreight.com", resp.RecipientEmail)
}

func TestRFQLifecycle_EditShipmentChangeValue(t *testing.T) {
	ctx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  101,
		UserID: 202,
		Role:   "OPERATIONS",
	})

	repo := newMockLifecycleRepo()
	prevVal := "2"
	repo.changes[301] = &domain.ShipmentChange{
		ID:            301,
		OrgID:         101,
		RFQID:         55,
		ThreadID:      12,
		MessageID:     99,
		FieldName:     "container_count",
		PreviousValue: &prevVal,
		NewValue:      "4",
		Status:        domain.ShipmentChangeStatusPending,
	}

	// Forwarder adjusts proposed value from 4 to 3 before approval
	err := repo.UpdateShipmentChangeValue(ctx, 101, 301, "3")
	require.NoError(t, err)
	assert.Equal(t, "3", repo.changes[301].NewValue)

	// Now apply change to RFQ
	err = repo.ApplyShipmentChangeToRFQ(ctx, 101, 55, repo.changes[301].FieldName, repo.changes[301].NewValue)
	require.NoError(t, err)
	assert.Equal(t, "3", repo.appliedChanges["container_count"])

	// Update status to Approved
	err = repo.UpdateShipmentChangeStatus(ctx, 101, 301, domain.ShipmentChangeStatusApproved, 202, true)
	require.NoError(t, err)
	assert.Equal(t, domain.ShipmentChangeStatusApproved, repo.changes[301].Status)
}

func TestRFQLifecycle_BulkApproveChanges(t *testing.T) {
	ctx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  101,
		UserID: 202,
		Role:   "OPERATIONS",
	})

	repo := newMockLifecycleRepo()
	pOrigin := "Singapore"
	pDest := "Rotterdam"
	repo.changes[1] = &domain.ShipmentChange{
		ID:            1,
		OrgID:         101,
		RFQID:         55,
		FieldName:     "origin",
		PreviousValue: &pOrigin,
		NewValue:      "Port Klang",
		Status:        domain.ShipmentChangeStatusPending,
	}
	repo.changes[2] = &domain.ShipmentChange{
		ID:            2,
		OrgID:         101,
		RFQID:         55,
		FieldName:     "destination",
		PreviousValue: &pDest,
		NewValue:      "Hamburg",
		Status:        domain.ShipmentChangeStatusPending,
	}

	changeIDs := []int64{1, 2}
	for _, id := range changeIDs {
		sc, err := repo.GetShipmentChangeByID(ctx, 101, id)
		require.NoError(t, err)
		err = repo.ApplyShipmentChangeToRFQ(ctx, 101, sc.RFQID, sc.FieldName, sc.NewValue)
		require.NoError(t, err)
		err = repo.UpdateShipmentChangeStatus(ctx, 101, id, domain.ShipmentChangeStatusApproved, 202, true)
		require.NoError(t, err)
	}

	assert.Equal(t, domain.ShipmentChangeStatusApproved, repo.changes[1].Status)
	assert.Equal(t, domain.ShipmentChangeStatusApproved, repo.changes[2].Status)
	assert.Equal(t, "Port Klang", repo.appliedChanges["origin"])
	assert.Equal(t, "Hamburg", repo.appliedChanges["destination"])
}

func TestRFQLifecycle_QuotationResponseIntents(t *testing.T) {
	assert.Equal(t, "QUOTATION_ACCEPTED", domain.IntentQuotationAccepted)
	assert.Equal(t, "QUOTATION_REJECTED", domain.IntentQuotationRejected)
	assert.Equal(t, "PRICE_NEGOTIATION", domain.IntentPriceNegotiation)
	assert.Equal(t, "MORE_INFO_REQUESTED", domain.IntentMoreInfoRequested)
	assert.Equal(t, "BOOKING_CONFIRMATION", domain.IntentBookingConfirmation)
}
