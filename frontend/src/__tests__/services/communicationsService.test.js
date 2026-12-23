import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../services/api';
import { communicationsService } from '../../services/communicationsService';

vi.mock('../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('communicationsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getAccounts returns account summaries', async () => {
    const mockAccounts = [
      { id: 1, email_address: 'ops@freel.com', provider: 'OUTLOOK', status: 'CONNECTED' },
    ];
    api.get.mockResolvedValueOnce({ data: mockAccounts });

    const result = await communicationsService.getAccounts();
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts');
    expect(result).toEqual(mockAccounts);
  });

  it('getAccount returns specific account detail', async () => {
    const mockAccount = { id: 42, email_address: 'ops@freel.com' };
    api.get.mockResolvedValueOnce({ data: mockAccount });

    const result = await communicationsService.getAccount(42);
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42');
    expect(result).toEqual(mockAccount);
  });

  it('disconnectAccount calls disconnect endpoint', async () => {
    api.post.mockResolvedValueOnce({ success: true, data: { status: 'DISCONNECTED' } });

    const result = await communicationsService.disconnectAccount(42);
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/disconnect', {});
    expect(result).toEqual({ status: 'DISCONNECTED' });
  });

  it('getFolders queries folders for account', async () => {
    const mockFolders = [{ id: 10, display_name: 'Inbox', folder_type: 'INBOX' }];
    api.get.mockResolvedValueOnce({ data: mockFolders });

    const result = await communicationsService.getFolders(42);
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42/folders');
    expect(result).toEqual(mockFolders);
  });

  it('getThreads constructs query params and queries threads', async () => {
    const mockThreads = [{ id: 101, subject: 'Booking Request' }];
    api.get.mockResolvedValueOnce({ data: mockThreads });

    const result = await communicationsService.getThreads(42, { folderId: 10, limit: 25, offset: 50 });
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42/threads?folder_id=10&limit=25&offset=50');
    expect(result).toEqual(mockThreads);
  });

  it('getThreadDetail queries messages and associations', async () => {
    const mockDetail = {
      thread: { id: 101, subject: 'Freight Inquiry' },
      messages: [{ id: 201, body_snippet: 'Hello' }],
    };
    api.get.mockResolvedValueOnce({ data: mockDetail });

    const result = await communicationsService.getThreadDetail(42, 101);
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42/threads/101');
    expect(result).toEqual(mockDetail);
  });

  it('associateLead posts lead association', async () => {
    api.post.mockResolvedValueOnce({ success: true, data: { thread_id: 101, lead_id: 55 } });

    const result = await communicationsService.associateLead(101, 55, 'MANUAL_LINK');
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/threads/101/lead-associations', {
      lead_id: 55,
      association_type: 'MANUAL_LINK',
    });
    expect(result).toEqual({ thread_id: 101, lead_id: 55 });
  });

  it('associateCustomer posts customer association', async () => {
    api.post.mockResolvedValueOnce({ success: true, data: { thread_id: 101, customer_id: 88 } });

    const result = await communicationsService.associateCustomer(101, 88, 'MANUAL_LINK');
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/threads/101/customer-associations', {
      customer_id: 88,
      association_type: 'MANUAL_LINK',
    });
    expect(result).toEqual({ thread_id: 101, customer_id: 88 });
  });

  it('getCRMContext queries CRM links', async () => {
    const mockContext = { thread_id: 101, lead_associations: [{ lead_id: 55 }] };
    api.get.mockResolvedValueOnce({ data: mockContext });

    const result = await communicationsService.getCRMContext(101);
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/threads/101/crm-context');
    expect(result).toEqual(mockContext);
  });

  // Task 4 Tests
  it('getOAuthStatus queries provider configuration', async () => {
    api.get.mockResolvedValueOnce({ configured: true, provider: 'OUTLOOK' });

    const result = await communicationsService.getOAuthStatus('microsoft');
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/oauth/microsoft/config');
    expect(result).toEqual({ configured: true, provider: 'OUTLOOK' });
  });

  it('initiateOAuth queries authorization URL with parameters', async () => {
    api.get.mockResolvedValueOnce({ data: { auth_url: 'https://login.microsoftonline.com/auth' } });

    const result = await communicationsService.initiateOAuth('microsoft', {
      accessLevel: 'SHARED_TEAM',
      allowedRoles: ['OPERATIONS', 'PRICING'],
    });
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/oauth/microsoft/authorize?access_level=SHARED_TEAM&allowed_roles=OPERATIONS%2CPRICING');
    expect(result).toEqual({ auth_url: 'https://login.microsoftonline.com/auth' });
  });

  it('completeOAuth posts authorization code and state token', async () => {
    const mockAccount = { id: 77, email_address: 'dispatcher@freel.com', provider: 'OUTLOOK' };
    api.post.mockResolvedValueOnce({ data: mockAccount });

    const result = await communicationsService.completeOAuth('microsoft', 'auth-code-123', 'state-token-456');
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/oauth/microsoft/callback', {
      code: 'auth-code-123',
      state: 'state-token-456',
    });
    expect(result).toEqual(mockAccount);
  });

  it('syncFolders triggers mailbox folder synchronization', async () => {
    const mockFolders = [{ id: 1, display_name: 'Inbox' }];
    api.post.mockResolvedValueOnce({ data: mockFolders });

    const result = await communicationsService.syncFolders(42);
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/sync-folders', {});
    expect(result).toEqual(mockFolders);
  });

  it('getAccountMessages queries messages with pagination', async () => {
    const mockResp = { messages: [{ id: 'msg-1', subject: 'Rate inquiry' }], next_page_token: 'page-2' };
    api.get.mockResolvedValueOnce({ data: mockResp });

    const result = await communicationsService.getAccountMessages(42, { folderId: 'inbox', limit: 20 });
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42/messages?folder_id=inbox&limit=20');
    expect(result).toEqual(mockResp);
  });

  it('getMessageDetail queries single message detail', async () => {
    const mockDetail = { id: 'msg-1', subject: 'Confirmed', body_html: '<p>Hi</p>' };
    api.get.mockResolvedValueOnce({ data: mockDetail });

    const result = await communicationsService.getMessageDetail(42, 'msg-1');
    expect(api.get).toHaveBeenCalledWith('/api/v1/communications/accounts/42/messages/msg-1');
    expect(result).toEqual(mockDetail);
  });

  // Task 6 Outbound Tests
  it('sendEmail posts payload with idempotency header', async () => {
    const mockOp = { id: 1, idempotency_key: 'idemp-123', status: 'SUCCEEDED' };
    api.post.mockResolvedValueOnce({ data: mockOp });

    const payload = { subject: 'Rate Quote', to: [{ email: 'shipper@test.com' }] };
    const result = await communicationsService.sendEmail(42, payload, 'idemp-123');

    expect(api.post).toHaveBeenCalledWith(
      '/api/v1/communications/accounts/42/send',
      payload,
      { headers: { 'Idempotency-Key': 'idemp-123' } }
    );
    expect(result).toEqual(mockOp);
  });

  it('createDraft posts draft payload', async () => {
    const mockDraft = { id: 88, subject: 'Draft Subject' };
    api.post.mockResolvedValueOnce({ data: mockDraft });

    const payload = { subject: 'Draft Subject' };
    const result = await communicationsService.createDraft(42, payload);

    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/drafts', payload);
    expect(result).toEqual(mockDraft);
  });

  it('sendDraft sends draft with idempotency key', async () => {
    const mockOp = { id: 2, status: 'SUCCEEDED' };
    api.post.mockResolvedValueOnce({ data: mockOp });

    const result = await communicationsService.sendDraft(42, 88, 'send-key-99');
    expect(api.post).toHaveBeenCalledWith(
      '/api/v1/communications/accounts/42/drafts/88/send',
      {},
      { headers: { 'Idempotency-Key': 'send-key-99' } }
    );
    expect(result).toEqual(mockOp);
  });

  it('replyToMessage calls reply or reply-all endpoint', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 101, is_draft: true } });

    const payload = { comment: 'Sounds good' };
    const res = await communicationsService.replyToMessage(42, 999, payload, false);
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/messages/999/reply', payload);
    expect(res).toEqual({ id: 101, is_draft: true });

    api.post.mockResolvedValueOnce({ data: { id: 102, is_draft: true } });
    await communicationsService.replyToMessage(42, 999, payload, true);
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/messages/999/reply-all', payload);
  });

  it('forwardMessage calls forward endpoint', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 103, is_draft: true } });

    const payload = { to: [{ email: 'team@freel.com' }], comment: 'FYI' };
    const res = await communicationsService.forwardMessage(42, 999, payload);
    expect(api.post).toHaveBeenCalledWith('/api/v1/communications/accounts/42/messages/999/forward', payload);
    expect(res).toEqual({ id: 103, is_draft: true });
  });
});

