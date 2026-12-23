package service

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
)

// =============================================================================
// Carrier API Consumption Service Layer (Task 2 & 3)
// =============================================================================

// GetCarrierConsumption retrieves normalized consumption metrics for a specific carrier.
func (s *carrierService) GetCarrierConsumption(
	ctx context.Context,
	orgID int64,
	carrierCode string,
	filter domain.ConsumptionFilter,
) (*domain.NormalizedConsumptionReport, error) {
	if orgID <= 0 {
		return nil, domain.NewIntegrationError("COMMON", "GET_CONSUMPTION", domain.ErrCodeInvalidRequest, "Invalid organization ID", 400, false, nil)
	}

	carrierCode = strings.ToUpper(strings.TrimSpace(carrierCode))
	if carrierCode == "" {
		return nil, domain.NewIntegrationError("COMMON", "GET_CONSUMPTION", domain.ErrCodeInvalidRequest, "Carrier code is required", 400, false, nil)
	}
	filter.Carrier = carrierCode

	if err := filter.Validate(); err != nil {
		return nil, err
	}

	// Auto-detect effective reporting source: if carrier does not support provider reporting, route to OBSERVED_INTERNAL
	adapter := s.registry.GetAdapterBySCAC(carrierCode)
	if adapter == nil {
		if a, ok := s.registry.GetAdapter(carrierCode); ok {
			adapter = a
		}
	}
	if filter.Source == domain.SourceProviderReported && (adapter == nil || !adapter.SupportsProviderReporting()) {
		filter.Source = domain.SourceObservedInternal
	}

	env := filter.Environment
	if env == "" {
		env = domain.EnvProduction
	}

	cacheKey := fmt.Sprintf("org:%d:carrier:%s:src:%s:period:%s:start:%s:end:%s:env:%s",
		orgID, carrierCode, filter.Source, filter.Period, filter.StartDate, filter.EndDate, env)

	// 1. Check in-memory cache if bypass is not requested
	if !filter.BypassCache && s.consumptionCache != nil {
		if cached, ok := s.consumptionCache.Get(cacheKey); ok {
			return cached, nil
		}
	}

	// 2. Check persistent database snapshots (Migration 135)
	var startDatePtr, endDatePtr *string
	if filter.StartDate != "" {
		sDate := filter.StartDate
		startDatePtr = &sDate
	}
	if filter.EndDate != "" {
		eDate := filter.EndDate
		endDatePtr = &eDate
	}

	if !filter.BypassCache && s.repo != nil {
		if snap, err := s.repo.GetConsumptionSnapshot(ctx, orgID, carrierCode, filter.Source, filter.Period, startDatePtr, endDatePtr); err == nil && snap != nil {
			// If snapshot was fetched recently (within 10 minutes), reuse it
			if time.Since(snap.FetchedAt) < 10*time.Minute {
				report := snap.ToNormalizedReport()
				if s.consumptionCache != nil {
					s.consumptionCache.Set(cacheKey, report, 0)
				}
				return report, nil
			}
		}
	}

	// 3. Singleflight deduplication for external/synthesis calls
	if s.consumptionCache != nil {
		res, err := s.consumptionCache.Do(cacheKey, func() (*domain.NormalizedConsumptionReport, error) {
			return s.fetchAndPersistCarrierConsumption(ctx, orgID, carrierCode, filter, env, startDatePtr, endDatePtr)
		})
		if err == nil && res != nil {
			s.consumptionCache.Set(cacheKey, res, 0)
		}
		return res, err
	}

	res, err := s.fetchAndPersistCarrierConsumption(ctx, orgID, carrierCode, filter, env, startDatePtr, endDatePtr)
	if err == nil && res != nil && s.consumptionCache != nil {
		s.consumptionCache.Set(cacheKey, res, 0)
	}
	return res, err
}

