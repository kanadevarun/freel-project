package service

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
)

const (
	DefaultConsumptionCacheTTL = 10 * time.Minute
)

type consumptionCacheEntry struct {
	report    *domain.NormalizedConsumptionReport
	expiresAt time.Time
}

type consumptionInflightCall struct {
	wg  sync.WaitGroup
	val *domain.NormalizedConsumptionReport
	err error
}

// ConsumptionCache provides in-memory thread-safe caching and concurrent deduplication for carrier consumption reports.
type ConsumptionCache struct {
	mu         sync.RWMutex
	entries    map[string]consumptionCacheEntry
	inflightMu sync.Mutex
	inflight   map[string]*consumptionInflightCall
	enabled    bool
	defaultTTL time.Duration
}

// NewConsumptionCache constructs a thread-safe cache for consumption reports.
func NewConsumptionCache(enabled bool, ttl time.Duration) *ConsumptionCache {
	if ttl <= 0 {
		ttl = DefaultConsumptionCacheTTL
	}
	return &ConsumptionCache{
		entries:    make(map[string]consumptionCacheEntry),
		inflight:   make(map[string]*consumptionInflightCall),
		enabled:    enabled,
		defaultTTL: ttl,
	}
}

// BuildCacheKey constructs a deterministic cache key scoped by tenant org, carrier, source, period, dates, and environment.
func (c *ConsumptionCache) BuildCacheKey(orgID int64, carrier string, source domain.ReportingSource, period domain.ConsumptionPeriod, start, end string, env domain.Environment) string {
	return fmt.Sprintf("org:%d:carrier:%s:src:%s:prd:%s:start:%s:end:%s:env:%s",
		orgID,
		strings.ToUpper(strings.TrimSpace(carrier)),
		source,
		period,
		strings.TrimSpace(start),
		strings.TrimSpace(end),
		env,
	)
}

// Get retrieves an unexpired cached consumption report. Returns (report, found).
func (c *ConsumptionCache) Get(key string) (*domain.NormalizedConsumptionReport, bool) {
	if !c.enabled {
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
	return entry.report, true
}

// Set stores a consumption report in the cache with the given TTL.
func (c *ConsumptionCache) Set(key string, report *domain.NormalizedConsumptionReport, ttl time.Duration) {
	if !c.enabled || report == nil {
		return
	}
	if ttl <= 0 {
		ttl = c.defaultTTL
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = consumptionCacheEntry{
		report:    report,
		expiresAt: time.Now().Add(ttl),
	}
}

// Invalidate removes cached entries matching a specific tenant and carrier code.
func (c *ConsumptionCache) Invalidate(orgID int64, carrier string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	prefix := fmt.Sprintf("org:%d:carrier:%s:", orgID, strings.ToUpper(strings.TrimSpace(carrier)))
	for k := range c.entries {
		if strings.HasPrefix(k, prefix) {
			delete(c.entries, k)
		}
	}
}

// Clear flushes all cached entries.
func (c *ConsumptionCache) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = make(map[string]consumptionCacheEntry)
}

// Do executes or deduplicates concurrent in-flight reporting calls for the same key.
func (c *ConsumptionCache) Do(key string, fn func() (*domain.NormalizedConsumptionReport, error)) (*domain.NormalizedConsumptionReport, error) {
	if !c.enabled {
		return fn()
	}

	c.inflightMu.Lock()
	if call, ok := c.inflight[key]; ok {
		c.inflightMu.Unlock()
		call.wg.Wait()
		return call.val, call.err
	}

	call := &consumptionInflightCall{}
	call.wg.Add(1)
	c.inflight[key] = call
	c.inflightMu.Unlock()

	call.val, call.err = fn()
	call.wg.Done()

	c.inflightMu.Lock()
	delete(c.inflight, key)
	c.inflightMu.Unlock()

	return call.val, call.err
}

