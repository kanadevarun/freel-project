// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { statusGroup, statusLabel, countByStatus } from '../../../pages/dashboard/Documents/documentStatus';
import { storedFilePath } from '../../../services/fileAccess';
import api from '../../../services/api';

describe('document review status', () => {
  it('never treats an unreviewed document as verified', () => {
    expect(statusGroup({})).toBe('PENDING');
    expect(statusGroup({ status: 'PENDING_VERIFICATION' })).toBe('PENDING');
    expect(statusGroup({ status: 'DRAFT' })).toBe('PENDING');
    expect(statusGroup({ status: 'VERIFIED' })).toBe('VERIFIED');
    expect(statusGroup({ status: 'ISSUED' })).toBe('VERIFIED');
    expect(statusGroup({ status: 'REQUIRES_ATTENTION' })).toBe('ATTENTION');
    expect(statusGroup({ status: 'VERIFIED', discrepancy_count: 2 })).toBe('ATTENTION');
  });

  it('uses plain labels', () => {
    expect(statusLabel('PENDING_VERIFICATION')).toBe('Waiting for review');
    expect(statusLabel('REQUIRES_ATTENTION')).toBe('Needs attention');
    expect(statusLabel(undefined)).toBe('Waiting for review');
    expect(statusLabel('ON_HOLD')).toBe('On hold');
  });

  it('cards always add up to the total', () => {
    const c = countByStatus([{}, { status: 'VERIFIED' }, { status: 'REQUIRES_ATTENTION' }, { status: 'DRAFT' }]);
    expect(c).toEqual({ total: 4, pending: 2, verified: 1, attention: 1 });
  });
});

describe('stored file links', () => {
  it('turns stored links into paths fetched with the sign-in', () => {
    expect(storedFilePath('http://localhost:8080/uploads/orgs/2/docs/a.pdf')).toBe('/uploads/orgs/2/docs/a.pdf');
    expect(storedFilePath('orgs/2/docs/a.pdf')).toBe('/uploads/orgs/2/docs/a.pdf');
    expect(storedFilePath('/api/v1/documents/7/download')).toBe('/api/v1/documents/7/download');
    expect(storedFilePath('')).toBe('');
  });
});

describe('api uploads', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it('sends FormData as-is without a JSON content type', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: { id: 1 } }) });
    globalThis.fetch = fetchMock;
    const store = {};
    vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, clear: () => {} });
    const fd = new FormData();
    fd.append('doc_type', 'HBL');
    await api.post('/api/v1/documents/upload', fd);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe(fd);
    expect(init.headers['Content-Type']).toBeUndefined();
    await api.post('/api/v1/x', { a: 1 });
    expect(fetchMock.mock.calls[1][1].body).toBe('{"a":1}');
    expect(fetchMock.mock.calls[1][1].headers['Content-Type']).toBe('application/json');
  });
});
