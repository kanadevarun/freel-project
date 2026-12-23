package service

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
)

const (
	DefaultP2PCacheTTL               = 30 * time.Minute
	DefaultVesselCacheTTL            = 60 * time.Minute
	DefaultPortCacheTTL              = 15 * time.Minute
	DefaultOperationalVesselCacheTTL = 15 * time.Minute
	DefaultJitEventsCacheTTL         = 3 * time.Minute
	DefaultContractRatesCacheTTL     = 5 * time.Minute
)

type cacheEntry struct {
	value     interface{}
	expiresAt time.Time
}

// ScheduleCache provides an in-memory, thread-safe TTL cache for carrier schedule queries.
// It avoids duplicate gateway round-trips for common port pairs and vessels while ensuring
// cursor-paginated requests and explicit refresh requests bypass stale entries.
type ScheduleCache struct {
	mu      sync.RWMutex
	entries map[string]cacheEntry
	enabled bool
}

// NewScheduleCache constructs a new thread-safe ScheduleCache instance.
func NewScheduleCache(enabled bool) *ScheduleCache {
	return &ScheduleCache{
		entries: make(map[string]cacheEntry),
		enabled: enabled,
	}
}

// BuildP2PKey constructs a deterministic cache key for a Point-to-Point route search.
// If a cursor is present, it returns an empty string (cursor requests are not cached).
func (c *ScheduleCache) BuildP2PKey(carrierSCAC string, req domain.PointToPointRoutesRequest) string {
	if req.Cursor != "" {
		return ""
	}
	maxTrans := -1
	if req.MaxTranshipment != nil {
		maxTrans = *req.MaxTranshipment
	}
	return fmt.Sprintf("p2p:%s:%s:%s:%s:%s:%s:%s:%d:%s:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.ToUpper(strings.TrimSpace(req.PlaceOfReceipt)),
		strings.ToUpper(strings.TrimSpace(req.PlaceOfDelivery)),
		strings.TrimSpace(req.DepartureStartDate),
		strings.TrimSpace(req.DepartureEndDate),
		strings.TrimSpace(req.ArrivalStartDate),
		strings.TrimSpace(req.ArrivalEndDate),
		maxTrans,
		strings.ToUpper(strings.TrimSpace(req.ReceiptTypeAtOrigin)),
		strings.ToUpper(strings.TrimSpace(req.DeliveryTypeAtDestination)),
		strings.ToUpper(strings.TrimSpace(req.CargoType)),
		req.Limit,
	)
}

// BuildVesselKey constructs a deterministic cache key for a vessel schedules search.
// If a cursor is present, it returns an empty string.
func (c *ScheduleCache) BuildVesselKey(carrierSCAC string, req domain.VesselSchedulesRequest) string {
	if req.Cursor != "" {
		return ""
	}
	return fmt.Sprintf("vsl:%s:%s:%s:%s:%s:%s:%s:%s:%s:%s:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.TrimSpace(req.VesselIMONumber),
		strings.ToUpper(strings.TrimSpace(req.VesselName)),
		strings.ToUpper(strings.TrimSpace(req.CarrierServiceCode)),
		strings.ToUpper(strings.TrimSpace(req.UniversalServiceReference)),
		strings.ToUpper(strings.TrimSpace(req.CarrierVoyageNumber)),
		strings.ToUpper(strings.TrimSpace(req.UniversalVoyageReference)),
		strings.ToUpper(strings.TrimSpace(req.UNLocationCode)),
		strings.ToUpper(strings.TrimSpace(req.FacilitySMDGCode)),
		strings.ToUpper(strings.TrimSpace(req.VesselOperatorCarrierCode)),
		strings.TrimSpace(req.StartDate),
		strings.TrimSpace(req.EndDate),
		req.Limit,
	)
}

// BuildPortKey constructs a deterministic cache key for a port schedules search.
// If a cursor is present, it returns an empty string.
func (c *ScheduleCache) BuildPortKey(carrierSCAC string, req domain.PortSchedulesRequest) string {
	if req.Cursor != "" {
		return ""
	}
	return fmt.Sprintf("prt:%s:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.ToUpper(strings.TrimSpace(req.UNLocationCode)),
		strings.TrimSpace(req.Date),
		req.Limit,
	)
}

// BuildOperationalVesselKey constructs a deterministic cache key for an operational vessel schedules search.
// If a cursor is present, it returns an empty string (cursor requests strictly bypass cache).
func (c *ScheduleCache) BuildOperationalVesselKey(carrierSCAC string, req domain.OperationalVesselSchedulesRequest) string {
	if req.Cursor != "" {
		return ""
	}
	return fmt.Sprintf("ovs:%s:%s:%s:%s:%s:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.TrimSpace(req.VesselIMONumber),
		strings.ToUpper(strings.TrimSpace(req.VesselName)),
		strings.ToUpper(strings.TrimSpace(req.CarrierServiceCode)),
		strings.ToUpper(strings.TrimSpace(req.UniversalServiceReference)),
		strings.TrimSpace(req.StartDate),
		strings.TrimSpace(req.EndDate),
		req.Limit,
	)
}

