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
// Equipment Activity Codes
// =============================================================================

func (r *mysqlRepository) UpsertEquipmentActivities(ctx context.Context, carrierCode string, activities []domain.EquipmentActivityCode) error {
	if len(activities) == 0 {
		return nil
	}
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin tx for equipment activities upsert: %w", err)
	}
	defer tx.Rollback()

	query := `
		INSERT INTO carrier_referential_equipment_activities (
			carrier_code, activity_code, description, glossary, event_type, 
			event_classifier, transport_mode, facility_type, equipment_status, 
			shipment_status, edi_mappings, raw_payload, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			description = VALUES(description),
			glossary = VALUES(glossary),
			event_type = VALUES(event_type),
			event_classifier = VALUES(event_classifier),
			transport_mode = VALUES(transport_mode),
			facility_type = VALUES(facility_type),
			equipment_status = VALUES(equipment_status),
			shipment_status = VALUES(shipment_status),
			edi_mappings = VALUES(edi_mappings),
			raw_payload = VALUES(raw_payload),
			updated_at = NOW()
	`

	stmt, err := tx.PreparexContext(ctx, query)
	if err != nil {
		return fmt.Errorf("failed to prepare equipment activities statement: %w", err)
	}
	defer stmt.Close()

	for idx, act := range activities {
		var glossary *string
		if act.Glossary != "" {
			g := act.Glossary
			glossary = &g
		}

		var eventType, eventClassifier, transportMode, facilityType, equipStatus *string
		var shipmentStatus *string
		if act.DcsaSetup != nil {
			if act.DcsaSetup.EventType != "" {
				et := act.DcsaSetup.EventType
				eventType = &et
			}
			if act.DcsaSetup.EventClassifier != "" {
				ec := act.DcsaSetup.EventClassifier
				eventClassifier = &ec
			}
			if act.DcsaSetup.TransportMode != "" {
				tm := act.DcsaSetup.TransportMode
				transportMode = &tm
			}
			if act.DcsaSetup.FacilityType != "" {
				ft := act.DcsaSetup.FacilityType
				facilityType = &ft
			}
			if act.DcsaSetup.EquipmentStatus != "" {
				es := act.DcsaSetup.EquipmentStatus
				equipStatus = &es
			}
			shipmentStatus = act.DcsaSetup.ShipmentStatus
		}

		// Generate stable unique activity code
		activityCode := fmt.Sprintf("ACT_%03d", idx+1)

		ediJSON, err := json.Marshal(act.EdiMappings)
		if err != nil {
			ediJSON = []byte("[]")
		}
		rawJSON, err := json.Marshal(act)
		if err != nil {
			rawJSON = []byte("{}")
		}

		if _, err := stmt.ExecContext(ctx,
			carrierCode, activityCode, act.Description, glossary,
			eventType, eventClassifier, transportMode, facilityType, equipStatus,
			shipmentStatus, ediJSON, rawJSON,
		); err != nil {
			return fmt.Errorf("failed to upsert equipment activity %s: %w", activityCode, err)
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) ListEquipmentActivities(ctx context.Context, carrierCode string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	where := []string{"carrier_code = ?"}
	args := []interface{}{carrierCode}

	if filter.Search != "" {
		where = append(where, "(description LIKE ? OR glossary LIKE ? OR activity_code LIKE ? OR equipment_status LIKE ?)")
		pattern := "%" + strings.TrimSpace(filter.Search) + "%"
		args = append(args, pattern, pattern, pattern, pattern)
	}
	if filter.EventType != "" {
		where = append(where, "event_type = ?")
		args = append(args, strings.TrimSpace(filter.EventType))
	}
	if filter.EquipmentStatus != "" {
		where = append(where, "equipment_status = ?")
		args = append(args, strings.TrimSpace(filter.EquipmentStatus))
	}

	whereClause := strings.Join(where, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_referential_equipment_activities WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count equipment activities: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, carrier_code, activity_code, description, glossary,
		       event_type, event_classifier, transport_mode, facility_type,
		       equipment_status, shipment_status, edi_mappings, raw_payload,
		       created_at, updated_at
		FROM carrier_referential_equipment_activities
		WHERE %s
		ORDER BY id ASC
		LIMIT ? OFFSET ?
	`, whereClause)

	selectArgs := append(args, limit, offset)
	var records []domain.ReferentialActivityRecord
	if err := r.db.SelectContext(ctx, &records, selectQuery, selectArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to list equipment activities: %w", err)
	}

	return records, total, nil
}

func (r *mysqlRepository) GetEquipmentActivity(ctx context.Context, carrierCode string, activityCode string) (*domain.ReferentialActivityRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, activity_code, description, glossary,
		       event_type, event_classifier, transport_mode, facility_type,
		       equipment_status, shipment_status, edi_mappings, raw_payload,
		       created_at, updated_at
		FROM carrier_referential_equipment_activities
		WHERE carrier_code = ? AND activity_code = ?
		LIMIT 1
	`
	var record domain.ReferentialActivityRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, activityCode); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get equipment activity %s: %w", activityCode, err)
	}
	return &record, nil
}

