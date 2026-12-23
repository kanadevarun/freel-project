package service

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/carrier/repository"
)

func (s *carrierService) normalizeCarrier(carrier string) string {
	c := strings.ToUpper(strings.TrimSpace(carrier))
	if c == "" || c == "MSCU" {
		return "MSC"
	}
	if c == "ONEY" {
		return "ONE"
	}
	return c
}

func (s *carrierService) resolveReferentialAdapter(ctx context.Context, orgID int64, carrierCodeOrSCAC string) (adapters.CarrierAdapter, domain.DecryptedCredentials, domain.Environment, error) {
	norm := s.normalizeCarrier(carrierCodeOrSCAC)

	// 1. Check if tenant has an active carrier integration record
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, norm, domain.CapReferential)
	if err == nil && ci != nil && adapter != nil {
		return adapter, creds, ci.Environment, nil
	}

	// 2. Fallback: check registry for adapter and use system credentials if available
	scac := "MSCU"
	if norm != "MSC" {
		if p, errP := s.repo.GetProviderByCode(ctx, norm); errP == nil && p != nil && p.SCAC != "" {
			scac = p.SCAC
		}
	}

	adapter = s.registry.GetAdapterBySCAC(scac)
	if adapter != nil {
		if envKey := os.Getenv("MSC_API_SUBSCRIPTION_KEY"); envKey != "" {
			return adapter, domain.DecryptedCredentials{APIKey: envKey}, domain.EnvProduction, nil
		}
	}

	if err != nil {
		return nil, domain.DecryptedCredentials{}, "", err
	}
	return nil, domain.DecryptedCredentials{}, "", ErrIntegrationNotFound
}

// =============================================================================
// Equipment Activity Codes
// =============================================================================

func (s *carrierService) ListEquipmentActivities(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	carrier = s.normalizeCarrier(carrier)

	records, total, err := s.repo.ListEquipmentActivities(ctx, carrier, filter)
	if err != nil {
		return nil, 0, err
	}

	// Auto-seed/sync on first access if table is completely empty and no search filters were set
	if total == 0 && filter.Search == "" && filter.EventType == "" && filter.EquipmentStatus == "" {
		if _, syncErr := s.SyncEquipmentActivities(ctx, orgID, carrier); syncErr == nil {
			records, total, err = s.repo.ListEquipmentActivities(ctx, carrier, filter)
			if err != nil {
				return nil, 0, err
			}
		}
	}

	return records, total, nil
}

func (s *carrierService) SyncEquipmentActivities(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error) {
	carrier = s.normalizeCarrier(carrier)
	dataset := "EQUIPMENT_ACTIVITIES"

	adapter, creds, env, err := s.resolveReferentialAdapter(ctx, orgID, carrier)
	if err != nil {
		return nil, fmt.Errorf("cannot synchronize equipment activities: %w", err)
	}

	if !adapter.HasCapability(domain.CapReferential) {
		return nil, domain.NewIntegrationError(carrier, "SYNC_EQUIPMENT_ACTIVITIES", domain.ErrCodeUnsupported, "Carrier does not support referential master data", 400, false, nil)
	}

	_ = s.repo.UpdateReferentialSyncMetadata(ctx, carrier, dataset, "SYNCING", 0, nil)

	activities, err := adapter.GetEquipmentActivityCodes(ctx, creds, env)
	if err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateReferentialSyncMetadata(ctx, carrier, dataset, "FAILED", 0, &errMsg)
		return nil, fmt.Errorf("carrier failed to retrieve equipment activity codes: %w", err)
	}

	if err := s.repo.UpsertEquipmentActivities(ctx, carrier, activities); err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateReferentialSyncMetadata(ctx, carrier, dataset, "FAILED", 0, &errMsg)
		return nil, fmt.Errorf("failed to persist equipment activity codes: %w", err)
	}

	_ = s.repo.UpdateReferentialSyncMetadata(ctx, carrier, dataset, "SUCCESS", len(activities), nil)
	s.referentialCache.Invalidate(fmt.Sprintf("activities:%s", carrier))

	return &domain.ReferentialSyncResponse{
		CarrierCode: carrier,
		DatasetType: dataset,
		Status:      "SUCCESS",
		RecordCount: len(activities),
		SyncedAt:    time.Now().UTC(),
		Message:     fmt.Sprintf("Successfully synchronized %d equipment activity codes from %s", len(activities), carrier),
	}, nil
}

