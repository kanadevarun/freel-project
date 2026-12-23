package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/freel/backend/internal/carrier/domain"
)

// =============================================================================
// Commercial Schedules Repository Implementation (Migration 136)
// =============================================================================

// SavePointToPointRoutes persists or updates a Point-to-Point route search response for an organization.
func (r *mysqlRepository) SavePointToPointRoutes(ctx context.Context, record *domain.CarrierPointToPointRouteRecord) error {
	if record == nil {
		return errors.New("cannot save nil point-to-point route record")
	}
	if record.OrgID <= 0 {
		return errors.New("cannot save schedule without valid org_id")
	}

	if record.SolutionsPayload == "" && len(record.Solutions) > 0 {
		payloadBytes, err := json.Marshal(record.Solutions)
		if err != nil {
			return fmt.Errorf("failed to marshal solutions payload: %w", err)
		}
		record.SolutionsPayload = string(payloadBytes)
	} else if record.SolutionsPayload == "" {
		record.SolutionsPayload = "[]"
	}

	carrierCode := strings.ToUpper(strings.TrimSpace(record.CarrierCode))
	if carrierCode == "" {
		carrierCode = "ONE"
	}
	carrierSCAC := strings.ToUpper(strings.TrimSpace(record.CarrierSCAC))
	if carrierSCAC == "" {
		carrierSCAC = "ONEY"
	}

	query := `
		INSERT INTO carrier_schedule_point_to_point_routes (
			org_id, carrier_integration_id, carrier_code, carrier_scac,
			place_of_receipt, place_of_delivery, departure_start_date, departure_end_date,
			arrival_start_date, arrival_end_date, receipt_type_at_origin, delivery_type_at_destination,
			total_solutions, solutions_payload, sync_status, last_error, fetched_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			carrier_integration_id = VALUES(carrier_integration_id),
			carrier_scac = VALUES(carrier_scac),
			departure_start_date = VALUES(departure_start_date),
			departure_end_date = VALUES(departure_end_date),
			arrival_start_date = VALUES(arrival_start_date),
			arrival_end_date = VALUES(arrival_end_date),
			receipt_type_at_origin = VALUES(receipt_type_at_origin),
			delivery_type_at_destination = VALUES(delivery_type_at_destination),
			total_solutions = VALUES(total_solutions),
			solutions_payload = VALUES(solutions_payload),
			sync_status = VALUES(sync_status),
			last_error = VALUES(last_error),
			fetched_at = VALUES(fetched_at),
			updated_at = NOW()
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		record.OrgID,
		record.CarrierIntegrationID,
		carrierCode,
		carrierSCAC,
		strings.ToUpper(strings.TrimSpace(record.PlaceOfReceipt)),
		strings.ToUpper(strings.TrimSpace(record.PlaceOfDelivery)),
		record.DepartureStartDate,
		record.DepartureEndDate,
		record.ArrivalStartDate,
		record.ArrivalEndDate,
		record.ReceiptTypeAtOrigin,
		record.DeliveryTypeAtDestination,
		record.TotalSolutions,
		record.SolutionsPayload,
		record.SyncStatus,
		record.LastError,
		record.FetchedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save point-to-point routes: %w", err)
	}

	return nil
}

// GetPointToPointRoutes retrieves a persisted point-to-point schedule by tenant, carrier, origin, and destination.
func (r *mysqlRepository) GetPointToPointRoutes(ctx context.Context, orgID int64, carrierCode, placeOfReceipt, placeOfDelivery string) (*domain.CarrierPointToPointRouteRecord, error) {
	if orgID <= 0 {
		return nil, errors.New("org_id is required")
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       place_of_receipt, place_of_delivery, departure_start_date, departure_end_date,
		       arrival_start_date, arrival_end_date, receipt_type_at_origin, delivery_type_at_destination,
		       total_solutions, solutions_payload, sync_status, last_error, fetched_at, created_at, updated_at
		FROM carrier_schedule_point_to_point_routes
		WHERE org_id = ? AND carrier_code = ? AND place_of_receipt = ? AND place_of_delivery = ?
		LIMIT 1
	`

	var record domain.CarrierPointToPointRouteRecord
	err := r.db.GetContext(
		ctx,
		&record,
		query,
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierCode)),
		strings.ToUpper(strings.TrimSpace(placeOfReceipt)),
		strings.ToUpper(strings.TrimSpace(placeOfDelivery)),
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get point-to-point routes: %w", err)
	}

	if record.SolutionsPayload != "" && record.SolutionsPayload != "[]" && record.SolutionsPayload != "null" {
		var solutions []domain.PointToPointRouteSolution
		if jsonErr := json.Unmarshal([]byte(record.SolutionsPayload), &solutions); jsonErr == nil {
			record.Solutions = solutions
		}
	}

	return &record, nil
}

