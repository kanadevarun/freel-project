package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	commRepo "github.com/freel/backend/internal/communications/repository"
	commService "github.com/freel/backend/internal/communications/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockAITriageRepo struct {
	commRepo.Repository
	messages map[int64]*domain.EmailMessage
	insights map[int64]*domain.AIInsight
}

func newMockAITriageRepo() *mockAITriageRepo {
	return &mockAITriageRepo{
		messages: make(map[int64]*domain.EmailMessage),
		insights: make(map[int64]*domain.AIInsight),
	}
}

func (m *mockAITriageRepo) GetMessageByID(ctx context.Context, orgID int64, messageID int64) (*domain.EmailMessage, error) {
	msg, ok := m.messages[messageID]
	if !ok {
		return nil, domain.ErrMessageNotFound
	}
	return msg, nil
}

func (m *mockAITriageRepo) GetAIInsightByMessageID(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	ins, ok := m.insights[messageID]
	if !ok {
		return nil, nil
	}
	return ins, nil
}

func (m *mockAITriageRepo) ClearMessageContent(ctx context.Context, orgID int64, messageID int64) error {
	if msg, ok := m.messages[messageID]; ok {
		msg.BodyText, msg.BodyHTML, msg.BodySnippet = nil, nil, ""
	}
	return nil
}

func (m *mockAITriageRepo) UpsertAIInsight(ctx context.Context, insight *domain.AIInsight) error {
	m.insights[insight.MessageID] = insight
	return nil
}

func (m *mockAITriageRepo) GetAIInsightsByThreadID(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error) {
	var list []domain.AIInsight
	for _, ins := range m.insights {
		if ins.ThreadID == threadID {
			list = append(list, *ins)
		}
	}
	return list, nil
}

func (m *mockAITriageRepo) UpdateAIInsightReviewStatus(ctx context.Context, orgID int64, insightID int64, reviewStatus string, createdRfqID *int32) error {
	for _, ins := range m.insights {
		if ins.ID == insightID || insightID == 0 {
			ins.ReviewStatus = reviewStatus
			ins.CreatedRfqID = createdRfqID
			return nil
		}
	}
	return nil
}

func (m *mockAITriageRepo) GetEmailSettings(ctx context.Context, orgID int64) (*domain.EmailSettings, error) {
	def := domain.DefaultEmailSettings(orgID)
	return &def, nil
}

func (m *mockAITriageRepo) GetAccountByID(ctx context.Context, orgID int64, accountID int64) (*domain.EmailAccount, error) {
	return &domain.EmailAccount{
		ID:                accountID,
		OrgID:             orgID,
		ProcessingEnabled: true,
	}, nil
}

func (m *mockAITriageRepo) ListRFQAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailRFQAssociation, error) {
	return nil, nil
}

func TestAITriage_CompletePipeline(t *testing.T) {
	t.Run("Classifies RFQ email, extracts freight parameters, and detects missing fields", func(t *testing.T) {
		body := "Hello, we urgently need container freight rates for 2x40HC from Shanghai to Rotterdam under FOB terms. Cargo weight is 18 tons."
		repo := newMockAITriageRepo()
		repo.messages[1001] = &domain.EmailMessage{
			ID:          1001,
			AccountID:   1,
			ThreadID:    500,
			OrgID:       10,
			SenderName:  "Global Importer",
			SenderEmail: "importer@client.com",
			Subject:     "RFQ: Shanghai to Rotterdam 2x40HC",
			BodyText:    &body,
			ReceivedAt:  time.Now(),
		}

		svc := commService.NewAITriageService(repo, nil, nil)
		insight, err := svc.ProcessMessage(context.Background(), 10, 1001)
		require.NoError(t, err)
		require.NotNil(t, insight)

		assert.True(t, insight.IsLogisticsRelated)
		assert.Equal(t, "RFQ_REQUEST", insight.Intent)
		assert.Equal(t, domain.ProcessingStatusProcessed, insight.ProcessingStatus)
		assert.Equal(t, domain.ReviewStatusPending, insight.ReviewStatus)
		assert.Greater(t, insight.Confidence, float32(0.8))

		// Check clarification draft was generated
		assert.NotEmpty(t, insight.SuggestedClarificationDraft)
		assert.Contains(t, insight.SuggestedClarificationDraft, "LogisticsHQ Commercial Desk")
	})

	t.Run("Idempotency guard: does not reprocess already classified message", func(t *testing.T) {
		repo := newMockAITriageRepo()
		existingInsight := &domain.AIInsight{
			ID:                 555,
			OrgID:              10,
			MessageID:          1002,
			IsLogisticsRelated: true,
			Intent:             "RFQ_REQUEST",
			ProcessingStatus:   domain.ProcessingStatusProcessed,
		}
		repo.insights[1002] = existingInsight

		svc := commService.NewAITriageService(repo, nil, nil)
		insight, err := svc.ProcessMessage(context.Background(), 10, 1002)
		require.NoError(t, err)
		assert.Equal(t, int64(555), insight.ID)
	})

	t.Run("Excludes non-logistics email from freight workspace", func(t *testing.T) {
		body := "Hi team, please find the invoice for office supplies attached."
		repo := newMockAITriageRepo()
		repo.messages[1003] = &domain.EmailMessage{
			ID:          1003,
			AccountID:   1,
			ThreadID:    501,
			OrgID:       10,
			SenderName:  "Stationery Vendor",
			SenderEmail: "billing@staples.com",
			Subject:     "Office Supplies Invoice #409",
			BodyText:    &body,
			ReceivedAt:  time.Now(),
		}

		svc := commService.NewAITriageService(repo, nil, nil)
		insight, err := svc.ProcessMessage(context.Background(), 10, 1003)
		require.NoError(t, err)
		assert.False(t, insight.IsLogisticsRelated)
		assert.Equal(t, domain.ProcessingStatusExcluded, insight.ProcessingStatus)
		assert.Equal(t, domain.ReviewStatusDismissed, insight.ReviewStatus)
		assert.Nil(t, repo.messages[1003].BodyText, "content of skipped mail must not be kept")
	})

	t.Run("Only freight mail is kept: personal and newsletter mail is skipped", func(t *testing.T) {
		cases := []struct {
			subject, body string
			keep          bool
		}{
			{"RFQ: 2 x 40HC Nhava Sheva to Rotterdam", "Please quote ocean freight FOB for 2 x 40HC, cargo ready 10 Jan.", true},
			{"Quote request air freight DEL to FRA", "Need a rate for 350 kg air cargo, 3 pieces, ready next week.", true},
			{"Dinner on Saturday?", "Are you free for dinner this weekend with the family?", false},
			{"Your weekly newsletter", "Top 10 recipes and travel deals for you this week.", false},
		}
		for i, c := range cases {
			repo := newMockAITriageRepo()
			id := int64(2000 + i)
			body := c.body
			repo.messages[id] = &domain.EmailMessage{ID: id, AccountID: 1, ThreadID: 600 + id, OrgID: 10,
				SenderEmail: "someone@example.com", Subject: c.subject, BodyText: &body, ReceivedAt: time.Now()}
			insight, err := commService.NewAITriageService(repo, nil, nil).ProcessMessage(context.Background(), 10, id)
			require.NoError(t, err)
			assert.Equal(t, c.keep, insight.IsLogisticsRelated, c.subject)
			if c.keep {
				assert.NotNil(t, repo.messages[id].BodyText, c.subject)
			} else {
				assert.Equal(t, domain.ProcessingStatusExcluded, insight.ProcessingStatus, c.subject)
				assert.Nil(t, repo.messages[id].BodyText, c.subject)
			}
		}
	})
}
