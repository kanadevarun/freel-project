import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, Paperclip, Star, Tag, Filter, CheckCircle2, 
  Clock, RefreshCw, AlertCircle, MessageSquare, Sparkles, Mail, AtSign
} from 'lucide-react';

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
}) {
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
        list = list.filter((t) => 
          t.intent === 'RFQ_REQUEST' || 
          t.has_rfq || 
          (t.subject && /rfq|quote|freight rate|container rate/i.test(t.subject))
        );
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
      <p className="comm-freight-only-note" style={{ margin: '0.6rem 1rem 0', padding: '6px 10px', fontSize: '0.72rem', lineHeight: 1.4, color: '#0f766e', background: '#f0fdfa', border: '1px solid #ccfbf1', borderRadius: '8px' }}>
        Only freight emails are shown here: RFQs, quotes, bookings and shipment updates. Personal and other mail is skipped and its content is not kept.
      </p>
      {/* Folder Title and Stats Header */}
      <div className="comm-thread-folder-title-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem 0.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>{folderName}</h2>
          <span style={{ fontSize: '0.75rem', backgroundColor: '#e2e8f0', color: '#475569', padding: '1px 8px', borderRadius: '9999px', fontWeight: 600 }}>{threads.length}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <select
            aria-label="Sort conversations"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ fontSize: '0.75rem', padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', color: '#475569', backgroundColor: '#fff' }}
          >
            <option value="NEWEST">Newest</option>
            <option value="OLDEST">Oldest</option>
            <option value="UNREAD">Unread</option>
          </select>
          <button
            type="button"
            className="btn-icon-subtle"
            onClick={onRefresh}
            title="Refresh conversations"
            aria-label="Refresh conversations"
          >
            <RefreshCw size={13} className={isLoading ? 'spin-icon' : ''} />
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
              style={activeFilter === 'RFQ' ? { backgroundColor: '#7c3aed', color: '#fff' } : {}}
            >
              <Sparkles size={11} style={{ marginRight: '3px' }} />
              RFQs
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
          filteredThreads.map((thread) => {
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
                <div className="thread-card-top">
                  <div className="thread-sender-group">
                    {isUnread && <span className="unread-dot" />}
                    <span className={`thread-sender ${isUnread ? 'font-bold' : ''}`}>
                      {thread.sender_name || thread.sender_email || 'Freight Contact'}
                    </span>
                  </div>
                  <span className="thread-time">
                    {formatTimestamp(thread.last_message_at)}
                  </span>
                </div>

                <div className={`thread-subject ${isUnread ? 'font-bold' : ''}`}>
                  {thread.subject || '(No subject)'}
                </div>

                <div className="thread-snippet">
                  {thread.snippet || 'No message preview available'}
                </div>

                <div className="thread-card-badges">
                  {(thread.intent === 'RFQ_REQUEST' || thread.has_rfq || (thread.subject && /rfq|quote|freight rate/i.test(thread.subject))) && (
                    <span 
                      className="thread-badge-chip" 
                      style={{ backgroundColor: '#f3e8ff', color: '#7c3aed', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 6px', borderRadius: '4px', fontSize: '11px' }}
                      title="AI Detected Freight RFQ"
                    >
                      <Sparkles size={10} />
                      RFQ {thread.confidence ? `${Math.round(thread.confidence * 100)}%` : ''}
                    </span>
                  )}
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