// BuildJitEventsKey constructs a deterministic cache key for a JIT events search.
// If a cursor is present, it returns an empty string (cursor requests strictly bypass cache).
func (c *ScheduleCache) BuildJitEventsKey(carrierSCAC string, req domain.JitEventsRequest) string {
	if req.Cursor != "" {
		return ""
	}
	return fmt.Sprintf("jit:%s:%s:%s:%s:%s:%s:%s:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.TrimSpace(req.TransportCallID),
		strings.TrimSpace(req.VesselIMONumber),
		strings.ToUpper(strings.TrimSpace(req.CarrierExportVoyageNumber)),
		strings.ToUpper(strings.TrimSpace(req.UNLocationCode)),
		strings.ToUpper(strings.TrimSpace(req.CarrierServiceCode)),
		strings.ToUpper(strings.TrimSpace(req.OperationsEventTypeCode)),
		strings.ToUpper(strings.TrimSpace(req.EventClassifierCode)),
		strings.TrimSpace(req.EventCreatedDateTime),
		req.Limit,
	)
}

// BuildLatestJitEventsKey constructs a deterministic cache key for latest JIT events by port.
// If a cursor is present, it returns an empty string.
func (c *ScheduleCache) BuildLatestJitEventsKey(carrierSCAC string, req domain.LatestJitEventsRequest) string {
	if req.Cursor != "" {
		return ""
	}
	return fmt.Sprintf("jit_last:%s:%s:%d",
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		strings.ToUpper(strings.TrimSpace(req.UNLocationCode)),
		req.Limit,
	)
}

// GetPointToPoint retrieves a cached Point-to-Point routes result if valid and unexpired.
func (c *ScheduleCache) GetPointToPoint(key string) (*domain.PointToPointRoutesResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.PointToPointRoutesResult)
	return res, ok
}

// SetPointToPoint stores a Point-to-Point routes result in the cache with the given TTL.
func (c *ScheduleCache) SetPointToPoint(key string, val *domain.PointToPointRoutesResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultP2PCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}





// GetVesselSchedules retrieves a cached vessel schedules result if valid and unexpired.
func (c *ScheduleCache) GetVesselSchedules(key string) (*domain.VesselSchedulesResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.VesselSchedulesResult)
	return res, ok
}

// SetVesselSchedules stores a vessel schedules result in the cache with the given TTL.
func (c *ScheduleCache) SetVesselSchedules(key string, val *domain.VesselSchedulesResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultVesselCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}





// GetPortSchedules retrieves a cached port schedules result if valid and unexpired.
func (c *ScheduleCache) GetPortSchedules(key string) (*domain.PortSchedulesResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.PortSchedulesResult)
	return res, ok
}

// SetPortSchedules stores a port schedules result in the cache with the given TTL.
func (c *ScheduleCache) SetPortSchedules(key string, val *domain.PortSchedulesResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultPortCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}





// GetOperationalVesselSchedules retrieves a cached operational vessel schedules result if valid and unexpired.
func (c *ScheduleCache) GetOperationalVesselSchedules(key string) (*domain.OperationalVesselSchedulesResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.OperationalVesselSchedulesResult)
	return res, ok
}

// SetOperationalVesselSchedules stores an operational vessel schedules result in the cache with the given TTL.
func (c *ScheduleCache) SetOperationalVesselSchedules(key string, val *domain.OperationalVesselSchedulesResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultOperationalVesselCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}





// GetJitEvents retrieves a cached JIT events result if valid and unexpired.
func (c *ScheduleCache) GetJitEvents(key string) (*domain.JitEventsResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.JitEventsResult)
	return res, ok
}

// SetJitEvents stores a JIT events result in the cache with the given TTL.
func (c *ScheduleCache) SetJitEvents(key string, val *domain.JitEventsResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultJitEventsCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}





// Clear flushes all cached entries (useful for testing or cache invalidation).
func (c *ScheduleCache) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = make(map[string]cacheEntry)
}

// Count returns the number of active entries currently held in cache.
func (c *ScheduleCache) Count() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return len(c.entries)
}

// ----------------------------------------------------------------------
// MSC Contract Rates Caching (Task 3)
// ----------------------------------------------------------------------

// BuildContractRatesKey constructs a tenant-isolated, deterministic cache key for contract rate inquiries.
func (c *ScheduleCache) BuildContractRatesKey(orgID int64, carrierSCAC string, query domain.MscContractRateQuery) string {
	ref := strings.TrimSpace(query.OfferReference)
	holder := strings.TrimSpace(query.RateHolderCode)
	reason := strings.TrimSpace(query.Reason)
	if ref == "" || holder == "" {
		return ""
	}
	return fmt.Sprintf("cr:%d:%s:%s:%s:%s",
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		ref,
		holder,
		reason,
	)
}

