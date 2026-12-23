package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/freel/backend/internal/carrier/domain"
)

// =============================================================================
// Carrier API Consumption Repository Implementation (Migration 135)
// =============================================================================

func (r *mysqlRepository) SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error {
	if snapshot == nil {
		return errors.New("cannot save nil consumption snapshot")
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin transaction for consumption snapshot: %w", err)
	}
	defer tx.Rollback()

	query := `
		INSERT INTO carrier_consumption_snapshots (
			org_id, carrier_code, reporting_source, period, start_date, end_date,
			total_requests, successful_requests, failed_requests, success_percentage,
			error_percentage, sync_status, last_error, raw_payload, fetched_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			total_requests = VALUES(total_requests),
			successful_requests = VALUES(successful_requests),
			failed_requests = VALUES(failed_requests),
			success_percentage = VALUES(success_percentage),
			error_percentage = VALUES(error_percentage),
			sync_status = VALUES(sync_status),
			last_error = VALUES(last_error),
			raw_payload = VALUES(raw_payload),
			fetched_at = VALUES(fetched_at),
			updated_at = NOW()
	`

	res, err := tx.ExecContext(
		ctx,
		query,
		snapshot.OrgID,
		snapshot.CarrierCode,
		string(snapshot.ReportingSource),
		string(snapshot.Period),
		snapshot.StartDate,
		snapshot.EndDate,
		snapshot.TotalRequests,
		snapshot.SuccessfulRequests,
		snapshot.FailedRequests,
		snapshot.SuccessPercentage,
		snapshot.ErrorPercentage,
		snapshot.SyncStatus,
		snapshot.LastError,
		snapshot.RawPayload,
		snapshot.FetchedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to upsert consumption snapshot: %w", err)
	}

	snapshotID, err := res.LastInsertId()
	if err != nil || snapshotID == 0 {
		// If record was updated rather than inserted, query the ID
		selectQuery := `
			SELECT id FROM carrier_consumption_snapshots
			WHERE org_id = ? AND carrier_code = ? AND reporting_source = ? AND period = ?
			AND ((start_date IS NULL AND ? IS NULL) OR start_date = ?)
			AND ((end_date IS NULL AND ? IS NULL) OR end_date = ?)
			LIMIT 1
		`
		var id int64
		if qErr := tx.GetContext(ctx, &id, selectQuery, snapshot.OrgID, snapshot.CarrierCode, string(snapshot.ReportingSource), string(snapshot.Period), snapshot.StartDate, snapshot.StartDate, snapshot.EndDate, snapshot.EndDate); qErr == nil {
			snapshotID = id
		}
	}
	snapshot.ID = snapshotID

	// Delete existing endpoint metrics for this snapshot to ensure fresh state
	if snapshotID > 0 {
		_, err = tx.ExecContext(ctx, "DELETE FROM carrier_consumption_endpoint_metrics WHERE snapshot_id = ?", snapshotID)
		if err != nil {
			return fmt.Errorf("failed to clear existing endpoint metrics: %w", err)
		}

		if len(snapshot.Endpoints) > 0 {
			epQuery := `
				INSERT INTO carrier_consumption_endpoint_metrics (
					snapshot_id, org_id, carrier_code, api_name, client_id, caller,
					total_count, success_count, failed_count, success_percentage, error_percentage, created_at
				) VALUES (
					?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW()
				)
			`
			stmt, err := tx.PreparexContext(ctx, epQuery)
			if err != nil {
				return fmt.Errorf("failed to prepare endpoint metric statement: %w", err)
			}
			defer stmt.Close()

			for _, ep := range snapshot.Endpoints {
				_, err = stmt.ExecContext(
					ctx,
					snapshotID,
					snapshot.OrgID,
					snapshot.CarrierCode,
					ep.APIName,
					ep.ClientID,
					ep.Caller,
					ep.TotalCount,
					ep.SuccessCount,
					ep.FailedCount,
					ep.SuccessPercentage,
					ep.ErrorPercentage,
				)
				if err != nil {
					return fmt.Errorf("failed to insert endpoint metric for '%s': %w", ep.APIName, err)
				}
			}
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) GetConsumptionSnapshot(
	ctx context.Context,
	orgID int64,
	carrierCode string,
	source domain.ReportingSource,
	period domain.ConsumptionPeriod,
	startDate, endDate *string,
) (*domain.ConsumptionSnapshotRecord, error) {
	query := `
		SELECT 
			id, org_id, carrier_code, reporting_source, period, start_date, end_date,
			total_requests, successful_requests, failed_requests, success_percentage,
			error_percentage, sync_status, last_error, raw_payload, fetched_at, created_at, updated_at
		FROM carrier_consumption_snapshots
		WHERE org_id = ? AND carrier_code = ? AND reporting_source = ? AND period = ?
		AND ((start_date IS NULL AND ? IS NULL) OR start_date = ?)
		AND ((end_date IS NULL AND ? IS NULL) OR end_date = ?)
		ORDER BY fetched_at DESC
		LIMIT 1
	`

	var record domain.ConsumptionSnapshotRecord
	err := r.db.GetContext(ctx, &record, query, orgID, carrierCode, string(source), string(period), startDate, startDate, endDate, endDate)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to query consumption snapshot: %w", err)
	}

	// Retrieve endpoints
	epQuery := `
		SELECT 
			id, snapshot_id, org_id, carrier_code, api_name, client_id, caller,
			total_count, success_count, failed_count, success_percentage, error_percentage, created_at
		FROM carrier_consumption_endpoint_metrics
		WHERE snapshot_id = ?
		ORDER BY total_count DESC
	`
	var endpoints []domain.APIEndpointMetricRecord
	if err := r.db.SelectContext(ctx, &endpoints, epQuery, record.ID); err == nil {
		record.Endpoints = endpoints
	}

	return &record, nil
}

func (r *mysqlRepository) ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error) {
	var whereClauses []string
	var args []interface{}

	whereClauses = append(whereClauses, "org_id = ?")
	args = append(args, orgID)

	if filter.Carrier != "" {
		whereClauses = append(whereClauses, "carrier_code = ?")
		args = append(args, filter.Carrier)
	}

	if filter.Source != "" {
		whereClauses = append(whereClauses, "reporting_source = ?")
		args = append(args, string(filter.Source))
	}

	if filter.Period != "" {
		whereClauses = append(whereClauses, "period = ?")
		args = append(args, string(filter.Period))
	}

	if filter.StartDate != "" {
		whereClauses = append(whereClauses, "start_date = ?")
		args = append(args, filter.StartDate)
	}

	if filter.EndDate != "" {
		whereClauses = append(whereClauses, "end_date = ?")
		args = append(args, filter.EndDate)
	}

	query := fmt.Sprintf(`
		SELECT 
			id, org_id, carrier_code, reporting_source, period, start_date, end_date,
			total_requests, successful_requests, failed_requests, success_percentage,
			error_percentage, sync_status, last_error, raw_payload, fetched_at, created_at, updated_at
		FROM carrier_consumption_snapshots
		WHERE %s
		ORDER BY fetched_at DESC
	`, strings.Join(whereClauses, " AND "))

	var snapshots []domain.ConsumptionSnapshotRecord
	err := r.db.SelectContext(ctx, &snapshots, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to list consumption snapshots: %w", err)
	}

	if len(snapshots) == 0 {
		return snapshots, nil
	}

	// Fetch endpoints for snapshots
	for i := range snapshots {
		epQuery := `
			SELECT 
				id, snapshot_id, org_id, carrier_code, api_name, client_id, caller,
				total_count, success_count, failed_count, success_percentage, error_percentage, created_at
			FROM carrier_consumption_endpoint_metrics
			WHERE snapshot_id = ?
			ORDER BY total_count DESC
		`
		var endpoints []domain.APIEndpointMetricRecord
		if err := r.db.SelectContext(ctx, &endpoints, epQuery, snapshots[i].ID); err == nil {
			snapshots[i].Endpoints = endpoints
		}
	}

	return snapshots, nil
}

