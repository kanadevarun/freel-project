package outreach

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/freel/backend/internal/audit"
	"github.com/freel/backend/internal/audit/domain"
	"github.com/freel/backend/internal/outreach/spec"
	"github.com/freel/backend/internal/svcerror"
)

type BusinessLogic interface {
	CreateCampaign(ctx context.Context, req spec.CreateCampaignRequest) (*spec.Campaign, error)
	GetCampaign(ctx context.Context, orgID, id int32) (*spec.Campaign, error)
	ListCampaigns(ctx context.Context, req spec.ListCampaignsRequest) (*spec.ListCampaignsResponse, error)
	ActivateCampaign(ctx context.Context, req spec.ActivateCampaignRequest) (*spec.Campaign, error)
	PauseCampaign(ctx context.Context, req spec.PauseCampaignRequest) (*spec.Campaign, error)
	DeleteCampaign(ctx context.Context, req spec.DeleteCampaignRequest) error

	// New methods
	GetCampaignSequence(ctx context.Context, orgID, campaignID int32) ([]*spec.Sequence, error)
	AddSequenceStep(ctx context.Context, req spec.AddSequenceStepRequest) (*spec.Sequence, error)
	UpdateSequenceStep(ctx context.Context, req spec.UpdateSequenceStepRequest) (*spec.Sequence, error)
	DeleteSequenceStep(ctx context.Context, req spec.DeleteSequenceStepRequest) error
	ReorderSequence(ctx context.Context, req spec.ReorderSequenceRequest) error

	GetCampaignAudience(ctx context.Context, orgID, campaignID int32) ([]*spec.AudienceLead, error)
	AddCampaignAudience(ctx context.Context, req spec.AddCampaignAudienceRequest) error
	RemoveCampaignAudience(ctx context.Context, req spec.RemoveCampaignAudienceRequest) error

	GetOutreachAnalytics(ctx context.Context, orgID int32) (*spec.OutreachDashboardResponse, error)
	GetCampaignAnalytics(ctx context.Context, orgID, campaignID int32) (*spec.OutreachAnalyticsResponse, error)
	GetCampaignLeads(ctx context.Context, orgID, campaignID int32) ([]*spec.GeneratedLead, error)
	GetCampaignInsights(ctx context.Context, orgID, campaignID int32) ([]spec.CampaignInsight, error)
	GetConversionFunnel(ctx context.Context, orgID int32) (*spec.ConversionFunnelResponse, error)

	// Activity CRUD Methods
	CreateActivity(ctx context.Context, req *spec.CreateActivityRequest) (int64, error)
	GetActivity(ctx context.Context, orgID int32, id int64) (*spec.OutreachActivityDetail, error)
	UpdateActivity(ctx context.Context, req *spec.UpdateActivityRequest) error
	CompleteActivity(ctx context.Context, orgID int32, id int64) error
	DeleteActivity(ctx context.Context, orgID int32, id int64) error

	// Engagement & Prospects Methods
	GetCampaignRecipients(ctx context.Context, orgID, campaignID int32) ([]*spec.CampaignRecipient, error)
	GetCampaignActivity(ctx context.Context, orgID, campaignID int32) ([]*spec.CampaignActivityEvent, error)
	GetProspects(ctx context.Context, orgID int32) ([]*spec.CampaignRecipient, error)
	GetProspectEngagement(ctx context.Context, orgID int32, leadID int64) (*spec.ProspectEngagementResponse, error)
	GetLeadOutreachActivity(ctx context.Context, orgID int32, leadID int64) ([]*spec.CampaignActivityEvent, error)

	GetProspectDetail(ctx context.Context, orgID int32, leadID int64) (*spec.ProspectDetailResponse, error)
	EnrollProspect(ctx context.Context, orgID int32, campaignID int32, leadID int64) error
	UpdateProspect(ctx context.Context, req *spec.UpdateProspectRequest) error
	PauseProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error
	ResumeProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error
	StopProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error
	GetFollowUps(ctx context.Context, orgID int32, filter string) ([]*spec.OutreachActivityDetail, error)
	CancelFollowUp(ctx context.Context, orgID int32, id int64) error
	RescheduleFollowUp(ctx context.Context, req *spec.RescheduleFollowUpRequest) error
}

type businessLogic struct {
	dl Datalayer
}

func NewBusinessLogic(dl Datalayer) BusinessLogic {
	return &businessLogic{dl: dl}
}

