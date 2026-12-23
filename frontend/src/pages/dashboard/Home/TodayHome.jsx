import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FilePlus2,
  PackagePlus,
  MapPin,
  UserPlus,
  Receipt,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ChevronRight,
  Ship,
  FileText,
  Wallet,
  BadgeCheck,
  RefreshCw,
  Circle,
  Activity,
} from 'lucide-react';
import { useRBAC } from '../../../context/RBACContext';
import { dashboardService } from '../../../services/dashboardService';
import { buildAttentionItems, buildSetupSteps, formatMoney, formatDate, statusTone } from './todayHomeModel';
import './TodayHome.css';

const QUICK_ACTIONS = [
  { label: 'New enquiry', hint: 'Customer wants a price', to: '/dashboard/rfqs', Icon: FilePlus2, module: 'RFQS', action: 'CREATE' },
  { label: 'New shipment', hint: 'Start moving cargo', to: '/dashboard/shipments', Icon: PackagePlus, module: 'SHIPMENTS', action: 'CREATE' },
  { label: 'Track a shipment', hint: 'Where is my cargo?', to: '/dashboard/tracking', Icon: MapPin, module: 'SHIPMENTS', action: 'READ' },
  { label: 'Add customer', hint: 'Save a new shipper', to: '/dashboard/customers', Icon: UserPlus, module: 'COMPANIES', action: 'CREATE' },
  { label: 'New invoice', hint: 'Bill a customer', to: '/dashboard/invoices', Icon: Receipt, module: 'FINANCE', action: 'CREATE' },
];

const ATTENTION_ICONS = { danger: AlertTriangle, warning: Clock, info: FileText };