// ListPointToPointRoutes retrieves paginated point-to-point routes for an organization.
func (r *mysqlRepository) ListPointToPointRoutes(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPointToPointRouteRecord, int, error) {
	if orgID <= 0 {
		return nil, 0, errors.New("org_id is required")
	}
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	carrierFilter := strings.ToUpper(strings.TrimSpace(carrierCode))

	countQuery := `
		SELECT COUNT(*)
		FROM carrier_schedule_point_to_point_routes
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
	`
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, orgID, carrierFilter, carrierFilter); err != nil {
		return nil, 0, fmt.Errorf("failed to count point-to-point routes: %w", err)
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       place_of_receipt, place_of_delivery, departure_start_date, departure_end_date,
		       arrival_start_date, arrival_end_date, receipt_type_at_origin, delivery_type_at_destination,
		       total_solutions, solutions_payload, sync_status, last_error, fetched_at, created_at, updated_at
		FROM carrier_schedule_point_to_point_routes
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
		ORDER BY fetched_at DESC
		LIMIT ? OFFSET ?
	`

	var records []domain.CarrierPointToPointRouteRecord
	if err := r.db.SelectContext(ctx, &records, query, orgID, carrierFilter, carrierFilter, limit, offset); err != nil {
		return nil, 0, fmt.Errorf("failed to list point-to-point routes: %w", err)
	}

	for i := range records {
		if records[i].SolutionsPayload != "" && records[i].SolutionsPayload != "[]" {
			var solutions []domain.PointToPointRouteSolution
			if jsonErr := json.Unmarshal([]byte(records[i].SolutionsPayload), &solutions); jsonErr == nil {
				records[i].Solutions = solutions
			}
		}
	}

	return records, total, nil
}

// SavePortSchedules persists or updates a Port Schedule response for an organization.
func (r *mysqlRepository) SavePortSchedules(ctx context.Context, record *domain.CarrierPortScheduleRecord) error {
	if record == nil {
		return errors.New("cannot save nil port schedule record")
	}
	if record.OrgID <= 0 {
		return errors.New("cannot save schedule without valid org_id")
	}

	if record.SchedulesPayload == "" && len(record.Schedules) > 0 {
		payloadBytes, err := json.Marshal(record.Schedules)
		if err != nil {
			return fmt.Errorf("failed to marshal port schedules payload: %w", err)
		}
		record.SchedulesPayload = string(payloadBytes)
	} else if record.SchedulesPayload == "" {
		record.SchedulesPayload = "[]"
	}

	carrierCode := strings.ToUpper(strings.TrimSpace(record.CarrierCode))
	if carrierCode == "" {
		carrierCode = "ONE"
	}
	carrierSCAC := strings.ToUpper(strings.TrimSpace(record.CarrierSCAC))
	if carrierSCAC == "" {
		carrierSCAC = "ONEY"
	}

	query := `
		INSERT INTO carrier_schedule_port_schedules (
			org_id, carrier_integration_id, carrier_code, carrier_scac,
			un_location_code, schedule_date, total_port_schedules,
			schedules_payload, sync_status, last_error, fetched_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?,
			?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			carrier_integration_id = VALUES(carrier_integration_id),
			carrier_scac = VALUES(carrier_scac),
			total_port_schedules = VALUES(total_port_schedules),
			schedules_payload = VALUES(schedules_payload),
			sync_status = VALUES(sync_status),
			last_error = VALUES(last_error),
			fetched_at = VALUES(fetched_at),
			updated_at = NOW()
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		record.OrgID,
		record.CarrierIntegrationID,
		carrierCode,
		carrierSCAC,
		strings.ToUpper(strings.TrimSpace(record.UNLocationCode)),
		strings.TrimSpace(record.ScheduleDate),
		record.TotalPortSchedules,
		record.SchedulesPayload,
		record.SyncStatus,
		record.LastError,
		record.FetchedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save port schedules: %w", err)
	}

	return nil
}

