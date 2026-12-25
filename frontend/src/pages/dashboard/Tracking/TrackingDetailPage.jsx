import React, { useState, useEffect, useMemo, useRef } from 'react';
import { isAir } from '../../../utils/air';
import { useParams, useNavigate, Link } from 'react-router-dom';

import {
  Ship,
  MapPin,
  Clock,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  RotateCw,
  Share2,
  Download,
  MoreVertical,
  Anchor,
  Compass,
  FileText,
  Activity,
  Calendar,
  ChevronRight,
  Copy,
  Check,
  Maximize2,
  DollarSign,
  Box,
  Info,
  Filter,
  X,
  FileCode,
  CheckCheck,
  PauseCircle,
  ShieldAlert,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { shipmentService } from '../../../services/shipmentService';
import CustomDropdown from '../Shipments/CustomDropdown';
import InteractiveTrackingMap from '../../../components/TrackingMap/InteractiveTrackingMap';
import { progressFor, statusLabel, trackingState as healthOf } from '../Shipments/shipmentListModel';
import { arrivalNote } from './trackingModel';
import './TrackingDetailPage.css';

// ─── Port Directory ─────────────────────────────────────────────────────────
const PORT_INFO_MAP = {
  INNSA: { name: 'Nhava Sheva', city: 'Mumbai', country: 'India', lat: 18.9499, lng: 72.9515 },
  INBOM: { name: 'Mumbai', city: 'Mumbai', country: 'India', lat: 18.9438, lng: 72.8354 },
  INMAA: { name: 'Chennai', city: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707 },
  INCOK: { name: 'Cochin', city: 'Cochin', country: 'India', lat: 9.9312, lng: 76.2673 },
  INMUN: { name: 'Mundra', city: 'Mundra', country: 'India', lat: 22.8394, lng: 69.7042 },
  NLRTM: { name: 'Rotterdam', city: 'Rotterdam', country: 'Netherlands', lat: 51.9244, lng: 4.4777 },
  BEANR: { name: 'Antwerp', city: 'Antwerp', country: 'Belgium', lat: 51.2194, lng: 4.4025 },
  DEHAM: { name: 'Hamburg', city: 'Hamburg', country: 'Germany', lat: 53.5511, lng: 9.9937 },
  DEBRV: { name: 'Bremerhaven', city: 'Bremerhaven', country: 'Germany', lat: 53.5396, lng: 8.5809 },
  CNSHA: { name: 'Shanghai', city: 'Shanghai', country: 'China', lat: 31.2304, lng: 121.4737 },
  CNNGB: { name: 'Ningbo', city: 'Ningbo', country: 'China', lat: 29.8683, lng: 121.5440 },
  CNSZX: { name: 'Shenzhen', city: 'Shenzhen', country: 'China', lat: 22.5431, lng: 114.0579 },
  SGSIN: { name: 'Singapore', city: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198 },
  USLAX: { name: 'Los Angeles', city: 'Los Angeles', country: 'USA', lat: 33.7432, lng: -118.2673 },
  USLGB: { name: 'Long Beach', city: 'Long Beach', country: 'USA', lat: 33.7701, lng: -118.1937 },
  USNYC: { name: 'New York', city: 'New York', country: 'USA', lat: 40.7128, lng: -74.0060 },
  USSAV: { name: 'Savannah', city: 'Savannah', country: 'USA', lat: 32.0809, lng: -81.0912 },
  AEJEA: { name: 'Jebel Ali', city: 'Dubai', country: 'UAE', lat: 24.9857, lng: 55.0273 },
  AEDXB: { name: 'Dubai', city: 'Dubai', country: 'UAE', lat: 25.2048, lng: 55.2708 },
  GBLON: { name: 'London', city: 'London', country: 'UK', lat: 51.5074, lng: -0.1278 },
  GBFXT: { name: 'Felixstowe', city: 'Felixstowe', country: 'UK', lat: 51.9632, lng: 1.3511 },
  FRLEH: { name: 'Le Havre', city: 'Le Havre', country: 'France', lat: 49.4944, lng: 0.1079 },
};

const parsePort = (code) => {
  if (!code) return { code: '—', name: '', city: '', country: '', lat: 0, lng: 0 };
  if (typeof code === 'object') {
    const pCode = code.code || code.name || '—';
    const cleanPCode = String(pCode).toUpperCase().trim();
    const extracted = cleanPCode.match(/\(([A-Z0-9]+)\)/)?.[1] || cleanPCode;
    const info = PORT_INFO_MAP[extracted] || PORT_INFO_MAP[cleanPCode];
    if (info) return { code: extracted, name: info.name, city: info.city, country: info.country, lat: info.lat, lng: info.lng };
    return {
      code: extracted.length <= 6 ? extracted : '—',
      name: code.name || '',
      city: code.city || '',
      country: code.country || '',
      lat: Number(code.lat ?? code.latitude ?? 0),
      lng: Number(code.lng ?? code.longitude ?? 0),
    };
  }
  const clean = String(code).toUpperCase().trim();
  const extracted = clean.match(/\(([A-Z0-9]+)\)/)?.[1] || clean;
  const info = PORT_INFO_MAP[extracted] || PORT_INFO_MAP[clean];
  if (info) return { code: extracted, name: info.name, city: info.city, country: info.country, lat: info.lat, lng: info.lng };
  return { code: extracted.length <= 6 ? extracted : clean, name: String(code), city: '', country: '', lat: 0, lng: 0 };
};

const formatDateOnly = (dateStr) => {
  if (!dateStr || dateStr === '—') return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return dateStr;
  }
};

// The api helper already unwraps { success, data }; accept either shape.
const body = (settled) => {
  if (!settled || settled.status !== 'fulfilled') return undefined;
  const v = settled.value;
  return v && typeof v === 'object' && !Array.isArray(v) && 'success' in v ? v.data : v;
};

