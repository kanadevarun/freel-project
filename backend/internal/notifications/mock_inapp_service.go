package notifications

import (
	"context"
	"log"
	"time"

	"github.com/freel/backend/internal/common/events"
)

type mockInAppServiceImpl struct {
	UnimplementedInAppService
	eventBus events.Bus
}

// In-memory mock store for notifications for MVP
var mockNotifications = []Notification{
	{
		ID:        1,
		OrgID:     1, // Assuming org 1
		Title:     "New Lead Created",
		Message:   "Acme Corp was added to the CRM.",
		Severity:  SeverityInformational,
		IsRead:    false,
		CreatedAt: time.Now().Add(-2 * time.Hour),
	},
	{
		ID:        2,
		OrgID:     1,
		Title:     "Pricing Agent Drafted Quote",
		Message:   "A new quote for RFQ #12 requires your approval.",
		Severity:  SeverityMedium,
		IsRead:    false,
		CreatedAt: time.Now().Add(-30 * time.Minute),
	},
}

func NewMockInAppService(eb events.Bus) Service {
	s := &mockInAppServiceImpl{
		eventBus: eb,
	}

	// Subscribe to events that generate notifications
	s.eventBus.Subscribe(events.EventRFQAssigned, func(e events.Event) {
		// Mock inserting a notification
	})

	return s
}

func (s *mockInAppServiceImpl) SendEmail(ctx context.Context, to string, subject string, body string) error {
	return nil
}
func (s *mockInAppServiceImpl) SendWhatsApp(ctx context.Context, phone string, message string) error {
	return nil
}
// MailNotConfigured reports that this service only logs email (no MAIL_PROVIDER set).
func (s *mockInAppServiceImpl) MailNotConfigured() bool { return true }

func (s *mockInAppServiceImpl) SendInviteEmail(ctx context.Context, toEmail, token, orgName string) error {
	// No mail provider is set (local development): nothing is sent, so print the link to open instead.
	log.Printf("[mail:mock] invitation to %s for %s was not emailed (no MAIL_PROVIDER). Accept it at /invite/accept?token=%s", toEmail, orgName, token)
	return nil
}

func (s *mockInAppServiceImpl) GetUnreadNotifications(ctx context.Context, orgID int32) ([]Notification, error) {
	var result []Notification
	for _, n := range mockNotifications {
		if n.OrgID == int64(orgID) && !n.IsRead {
			result = append(result, n)
		}
	}
	return result, nil
}

func (s *mockInAppServiceImpl) MarkAsRead(ctx context.Context, orgID int32, notifID int32) error {
	for i, n := range mockNotifications {
		if n.OrgID == int64(orgID) && n.ID == int64(notifID) {
			mockNotifications[i].IsRead = true
			break
		}
	}
	return nil
}