func (b *businessLogic) CreateCampaign(ctx context.Context, req spec.CreateCampaignRequest) (*spec.Campaign, error) {
	if strings.TrimSpace(req.Name) == "" {
		return nil, invalid("Give the campaign a name.")
	}

	c := &spec.Campaign{
		OrgID:  req.OrgID,
		Name:   strings.TrimSpace(req.Name),
		Status: spec.CampaignStatusDraft,
	}

	if err := b.dl.CreateCampaign(ctx, c); err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	// The New Campaign form asks for the first email; it used to be dropped.
	if strings.TrimSpace(req.Subject) != "" || strings.TrimSpace(req.Body) != "" {
		step := &spec.Sequence{CampaignID: c.ID, Channel: "EMAIL", Name: "First email",
			Subject: strings.TrimSpace(req.Subject), Body: strings.TrimSpace(req.Body), Template: strings.TrimSpace(req.Body)}
		if err := b.dl.AddSequenceStep(ctx, step); err != nil {
			return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
		}
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        int64(c.OrgID),
		Action:       domain.ActionCreate,
		Module:       domain.ModuleOutreach,
		ResourceType: "CAMPAIGN",
		ResourceID:   fmt.Sprintf("%d", c.ID),
		ResourceName: c.Name,
		Description:  fmt.Sprintf("Created outreach campaign %s", c.Name),
		Result:       domain.ResultSuccess,
	})

	return c, nil
}

func (b *businessLogic) GetCampaign(ctx context.Context, orgID, id int32) (*spec.Campaign, error) {
	c, err := b.dl.GetCampaignByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return c, nil
}

func (b *businessLogic) ListCampaigns(ctx context.Context, req spec.ListCampaignsRequest) (*spec.ListCampaignsResponse, error) {
	if req.Limit <= 0 {
		req.Limit = 50
	}
	if req.Offset < 0 {
		req.Offset = 0
	}

	campaigns, total, err := b.dl.ListCampaigns(ctx, req.OrgID, req.Limit, req.Offset)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	if campaigns == nil {
		campaigns = []*spec.Campaign{}
	}
	return &spec.ListCampaignsResponse{Data: campaigns, TotalCount: total}, nil
}

func (b *businessLogic) ActivateCampaign(ctx context.Context, req spec.ActivateCampaignRequest) (*spec.Campaign, error) {
	c, err := b.dl.GetCampaignByID(ctx, req.OrgID, req.ID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	if c.Status != spec.CampaignStatusDraft && c.Status != spec.CampaignStatusPaused {
		return nil, invalid("Only draft or paused campaigns can be launched.")
	}
	// A campaign with nothing to send, or nobody to send it to, used to
	// launch anyway and then sit "Active" doing nothing.
	steps, err := b.dl.GetCampaignSequence(ctx, req.OrgID, req.ID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	if len(steps) == 0 {
		return nil, invalid("Add at least one step to the campaign before launching it.")
	}
	audience, err := b.dl.GetCampaignAudience(ctx, req.OrgID, req.ID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	if len(audience) == 0 {
		return nil, invalid("Add at least one lead to the campaign before launching it.")
	}

	c.Status = spec.CampaignStatusActive
	if err := b.dl.UpdateCampaign(ctx, c); err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        int64(c.OrgID),
		Action:       domain.ActionEnable,
		Module:       domain.ModuleOutreach,
		ResourceType: "CAMPAIGN",
		ResourceID:   fmt.Sprintf("%d", c.ID),
		ResourceName: c.Name,
		Description:  fmt.Sprintf("Activated outreach campaign %s", c.Name),
		Result:       domain.ResultSuccess,
	})

	return c, nil
}

func (b *businessLogic) PauseCampaign(ctx context.Context, req spec.PauseCampaignRequest) (*spec.Campaign, error) {
	c, err := b.dl.GetCampaignByID(ctx, req.OrgID, req.ID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	if c.Status != spec.CampaignStatusActive {
		return nil, invalid("Only running campaigns can be paused.")
	}

	c.Status = spec.CampaignStatusPaused
	if err := b.dl.UpdateCampaign(ctx, c); err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        int64(c.OrgID),
		Action:       domain.ActionDisable,
		Module:       domain.ModuleOutreach,
		ResourceType: "CAMPAIGN",
		ResourceID:   fmt.Sprintf("%d", c.ID),
		ResourceName: c.Name,
		Description:  fmt.Sprintf("Paused outreach campaign %s", c.Name),
		Result:       domain.ResultSuccess,
	})

	return c, nil
}

