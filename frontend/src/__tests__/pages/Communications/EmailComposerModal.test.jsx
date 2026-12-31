import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EmailComposerModal from '../../../pages/dashboard/Communications/EmailComposerModal';
import { communicationsService } from '../../../services/communicationsService';

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    sendEmail: vi.fn(),
    createDraft: vi.fn(),
    updateDraft: vi.fn(),
    sendDraft: vi.fn(),
    replyToMessage: vi.fn(),
    deleteDraft: vi.fn(),
    downloadAttachment: vi.fn(),
  },
}));

describe('EmailComposerModal Component', () => {
  const mockAccounts = [
    { id: 1, email_address: 'dispatcher@freel.com', display_name: 'Freight Dispatcher' },
    { id: 2, email_address: 'pricing@freel.com', display_name: 'Pricing Desk' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders correctly when open in compose mode', () => {
    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="compose"
      />
    );

    expect(screen.getByText('New Freight Correspondence')).toBeInTheDocument();
    expect(screen.getByLabelText(/From/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/To/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send email/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save draft/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /attach files/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /discard/i })).toBeInTheDocument();
  });

  it('validates empty recipient when sending', async () => {
    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="compose"
      />
    );

    const sendBtn = screen.getByRole('button', { name: /send email/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/specify at least one recipient/i);
    });
    expect(communicationsService.sendEmail).not.toHaveBeenCalled();
  });

  it('toggles CC and BCC input fields', () => {
    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="compose"
      />
    );

    expect(screen.queryByLabelText(/^Cc$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Bcc$/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cc' }));
    expect(screen.getByLabelText(/^Cc$/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bcc' }));
    expect(screen.getByLabelText(/^Bcc$/i)).toBeInTheDocument();
  });

  it('sends email successfully with idempotency key', async () => {
    communicationsService.sendEmail.mockResolvedValueOnce({
      id: 99,
      status: 'SUCCEEDED',
      idempotency_key: 'mock-key',
    });

    const onSentMock = vi.fn();
    const onCloseMock = vi.fn();

    render(
      <EmailComposerModal
        isOpen={true}
        onClose={onCloseMock}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="compose"
        onSent={onSentMock}
      />
    );

    fireEvent.change(screen.getByLabelText(/To/i), {
      target: { value: 'client@cargo.com' },
    });
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Rate Confirmation #808' },
    });
    fireEvent.change(screen.getByPlaceholderText(/type your freight correspondence/i), {
      target: { value: 'Please see attached booking note.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /send email/i }));

    await waitFor(() => {
      expect(communicationsService.sendEmail).toHaveBeenCalledTimes(1);
    });

    const [calledAccountId, calledPayload, calledIdempotencyKey] = communicationsService.sendEmail.mock.calls[0];
    expect(calledAccountId).toBe(1);
    // Field names must match the server's SendEmailRequest (to_recipients, not to).
    expect(calledPayload.to_recipients).toEqual([{ name: '', email: 'client@cargo.com' }]);
    expect(calledPayload.to).toBeUndefined();
    expect(calledPayload.subject).toBe('Rate Confirmation #808');
    expect(calledPayload.body_text).toBe('Please see attached booking note.');
    expect(calledIdempotencyKey).toBeTruthy();

    expect(onSentMock).toHaveBeenCalled();
    expect(onCloseMock).toHaveBeenCalled();
  });

  it('saves draft successfully', async () => {
    communicationsService.createDraft.mockResolvedValueOnce({
      id: 50,
      subject: 'Draft Proposal',
    });

    const onDraftSavedMock = vi.fn();

    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="compose"
        onDraftSaved={onDraftSavedMock}
      />
    );

    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Draft Proposal' },
    });
    fireEvent.change(screen.getByPlaceholderText(/type your freight correspondence/i), {
      target: { value: 'Initial thoughts' },
    });

    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => {
      expect(communicationsService.createDraft).toHaveBeenCalledTimes(1);
    });
    expect(communicationsService.createDraft.mock.calls[0][1]).toHaveProperty('to_recipients');

    expect(screen.getByRole('status')).toHaveTextContent(/draft saved successfully/i);
    expect(onDraftSavedMock).toHaveBeenCalled();
  });

  it('pre-populates subject and recipient in reply mode', () => {
    const originalMsg = {
      id: 10,
      subject: 'Container Release Authorization',
      sender_email: 'ops@maersk.com',
      sender_name: 'Maersk Operations',
      body_text: 'Container MSKU-908123 is released for pickup.',
      received_at: '2026-11-09T10:00:00Z',
    };

    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="reply"
        originalMessage={originalMsg}
      />
    );

    expect(screen.getByText('Reply to Message')).toBeInTheDocument();
    expect(screen.getByLabelText(/^To$/i)).toHaveValue('Maersk Operations <ops@maersk.com>');
    expect(screen.getByLabelText(/^Subject$/i)).toHaveValue('Re: Container Release Authorization');
    expect(screen.getByPlaceholderText(/type your freight correspondence/i).value).toContain('Maersk Operations wrote:');
  });

  it('sends a reply inside the original conversation, not as a new email', async () => {
    communicationsService.replyToMessage.mockResolvedValueOnce({ id: 77 });
    communicationsService.updateDraft.mockResolvedValueOnce({ id: 77 });
    communicationsService.sendDraft.mockResolvedValueOnce({ status: 'SENT' });
    const originalMsg = { id: 10, subject: 'Air freight quote', sender_email: 'priya@example.com', sender_name: 'Priya Shah', body_text: 'Please quote', received_at: '2026-12-31T10:00:00Z' };

    render(<EmailComposerModal isOpen onClose={vi.fn()} accounts={mockAccounts} defaultAccountId={1} mode="reply" originalMessage={originalMsg} />);
    fireEvent.click(screen.getByRole('button', { name: /^send/i }));

    await waitFor(() => expect(communicationsService.sendDraft).toHaveBeenCalledWith(1, 77, expect.any(String)));
    expect(communicationsService.replyToMessage).toHaveBeenCalledWith(1, 10, expect.objectContaining({ to_recipients: [{ name: 'Priya Shah', email: 'priya@example.com' }] }), false);
    expect(communicationsService.updateDraft).toHaveBeenCalledWith(1, 77, expect.objectContaining({ subject: 'Re: Air freight quote' }));
    expect(communicationsService.sendEmail).not.toHaveBeenCalled();
  });

  it('pre-populates subject and quotes in forward mode', () => {
    const originalMsg = {
      id: 20,
      subject: 'Invoice #7712',
      sender_email: 'billing@carrier.com',
      sender_name: 'Carrier Billing',
      body_text: 'Please find attached invoice for shipment.',
      received_at: '2026-11-09T11:00:00Z',
    };

    render(
      <EmailComposerModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        defaultAccountId={1}
        mode="forward"
        originalMessage={originalMsg}
      />
    );

    expect(screen.getByText('Forward Message')).toBeInTheDocument();
    expect(screen.getByLabelText(/^To$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^Subject$/i)).toHaveValue('Fwd: Invoice #7712');
    expect(screen.getByPlaceholderText(/type your freight correspondence/i).value).toContain('--- Forwarded message ---');
  });
});
