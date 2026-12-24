package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
	"github.com/jmoiron/sqlx"
)

var (
	ErrNotFound       = errors.New("carrier integration record not found")
	ErrDuplicateEntry = errors.New("carrier integration already exists for this organization and environment")
)

type CarrierRepository interface {
	// Providers
	ListProviders(ctx context.Context) ([]domain.CarrierProvider, error)
	GetProviderByCode(ctx context.Context, code string) (*domain.CarrierProvider, error)
	GetProviderBySCAC(ctx context.Context, scac string) (*domain.CarrierProvider, error)

	// Tenant Integrations
	ListIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegration, error)
	GetIntegrationByID(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegration, error)
	GetIntegrationBySCAC(ctx context.Context, orgID int64, scac string, env domain.Environment) (*domain.CarrierIntegration, error)
	CreateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error
	UpdateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error
	DeleteIntegration(ctx context.Context, orgID int64, id int64) error
	UpdateStatus(ctx context.Context, orgID int64, id int64, status domain.ConnectionStatus, lastError *string) error
	UpdateSyncMetadata(ctx context.Context, orgID int64, id int64, syncStatus string, success bool, lastErr *string) error

	// Audit Logging
	RecordAuditLog(ctx context.Context, orgID int64, userID *int64, action string, resourceID int64, details map[string]interface{}) error

	// Sync Jobs & History (Task 6)
	CreateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error
	UpdateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error
	GetSyncJobByID(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJob, error)
	GetRunningSyncJob(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationSyncJob, error)
	ListSyncJobs(ctx context.Context, orgID int64, filter domain.SyncHistoryFilter) ([]domain.IntegrationSyncJob, int, error)

	// Webhook Ingestion & Idempotency (Task 6)
	CreateWebhookEvent(ctx context.Context, evt *domain.CarrierWebhookEvent) error
	GetWebhookEventByFingerprint(ctx context.Context, orgID int64, fingerprint string) (*domain.CarrierWebhookEvent, error)
	UpdateWebhookEventStatus(ctx context.Context, orgID int64, eventID int64, status domain.WebhookEventStatus, errMsg *string) error
	ListWebhookEvents(ctx context.Context, orgID int64, integrationID *int64, limit int) ([]domain.CarrierWebhookEvent, error)

	// JIT Timestamp Submissions & Duplicate Protection (Task 3)
	CreateJitSubmission(ctx context.Context, sub *domain.JitTimestampSubmissionRecord) error
	GetJitSubmissionByFingerprint(ctx context.Context, orgID int64, fingerprint string, since time.Time) (*domain.JitTimestampSubmissionRecord, error)
	GetJitSubmissionByID(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error)
	ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error)
	UpdateJitSubmissionStatus(ctx context.Context, orgID int64, id int64, status string, providerStatusCode *int, responseJSON []byte, errMsg *string) error

	// MSC Contract Rates (Task 3)
	SaveContractRateOffer(ctx context.Context, record *domain.MscContractRateRecord, charges []domain.MscContractRateChargeRecord) error
	GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error)
	GetContractRateOfferByReference(ctx context.Context, orgID int64, offerReference string, version *int) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error)
	ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error)
	ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error)

	// Carrier Referential Master Data (Task 3)
	UpsertEquipmentActivities(ctx context.Context, carrierCode string, activities []domain.EquipmentActivityCode) error
	ListEquipmentActivities(ctx context.Context, carrierCode string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error)
	GetEquipmentActivity(ctx context.Context, carrierCode string, activityCode string) (*domain.ReferentialActivityRecord, error)

	UpsertVessels(ctx context.Context, carrierCode string, vessels []domain.Vessel) error
	ListVessels(ctx context.Context, carrierCode string, filter domain.VesselSearchFilter) ([]domain.ReferentialVesselRecord, int, error)
	GetVesselByIMO(ctx context.Context, carrierCode string, imoNumber string) (*domain.ReferentialVesselRecord, error)
	GetVesselByName(ctx context.Context, carrierCode string, vesselName string) (*domain.ReferentialVesselRecord, error)
	GetVesselByCallSign(ctx context.Context, carrierCode string, callSign string) (*domain.ReferentialVesselRecord, error)

	UpsertUNLocationCodes(ctx context.Context, carrierCode string, unLocodes []domain.UNLocationCode) error
	ListUNLocationCodes(ctx context.Context, carrierCode string, filter domain.UNLocationFilter) ([]domain.ReferentialUNLocationRecord, int, error)
	GetUNLocationCode(ctx context.Context, carrierCode string, unLocode string) (*domain.ReferentialUNLocationRecord, error)

	UpsertHarmonizedSystemCodes(ctx context.Context, carrierCode string, hsCodes []domain.HarmonizedSystemCode) error
	ListHarmonizedSystemCodes(ctx context.Context, carrierCode string, filter domain.HSCodeFilter) ([]domain.ReferentialHSCodeRecord, int, error)
	GetHarmonizedSystemCode(ctx context.Context, carrierCode string, hsCode string) (*domain.ReferentialHSCodeRecord, error)

	GetReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string) (*domain.ReferentialSyncMetadataRecord, error)
	ListReferentialSyncMetadata(ctx context.Context, carrierCode string) ([]domain.ReferentialSyncMetadataRecord, error)
	UpdateReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string, status string, count int, err *string) error

	// Carrier API Consumption (Task 3)
	SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error
	GetConsumptionSnapshot(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource, period domain.ConsumptionPeriod, startDate, endDate *string) (*domain.ConsumptionSnapshotRecord, error)
	ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error)
	ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error)
	UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error
	GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error)
	ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error)

	// Commercial Schedules Persistence & Synchronization (Task 4)
	SavePointToPointRoutes(ctx context.Context, record *domain.CarrierPointToPointRouteRecord) error
	GetPointToPointRoutes(ctx context.Context, orgID int64, carrierCode, placeOfReceipt, placeOfDelivery string) (*domain.CarrierPointToPointRouteRecord, error)
	ListPointToPointRoutes(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPointToPointRouteRecord, int, error)

	SavePortSchedules(ctx context.Context, record *domain.CarrierPortScheduleRecord) error
	GetPortSchedules(ctx context.Context, orgID int64, carrierCode, unLocode, date string) (*domain.CarrierPortScheduleRecord, error)
	ListPortSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPortScheduleRecord, int, error)

	SaveVesselSchedules(ctx context.Context, record *domain.CarrierVesselScheduleRecord) error
	GetVesselSchedules(ctx context.Context, orgID int64, carrierCode, searchQueryKey string) (*domain.CarrierVesselScheduleRecord, error)
	ListVesselSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierVesselScheduleRecord, int, error)

	UpdateScheduleSyncMetadata(ctx context.Context, meta *domain.CarrierScheduleSyncMetadata) error
	GetScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode, scheduleType string) (*domain.CarrierScheduleSyncMetadata, error)
	ListScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string) ([]domain.CarrierScheduleSyncMetadata, error)

	// ONE Contract Rates Persistence (Task 4)
	SaveOneContractRates(ctx context.Context, records []domain.OneContractRateFullRecord) error
	GetOneContractRateByID(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error)
	GetOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error)
	ListOneContractRates(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error)
	DeleteOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) error
}