export default function TodayHome() {
  const { can } = useRBAC();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    dashboardService
      .getMissionControl()
      .then((res) => { if (alive) { setData(res || {}); setError(false); } })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [attempt]);

  const load = () => {
    setLoading(true);
    setError(false);
    setAttempt((n) => n + 1);
  };

  const actions = QUICK_ACTIONS.filter((a) => can(a.module, a.action));
  const stats = data?.stats || {};
  const currency = data?.organization?.default_currency || 'USD';
  const canFinance = can('FINANCE', 'READ');
  const canShipments = can('SHIPMENTS', 'READ');
  const attention = data ? buildAttentionItems(data, can) : [];
  const setup = data ? buildSetupSteps(data, can) : null;
  const shipments = (data?.active_shipments || []).slice(0, 5);
  const activity = (data?.recent_activity || []).slice(0, 6);

  return (
    <div className="today-home">
      {/* Quick actions */}
      {actions.length > 0 && (
        <section className="today-actions" aria-label="Quick actions">
          {actions.map(({ label, hint, to, Icon }) => (
            <Link key={label} to={to} className="today-action">
              <span className="today-action-icon"><Icon size={22} strokeWidth={2} /></span>
              <span className="today-action-text">
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
            </Link>
          ))}
        </section>
      )}

      {error && (
        <div className="today-error" role="alert">
          <span>We couldn&apos;t load your latest numbers. Check your connection and try again.</span>
          <button type="button" onClick={load} className="today-retry">
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="today-grid" aria-busy="true">
          <div className="today-card today-skeleton" />
          <div className="today-card today-skeleton" />
        </div>
      )}

      {data && (
        <>
          {/* Getting started (new companies) */}
          {setup && setup.done < setup.steps.length && (
            <section className="today-card today-setup">
              <div className="today-card-head">
                <div>
                  <h2>Get started with LogisticsHQ</h2>
                  <p>{setup.done} of {setup.steps.length} done. Finish these to get the most out of your workspace.</p>
                </div>
                <div className="today-setup-bar" aria-hidden="true">
                  <span style={{ width: `${(setup.done / setup.steps.length) * 100}%` }} />
                </div>
              </div>
              <ol className="today-setup-steps">
                {setup.steps.map((step) => (
                  <li key={step.label} className={step.done ? 'done' : ''}>
                    {step.done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                    {step.done ? <span>{step.label}</span> : <Link to={step.to}>{step.label}</Link>}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Key numbers */}
          <section className="today-numbers" aria-label="Key numbers">
            {can('RFQS', 'READ') && (
              <Link to="/dashboard/rfqs" className="today-number">
                <FileText size={18} />
                <span className="today-number-value">{stats.open_rfqs ?? 0}</span>
                <span className="today-number-label">Open enquiries</span>
              </Link>
            )}
            {canShipments && (
              <Link to="/dashboard/shipments" className="today-number">
                <Ship size={18} />
                <span className="today-number-value">{stats.active_shipments ?? 0}</span>
                <span className="today-number-label">Shipments on the move</span>
              </Link>
            )}
            {canFinance && (
              <Link to="/dashboard/invoices" className="today-number">
                <Wallet size={18} />
                <span className="today-number-value">{formatMoney(stats.outstanding_amount, currency)}</span>
                <span className="today-number-label">Waiting for payment</span>
              </Link>
            )}
            {canFinance && (
              <Link to="/dashboard/invoices" className="today-number">
                <BadgeCheck size={18} />
                <span className="today-number-value">{formatMoney(data.invoice_summary?.paid_this_month_amount, currency)}</span>
                <span className="today-number-label">Paid this month</span>
              </Link>
            )}
          </section>

          <div className="today-grid">
            {/* Needs your attention */}
            <section className="today-card">
              <div className="today-card-head">
                <h2>Needs your attention</h2>
              </div>
              {attention.length === 0 ? (
                <div className="today-empty">
                  <CheckCircle2 size={28} />
                  <p>All clear. Nothing needs you right now.</p>
                </div>
              ) : (
                <ul className="today-list">
                  {attention.map((item) => {
                    const Icon = ATTENTION_ICONS[item.tone] || FileText;
                    return (
                      <li key={item.key}>
                        <Link to={item.to} className={`today-attention tone-${item.tone}`}>
                          <span className="today-attention-icon"><Icon size={18} /></span>
                          <span className="today-attention-text">
                            <strong>{item.title}</strong>
                            {item.detail && <small>{item.detail}</small>}
                          </span>
                          <span className="today-attention-cta">{item.cta}<ChevronRight size={16} /></span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Shipments on the move */}
            {canShipments && (
              <section className="today-card">
                <div className="today-card-head">
                  <h2>Shipments on the move</h2>
                  <Link to="/dashboard/shipments" className="today-link">See all</Link>
                </div>
                {shipments.length === 0 ? (
                  <div className="today-empty">
                    <Ship size={28} />
                    <p>No shipments moving right now.</p>
                  </div>
                ) : (
                  <ul className="today-list">
                    {shipments.map((s) => (
                      <li key={s.id}>
                        <Link to={`/dashboard/shipments/${s.id}`} className="today-shipment">
                          <span className="today-shipment-main">
                            <strong>{s.shipment_no || `Shipment #${s.id}`}</strong>
                            <small>{s.customer || 'No customer'} · {s.origin || '—'} → {s.destination || '—'}</small>
                          </span>
                          <span className="today-shipment-side">
                            <span className={`today-status tone-${statusTone(s.status)}`}>{s.status_display || s.status || 'Unknown'}</span>
                            {s.eta_date || s.eta ? <small>Arrives {formatDate(s.eta_date || s.eta)}</small> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          {/* Recent activity */}
          {activity.length > 0 && (
            <section className="today-card">
              <div className="today-card-head">
                <h2>Recent activity</h2>
              </div>
              <ul className="today-activity">
                {activity.map((a) => (
                  <li key={a.id}>
                    <Activity size={15} />
                    <span className="today-activity-text">
                      {a.action_url ? <Link to={a.action_url}>{a.title}</Link> : <strong>{a.title}</strong>}
                      {a.subtitle && <small>{a.subtitle}</small>}
                    </span>
                    <time>{formatDate(a.timestamp)}</time>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {canFinance && (
            <p className="today-footer-link">
              Want charts and trends? <Link to="/dashboard/overview">Open the business overview</Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}
