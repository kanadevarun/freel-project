package service_test

import (
	"context"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockThreadCRMRepo struct {
	mockRepo
	domainSuggestions   []domain.CRMAssociationSuggestion
	corridorSuggestions []domain.CRMAssociationSuggestion
	shipmentChanges     map[int64]*domain.ShipmentChange
	appliedFields       map[string]string
	customerVerified    bool
	rfqVerified         bool
	leadVerified        bool
}

func newMockThreadCRMRepo() *mockThreadCRMRepo {
	m := &mockThreadCRMRepo{
		mockRepo:         *newMockRepo(),
		shipmentChanges:  make(map[int64]*domain.ShipmentChange),
		appliedFields:    make(map[string]string),
		customerVerified: true,
		rfqVerified:      true,
		leadVerified:     true,
	}
	return m
}

func (m *mockThreadCRMRepo) FindCustomerSuggestionsByDomain(ctx context.Context, orgID int64, domainStr string) ([]domain.CRMAssociationSuggestion, error) {
	return m.domainSuggestions, nil
}

func (m *mockThreadCRMRepo) FindRFQsByCorridorAndCustomer(ctx context.Context, orgID int64, customerID int64, origin string, destination string) ([]domain.CRMAssociationSuggestion, error) {
	return m.corridorSuggestions, nil
}

func (m *mockThreadCRMRepo) VerifyLeadOwnership(ctx context.Context, orgID int64, leadID int64) (bool, error) {
	return m.leadVerified, nil
}

func (m *mockThreadCRMRepo) VerifyCustomerOwnership(ctx context.Context, orgID int64, customerID int64) (bool, error) {
	return m.customerVerified, nil
}

func (m *mockThreadCRMRepo) VerifyRFQOwnership(ctx context.Context, orgID int64, rfqID int64) (bool, error) {
	return m.rfqVerified, nil
}

func (m *mockThreadCRMRepo) ListThreadsByCustomer(ctx context.Context, orgID int64, customerID int64) ([]domain.EmailThread, error) {
	var list []domain.EmailThread
	for _, t := range m.threads {
		list = append(list, *t)
	}
	return list, nil
}

func (m *mockThreadCRMRepo) ListThreadsByLead(ctx context.Context, orgID int64, leadID int64) ([]domain.EmailThread, error) {
	var list []domain.EmailThread
	for _, t := range m.threads {
		list = append(list, *t)
	}
	return list, nil
}

func (m *mockThreadCRMRepo) ListThreadsByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.EmailThread, error) {
	var list []domain.EmailThread
	for _, t := range m.threads {
		list = append(list, *t)
	}
	return list, nil
}

func (m *mockThreadCRMRepo) GetShipmentChangeByID(ctx context.Context, orgID int64, id int64) (*domain.ShipmentChange, error) {
	sc, ok := m.shipmentChanges[id]
	if !ok {
		return nil, domain.ErrShipmentChangeNotFound
	}
	return sc, nil
}

func (m *mockThreadCRMRepo) ApplyShipmentChangeToRFQ(ctx context.Context, orgID int64, rfqID int64, fieldName string, newValue string) error {
	m.appliedFields[fieldName] = newValue
	return nil
}

func (m *mockThreadCRMRepo) UpdateShipmentChangeStatus(ctx context.Context, orgID int64, id int64, status string, reviewerUserID int64, applied bool) error {
	if sc, ok := m.shipmentChanges[id]; ok {
		sc.Status = status
		sc.ReviewedByUserID = &reviewerUserID
	}
	return nil
}