func (s *carrierService) fetchAndPersistCarrierConsumption(
	ctx context.Context,
	orgID int64,
	carrierCode string,
	filter domain.ConsumptionFilter,
	env domain.Environment,
	startDatePtr, endDatePtr *string,
) (*domain.NormalizedConsumptionReport, error) {
	// Look up tenant carrier integration
	ci, err := s.findIntegrationByCode(ctx, orgID, carrierCode, env)
	if err != nil {
		return nil, err
	}

	var adapter adapters.CarrierAdapter
	if ci.CarrierSCAC != "" {
		adapter = s.registry.GetAdapterBySCAC(ci.CarrierSCAC)
	}
	if adapter == nil {
		if a, ok := s.registry.GetAdapter(carrierCode); ok {
			adapter = a
		}
	}
	if adapter == nil {
		return nil, domain.NewIntegrationError(carrierCode, "GET_CONSUMPTION", domain.ErrCodeInvalidConfig, fmt.Sprintf("Unsupported carrier: %s", carrierCode), 400, false, nil)
	}

	var report *domain.NormalizedConsumptionReport

	// Check if carrier supports native provider reporting (e.g. MSC)
	if filter.Source == domain.SourceProviderReported && adapter.SupportsProviderReporting() {
		decryptedCreds, decErr := s.decryptCredentials(ci)
		if decErr != nil {
			return nil, decErr
		}

		providerReport, repErr := adapter.GetConsumptionReport(ctx, decryptedCreds, env, filter)
		if repErr != nil {
			// Record failure in sync metadata if repo available
			if s.repo != nil {
				errMsg := repErr.Error()
				_ = s.repo.UpdateConsumptionSyncMetadata(ctx, &domain.ConsumptionSyncMetadataRecord{
					OrgID:           orgID,
					CarrierCode:     carrierCode,
					ReportingSource: domain.SourceProviderReported,
					Status:          "FAILED",
					LastError:       &errMsg,
				})
			}
			return nil, repErr
		}
		report = providerReport
	} else {
		// Non-reporting carriers (Maersk, CMA CGM, Hapag-Lloyd) or explicit OBSERVED_INTERNAL
		observedReport, obsErr := s.getObservedConsumptionReport(ctx, orgID, carrierCode, filter)
		if obsErr != nil {
			return nil, obsErr
		}
		report = observedReport
	}

	if report.CarrierName == "" && ci.CarrierName != nil {
		report.CarrierName = *ci.CarrierName
	}

	// 4. Persist snapshot & update sync metadata in database
	if s.repo != nil {
		snapshotRecord := domain.FromNormalizedReport(orgID, report)
		if err := s.repo.SaveConsumptionSnapshot(ctx, snapshotRecord); err != nil {
			log.Printf("[CONSUMPTION_REPO] Warning: Failed to persist consumption snapshot for %s: %v", carrierCode, err)
		}

		now := time.Now().UTC()
		_ = s.repo.UpdateConsumptionSyncMetadata(ctx, &domain.ConsumptionSyncMetadataRecord{
			OrgID:           orgID,
			CarrierCode:     carrierCode,
			ReportingSource: report.ReportingSource,
			Status:          "SUCCESS",
			LastSyncedAt:    &now,
		})
	}

	return report, nil
}

// GetConsumptionOverview returns cross-carrier aggregated consumption summary.
func (s *carrierService) GetConsumptionOverview(
	ctx context.Context,
	orgID int64,
	filter domain.ConsumptionFilter,
) (*domain.ConsumptionOverview, error) {
	if orgID <= 0 {
		return nil, domain.NewIntegrationError("COMMON", "GET_CONSUMPTION_OVERVIEW", domain.ErrCodeInvalidRequest, "Invalid organization ID", 400, false, nil)
	}

	if err := filter.Validate(); err != nil {
		return nil, err
	}

	integrations, err := s.repo.ListIntegrations(ctx, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to list integrations: %w", err)
	}

	var sDatePtr, eDatePtr *string
	if filter.StartDate != "" {
		sDate := filter.StartDate
		sDatePtr = &sDate
	}
	if filter.EndDate != "" {
		eDate := filter.EndDate
		eDatePtr = &eDate
	}

	overview := &domain.ConsumptionOverview{
		Period:           filter.Period,
		StartDate:        sDatePtr,
		EndDate:          eDatePtr,
		CarrierSummaries: make([]domain.NormalizedConsumptionReport, 0),
		LastUpdated:      time.Now().UTC(),
	}

	var totalCalls, totalSuccess, totalFailed int64

	for _, ci := range integrations {
		if !ci.IsEnabled {
			continue
		}

		carrierReport, err := s.GetCarrierConsumption(ctx, orgID, ci.CarrierSCAC, filter)
		if err != nil {
			log.Printf("[CONSUMPTION_OVERVIEW] Failed to query %s for org %d: %v", ci.CarrierSCAC, orgID, err)
			continue
		}

		overview.CarrierSummaries = append(overview.CarrierSummaries, *carrierReport)
		totalCalls += carrierReport.TotalRequests
		totalSuccess += carrierReport.SuccessfulRequests
		totalFailed += carrierReport.FailedRequests
	}

	overview.TotalRequests = totalCalls
	overview.SuccessfulRequests = totalSuccess
	overview.FailedRequests = totalFailed

	// Calculate aggregate percentages from underlying counts (Rule 1 & 2: Never add percentages together)
	if totalCalls > 0 {
		overview.SuccessPercentage = float64(int64((float64(totalSuccess)/float64(totalCalls))*10000+0.5)) / 100.0
		overview.ErrorPercentage = float64(int64((float64(totalFailed)/float64(totalCalls))*10000+0.5)) / 100.0
	} else {
		overview.SuccessPercentage = 0.0
		overview.ErrorPercentage = 0.0
	}

	return overview, nil
}