func (r *mysqlRepository) ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error) {
	var whereClauses []string
	var args []interface{}

	whereClauses = append(whereClauses, "e.org_id = ?")
	args = append(args, orgID)

	if filter.Carrier != "" {
		whereClauses = append(whereClauses, "e.carrier_code = ?")
		args = append(args, filter.Carrier)
	}

	if filter.APIName != "" {
		whereClauses = append(whereClauses, "e.api_name = ?")
		args = append(args, filter.APIName)
	}

	if filter.Source != "" {
		whereClauses = append(whereClauses, "s.reporting_source = ?")
		args = append(args, string(filter.Source))
	}

	if filter.Period != "" {
		whereClauses = append(whereClauses, "s.period = ?")
		args = append(args, string(filter.Period))
	}

	query := fmt.Sprintf(`
		SELECT 
			e.id AS id, e.snapshot_id AS snapshot_id, e.org_id AS org_id, e.carrier_code AS carrier_code,
			e.api_name AS api_name, e.client_id AS client_id, e.caller AS caller,
			e.total_count AS total_count, e.success_count AS success_count, e.failed_count AS failed_count,
			e.success_percentage AS success_percentage, e.error_percentage AS error_percentage, e.created_at AS created_at
		FROM carrier_consumption_endpoint_metrics e
		JOIN carrier_consumption_snapshots s ON e.snapshot_id = s.id
		WHERE %s
		ORDER BY e.total_count DESC
	`, strings.Join(whereClauses, " AND "))

	var endpoints []domain.APIEndpointMetricRecord
	err := r.db.SelectContext(ctx, &endpoints, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to query endpoint metrics: %w", err)
	}

	return endpoints, nil
}

func (r *mysqlRepository) UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error {
	if meta == nil {
		return errors.New("cannot update nil consumption sync metadata")
	}

	query := `
		INSERT INTO carrier_consumption_sync_metadata (
			org_id, carrier_code, reporting_source, status, last_synced_at, last_error, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			status = VALUES(status),
			last_synced_at = VALUES(last_synced_at),
			last_error = VALUES(last_error),
			updated_at = NOW()
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		meta.OrgID,
		meta.CarrierCode,
		string(meta.ReportingSource),
		meta.Status,
		meta.LastSyncedAt,
		meta.LastError,
	)
	if err != nil {
		return fmt.Errorf("failed to update consumption sync metadata: %w", err)
	}

	return nil
}

func (r *mysqlRepository) GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error) {
	query := `
		SELECT id, org_id, carrier_code, reporting_source, status, last_synced_at, last_error, created_at, updated_at
		FROM carrier_consumption_sync_metadata
		WHERE org_id = ? AND carrier_code = ? AND reporting_source = ?
		LIMIT 1
	`

	var meta domain.ConsumptionSyncMetadataRecord
	err := r.db.GetContext(ctx, &meta, query, orgID, carrierCode, string(source))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get consumption sync metadata: %w", err)
	}

	return &meta, nil
}

func (r *mysqlRepository) ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error) {
	query := `
		SELECT id, org_id, carrier_code, reporting_source, status, last_synced_at, last_error, created_at, updated_at
		FROM carrier_consumption_sync_metadata
		WHERE org_id = ?
		ORDER BY carrier_code ASC
	`

	var list []domain.ConsumptionSyncMetadataRecord
	err := r.db.SelectContext(ctx, &list, query, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to list consumption sync metadata: %w", err)
	}

	return list, nil
}
