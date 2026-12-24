import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ConversationListColumn from '../../../pages/dashboard/Communications/components/ConversationListColumn';
import AiRfqInsightsCard from '../../../pages/dashboard/Communications/components/AiRfqInsightsCard';
import EmailWorkspacePage from '../../../pages/dashboard/Communications/EmailWorkspacePage';
import { communicationsService } from '../../../services/communicationsService';

// The workspace tests use the sample mailbox, which only demo mode shows.
vi.mock('../../../services/demoInterceptor', () => ({ isDemoSession: () => true }));

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    getAccounts: vi.fn(),
    getFolders: vi.fn(),
    getThreads: vi.fn(),
    getThreadDetail: vi.fn(),
    getThreadInsights: vi.fn(),
    triageThread: vi.fn(),
    generateClarification: vi.fn(),
    createRfqFromInsight: vi.fn(),
    associateLead: vi.fn(),
    associateCustomer: vi.fn(),
    associateRFQ: vi.fn(),
    removeLeadAssociation: vi.fn(),
    removeCustomerAssociation: vi.fn(),
    removeRFQAssociation: vi.fn(),
    downloadAttachment: vi.fn(),
    sendEmail: vi.fn(),
  },
}));

describe('Email Workspace Enhanced UI Tests', () => {
  const mockThreads = [
    {
      id: 101,
      subject: 'Urgent: Quote 40HC Nhava Sheva to Rotterdam',
      snippet: 'Please provide ocean freight quotation for chemicals.',
      sender_name: 'Aditi Sharma',
      sender_email: 'aditi@apexchem.com',
      unread_count: 1,
      is_starred: true,
      has_attachments: true,
      has_rfq: true,
      intent: 'RFQ_REQUEST',
      confidence: 0.94,
      last_message_at: '2026-11-13T10:00:00Z',
    },
    {
      id: 102,
      subject: 'Meeting follow-up next Monday',
      snippet: 'Let us connect on zoom next week.',
      sender_name: 'John Doe',
      sender_email: 'john@example.com',
      unread_count: 0,
      is_starred: false,
      has_attachments: false,
      has_rfq: false,
      intent: 'GENERAL',
      confidence: 0.50,
      last_message_at: '2026-11-13T08:00:00Z',
    },
    {
      id: 103,
      subject: 'Inquiry: Container Rate Shanghai to Hamburg',
      snippet: 'We need 2x40GP rates for December sailing.',
      sender_name: 'Chen Wei',
      sender_email: 'chen@oriental.cn',
      unread_count: 2,
      is_starred: false,
      has_attachments: true,
      has_rfq: true,
      intent: 'RFQ_REQUEST',
      confidence: 0.98,
      last_message_at: '2026-11-13T12:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('ConversationListColumn UI Interactions', () => {
    it('renders search input, filter chips, and folder title with count', () => {
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={mockThreads[0]}
          onSelectThread={vi.fn()}
          folderName="Commercial Inbox"
          isLoading={false}
          onRefresh={vi.fn()}
        />
      );

      expect(screen.getByText('Commercial Inbox')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Search emails, cargo, shippers.../i)).toBeInTheDocument();
      expect(screen.getByTestId('filter-chip-ALL')).toBeInTheDocument();
      expect(screen.getByTestId('filter-chip-RFQ')).toBeInTheDocument();
      expect(screen.getByTestId('filter-chip-UNREAD')).toBeInTheDocument();
      expect(screen.getByTestId('filter-chip-ATTACHMENTS')).toBeInTheDocument();
      expect(screen.getByTestId('filter-chip-STARRED')).toBeInTheDocument();
    });

    it('filters threads by search input matching subject or sender', () => {
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={mockThreads[0]}
          onSelectThread={vi.fn()}
          folderName="Inbox"
        />
      );

      const searchInput = screen.getByTestId('conversation-search-input');
      fireEvent.change(searchInput, { target: { value: 'Rotterdam' } });

      expect(screen.getByText(/Urgent: Quote 40HC/i)).toBeInTheDocument();
      expect(screen.queryByText(/Meeting follow-up/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Shanghai to Hamburg/i)).not.toBeInTheDocument();
    });

    it('clears search when clear button is clicked', () => {
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={mockThreads[0]}
          onSelectThread={vi.fn()}
        />
      );

      const searchInput = screen.getByTestId('conversation-search-input');
      fireEvent.change(searchInput, { target: { value: 'Rotterdam' } });
      const clearBtn = screen.getByLabelText('Clear search');
      fireEvent.click(clearBtn);

      expect(searchInput.value).toBe('');
      expect(screen.getByText(/Meeting follow-up/i)).toBeInTheDocument();
    });

    it('filters threads when RFQ filter chip is selected', () => {
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={null}
          onSelectThread={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('filter-chip-RFQ'));

      expect(screen.getByText(/Urgent: Quote 40HC/i)).toBeInTheDocument();
      expect(screen.getByText(/Shanghai to Hamburg/i)).toBeInTheDocument();
      expect(screen.queryByText(/Meeting follow-up/i)).not.toBeInTheDocument();
    });

    it('filters threads when Unread filter chip is selected', () => {
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={null}
          onSelectThread={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('filter-chip-UNREAD'));

      expect(screen.getByText(/Urgent: Quote 40HC/i)).toBeInTheDocument();
      expect(screen.getByText(/Shanghai to Hamburg/i)).toBeInTheDocument();
      expect(screen.queryByText(/Meeting follow-up/i)).not.toBeInTheDocument();
    });

    it('sorts threads by Oldest and Unread first', () => {
      const { container } = render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={null}
          onSelectThread={vi.fn()}
        />
      );

      const sortSelect = screen.getByLabelText('Sort conversations');
      // Sort OLDEST
      fireEvent.change(sortSelect, { target: { value: 'OLDEST' } });
      const renderedCards = container.querySelectorAll('.comm-thread-card');
      expect(renderedCards[0]).toHaveTextContent('Meeting follow-up next Monday');
    });

    it('handles keyboard navigation (Enter key selects thread)', () => {
      const handleSelect = vi.fn();
      render(
        <ConversationListColumn
          threads={mockThreads}
          selectedThread={null}
          onSelectThread={handleSelect}
        />
      );

      const card = screen.getByTestId('thread-card-101');
      fireEvent.keyDown(card, { key: 'Enter' });
      expect(handleSelect).toHaveBeenCalledWith(mockThreads[0]);
    });
  });

  describe('AiRfqInsightsCard Component', () => {
    const mockInsight = {
      id: 501,
      is_logistics_related: true,
      processing_status: 'PROCESSED',
      intent: 'RFQ_REQUEST',
      confidence: 0.95,
      review_status: 'PENDING_REVIEW',
      extracted_entities: JSON.stringify({
        origin: 'INNSA - Nhava Sheva',
        destination: 'NLRTM - Rotterdam',
        container_type: '40HC',
        container_count: 2,
        incoterms: 'FOB',
        weight_kg: 24500,
        volume_cbm: 55,
        cargo_ready_date: '2026-12-05',
      }),
      missing_fields: JSON.stringify(['commodity_hscode', 'target_ocean_rate']),
      ambiguous_fields: JSON.stringify(['hazardous_class']),
      source_evidence: JSON.stringify([
        'Please quote 2x40HC from Nhava Sheva to Rotterdam sailing early Dec',
        'Gross weight approx 24.5 MT total',
      ]),
    };

    it('renders complete corridor, equipment, incoterms, and target date', () => {
      render(
        <AiRfqInsightsCard
          insight={mockInsight}
          thread={{ id: 101 }}
          onOpenClarificationModal={vi.fn()}
          onOpenReviewModal={vi.fn()}
          onRefreshTriage={vi.fn()}
        />
      );

      expect(screen.getByTestId('ai-rfq-insights-card')).toBeInTheDocument();
      expect(screen.getByTestId('extracted-corridor')).toHaveTextContent('INNSA - Nhava Sheva → NLRTM - Rotterdam');
      expect(screen.getByText(/2x 40HC/i)).toBeInTheDocument();
      expect(screen.getByText('FOB')).toBeInTheDocument();
      expect(screen.getByText(/24,500 kg/i)).toBeInTheDocument();
      expect(screen.getByText('2026-12-05')).toBeInTheDocument();
    });

    it('renders missing commercial parameters alert and ambiguous parameters warning', () => {
      render(
        <AiRfqInsightsCard
          insight={mockInsight}
          thread={{ id: 101 }}
          onOpenClarificationModal={vi.fn()}
          onOpenReviewModal={vi.fn()}
          onRefreshTriage={vi.fn()}
        />
      );

      expect(screen.getByTestId('ai-missing-alert')).toHaveTextContent('commodity_hscode • target_ocean_rate');
      expect(screen.getByTestId('ai-ambiguous-alert')).toHaveTextContent('hazardous_class');
    });

    it('expands source evidence snippet drawer when toggled', () => {
      render(
        <AiRfqInsightsCard
          insight={mockInsight}
          thread={{ id: 101 }}
          onOpenClarificationModal={vi.fn()}
          onOpenReviewModal={vi.fn()}
          onRefreshTriage={vi.fn()}
        />
      );

      expect(screen.queryByTestId('source-evidence-drawer')).not.toBeInTheDocument();

      const toggleBtn = screen.getByTestId('toggle-evidence-btn');
      fireEvent.click(toggleBtn);

      expect(screen.getByTestId('source-evidence-drawer')).toBeInTheDocument();
      expect(screen.getByText(/Please quote 2x40HC from Nhava Sheva/i)).toBeInTheDocument();
    });

    it('triggers review modal callback and clarification modal callback', () => {
      const handleReview = vi.fn();
      const handleClarification = vi.fn();

      render(
        <AiRfqInsightsCard
          insight={mockInsight}
          thread={{ id: 101 }}
          onOpenClarificationModal={handleClarification}
          onOpenReviewModal={handleReview}
          onRefreshTriage={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('ai-review-create-rfq-btn'));
      expect(handleReview).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('ai-clarification-btn'));
      expect(handleClarification).toHaveBeenCalledTimes(1);
    });

    it('renders excluded notice when email is marked non-logistics', () => {
      const excludedInsight = {
        ...mockInsight,
        is_logistics_related: false,
        processing_status: 'EXCLUDED',
      };

      render(
        <AiRfqInsightsCard
          insight={excludedInsight}
          thread={{ id: 102 }}
          onOpenClarificationModal={vi.fn()}
          onOpenReviewModal={vi.fn()}
          onRefreshTriage={vi.fn()}
        />
      );

      expect(screen.getByTestId('ai-excluded-banner')).toBeInTheDocument();
      expect(screen.getByText(/Non-freight conversation excluded/i)).toBeInTheDocument();
    });
  });

  describe('EmailWorkspacePage Responsive and Composer Integration', () => {
    it('renders responsive columns with view-mode-conversations by default', async () => {
      communicationsService.getAccounts.mockResolvedValueOnce([]);

      render(
        <MemoryRouter>
          <EmailWorkspacePage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('email-workspace-page')).toBeInTheDocument();
      });

      const columnsContainer = document.querySelector('.email-workspace-columns');
      expect(columnsContainer).toHaveClass('view-mode-conversations');
    });
  });
});