// =============================================================================
// Vessels
// =============================================================================

func (r *mysqlRepository) UpsertVessels(ctx context.Context, carrierCode string, vessels []domain.Vessel) error {
	if len(vessels) == 0 {
		return nil
	}
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin tx for vessels upsert: %w", err)
	}
	defer tx.Rollback()

	query := `
		INSERT INTO carrier_referential_vessels (
			carrier_code, vessel_imo_number, vessel_name, vessel_flag, 
			vessel_call_sign, status, raw_payload, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			vessel_name = VALUES(vessel_name),
			vessel_flag = VALUES(vessel_flag),
			vessel_call_sign = VALUES(vessel_call_sign),
			status = VALUES(status),
			raw_payload = VALUES(raw_payload),
			updated_at = NOW()
	`

	stmt, err := tx.PreparexContext(ctx, query)
	if err != nil {
		return fmt.Errorf("failed to prepare vessels statement: %w", err)
	}
	defer stmt.Close()

	for _, v := range vessels {
		imo := strings.TrimSpace(v.VesselImoNumber)
		name := strings.TrimSpace(v.VesselName)
		if imo == "" || name == "" {
			continue
		}

		var flag, callSign, status *string
		if v.VesselFlag != "" {
			f := v.VesselFlag
			flag = &f
		}
		if v.VesselCallSignNumber != "" {
			cs := v.VesselCallSignNumber
			callSign = &cs
		}
		if v.Status != "" {
			s := v.Status
			status = &s
		}

		rawJSON, err := json.Marshal(v)
		if err != nil {
			rawJSON = []byte("{}")
		}

		if _, err := stmt.ExecContext(ctx,
			carrierCode, imo, name, flag, callSign, status, rawJSON,
		); err != nil {
			return fmt.Errorf("failed to upsert vessel %s: %w", imo, err)
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) ListVessels(ctx context.Context, carrierCode string, filter domain.VesselSearchFilter) ([]domain.ReferentialVesselRecord, int, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	where := []string{"carrier_code = ?"}
	args := []interface{}{carrierCode}

	if filter.Search != "" {
		where = append(where, "(vessel_name LIKE ? OR vessel_imo_number LIKE ? OR vessel_call_sign LIKE ?)")
		pattern := "%" + strings.TrimSpace(filter.Search) + "%"
		args = append(args, pattern, pattern, pattern)
	}
	if filter.VesselName != "" {
		where = append(where, "vessel_name LIKE ?")
		args = append(args, "%"+strings.TrimSpace(filter.VesselName)+"%")
	}
	if filter.VesselImoNumber != "" {
		where = append(where, "vessel_imo_number = ?")
		args = append(args, strings.TrimSpace(filter.VesselImoNumber))
	}
	if filter.VesselCallSign != "" {
		where = append(where, "vessel_call_sign = ?")
		args = append(args, strings.TrimSpace(filter.VesselCallSign))
	}
	if filter.Status != "" {
		where = append(where, "status = ?")
		args = append(args, strings.TrimSpace(filter.Status))
	}

	whereClause := strings.Join(where, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_referential_vessels WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count vessels: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, carrier_code, vessel_imo_number, vessel_name, vessel_flag,
		       vessel_call_sign, status, raw_payload, created_at, updated_at
		FROM carrier_referential_vessels
		WHERE %s
		ORDER BY vessel_name ASC
		LIMIT ? OFFSET ?
	`, whereClause)

	selectArgs := append(args, limit, offset)
	var records []domain.ReferentialVesselRecord
	if err := r.db.SelectContext(ctx, &records, selectQuery, selectArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to list vessels: %w", err)
	}

	return records, total, nil
}

func (r *mysqlRepository) GetVesselByIMO(ctx context.Context, carrierCode string, imoNumber string) (*domain.ReferentialVesselRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, vessel_imo_number, vessel_name, vessel_flag,
		       vessel_call_sign, status, raw_payload, created_at, updated_at
		FROM carrier_referential_vessels
		WHERE carrier_code = ? AND vessel_imo_number = ?
		LIMIT 1
	`
	var record domain.ReferentialVesselRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, strings.TrimSpace(imoNumber)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get vessel by IMO %s: %w", imoNumber, err)
	}
	return &record, nil
}

func (r *mysqlRepository) GetVesselByName(ctx context.Context, carrierCode string, vesselName string) (*domain.ReferentialVesselRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, vessel_imo_number, vessel_name, vessel_flag,
		       vessel_call_sign, status, raw_payload, created_at, updated_at
		FROM carrier_referential_vessels
		WHERE carrier_code = ? AND vessel_name = ?
		LIMIT 1
	`
	var record domain.ReferentialVesselRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, strings.TrimSpace(vesselName)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get vessel by name %s: %w", vesselName, err)
	}
	return &record, nil
}

func (r *mysqlRepository) GetVesselByCallSign(ctx context.Context, carrierCode string, callSign string) (*domain.ReferentialVesselRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, vessel_imo_number, vessel_name, vessel_flag,
		       vessel_call_sign, status, raw_payload, created_at, updated_at
		FROM carrier_referential_vessels
		WHERE carrier_code = ? AND vessel_call_sign = ?
		LIMIT 1
	`
	var record domain.ReferentialVesselRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, strings.TrimSpace(callSign)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get vessel by call sign %s: %w", callSign, err)
	}
	return &record, nil
}