// =============================================================================
// Vessels
// =============================================================================

func (s *carrierService) SearchVessels(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error) {
	carrier = s.normalizeCarrier(carrier)

	// 1. Query database cache
	records, total, err := s.repo.ListVessels(ctx, carrier, filter)
	if err != nil {
		return nil, 0, err
	}

	if total > 0 || !liveLookup {
		return records, total, nil
	}

	// 2. Perform live lookup if requested and search parameter is suitable
	var vQuery domain.VesselQuery
	if filter.VesselImoNumber != "" {
		vQuery.VesselImoNumber = filter.VesselImoNumber
	} else if filter.VesselCallSign != "" {
		vQuery.VesselCallSign = filter.VesselCallSign
	} else if filter.VesselName != "" {
		vQuery.VesselName = filter.VesselName
	} else if filter.Search != "" {
		search := strings.TrimSpace(filter.Search)
		if len(search) >= 7 && len(search) <= 8 && strings.Trim(search, "0123456789") == "" {
			vQuery.VesselImoNumber = search
		} else if len(search) <= 10 && !strings.Contains(search, " ") {
			vQuery.VesselCallSign = search
		} else {
			vQuery.VesselName = search
		}
	} else {
		return records, total, nil
	}

	adapter, creds, env, err := s.resolveReferentialAdapter(ctx, orgID, carrier)
	if err != nil {
		return records, total, nil // Return empty local DB result without error if live lookup unavailable
	}

	if s.referentialCache != nil {
		key := fmt.Sprintf("vessels:%s:%s:%s:%s", carrier, vQuery.VesselName, vQuery.VesselImoNumber, vQuery.VesselCallSign)
		_, _ = s.referentialCache.Deduplicate(key, func() (interface{}, error) {
			vessels, err := adapter.GetVessels(ctx, creds, env, vQuery)
			if err == nil && len(vessels) > 0 {
				_ = s.repo.UpsertVessels(ctx, carrier, vessels)
			}
			return nil, err
		})
		return s.repo.ListVessels(ctx, carrier, filter)
	}

	vessels, err := adapter.GetVessels(ctx, creds, env, vQuery)
	if err == nil && len(vessels) > 0 {
		_ = s.repo.UpsertVessels(ctx, carrier, vessels)
		return s.repo.ListVessels(ctx, carrier, filter)
	}

	return records, total, nil
}

func (s *carrierService) GetVessel(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
	carrier = s.normalizeCarrier(carrier)
	id := strings.TrimSpace(identifier)

	// 1. Check local DB by IMO
	if record, err := s.repo.GetVesselByIMO(ctx, carrier, id); err == nil && record != nil {
		return record, nil
	}
	// 2. Check local DB by Call Sign
	if record, err := s.repo.GetVesselByCallSign(ctx, carrier, id); err == nil && record != nil {
		return record, nil
	}
	// 3. Check local DB by Name
	if record, err := s.repo.GetVesselByName(ctx, carrier, id); err == nil && record != nil {
		return record, nil
	}

	// 4. Live lookup fallback
	adapter, creds, env, err := s.resolveReferentialAdapter(ctx, orgID, carrier)
	if err != nil {
		return nil, repository.ErrNotFound
	}

	var vQuery domain.VesselQuery
	if len(id) >= 7 && len(id) <= 8 && strings.Trim(id, "0123456789") == "" {
		vQuery.VesselImoNumber = id
	} else if len(id) <= 10 && !strings.Contains(id, " ") {
		vQuery.VesselCallSign = id
	} else {
		vQuery.VesselName = id
	}

	vessels, err := adapter.GetVessels(ctx, creds, env, vQuery)
	if err != nil || len(vessels) == 0 {
		return nil, repository.ErrNotFound
	}

	_ = s.repo.UpsertVessels(ctx, carrier, vessels)
	return s.repo.GetVesselByIMO(ctx, carrier, vessels[0].VesselImoNumber)
}

// =============================================================================
// UN Location Codes
// =============================================================================

func (s *carrierService) SearchUNLocationCodes(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error) {
	carrier = s.normalizeCarrier(carrier)

	records, total, err := s.repo.ListUNLocationCodes(ctx, carrier, filter)
	if err != nil {
		return nil, 0, err
	}

	if total > 0 || !liveLookup {
		return records, total, nil
	}

	// If search term is a 5-char code, attempt live lookup
	searchTerm := strings.ToUpper(strings.TrimSpace(filter.Search))
	if len(searchTerm) == 5 {
		if rec, err := s.GetUNLocationCode(ctx, orgID, carrier, searchTerm); err == nil && rec != nil {
			return []domain.ReferentialUNLocationRecord{*rec}, 1, nil
		}
	}

	return records, total, nil
}