// GetContractRates retrieves a cached MSC contract rate result if present and unexpired.
func (c *ScheduleCache) GetContractRates(key string) (*domain.MscCustomerOfferResult, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.MscCustomerOfferResult)
	return res, ok
}

// SetContractRates stores an MSC contract rate result in the cache with the given TTL.
func (c *ScheduleCache) SetContractRates(key string, val *domain.MscCustomerOfferResult, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultContractRatesCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}

// ----------------------------------------------------------------------
// Tenant-Isolated Commercial Schedules Caching (Task 4)
// ----------------------------------------------------------------------

// BuildTenantP2PKey constructs a tenant-isolated, deterministic cache key for a Point-to-Point route search.
func (c *ScheduleCache) BuildTenantP2PKey(orgID int64, carrierSCAC string, req domain.PointToPointRoutesRequest) string {
	baseKey := c.BuildP2PKey(carrierSCAC, req)
	if baseKey == "" {
		return ""
	}
	return fmt.Sprintf("t:%d:%s", orgID, baseKey)
}

// BuildTenantVesselKey constructs a tenant-isolated, deterministic cache key for a vessel schedules search.
func (c *ScheduleCache) BuildTenantVesselKey(orgID int64, carrierSCAC string, req domain.VesselSchedulesRequest) string {
	baseKey := c.BuildVesselKey(carrierSCAC, req)
	if baseKey == "" {
		return ""
	}
	return fmt.Sprintf("t:%d:%s", orgID, baseKey)
}

// BuildTenantPortKey constructs a tenant-isolated, deterministic cache key for a port schedules search.
func (c *ScheduleCache) BuildTenantPortKey(orgID int64, carrierSCAC string, req domain.PortSchedulesRequest) string {
	baseKey := c.BuildPortKey(carrierSCAC, req)
	if baseKey == "" {
		return ""
	}
	return fmt.Sprintf("t:%d:%s", orgID, baseKey)
}

// InvalidateTenant removes all cached schedule entries for a specific organization and carrier.
func (c *ScheduleCache) InvalidateTenant(orgID int64, carrierSCAC string) {
	if !c.enabled {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	prefix := fmt.Sprintf("t:%d:", orgID)
	scacFilter := fmt.Sprintf(":%s:", strings.ToUpper(strings.TrimSpace(carrierSCAC)))

	for k := range c.entries {
		if strings.HasPrefix(k, prefix) && (carrierSCAC == "" || strings.Contains(k, scacFilter)) {
			delete(c.entries, k)
		}
	}
}

// InvalidateKey removes a single cache key.
func (c *ScheduleCache) InvalidateKey(key string) {
	if !c.enabled || key == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.entries, key)
}

// ----------------------------------------------------------------------
// ONE Contract Rates Caching (Task 4)
// ----------------------------------------------------------------------

// BuildOneContractRatesKey constructs a tenant-isolated, deterministic cache key for ONE contract rate inquiries.
func (c *ScheduleCache) BuildOneContractRatesKey(orgID int64, carrierSCAC string, req domain.OneContractRateRequest) string {
	por := strings.ToUpper(strings.TrimSpace(req.PorCode))
	del := strings.ToUpper(strings.TrimSpace(req.DelCode))
	eff := strings.TrimSpace(req.EffectiveDate)
	ctr := strings.ToUpper(strings.TrimSpace(req.ContractNumber))
	cargo := strings.ToUpper(strings.TrimSpace(req.CargoType))
	sizes := strings.Join(req.ContainerSize, ",")
	if por == "" || del == "" {
		return ""
	}
	return fmt.Sprintf("one_cr:%d:%s:%s:%s:%s:%s:%s:%s",
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierSCAC)),
		por,
		del,
		eff,
		ctr,
		cargo,
		sizes,
	)
}

// GetOneContractRates retrieves a cached ONE contract rate response if present and unexpired.
func (c *ScheduleCache) GetOneContractRates(key string) (*domain.OneContractRateResponse, bool) {
	if !c.enabled || key == "" {
		return nil, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false
	}
	res, ok := entry.value.(*domain.OneContractRateResponse)
	return res, ok
}

// SetOneContractRates stores a ONE contract rate response in the cache with the given TTL.
func (c *ScheduleCache) SetOneContractRates(key string, val *domain.OneContractRateResponse, ttl time.Duration) {
	if !c.enabled || key == "" || val == nil {
		return
	}
	if ttl <= 0 {
		ttl = DefaultContractRatesCacheTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = cacheEntry{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}

// InvalidateOneContractRates invalidates cached ONE contract rates for a tenant.
func (c *ScheduleCache) InvalidateOneContractRates(orgID int64, carrierSCAC string) {
	if !c.enabled {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	prefix := fmt.Sprintf("one_cr:%d:", orgID)
	scacFilter := fmt.Sprintf(":%s:", strings.ToUpper(strings.TrimSpace(carrierSCAC)))

	for k := range c.entries {
		if strings.HasPrefix(k, prefix) && (carrierSCAC == "" || strings.Contains(k, scacFilter)) {
			delete(c.entries, k)
		}
	}
}