// GetConsumptionAPIBreakdown aggregates consumption metrics grouped by carrier and API name.
func (s *carrierService) GetConsumptionAPIBreakdown(
	ctx context.Context,
	orgID int64,
	filter domain.ConsumptionFilter,
) (*domain.ConsumptionAPIBreakdownResponse, error) {
	if orgID <= 0 {
		return nil, domain.NewIntegrationError("COMMON", "GET_API_BREAKDOWN", domain.ErrCodeInvalidRequest, "Invalid organization ID", 400, false, nil)
	}

	if err := filter.Validate(); err != nil {
		return nil, err
	}

	// 1. Try querying persisted endpoint metrics from database
	if s.repo != nil {
		epMetrics, err := s.repo.ListEndpointMetrics(ctx, orgID, filter)
		if err == nil && len(epMetrics) > 0 {
			return s.aggregateEndpointMetrics(epMetrics, filter)
		}
	}

	// 2. Fallback: Aggregate from current carrier consumption reports
	overview, err := s.GetConsumptionOverview(ctx, orgID, filter)
	if err != nil {
		return nil, err
	}

	apiMap := make(map[string]*domain.APIBreakdownItem)
	var totalRequests, totalSuccess, totalFailed int64

	for _, carrier := range overview.CarrierSummaries {
		for _, ep := range carrier.Endpoints {
			if filter.APIName != "" && !strings.EqualFold(filter.APIName, ep.APIName) {
				continue
			}

			key := fmt.Sprintf("%s:%s", carrier.CarrierCode, ep.APIName)
			item, exists := apiMap[key]
			if !exists {
				item = &domain.APIBreakdownItem{
					CarrierCode:     carrier.CarrierCode,
					APIName:         ep.APIName,
					ReportingSource: carrier.ReportingSource,
					Period:          filter.Period,
				}
				apiMap[key] = item
			}

			item.TotalRequests += ep.TotalCount
			item.SuccessfulRequests += ep.SuccessCount
			item.FailedRequests += ep.FailedCount
			if ep.Caller != "" {
				item.CallerCount++
			}

			totalRequests += ep.TotalCount
			totalSuccess += ep.SuccessCount
			totalFailed += ep.FailedCount
		}
	}

	apis := make([]domain.APIBreakdownItem, 0, len(apiMap))
	for _, item := range apiMap {
		if item.TotalRequests > 0 {
			item.SuccessPercentage = float64(int64((float64(item.SuccessfulRequests)/float64(item.TotalRequests))*10000+0.5)) / 100.0
			item.ErrorPercentage = float64(int64((float64(item.FailedRequests)/float64(item.TotalRequests))*10000+0.5)) / 100.0
		}
		apis = append(apis, *item)
	}

	var overallSuccess, overallError float64
	if totalRequests > 0 {
		overallSuccess = float64(int64((float64(totalSuccess)/float64(totalRequests))*10000+0.5)) / 100.0
		overallError = float64(int64((float64(totalFailed)/float64(totalRequests))*10000+0.5)) / 100.0
	}

	return &domain.ConsumptionAPIBreakdownResponse{
		Period:             filter.Period,
		ReportingSource:    filter.Source,
		TotalAPIs:          len(apis),
		TotalRequests:      totalRequests,
		SuccessfulRequests: totalSuccess,
		FailedRequests:     totalFailed,
		SuccessPercentage:  overallSuccess,
		ErrorPercentage:    overallError,
		APIs:               apis,
		LastUpdated:        time.Now().UTC(),
	}, nil
}

