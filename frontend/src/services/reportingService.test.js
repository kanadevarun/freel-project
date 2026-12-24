import { describe, test, expect, afterEach, vi } from 'vitest';
import { reportingService } from './reportingService';
import api from './api';

vi.mock('./api');

// api.js returns the response body itself (not axios' { data }), and takes no
// `params` option, so the query has to be in the URL.
describe('reportingService', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('getAdvancedReport sends the tab and period in the URL', async () => {
    const report = { report_type: 'REVENUE_FINANCE', date_range: 'LAST_30D', authoritative_metrics: { total_invoiced_usd: 7700 } };
    api.get.mockResolvedValueOnce(report);
    const result = await reportingService.getAdvancedReport('REVENUE_FINANCE', 'LAST_30D');
    expect(api.get).toHaveBeenCalledWith('/api/v1/reports/advanced?report_type=REVENUE_FINANCE&date_range=LAST_30D');
    expect(result).toEqual(report);
  });

  test('a { success, data } reply is unwrapped', async () => {
    api.get.mockResolvedValueOnce({ success: true, data: { report_type: 'OPERATIONAL_VOLUME' } });
    expect((await reportingService.getAdvancedReport()).report_type).toBe('OPERATIONAL_VOLUME');
  });

  test('exportReport returns the export with its file', async () => {
    const exp = { id: 1, status: 'COMPLETED', export_content: 'a,b', file_name: 'r.csv' };
    api.post.mockResolvedValueOnce(exp);
    const payload = { report_type: 'REVENUE_FINANCE', export_format: 'CSV', date_range: 'LAST_12M' };
    expect(await reportingService.exportReport(payload)).toEqual(exp);
    expect(api.post).toHaveBeenCalledWith('/api/v1/reports/export', payload);
  });

  test('requestDistribution returns the approval request', async () => {
    api.post.mockResolvedValueOnce({ id: 5, approval_id: 108, status: 'PENDING_APPROVAL' });
    const result = await reportingService.requestDistribution({ report_type: 'CONTRACT_COMPLIANCE' });
    expect(result).toMatchObject({ approval_id: 108, status: 'PENDING_APPROVAL' });
  });

  test('history lists come back as arrays', async () => {
    api.get.mockResolvedValueOnce({ snapshots: [{ id: 1 }], total: 1 });
    api.get.mockResolvedValueOnce({ distributions: [{ id: 2 }], total: 1 });
    expect(await reportingService.getReportHistory(5)).toEqual([{ id: 1 }]);
    expect(api.get).toHaveBeenCalledWith('/api/v1/reports/history?limit=5');
    expect(await reportingService.getDistributionHistory(5)).toEqual([{ id: 2 }]);
    expect(api.get).toHaveBeenCalledWith('/api/v1/reports/distributions?limit=5');
  });
});
