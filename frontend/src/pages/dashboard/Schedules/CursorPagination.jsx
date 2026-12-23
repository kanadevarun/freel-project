import React from 'react';
import { ChevronLeft, ChevronRight, Hash } from 'lucide-react';

/**
 * CursorPagination
 *
 * Implements DCSA / MSC cursor-based pagination.
 * Avoids assuming total pages when only `has_more` and `next_page_cursor` are returned.
 */
export default function CursorPagination({
  pageIndex = 1,
  hasMore = false,
  nextCursor = '',
  canPrev = false,
  onNextPage,
  onPrevPage,
  isLoading = false,
  totalItems,
  itemLabel = 'results',
}) {
  // If first page and no next cursor, and total items is small, we still render subtle info
  return (
    <div className="cursor-pagination-bar" data-testid="cursor-pagination">
      <div className="pagination-info">
        <span className="page-badge">
          <Hash size={12} /> Page {pageIndex}
        </span>
        {totalItems !== undefined && totalItems !== null && (
          <span className="items-count-text">
            Showing {totalItems} {itemLabel}
          </span>
        )}
        {hasMore && (
          <span className="has-more-indicator">• More results available on carrier server</span>
        )}
      </div>

      <div className="pagination-controls">
        <button
          type="button"
          className="btn-pagination-nav prev"
          onClick={onPrevPage}
          disabled={!canPrev || isLoading}
          aria-label="Previous Page"
        >
          <ChevronLeft size={16} />
          <span>Previous</span>
        </button>

        <button
          type="button"
          className="btn-pagination-nav next"
          onClick={() => onNextPage(nextCursor)}
          disabled={!hasMore || !nextCursor || isLoading}
          aria-label="Next Page"
        >
          <span>Next</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