type mysqlRepository struct {
	db *sqlx.DB
}

func NewCarrierRepository(db *sqlx.DB) CarrierRepository {
	return &mysqlRepository{db: db}
}

func (r *mysqlRepository) ListProviders(ctx context.Context) ([]domain.CarrierProvider, error) {
	query := `
		SELECT 
			id, code, name, scac, modes, adapter_key, is_active, 
			supported_capabilities, description, documentation_url, logo_url, 
			created_at, updated_at
		FROM carrier_providers
		WHERE is_active = TRUE
		ORDER BY name ASC
	`
	var providers []domain.CarrierProvider
	if err := r.db.SelectContext(ctx, &providers, query); err != nil {
		return nil, fmt.Errorf("failed to list carrier providers: %w", err)
	}

	for i := range providers {
		providers[i].UnmarshalDBFields()
	}
	return providers, nil
}

func (r *mysqlRepository) GetProviderByCode(ctx context.Context, code string) (*domain.CarrierProvider, error) {
	query := `
		SELECT 
			id, code, name, scac, modes, adapter_key, is_active, 
			supported_capabilities, description, documentation_url, logo_url, 
			created_at, updated_at
		FROM carrier_providers
		WHERE code = ? LIMIT 1
	`
	var provider domain.CarrierProvider
	if err := r.db.GetContext(ctx, &provider, query, code); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get carrier provider by code %s: %w", code, err)
	}
	provider.UnmarshalDBFields()
	return &provider, nil
}

func (r *mysqlRepository) GetProviderBySCAC(ctx context.Context, scac string) (*domain.CarrierProvider, error) {
	query := `
		SELECT 
			id, code, name, scac, modes, adapter_key, is_active, 
			supported_capabilities, description, documentation_url, logo_url, 
			created_at, updated_at
		FROM carrier_providers
		WHERE scac = ? LIMIT 1
	`
	var provider domain.CarrierProvider
	if err := r.db.GetContext(ctx, &provider, query, scac); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get carrier provider by scac %s: %w", scac, err)
	}
	provider.UnmarshalDBFields()
	return &provider, nil
}

// Each query joins exactly one carrier_providers row (the linked one, else the
// first with the same SCAC). The old "id OR scac" join matched two rows when a
// carrier had more than one provider entry, listing every connection twice.
func (r *mysqlRepository) ListIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegration, error) {
	query := `
		SELECT 
			ci.id, ci.org_id, ci.carrier_provider_id, ci.carrier_scac, 
			COALESCE(ci.carrier_name, cp.name, ci.carrier_scac) AS carrier_name,
			COALESCE(ci.connection_method, 'API') AS connection_method,
			COALESCE(ci.environment, 'PRODUCTION') AS environment,
			COALESCE(ci.connection_status, 'DISCONNECTED') AS connection_status,
			COALESCE(ci.is_active, 1) AS is_active,
			ci.credentials_json, ci.encrypted_credentials, ci.credential_mask,
			ci.capabilities, ci.config_options, ci.sync_status,
			ci.last_synced_at, ci.last_success_at, ci.last_failure_at, ci.last_error,
			COALESCE(ci.failed_attempts, 0) AS failed_attempts,
			ci.error_details, ci.next_retry_time,
			ci.created_at, ci.updated_at
		FROM carrier_integrations ci
		LEFT JOIN carrier_providers cp ON cp.id = COALESCE(ci.carrier_provider_id,
			(SELECT MIN(cp2.id) FROM carrier_providers cp2 WHERE cp2.scac = ci.carrier_scac))
		WHERE ci.org_id = ?
		ORDER BY ci.created_at DESC
	`
	var list []domain.CarrierIntegration
	if err := r.db.SelectContext(ctx, &list, query, orgID); err != nil {
		return nil, fmt.Errorf("failed to list carrier integrations for org %d: %w", orgID, err)
	}

	for i := range list {
		list[i].UnmarshalRuntimeFields()
	}
	return list, nil
}