// =============================================================================
// UN Location Codes
// =============================================================================

func (r *mysqlRepository) UpsertUNLocationCodes(ctx context.Context, carrierCode string, unLocodes []domain.UNLocationCode) error {
	if len(unLocodes) == 0 {
		return nil
	}
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin tx for UN/LOCODEs upsert: %w", err)
	}
	defer tx.Rollback()

	query := `
		INSERT INTO carrier_referential_unlocodes (
			carrier_code, un_location_code, country_code, location_code, 
			location_name, status, raw_payload, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			country_code = VALUES(country_code),
			location_code = VALUES(location_code),
			location_name = VALUES(location_name),
			status = VALUES(status),
			raw_payload = VALUES(raw_payload),
			updated_at = NOW()
	`

	stmt, err := tx.PreparexContext(ctx, query)
	if err != nil {
		return fmt.Errorf("failed to prepare UN/LOCODE statement: %w", err)
	}
	defer stmt.Close()

	for _, u := range unLocodes {
		code := strings.TrimSpace(u.UNLocationCode)
		if code == "" {
			continue
		}

		country := u.CountryCode
		if country == "" && len(code) >= 2 {
			country = code[:2]
		}
		loc := u.LocationCode
		if loc == "" && len(code) >= 5 {
			loc = code[2:]
		}

		var status *string
		if u.Status != "" {
			s := u.Status
			status = &s
		}

		rawJSON, err := json.Marshal(u)
		if err != nil {
			rawJSON = []byte("{}")
		}

		if _, err := stmt.ExecContext(ctx,
			carrierCode, code, country, loc, u.LocationName, status, rawJSON,
		); err != nil {
			return fmt.Errorf("failed to upsert UN/LOCODE %s: %w", code, err)
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) ListUNLocationCodes(ctx context.Context, carrierCode string, filter domain.UNLocationFilter) ([]domain.ReferentialUNLocationRecord, int, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	where := []string{"carrier_code = ?"}
	args := []interface{}{carrierCode}

	if filter.Search != "" {
		where = append(where, "(un_location_code LIKE ? OR location_name LIKE ?)")
		pattern := "%" + strings.TrimSpace(filter.Search) + "%"
		args = append(args, pattern, pattern)
	}
	if filter.CountryCode != "" {
		where = append(where, "country_code = ?")
		args = append(args, strings.TrimSpace(filter.CountryCode))
	}
	if filter.Status != "" {
		where = append(where, "status = ?")
		args = append(args, strings.TrimSpace(filter.Status))
	}

	whereClause := strings.Join(where, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_referential_unlocodes WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count UN/LOCODEs: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, carrier_code, un_location_code, country_code, location_code,
		       location_name, status, raw_payload, created_at, updated_at
		FROM carrier_referential_unlocodes
		WHERE %s
		ORDER BY un_location_code ASC
		LIMIT ? OFFSET ?
	`, whereClause)

	selectArgs := append(args, limit, offset)
	var records []domain.ReferentialUNLocationRecord
	if err := r.db.SelectContext(ctx, &records, selectQuery, selectArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to list UN/LOCODEs: %w", err)
	}

	return records, total, nil
}

func (r *mysqlRepository) GetUNLocationCode(ctx context.Context, carrierCode string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, un_location_code, country_code, location_code,
		       location_name, status, raw_payload, created_at, updated_at
		FROM carrier_referential_unlocodes
		WHERE carrier_code = ? AND un_location_code = ?
		LIMIT 1
	`
	var record domain.ReferentialUNLocationRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, strings.TrimSpace(unLocode)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get UN/LOCODE %s: %w", unLocode, err)
	}
	return &record, nil
}

// =============================================================================
// Harmonized System (HS) Codes
// =============================================================================

func (r *mysqlRepository) UpsertHarmonizedSystemCodes(ctx context.Context, carrierCode string, hsCodes []domain.HarmonizedSystemCode) error {
	if len(hsCodes) == 0 {
		return nil
	}
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin tx for HS codes upsert: %w", err)
	}
	defer tx.Rollback()

	query := `
		INSERT INTO carrier_referential_hs_codes (
			carrier_code, hs_code, code_description, status, raw_payload, updated_at
		) VALUES (
			?, ?, ?, ?, ?, NOW()
		) ON DUPLICATE KEY UPDATE
			code_description = VALUES(code_description),
			status = VALUES(status),
			raw_payload = VALUES(raw_payload),
			updated_at = NOW()
	`

	stmt, err := tx.PreparexContext(ctx, query)
	if err != nil {
		return fmt.Errorf("failed to prepare HS codes statement: %w", err)
	}
	defer stmt.Close()

	for _, h := range hsCodes {
		code := strings.TrimSpace(h.HarmonizedSystemCode)
		if code == "" {
			continue
		}

		var status *string
		if h.Status != "" {
			s := h.Status
			status = &s
		}

		rawJSON, err := json.Marshal(h)
		if err != nil {
			rawJSON = []byte("{}")
		}

		if _, err := stmt.ExecContext(ctx,
			carrierCode, code, h.CodeDescription, status, rawJSON,
		); err != nil {
			return fmt.Errorf("failed to upsert HS code %s: %w", code, err)
		}
	}

	return tx.Commit()
}