// GetPortSchedules retrieves a persisted port schedule by tenant, carrier, UNLocationCode, and date.
func (r *mysqlRepository) GetPortSchedules(ctx context.Context, orgID int64, carrierCode, unLocode, date string) (*domain.CarrierPortScheduleRecord, error) {
	if orgID <= 0 {
		return nil, errors.New("org_id is required")
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       un_location_code, schedule_date, total_port_schedules,
		       schedules_payload, sync_status, last_error, fetched_at, created_at, updated_at
		FROM carrier_schedule_port_schedules
		WHERE org_id = ? AND carrier_code = ? AND un_location_code = ? AND schedule_date = ?
		LIMIT 1
	`

	var record domain.CarrierPortScheduleRecord
	err := r.db.GetContext(
		ctx,
		&record,
		query,
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierCode)),
		strings.ToUpper(strings.TrimSpace(unLocode)),
		strings.TrimSpace(date),
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get port schedules: %w", err)
	}

	if record.SchedulesPayload != "" && record.SchedulesPayload != "[]" && record.SchedulesPayload != "null" {
		var schedules []domain.PortSchedule
		if jsonErr := json.Unmarshal([]byte(record.SchedulesPayload), &schedules); jsonErr == nil {
			record.Schedules = schedules
		}
	}

	return &record, nil
}

// ListPortSchedules retrieves paginated port schedules for an organization.
func (r *mysqlRepository) ListPortSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPortScheduleRecord, int, error) {
	if orgID <= 0 {
		return nil, 0, errors.New("org_id is required")
	}
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	carrierFilter := strings.ToUpper(strings.TrimSpace(carrierCode))

	countQuery := `
		SELECT COUNT(*)
		FROM carrier_schedule_port_schedules
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
	`
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, orgID, carrierFilter, carrierFilter); err != nil {
		return nil, 0, fmt.Errorf("failed to count port schedules: %w", err)
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       un_location_code, schedule_date, total_port_schedules,
		       schedules_payload, sync_status, last_error, fetched_at, created_at, updated_at
		FROM carrier_schedule_port_schedules
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
		ORDER BY fetched_at DESC
		LIMIT ? OFFSET ?
	`

	var records []domain.CarrierPortScheduleRecord
	if err := r.db.SelectContext(ctx, &records, query, orgID, carrierFilter, carrierFilter, limit, offset); err != nil {
		return nil, 0, fmt.Errorf("failed to list port schedules: %w", err)
	}

	for i := range records {
		if records[i].SchedulesPayload != "" && records[i].SchedulesPayload != "[]" {
			var schedules []domain.PortSchedule
			if jsonErr := json.Unmarshal([]byte(records[i].SchedulesPayload), &schedules); jsonErr == nil {
				records[i].Schedules = schedules
			}
		}
	}

	return records, total, nil
}

// SaveVesselSchedules persists or updates a Vessel Schedule response for an organization.
func (r *mysqlRepository) SaveVesselSchedules(ctx context.Context, record *domain.CarrierVesselScheduleRecord) error {
	if record == nil {
		return errors.New("cannot save nil vessel schedule record")
	}
	if record.OrgID <= 0 {
		return errors.New("cannot save schedule without valid org_id")
	}

	if record.SchedulesPayload == "" && len(record.Schedules) > 0 {
		payloadBytes, err := json.Marshal(record.Schedules)
		if err != nil {
			return fmt.Errorf("failed to marshal vessel schedules payload: %w", err)
		}
		record.SchedulesPayload = string(payloadBytes)
	} else if record.SchedulesPayload == "" {
		record.SchedulesPayload = "[]"
	}

	carrierCode := strings.ToUpper(strings.TrimSpace(record.CarrierCode))
	if carrierCode == "" {
		carrierCode = "ONE"
	}
	carrierSCAC := strings.ToUpper(strings.TrimSpace(record.CarrierSCAC))
	if carrierSCAC == "" {
		carrierSCAC = "ONEY"
	}

	query := `
		INSERT INTO carrier_schedule_vessel_schedules (
			org_id, carrier_integration_id, carrier_code, carrier_scac,
			vessel_imo_number, vessel_name, carrier_service_code, start_date, end_date,
			search_query_key, total_schedules, schedules_payload, sync_status, last_error,
			fetched_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, NOW()
		) ON DUPLICATE KEY UPDATE
			carrier_integration_id = VALUES(carrier_integration_id),
			carrier_scac = VALUES(carrier_scac),
			vessel_imo_number = VALUES(vessel_imo_number),
			vessel_name = VALUES(vessel_name),
			carrier_service_code = VALUES(carrier_service_code),
			start_date = VALUES(start_date),
			end_date = VALUES(end_date),
			total_schedules = VALUES(total_schedules),
			schedules_payload = VALUES(schedules_payload),
			sync_status = VALUES(sync_status),
			last_error = VALUES(last_error),
			fetched_at = VALUES(fetched_at),
			updated_at = NOW()
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		record.OrgID,
		record.CarrierIntegrationID,
		carrierCode,
		carrierSCAC,
		record.VesselIMONumber,
		record.VesselName,
		record.CarrierServiceCode,
		record.StartDate,
		record.EndDate,
		strings.TrimSpace(record.SearchQueryKey),
		record.TotalSchedules,
		record.SchedulesPayload,
		record.SyncStatus,
		record.LastError,
		record.FetchedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save vessel schedules: %w", err)
	}

	return nil
}

// GetVesselSchedules retrieves a persisted vessel schedule by tenant, carrier, and search query key.
func (r *mysqlRepository) GetVesselSchedules(ctx context.Context, orgID int64, carrierCode, searchQueryKey string) (*domain.CarrierVesselScheduleRecord, error) {
	if orgID <= 0 {
		return nil, errors.New("org_id is required")
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       vessel_imo_number, vessel_name, carrier_service_code, start_date, end_date,
		       search_query_key, total_schedules, schedules_payload, sync_status, last_error,
		       fetched_at, created_at, updated_at
		FROM carrier_schedule_vessel_schedules
		WHERE org_id = ? AND carrier_code = ? AND search_query_key = ?
		LIMIT 1
	`

	var record domain.CarrierVesselScheduleRecord
	err := r.db.GetContext(
		ctx,
		&record,
		query,
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierCode)),
		strings.TrimSpace(searchQueryKey),
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get vessel schedules: %w", err)
	}

	if record.SchedulesPayload != "" && record.SchedulesPayload != "[]" && record.SchedulesPayload != "null" {
		var schedules []domain.CommercialServiceSchedule
		if jsonErr := json.Unmarshal([]byte(record.SchedulesPayload), &schedules); jsonErr == nil {
			record.Schedules = schedules
		}
	}

	return &record, nil
}