func (s *carrierService) aggregateEndpointMetrics(
	epMetrics []domain.APIEndpointMetricRecord,
	filter domain.ConsumptionFilter,
) (*domain.ConsumptionAPIBreakdownResponse, error) {
	apiMap := make(map[string]*domain.APIBreakdownItem)
	var totalRequests, totalSuccess, totalFailed int64

	for _, ep := range epMetrics {
		key := fmt.Sprintf("%s:%s", ep.CarrierCode, ep.APIName)
		item, exists := apiMap[key]
		if !exists {
			item = &domain.APIBreakdownItem{
				CarrierCode:     ep.CarrierCode,
				APIName:         ep.APIName,
				ReportingSource: filter.Source,
				Period:          filter.Period,
			}
			apiMap[key] = item
		}

		item.TotalRequests += ep.TotalCount
		item.SuccessfulRequests += ep.SuccessCount
		item.FailedRequests += ep.FailedCount
		if ep.Caller != nil && *ep.Caller != "" {
			item.CallerCount++
		}

		totalRequests += ep.TotalCount
		totalSuccess += ep.SuccessCount
		totalFailed += ep.FailedCount
	}

	apis := make([]domain.APIBreakdownItem, 0, len(apiMap))
	for _, item := range apiMap {
		if item.TotalRequests > 0 {
			item.SuccessPercentage = float64(int64((float64(item.SuccessfulRequests)/float64(item.TotalRequests))*10000+0.5)) / 100.0
			item.ErrorPercentage = float64(int64((float64(item.FailedRequests)/float64(item.TotalRequests))*10000+0.5)) / 100.0
		}
		apis = append(apis, *item)
	}

	var overallSuccess, overallError float64
	if totalRequests > 0 {
		overallSuccess = float64(int64((float64(totalSuccess)/float64(totalRequests))*10000+0.5)) / 100.0
		overallError = float64(int64((float64(totalFailed)/float64(totalRequests))*10000+0.5)) / 100.0
	}

	return &domain.ConsumptionAPIBreakdownResponse{
		Period:             filter.Period,
		ReportingSource:    filter.Source,
		TotalAPIs:          len(apis),
		TotalRequests:      totalRequests,
		SuccessfulRequests: totalSuccess,
		FailedRequests:     totalFailed,
		SuccessPercentage:  overallSuccess,
		ErrorPercentage:    overallError,
		APIs:               apis,
		LastUpdated:        time.Now().UTC(),
	}, nil
}

// GetConsumptionSyncStatus returns data freshness and sync metadata for carriers.
func (s *carrierService) GetConsumptionSyncStatus(
	ctx context.Context,
	orgID int64,
	carrierCode string,
) ([]domain.ConsumptionSyncMetadataRecord, error) {
	if orgID <= 0 {
		return nil, domain.NewIntegrationError("COMMON", "GET_SYNC_STATUS", domain.ErrCodeInvalidRequest, "Invalid organization ID", 400, false, nil)
	}

	if carrierCode != "" {
		meta, err := s.repo.GetConsumptionSyncMetadata(ctx, orgID, carrierCode, domain.SourceProviderReported)
		if err != nil {
			if errors.Is(err, carrierRepo.ErrNotFound) {
				return []domain.ConsumptionSyncMetadataRecord{}, nil
			}
			return nil, err
		}
		return []domain.ConsumptionSyncMetadataRecord{*meta}, nil
	}

	return s.repo.ListConsumptionSyncMetadata(ctx, orgID)
}

// SyncCarrierConsumption triggers on-demand synchronization directly with the upstream carrier APIM.
func (s *carrierService) SyncCarrierConsumption(
	ctx context.Context,
	orgID int64,
	carrierCode string,
	filter domain.ConsumptionFilter,
) (*domain.ConsumptionSyncResponse, error) {
	if orgID <= 0 {
		return nil, domain.NewIntegrationError("COMMON", "SYNC_CONSUMPTION", domain.ErrCodeInvalidRequest, "Invalid organization ID", 400, false, nil)
	}

	carrierCode = strings.ToUpper(strings.TrimSpace(carrierCode))
	if carrierCode == "" {
		return nil, domain.NewIntegrationError("COMMON", "SYNC_CONSUMPTION", domain.ErrCodeInvalidRequest, "Carrier code is required", 400, false, nil)
	}

	// Update status to SYNCING
	now := time.Now().UTC()
	_ = s.repo.UpdateConsumptionSyncMetadata(ctx, &domain.ConsumptionSyncMetadataRecord{
		OrgID:           orgID,
		CarrierCode:     carrierCode,
		ReportingSource: filter.Source,
		Status:          "SYNCING",
		LastSyncedAt:    &now,
	})

	// Force bypass of in-memory cache
	filter.BypassCache = true

	report, err := s.GetCarrierConsumption(ctx, orgID, carrierCode, filter)
	if err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateConsumptionSyncMetadata(ctx, &domain.ConsumptionSyncMetadataRecord{
			OrgID:           orgID,
			CarrierCode:     carrierCode,
			ReportingSource: filter.Source,
			Status:          "FAILED",
			LastError:       &errMsg,
		})
		return nil, err
	}

	return &domain.ConsumptionSyncResponse{
		Status:          "SUCCESS",
		CarrierCode:     carrierCode,
		ReportingSource: report.ReportingSource,
		TotalRequests:   report.TotalRequests,
		Message:         fmt.Sprintf("Successfully synchronized %s API consumption data (%d requests recorded)", carrierCode, report.TotalRequests),
		SyncedAt:        time.Now().UTC(),
	}, nil
}