func (b *businessLogic) DeleteCampaign(ctx context.Context, req spec.DeleteCampaignRequest) error {
	err := b.dl.DeleteCampaign(ctx, req.OrgID, req.ID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}

	_, _ = audit.Record(ctx, domain.CreateAuditLogParams{
		OrgID:        int64(req.OrgID),
		Action:       domain.ActionDelete,
		Module:       domain.ModuleOutreach,
		ResourceType: "CAMPAIGN",
		ResourceID:   fmt.Sprintf("%d", req.ID),
		Description:  fmt.Sprintf("Deleted campaign #%d", req.ID),
		Result:       domain.ResultSuccess,
	})

	return nil
}

// ownCampaign returns "not found" unless the campaign belongs to the company.
// Sequence steps have no company column, so every step change checks the
// campaign first; before, any company could edit another's steps by id.
func (b *businessLogic) ownCampaign(ctx context.Context, orgID, campaignID int32) (*spec.Campaign, error) {
	c, err := b.dl.GetCampaignByID(ctx, orgID, campaignID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && c == nil) {
		return nil, &svcerror.ServiceError{Code: svcerror.ErrResourceNotFound, Message: "Campaign not found."}
	}
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return c, nil
}

func (b *businessLogic) GetCampaignSequence(ctx context.Context, orgID, campaignID int32) ([]*spec.Sequence, error) {
	if _, err := b.ownCampaign(ctx, orgID, campaignID); err != nil {
		return nil, err
	}
	steps, err := b.dl.GetCampaignSequence(ctx, orgID, campaignID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return steps, nil
}

func (b *businessLogic) AddSequenceStep(ctx context.Context, req spec.AddSequenceStepRequest) (*spec.Sequence, error) {
	if _, err := b.ownCampaign(ctx, req.OrgID, req.CampaignID); err != nil {
		return nil, err
	}
	if strings.TrimSpace(req.Subject) == "" && strings.TrimSpace(req.Body) == "" {
		return nil, invalid("Add a subject or message for this step.")
	}
	if req.DelayDays < 0 {
		return nil, invalid("Wait days can't be negative.")
	}
	s := &spec.Sequence{
		CampaignID: req.CampaignID,
		Channel:    req.Channel,
		Name:       req.Name,
		Subject:    req.Subject,
		Body:       req.Body,
		Template:   req.Body,
		DelayDays:  req.DelayDays,
	}
	if s.Channel == "" {
		s.Channel = "EMAIL"
	}
	err := b.dl.AddSequenceStep(ctx, s)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return s, nil
}

func (b *businessLogic) UpdateSequenceStep(ctx context.Context, req spec.UpdateSequenceStepRequest) (*spec.Sequence, error) {
	if _, err := b.ownCampaign(ctx, req.OrgID, req.CampaignID); err != nil {
		return nil, err
	}
	if req.DelayDays < 0 {
		return nil, invalid("Wait days can't be negative.")
	}
	s := &spec.Sequence{
		ID:         req.StepID,
		CampaignID: req.CampaignID,
		Channel:    req.Channel,
		Name:       req.Name,
		Subject:    req.Subject,
		Body:       req.Body,
		Template:   req.Body,
		DelayDays:  req.DelayDays,
	}
	err := b.dl.UpdateSequenceStep(ctx, s)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return s, nil
}

func (b *businessLogic) DeleteSequenceStep(ctx context.Context, req spec.DeleteSequenceStepRequest) error {
	if _, err := b.ownCampaign(ctx, req.OrgID, req.CampaignID); err != nil {
		return err
	}
	err := b.dl.DeleteSequenceStep(ctx, req.CampaignID, req.StepID)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) ReorderSequence(ctx context.Context, req spec.ReorderSequenceRequest) error {
	if _, err := b.ownCampaign(ctx, req.OrgID, req.CampaignID); err != nil {
		return err
	}
	err := b.dl.ReorderSequence(ctx, req.CampaignID, req.StepIDs)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) GetCampaignAudience(ctx context.Context, orgID, campaignID int32) ([]*spec.AudienceLead, error) {
	leads, err := b.dl.GetCampaignAudience(ctx, orgID, campaignID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return leads, nil
}

func (b *businessLogic) AddCampaignAudience(ctx context.Context, req spec.AddCampaignAudienceRequest) error {
	if len(req.LeadIDs) == 0 {
		return invalid("Choose at least one lead to add.")
	}
	// Only the company's own leads are added; say so instead of a silent "success".
	for _, id := range req.LeadIDs {
		ok, err := b.dl.RecordInOrg(ctx, "leads", int64(id), req.OrgID)
		if err != nil {
			return svcerror.WrapServiceError(svcerror.ErrInternal, err)
		}
		if !ok {
			return invalid("One of those leads was not found in your company.")
		}
	}
	err := b.dl.AddCampaignAudience(ctx, req.OrgID, req.CampaignID, req.LeadIDs)
	if errors.Is(err, sql.ErrNoRows) {
		return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) RemoveCampaignAudience(ctx context.Context, req spec.RemoveCampaignAudienceRequest) error {
	err := b.dl.RemoveCampaignAudience(ctx, req.OrgID, req.CampaignID, req.LeadID)
	if errors.Is(err, sql.ErrNoRows) {
		return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) GetOutreachAnalytics(ctx context.Context, orgID int32) (*spec.OutreachDashboardResponse, error) {
	res, err := b.dl.GetOutreachAnalytics(ctx, orgID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return res, nil
}

func (b *businessLogic) GetCampaignAnalytics(ctx context.Context, orgID, campaignID int32) (*spec.OutreachAnalyticsResponse, error) {
	res, err := b.dl.GetCampaignAnalytics(ctx, orgID, campaignID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return res, nil
}

func (b *businessLogic) GetCampaignLeads(ctx context.Context, orgID, campaignID int32) ([]*spec.GeneratedLead, error) {
	leads, err := b.dl.GetCampaignLeads(ctx, orgID, campaignID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return leads, nil
}

func (b *businessLogic) GetCampaignInsights(ctx context.Context, orgID, campaignID int32) ([]spec.CampaignInsight, error) {
	insights, err := b.dl.GetCampaignInsights(ctx, orgID, campaignID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return insights, nil
}

func (b *businessLogic) GetConversionFunnel(ctx context.Context, orgID int32) (*spec.ConversionFunnelResponse, error) {
	funnel, err := b.dl.GetConversionFunnel(ctx, orgID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return funnel, nil
}

// invalid is a 400 with a plain message the person can act on.
func invalid(msg string) error {
	return &svcerror.ServiceError{Code: svcerror.ErrInvalidArgument, Message: msg}
}

var (
	activityTypes    = map[string]bool{"EMAIL": true, "CALL": true, "FOLLOW_UP": true, "MEETING": true, "OTHER": true}
	activityStatuses = map[string]bool{"PENDING": true, "IN_PROGRESS": true, "COMPLETED": true}
	priorities       = map[string]bool{"LOW": true, "MEDIUM": true, "HIGH": true}
)

// cleanActivity checks and normalises an activity before it is saved.
// It used to accept anything, so an empty request saved a blank activity.
func (b *businessLogic) cleanActivity(ctx context.Context, orgID int32, typ, subject, status, priority *string, leadID, customerID *int64) error {
	*typ = strings.ToUpper(strings.TrimSpace(*typ))
	*subject = strings.TrimSpace(*subject)
	*status = strings.ToUpper(strings.TrimSpace(*status))
	*priority = strings.ToUpper(strings.TrimSpace(*priority))
	if *status == "" {
		*status = "PENDING"
	}
	if *priority == "" {
		*priority = "MEDIUM"
	}
	switch {
	case !activityTypes[*typ]:
		return invalid("Choose what kind of activity this is (email, call, follow-up, meeting or other).")
	case *subject == "":
		return invalid("Add a subject for the activity.")
	case !activityStatuses[*status]:
		return invalid("Status must be pending, in progress or completed.")
	case !priorities[*priority]:
		return invalid("Priority must be low, medium or high.")
	}
	for table, id := range map[string]*int64{"leads": leadID, "customers": customerID} {
		if id == nil || *id <= 0 {
			continue
		}
		ok, err := b.dl.RecordInOrg(ctx, table, *id, orgID)
		if err != nil {
			return svcerror.WrapServiceError(svcerror.ErrInternal, err)
		}
		if !ok {
			return invalid("That lead or customer was not found in your company.")
		}
	}
	return nil
}

func (b *businessLogic) CreateActivity(ctx context.Context, req *spec.CreateActivityRequest) (int64, error) {
	if err := b.cleanActivity(ctx, req.OrgID, &req.ActivityType, &req.Subject, &req.Status, &req.Priority, req.LeadID, req.CustomerID); err != nil {
		return 0, err
	}
	id, err := b.dl.CreateActivity(ctx, req)
	if err != nil {
		return 0, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return id, nil
}

func (b *businessLogic) GetActivity(ctx context.Context, orgID int32, id int64) (*spec.OutreachActivityDetail, error) {
	act, err := b.dl.GetActivity(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return act, nil
}

func (b *businessLogic) UpdateActivity(ctx context.Context, req *spec.UpdateActivityRequest) error {
	if err := b.cleanActivity(ctx, req.OrgID, &req.ActivityType, &req.Subject, &req.Status, &req.Priority, req.LeadID, req.CustomerID); err != nil {
		return err
	}
	err := b.dl.UpdateActivity(ctx, req)
	if errors.Is(err, sql.ErrNoRows) {
		return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) CompleteActivity(ctx context.Context, orgID int32, id int64) error {
	err := b.dl.CompleteActivity(ctx, orgID, id)
	if errors.Is(err, sql.ErrNoRows) {
		return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) DeleteActivity(ctx context.Context, orgID int32, id int64) error {
	err := b.dl.DeleteActivity(ctx, orgID, id)
	if errors.Is(err, sql.ErrNoRows) {
		return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
	}
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) GetCampaignRecipients(ctx context.Context, orgID, campaignID int32) ([]*spec.CampaignRecipient, error) {
	recipients, err := b.dl.GetCampaignRecipients(ctx, orgID, campaignID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return recipients, nil
}

func (b *businessLogic) GetCampaignActivity(ctx context.Context, orgID, campaignID int32) ([]*spec.CampaignActivityEvent, error) {
	events, err := b.dl.GetCampaignActivity(ctx, orgID, campaignID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return events, nil
}

func (b *businessLogic) GetProspects(ctx context.Context, orgID int32) ([]*spec.CampaignRecipient, error) {
	prospects, err := b.dl.GetProspects(ctx, orgID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return prospects, nil
}

func (b *businessLogic) GetProspectEngagement(ctx context.Context, orgID int32, leadID int64) (*spec.ProspectEngagementResponse, error) {
	resp, err := b.dl.GetProspectEngagement(ctx, orgID, leadID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return resp, nil
}

func (b *businessLogic) GetLeadOutreachActivity(ctx context.Context, orgID int32, leadID int64) ([]*spec.CampaignActivityEvent, error) {
	timeline, err := b.dl.GetLeadOutreachActivity(ctx, orgID, leadID)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return timeline, nil
}

func (b *businessLogic) GetProspectDetail(ctx context.Context, orgID int32, leadID int64) (*spec.ProspectDetailResponse, error) {
	detail, err := b.dl.GetProspectDetail(ctx, orgID, leadID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return detail, nil
}

func (b *businessLogic) EnrollProspect(ctx context.Context, orgID int32, campaignID int32, leadID int64) error {
	err := b.dl.EnrollProspect(ctx, orgID, campaignID, leadID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return svcerror.WrapServiceError(svcerror.ErrResourceNotFound, err)
		}
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) UpdateProspect(ctx context.Context, req *spec.UpdateProspectRequest) error {
	err := b.dl.UpdateProspect(ctx, req)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) PauseProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error {
	err := b.dl.PauseProspect(ctx, orgID, leadID, campaignID)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) ResumeProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error {
	err := b.dl.ResumeProspect(ctx, orgID, leadID, campaignID)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) StopProspect(ctx context.Context, orgID int32, leadID int64, campaignID int32) error {
	err := b.dl.StopProspect(ctx, orgID, leadID, campaignID)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) GetFollowUps(ctx context.Context, orgID int32, filter string) ([]*spec.OutreachActivityDetail, error) {
	activities, err := b.dl.GetFollowUps(ctx, orgID, filter)
	if err != nil {
		return nil, svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return activities, nil
}

func (b *businessLogic) CancelFollowUp(ctx context.Context, orgID int32, id int64) error {
	err := b.dl.CancelFollowUp(ctx, orgID, id)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}

func (b *businessLogic) RescheduleFollowUp(ctx context.Context, req *spec.RescheduleFollowUpRequest) error {
	err := b.dl.RescheduleFollowUp(ctx, req)
	if err != nil {
		return svcerror.WrapServiceError(svcerror.ErrInternal, err)
	}
	return nil
}