func (s *carrierService) GetUNLocationCode(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	carrier = s.normalizeCarrier(carrier)
	code := strings.ToUpper(strings.TrimSpace(unLocode))

	// 1. Check local DB
	if record, err := s.repo.GetUNLocationCode(ctx, carrier, code); err == nil && record != nil {
		return record, nil
	}

	// 2. Live lookup fallback
	adapter, creds, env, err := s.resolveReferentialAdapter(ctx, orgID, carrier)
	if err != nil {
		return nil, repository.ErrNotFound
	}

	if s.referentialCache != nil {
		key := fmt.Sprintf("unlocode:%s:%s", carrier, code)
		_, _ = s.referentialCache.Deduplicate(key, func() (interface{}, error) {
			items, err := adapter.GetUNLocationCodes(ctx, creds, env, code)
			if err == nil && len(items) > 0 {
				_ = s.repo.UpsertUNLocationCodes(ctx, carrier, items)
			}
			return nil, err
		})
		return s.repo.GetUNLocationCode(ctx, carrier, code)
	}

	items, err := adapter.GetUNLocationCodes(ctx, creds, env, code)
	if err != nil || len(items) == 0 {
		return nil, repository.ErrNotFound
	}

	_ = s.repo.UpsertUNLocationCodes(ctx, carrier, items)
	return s.repo.GetUNLocationCode(ctx, carrier, code)
}

// =============================================================================
// Harmonized System (HS) Codes
// =============================================================================

func (s *carrierService) SearchHarmonizedSystemCodes(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error) {
	carrier = s.normalizeCarrier(carrier)

	records, total, err := s.repo.ListHarmonizedSystemCodes(ctx, carrier, filter)
	if err != nil {
		return nil, 0, err
	}

	if total > 0 || !liveLookup {
		return records, total, nil
	}

	// If search term or prefix is a 6-digit code, attempt live lookup
	searchTerm := strings.TrimSpace(filter.Search)
	if searchTerm == "" && len(strings.TrimSpace(filter.Prefix)) == 6 {
		searchTerm = strings.TrimSpace(filter.Prefix)
	}
	if len(searchTerm) == 6 && strings.Trim(searchTerm, "0123456789") == "" {
		if rec, err := s.GetHarmonizedSystemCode(ctx, orgID, carrier, searchTerm); err == nil && rec != nil {
			return []domain.ReferentialHSCodeRecord{*rec}, 1, nil
		}
	}

	return records, total, nil
}

func (s *carrierService) GetHarmonizedSystemCode(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	carrier = s.normalizeCarrier(carrier)
	code := strings.TrimSpace(hsCode)

	// 1. Check local DB
	if record, err := s.repo.GetHarmonizedSystemCode(ctx, carrier, code); err == nil && record != nil {
		return record, nil
	}

	// 2. Live lookup fallback
	adapter, creds, env, err := s.resolveReferentialAdapter(ctx, orgID, carrier)
	if err != nil {
		return nil, repository.ErrNotFound
	}

	if s.referentialCache != nil {
		key := fmt.Sprintf("hscode:%s:%s", carrier, code)
		_, _ = s.referentialCache.Deduplicate(key, func() (interface{}, error) {
			items, err := adapter.GetHarmonizedSystemCodes(ctx, creds, env, code)
			if err == nil && len(items) > 0 {
				_ = s.repo.UpsertHarmonizedSystemCodes(ctx, carrier, items)
			}
			return nil, err
		})
		return s.repo.GetHarmonizedSystemCode(ctx, carrier, code)
	}

	items, err := adapter.GetHarmonizedSystemCodes(ctx, creds, env, code)
	if err != nil || len(items) == 0 {
		return nil, repository.ErrNotFound
	}

	_ = s.repo.UpsertHarmonizedSystemCodes(ctx, carrier, items)
	return s.repo.GetHarmonizedSystemCode(ctx, carrier, code)
}

// =============================================================================
// Sync Metadata Status
// =============================================================================

func (s *carrierService) GetReferentialSyncStatus(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error) {
	carrier = s.normalizeCarrier(carrier)
	return s.repo.ListReferentialSyncMetadata(ctx, carrier)
}