// ListVesselSchedules retrieves paginated vessel schedules for an organization.
func (r *mysqlRepository) ListVesselSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierVesselScheduleRecord, int, error) {
	if orgID <= 0 {
		return nil, 0, errors.New("org_id is required")
	}
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	carrierFilter := strings.ToUpper(strings.TrimSpace(carrierCode))

	countQuery := `
		SELECT COUNT(*)
		FROM carrier_schedule_vessel_schedules
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
	`
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, orgID, carrierFilter, carrierFilter); err != nil {
		return nil, 0, fmt.Errorf("failed to count vessel schedules: %w", err)
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, carrier_scac,
		       vessel_imo_number, vessel_name, carrier_service_code, start_date, end_date,
		       search_query_key, total_schedules, schedules_payload, sync_status, last_error,
		       fetched_at, created_at, updated_at
		FROM carrier_schedule_vessel_schedules
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
		ORDER BY fetched_at DESC
		LIMIT ? OFFSET ?
	`

	var records []domain.CarrierVesselScheduleRecord
	if err := r.db.SelectContext(ctx, &records, query, orgID, carrierFilter, carrierFilter, limit, offset); err != nil {
		return nil, 0, fmt.Errorf("failed to list vessel schedules: %w", err)
	}

	for i := range records {
		if records[i].SchedulesPayload != "" && records[i].SchedulesPayload != "[]" {
			var schedules []domain.CommercialServiceSchedule
			if jsonErr := json.Unmarshal([]byte(records[i].SchedulesPayload), &schedules); jsonErr == nil {
				records[i].Schedules = schedules
			}
		}
	}

	return records, total, nil
}

// UpdateScheduleSyncMetadata creates or updates synchronization metadata for a schedule type.
func (r *mysqlRepository) UpdateScheduleSyncMetadata(ctx context.Context, meta *domain.CarrierScheduleSyncMetadata) error {
	if meta == nil {
		return errors.New("cannot update nil sync metadata")
	}
	if meta.OrgID <= 0 {
		return errors.New("org_id is required for sync metadata")
	}

	carrierCode := strings.ToUpper(strings.TrimSpace(meta.CarrierCode))
	if carrierCode == "" {
		carrierCode = "ONE"
	}

	query := `
		INSERT INTO carrier_schedule_sync_metadata (
			org_id, carrier_integration_id, carrier_code, schedule_type,
			status, record_count, last_synced_at, last_error, sync_duration_ms, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			carrier_integration_id = VALUES(carrier_integration_id),
			status = VALUES(status),
			record_count = VALUES(record_count),
			last_synced_at = VALUES(last_synced_at),
			last_error = VALUES(last_error),
			sync_duration_ms = VALUES(sync_duration_ms),
			updated_at = NOW()
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		meta.OrgID,
		meta.CarrierIntegrationID,
		carrierCode,
		strings.ToUpper(strings.TrimSpace(meta.ScheduleType)),
		meta.Status,
		meta.RecordCount,
		meta.LastSyncedAt,
		meta.LastError,
		meta.SyncDurationMs,
	)
	if err != nil {
		return fmt.Errorf("failed to update schedule sync metadata: %w", err)
	}

	return nil
}

