import { describe, it, expect, beforeEach } from 'vitest';
import { handleMockRequest } from '../../services/demoInterceptor';

// Demo contract create and edit used to throw "body is not defined".
describe('demo contracts', () => {
  beforeEach(() => localStorage.clear());

  it('creates a contract from the request body, then updates it', async () => {
    const created = await handleMockRequest('/api/v1/contracts', {
      method: 'POST',
      body: JSON.stringify({ contract_name: 'TEST DATA air allocation', contract_reference: 'CNT-TEST-1' }),
    });
    const c = created?.data || created;
    expect(c.contract_name).toBe('TEST DATA air allocation');
    expect(c.contract_reference).toBe('CNT-TEST-1');

    const updated = await handleMockRequest(`/api/v1/contracts/${c.id}`, {
      method: 'PUT',
      body: JSON.stringify({ contract_name: 'TEST DATA renamed' }),
    });
    expect((updated?.data || updated).contract_name).toBe('TEST DATA renamed');
  });
});