const formatCoords = (lat, lng) =>
  `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;

const formatDateTime = (dateStr) => {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return (
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' ' +
      d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    );
  } catch {
    return dateStr;
  }
};

const formatDate = (dateStr) => formatDateTime(dateStr);

const formatEventDateHeader = (dateStr) => {
  if (!dateStr) return 'EARLIER';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'EARLIER';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'TODAY';
    const yest = new Date();
    yest.setDate(now.getDate() - 1);
    if (d.toDateString() === yest.toDateString()) return 'YESTERDAY';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  } catch {
    return 'RECORDED EVENTS';
  }
};

export default function TrackingDetailPage() {
  const { shipmentId } = useParams();
  const navigate = useNavigate();

  // State
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);
  const [error, setError] = useState(null);

  // Detail Data
  const [shipment, setShipment] = useState(null);
  const [trackingSummary, setTrackingSummary] = useState(null);
  const [, setMilestones] = useState([]);
  const [exceptions, setExceptions] = useState([]);
  const [, setDocuments] = useState([]);
  const [, setFinancials] = useState(null);

  // Real-Time Tracking Telemetry & Routes (Task 17.3 & 17.4)
  const [latestPosition, setLatestPosition] = useState(null);
  const [positionHistory, setPositionHistory] = useState([]);
  const [trackingRoute, setTrackingRoute] = useState(null);
  const [trackingEvents, setTrackingEvents] = useState([]);
  const [intelligence, setIntelligence] = useState(null);

  // Interactive Selected Milestone in Journey Tab
  const [selectedMilestone, setSelectedMilestone] = useState(null);

  // Tab State
  const [activeTab, setActiveTab] = useState('journey'); // 'journey' | 'map' | 'milestones' | 'events' | 'exceptions' | 'documents' | 'containers' | 'financials' | 'notes'

  // Events Filter State
  const [eventCategoryFilter, setEventCategoryFilter] = useState('ALL');

  // Exceptions Filter State
  const [exceptionSeverityFilter, setExceptionSeverityFilter] = useState('ALL');
  const [exceptionStatusFilter, setExceptionStatusFilter] = useState('ALL');

  // In-Place Exception Resolution Modal State
  const [resolvingException, setResolvingException] = useState(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isSubmittingResolution, setIsSubmittingResolution] = useState(false);

  // Notes State

  // Dropdown menu state
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Task 17.5: Persistent Alert Monitoring & Lifecycle
  const [persistentAlerts, setPersistentAlerts] = useState([]);
  const [monitoringSummary, setMonitoringSummary] = useState(null);
  const [alertFilter, setAlertFilter] = useState('ACTIVE'); // 'ACTIVE' | 'ALL' | 'RESOLVED'
  const [refreshingTracking, setRefreshingTracking] = useState(false);
  const [alertActionModal, setAlertActionModal] = useState(null); // { type: 'RESOLVE' | 'SUPPRESS', alert }
  const [actionNotes, setActionNotes] = useState('');
  const [actionSubmitting, setActionSubmitting] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (shipmentId) {
      loadShipmentTracking(shipmentId);
    }
  }, [shipmentId]);

  const [refreshHistory, setRefreshHistory] = useState([]);
  const [showRefreshHistory, setShowRefreshHistory] = useState(false);

  const loadShipmentTracking = async (id, isBackground = false) => {
    const startTime = Date.now();
    try {
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      // Fetch full shipment details, unified intelligence, telemetry, persistent alerts, monitoring summary, and refresh history
      const [detailRes, intelRes, posRes, histRes, routeRes, alertsRes, monitorRes, refreshHistRes] = await Promise.allSettled([
        shipmentService.getShipmentDetail(id),
        shipmentService.getTrackingIntelligence(id),
        shipmentService.getLatestPosition(id),
        shipmentService.getPositionHistory(id, { limit: 20 }),
        shipmentService.getTrackingRoute(id),
        shipmentService.getTrackingAlerts(id, { status: 'ALL' }),
        shipmentService.getTrackingMonitoring(id),
        shipmentService.getTrackingRefreshHistory(id, { limit: 10 }),
      ]);

      if (detailRes.status === 'rejected' || !detailRes.value) {
        setError(`Shipment SH-${id} not found.`);
        return;
      }

      const res = detailRes.value;
      const data = res?.data || res;

      if (!data || (!data.shipment && !data.id)) {
        setError(`Shipment SH-${id} not found.`);
        return;
      }

      const sh = data.shipment || data;
      setShipment(sh);
      setMilestones(Array.isArray(data.milestones) ? data.milestones : []);
      
      const excs = Array.isArray(data.exceptions) ? data.exceptions : [];
      setExceptions(excs);

      setDocuments(Array.isArray(data.documents) ? data.documents : []);
      setTrackingSummary(data.tracking_summary || null);
      setFinancials(data.financial_summary || null);

      // Bind Unified Intelligence (Task 17.4)
      if (body(intelRes)) {
        const intelData = body(intelRes);
        setIntelligence(intelData);
        if (intelData.latest_position) setLatestPosition(intelData.latest_position);
        if (Array.isArray(intelData.events)) setTrackingEvents(intelData.events);
        if (intelData.journey?.milestones?.length > 0 && !selectedMilestone) {
          const current = intelData.journey.milestones.find((m) => m.is_current) || intelData.journey.milestones[0];
          setSelectedMilestone(current);
        }
      }

      // Persistent Tracking Alerts & Monitoring Summary (Task 17.5)
      if (Array.isArray(body(alertsRes))) {
        setPersistentAlerts(body(alertsRes));
      } else if (Array.isArray(body(intelRes)?.alerts)) {
        // Fallback to calculated alerts if DB table is initializing
        const fallback = body(intelRes).alerts.map((ca, idx) => ({
          id: idx + 1,
          alert_key: ca.id,
          alert_type: ca.type,
          severity: ca.severity,
          title: ca.title,
          description: ca.description,
          status: 'OPEN',
          first_detected_at: ca.created_at || new Date().toISOString(),
          last_detected_at: new Date().toISOString(),
        }));
        setPersistentAlerts(fallback);
      }

      if (body(monitorRes)) {
        setMonitoringSummary(body(monitorRes));
      }

      // Real-time backend tracking data bindings
      if (body(posRes) && !latestPosition) {
        const pData = body(posRes);
        setLatestPosition(Array.isArray(pData) ? pData[0] : pData);
      }
      if (Array.isArray(body(histRes))) {
        setPositionHistory(body(histRes));
      }
      if (body(routeRes)) {
        setTrackingRoute(body(routeRes));
      }
      if (Array.isArray(body(refreshHistRes))) {
        setRefreshHistory(body(refreshHistRes));
      }

      if (isBackground) {
        const elapsed = Date.now() - startTime;
        if (elapsed < 650) {
          await new Promise((r) => setTimeout(r, 650 - elapsed));
        }
        setJustRefreshed(true);
        setTimeout(() => setJustRefreshed(false), 2000);
      }
    } catch (err) {
      console.error('Error fetching dedicated tracking details:', err);
      setError('We could not load tracking for this shipment. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // ── Task 17.5 & 17.6: Monitoring, Provider Transparency & Refresh Handlers ─────────
  const [refreshFeedback, setRefreshFeedback] = useState(null);

  const handleTriggerTrackingRefresh = async () => {
    try {
      setRefreshingTracking(true);
      const res = await shipmentService.refreshShipmentTracking(shipmentId);
      const resultData = res?.success !== undefined ? res.data : res;
      if (resultData) {
        if (resultData.intelligence) {
          setIntelligence(resultData.intelligence);
          if (resultData.intelligence.latest_position) {
            setLatestPosition(resultData.intelligence.latest_position);
          }
        }
        if (resultData.message) {
          setRefreshFeedback({
            message: resultData.message,
            usedFallback: resultData.used_fallback,
            success: resultData.success,
          });
          setTimeout(() => setRefreshFeedback(null), 4000);
        }
      }
      await loadShipmentTracking(shipmentId, true);
    } catch (err) {
      console.error('Failed to trigger telemetry refresh from provider:', err);
      setRefreshFeedback({
        message: 'Unable to refresh tracking right now. Showing the latest available operational tracking data.',
        usedFallback: true,
        success: false,
      });
      setTimeout(() => setRefreshFeedback(null), 4000);
    } finally {
      setRefreshingTracking(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      setActionSubmitting(true);
      await shipmentService.acknowledgeTrackingAlert(shipmentId, alertId);
      setPersistentAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: 'ACKNOWLEDGED', acknowledged_at: new Date().toISOString() } : a))
      );
      const monRes = await shipmentService.getTrackingMonitoring(shipmentId);
      if (monRes) setMonitoringSummary(monRes?.success !== undefined ? monRes.data : monRes);
    } catch (err) {
      console.error('Failed to acknowledge alert:', err);
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleConfirmAlertAction = async () => {
    if (!alertActionModal) return;
    const { type, alert } = alertActionModal;
    try {
      setActionSubmitting(true);
      if (type === 'RESOLVE') {
        await shipmentService.resolveTrackingAlert(shipmentId, alert.id, actionNotes);
        setPersistentAlerts((prev) =>
          prev.map((a) => (a.id === alert.id ? { ...a, status: 'RESOLVED', resolved_at: new Date().toISOString() } : a))
        );
      } else if (type === 'SUPPRESS') {
        await shipmentService.suppressTrackingAlert(shipmentId, alert.id, actionNotes);
        setPersistentAlerts((prev) =>
          prev.map((a) => (a.id === alert.id ? { ...a, status: 'SUPPRESSED', suppressed_at: new Date().toISOString() } : a))
        );
      }
      const monRes = await shipmentService.getTrackingMonitoring(shipmentId);
      if (monRes) setMonitoringSummary(monRes?.success !== undefined ? monRes.data : monRes);
      setAlertActionModal(null);
      setActionNotes('');
    } catch (err) {
      console.error(`Failed to ${type.toLowerCase()} alert:`, err);
    } finally {
      setActionSubmitting(false);
    }
  };

  const copyToClipboard = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // In-Place Exception Resolution Handler
  const handleConfirmResolve = async () => {
    if (!resolvingException) return;
    try {
      setIsSubmittingResolution(true);
      await shipmentService.resolveException(shipment.id, resolvingException.id, resolutionNotes || 'Resolved from the tracking page.');
      
      // Update local state in-place
      setExceptions((prev) =>
        prev.map((e) => (e.id === resolvingException.id ? { ...e, status: 'RESOLVED', resolution_notes: resolutionNotes || 'Resolved' } : e))
      );
      setResolvingException(null);
      setResolutionNotes('');
    } catch (err) {
      console.error('Could not save the resolution:', err);
      setError(null);
      window.alert('This problem could not be marked as solved. Please try again.');
    } finally {
      setIsSubmittingResolution(false);
    }
  };

  // Port details
  const origin = parsePort(shipment?.origin_port || shipment?.origin);
  const dest = parsePort(shipment?.destination_port || shipment?.destination);

  const containerList = [
    intelligence?.lineage?.container_number,
    shipment?.container_number,
    ...(Array.isArray(shipment?.container_numbers) ? shipment.container_numbers : []),
  ].filter((c, i, arr) => c && arr.indexOf(c) === i);

  // Tracking calculations
  const progressPct =
    intelligence?.progress_percentage ??
    trackingSummary?.progress_percentage ??
    progressFor(shipment);

  const health = healthOf({
    ...shipment,
    eta: shipment?.eta || shipment?.planned_eta,
    active_exceptions_count: shipment?.active_exceptions_count ?? exceptions.filter((e) => e.status === 'OPEN' || e.status === 'ACTIVE').length,
  });

  // Dates & Schedule
  const schedule = intelligence?.schedule || {};
  const displayPlannedEtd = schedule.planned_etd || trackingSummary?.planned_etd || shipment?.planned_etd || shipment?.etd || null;
  const displayActualDeparture = schedule.actual_etd || trackingSummary?.actual_etd || shipment?.actual_departure || null;
  const displayPlannedEta = schedule.planned_eta || trackingSummary?.planned_eta || shipment?.planned_eta || shipment?.eta || null;
  const displayEstimatedArrival = schedule.estimated_arrival || trackingSummary?.actual_arrival || shipment?.actual_arrival || shipment?.estimated_arrival || null;

  const activeExceptionsCount = exceptions.filter((e) => e.status === 'ACTIVE').length;
  const arrivalNoteText = shipment ? arrivalNote({ ...shipment, eta: displayPlannedEta, actual_arrival: shipment.actual_arrival }) : '';
  const varianceText = (days) => {
    if (days == null || Math.abs(days) < 0.5) return { text: 'On time', tone: 'ontime' };
    const d = Math.round(Math.abs(days));
    return days > 0 ? { text: `${d} day${d === 1 ? '' : 's'} late`, tone: 'late' } : { text: `${d} day${d === 1 ? '' : 's'} early`, tone: 'ontime' };
  };
  const depVariance = displayActualDeparture ? varianceText(schedule.departure_variance_days) : null;
  const arrVariance = displayPlannedEta ? varianceText(schedule.arrival_variance_days) : null;
  const criticalDelay = intelligence?.journey?.critical_path_delay_days || 0;

  // Normalized Events with Date Grouping (Task 17.4)
  const rawEventsList = useMemo(() => {
    if (trackingEvents && trackingEvents.length > 0) {
      return trackingEvents.map((ev) => {
        let icon = Activity;
        if (ev.category === 'CARRIER') icon = Anchor;
        if (ev.category === 'AIS') icon = Ship;
        if (ev.category === 'TERMINAL') icon = Box;
        if (ev.category === 'SYSTEM') icon = CheckCircle2;
        return {
          id: ev.id || ev.event_id,
          rawDate: ev.event_time,
          time: formatDateTime(ev.event_time),
          dateGroup: formatEventDateHeader(ev.event_time),
          title: ev.title,
          desc: ev.description,
          source: ev.source || 'CARRIER',
          category: ev.category || 'CARRIER',
          loc: ev.location,
          icon,
        };
      });
    }

    return [];
  }, [trackingEvents]);

  const filteredEvents = useMemo(() => {
    if (eventCategoryFilter === 'ALL') return rawEventsList;
    return rawEventsList.filter((ev) => ev.category === eventCategoryFilter);
  }, [rawEventsList, eventCategoryFilter]);

  // Group events by date for professional chronological streaming
  const groupedEvents = useMemo(() => {
    const groups = {};
    filteredEvents.forEach((ev) => {
      const g = ev.dateGroup || 'EARLIER';
      if (!groups[g]) groups[g] = [];
      groups[g].push(ev);
    });
    return groups;
  }, [filteredEvents]);

  const filteredExceptions = useMemo(() => {
    return exceptions.filter((e) => {
      if (exceptionSeverityFilter !== 'ALL' && e.severity !== exceptionSeverityFilter) return false;
      if (exceptionStatusFilter !== 'ALL' && e.status !== exceptionStatusFilter) return false;
      return true;
    });
  }, [exceptions, exceptionSeverityFilter, exceptionStatusFilter]);

  const journeyMilestones = useMemo(() => {
    if (intelligence?.journey?.milestones?.length > 0) {
      return intelligence.journey.milestones;
    }
    return [];
  }, [intelligence, latestPosition]);

  if (loading && !shipment) {
    return (
      <div className="trkd-page">
        <div className="trkd-loading-container">
          <RotateCw size={24} className="trkd-spin" />
          <span>Loading tracking…</span>
        </div>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="trkd-page">
        <div className="trkd-error-card">
          <AlertCircle size={28} className="trkd-err-icon" />
          <h3>Tracking not available</h3>
          <p>{error || `Shipment SH-${shipmentId} could not be loaded.`}</p>
          <div className="trkd-err-actions">
            <button className="trkd-btn-secondary" onClick={() => navigate('/dashboard/tracking')}>
              ← Back to Live Fleet Tracking
            </button>
            <button className="trkd-btn-primary" onClick={() => loadShipmentTracking(shipmentId)}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const freshnessLabel = intelligence?.data_freshness || latestPosition?.data_freshness || 'RECENT';
  const activeMilestone = selectedMilestone || journeyMilestones.find((m) => m.is_current) || journeyMilestones[0];

  return (
    <div className="trkd-page">
      {/* ── Breadcrumb & Top Header ────────────────────────────────────────── */}
      <div className="trkd-top-bar">
        <div className="trkd-breadcrumb">
          <Link to="/dashboard/tracking">Tracking</Link>
          <ChevronRight size={13} />
          <span className="active">Tracking Detail</span>
        </div>

        <div className="trkd-header-row">
          <div className="trkd-header-left">
            <div className="trkd-title-group">
              <h1 className="trkd-title">{shipment.shipment_number || `SH-${shipment.id}`}</h1>
              <span className={`trkd-health-badge trkd-health-${health.key}`}>
                {health.label}
              </span>
            </div>
            <p className="trkd-subtitle">
              Where this shipment is, each step of its journey, and any problems.
            </p>
          </div>

          <div className="trkd-header-actions">
            <button
              className={`trkd-btn-secondary ${justRefreshed ? 'trkd-btn-refreshed' : ''}`}
              onClick={() => loadShipmentTracking(shipmentId, true)}
              disabled={refreshing}
            >
              <RotateCw size={13} className={refreshing ? 'trkd-spin' : ''} />
              <span>{refreshing ? 'Refreshing...' : justRefreshed ? '✓ Updated' : 'Refresh'}</span>
            </button>

            <button
              className="trkd-btn-secondary"
              onClick={() => copyToClipboard(window.location.href, 'share')}
            >
              <Share2 size={13} />
              <span>{copiedKey === 'share' ? 'Link Copied!' : 'Share'}</span>
            </button>

            <button className="trkd-btn-secondary" onClick={() => window.print()}>
              <Download size={13} />
              <span>Download Report</span>
            </button>

            <button
              className="trkd-btn-primary"
              onClick={() => navigate(`/dashboard/shipments/${shipment.id}`)}
            >
              <Box size={14} /> Open Shipment
            </button>

            <div className="trkd-menu-wrap" ref={menuRef}>
              <button className="trkd-btn-icon" onClick={() => setMenuOpen(!menuOpen)}>
                <MoreVertical size={16} />
              </button>
              {menuOpen && (
                <div className="trkd-dropdown-menu">
                  {shipment.booking_id && (
                    <button
                      className="trkd-dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(`/dashboard/bookings/${shipment.booking_id}`);
                      }}
                    >
                      <ExternalLink size={13} /> View Booking
                    </button>
                  )}
                  {shipment.rfq_id && (
                    <button
                      className="trkd-dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(`/dashboard/rfq/${shipment.rfq_id}`);
                      }}
                    >
                      <FileCode size={13} /> Open the RFQ
                    </button>
                  )}
                  <button
                    className="trkd-dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate(`/dashboard/shipments/${shipment.id}`);
                    }}
                  >
                    <FileText size={13} /> Documents
                  </button>
                  <button
                    className="trkd-dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate(`/dashboard/shipments/${shipment.id}`);
                    }}
                  >
                    <DollarSign size={13} /> Costs and billing
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Task 17.5, 17.6 & 17.7: Operational Control Bar with Automation & Transparency ── */}
      {refreshFeedback && (
        <div className={`trkd-refresh-feedback-banner ${refreshFeedback.success ? 'feedback-success' : 'feedback-fallback'}`}>
          <div className="trkd-rfb-left">
            <Info size={14} className={refreshFeedback.success ? 'blue' : 'amber'} />
            <span>{refreshFeedback.message}</span>
          </div>
          <button className="trkd-rfb-close" onClick={() => setRefreshFeedback(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      <div className="trkd-ctrl-bar">
        <div className="trkd-cb-left">
          <div className="trkd-cb-item">
            <span className="trkd-cb-label">DATA</span>
            {intelligence?.provider_metadata?.provider_type === 'DEMO' || (intelligence?.tracking_source && intelligence.tracking_source.includes('Simulation')) ? (
              <span className="trkd-source-badge badge-demo" title="Positions and events are examples. Connect carrier tracking to see real data.">
                <span className="trkd-demo-glyph">◐</span> Sample data (no live tracking connected)
              </span>
            ) : intelligence?.provider_metadata?.provider_type === 'AIS' ? (
              <span className="trkd-source-badge badge-ais" title="Live vessel positions">
                <span className="trkd-live-pulse-dot" /> Live vessel position
              </span>
            ) : intelligence?.provider_metadata?.provider_type === 'CARRIER' ? (
              <span className="trkd-source-badge badge-carrier" title="Updates from the carrier">
                <span className="trkd-live-pulse-dot blue" /> From the carrier
              </span>
            ) : (
              <span className="trkd-source-badge badge-unavailable" title="No live positions; showing saved steps only">
                <span className="trkd-unavail-glyph">○</span> Saved steps only
              </span>
            )}
          </div>

          <div className="trkd-cb-item">
            <span className="trkd-cb-label">UPDATES</span>
            {monitoringSummary?.automatic_refresh_enabled ? (
              <span className="trkd-auto-badge badge-auto" title={`Automated state-based sync active (~${monitoringSummary.refresh_interval_minutes || 60}m interval)`}>
                <span className="trkd-auto-dot" /> Automatic
              </span>
            ) : (
              <span className="trkd-auto-badge badge-manual" title="Manual refresh mode">
                <span className="trkd-unavail-glyph">○</span> When you refresh
              </span>
            )}
          </div>

          <div className="trkd-cb-item">
            <span className="trkd-cb-label">SOURCE</span>
            <span className="trkd-cb-val bold">
              {intelligence?.provider_metadata?.provider_name || monitoringSummary?.tracking_provider || 'None connected'}
            </span>
          </div>

          <div className="trkd-cb-item">
            <span className="trkd-cb-label">FRESHNESS</span>
            <span className={`trkd-freshness-tag tag-${freshnessLabel.toLowerCase()}`}>
              {freshnessLabel === 'LIVE' && <span className="trkd-live-pulse-dot" />}
              {freshnessLabel}
            </span>
          </div>

          <div className="trkd-cb-item">
            <span className="trkd-cb-label">LAST SYNC</span>
            <span className="trkd-cb-val">{formatDate(monitoringSummary?.last_refresh_at || latestPosition?.recorded_at || shipment.updated_at)}</span>
          </div>

          {monitoringSummary?.next_refresh_at && monitoringSummary?.automatic_refresh_enabled && (
            <div className="trkd-cb-item">
              <span className="trkd-cb-label">NEXT SYNC</span>
              <span className="trkd-cb-val muted">{formatDate(monitoringSummary.next_refresh_at)}</span>
            </div>
          )}
        </div>

        <div className="trkd-cb-right">
          <button
            className={`trkd-btn-history-toggle ${showRefreshHistory ? 'active' : ''}`}
            onClick={() => setShowRefreshHistory(!showRefreshHistory)}
            title="View recent automated and manual refresh runs"
          >
            <Clock size={12} />
            <span>Refresh history {refreshHistory.length > 0 ? `(${refreshHistory.length})` : ''}</span>
          </button>

          <button
            className={`trkd-btn-refresh-sync ${refreshingTracking ? 'trkd-syncing' : ''}`}
            onClick={handleTriggerTrackingRefresh}
            disabled={refreshingTracking}
          >
            <RefreshCw size={13} className={refreshingTracking ? 'trkd-spin' : ''} />
            <span>{refreshingTracking ? 'Refreshing…' : 'Refresh tracking'}</span>
          </button>
        </div>
      </div>

      {/* ── Task 17.7: Collapsible Refresh Activity History Panel ─────────── */}
      {showRefreshHistory && (
        <div className="trkd-refresh-history-card">
          <div className="trkd-rhc-header">
            <div className="trkd-rhc-title-box">
              <Clock size={14} className="trkd-rhc-icon" />
              <span className="trkd-rhc-title">Refresh history</span>
              <span className="trkd-rhc-badge">{refreshHistory.length} Recorded Runs</span>
            </div>
            <button className="trkd-rhc-close" onClick={() => setShowRefreshHistory(false)}>
              <X size={14} />
            </button>
          </div>

          {refreshHistory.length === 0 ? (
            <div className="trkd-rhc-empty">
              <span>No refreshes yet.</span>
            </div>
          ) : (
            <div className="trkd-rhc-table-wrap">
              <table className="trkd-rhc-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Trigger</th>
                    <th>Provider</th>
                    <th>Status</th>
                    <th>New Positions</th>
                    <th>New Events</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {refreshHistory.map((run) => (
                    <tr key={run.id || run.started_at}>
                      <td className="trkd-rhc-time">{formatDate(run.started_at)}</td>
                      <td>
                        <span className={`trkd-rhc-trigger tag-${run.trigger_type?.toLowerCase()}`}>
                          {run.trigger_type || 'MANUAL'}
                        </span>
                      </td>
                      <td className="trkd-rhc-prov">
                        {run.provider_name || '—'}
                        {run.provider_type && <span className="trkd-rhc-provtype"> ({run.provider_type})</span>}
                      </td>
                      <td>
                        <span className={`trkd-rhc-status tag-${run.status?.toLowerCase()}`}>
                          {run.status === 'SUCCESS' ? '✓ SUCCESS' : run.status === 'PARTIAL' ? '◐ PARTIAL' : run.status === 'FAILED' ? '✗ FAILED' : run.status}
                        </span>
                      </td>
                      <td className="trkd-rhc-num">{run.new_positions > 0 ? `+${run.new_positions}` : '0'}</td>
                      <td className="trkd-rhc-num">{run.new_events > 0 ? `+${run.new_events}` : '0'}</td>
                      <td className="trkd-rhc-notes">
                        {run.error_message ? (
                          <span className="trkd-rhc-err">{run.error_message}</span>
                        ) : run.used_fallback ? (
                          <span className="trkd-rhc-fallback">Persisted DB fallback used</span>
                        ) : (
                          <span className="trkd-rhc-ok">Direct feed sync</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Task 17.5: Monitoring Summary Strip ───────────────────────────── */}
      {monitoringSummary && (
        <div className="trkd-monitoring-strip">
          <div className="trkd-ms-card">
            <span className="trkd-msc-label">OPEN ALERTS</span>
            <span className={`trkd-msc-val ${monitoringSummary.open_alerts > 0 ? 'amber' : 'green'}`}>
              {monitoringSummary.open_alerts ?? 0}
            </span>
            <span className="trkd-msc-sub">Not looked at yet</span>
          </div>
          <div className="trkd-ms-card">
            <span className="trkd-msc-label">CRITICAL RISKS</span>
            <span className={`trkd-msc-val ${monitoringSummary.critical_alerts > 0 ? 'red' : 'neutral'}`}>
              {monitoringSummary.critical_alerts ?? 0}
            </span>
            <span className="trkd-msc-sub">Act now</span>
          </div>
          <div className="trkd-ms-card">
            <span className="trkd-msc-label">ACKNOWLEDGED</span>
            <span className="trkd-msc-val neutral">{monitoringSummary.acknowledged_alerts ?? 0}</span>
            <span className="trkd-msc-sub">Seen by your team</span>
          </div>
          <div className="trkd-ms-card">
            <span className="trkd-msc-label">SUPPRESSED / RESOLVED</span>
            <span className="trkd-msc-val neutral">
              {(monitoringSummary.suppressed_alerts ?? 0) + (monitoringSummary.resolved_alerts ?? 0)}
            </span>
            <span className="trkd-msc-sub">Archived</span>
          </div>
          {monitoringSummary.next_recommended_action && (
          <div className="trkd-ms-rec-box">
            <div className="trkd-rec-title-row">
              <Sparkles size={13} className="trkd-spark-icon" />
              <strong>SUGGESTED NEXT STEP</strong>
            </div>
            <p className="trkd-rec-text">{monitoringSummary.next_recommended_action}</p>
          </div>
          )}
        </div>
      )}

      {/* ── Task 17.5: Persistent Alert Queue ─────────────────────────────── */}
      {persistentAlerts.length > 0 && (
        <div className="trkd-alerts-panel">
          <div className="trkd-alerts-header">
            <div className="trkd-ah-left">
              <span className="trkd-ah-title">
                <ShieldAlert size={15} className="amber" /> ALERTS
              </span>
              <div className="trkd-alert-filter-tabs">
                <button
                  className={`trkd-aft-btn ${alertFilter === 'ACTIVE' ? 'active' : ''}`}
                  onClick={() => setAlertFilter('ACTIVE')}
                >
                  Active ({persistentAlerts.filter((a) => a.status === 'OPEN' || a.status === 'ACKNOWLEDGED').length})
                </button>
                <button
                  className={`trkd-aft-btn ${alertFilter === 'RESOLVED' ? 'active' : ''}`}
                  onClick={() => setAlertFilter('RESOLVED')}
                >
                  History ({persistentAlerts.filter((a) => a.status === 'RESOLVED' || a.status === 'SUPPRESSED').length})
                </button>
                <button
                  className={`trkd-aft-btn ${alertFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setAlertFilter('ALL')}
                >
                  All ({persistentAlerts.length})
                </button>
              </div>
            </div>
            <span className="trkd-ah-count">
              {persistentAlerts.filter((a) => a.status === 'OPEN').length} Open Alert{persistentAlerts.filter((a) => a.status === 'OPEN').length !== 1 ? 's' : ''}
            </span>
          </div>

          <div className="trkd-alerts-grid">
            {persistentAlerts
              .filter((a) => {
                if (alertFilter === 'ACTIVE') return a.status === 'OPEN' || a.status === 'ACKNOWLEDGED';
                if (alertFilter === 'RESOLVED') return a.status === 'RESOLVED' || a.status === 'SUPPRESSED';
                return true;
              })
              .map((alert) => (
                <div
                  key={alert.id || alert.alert_key}
                  className={`trkd-alert-item alert-${alert.severity?.toLowerCase() || 'info'} status-${alert.status?.toLowerCase() || 'open'}`}
                >
                  <div className="trkd-ai-left">
                    {alert.severity === 'CRITICAL' ? (
                      <AlertCircle size={15} className="red" />
                    ) : alert.severity === 'WARNING' ? (
                      <AlertTriangle size={15} className="amber" />
                    ) : (
                      <Info size={15} className="blue" />
                    )}
                    <div className="trkd-ai-body">
                      <div className="trkd-ai-title-row">
                        <strong className="trkd-ai-title">{alert.title}</strong>
                        <span className={`trkd-alert-status-pill status-${alert.status?.toLowerCase()}`}>
                          {alert.status}
                        </span>
                      </div>
                      <p className="trkd-ai-desc">{alert.description || ''}</p>
                      
                      {/* Audit Details */}
                      <div className="trkd-ai-audit-row">
                        <span>First: {formatDate(alert.first_detected_at)}</span>
                        <span>•</span>
                        <span>Last: {formatDate(alert.last_detected_at)}</span>
                        {alert.acknowledged_at && (
                          <>
                            <span>•</span>
                            <span className="trkd-audit-tag">
                              ✓ Ack {alert.acknowledged_by_name ? `by ${alert.acknowledged_by_name}` : ''}
                            </span>
                          </>
                        )}
                        {alert.resolved_at && (
                          <>
                            <span>•</span>
                            <span className="trkd-audit-tag res">
                              ✔ Resolved {alert.resolved_by_name ? `by ${alert.resolved_by_name}` : ''}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="trkd-ai-actions">
                    {alert.status === 'OPEN' && (
                      <>
                        <button
                          className="trkd-ai-btn-ack"
                          onClick={() => handleAcknowledgeAlert(alert.id)}
                          disabled={actionSubmitting}
                          title="Acknowledge this condition without dismissing the issue"
                        >
                          <CheckCheck size={12} /> Acknowledge
                        </button>
                        <button
                          className="trkd-ai-btn-suppress"
                          onClick={() => {
                            setAlertActionModal({ type: 'SUPPRESS', alert });
                            setActionNotes('');
                          }}
                          disabled={actionSubmitting}
                          title="Suppress alert notifications"
                        >
                          <PauseCircle size={12} /> Suppress
                        </button>
                      </>
                    )}

                    {alert.status === 'ACKNOWLEDGED' && (
                      <>
                        <button
                          className="trkd-ai-btn-res"
                          onClick={() => {
                            setAlertActionModal({ type: 'RESOLVE', alert });
                            setActionNotes('');
                          }}
                          disabled={actionSubmitting}
                          title="Mark alert condition as resolved"
                        >
                          <Check size={12} /> Resolve
                        </button>
                        <button
                          className="trkd-ai-btn-suppress"
                          onClick={() => {
                            setAlertActionModal({ type: 'SUPPRESS', alert });
                            setActionNotes('');
                          }}
                          disabled={actionSubmitting}
                          title="Suppress alert notifications"
                        >
                          <PauseCircle size={12} /> Suppress
                        </button>
                      </>
                    )}

                    {(alert.status === 'RESOLVED' || alert.status === 'SUPPRESSED') && (
                      <span className="trkd-ai-archived-tag">
                        {alert.status === 'RESOLVED' ? 'Resolved' : 'Suppressed'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}



      {/* ── Top Intelligence Identity Card ─────────────────────────────────── */}
      <div className="trkd-identity-card">
        {/* Column 1: Route Corridor & Identifiers */}
        <div className="trkd-id-col col-route">
          <div className="trkd-id-route">
            <div className="trkd-route-port">
              <span className="trkd-port-code">{origin.code}</span>
              <span className="trkd-port-name">{origin.city ? `${origin.name}, ${origin.country}` : ''}</span>
            </div>
            <ArrowRight size={16} className="trkd-route-arrow" />
            <div className="trkd-route-port">
              <span className="trkd-port-code">{dest.code}</span>
              <span className="trkd-port-name">{dest.city ? `${dest.name}, ${dest.country}` : ''}</span>
            </div>
          </div>

          <div className="trkd-id-meta-grid">
            <div className="trkd-meta-unit">
              <span className="trkd-meta-lbl">Booking</span>
              <div className="trkd-meta-val-row">
                <span className="trkd-mono">{shipment.booking_number || 'Not set'}</span>
                <button
                  className="trkd-btn-copy"
                  onClick={() => copyToClipboard(shipment.booking_number, 'booking')}
                  title="Copy Booking Number"
                >
                  {copiedKey === 'booking' ? <Check size={11} /> : <Copy size={11} />}
                </button>
              </div>
            </div>

            <div className="trkd-meta-unit">
              <span className="trkd-meta-lbl">Shipment</span>
              <span className="trkd-meta-val bold">{shipment.shipment_number || `SH-${shipment.id}`}</span>
            </div>

            <div className="trkd-meta-unit">
              <span className="trkd-meta-lbl">{isAir(shipment.transport_mode) ? 'MAWB' : 'Container'}</span>
              <div className="trkd-meta-val-row">
                <span className="trkd-mono">
                  {(isAir(shipment.transport_mode) ? shipment.mbl_number : containerList[0]) || 'Not set'}
                </span>
                <button
                  className="trkd-btn-copy"
                  onClick={() => (isAir(shipment.transport_mode) ? copyToClipboard(shipment.mbl_number, 'container') : copyToClipboard(containerList[0], 'container'))}
                  title="Copy Container Number"
                >
                  {copiedKey === 'container' ? <Check size={11} /> : <Copy size={11} />}
                </button>
                {containerList.length > 1 && <span className="trkd-badge-sub">+{containerList.length - 1} more</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: Carrier & Vessel Specs */}
        <div className="trkd-id-col col-carrier">
          <div className="trkd-carrier-item">
            <div className="trkd-icon-box blue">
              <Compass size={15} />
            </div>
            <div className="trkd-carrier-body">
              <span className="trkd-spec-lbl">CARRIER</span>
              <strong className="trkd-spec-title">{shipment.carrier_scac || 'Not set'}</strong>
              {shipment.carrier_name && <span className="trkd-spec-sub">{shipment.carrier_name}</span>}
            </div>
          </div>

          <div className="trkd-carrier-item">
            <div className="trkd-icon-box cyan">
              <Ship size={15} />
            </div>
            <div className="trkd-carrier-body">
              <span className="trkd-spec-lbl">{isAir(shipment.transport_mode) ? 'FLIGHT' : 'VESSEL / VOYAGE'}</span>
              <strong className="trkd-spec-title">{(isAir(shipment.transport_mode) ? shipment.flight_number : shipment.vessel_name || latestPosition?.vessel_name) || 'Not set'}</strong>
              <span className="trkd-spec-sub">{!isAir(shipment.transport_mode) && shipment.voyage_number ? `Voyage ${shipment.voyage_number}` : ''}</span>
            </div>
          </div>

          <div className="trkd-carrier-item">
            <div className="trkd-icon-box purple">
              <Box size={15} />
            </div>
            <div className="trkd-carrier-body">
              <span className="trkd-spec-lbl">SERVICE</span>
              <strong className="trkd-spec-title">{shipment.transport_mode ? statusLabel(shipment.transport_mode) : 'Not set'}</strong>
              {shipment.service_type && <span className="trkd-spec-sub">{shipment.service_type}</span>}
            </div>
          </div>
        </div>

        {/* Column 3: Live Status & Location Coordinates */}
        <div className="trkd-id-col col-status">
          <div className="trkd-status-block">
            <span className="trkd-spec-lbl">STATUS</span>
            <div className="trkd-live-status-val">
              <span className="trkd-pulse-dot" />
              <strong>{statusLabel(shipment.status)}</strong>
            </div>
          </div>

          <div className="trkd-status-block">
            <span className="trkd-spec-lbl">CURRENT LOCATION</span>
            <strong className="trkd-loc-name">{latestPosition?.location_name || 'No position received yet'}</strong>
            <span className="trkd-coords">
              {latestPosition?.latitude != null ? formatCoords(latestPosition.latitude, latestPosition.longitude) : ''}
            </span>
          </div>

          <div className="trkd-status-block">
            <span className="trkd-spec-lbl">DATA FRESHNESS</span>
            <strong className="trkd-update-ago">{freshnessLabel}</strong>
            <span className="trkd-update-full">{latestPosition?.recorded_at ? formatDateTime(latestPosition.recorded_at) : ''}</span>
          </div>
        </div>

        {/* Column 4: Topographical Ocean Path Map Tile */}
        <div className="trkd-id-col col-map-tile">
          <InteractiveTrackingMap
            origin={origin}
            destination={dest}
            currentPosition={latestPosition}
            route={trackingRoute}
            positionHistory={positionHistory}
            dataFreshness={freshnessLabel}
            height="125px"
            compact={true}
          />
        </div>
      </div>

      {/* ── 7-Metric Telemetry KPI Strip ────────────────────────────────────── */}
      <div className="trkd-kpi-strip">
        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">On time?</span>
          <span className={`trkd-health-pill trkd-health-${health.key}`}>
            {health.label}
          </span>
          {arrivalNoteText && (
            <span className={`trkd-su-sub ${/late/.test(arrivalNoteText) ? 'late' : 'positive'}`}>{arrivalNoteText}</span>
          )}
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Progress</span>
          <span className="trkd-su-val">{progressPct}%</span>
          <div className="trkd-mini-prog-bar">
            <div className="trkd-mini-prog-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="trkd-su-sub">of the journey</span>
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Planned ETD</span>
          <span className="trkd-su-val">{formatDateOnly(displayPlannedEtd)}</span>
          <span className="trkd-su-sub">{origin.city ? `${origin.city}, ${origin.country}` : ''}</span>
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Actual Departure</span>
          <span className="trkd-su-val">{formatDateOnly(displayActualDeparture)}</span>
          {depVariance && <span className={`trkd-su-sub ${depVariance.tone === 'late' ? 'late' : 'positive'}`}>{depVariance.text}</span>}
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Planned ETA</span>
          <span className="trkd-su-val">{formatDateOnly(displayPlannedEta)}</span>
          <span className="trkd-su-sub">{dest.city ? `${dest.city}, ${dest.country}` : ''}</span>
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Actual arrival</span>
          <span className="trkd-su-val">{formatDateOnly(displayEstimatedArrival)}</span>
          {!displayEstimatedArrival && <span className="trkd-su-sub">Not arrived yet</span>}
        </div>

        <div className="trkd-strip-unit">
          <span className="trkd-su-lbl">Active Exceptions</span>
          <span className="trkd-su-val red">{activeExceptionsCount}</span>
          <button className="trkd-su-sub link-red" onClick={() => setActiveTab('exceptions')}>
            View exceptions
          </button>
        </div>
      </div>

      {/* ── Tabs Navigation ─────────────────────────────────────────────────── */}
      <div className="trkd-tabs-row">
        {[
          { id: 'journey', label: 'Journey' },
          { id: 'map', label: 'Map' },
          { id: 'milestones', label: `Steps (${journeyMilestones.length})` },
          { id: 'events', label: `Events (${filteredEvents.length})` },
          {
            id: 'exceptions',
            label: 'Problems',
            badge: activeExceptionsCount > 0 ? activeExceptionsCount : null,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            className={`trkd-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.badge && <span className="trkd-tab-badge">{tab.badge}</span>}
          </button>
        ))}
      </div>

      {/* ── Tab Content: 1. Journey Timeline & Overview (Task 17.4 Enhanced) ── */}
      {activeTab === 'journey' && (
        <div className="trkd-journey-workspace">
          {/* Top Horizontal Operational Stepper Card */}
          <div className="trkd-card trkd-horizontal-journey-card">
            <div className="trkd-card-header">
              <div>
                <h3 className="trkd-card-title">Journey</h3>
                <div className="trkd-journey-subtitle">
                  <span className="trkd-js-intro">Each step</span>
                  <div className="trkd-js-corridor">
                    <strong className="trkd-js-port">{origin.code}</strong>
                    {origin.city && <span className="trkd-js-city">({origin.city})</span>}
                    <ArrowRight size={13} className="trkd-js-arrow" />
                    <strong className="trkd-js-port">{dest.code}</strong>
                    {dest.city && <span className="trkd-js-city">({dest.city})</span>}
                  </div>
                  <span className="trkd-js-dot">•</span>
                  <span className="trkd-js-pct-pill">{progressPct}% Completed</span>
                </div>
              </div>
              <span className="trkd-live-badge-pulse">
                <span className="trkd-pulse-dot" /> {statusLabel(shipment.status)}
              </span>
            </div>

            {/* Horizontal Stepper Row */}
            <div className="trkd-h-stepper">
              {journeyMilestones.map((m, idx) => {
                const isSelected = selectedMilestone?.code === m.code;
                return (
                  <div
                    key={m.code}
                    className={`trkd-hs-step ${m.state.toLowerCase()} ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedMilestone(m)}
                  >
                    <div className="trkd-hs-marker-row">
                      <div className="trkd-hs-dot">
                        {m.state === 'COMPLETED' ? (
                          <Check size={12} className="check-icon" />
                        ) : m.state === 'CURRENT' ? (
                          <span className="current-dot" />
                        ) : m.state === 'DELAYED' ? (
                          <AlertTriangle size={11} className="amber" />
                        ) : (
                          <span className="upcoming-dot" />
                        )}
                      </div>
                      {idx < journeyMilestones.length - 1 && (
                        <div className={`trkd-hs-line ${m.is_completed ? 'completed' : ''}`} />
                      )}
                    </div>

                    <div className="trkd-hs-info">
                      <strong className="trkd-hs-name">{m.label}</strong>
                      <span className="trkd-hs-status">
                        {m.state === 'COMPLETED' ? 'Completed' : m.state === 'CURRENT' ? 'Now' : m.state === 'DELAYED' ? 'Delayed' : 'Upcoming'}
                      </span>
                      <span className="trkd-hs-date">
                        {m.actual_date ? formatDateOnly(m.actual_date) : m.planned_date ? formatDateOnly(m.planned_date) : 'Pending'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Milestone Selected Detail Bar */}
            {activeMilestone && (
              <div className="trkd-milestone-inspector">
                <div className="trkd-mi-left">
                  <div className="trkd-mi-code-badge">{activeMilestone.code}</div>
                  <div>
                    <strong className="trkd-mi-title">{activeMilestone.label}</strong>
                    <span className="trkd-mi-loc"><MapPin size={12} /> {activeMilestone.location}</span>
                  </div>
                </div>
                <div className="trkd-mi-grid">
                  <div className="trkd-mi-unit">
                    <span>PLANNED DATE</span>
                    <strong>{formatDateTime(activeMilestone.planned_date)}</strong>
                  </div>
                  <div className="trkd-mi-unit">
                    <span>ACTUAL / ESTIMATED</span>
                    <strong>{formatDateTime(activeMilestone.actual_date || activeMilestone.planned_date)}</strong>
                  </div>
                  <div className="trkd-mi-unit">
                    <span>LIFECYCLE STATUS</span>
                    <strong className={`status-${activeMilestone.state.toLowerCase()}`}>
                      {activeMilestone.state}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2-Column Operational Grid: Map & Schedule Intelligence */}
          <div className="trkd-journey-main-grid">
            {/* Center Column: Live Vessel & Route Map */}
            <div className="trkd-card trkd-map-panel">
              <div className="trkd-card-header">
                <h3 className="trkd-card-title">Position</h3>
                <button className="trkd-btn-ghost-sm" onClick={() => setActiveTab('map')}>
                  <Maximize2 size={12} /> View Full Map
                </button>
              </div>

              <InteractiveTrackingMap
                origin={origin}
                destination={dest}
                currentPosition={latestPosition}
                route={trackingRoute}
                positionHistory={positionHistory}
                dataFreshness={freshnessLabel}
                height="280px"
              />

              <div className="trkd-telemetry-metrics-bar" style={{ marginTop: '12px' }}>
                <div className="trkd-tmb-item">
                  <span className="trkd-tmb-lbl">Current Location</span>
                  <strong className="trkd-tmb-val">{latestPosition?.location_name || '—'}</strong>
                  <span className="trkd-tmb-sub">
                    {latestPosition?.latitude != null ? formatCoords(latestPosition.latitude, latestPosition.longitude) : 'No position yet'}
                  </span>
                </div>

                <div className="trkd-tmb-item">
                  <span className="trkd-tmb-lbl">Sailing Speed</span>
                  <strong className="trkd-tmb-val">{latestPosition?.speed_knots != null ? `${latestPosition.speed_knots} kts` : '—'}</strong>
                  
                </div>

                <div className="trkd-tmb-item">
                  <span className="trkd-tmb-lbl">Course / Heading</span>
                  <strong className="trkd-tmb-val">{latestPosition?.heading_degrees != null ? `${latestPosition.heading_degrees}°` : '—'}</strong>
                  
                </div>

                <div className="trkd-tmb-item">
                  <span className="trkd-tmb-lbl">Data Freshness</span>
                  <strong className="trkd-tmb-val green">{freshnessLabel}</strong>
                  
                </div>
              </div>
            </div>

            {/* Right Column: Schedule Intelligence & Lineage Stack */}
            <div className="trkd-sidebar-stack">
              {/* Task 17.4: Schedule Intelligence Card */}
              <div className="trkd-card trkd-schedule-card">
                <div className="trkd-card-header">
                  <h3 className="trkd-card-title">Schedule</h3>
                  {arrivalNoteText && (
                    <span className={`trkd-tag-sched ${/late/.test(arrivalNoteText) ? 'delayed' : 'ontime'}`}>{arrivalNoteText}</span>
                  )}
                </div>

                <div className="trkd-table-wrap">
                  <table className="trkd-sched-table">
                    <thead>
                      <tr>
                        <th></th>
                        <th>PLANNED</th>
                        <th>ACTUAL</th>
                        <th>DIFFERENCE</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Departure</strong></td>
                        <td>{formatDateOnly(displayPlannedEtd)}</td>
                        <td><strong>{formatDateOnly(displayActualDeparture)}</strong></td>
                        <td>{depVariance ? <span className={`trkd-delay-tag ${depVariance.tone}`}>{depVariance.text}</span> : '—'}</td>
                      </tr>
                      <tr>
                        <td><strong>Arrival</strong></td>
                        <td>{formatDateOnly(displayPlannedEta)}</td>
                        <td><strong>{formatDateOnly(displayEstimatedArrival)}</strong></td>
                        <td>
                          {displayEstimatedArrival && arrVariance
                            ? <span className={`trkd-delay-tag ${arrVariance.tone}`}>{arrVariance.text}</span>
                            : arrivalNoteText && arrivalNoteText !== 'On time'
                              ? <span className={`trkd-delay-tag ${/late/.test(arrivalNoteText) ? 'late' : 'ontime'}`}>{arrivalNoteText}</span>
                              : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>

              {/* Lineage & Operational Carrier Profile */}
              <div className="trkd-card trkd-lineage-card">
                <h3 className="trkd-card-title">References</h3>
                <div className="trkd-intel-list">
                  <div className="trkd-intel-row">
                    <span className="trkd-ir-lbl">Booking Number</span>
                    <strong className="trkd-ir-val mono">{shipment.booking_number || 'Not set'}</strong>
                  </div>
                  <div className="trkd-intel-row">
                    <span className="trkd-ir-lbl">{isAir(shipment.transport_mode) ? 'Master air waybill' : 'Master Bill of Lading'}</span>
                    <strong className="trkd-ir-val mono">{intelligence?.lineage?.mbl_number || shipment.mbl_number || 'Not set'}</strong>
                  </div>
                  <div className="trkd-intel-row">
                    <span className="trkd-ir-lbl">{isAir(shipment.transport_mode) ? 'Airline' : 'Carrier Line'}</span>
                    <strong className="trkd-ir-val">{shipment.carrier_name || shipment.carrier_scac || 'Not set'}</strong>
                  </div>
                </div>

                <div className="trkd-lineage-actions">
                  <button
                    className="trkd-btn-secondary w-full"
                    onClick={() => navigate(`/dashboard/shipments/${shipment.id}`)}
                  >
                    <Box size={13} /> Open the shipment
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Tab Content: 2. Live Map Expanded ───────────────────────────────── */}
      {activeTab === 'map' && (
        <div className="trkd-map-full-workspace">
          {/* Main Map View Card */}
          <div className="trkd-card trkd-map-main-card">
            <div className="trkd-card-header">
              <div>
                <h3 className="trkd-card-title">Route map</h3>
                <div className="trkd-map-subtitle">
                  <span className="trkd-ms-live-dot" />
                  <span className="trkd-ms-text">Latest known position on the route</span>
                  <span className="trkd-js-dot">•</span>
                </div>
              </div>
              <div className="trkd-map-legend">
                <span className="trkd-legend-item">
                  <span className="trkd-leg-dot origin" />
                  <span>Origin <strong className="trkd-leg-code">({origin.code})</strong></span>
                </span>
                <span className="trkd-legend-item">
                  <span className="trkd-leg-dot vessel" />
                  <span>Active Vessel</span>
                </span>
                <span className="trkd-legend-item">
                  <span className="trkd-leg-dot dest" />
                  <span>Destination <strong className="trkd-leg-code">({dest.code})</strong></span>
                </span>
                <span className="trkd-legend-item">
                  <span className="trkd-leg-line" />
                  <span>Route</span>
                </span>
              </div>
            </div>

            <InteractiveTrackingMap
              origin={origin}
              destination={dest}
              currentPosition={latestPosition}
              route={trackingRoute}
              positionHistory={positionHistory}
              dataFreshness={freshnessLabel}
              height="380px"
            />

            {/* Bottom Comprehensive Telemetry Strip */}
            <div className="trkd-map-detail-grid">
              <div className="trkd-mdg-card">
                <span className="trkd-mdg-lbl">CURRENT COORDINATES</span>
                <strong className="trkd-mdg-val">
                  {latestPosition?.latitude != null ? formatCoords(latestPosition.latitude, latestPosition.longitude) : 'No position yet'}
                </strong>
                <span className="trkd-mdg-sub">{latestPosition?.location_name || 'No position received yet'}</span>
              </div>
              <div className="trkd-mdg-card">
                <span className="trkd-mdg-lbl">SAILING SPEED & HEADING</span>
                <strong className="trkd-mdg-val">
                  {latestPosition?.speed_knots != null ? `${latestPosition.speed_knots} kts · ${latestPosition.heading_degrees ?? '—'}°` : ''}
                </strong>
                <span className="trkd-mdg-sub">On Standard Sea Track</span>
              </div>
              <div className="trkd-mdg-card">
                <span className="trkd-mdg-lbl">DISTANCE REMAINING</span>
                <strong className="trkd-mdg-val">
                  {trackingRoute?.distance_remaining_nm ? `${Math.round(trackingRoute.distance_remaining_nm).toLocaleString()} NM` : '—'}
                </strong>
                <span className="trkd-mdg-sub">{progressPct}% of voyage completed</span>
              </div>
              <div className="trkd-mdg-card">
                <span className="trkd-mdg-lbl">PLANNED ARRIVAL</span>
                <strong className="trkd-mdg-val">{displayPlannedEta ? formatDateOnly(displayPlannedEta) : 'Not set'}</strong>
                {arrivalNoteText && <span className={`trkd-mdg-sub ${/late/.test(arrivalNoteText) ? '' : 'green'}`}>{arrivalNoteText}</span>}
              </div>
            </div>
          </div>

          {/* Right Supporting Operational Card */}
          <div className="trkd-card trkd-map-side-card">
            <h3 className="trkd-card-title">Vessel & Carrier Profile</h3>
            <div className="trkd-side-profile">
              <div className="trkd-sp-row">
                <span>Vessel Name</span>
                <strong>{shipment.vessel_name || latestPosition?.vessel_name || 'Not set'}</strong>
              </div>
              <div className="trkd-sp-row">
                <span>Voyage</span>
                <strong>{shipment.voyage_number || 'Not set'}</strong>
              </div>
              <div className="trkd-sp-row">
                <span>Carrier</span>
                <strong>{shipment.carrier_name || shipment.carrier_scac || 'Not set'}</strong>
              </div>
              <div className="trkd-sp-row">
                <span>Position source</span>
                <strong>{latestPosition?.tracking_source || 'None yet'}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Tab Content: 3. Milestones ──────────────────────────────────────── */}
      {activeTab === 'milestones' && (
        <div className="trkd-milestones-workspace">
          {/* Top Milestone KPI Strip */}
          <div className="trkd-ms-kpi-bar">
            <div className="trkd-mkb-unit">
              <span className="trkd-mkb-lbl">TOTAL MILESTONES</span>
              <strong className="trkd-mkb-val">{journeyMilestones.length}</strong>
            </div>
            <div className="trkd-mkb-unit green">
              <span className="trkd-mkb-lbl">COMPLETED</span>
              <strong className="trkd-mkb-val">
                {journeyMilestones.filter((m) => m.state === 'COMPLETED').length}
              </strong>
            </div>
            <div className="trkd-mkb-unit blue">
              <span className="trkd-mkb-lbl">IN PROGRESS</span>
              <strong className="trkd-mkb-val">
                {journeyMilestones.filter((m) => m.state === 'CURRENT').length}
              </strong>
            </div>
            <div className="trkd-mkb-unit">
              <span className="trkd-mkb-lbl">UPCOMING</span>
              <strong className="trkd-mkb-val">
                {journeyMilestones.filter((m) => m.state === 'UPCOMING').length}
              </strong>
            </div>
            <div className="trkd-mkb-unit">
              <span className="trkd-mkb-lbl">BEHIND PLAN</span>
              <strong className={`trkd-mkb-val ${criticalDelay >= 0.5 ? 'amber' : ''}`}>
                {criticalDelay >= 0.5 ? `${Math.round(criticalDelay)} day${Math.round(criticalDelay) === 1 ? '' : 's'}` : 'No delay'}
              </strong>
            </div>
          </div>

          <div className="trkd-ms-main-grid">
            {/* Detailed Table */}
            <div className="trkd-card trkd-ms-table-card">
              <div className="trkd-card-header">
                <h3 className="trkd-card-title">Steps</h3>
              </div>

              <div className="trkd-table-wrap">
                <table className="trkd-table">
                  <thead>
                    <tr>
                      <th>MILESTONE</th>
                      <th>STAGE CODE</th>
                      <th>PLANNED DATE</th>
                      <th>ACTUAL / ESTIMATED</th>
                      <th>LOCATION</th>
                      <th>VARIANCE</th>
                      <th>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {journeyMilestones.map((m, idx) => (
                      <tr key={idx}>
                        <td>
                          <div className="trkd-ms-cell">
                            {m.state === 'COMPLETED' ? (
                              <CheckCircle2 size={15} className="trkd-check-icon" />
                            ) : (
                              <Clock size={15} className="trkd-clock-icon" />
                            )}
                            <strong>{m.label}</strong>
                          </div>
                        </td>
                        <td><span className="trkd-code-badge">{m.code}</span></td>
                        <td>{formatDateOnly(m.planned_date)}</td>
                        <td><strong>{m.actual_date ? formatDateTime(m.actual_date) : 'Pending'}</strong></td>
                        <td>{m.location}</td>
                        <td>
                          <span className={`trkd-delay-tag ${m.is_delayed ? 'late' : 'ontime'}`}>
                            {m.is_delayed ? `${Math.max(1, Math.round(m.delay_days || 0))} day${Math.round(m.delay_days || 0) > 1 ? 's' : ''} late` : 'On time'}
                          </span>
                        </td>
                        <td>
                          <span className={`trkd-status-pill ${m.state.toLowerCase()}`}>{m.state}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Milestone Intelligence Panel */}
            <div className="trkd-card trkd-ms-side-card">
              <h3 className="trkd-card-title">Where it is now</h3>
              <div className="trkd-cp-box">
                <span className="trkd-cp-lbl">Current Stage</span>
                <strong className="trkd-cp-stage">{activeMilestone?.label}</strong>
                {activeMilestone?.location && <p className="trkd-cp-desc">Location: {activeMilestone.location}</p>}
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ── Tab Content: 4. Events (Task 17.4 Chronological Date Grouped) ─────── */}
      {activeTab === 'events' && (
        <div className="trkd-events-workspace">
          {/* Events Filter Bar */}
          <div className="trkd-events-filter-bar">
            <div className="trkd-efb-filters">
              <span className="trkd-efb-title"><Filter size={13} /> Filter Feed:</span>
              {['ALL', 'CARRIER', 'AIS', 'TERMINAL', 'SYSTEM'].map((cat) => (
                <button
                  key={cat}
                  className={`trkd-efb-btn ${eventCategoryFilter === cat ? 'active' : ''}`}
                  onClick={() => setEventCategoryFilter(cat)}
                >
                  {cat === 'ALL' ? 'All Events' : `${cat} Events`}
                </button>
              ))}
            </div>
            <span className="trkd-efb-count">Showing {filteredEvents.length} events</span>
          </div>

          <div className="trkd-events-grid">
            {/* Grouped Events List */}
            <div className="trkd-card trkd-events-main-card">
              <div className="trkd-events-grouped-feed">
                {Object.keys(groupedEvents).length === 0 ? (
                  <div className="trkd-empty-state">
                    <Activity size={24} className="trkd-empty-icon" />
                    <strong>No Tracking Events Yet</strong>
                    <p>Operational events will appear here as the shipment progresses through its journey.</p>
                  </div>
                ) : (
                  Object.keys(groupedEvents).map((groupName) => (
                    <div key={groupName} className="trkd-event-date-group">
                      <div className="trkd-edg-header">
                        <Calendar size={12} />
                        <span>{groupName}</span>
                      </div>

                      <div className="trkd-edg-list">
                        {groupedEvents[groupName].map((ev) => (
                          <div key={ev.id} className="trkd-event-card">
                            <div className="trkd-event-icon-wrap">
                              <ev.icon size={15} />
                            </div>
                            <div className="trkd-event-body">
                              <div className="trkd-eb-head">
                                <strong className="trkd-eb-title">{ev.title}</strong>
                                <span className="trkd-eb-time">{ev.time}</span>
                              </div>
                              <p className="trkd-eb-desc">{ev.desc}</p>
                              <div className="trkd-eb-meta">
                                <span className={`trkd-source-badge src-${ev.source?.toLowerCase() || 'carrier'}`}>
                                  {ev.source || 'CARRIER'}
                                </span>
                                <span className="trkd-eb-loc"><MapPin size={11} /> {ev.loc}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ── Tab Content: 5. Exceptions ──────────────────────────────────────── */}
      {activeTab === 'exceptions' && (
        <div className="trkd-exceptions-workspace">
          {/* Exceptions Top Summary Cards */}
          <div className="trkd-exc-kpi-bar">
            <div className="trkd-ekb-unit">
              <span className="trkd-ekb-lbl">TOTAL EXCEPTIONS</span>
              <strong className="trkd-ekb-val">{exceptions.length}</strong>
            </div>
            <div className="trkd-ekb-unit red">
              <span className="trkd-ekb-lbl">ACTIVE RISKS</span>
              <strong className="trkd-ekb-val">{activeExceptionsCount}</strong>
            </div>
            <div className="trkd-ekb-unit amber">
              <span className="trkd-ekb-lbl">MEDIUM SEVERITY</span>
              <strong className="trkd-ekb-val">
                {exceptions.filter((e) => e.severity === 'MEDIUM' && e.status === 'ACTIVE').length}
              </strong>
            </div>
            <div className="trkd-ekb-unit green">
              <span className="trkd-ekb-lbl">RESOLVED</span>
              <strong className="trkd-ekb-val">
                {exceptions.filter((e) => e.status === 'RESOLVED').length}
              </strong>
            </div>
          </div>

          <div className="trkd-exc-main-grid">
            {/* Exceptions Table Card */}
            <div className="trkd-card trkd-exc-table-card">
              <div className="trkd-card-header">
                <h3 className="trkd-card-title">Operational Risk Log & Anomalies</h3>
                <div className="trkd-exc-filters-wrap">
                  <CustomDropdown
                    label="Severity"
                    value={exceptionSeverityFilter}
                    onChange={setExceptionSeverityFilter}
                    options={[
                      { value: 'ALL', label: 'All Severities' },
                      { value: 'HIGH', label: 'High' },
                      { value: 'MEDIUM', label: 'Medium' },
                      { value: 'LOW', label: 'Low' },
                    ]}
                    size="small"
                  />
                  <CustomDropdown
                    label="Status"
                    value={exceptionStatusFilter}
                    onChange={setExceptionStatusFilter}
                    options={[
                      { value: 'ALL', label: 'All Statuses' },
                      { value: 'ACTIVE', label: 'Active' },
                      { value: 'RESOLVED', label: 'Resolved' },
                    ]}
                    size="small"
                  />
                </div>
              </div>

              <div className="trkd-table-wrap">
                <table className="trkd-table">
                  <thead>
                    <tr>
                      <th>EXCEPTION</th>
                      <th>SEVERITY</th>
                      <th>CATEGORY</th>
                      <th>DETECTED ON</th>
                      <th>DESCRIPTION</th>
                      <th>STATUS</th>
                      <th className="th-actions">ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExceptions.map((exc, i) => (
                      <tr key={exc.id || i}>
                        <td>
                          <div className="trkd-exc-title-cell">
                            <AlertTriangle size={14} className="trkd-exc-tri" />
                            <strong>{exc.exception_type}</strong>
                          </div>
                        </td>
                        <td>
                          <span className={`trkd-sev-badge sev-${exc.severity?.toLowerCase()}`}>
                            {exc.severity}
                          </span>
                        </td>
                        <td>{exc.category || '—'}</td>
                        <td>{formatDateTime(exc.created_at)}</td>
                        <td>{exc.description}</td>
                        <td>
                          <span className={`trkd-pill-${exc.status === 'RESOLVED' ? 'resolved' : 'active'}`}>
                            {exc.status === 'RESOLVED' ? 'Resolved' : 'Active'}
                          </span>
                        </td>
                        <td className="td-actions">
                          {exc.status === 'RESOLVED' ? (
                            <span className="trkd-tag-resolved">✓ Settled</span>
                          ) : (
                            <button
                              className="trkd-btn-view-exc"
                              onClick={() => {
                                setResolvingException(exc);
                                setResolutionNotes('');
                              }}
                            >
                              Resolve
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Documents, containers and costs live on the shipment page, with real data. */}
      <div className="trkd-more-on-shipment">
        Documents, containers and costs for this shipment are on the{' '}
        <Link to={`/dashboard/shipments/${shipment.id}`}>shipment page</Link>.
      </div>

      {/* ── In-Place Exception Resolution Modal ─────────────────────────────── */}
      {resolvingException && (
        <div className="trkd-modal-overlay" onClick={() => setResolvingException(null)}>
          <div className="trkd-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="trkd-modal-header">
              <div className="trkd-modal-title-wrap">
                <AlertTriangle size={18} className="trkd-modal-exc-icon" />
                <h3>Resolve Operational Exception</h3>
              </div>
              <button className="trkd-modal-close" onClick={() => setResolvingException(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="trkd-modal-form">
              <div className="trkd-exc-modal-detail">
                <div className="trkd-emd-row">
                  <span className="trkd-emd-lbl">Exception Type</span>
                  <strong className="trkd-emd-val">{resolvingException.exception_type}</strong>
                </div>
                <div className="trkd-emd-row">
                  <span className="trkd-emd-lbl">Severity / Category</span>
                  <div className="trkd-emd-val">
                    <span className={`trkd-sev-badge sev-${resolvingException.severity?.toLowerCase()}`}>
                      {resolvingException.severity}
                    </span>
                    <span className="trkd-emd-cat"> · {resolvingException.category || '—'}</span>
                  </div>
                </div>
                <div className="trkd-emd-desc-box">
                  {resolvingException.description}
                </div>
              </div>

              <div className="trkd-form-group">
                <label>Resolution Action & Settlement Notes</label>
                <div className="trkd-chips-row">
                  {[
                    'Berth cleared & vessel underway',
                    'Contingency buffer applied',
                    'Terminal yard release confirmed',
                    'Customer notified & approved',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="trkd-chip-btn"
                      onClick={() => setResolutionNotes(chip)}
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  className="trkd-modal-textarea"
                  placeholder="Detail the operational resolution taken to clear this exception..."
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  rows={3}
                  autoFocus
                />
              </div>

              <div className="trkd-modal-footer">
                <button
                  type="button"
                  className="trkd-btn-cancel"
                  onClick={() => setResolvingException(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="trkd-btn-submit"
                  onClick={handleConfirmResolve}
                  disabled={isSubmittingResolution}
                >
                  <Check size={14} /> Confirm Resolution
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Task 17.5: Alert Action Modal (Resolve / Suppress) ──────────────── */}
      {alertActionModal && (
        <div className="trkd-modal-overlay" onClick={() => setAlertActionModal(null)}>
          <div className="trkd-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="trkd-modal-header">
              <div className="trkd-modal-title-wrap">
                {alertActionModal.type === 'RESOLVE' ? (
                  <CheckCircle2 size={18} className="trkd-modal-exc-icon green" />
                ) : (
                  <PauseCircle size={18} className="trkd-modal-exc-icon amber" />
                )}
                <h3 className="trkd-modal-title">
                  {alertActionModal.type === 'RESOLVE' ? 'Resolve Tracking Alert' : 'Suppress Tracking Alert'}
                </h3>
              </div>
              <button className="trkd-modal-close" onClick={() => setAlertActionModal(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="trkd-modal-form">
              <div className="trkd-exc-modal-detail">
                <strong>{alertActionModal.alert.title}</strong>
                <p>{alertActionModal.alert.description}</p>
              </div>

              <label className="trkd-modal-label">
                {alertActionModal.type === 'RESOLVE' ? 'Resolution Notes:' : 'Reason for Suppression:'}
              </label>

              <div className="trkd-quick-chips">
                {(alertActionModal.type === 'RESOLVE'
                  ? [
                      'Cleared with the carrier',
                      'Contingency transit adjustment applied',
                      'Carrier schedule normalized',
                      'Manual milestone confirmation received',
                    ]
                  : [
                      'Planned operational delay within tolerance',
                      'Duplicate notification noise',
                      'Customer pre-approved variance',
                      'Temporary port queue expected',
                    ]
                ).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="trkd-chip-btn"
                    onClick={() => setActionNotes(chip)}
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <textarea
                className="trkd-modal-textarea"
                placeholder={
                  alertActionModal.type === 'RESOLVE'
                    ? 'Enter notes describing how this operational condition was resolved...'
                    : 'Enter operational reason for suppressing this alert...'
                }
                value={actionNotes}
                onChange={(e) => setActionNotes(e.target.value)}
                rows={3}
                autoFocus
              />

              <div className="trkd-modal-footer">
                <button
                  type="button"
                  className="trkd-btn-cancel"
                  onClick={() => setAlertActionModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="trkd-btn-submit"
                  onClick={handleConfirmAlertAction}
                  disabled={actionSubmitting}
                >
                  {actionSubmitting
                    ? 'Submitting...'
                    : alertActionModal.type === 'RESOLVE'
                    ? 'Confirm Resolution'
                    : 'Confirm Suppression'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