// GetScheduleSyncMetadata retrieves execution telemetry for a schedule type.
func (r *mysqlRepository) GetScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode, scheduleType string) (*domain.CarrierScheduleSyncMetadata, error) {
	if orgID <= 0 {
		return nil, errors.New("org_id is required")
	}

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, schedule_type,
		       status, record_count, last_synced_at, last_error, sync_duration_ms, created_at, updated_at
		FROM carrier_schedule_sync_metadata
		WHERE org_id = ? AND carrier_code = ? AND schedule_type = ?
		LIMIT 1
	`

	var meta domain.CarrierScheduleSyncMetadata
	err := r.db.GetContext(
		ctx,
		&meta,
		query,
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierCode)),
		strings.ToUpper(strings.TrimSpace(scheduleType)),
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get schedule sync metadata: %w", err)
	}

	return &meta, nil
}

// ListScheduleSyncMetadata retrieves all sync telemetry records for an organization.
func (r *mysqlRepository) ListScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string) ([]domain.CarrierScheduleSyncMetadata, error) {
	if orgID <= 0 {
		return nil, errors.New("org_id is required")
	}

	carrierFilter := strings.ToUpper(strings.TrimSpace(carrierCode))

	query := `
		SELECT id, org_id, carrier_integration_id, carrier_code, schedule_type,
		       status, record_count, last_synced_at, last_error, sync_duration_ms, created_at, updated_at
		FROM carrier_schedule_sync_metadata
		WHERE org_id = ? AND (? = '' OR carrier_code = ?)
		ORDER BY schedule_type ASC
	`

	var list []domain.CarrierScheduleSyncMetadata
	if err := r.db.SelectContext(ctx, &list, query, orgID, carrierFilter, carrierFilter); err != nil {
		return nil, fmt.Errorf("failed to list schedule sync metadata: %w", err)
	}

	return list, nil
}

