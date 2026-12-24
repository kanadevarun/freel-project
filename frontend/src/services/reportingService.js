import api from './api';

// The reports API answers with the object itself, some routes wrap it in
// { success, data }. Accept both.
const unwrap = (res) => (res && typeof res === 'object' && 'success' in res && 'data' in res ? res.data : res);
const query = (params) => new URLSearchParams(
  Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
).toString();

export const reportingService = {
  /** One report (tab) for one period. The tab and period used to be dropped,
   *  so every tab showed the same data. */
  async getAdvancedReport(reportType = 'OPERATIONAL_VOLUME', dateRange = 'LAST_90D') {
    return unwrap(await api.get(`/api/v1/reports/advanced?${query({ report_type: reportType, date_range: dateRange })}`));
  },

  async exportReport(payload) {
    return unwrap(await api.post('/api/v1/reports/export', payload));
  },

  async requestDistribution(payload) {
    return unwrap(await api.post('/api/v1/reports/distribute', payload));
  },

  async getReportHistory(limit = 10) {
    const data = unwrap(await api.get(`/api/v1/reports/history?${query({ limit })}`));
    return data?.snapshots || (Array.isArray(data) ? data : []);
  },

  async getDistributionHistory(limit = 10) {
    const data = unwrap(await api.get(`/api/v1/reports/distributions?${query({ limit })}`));
    return data?.distributions || (Array.isArray(data) ? data : []);
  },

  async getMetrics() {
    return unwrap(await api.get('/api/v1/reports/metrics'));
  },
};

export default reportingService;