// getObservedConsumptionReport calculates internal telemetry from LogisticsHQ database sync jobs.
func (s *carrierService) getObservedConsumptionReport(
	ctx context.Context,
	orgID int64,
	carrierCode string,
	filter domain.ConsumptionFilter,
) (*domain.NormalizedConsumptionReport, error) {
	jobs, _, err := s.repo.ListSyncJobs(ctx, orgID, domain.SyncHistoryFilter{
		Limit: 100,
	})
	if err != nil {
		log.Printf("[OBSERVED_CONSUMPTION] Error listing sync jobs for org %d: %v", orgID, err)
		jobs = nil
	}

	report := &domain.NormalizedConsumptionReport{
		CarrierCode:     carrierCode,
		ReportingSource: domain.SourceObservedInternal,
		Period:          filter.Period,
		StartDate:       &filter.StartDate,
		EndDate:         &filter.EndDate,
		Endpoints:       make([]domain.APIEndpointMetric, 0),
		LastUpdated:     time.Now().UTC(),
	}

	var totalCalls, totalSuccess, totalFailed int64
	opMap := make(map[domain.SyncOperation]*domain.APIEndpointMetric)

	for _, job := range jobs {
		metric, exists := opMap[job.Operation]
		if !exists {
			metric = &domain.APIEndpointMetric{
				APIName:  string(job.Operation),
				ClientID: fmt.Sprintf("org-%d", orgID),
				Caller:   "LogisticsHQ-SyncEngine",
			}
			opMap[job.Operation] = metric
		}

		calls := int64(job.RecordsProcessed)
		if calls == 0 {
			calls = 1
		}
		success := calls - int64(job.RecordsFailed)
		if success < 0 {
			success = 0
		}
		failed := int64(job.RecordsFailed)

		metric.TotalCount += calls
		metric.SuccessCount += success
		metric.FailedCount += failed

		totalCalls += calls
		totalSuccess += success
		totalFailed += failed
	}

	for _, metric := range opMap {
		if metric.TotalCount > 0 {
			metric.SuccessPercentage = float64(int64((float64(metric.SuccessCount)/float64(metric.TotalCount))*10000+0.5)) / 100.0
			metric.ErrorPercentage = float64(int64((float64(metric.FailedCount)/float64(metric.TotalCount))*10000+0.5)) / 100.0
		}
		report.Endpoints = append(report.Endpoints, *metric)
	}

	report.TotalRequests = totalCalls
	report.SuccessfulRequests = totalSuccess
	report.FailedRequests = totalFailed

	if totalCalls > 0 {
		report.SuccessPercentage = float64(int64((float64(totalSuccess)/float64(totalCalls))*10000+0.5)) / 100.0
		report.ErrorPercentage = float64(int64((float64(totalFailed)/float64(totalCalls))*10000+0.5)) / 100.0
	}

	return report, nil
}

func (s *carrierService) findIntegrationByCode(
	ctx context.Context,
	orgID int64,
	code string,
	env domain.Environment,
) (*domain.CarrierIntegration, error) {
	// First try direct lookup by SCAC
	ci, err := s.repo.GetIntegrationBySCAC(ctx, orgID, code, env)
	if err == nil && ci != nil {
		return ci, nil
	}

	// Fallback to searching integrations list
	integrations, err := s.repo.ListIntegrations(ctx, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to list integrations for org %d: %w", orgID, err)
	}

	for _, item := range integrations {
		if strings.EqualFold(item.CarrierSCAC, code) {
			return &item, nil
		}
		if item.CarrierName != nil && strings.Contains(strings.ToUpper(*item.CarrierName), strings.ToUpper(code)) {
			return &item, nil
		}
	}

	return nil, domain.NewIntegrationError(code, "GET_INTEGRATION", domain.ErrCodeNotFound, fmt.Sprintf("No active integration found for carrier: %s", code), 404, false, nil)
}