func (r *mysqlRepository) ListHarmonizedSystemCodes(ctx context.Context, carrierCode string, filter domain.HSCodeFilter) ([]domain.ReferentialHSCodeRecord, int, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}

	where := []string{"carrier_code = ?"}
	args := []interface{}{carrierCode}

	if filter.Search != "" {
		where = append(where, "(hs_code LIKE ? OR code_description LIKE ?)")
		pattern := "%" + strings.TrimSpace(filter.Search) + "%"
		args = append(args, pattern, pattern)
	}
	if filter.Prefix != "" {
		where = append(where, "hs_code LIKE ?")
		args = append(args, strings.TrimSpace(filter.Prefix)+"%")
	}
	if filter.Status != "" {
		where = append(where, "status = ?")
		args = append(args, strings.TrimSpace(filter.Status))
	}

	whereClause := strings.Join(where, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_referential_hs_codes WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count HS codes: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, carrier_code, hs_code, code_description, status,
		       raw_payload, created_at, updated_at
		FROM carrier_referential_hs_codes
		WHERE %s
		ORDER BY hs_code ASC
		LIMIT ? OFFSET ?
	`, whereClause)

	selectArgs := append(args, limit, offset)
	var records []domain.ReferentialHSCodeRecord
	if err := r.db.SelectContext(ctx, &records, selectQuery, selectArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to list HS codes: %w", err)
	}

	return records, total, nil
}

func (r *mysqlRepository) GetHarmonizedSystemCode(ctx context.Context, carrierCode string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, hs_code, code_description, status,
		       raw_payload, created_at, updated_at
		FROM carrier_referential_hs_codes
		WHERE carrier_code = ? AND hs_code = ?
		LIMIT 1
	`
	var record domain.ReferentialHSCodeRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, strings.TrimSpace(hsCode)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get HS code %s: %w", hsCode, err)
	}
	return &record, nil
}