func (r *mysqlRepository) GetIntegrationByID(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegration, error) {
	query := `
		SELECT 
			ci.id, ci.org_id, ci.carrier_provider_id, ci.carrier_scac, 
			COALESCE(ci.carrier_name, cp.name, ci.carrier_scac) AS carrier_name,
			COALESCE(ci.connection_method, 'API') AS connection_method,
			COALESCE(ci.environment, 'PRODUCTION') AS environment,
			COALESCE(ci.connection_status, 'DISCONNECTED') AS connection_status,
			COALESCE(ci.is_active, 1) AS is_active,
			ci.credentials_json, ci.encrypted_credentials, ci.credential_mask,
			ci.capabilities, ci.config_options, ci.sync_status,
			ci.last_synced_at, ci.last_success_at, ci.last_failure_at, ci.last_error,
			COALESCE(ci.failed_attempts, 0) AS failed_attempts,
			ci.error_details, ci.next_retry_time,
			ci.created_at, ci.updated_at
		FROM carrier_integrations ci
		LEFT JOIN carrier_providers cp ON cp.id = COALESCE(ci.carrier_provider_id,
			(SELECT MIN(cp2.id) FROM carrier_providers cp2 WHERE cp2.scac = ci.carrier_scac))
		WHERE ci.org_id = ? AND ci.id = ? LIMIT 1
	`
	var ci domain.CarrierIntegration
	if err := r.db.GetContext(ctx, &ci, query, orgID, id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get carrier integration %d: %w", id, err)
	}
	ci.UnmarshalRuntimeFields()
	return &ci, nil
}

func (r *mysqlRepository) GetIntegrationBySCAC(ctx context.Context, orgID int64, scac string, env domain.Environment) (*domain.CarrierIntegration, error) {
	query := `
		SELECT 
			ci.id, ci.org_id, ci.carrier_provider_id, ci.carrier_scac, 
			COALESCE(ci.carrier_name, cp.name, ci.carrier_scac) AS carrier_name,
			COALESCE(ci.connection_method, 'API') AS connection_method,
			COALESCE(ci.environment, 'PRODUCTION') AS environment,
			COALESCE(ci.connection_status, 'DISCONNECTED') AS connection_status,
			COALESCE(ci.is_active, 1) AS is_active,
			ci.credentials_json, ci.encrypted_credentials, ci.credential_mask,
			ci.capabilities, ci.config_options, ci.sync_status,
			ci.last_synced_at, ci.last_success_at, ci.last_failure_at, ci.last_error,
			COALESCE(ci.failed_attempts, 0) AS failed_attempts,
			ci.error_details, ci.next_retry_time,
			ci.created_at, ci.updated_at
		FROM carrier_integrations ci
		LEFT JOIN carrier_providers cp ON cp.id = COALESCE(ci.carrier_provider_id,
			(SELECT MIN(cp2.id) FROM carrier_providers cp2 WHERE cp2.scac = ci.carrier_scac))
		WHERE ci.org_id = ? AND ci.carrier_scac = ? AND ci.environment = ? LIMIT 1
	`
	var ci domain.CarrierIntegration
	if err := r.db.GetContext(ctx, &ci, query, orgID, scac, env); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get carrier integration for scac %s: %w", scac, err)
	}
	ci.UnmarshalRuntimeFields()
	return &ci, nil
}

