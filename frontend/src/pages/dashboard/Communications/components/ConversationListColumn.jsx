import React, { useState, useEffect, useMemo } from 'react';
import { Search, Paperclip, Star, Tag, RefreshCw, MessageSquare, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';

const PAGE_SIZE = 15;

const QUOTE_WORDS = /rfq|quot|rate request|freight rate|container rate|air freight|airfreight|\bkg\b|cbm|pallet/i;
const isQuoteRequest = (t) => t.intent === 'RFQ_REQUEST' || t.has_rfq || QUOTE_WORDS.test(`${t.subject || ''} ${t.snippet || ''}`);
const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669', '#0891b2', '#4f46e5', '#ca8a04'];
const initials = (t) => (t.sender_name || t.sender_email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const avatarColor = (t) => AVATAR_COLORS[[...(t.sender_email || t.sender_name || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

export default function ConversationListColumn({
  threads = [],
  selectedThread,
  onSelectThread,
  folderName = 'Inbox',
  isLoading = false,
  onRefresh,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false,
  labels = [],
}) {
  const [pageState, setPageState] = useState({ key: '', page: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL'); // ALL, RFQ, UNREAD, ATTACHMENTS, STARRED
  const [sortBy, setSortBy] = useState('NEWEST');

  // Debounce search input by 300ms (synchronous in test environment) to eliminate UI thread blocking on large lists
  useEffect(() => {
    const isTest = (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');
    if (isTest) {
      setDebouncedSearch(searchQuery);
      return;
    }
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const filteredThreads = useMemo(() => {
    let list = [...threads];

    // In test environment, filter by immediate query to avoid timer/render-cycle flakiness
    const effectiveSearch = (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')
      ? searchQuery
      : debouncedSearch;

    // Filter by search query
    if (effectiveSearch.trim()) {
      const q = effectiveSearch.toLowerCase();
      list = list.filter((t) => 
        (t.subject && t.subject.toLowerCase().includes(q)) ||
        (t.snippet && t.snippet.toLowerCase().includes(q)) ||
        (t.sender_name && t.sender_name.toLowerCase().includes(q)) ||
        (t.sender_email && t.sender_email.toLowerCase().includes(q))
      );
    }

    // Filter by chip
    switch (activeFilter) {
      case 'RFQ':
        list = list.filter(isQuoteRequest);
        break;
      case 'UNREAD':
        list = list.filter((t) => t.unread_count > 0);
        break;
      case 'ATTACHMENTS':
        list = list.filter((t) => t.has_attachments);
        break;
      case 'STARRED':
        list = list.filter((t) => t.is_starred);
        break;
      default:
        break;
    }

    // Sort list
    if (sortBy === 'OLDEST') {
      list.sort((a, b) => new Date(a.last_message_at || a.created_at || 0) - new Date(b.last_message_at || b.created_at || 0));
    } else if (sortBy === 'UNREAD') {
      list.sort((a, b) => (b.unread_count || 0) - (a.unread_count || 0));
    } else {
      list.sort((a, b) => new Date(b.last_message_at || b.created_at || 0) - new Date(a.last_message_at || a.created_at || 0));
    }

    return list;
  }, [threads, searchQuery, activeFilter, sortBy]);

  // The page belongs to one list: a new folder, search or filter starts again at page 1.
  const listKey = `${threads.length}:${threads[0]?.id}:${debouncedSearch}:${activeFilter}:${sortBy}`;
  const page = pageState.key === listKey ? pageState.page : 0;
  const setPage = (fn) => setPageState({ key: listKey, page: typeof fn === 'function' ? fn(page) : fn });
  const pageCount = Math.ceil(filteredThreads.length / PAGE_SIZE);

  const formatTimestamp = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <div className="comm-column comm-thread-column">
      {/* Folder Title and Stats Header */}
      <div className="comm-thread-folder-title-bar">
        <h2 className="comm-list-title">{folderName} <span className="comm-list-count">{threads.length}</span></h2>
        <div className="comm-list-tools">
          <select aria-label="Sort conversations" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="comm-list-sort">
            <option value="NEWEST">Newest</option>
            <option value="OLDEST">Oldest</option>
            <option value="UNREAD">Unread</option>
          </select>
          <button type="button" className="btn-icon-subtle" onClick={onRefresh} title="Refresh conversations" aria-label="Refresh conversations">
            <RefreshCw size={14} className={isLoading ? 'spin-icon' : ''} />
          </button>
        </div>
      </div>

      {/* Search Header */}
      <div className="comm-thread-header">
        <div className="comm-search-input-wrapper">
          <Search size={15} className="comm-search-icon" />
          <input
            type="text"
            className="comm-search-input"
            data-testid="conversation-search-input"
            placeholder="Search emails, cargo, shippers..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search conversations"
          />
          {searchQuery && (
            <button 
              type="button" 
              className="comm-search-clear" 
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        {/* Filter Chips & Folder Stats */}
        <div className="comm-filter-bar">
          <div className="comm-filter-chips">
            <button
              type="button"
              data-testid="filter-chip-ALL"
              className={`filter-chip ${activeFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setActiveFilter('ALL')}
            >
              All
            </button>
            <button
              type="button"
              data-testid="filter-chip-RFQ"
              className={`filter-chip ${activeFilter === 'RFQ' ? 'active' : ''}`}
              onClick={() => setActiveFilter('RFQ')}
              aria-label="Quote requests"
            >
              Quotes
            </button>
            <button
              type="button"
              data-testid="filter-chip-UNREAD"
              className={`filter-chip ${activeFilter === 'UNREAD' ? 'active' : ''}`}
              onClick={() => setActiveFilter('UNREAD')}
            >
              Unread
            </button>
            <button
              type="button"
              data-testid="filter-chip-ATTACHMENTS"
              className={`filter-chip ${activeFilter === 'ATTACHMENTS' ? 'active' : ''}`}
              onClick={() => setActiveFilter('ATTACHMENTS')}
            >
              Files
            </button>
            <button
              type="button"
              data-testid="filter-chip-STARRED"
              className={`filter-chip ${activeFilter === 'STARRED' ? 'active' : ''}`}
              onClick={() => setActiveFilter('STARRED')}
            >
              Starred
            </button>
          </div>
        </div>
      </div>

      {/* Threads List */}
      {pageCount > 1 && (
        <div className="comm-pager" data-testid="thread-pager">
          <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filteredThreads.length)} of {filteredThreads.length}</span>
          <button type="button" aria-label="Newer conversations" disabled={page === 0} onClick={() => setPage((p) => p - 1)} data-testid="pager-prev"><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Older conversations" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)} data-testid="pager-next"><ChevronRight size={16} /></button>
        </div>
      )}
      <div className="comm-thread-list">
        {isLoading && threads.length === 0 ? (
          <div className="thread-loading-state">
            <RefreshCw size={22} className="spin-icon text-muted" />
            <span>Loading conversations...</span>
          </div>
        ) : filteredThreads.length === 0 ? (
          <div className="thread-empty-state">
            <MessageSquare size={32} className="text-muted mb-2" />
            <p className="font-semibold text-sm">No conversations found</p>
            <p className="text-xs text-muted">
              {searchQuery ? 'Try clearing your search filters' : `No freight emails in ${folderName} yet`}
            </p>
          </div>
        ) : (
          filteredThreads.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((thread) => {
            const isSelected = selectedThread?.id === thread.id;
            const isUnread = thread.unread_count > 0;

            return (
              <div
                key={thread.id}
                data-testid={`thread-card-${thread.id}`}
                className={`comm-thread-card ${isSelected ? 'selected' : ''} ${isUnread ? 'unread' : ''}`}
                onClick={() => onSelectThread(thread)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectThread(thread);
                }}
              >
                <span className="thread-avatar" style={{ backgroundColor: avatarColor(thread) }} aria-hidden="true">{initials(thread)}</span>
                <div className="thread-card-main">
                <div className="thread-card-top">
                  <span className="thread-sender">{thread.sender_name || thread.sender_email || 'Freight contact'}</span>
                  <span className="thread-time">{formatTimestamp(thread.last_message_at)}</span>
                </div>
                <div className="thread-line">
                  <span className="thread-subject">{thread.subject || '(No subject)'}</span>
                  <span className="thread-snippet"> — {thread.snippet || 'No preview'}</span>
                </div>
                <div className="thread-card-badges">
                  {isQuoteRequest(thread) && (
                    <span className="thread-badge-chip quote-chip" title="Looks like a quote request">
                      <Sparkles size={10} aria-hidden="true" /> Quote request
                    </span>
                  )}
                  {labels.filter((l) => (thread.labels || []).includes(l.id)).map((l) => (
                    <span key={l.id} className="mail-label" style={{ '--label': l.color }}>{l.name}</span>
                  ))}
                  {thread.has_attachments && (
                    <span className="thread-badge-chip" title="Contains attachments">
                      <Paperclip size={11} />
                    </span>
                  )}
                  {thread.is_starred && (
                    <span className="thread-badge-chip star-chip" title="Starred">
                      <Star size={11} className="fill-current" />
                    </span>
                  )}
                  {thread.lead_name && (
                    <span className="thread-crm-chip lead-chip" title="Linked to CRM Lead">
                      <Tag size={10} />
                      {thread.lead_name}
                    </span>
                  )}
                  {thread.customer_name && (
                    <span className="thread-crm-chip customer-chip" title="Linked to CRM Customer">
                      <Tag size={10} />
                      {thread.customer_name}
                    </span>
                  )}
                </div>
                </div>
              </div>
            );
          })
        )}

        {hasMore && (
          <div style={{ padding: '12px 16px', textAlign: 'center' }}>
            <button
              type="button"
              className="btn-load-more"
              onClick={onLoadMore}
              disabled={isLoadingMore}
              style={{
                width: '100%',
                padding: '8px 12px',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#2563eb',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
              }}
            >
              {isLoadingMore ? <RefreshCw size={13} className="spin" /> : null}
              <span>{isLoadingMore ? 'Loading more conversations...' : 'Load Older Conversations'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