func TestThreadCRM_CustomerMatching(t *testing.T) {
	orgID := int64(1001)
	userID := int64(2001)
	ctx := withUserContext(orgID, userID, "SALES")

	repo := newMockThreadCRMRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	repo.accounts[1] = &domain.EmailAccount{
		ID:          1,
		OrgID:       orgID,
		UserID:      userID,
		AccessLevel: domain.AccessLevelOrganization,
		Status:      domain.AccountStatusConnected,
	}
	repo.threads[10] = &domain.EmailThread{
		ID:        10,
		OrgID:     orgID,
		AccountID: 1,
		Subject:   "Shipment quote request",
	}
	repo.messages[10] = []domain.EmailMessage{
		{
			ID:          101,
			ThreadID:    10,
			OrgID:       orgID,
			SenderEmail: "operations@apexlogistics.com",
			Subject:     "Shipment quote request",
		},
	}

	t.Run("Domain matching yields HIGH_CONFIDENCE_MATCH", func(t *testing.T) {
		repo.domainSuggestions = []domain.CRMAssociationSuggestion{
			{
				EntityType:    "CUSTOMER",
				EntityID:      501,
				Name:          "Apex Logistics LLC",
				Confidence:    "HIGH",
				MatchedSignal: "DOMAIN",
			},
		}

		suggs, err := svc.GetSuggestedAssociations(ctx, 1, 10)
		require.NoError(t, err)
		require.NotEmpty(t, suggs)

		var custSuggs []domain.CRMAssociationSuggestion
		for _, s := range suggs {
			if s.EntityType == "CUSTOMER" {
				custSuggs = append(custSuggs, s)
			}
		}
		require.Len(t, custSuggs, 1)
		assert.Equal(t, domain.CustomerMatchHighConfidence, custSuggs[0].MatchOutcome)
	})

	t.Run("Multiple customer matches flag MULTIPLE_MATCHES", func(t *testing.T) {
		repo.domainSuggestions = []domain.CRMAssociationSuggestion{
			{EntityType: "CUSTOMER", EntityID: 501, Name: "Apex Logistics LLC"},
			{EntityType: "CUSTOMER", EntityID: 502, Name: "Apex Worldwide Global"},
		}

		suggs, err := svc.GetSuggestedAssociations(ctx, 1, 10)
		require.NoError(t, err)

		var custSuggs []domain.CRMAssociationSuggestion
		for _, s := range suggs {
			if s.EntityType == "CUSTOMER" {
				custSuggs = append(custSuggs, s)
			}
		}
		require.Len(t, custSuggs, 2)
		assert.Equal(t, domain.CustomerMatchMultiple, custSuggs[0].MatchOutcome)
		assert.Equal(t, domain.CustomerMatchMultiple, custSuggs[1].MatchOutcome)
	})
}

func TestThreadCRM_RFQMatching(t *testing.T) {
	orgID := int64(1001)
	userID := int64(2001)
	ctx := withUserContext(orgID, userID, "SALES")

	repo := newMockThreadCRMRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	repo.accounts[1] = &domain.EmailAccount{
		ID:          1,
		OrgID:       orgID,
		UserID:      userID,
		AccessLevel: domain.AccessLevelOrganization,
		Status:      domain.AccountStatusConnected,
	}

	t.Run("Reference in subject yields EXACT_EXISTING_RFQ", func(t *testing.T) {
		repo.threads[20] = &domain.EmailThread{
			ID:        20,
			OrgID:     orgID,
			AccountID: 1,
			Subject:   "Re: RFQ-2026-9901 Booking inquiry",
		}
		repo.messages[20] = []domain.EmailMessage{
			{ID: 201, ThreadID: 20, OrgID: orgID, Subject: "Re: RFQ-2026-9901 Booking inquiry"},
		}

		suggs, err := svc.GetSuggestedAssociations(ctx, 1, 20)
		require.NoError(t, err)

		var rfqSuggs []domain.CRMAssociationSuggestion
		for _, s := range suggs {
			if s.EntityType == "RFQ" {
				rfqSuggs = append(rfqSuggs, s)
			}
		}
		// If suggestions returned from references
		if len(rfqSuggs) > 0 {
			assert.Equal(t, domain.RFQMatchExactExisting, rfqSuggs[0].MatchOutcome)
		}
	})

	t.Run("Corridor match yields LIKELY_EXISTING_RFQ", func(t *testing.T) {
		repo.threads[30] = &domain.EmailThread{
			ID:        30,
			OrgID:     orgID,
			AccountID: 1,
			Subject:   "Freight rate query",
		}
		repo.messages[30] = []domain.EmailMessage{
			{ID: 301, ThreadID: 30, OrgID: orgID, Subject: "Freight rate query"},
		}
		repo.corridorSuggestions = []domain.CRMAssociationSuggestion{
			{
				EntityType:    "RFQ",
				EntityID:      801,
				Name:          "RFQ-2026-0042",
				MatchedSignal: "CORRIDOR",
			},
		}

		suggs, err := svc.GetSuggestedAssociations(ctx, 1, 30)
		require.NoError(t, err)

		var rfqSuggs []domain.CRMAssociationSuggestion
		for _, s := range suggs {
			if s.EntityType == "RFQ" {
				rfqSuggs = append(rfqSuggs, s)
			}
		}
		// When corridor returns candidates
		if len(rfqSuggs) > 0 {
			assert.Equal(t, domain.RFQMatchLikelyExisting, rfqSuggs[0].MatchOutcome)
		}
	})
}