// =============================================================================
// Synchronization Metadata
// =============================================================================

func (r *mysqlRepository) GetReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string) (*domain.ReferentialSyncMetadataRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, dataset_type, status, record_count,
		       last_synced_at, last_error, created_at, updated_at
		FROM carrier_referential_sync_metadata
		WHERE carrier_code = ? AND dataset_type = ?
		LIMIT 1
	`
	var record domain.ReferentialSyncMetadataRecord
	if err := r.db.GetContext(ctx, &record, query, carrierCode, datasetType); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return &domain.ReferentialSyncMetadataRecord{
				CarrierCode: carrierCode,
				DatasetType: datasetType,
				Status:      "NEVER_SYNCED",
				RecordCount: 0,
			}, nil
		}
		return nil, fmt.Errorf("failed to get referential sync metadata: %w", err)
	}
	return &record, nil
}

func (r *mysqlRepository) ListReferentialSyncMetadata(ctx context.Context, carrierCode string) ([]domain.ReferentialSyncMetadataRecord, error) {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		SELECT id, carrier_code, dataset_type, status, record_count,
		       last_synced_at, last_error, created_at, updated_at
		FROM carrier_referential_sync_metadata
		WHERE carrier_code = ?
		ORDER BY dataset_type ASC
	`
	var records []domain.ReferentialSyncMetadataRecord
	if err := r.db.SelectContext(ctx, &records, query, carrierCode); err != nil {
		return nil, fmt.Errorf("failed to list referential sync metadata: %w", err)
	}
	return records, nil
}

func (r *mysqlRepository) UpdateReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string, status string, count int, lastErr *string) error {
	if carrierCode == "" {
		carrierCode = "MSC"
	}
	query := `
		INSERT INTO carrier_referential_sync_metadata (
			carrier_code, dataset_type, status, record_count, last_synced_at, last_error, updated_at
		) VALUES (
			?, ?, ?, ?, NOW(), ?, NOW()
		) ON DUPLICATE KEY UPDATE
			status = VALUES(status),
			record_count = VALUES(record_count),
			last_synced_at = IF(VALUES(status) = 'SUCCESS', NOW(), last_synced_at),
			last_error = VALUES(last_error),
			updated_at = NOW()
	`
	_, err := r.db.ExecContext(ctx, query, carrierCode, datasetType, status, count, lastErr)
	if err != nil {
		return fmt.Errorf("failed to update referential sync metadata for %s: %w", datasetType, err)
	}
	return nil
}
