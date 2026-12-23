import React from 'react';
import PropTypes from 'prop-types';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { BarChart3, PieChart as PieIcon, Info } from 'lucide-react';

const COLORS = {
  success: '#10B981', // Emerald 500
  failure: '#EF4444', // Red 500
  neutral: '#64748B', // Slate 500
  pie: ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'],
};

/**
 * Custom Tooltip for Recharts
 */
function CustomBarTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="charts-custom-tooltip">
        <p className="tooltip-title">{label}</p>
        {payload.map((entry, index) => (
          <p key={`item-${index}`} className="tooltip-item" style={{ color: entry.color }}>
            {entry.name}: <strong>{entry.value?.toLocaleString()}</strong>
          </p>
        ))}
      </div>
    );
  }
  return null;
}

CustomBarTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array,
  label: PropTypes.string,
};

/**
 * ConsumptionChartsSection.jsx
 *
 * Visual distribution charts based strictly on real aggregated backend numbers.
 * Excludes fabricated daily time-series per architecture rules.
 */
export default function ConsumptionChartsSection({
  carriers = [],
  apiItems = [],
  totalRequests = 0,
  successfulRequests = 0,
  failedRequests = 0,
  isLoading = false,
}) {
  if (isLoading) {
    return (
      <div className="consumption-charts-grid" data-testid="charts-loading">
        <div className="chart-card skeleton-card">
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-chart" />
        </div>
        <div className="chart-card skeleton-card">
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-chart" />
        </div>
      </div>
    );
  }

  // 1. Carrier comparison data
  const carrierChartData = (carriers || []).map((c) => ({
    name: (c.carrier_code || c.carrierCode || 'MSC').toUpperCase(),
    Successful: c.successful_requests || 0,
    Failed: c.failed_requests || 0,
  }));

  // 2. Success vs Failure distribution (Pie Chart)
  const pieData = [
    { name: 'Successful (2xx)', value: successfulRequests },
    { name: 'Failed (4xx/5xx)', value: failedRequests },
  ].filter((item) => item.value > 0);

  // 3. Top API Categories
  const apiChartData = (apiItems || [])
    .slice(0, 6)
    .map((api) => ({
      name: api.api_name?.replace(' API', '') || 'Service',
      Requests: api.request_count || 0,
      Success: api.success_count || 0,
    }));

  if (totalRequests === 0) {
    return (
      <div className="consumption-charts-card empty" data-testid="charts-empty">
        <Info size={28} />
        <h4>No Visualization Data Available</h4>
        <p>Charts will automatically render when API consumption traffic is recorded for this period.</p>
      </div>
    );
  }

  return (
    <div className="consumption-charts-grid" data-testid="consumption-charts-grid">
      {/* Chart 1: Carrier Traffic Comparison */}
      <div className="chart-card" data-testid="chart-carrier-comparison">
        <div className="chart-header">
          <div className="chart-title-group">
            <BarChart3 size={16} className="chart-icon blue" />
            <h4 className="chart-title">Carrier Request Volume & Outcomes</h4>
          </div>
          <span className="chart-caption">Aggregated by Shipping Line</span>
        </div>
        <div className="chart-container">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={carrierChartData} margin={{ top: 20, right: 20, left: -10, bottom: 5 }}>
              <XAxis dataKey="name" stroke="#64748B" fontSize={12} tickLine={false} />
              <YAxis stroke="#64748B" fontSize={12} tickLine={false} allowDecimals={false} />
              <Tooltip content={<CustomBarTooltip />} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
              <Bar dataKey="Successful" fill={COLORS.success} stackId="a" radius={[0, 0, 4, 4]} />
              <Bar dataKey="Failed" fill={COLORS.failure} stackId="a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: Success vs Failure Ratio */}
      <div className="chart-card" data-testid="chart-success-failure">
        <div className="chart-header">
          <div className="chart-title-group">
            <PieIcon size={16} className="chart-icon emerald" />
            <h4 className="chart-title">Request Reliability Distribution</h4>
          </div>
          <span className="chart-caption">HTTP Response Classification</span>
        </div>
        <div className="chart-container">
          {pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={85}
                  paddingAngle={4}
                  dataKey="value"
                >
                  <Cell fill={COLORS.success} />
                  <Cell fill={COLORS.failure} />
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="chart-no-data">No outcome data</div>
          )}
        </div>
      </div>

      {/* Chart 3: Top API Services Traffic */}
      {apiChartData.length > 0 && (
        <div className="chart-card full-width" data-testid="chart-api-distribution">
          <div className="chart-header">
            <div className="chart-title-group">
              <BarChart3 size={16} className="chart-icon purple" />
              <h4 className="chart-title">API Endpoint Traffic Share</h4>
            </div>
            <span className="chart-caption">Top Service Invocations</span>
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={apiChartData} margin={{ top: 20, right: 20, left: -10, bottom: 5 }}>
                <XAxis dataKey="name" stroke="#64748B" fontSize={12} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip content={<CustomBarTooltip />} />
                <Bar dataKey="Requests" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-note">
            <Info size={12} />
            <span>
              <strong>Note:</strong> Historical daily trends are omitted because carrier reporting APIs provide aggregate totals rather than per-transaction timestamps.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

ConsumptionChartsSection.propTypes = {
  carriers: PropTypes.array,
  apiItems: PropTypes.array,
  totalRequests: PropTypes.number,
  successfulRequests: PropTypes.number,
  failedRequests: PropTypes.number,
  isLoading: PropTypes.bool,
};