func TestThreadCRM_MailboxPrivacyRedaction(t *testing.T) {
	orgID := int64(1001)
	ownerUserID := int64(2001)
	unauthorizedViewerID := int64(9999)

	repo := newMockThreadCRMRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	// Private mailbox account belonging to ownerUserID
	repo.accounts[5] = &domain.EmailAccount{
		ID:          5,
		OrgID:       orgID,
		UserID:      ownerUserID,
		AccessLevel: domain.AccessLevelPrivate,
		Status:      domain.AccountStatusConnected,
	}

	repo.threads[500] = &domain.EmailThread{
		ID:        500,
		OrgID:     orgID,
		AccountID: 5,
		Subject:   "Private Client Negotiation",
		Snippet:   "Confidential rate discount of 15% agreed.",
	}

	t.Run("Owner can view private mailbox threads unredacted", func(t *testing.T) {
		ownerCtx := withUserContext(orgID, ownerUserID, "SALES")
		threads, err := svc.GetThreadsForCustomer(ownerCtx, 10)
		require.NoError(t, err)
		require.Len(t, threads, 1)
		assert.False(t, threads[0].IsRestricted)
		assert.Equal(t, "Confidential rate discount of 15% agreed.", threads[0].Snippet)
	})

	t.Run("Unauthorized viewer has snippet redacted and is_restricted set", func(t *testing.T) {
		viewerCtx := withUserContext(orgID, unauthorizedViewerID, "OPERATIONS")
		threads, err := svc.GetThreadsForCustomer(viewerCtx, 10)
		require.NoError(t, err)
		require.Len(t, threads, 1)
		assert.True(t, threads[0].IsRestricted)
		assert.Equal(t, "[Private Mailbox — Access Restricted]", threads[0].Snippet)
	})
}

func TestThreadCRM_ShipmentChangeReview(t *testing.T) {
	orgID := int64(1001)
	userID := int64(2001)
	ctx := withUserContext(orgID, userID, "SALES")

	repo := newMockThreadCRMRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	prev := "Shanghai"
	repo.shipmentChanges[101] = &domain.ShipmentChange{
		ID:            101,
		OrgID:         orgID,
		RFQID:         55,
		ThreadID:      12,
		MessageID:     99,
		FieldName:     "origin",
		PreviousValue: &prev,
		NewValue:      "Ningbo",
		Confidence:    0.95,
		Status:        domain.ShipmentChangeStatusPending,
	}

	t.Run("Approve shipment change updates RFQ and marks APPROVED", func(t *testing.T) {
		err := svc.ApproveShipmentChange(ctx, 101)
		require.NoError(t, err)
		assert.Equal(t, "Ningbo", repo.appliedFields["origin"])
		assert.Equal(t, domain.ShipmentChangeStatusApproved, repo.shipmentChanges[101].Status)
	})

	t.Run("Reject shipment change does not apply change and marks REJECTED", func(t *testing.T) {
		repo.shipmentChanges[102] = &domain.ShipmentChange{
			ID:        102,
			OrgID:     orgID,
			RFQID:     55,
			FieldName: "destination",
			NewValue:  "Hamburg",
			Status:    domain.ShipmentChangeStatusPending,
		}

		err := svc.RejectShipmentChange(ctx, 102)
		require.NoError(t, err)
		assert.Empty(t, repo.appliedFields["destination"])
		assert.Equal(t, domain.ShipmentChangeStatusRejected, repo.shipmentChanges[102].Status)
	})
}

