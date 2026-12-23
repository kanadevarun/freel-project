package service

import (
	"strings"
	"sync"
	"time"
)

const (
	DefaultActivitiesCacheTTL = 24 * time.Hour
	DefaultRefVesselCacheTTL  = 24 * time.Hour
	DefaultUNLocodeCacheTTL   = 24 * time.Hour
	DefaultHSCodeCacheTTL     = 24 * time.Hour
	DefaultNegativeCacheTTL   = 12 * time.Hour
)

type refCacheEntry struct {
	value      interface{}
	isNegative bool
	expiresAt  time.Time
}

type inflightCall struct {
	wg  sync.WaitGroup
	val interface{}
	err error
}

// ReferentialCache provides in-memory thread-safe caching and concurrent deduplication for master data.
type ReferentialCache struct {
	mu         sync.RWMutex
	entries    map[string]refCacheEntry
	inflightMu sync.Mutex
	inflight   map[string]*inflightCall
	enabled    bool
}

// NewReferentialCache constructs a thread-safe cache for referential data.
func NewReferentialCache(enabled bool) *ReferentialCache {
	return &ReferentialCache{
		entries:  make(map[string]refCacheEntry),
		inflight: make(map[string]*inflightCall),
		enabled:  enabled,
	}
}

// Get retrieves an unexpired cached item. Returns (val, isNegative, found).
func (c *ReferentialCache) Get(key string) (interface{}, bool, bool) {
	if !c.enabled {
		return nil, false, false
	}
	c.mu.RLock()
	defer c.mu.RUnlock()

	entry, found := c.entries[key]
	if !found {
		return nil, false, false
	}
	if time.Now().After(entry.expiresAt) {
		return nil, false, false
	}
	return entry.value, entry.isNegative, true
}

// Set stores a value in the cache with the given TTL.
func (c *ReferentialCache) Set(key string, val interface{}, ttl time.Duration) {
	if !c.enabled {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = refCacheEntry{
		value:      val,
		isNegative: false,
		expiresAt:  time.Now().Add(ttl),
	}
}

// SetNegative records a verified 404 (Not Found) to avoid repeated provider calls.
func (c *ReferentialCache) SetNegative(key string, ttl time.Duration) {
	if !c.enabled {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	c.entries[key] = refCacheEntry{
		value:      nil,
		isNegative: true,
		expiresAt:  time.Now().Add(ttl),
	}
}

// Invalidate removes entries matching a prefix (e.g. "activities:MSC").
func (c *ReferentialCache) Invalidate(prefix string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	for k := range c.entries {
		if strings.HasPrefix(k, prefix) {
			delete(c.entries, k)
		}
	}
}

// InvalidateAll flushes all in-memory entries.
func (c *ReferentialCache) InvalidateAll() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = make(map[string]refCacheEntry)
}

// Deduplicate executes fn with concurrent thundering-herd protection for the given key.
func (c *ReferentialCache) Deduplicate(key string, fn func() (interface{}, error)) (interface{}, error) {
	c.inflightMu.Lock()
	if call, active := c.inflight[key]; active {
		c.inflightMu.Unlock()
		call.wg.Wait()
		return call.val, call.err
	}

	call := &inflightCall{}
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