func (r *mysqlRepository) CreateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error {
	query := `
		INSERT INTO carrier_integrations (
			org_id, carrier_provider_id, carrier_scac, carrier_name,
			connection_method, environment, connection_status, is_active,
			credentials_json, encrypted_credentials, credential_mask,
			capabilities, config_options, sync_status
		) VALUES (
			:org_id, :carrier_provider_id, :carrier_scac, :carrier_name,
			:connection_method, :environment, :connection_status, :is_active,
			:credentials_json, :encrypted_credentials, :credential_mask,
			:capabilities, :config_options, :sync_status
		)
	`
	res, err := r.db.NamedExecContext(ctx, query, ci)
	if err != nil {
		return fmt.Errorf("failed to insert carrier integration: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		ci.ID = id
	}
	return nil
}

func (r *mysqlRepository) UpdateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error {
	query := `
		UPDATE carrier_integrations SET
			carrier_provider_id = :carrier_provider_id,
			carrier_name = :carrier_name,
			connection_method = :connection_method,
			environment = :environment,
			connection_status = :connection_status,
			is_active = :is_active,
			credentials_json = :credentials_json,
			encrypted_credentials = :encrypted_credentials,
			credential_mask = :credential_mask,
			capabilities = :capabilities,
			config_options = :config_options,
			last_error = :last_error,
			updated_at = NOW()
		WHERE id = :id AND org_id = :org_id
	`
	_, err := r.db.NamedExecContext(ctx, query, ci)
	if err != nil {
		return fmt.Errorf("failed to update carrier integration %d: %w", ci.ID, err)
	}
	return nil
}

func (r *mysqlRepository) DeleteIntegration(ctx context.Context, orgID int64, id int64) error {
	query := `DELETE FROM carrier_integrations WHERE id = ? AND org_id = ?`
	res, err := r.db.ExecContext(ctx, query, id, orgID)
	if err != nil {
		return fmt.Errorf("failed to delete carrier integration %d: %w", id, err)
	}
	rowsAffected, _ := res.RowsAffected()
	if rowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *mysqlRepository) UpdateStatus(ctx context.Context, orgID int64, id int64, status domain.ConnectionStatus, lastError *string) error {
	query := `
		UPDATE carrier_integrations SET
			connection_status = ?,
			last_error = ?,
			updated_at = NOW()
		WHERE id = ? AND org_id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, lastError, id, orgID)
	if err != nil {
		return fmt.Errorf("failed to update carrier integration status %d: %w", id, err)
	}
	return nil
}

func (r *mysqlRepository) UpdateSyncMetadata(ctx context.Context, orgID int64, id int64, syncStatus string, success bool, lastErr *string) error {
	var query string
	if success {
		query = `
			UPDATE carrier_integrations SET
				sync_status = ?,
				last_synced_at = NOW(),
				last_success_at = NOW(),
				failed_attempts = 0,
				error_details = NULL,
				connection_status = 'CONNECTED',
				last_error = NULL,
				updated_at = NOW()
			WHERE id = ? AND org_id = ?
		`
		_, err := r.db.ExecContext(ctx, query, syncStatus, id, orgID)
		return err
	}

	query = `
		UPDATE carrier_integrations SET
			sync_status = ?,
			last_synced_at = NOW(),
			last_failure_at = NOW(),
			failed_attempts = failed_attempts + 1,
			error_details = ?,
			last_error = ?,
			connection_status = 'ERROR',
			updated_at = NOW()
		WHERE id = ? AND org_id = ?
	`
	_, err := r.db.ExecContext(ctx, query, syncStatus, lastErr, lastErr, id, orgID)
	return err
}

func (r *mysqlRepository) RecordAuditLog(ctx context.Context, orgID int64, userID *int64, action string, resourceID int64, details map[string]interface{}) error {
	detailsJSON := "{}"
	if details != nil {
		if b, err := json.Marshal(details); err == nil {
			detailsJSON = string(b)
		}
	}

	desc := fmt.Sprintf("Carrier integration action %s", action)
	if carrierName, ok := details["carrier_name"].(string); ok && carrierName != "" {
		desc = fmt.Sprintf("Carrier integration action %s for %s", action, carrierName)
	} else if carrierSCAC, ok := details["carrier_scac"].(string); ok && carrierSCAC != "" {
		desc = fmt.Sprintf("Carrier integration action %s for %s", action, carrierSCAC)
	}

	query := `
		INSERT INTO audit_logs (org_id, user_id, action, module, resource_type, resource_id, description, result, details, created_at)
		VALUES (?, ?, ?, 'CARRIER_INTEGRATIONS', 'CARRIER_INTEGRATION', ?, ?, 'SUCCESS', ?, NOW())
	`
	_, err := r.db.ExecContext(ctx, query, orgID, userID, action, fmt.Sprintf("%d", resourceID), desc, detailsJSON)
	return err
}

// ── Sync Jobs & History (Task 6) ─────────────────────────────────────────────

func (r *mysqlRepository) CreateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error {
	query := `
		INSERT INTO carrier_sync_jobs (
			org_id, carrier_integration_id, operation, status, started_at,
			records_processed, records_created, records_updated, records_failed,
			error_code, error_message, correlation_id, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
	`
	res, err := r.db.ExecContext(ctx, query,
		job.OrgID, job.CarrierIntegrationID, job.Operation, job.Status, job.StartedAt,
		job.RecordsProcessed, job.RecordsCreated, job.RecordsUpdated, job.RecordsFailed,
		job.ErrorCode, job.ErrorMessage, job.CorrelationID,
	)
	if err != nil {
		return fmt.Errorf("failed to create carrier sync job: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		job.ID = id
	}
	return nil
}

func (r *mysqlRepository) UpdateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error {
	query := `
		UPDATE carrier_sync_jobs SET
			status = ?,
			completed_at = ?,
			records_processed = ?,
			records_created = ?,
			records_updated = ?,
			records_failed = ?,
			error_code = ?,
			error_message = ?
		WHERE id = ? AND org_id = ?
	`
	_, err := r.db.ExecContext(ctx, query,
		job.Status, job.CompletedAt, job.RecordsProcessed, job.RecordsCreated,
		job.RecordsUpdated, job.RecordsFailed, job.ErrorCode, job.ErrorMessage,
		job.ID, job.OrgID,
	)
	if err != nil {
		return fmt.Errorf("failed to update carrier sync job %d: %w", job.ID, err)
	}
	return nil
}

func (r *mysqlRepository) GetSyncJobByID(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJob, error) {
	query := `
		SELECT id, org_id, carrier_integration_id, operation, status, started_at, completed_at,
		       records_processed, records_created, records_updated, records_failed,
		       error_code, error_message, correlation_id, created_at
		FROM carrier_sync_jobs
		WHERE id = ? AND org_id = ?
	`
	var job domain.IntegrationSyncJob
	if err := r.db.GetContext(ctx, &job, query, jobID, orgID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get carrier sync job %d: %w", jobID, err)
	}
	return &job, nil
}

func (r *mysqlRepository) GetRunningSyncJob(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationSyncJob, error) {
	query := `
		SELECT id, org_id, carrier_integration_id, operation, status, started_at, completed_at,
		       records_processed, records_created, records_updated, records_failed,
		       error_code, error_message, correlation_id, created_at
		FROM carrier_sync_jobs
		WHERE org_id = ? AND carrier_integration_id = ? AND status = 'RUNNING'
		ORDER BY id DESC
		LIMIT 1
	`
	var job domain.IntegrationSyncJob
	if err := r.db.GetContext(ctx, &job, query, orgID, integrationID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to check running sync job: %w", err)
	}
	return &job, nil
}

func (r *mysqlRepository) ListSyncJobs(ctx context.Context, orgID int64, filter domain.SyncHistoryFilter) ([]domain.IntegrationSyncJob, int, error) {
	baseQuery := `FROM carrier_sync_jobs WHERE org_id = ?`
	args := []interface{}{orgID}

	if filter.IntegrationID != nil && *filter.IntegrationID > 0 {
		baseQuery += ` AND carrier_integration_id = ?`
		args = append(args, *filter.IntegrationID)
	}
	if filter.Operation != nil && *filter.Operation != "" {
		baseQuery += ` AND operation = ?`
		args = append(args, *filter.Operation)
	}
	if filter.Status != nil && *filter.Status != "" {
		baseQuery += ` AND status = ?`
		args = append(args, *filter.Status)
	}

	countQuery := `SELECT COUNT(*) ` + baseQuery
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count sync jobs: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := `
		SELECT id, org_id, carrier_integration_id, operation, status, started_at, completed_at,
		       records_processed, records_created, records_updated, records_failed,
		       error_code, error_message, correlation_id, created_at
		` + baseQuery + `
		ORDER BY started_at DESC
		LIMIT ? OFFSET ?
	`
	args = append(args, limit, offset)

	var jobs []domain.IntegrationSyncJob
	if err := r.db.SelectContext(ctx, &jobs, selectQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to list sync jobs: %w", err)
	}

	return jobs, total, nil
}

// ── Webhook Ingestion & Idempotency (Task 6) ──────────────────────────────────

func (r *mysqlRepository) CreateWebhookEvent(ctx context.Context, evt *domain.CarrierWebhookEvent) error {
	query := `
		INSERT INTO carrier_webhook_events (
			org_id, carrier_integration_id, booking_id, carrier_scac, provider_event_id,
			event_type, event_fingerprint, received_at, status, correlation_id, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, NOW())
	`
	res, err := r.db.ExecContext(ctx, query,
		evt.OrgID, evt.CarrierIntegrationID, evt.BookingID, evt.CarrierSCAC, evt.ProviderEventID,
		evt.EventType, evt.EventFingerprint, evt.Status, evt.CorrelationID,
	)
	if err != nil {
		return fmt.Errorf("failed to create webhook event: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		evt.ID = id
	}
	return nil
}

func (r *mysqlRepository) GetWebhookEventByFingerprint(ctx context.Context, orgID int64, fingerprint string) (*domain.CarrierWebhookEvent, error) {
	query := `
		SELECT id, org_id, carrier_integration_id, booking_id, carrier_scac, provider_event_id,
		       event_type, event_fingerprint, received_at, processed_at, status,
		       error_message, correlation_id, created_at
		FROM carrier_webhook_events
		WHERE org_id = ? AND event_fingerprint = ?
		LIMIT 1
	`
	var evt domain.CarrierWebhookEvent
	if err := r.db.GetContext(ctx, &evt, query, orgID, fingerprint); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get webhook event by fingerprint: %w", err)
	}
	return &evt, nil
}

func (r *mysqlRepository) UpdateWebhookEventStatus(ctx context.Context, orgID int64, eventID int64, status domain.WebhookEventStatus, errMsg *string) error {
	query := `
		UPDATE carrier_webhook_events SET
			status = ?,
			processed_at = NOW(),
			error_message = ?
		WHERE id = ? AND org_id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, errMsg, eventID, orgID)
	if err != nil {
		return fmt.Errorf("failed to update webhook event status %d: %w", eventID, err)
	}
	return nil
}

func (r *mysqlRepository) ListWebhookEvents(ctx context.Context, orgID int64, integrationID *int64, limit int) ([]domain.CarrierWebhookEvent, error) {
	query := `
		SELECT id, org_id, carrier_integration_id, booking_id, carrier_scac, provider_event_id,
		       event_type, event_fingerprint, received_at, processed_at, status,
		       error_message, correlation_id, created_at
		FROM carrier_webhook_events
		WHERE org_id = ?
	`
	args := []interface{}{orgID}
	if integrationID != nil && *integrationID > 0 {
		query += ` AND carrier_integration_id = ?`
		args = append(args, *integrationID)
	}
	query += ` ORDER BY received_at DESC LIMIT ?`
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	args = append(args, limit)

	var evts []domain.CarrierWebhookEvent
	if err := r.db.SelectContext(ctx, &evts, query, args...); err != nil {
		return nil, fmt.Errorf("failed to list webhook events: %w", err)
	}
	return evts, nil
}

// ----------------------------------------------------------------------
// JIT Timestamp Submissions Implementation
// ----------------------------------------------------------------------

func (r *mysqlRepository) CreateJitSubmission(ctx context.Context, sub *domain.JitTimestampSubmissionRecord) error {
	query := `
		INSERT INTO carrier_jit_timestamp_submissions (
			org_id, user_id, carrier_integration_id, carrier_code, carrier_scac,
			vessel_imo_number, vessel_name, un_location_code, facility_type_code,
			operations_event_type_code, event_classifier_code, event_date_time,
			carrier_voyage_number, idempotency_fingerprint, status, provider_status_code,
			correlation_id, error_message, payload_json, response_json, created_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?, NOW(), NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		sub.OrgID, sub.UserID, sub.CarrierIntegrationID, sub.CarrierCode, sub.CarrierSCAC,
		sub.VesselIMONumber, sub.VesselName, sub.UNLocationCode, sub.FacilityTypeCode,
		sub.OperationsEventTypeCode, sub.EventClassifierCode, sub.EventDateTime,
		sub.CarrierVoyageNumber, sub.IdempotencyFingerprint, sub.Status, sub.ProviderStatusCode,
		sub.CorrelationID, sub.ErrorMessage, sub.PayloadJSON, sub.ResponseJSON,
	)
	if err != nil {
		return fmt.Errorf("failed to insert JIT timestamp submission: %w", err)
	}
	id, err := res.LastInsertId()
	if err == nil {
		sub.ID = id
	}
	return nil
}

func (r *mysqlRepository) GetJitSubmissionByFingerprint(ctx context.Context, orgID int64, fingerprint string, since time.Time) (*domain.JitTimestampSubmissionRecord, error) {
	query := `
		SELECT id, org_id, user_id, carrier_integration_id, carrier_code, carrier_scac,
		       vessel_imo_number, vessel_name, un_location_code, facility_type_code,
		       operations_event_type_code, event_classifier_code, event_date_time,
		       carrier_voyage_number, idempotency_fingerprint, status, provider_status_code,
		       correlation_id, error_message, payload_json, response_json, created_at, updated_at
		FROM carrier_jit_timestamp_submissions
		WHERE org_id = ? AND idempotency_fingerprint = ? AND created_at >= ?
		ORDER BY created_at DESC LIMIT 1
	`
	var rec domain.JitTimestampSubmissionRecord
	if err := r.db.GetContext(ctx, &rec, query, orgID, fingerprint, since); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get JIT submission by fingerprint: %w", err)
	}
	return &rec, nil
}

func (r *mysqlRepository) GetJitSubmissionByID(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
	query := `
		SELECT id, org_id, user_id, carrier_integration_id, carrier_code, carrier_scac,
		       vessel_imo_number, vessel_name, un_location_code, facility_type_code,
		       operations_event_type_code, event_classifier_code, event_date_time,
		       carrier_voyage_number, idempotency_fingerprint, status, provider_status_code,
		       correlation_id, error_message, payload_json, response_json, created_at, updated_at
		FROM carrier_jit_timestamp_submissions
		WHERE org_id = ? AND id = ?
	`
	var rec domain.JitTimestampSubmissionRecord
	if err := r.db.GetContext(ctx, &rec, query, orgID, id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get JIT submission by id: %w", err)
	}
	return &rec, nil
}

func (r *mysqlRepository) ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	countQuery := `SELECT COUNT(*) FROM carrier_jit_timestamp_submissions WHERE org_id = ?`
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, orgID); err != nil {
		return nil, 0, fmt.Errorf("failed to count JIT submissions: %w", err)
	}

	query := `
		SELECT id, org_id, user_id, carrier_integration_id, carrier_code, carrier_scac,
		       vessel_imo_number, vessel_name, un_location_code, facility_type_code,
		       operations_event_type_code, event_classifier_code, event_date_time,
		       carrier_voyage_number, idempotency_fingerprint, status, provider_status_code,
		       correlation_id, error_message, payload_json, response_json, created_at, updated_at
		FROM carrier_jit_timestamp_submissions
		WHERE org_id = ?
		ORDER BY created_at DESC LIMIT ? OFFSET ?
	`
	var records []domain.JitTimestampSubmissionRecord
	if err := r.db.SelectContext(ctx, &records, query, orgID, limit, offset); err != nil {
		return nil, 0, fmt.Errorf("failed to list JIT submissions: %w", err)
	}
	return records, total, nil
}

func (r *mysqlRepository) UpdateJitSubmissionStatus(ctx context.Context, orgID int64, id int64, status string, providerStatusCode *int, responseJSON []byte, errMsg *string) error {
	var respStr *string
	if len(responseJSON) > 0 {
		s := string(responseJSON)
		respStr = &s
	}

	query := `
		UPDATE carrier_jit_timestamp_submissions
		SET status = ?, provider_status_code = ?, response_json = ?, error_message = ?, updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	res, err := r.db.ExecContext(ctx, query, status, providerStatusCode, respStr, errMsg, orgID, id)
	if err != nil {
		return fmt.Errorf("failed to update JIT submission status %d: %w", id, err)
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

// ----------------------------------------------------------------------
// MSC Contract Rates (Task 3)
// ----------------------------------------------------------------------

func (r *mysqlRepository) SaveContractRateOffer(ctx context.Context, record *domain.MscContractRateRecord, charges []domain.MscContractRateChargeRecord) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback()

	insertRateQuery := `
		INSERT INTO carrier_msc_contract_rates (
			org_id, carrier_integration_id, carrier_code, carrier_scac,
			offer_reference, version, external_reference, rate_card_type, tariff_tier,
			rate_holder_code, rate_holder_name, origin_port, destination_port,
			origin_name, destination_name, equipment_type, shipment_terms,
			freight_amount, freight_currency, free_days, valid_from, valid_to,
			quote_expiration_date, accessorial_charges, container_specifications,
			raw_response, created_at, updated_at
		) VALUES (
			:org_id, :carrier_integration_id, :carrier_code, :carrier_scac,
			:offer_reference, :version, :external_reference, :rate_card_type, :tariff_tier,
			:rate_holder_code, :rate_holder_name, :origin_port, :destination_port,
			:origin_name, :destination_name, :equipment_type, :shipment_terms,
			:freight_amount, :freight_currency, :free_days, :valid_from, :valid_to,
			:quote_expiration_date, :accessorial_charges, :container_specifications,
			:raw_response, NOW(), NOW()
		)
		ON DUPLICATE KEY UPDATE
			external_reference = VALUES(external_reference),
			rate_card_type = VALUES(rate_card_type),
			tariff_tier = VALUES(tariff_tier),
			rate_holder_name = VALUES(rate_holder_name),
			origin_port = VALUES(origin_port),
			destination_port = VALUES(destination_port),
			origin_name = VALUES(origin_name),
			destination_name = VALUES(destination_name),
			equipment_type = VALUES(equipment_type),
			shipment_terms = VALUES(shipment_terms),
			freight_amount = VALUES(freight_amount),
			freight_currency = VALUES(freight_currency),
			free_days = VALUES(free_days),
			valid_from = VALUES(valid_from),
			valid_to = VALUES(valid_to),
			quote_expiration_date = VALUES(quote_expiration_date),
			accessorial_charges = VALUES(accessorial_charges),
			container_specifications = VALUES(container_specifications),
			raw_response = VALUES(raw_response),
			updated_at = NOW()
	`

	res, err := tx.NamedExecContext(ctx, insertRateQuery, record)
	if err != nil {
		return fmt.Errorf("failed to save contract rate offer: %w", err)
	}

	id, err := res.LastInsertId()
	if err == nil && id > 0 {
		record.ID = id
	} else if record.ID == 0 {
		var existingID int64
		err := tx.GetContext(ctx, &existingID, "SELECT id FROM carrier_msc_contract_rates WHERE org_id = ? AND offer_reference = ? AND version = ?", record.OrgID, record.OfferReference, record.Version)
		if err == nil {
			record.ID = existingID
		}
	}

	if record.ID > 0 {
		_, _ = tx.ExecContext(ctx, "DELETE FROM carrier_msc_contract_rate_charges WHERE contract_rate_id = ? AND org_id = ?", record.ID, record.OrgID)

		if len(charges) > 0 {
			insertChargeQuery := `
				INSERT INTO carrier_msc_contract_rate_charges (
					contract_rate_id, org_id, charge_code, charge_name, charge_group,
					applicability, applicability_to_freight, is_invoiced_as_all_in,
					is_local, is_waived, currency, amount, charge_level, calculation_type,
					rates_detail, created_at
				) VALUES (
					:contract_rate_id, :org_id, :charge_code, :charge_name, :charge_group,
					:applicability, :applicability_to_freight, :is_invoiced_as_all_in,
					:is_local, :is_waived, :currency, :amount, :charge_level, :calculation_type,
					:rates_detail, NOW()
				)
			`
			for i := range charges {
				charges[i].ContractRateID = record.ID
				charges[i].OrgID = record.OrgID
			}
			_, err = tx.NamedExecContext(ctx, insertChargeQuery, charges)
			if err != nil {
				return fmt.Errorf("failed to save contract rate charges: %w", err)
			}
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	var record domain.MscContractRateRecord
	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       offer_reference, version, external_reference, rate_card_type, tariff_tier,
		       rate_holder_code, rate_holder_name, origin_port, destination_port,
		       origin_name, destination_name, equipment_type, shipment_terms,
		       freight_amount, freight_currency, free_days, valid_from, valid_to,
		       quote_expiration_date, accessorial_charges, container_specifications,
		       raw_response, created_at, updated_at
		FROM carrier_msc_contract_rates
		WHERE id = ? AND org_id = ?
	`
	if err := r.db.GetContext(ctx, &record, query, id, orgID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, ErrNotFound
		}
		return nil, nil, fmt.Errorf("failed to get contract rate offer %d: %w", id, err)
	}

	chargesQuery := `
		SELECT id, contract_rate_id, org_id, charge_code, charge_name, charge_group,
		       applicability, applicability_to_freight, is_invoiced_as_all_in,
		       is_local, is_waived, currency, amount, charge_level, calculation_type,
		       rates_detail, created_at
		FROM carrier_msc_contract_rate_charges
		WHERE contract_rate_id = ? AND org_id = ?
		ORDER BY id ASC
	`
	var charges []domain.MscContractRateChargeRecord
	if err := r.db.SelectContext(ctx, &charges, chargesQuery, id, orgID); err != nil {
		return nil, nil, fmt.Errorf("failed to get charges for contract rate %d: %w", id, err)
	}

	return &record, charges, nil
}

func (r *mysqlRepository) GetContractRateOfferByReference(ctx context.Context, orgID int64, offerReference string, version *int) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	var record domain.MscContractRateRecord
	var query string
	var args []interface{}

	if version != nil {
		query = `
			SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
			       offer_reference, version, external_reference, rate_card_type, tariff_tier,
			       rate_holder_code, rate_holder_name, origin_port, destination_port,
			       origin_name, destination_name, equipment_type, shipment_terms,
			       freight_amount, freight_currency, free_days, valid_from, valid_to,
			       quote_expiration_date, accessorial_charges, container_specifications,
			       raw_response, created_at, updated_at
			FROM carrier_msc_contract_rates
			WHERE org_id = ? AND offer_reference = ? AND version = ?
			LIMIT 1
		`
		args = []interface{}{orgID, offerReference, *version}
	} else {
		query = `
			SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
			       offer_reference, version, external_reference, rate_card_type, tariff_tier,
			       rate_holder_code, rate_holder_name, origin_port, destination_port,
			       origin_name, destination_name, equipment_type, shipment_terms,
			       freight_amount, freight_currency, free_days, valid_from, valid_to,
			       quote_expiration_date, accessorial_charges, container_specifications,
			       raw_response, created_at, updated_at
			FROM carrier_msc_contract_rates
			WHERE org_id = ? AND offer_reference = ?
			ORDER BY version DESC
			LIMIT 1
		`
		args = []interface{}{orgID, offerReference}
	}

	if err := r.db.GetContext(ctx, &record, query, args...); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, ErrNotFound
		}
		return nil, nil, fmt.Errorf("failed to get contract rate offer by reference %s: %w", offerReference, err)
	}

	chargesQuery := `
		SELECT id, contract_rate_id, org_id, charge_code, charge_name, charge_group,
		       applicability, applicability_to_freight, is_invoiced_as_all_in,
		       is_local, is_waived, currency, amount, charge_level, calculation_type,
		       rates_detail, created_at
		FROM carrier_msc_contract_rate_charges
		WHERE contract_rate_id = ? AND org_id = ?
		ORDER BY id ASC
	`
	var charges []domain.MscContractRateChargeRecord
	if err := r.db.SelectContext(ctx, &charges, chargesQuery, record.ID, orgID); err != nil {
		return nil, nil, fmt.Errorf("failed to get charges for contract rate %d: %w", record.ID, err)
	}

	return &record, charges, nil
}

func (r *mysqlRepository) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	limit := filter.Limit
	if limit <= 0 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	conditions := []string{"org_id = ?"}
	args := []interface{}{orgID}

	if filter.OfferReference != "" {
		conditions = append(conditions, "offer_reference = ?")
		args = append(args, filter.OfferReference)
	}
	if filter.RateHolderCode != "" {
		conditions = append(conditions, "rate_holder_code = ?")
		args = append(args, filter.RateHolderCode)
	}
	if filter.Search != "" {
		conditions = append(conditions, "(offer_reference LIKE ? OR rate_holder_code LIKE ? OR rate_holder_name LIKE ? OR origin_port LIKE ? OR destination_port LIKE ?)")
		pattern := "%" + filter.Search + "%"
		args = append(args, pattern, pattern, pattern, pattern, pattern)
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_msc_contract_rates WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count contract rate offers: %w", err)
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       offer_reference, version, external_reference, rate_card_type, tariff_tier,
		       rate_holder_code, rate_holder_name, origin_port, destination_port,
		       origin_name, destination_name, equipment_type, shipment_terms,
		       freight_amount, freight_currency, free_days, valid_from, valid_to,
		       quote_expiration_date, accessorial_charges, container_specifications,
		       raw_response, created_at, updated_at
		FROM carrier_msc_contract_rates
		WHERE %s
		ORDER BY created_at DESC
		LIMIT ? OFFSET ?
	`, whereClause)

	args = append(args, limit, offset)
	var records []domain.MscContractRateRecord
	if err := r.db.SelectContext(ctx, &records, selectQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to list contract rate offers: %w", err)
	}

	return records, total, nil
}

func (r *mysqlRepository) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       offer_reference, version, external_reference, rate_card_type, tariff_tier,
		       rate_holder_code, rate_holder_name, origin_port, destination_port,
		       origin_name, destination_name, equipment_type, shipment_terms,
		       freight_amount, freight_currency, free_days, valid_from, valid_to,
		       quote_expiration_date, accessorial_charges, container_specifications,
		       raw_response, created_at, updated_at
		FROM carrier_msc_contract_rates
		WHERE org_id = ? AND offer_reference = ?
		ORDER BY version DESC
	`
	var records []domain.MscContractRateRecord
	if err := r.db.SelectContext(ctx, &records, query, orgID, offerReference); err != nil {
		return nil, fmt.Errorf("failed to list offer versions for %s: %w", offerReference, err)
	}
	return records, nil
}
