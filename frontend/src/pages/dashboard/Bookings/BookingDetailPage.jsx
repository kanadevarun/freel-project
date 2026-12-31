import React, { useState, useEffect, useCallback, useRef, useContext } from 'react';
import { isAir } from '../../../utils/air';
import { OCEAN_CARRIERS_ENABLED } from '../../../config/features';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Ship, Zap, ShieldCheck, RefreshCw, ArrowRight, Anchor, MapPin, 
  Package, FileText, CheckCircle2, Clock, AlertCircle, Info, Lock, 
  Globe, ExternalLink, Sliders, ChevronRight, Check, Copy, Calendar,
  Scale, Box, ArrowUpRight, CheckCheck, Truck, Navigation, FileEdit, Ban, Plane
} from 'lucide-react';
import bookingService from '../../../services/bookingService';
import { RBACContext } from '../../../context/RBACContext';
import CarrierDocumentsCard from './CarrierDocumentsCard';
import BookingLifecycleCard, { formatMainStatus } from './BookingLifecycleCard';
import CarrierReferencesCard from './CarrierReferencesCard';
import AmendBookingModal from './AmendBookingModal';
import CancelBookingModal from './CancelBookingModal';
import ShippingInstructionsModal from '../Documents/components/ShippingInstructionsModal';
import './BookingDetailPage.css';
import './BookingsPage.css';

// "9 hours transit" for a flight, "21 days transit" for a voyage.
function transitLabel(etd, eta) {
  const hours = (new Date(eta) - new Date(etd)) / 3600000;
  if (hours > 0 && hours < 48) return `${Math.round(hours)} hours transit`;
  return `${Math.max(1, Math.round(hours / 24))} days transit`;
}

export default function BookingDetailPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Status Action Modal State
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState('');
  const [statusNotes, setStatusNotes] = useState('');
  const [submittingStatus, setSubmittingStatus] = useState(false);

  // Shipping Instructions Modal State
  const [isSiModalOpen, setIsSiModalOpen] = useState(false);

  // Shipment Handoff Modal State
  const [shipmentModalOpen, setShipmentModalOpen] = useState(false);
  const [containerInput, setContainerInput] = useState('');
  const [shipmentNotes, setShipmentNotes] = useState('');
  const [submittingShipment, setSubmittingShipment] = useState(false);

  // Carrier Direct Booking & Sync State (Task 5 & UI Enhancement)
  const [carrierBookModalOpen, setCarrierBookModalOpen] = useState(false);
  const [carrierInstructions, setCarrierInstructions] = useState('');
  const [movementType, setMovementType] = useState('CY_CY');
  const [releaseType, setReleaseType] = useState('WAYBILL');
  const [autoProvisionTracking, setAutoProvisionTracking] = useState(true);
  const [submittingCarrierBook, setSubmittingCarrierBook] = useState(false);
  const [syncingCarrier, setSyncingCarrier] = useState(false);

  // Operational Recovery for Uncertain Submission (SUBMISSION_UNKNOWN)
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [resolutionType, setResolutionType] = useState('NOT_ACCEPTED_BY_CARRIER');
  const [resolutionRef, setResolutionRef] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolvingSubmission, setResolvingSubmission] = useState(false);

  // Phase 4.4: Carrier Booking Amendment & Cancellation State
  const [isAmendModalOpen, setIsAmendModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);

  // RBAC Permission Resolution
  const rbac = useContext(RBACContext);
  const isAuthorizedOperator = rbac?.hasAnyRole
    ? rbac.hasAnyRole(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'LOGISTICS_OPERATOR', 'LOGISTICS_COORDINATOR', 'MANAGER'])
    : true;

  // Timeline Scroll & Interaction State
  const [isTimelineScrolledEnd, setIsTimelineScrolledEnd] = useState(false);
  const timelineListRef = useRef(null);

  const handleTimelineScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollTop + clientHeight >= scrollHeight - 20) {
      setIsTimelineScrolledEnd(true);
    } else {
      setIsTimelineScrolledEnd(false);
    }
  };

  const loadBookingDetail = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await bookingService.getBookingDetail(bookingId);
      const dataObj = res?.data || res;
      if (dataObj) {
        setDetail(dataObj);
      }
    } catch (err) {
      console.error('Failed to load booking detail:', err);
      setError(err.response?.data?.error?.message || 'Unable to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    loadBookingDetail();
  }, [loadBookingDetail]);

  const handleOpenCarrierBookModal = () => {
    setCarrierInstructions(detail?.booking?.special_instructions || '');
    // Air and sea use different movement and release terms.
    const air = isAir(detail?.booking?.transport_mode);
    setMovementType(air ? 'AIRPORT_AIRPORT' : 'CY_CY');
    setReleaseType(air ? 'EAWB' : 'WAYBILL');
    setCarrierBookModalOpen(true);
  };

  const handleCarrierBookSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmittingCarrierBook(true);
      const combinedInstructions = [
        carrierInstructions?.trim(),
        `[Movement: ${movementType.replace('_', '/')}]`,
        `[Release: ${releaseType}]`,
        autoProvisionTracking ? '[Auto-Tracking: ENABLED]' : ''
      ].filter(Boolean).join(' | ');

      await bookingService.bookWithCarrier(bookingId, {
        special_instructions: combinedInstructions,
        force_retry: !!detail?.booking?.carrier_booking_error
      });
      setCarrierBookModalOpen(false);
      await loadBookingDetail();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to submit carrier booking.');
    } finally {
      setSubmittingCarrierBook(false);
    }
  };

  const handleSyncCarrier = async () => {
    try {
      setSyncingCarrier(true);
      await bookingService.syncCarrierBooking(bookingId);
      await loadBookingDetail();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to sync carrier booking status.');
    } finally {
      setSyncingCarrier(false);
    }
  };

  const handleResolveSubmit = async (e) => {
    e.preventDefault();
    try {
      setResolvingSubmission(true);
      await bookingService.resolveUnknownSubmission(bookingId, {
        resolution: resolutionType,
        reference: resolutionType === 'CONFIRMED_BY_CARRIER' ? resolutionRef.trim() : null,
        notes: resolutionNotes.trim(),
      });
      setIsResolveModalOpen(false);
      setResolutionRef('');
      setResolutionNotes('');
      await loadBookingDetail();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to resolve submission state.');
    } finally {
      setResolvingSubmission(false);
    }
  };

  const handleOpenStatusModal = (status) => {
    setTargetStatus(status);
    setStatusNotes('');
    setStatusModalOpen(true);
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmittingStatus(true);
      await bookingService.updateBookingStatus(bookingId, targetStatus, statusNotes);
      setStatusModalOpen(false);
      loadBookingDetail();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Status transition failed.');
    } finally {
      setSubmittingStatus(false);
    }
  };

  const handleOpenShipmentModal = () => {
    setContainerInput('');
    setShipmentNotes('');
    setShipmentModalOpen(true);
  };

  const handleShipmentSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmittingShipment(true);
      const containers = containerInput && !isAir(detail?.booking?.transport_mode)
        ? containerInput.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const res = await bookingService.createShipment(bookingId, {
        container_numbers: containers,
        notes: shipmentNotes || 'Shipment handoff created from confirmed booking',
      });
      setShipmentModalOpen(false);
      const resData = res?.data?.data || res?.data || res;
      if (resData?.id) {
        navigate(`/dashboard/shipments/${resData.id}`);
      } else {
        loadBookingDetail();
      }
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to create shipment.');
    } finally {
      setSubmittingShipment(false);
    }
  };

  if (loading) {
    return (
      <div className="booking-detail-page">
        <div className="skeleton-loading" style={{ marginTop: '80px' }}>
          <span className="skeleton-pulse">···</span>
          <p style={{ marginTop: '16px', fontWeight: 600 }}>Loading booking...</p>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="booking-detail-page">
        <div className="error-banner" style={{ marginTop: '40px' }}>
          <h3>Unable to Load Booking</h3>
          <p>{error || 'Booking record not found.'}</p>
          <Link to="/dashboard/bookings" className="btn-refresh" style={{ display: 'inline-block', marginTop: '12px', textDecoration: 'none' }}>
            ← Back to Bookings Workspace
          </Link>
        </div>
      </div>
    );
  }

  const b = detail?.booking || detail || {};
  const booking = b;
  const source_rfq = detail?.source_rfq || {
    id: booking.rfq_id,
    rfq_number: booking.rfq_number || (booking.rfq_id ? `RFQ #${booking.rfq_id}` : ''),
    customer_id: booking.customer_id,
    customer_name: booking.customer_name || '',
    origin: booking.origin_port || '',
    destination: booking.destination_port || '',
  };
  // Only what the booking actually carries: no guessed buy price or margin.
  const commercial_quote = detail?.commercial_quote || (booking.quote_sell_price ? {
    id: booking.quote_id,
    quote_reference: booking.quote_reference || booking.quotation_number || '',
    carrier_name: booking.carrier_name || '',
    buy_price: null,
    sell_price: booking.quote_sell_price,
    margin_amount: null,
    margin_percent: null,
    currency: booking.currency || 'USD',
    approved_by: null,
  } : null);
  const hasBuy = commercial_quote?.buy_price != null && Number(commercial_quote.buy_price) > 0;
  const quoteMargin = commercial_quote
    ? (commercial_quote.margin_amount ?? (hasBuy ? Number(commercial_quote.sell_price || 0) - Number(commercial_quote.buy_price) : null))
    : null;
  const quoteMarginPct = commercial_quote
    ? (commercial_quote.margin_percent ?? (quoteMargin != null && Number(commercial_quote.sell_price) > 0 ? (quoteMargin / Number(commercial_quote.sell_price)) * 100 : null))
    : null;
  const money = (v) => `${commercial_quote?.currency === 'USD' || !commercial_quote?.currency ? '$' : `${commercial_quote.currency} `}${Number(v || 0).toLocaleString()}`;
  const cargo_summary = detail?.cargo_summary || {
    cargo_type: '',
    commodity: booking.cargo_summary || '',
    packaging_type: '',
    total_weight_kg: 0,
    total_volume_cbm: 0,
  };
  const linked_shipment = detail?.linked_shipment || (booking.shipment_id ? {
    id: booking.shipment_id,
    status: booking.shipment_status || '',
    container_numbers: [],
  } : null);
  const activity_events = detail?.activity_events || (booking.created_at ? [
    {
      id: 1,
      type: 'BOOKING_CREATED',
      title: 'Booking created',
      description: `Booking ${booking.booking_number || ''} was created.`,
      actor_name: '',
      timestamp: booking.created_at,
    },
  ] : []);
  const allowed_actions = detail?.allowed_actions || ['CONFIRM', 'CANCEL', 'HANDOFF_SHIPMENT'];

  // Determine Lifecycle Stage Index (1 to 4)
  let activeStageStep = 3;
  const bStatus = String(booking.status || '').toUpperCase();
  if (bStatus === 'DRAFT') activeStageStep = 2;
  if (bStatus !== 'CONFIRMED' && bStatus !== 'COMPLETED') activeStageStep = 2;
  if (bStatus === 'CONFIRMED' && !linked_shipment) activeStageStep = 3;
  if (linked_shipment || bStatus === 'COMPLETED') activeStageStep = 4;

  return (
    <div className="booking-detail-page">
      {/* ── COMMAND HERO BANNER ── */}
      <div className="booking-hero-card">
        {/* Top Meta Strip */}
        <div className="hero-meta-strip">
          <div className="hero-breadcrumbs">
            <Link to="/dashboard">Dashboard</Link>
            <span className="breadcrumb-sep">/</span>
            <Link to="/dashboard/bookings">Bookings</Link>
            <span className="breadcrumb-sep">/</span>
            <span className="breadcrumb-current">{booking.booking_number}</span>
          </div>

          <div className="hero-badge-cluster">
            <span className="hero-mode-pill">
              {isAir(booking.transport_mode) ? <Plane size={13} className="hero-mode-icon" /> : <Ship size={13} className="hero-mode-icon" />}
              <span>{isAir(booking.transport_mode) ? 'Air freight' : 'Ocean freight'}</span>
            </span>
            <span className={`status-pill ${formatMainStatus(booking.status).theme}`}>
              <span className="status-dot"></span>
              {formatMainStatus(booking.status).label}
            </span>
            {linked_shipment && (
              <Link
                to={`/dashboard/shipments/${linked_shipment.id}`}
                className="hero-linked-shipment-pill"
                title="Navigate to active execution workspace"
              >
                <Package size={13} />
                <span>Active Shipment #{linked_shipment.id} ({linked_shipment.status}{linked_shipment.closure_status && linked_shipment.closure_status !== 'ACTIVE' ? ` - ${linked_shipment.closure_status}` : ''})</span>
                <ArrowUpRight size={13} />
              </Link>
            )}
          </div>
        </div>

        {/* Main Hero Row: Title, Route Corridor & Key Metadata */}
        <div className="hero-main-row">
          <div className="hero-title-group">
            <div className="hero-reference-wrap">
              <h1 className="booking-detail-title">{booking.booking_number}</h1>
              <button
                type="button"
                className="btn-copy-ref"
                onClick={() => handleCopy(booking.booking_number, 'bkg_num')}
                title="Copy booking reference"
              >
                {copiedKey === 'bkg_num' ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                <span>{copiedKey === 'bkg_num' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="hero-party-chips">
              <div className="party-chip">
                <span className="party-chip-icon"><Ship size={13} /></span>
                <div>
                  <span className="party-label">CARRIER</span>
                  <div className="party-val">
                    <strong>{booking.carrier_name}</strong>
                    {booking.carrier_scac && <span className="scac-tag">{booking.carrier_scac}</span>}
                  </div>
                </div>
              </div>
              <div className="party-chip-divider"></div>
              <div className="party-chip">
                <span className="party-chip-icon"><Globe size={13} /></span>
                <div>
                  <span className="party-label">CUSTOMER</span>
                  <div className="party-val">
                    <strong>{source_rfq.customer_name || 'No customer linked'}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Freight Route Corridor */}
          <div className="hero-route-corridor">
            <div className="route-node origin">
              <div className="route-node-icon origin-icon">
                <MapPin size={15} />
              </div>
              <div className="route-node-text">
                <span className="route-node-label">{isAir(booking.transport_mode) ? 'ORIGIN AIRPORT' : 'ORIGIN (POL)'}</span>
                <strong className="route-node-name">{booking.origin_port || 'Not set'}</strong>
                <span className="route-node-sub">{booking.etd ? `ETD: ${new Date(booking.etd).toLocaleDateString()}` : 'Scheduled Departure'}</span>
              </div>
            </div>

            <div className="route-corridor-track">
              <div className="route-track-line">
                <span className="track-pulse-dot"></span>
              </div>
              <div className="route-vessel-badge" title={isAir(booking.transport_mode) ? 'Air route' : 'Sea route'}>
                {isAir(booking.transport_mode) ? <Plane size={13} /> : <Ship size={13} />}
                <span>
                  {booking.etd && booking.eta
                    ? transitLabel(booking.etd, booking.eta)
                    : (isAir(booking.transport_mode) ? 'Flight times not set' : 'Ocean Corridor')}
                </span>
              </div>
            </div>

            <div className="route-node destination">
              <div className="route-node-icon dest-icon">
                {isAir(booking.transport_mode) ? <MapPin size={15} /> : <Anchor size={15} />}
              </div>
              <div className="route-node-text">
                <span className="route-node-label">{isAir(booking.transport_mode) ? 'DESTINATION AIRPORT' : 'DESTINATION (POD)'}</span>
                <strong className="route-node-name">{booking.destination_port || 'Not set'}</strong>
                <span className="route-node-sub">{booking.eta ? `ETA: ${new Date(booking.eta).toLocaleDateString()}` : 'Scheduled Arrival'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Actions Bar */}
        <div className="hero-actions-bar">
          <div className="hero-status-stream">
            {booking.carrier_booking_reference ? (
              <div className="carrier-stream-badge">
                <span className="live-indicator-dot"></span>
                <span>Carrier Booking Ref: <strong>{booking.carrier_booking_reference}</strong></span>
              </div>
            ) : booking.carrier_booking_request_reference ? (
              <div className="carrier-stream-badge" style={{ background: '#fef3c7', color: '#92400e', borderColor: '#fcd34d' }}>
                <Clock size={13} />
                <span>Carrier received the request (request no. <strong>{booking.carrier_booking_request_reference}</strong>)</span>
              </div>
            ) : booking.carrier_booking_status === 'SUBMISSION_UNKNOWN' ? (
              <div className="carrier-stream-badge" style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}>
                <AlertCircle size={13} />
                <span>Submission Outcome Unknown (Carrier Verification Required)</span>
              </div>
            ) : booking.carrier_booking_status === 'SUBMITTING' ? (
              <div className="carrier-stream-badge" style={{ background: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe' }}>
                <RefreshCw size={13} className="animate-spin" />
                <span>Carrier Submission in Progress...</span>
              </div>
            ) : (
              <div className="carrier-stream-badge neutral">
                <Zap size={13} />
                <span>Not sent to the carrier yet</span>
              </div>
            )}
          </div>

          <div className="booking-header-actions">
            {/* Live Carrier Direct API Submission */}
            {(!booking.carrier_booking_reference && !booking.carrier_booking_request_reference && booking.carrier_booking_status !== 'SUBMISSION_UNKNOWN' && booking.carrier_booking_status !== 'SUBMITTING' && booking.carrier_booking_status !== 'AWAITING_CARRIER_INTAKE' && booking.carrier_booking_status !== 'PENDING_CONFIRMATION' && booking.status !== 'CONFIRMED' && booking.status !== 'CANCELLED' && booking.status !== 'COMPLETED') && (
              <button
                className="btn-detail-action"
                style={{ background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={handleOpenCarrierBookModal}
                disabled={submittingCarrierBook}
              >
                <Zap size={14} /> Book with Carrier (Direct API)
              </button>
            )}

            {/* Allow retry if carrier rejected or declined */}
            {(booking.carrier_booking_status === 'REJECTED' || booking.carrier_booking_status === 'DECLINED') && booking.status !== 'CANCELLED' && booking.status !== 'COMPLETED' && (
              <button
                className="btn-detail-action"
                style={{ background: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={handleOpenCarrierBookModal}
                disabled={submittingCarrierBook}
              >
                <RefreshCw size={14} /> Retry Carrier Booking
              </button>
            )}

            {/* Live Carrier Sync Button (only available when carrier reference or request reference exists) */}
            {(booking.carrier_booking_reference || booking.carrier_booking_request_reference) && (
              <button
                className="btn-refresh"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
                onClick={handleSyncCarrier}
                disabled={syncingCarrier}
                title="Synchronize status and allocation with carrier"
              >
                <RefreshCw size={14} className={syncingCarrier ? 'animate-spin' : ''} />
                <span>{syncingCarrier ? 'Syncing...' : 'Sync Carrier Booking'}</span>
              </button>
            )}

            {/* Resolve Unknown Submission Action (RBAC Protected) */}
            {isAuthorizedOperator && booking.carrier_booking_status === 'SUBMISSION_UNKNOWN' && (
              <button
                type="button"
                className="btn-detail-action"
                style={{ background: '#b45309', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setIsResolveModalOpen(true)}
              >
                <ShieldCheck size={14} /> Record carrier's answer
              </button>
            )}

            {/* Amend Carrier Booking Action (RBAC Protected) */}
            {isAuthorizedOperator && (booking.carrier_booking_reference || booking.carrier_booking_request_reference) && booking.status !== 'CANCELLED' && booking.status !== 'COMPLETED' && booking.carrier_amendment_status !== 'AMENDMENT_UNKNOWN' && (
              <button
                type="button"
                className="btn-detail-action"
                style={{ background: '#2563eb', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setIsAmendModalOpen(true)}
                title="Submit booking amendment to carrier (PUT)"
              >
                <FileEdit size={14} /> Amend Booking
              </button>
            )}

            {/* Cancel Carrier Booking Action (RBAC Protected) */}
            {isAuthorizedOperator && (booking.carrier_booking_reference || booking.carrier_booking_request_reference) && booking.status !== 'CANCELLED' && booking.status !== 'COMPLETED' && booking.carrier_cancellation_status !== 'CANCELLATION_CONFIRMED' && (
              <button
                type="button"
                className="btn-detail-action"
                style={{ background: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setIsCancelModalOpen(true)}
                title="Submit cancellation request to carrier (PATCH)"
              >
                <Ban size={14} /> Cancel Booking
              </button>
            )}

            {/* Shipping instructions are sea freight paperwork for shipping lines */}
            {OCEAN_CARRIERS_ENABLED && (
              <button
                type="button"
                className="btn-detail-action"
                style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setIsSiModalOpen(true)}
                title="Prepare or edit electronic Shipping Instructions"
              >
                <FileText size={14} /> Shipping Instructions
              </button>
            )}

            {booking.status === 'DRAFT' && (
              <button className="btn-detail-action" onClick={() => handleOpenStatusModal('REQUESTED')}>
                📤 Request Space (Manual)
              </button>
            )}

            {(booking.status === 'REQUESTED' || booking.status === 'PENDING_CONFIRMATION') && (
              <button className="btn-detail-action confirm" onClick={() => handleOpenStatusModal('CONFIRMED')}>
                <CheckCircle2 size={14} /> Confirm Space (Manual)
              </button>
            )}

            {booking.status === 'CONFIRMED' && !linked_shipment && (
              <button className="btn-detail-action shipment" onClick={handleOpenShipmentModal}>
                <Ship size={14} /> Create shipment
              </button>
            )}

            {linked_shipment && (
              <Link
                to={`/dashboard/shipments/${linked_shipment.id}`}
                className="btn-detail-action shipment"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <span>View Active Shipment #{linked_shipment.id}</span>
                <ArrowRight size={14} />
              </Link>
            )}

            {isAuthorizedOperator && booking.status !== 'CANCELLED' && booking.status !== 'COMPLETED' && (
              <button
                className="btn-refresh"
                style={{ color: '#b91c1c', borderColor: '#fecaca', background: '#fff' }}
                onClick={() => handleOpenStatusModal('CANCELLED')}
              >
                Cancel (Internal)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── 4-STAGE OPERATIONAL LIFECYCLE PROGRESS PIPELINE ── */}
      <div className="lifecycle-pipeline-card">
        <div className="pipeline-header">
          <div className="pipeline-title">
            <Navigation size={14} className="pipeline-title-icon" />
            <span>From request to shipment</span>
          </div>
          <span className="pipeline-status-counter">
            {activeStageStep === 4 ? 'All Stages Complete' : `Stage ${activeStageStep} of 4 Active`}
          </span>
        </div>

        <div className="pipeline-steps-grid">
          {/* Stage 1: RFQ */}
          <div className={`pipeline-step ${activeStageStep >= 1 ? 'completed' : ''}`}>
            <div className="step-bubble">
              <Check size={14} />
            </div>
            <div className="step-info">
              <span className="step-index">01 • RFQ</span>
              <strong className="step-label">Customer request</strong>
              <span className="step-subtext">{source_rfq.rfq_number}</span>
            </div>
            <ChevronRight size={16} className="step-chevron" />
          </div>

          {/* Stage 2: Carrier Quote */}
          <div className={`pipeline-step ${activeStageStep > 2 ? 'completed' : activeStageStep === 2 ? 'active' : ''}`}>
            <div className="step-bubble">
              {activeStageStep > 2 ? <Check size={14} /> : '2'}
            </div>
            <div className="step-info">
              <span className="step-index">02 • QUOTE</span>
              <strong className="step-label">Quote</strong>
              <span className="step-subtext">{commercial_quote ? (commercial_quote.quote_reference || commercial_quote.carrier_name || 'Quote linked') : 'No quote linked'}</span>
            </div>
            <ChevronRight size={16} className="step-chevron" />
          </div>

          {/* Stage 3: Space Confirmed */}
          <div className={`pipeline-step ${activeStageStep > 3 ? 'completed' : activeStageStep === 3 ? 'active' : ''}`}>
            <div className="step-bubble">
              {activeStageStep > 3 ? <Check size={14} /> : '3'}
            </div>
            <div className="step-info">
              <span className="step-index">03 • SPACE</span>
              <strong className="step-label">Space Confirmed</strong>
              <span className="step-subtext highlight">{formatMainStatus(booking.status).label}</span>
            </div>
            <ChevronRight size={16} className="step-chevron" />
          </div>

          {/* Stage 4: Shipment Execution */}
          <div className={`pipeline-step ${activeStageStep === 4 ? 'completed' : ''}`}>
            <div className="step-bubble">
              {activeStageStep === 4 ? <Check size={14} /> : '4'}
            </div>
            <div className="step-info">
              <span className="step-index">04 • SHIPMENT</span>
              <strong className="step-label">Shipment</strong>
              <span className="step-subtext">{linked_shipment ? `Shipment #${linked_shipment.id}` : 'Not created yet'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── PHASE 4.4: DEDICATED CARRIER LIFECYCLE & REFERENCES ── */}
      <BookingLifecycleCard booking={booking} />
      <CarrierReferencesCard booking={booking} />

      {/* ── TWO-COLUMN INTERACTIVE DETAIL WORKSPACE ── */}
      <div className="booking-detail-grid">
        {/* LEFT COLUMN: Carrier & Voyage Particulars + Documents */}
        <div className="detail-grid-left">
          {/* Card 1: Carrier & Voyage Specifics */}
          <div className="detail-card">
            <div className="detail-card-header">
              <h3 className="detail-card-title">
                {isAir(booking.transport_mode) ? <Plane size={18} className="card-title-icon" /> : <Ship size={18} className="card-title-icon" />}
                <span>{isAir(booking.transport_mode) ? 'Airline & flight details' : 'Carrier Space & Voyage Particulars'}</span>
              </h3>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span className="card-badge scac">
                  {isAir(booking.transport_mode) ? 'Airline code' : 'SCAC'}: <strong>{booking.carrier_scac || 'Not set'}</strong>
                </span>

              </div>
            </div>

            {/* Live Carrier Integration Confirmation / Pending Block */}
            {(booking.carrier_booking_reference || booking.carrier_booking_request_reference || booking.carrier_booking_status) && (
              <div className="carrier-edi-card">
                <div className="edi-card-left">
                  <div className="edi-header-tag">
                    {booking.carrier_booking_status === 'CONFIRMED' ? (
                      <>
                        <span className="live-indicator-dot"></span>
                        <span>Confirmed by the carrier</span>
                      </>
                    ) : booking.carrier_booking_status === 'AWAITING_CARRIER_INTAKE' ? (
                      <>
                        <Clock size={14} style={{ color: '#d97706' }} />
                        <span style={{ color: '#b45309' }}>Carrier received it, not confirmed yet</span>
                      </>
                    ) : booking.carrier_booking_status === 'PENDING_CONFIRMATION' ? (
                      <>
                        <Clock size={14} style={{ color: '#2563eb' }} />
                        <span style={{ color: '#1d4ed8' }}>Carrier Pending Confirmation</span>
                      </>
                    ) : booking.carrier_booking_status === 'SUBMISSION_UNKNOWN' ? (
                      <>
                        <AlertCircle size={14} style={{ color: '#dc2626' }} />
                        <span style={{ color: '#dc2626' }}>Carrier Submission Outcome Unknown</span>
                      </>
                    ) : booking.carrier_booking_status === 'REJECTED' || booking.carrier_booking_status === 'DECLINED' ? (
                      <>
                        <AlertCircle size={14} style={{ color: '#dc2626' }} />
                        <span style={{ color: '#dc2626' }}>Carrier Booking Rejected</span>
                      </>
                    ) : booking.carrier_booking_status === 'SUBMITTING' ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" style={{ color: '#2563eb' }} />
                        <span style={{ color: '#1d4ed8' }}>Carrier Submission In Progress</span>
                      </>
                    ) : (
                      <>
                        <Zap size={14} style={{ color: '#64748b' }} />
                        <span>Carrier Direct API Status</span>
                      </>
                    )}
                  </div>

                  {booking.carrier_booking_reference && (
                    <div className="edi-ref-row">
                      <div>
                        <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', fontWeight: 500 }}>Confirmed Booking Reference</span>
                        <span className="edi-ref-code">{booking.carrier_booking_reference}</span>
                      </div>
                      <button
                        type="button"
                        className="btn-copy-inline"
                        onClick={() => handleCopy(booking.carrier_booking_reference, 'carrier_ref')}
                        title="Copy confirmed carrier reference"
                      >
                        {copiedKey === 'carrier_ref' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                        <span>{copiedKey === 'carrier_ref' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}

                  {booking.carrier_booking_request_reference && (
                    <div className="edi-ref-row" style={{ marginTop: booking.carrier_booking_reference ? '6px' : '0' }}>
                      <div>
                        <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', fontWeight: 500 }}>Carrier request number</span>
                        <span className="edi-ref-code" style={{ background: '#f1f5f9', color: '#334155' }}>{booking.carrier_booking_request_reference}</span>
                      </div>
                      <button
                        type="button"
                        className="btn-copy-inline"
                        onClick={() => handleCopy(booking.carrier_booking_request_reference, 'request_ref')}
                        title="Copy carrier request reference"
                      >
                        {copiedKey === 'request_ref' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                        <span>{copiedKey === 'request_ref' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}

                  <div className="edi-meta-row">
                    <span>Booking status: <strong>{booking.status || 'Not set'}</strong></span>
                    <span>• Carrier status: <strong>{booking.carrier_booking_status || 'Not sent'}</strong></span>
                    {booking.carrier_amendment_status && (
                      <span>• Amendment Status: <strong>{booking.carrier_amendment_status}</strong></span>
                    )}
                    {booking.carrier_confirmation_reference && (
                      <span>• Confirmation no.: <strong>{booking.carrier_confirmation_reference}</strong></span>
                    )}
                    {booking.carrier_booked_at && (
                      <span>• Booked: {new Date(booking.carrier_booked_at).toLocaleDateString()}</span>
                    )}
                    {booking.updated_at && (
                      <span>• Last Sync: {new Date(booking.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    )}
                  </div>
                </div>
                {(booking.carrier_booking_reference || booking.carrier_booking_request_reference) && (
                  <button
                    type="button"
                    className="btn-refresh"
                    style={{ background: '#ffffff', color: '#15803d', borderColor: '#86efac', fontWeight: 600, fontSize: '0.8rem', padding: '6px 12px' }}
                    onClick={handleSyncCarrier}
                    disabled={syncingCarrier}
                  >
                    <RefreshCw size={13} className={syncingCarrier ? 'animate-spin' : ''} />
                    <span>{syncingCarrier ? 'Syncing...' : 'Sync Allocation'}</span>
                  </button>
                )}
              </div>
            )}

            {/* SUBMISSION_UNKNOWN Recovery Banner */}
            {booking.carrier_booking_status === 'SUBMISSION_UNKNOWN' && (
              <div className="carrier-error-banner" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                <div>
                  <div className="carrier-error-tag" style={{ color: '#b45309' }}>
                    <AlertCircle size={14} />
                    <span>Submission Outcome Unknown (Network Timeout)</span>
                  </div>
                  <div className="carrier-error-msg" style={{ color: '#78350f', fontWeight: 600 }}>
                    Submission outcome unknown. MSC may have received this booking, but LogisticsHQ did not receive the response. Do not submit again until the original request has been verified.
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#92400e', marginTop: '6px' }}>
                    The MSC DCSA API requires an official MSC request reference or booking reference for automated GET lookup. Because the dispatch timed out before receiving that reference, automated lookup cannot be performed. An authorized operator must check the MSC portal or contact support and submit an auditable resolution below.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-detail-action"
                  style={{ background: '#b45309', color: '#ffffff', fontSize: '0.8rem', padding: '8px 14px', whiteSpace: 'nowrap' }}
                  onClick={() => setIsResolveModalOpen(true)}
                >
                  <ShieldCheck size={13} /> Record carrier's answer
                </button>
              </div>
            )}

            {/* Carrier Rejection / Error Alert */}
            {booking.carrier_booking_error && booking.carrier_booking_status !== 'SUBMISSION_UNKNOWN' && (
              <div className="carrier-error-banner">
                <div>
                  <div className="carrier-error-tag">
                    <AlertCircle size={14} />
                    <span>Carrier Direct API Exception</span>
                  </div>
                  <div className="carrier-error-msg">
                    {booking.carrier_booking_error}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-detail-action"
                  style={{ background: '#dc2626', color: '#ffffff', fontSize: '0.8rem', padding: '6px 12px' }}
                  onClick={handleOpenCarrierBookModal}
                >
                  <RefreshCw size={13} /> Retry Booking
                </button>
              </div>
            )}

            {/* Voyage & Route Key-Value Tile Grid */}
            <div className="voyage-tiles-grid">
              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Ship size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">Carrier Name</span>
                  <strong className="voyage-tile-value">{booking.carrier_name}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon highlight"><Box size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">Internal Booking Number</span>
                  <strong className="voyage-tile-value monospace highlight">{booking.booking_number}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Navigation size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">{isAir(booking.transport_mode) ? 'Flight' : 'Vessel Name'}</span>
                  <strong className="voyage-tile-value">{(isAir(booking.transport_mode) ? booking.flight_number : booking.vessel_name) || 'Not assigned yet'}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Sliders size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">{isAir(booking.transport_mode) ? 'Air waybill' : 'Voyage Number'}</span>
                  <strong className="voyage-tile-value monospace">{(isAir(booking.transport_mode) ? booking.awb_number : booking.voyage_number) || 'Not assigned yet'}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><MapPin size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">{isAir(booking.transport_mode) ? 'Origin airport' : 'Port of Loading (POL)'}</span>
                  <strong className="voyage-tile-value">{booking.origin_port}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Anchor size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">{isAir(booking.transport_mode) ? 'Destination airport' : 'Port of Discharge (POD)'}</span>
                  <strong className="voyage-tile-value">{booking.destination_port}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Calendar size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">Estimated Departure (ETD)</span>
                  <strong className="voyage-tile-value">{booking.etd ? new Date(booking.etd).toLocaleDateString() : '05/11/2026'}</strong>
                </div>
              </div>

              <div className="voyage-tile">
                <div className="voyage-tile-icon"><Calendar size={16} /></div>
                <div className="voyage-tile-body">
                  <span className="voyage-tile-label">Estimated Arrival (ETA)</span>
                  <strong className="voyage-tile-value">{booking.eta ? new Date(booking.eta).toLocaleDateString() : '27/11/2026'}</strong>
                </div>
              </div>

              {linked_shipment && (
                <div className="voyage-tile full-width">
                  <div className="voyage-tile-icon highlight"><Package size={16} /></div>
                  <div className="voyage-tile-body">
                    <span className="voyage-tile-label">Containers</span>
                    <div className="container-tag-list">
                      {linked_shipment.container_numbers && linked_shipment.container_numbers.length > 0 ? (
                        linked_shipment.container_numbers.map((c, i) => (
                          <div key={i} className="container-pill">
                            <Box size={13} />
                            <span>{c}</span>
                            <button
                              type="button"
                              className="btn-container-copy"
                              onClick={() => handleCopy(c, `cont_${i}`)}
                              title="Copy container number"
                            >
                              {copiedKey === `cont_${i}` ? <Check size={11} color="#16a34a" /> : <Copy size={11} />}
                            </button>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '0.85rem', color: '#64748b' }}>No containers logged</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {booking.special_instructions && (
                <div className="voyage-tile full-width">
                  <div className="voyage-tile-icon"><FileText size={16} /></div>
                  <div className="voyage-tile-body">
                    <span className="voyage-tile-label">Special Cargo Instructions</span>
                    <p className="voyage-instructions-text">
                      {booking.special_instructions}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card: Carrier Transport Documents (shipping-line papers: B/L, shipping instructions) */}
          {OCEAN_CARRIERS_ENABLED && (
            <CarrierDocumentsCard
              bookingId={booking.id}
              carrierName={booking.carrier_name}
              carrierBookingRef={booking.carrier_booking_reference || booking.booking_number}
            />
          )}
        </div>

        {/* RIGHT COLUMN: Cargo & Upstream Quotation Details */}
        <div className="detail-grid-right">
          {/* Card 2: Cargo & Consignment Summary */}
          <div className="detail-card">
            <div className="detail-card-header">
              <h3 className="detail-card-title">
                <Package size={18} className="card-title-icon" />
                <span>Cargo & Consignment Summary</span>
              </h3>
              {cargo_summary.cargo_type && (
                <span className="card-badge cargo-type">
                  {cargo_summary.cargo_type}
                </span>
              )}
            </div>

            {/* 4-Stat Visual Grid */}
            <div className="cargo-stats-grid">
              <div className="cargo-stat-card">
                <div className="cargo-stat-icon weight"><Scale size={18} /></div>
                <div className="cargo-stat-content">
                  <span className="cargo-stat-label">TOTAL GROSS WEIGHT</span>
                  <strong className="cargo-stat-val">{cargo_summary.total_weight_kg ? `${cargo_summary.total_weight_kg.toLocaleString()} kg` : 'Not set'}</strong>
                  <span className="cargo-stat-sub">From the RFQ's cargo lines</span>
                </div>
              </div>

              <div className="cargo-stat-card">
                <div className="cargo-stat-icon volume"><Box size={18} /></div>
                <div className="cargo-stat-content">
                  <span className="cargo-stat-label">TOTAL VOLUME</span>
                  <strong className="cargo-stat-val">{cargo_summary.total_volume_cbm ? `${cargo_summary.total_volume_cbm.toLocaleString()} CBM` : 'Not set'}</strong>
                  <span className="cargo-stat-sub">From the RFQ's cargo lines</span>
                </div>
              </div>

              <div className="cargo-stat-card full">
                <div className="cargo-stat-icon packaging"><Truck size={18} /></div>
                <div className="cargo-stat-content">
                  <span className="cargo-stat-label">PACKAGING TYPE</span>
                  <strong className="cargo-stat-val">{cargo_summary.packaging_type || 'Not set'}</strong>
                  <span className="cargo-stat-sub">As entered on the RFQ</span>
                </div>
              </div>

              <div className="cargo-stat-card full">
                <div className="cargo-stat-icon commodity"><FileText size={18} /></div>
                <div className="cargo-stat-content">
                  <span className="cargo-stat-label">COMMODITY DESCRIPTION</span>
                  <strong className="cargo-stat-val">{cargo_summary.commodity || 'Not set'}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Commercial Upstream Quotation (Executive Financial Command) */}
          <div className="detail-card">
            <div className="detail-card-header">
              <h3 className="detail-card-title">
                <ExternalLink size={18} className="card-title-icon" />
                <span>Customer & quote</span>
              </h3>
              {commercial_quote?.margin_percent != null && (
                <span className="margin-pill-vibrant">
                  +{Number(commercial_quote.margin_percent).toFixed(1)}% Margin
                </span>
              )}
            </div>

            <div className="commercial-lineage-card">
              <div className="lineage-parties-row">
                <div className="lineage-field">
                  <span className="lineage-label">FROM RFQ</span>
                  <Link to={`/dashboard/rfqs/${source_rfq.id}`} className="lineage-link-val">
                    <span>{source_rfq.rfq_number}</span>
                    <ArrowUpRight size={13} />
                  </Link>
                </div>
                <div className="lineage-field">
                  <span className="lineage-label">CUSTOMER</span>
                  <strong className="lineage-client-val">{source_rfq.customer_name || 'No customer linked'}</strong>
                </div>
              </div>

              {commercial_quote ? (
                <div className="commercial-financial-box">
                  <div className="quote-reference-header">
                    <span className="quote-ref-title">
                      Selected quote: <strong>{commercial_quote.quote_reference || (commercial_quote.id ? `Quote #${commercial_quote.id}` : 'Not recorded')}</strong>
                    </span>
                    {commercial_quote.approved_by && (
                      <span className="quote-approved-tag">
                        <CheckCheck size={13} /> Approved by {commercial_quote.approved_by}
                      </span>
                    )}
                  </div>

                  {/* Financial Breakdown Grid */}
                  <div className="financial-trio-grid">
                    <div className="fin-metric-tile buy">
                      <span className="fin-label">Carrier buy rate</span>
                      <strong className="fin-val">{hasBuy ? money(commercial_quote.buy_price) : 'Not recorded'}</strong>
                      <span className="fin-cur">What the carrier charges</span>
                    </div>

                    <div className="fin-metric-tile sell">
                      <span className="fin-label">Customer sell price</span>
                      <strong className="fin-val">{money(commercial_quote.sell_price)}</strong>
                      <span className="fin-cur">What the customer pays</span>
                    </div>

                    <div className="fin-metric-tile profit">
                      <span className="fin-label">Your margin</span>
                      <strong className="fin-val">{quoteMargin != null ? `${quoteMargin >= 0 ? '+' : '−'}${money(Math.abs(quoteMargin))}` : 'Not known'}</strong>
                      <span className="fin-cur">{quoteMarginPct != null ? `${quoteMarginPct.toFixed(1)}% of the sell price` : 'Needs the buy rate'}</span>
                    </div>
                  </div>

                  {/* Profit Margin Visual Ratio Bar (only when the margin is known) */}
                  {quoteMarginPct != null && (
                  <div className="margin-visual-wrapper">
                    <div className="margin-bar-track">
                      <div
                        className="margin-bar-fill"
                        style={{ width: `${Math.min(100, Math.max(2, quoteMarginPct))}%` }}
                        title={`${quoteMarginPct.toFixed(1)}% margin`}
                      ></div>
                    </div>
                    <div className="margin-bar-labels">
                      <span>Buy cost: {hasBuy ? money(commercial_quote.buy_price) : 'Not recorded'} ({(100 - quoteMarginPct).toFixed(1)}%)</span>
                      <span className="profit-share">Margin: {money(quoteMargin)} ({quoteMarginPct.toFixed(1)}%)</span>
                    </div>
                  </div>
                  )}
                </div>
              ) : (
                <p style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '12px' }}>
                  No commercial quotation reference attached to this booking.
                </p>
              )}
            </div>
          </div>

          {/* Card 4: Operational Audit & Activity Timeline */}
          <div className="detail-card">
            <div className="detail-card-header">
              <h3 className="detail-card-title">
                <Clock size={18} className="card-title-icon" />
                <span>Activity</span>
              </h3>
              <span className="card-badge count">
                {activity_events?.length || 0} Events
              </span>
            </div>

            {activity_events && activity_events.length > 0 ? (
              <div className="booking-timeline-container">
                <div
                  className="booking-timeline-list"
                  ref={timelineListRef}
                  onScroll={handleTimelineScroll}
                >
                  {activity_events.map((evt, idx) => {
                    const isConfirmed = evt.type?.includes('CONFIRMED');
                    const isShipment = evt.type?.includes('SHIPMENT');
                    const isRejected = evt.type?.includes('REJECTED');

                    return (
                      <div key={evt.id || idx} className="timeline-event-card">
                        <div className={`timeline-event-avatar ${isConfirmed ? 'confirmed' : isShipment ? 'shipment' : isRejected ? 'rejected' : 'default'}`}>
                          {isConfirmed ? <CheckCircle2 size={15} /> : isShipment ? <Ship size={15} /> : isRejected ? <AlertCircle size={15} /> : <Clock size={15} />}
                        </div>
                        <div className="timeline-event-details">
                          <div className="timeline-event-top">
                            <strong className="timeline-event-title">
                              {evt.title ? evt.title.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : evt.type}
                            </strong>
                            <span className="timeline-event-time">
                              {evt.timestamp ? new Date(evt.timestamp).toLocaleString() : ''}
                            </span>
                          </div>
                          <p className="timeline-event-desc">
                            {evt.description}
                          </p>
                          <div className="timeline-event-actor">
                            <span>Actor:</span>
                            <strong>{evt.actor_name || 'System'}</strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activity_events.length > 3 && (
                  <div
                    className="booking-timeline-scroll-cue"
                    onClick={() => {
                      if (!isTimelineScrolledEnd) {
                        timelineListRef.current?.scrollBy({ top: 140, behavior: 'smooth' });
                      } else {
                        timelineListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                    title={!isTimelineScrolledEnd ? "Click or scroll down to view more events" : "Click to scroll back to top"}
                  >
                    {!isTimelineScrolledEnd ? (
                      <>
                        <span style={{ fontSize: '0.9rem', color: '#2563eb' }}>↓</span>
                        <span>Scroll down or swipe inside to view more ({activity_events.length} total)</span>
                      </>
                    ) : (
                      <>
                        <span style={{ color: '#16a34a' }}>✓</span>
                        <span>All {activity_events.length} audit events viewed • Click to return to top ↑</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                No operational activity events logged yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── UPDATE STATUS MODAL ── */}
      {statusModalOpen && (
        <div className="modal-overlay" onClick={() => setStatusModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Transition Booking Status: {targetStatus}</h3>
              <button className="btn-close-modal" onClick={() => setStatusModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleStatusSubmit}>
              <div className="modal-body">
                <p style={{ fontSize: '0.88rem', color: '#475569', margin: '0 0 16px 0' }}>
                  Are you sure you want to transition booking <strong>{booking.booking_number}</strong> from <strong>{formatMainStatus(booking.status).label}</strong> to <strong>{formatMainStatus(targetStatus).label}</strong>?
                </p>

                <div className="form-group">
                  <label className="form-label">Notes for Audit Trail</label>
                  <textarea
                    className="form-textarea"
                    rows="3"
                    placeholder="Enter reason or carrier confirmation notes..."
                    value={statusNotes}
                    onChange={(e) => setStatusNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-refresh" onClick={() => setStatusModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-create-booking"
                  style={{ background: targetStatus === 'CANCELLED' ? '#b91c1c' : '#059669' }}
                  disabled={submittingStatus}
                >
                  {submittingStatus ? 'Updating...' : `Confirm Transition`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── SHIPMENT HANDOFF MODAL ── */}
      {shipmentModalOpen && (
        <div className="modal-overlay" onClick={() => setShipmentModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Create shipment</h3>
              <button className="btn-close-modal" onClick={() => setShipmentModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleShipmentSubmit}>
              <div className="modal-body">
                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', marginBottom: '16px', fontSize: '0.85rem' }}>
                  Booking: <strong>{booking.booking_number}</strong> | Carrier: <strong>{booking.carrier_name}</strong> ({booking.carrier_scac})<br/>
                  Route: <strong>{booking.origin_port}</strong> ➔ <strong>{booking.destination_port}</strong>
                </div>

                {isAir(booking.transport_mode) ? (
                  <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', padding: '12px', borderRadius: '8px', marginBottom: '14px', fontSize: '0.85rem', color: '#0c4a6e' }}>
                    Flight: <strong>{booking.flight_number || 'not set yet'}</strong> · MAWB: <strong>{booking.awb_number || 'not set yet'}</strong><br />
                    No containers on an air shipment. You can add or change the air waybill and connecting flights on the shipment page.
                  </div>
                ) : (
                  <div className="form-group" style={{ marginBottom: '14px' }}>
                    <label className="form-label">Container Numbers (comma-separated) *</label>
                    <input
                      type="text"
                      className="form-input"
                      required
                      placeholder="e.g. MSKU9012345, MSKU9012346"
                      value={containerInput}
                      onChange={(e) => setContainerInput(e.target.value)}
                    />
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Notes for the operations team</label>
                  <textarea
                    className="form-textarea"
                    rows="2"
                    placeholder="Initial dispatch notes for freight operations..."
                    value={shipmentNotes}
                    onChange={(e) => setShipmentNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-refresh" onClick={() => setShipmentModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-create-booking"
                  style={{ background: '#0284c7' }}
                  disabled={submittingShipment}
                >
                  {submittingShipment ? 'Creating Shipment...' : 'Create Shipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── LIVE CARRIER BOOKING MODAL (Enhanced with Operational Use Case & Dispatch Controls) ── */}
      {carrierBookModalOpen && (
        <div className="modal-overlay" onClick={() => setCarrierBookModalOpen(false)}>
          <div className="carrier-book-modal-card" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="carrier-book-modal-header">
              <div className="carrier-book-header-left">
                <div className="carrier-book-icon-badge">
                  <Zap size={22} className="carrier-zap-icon" />
                </div>
                <div>
                  <h3 className="carrier-book-title">Direct Carrier API Booking</h3>
                  <p className="carrier-book-subtitle">
                    Reserve vessel space, lock container allocation & generate official carrier booking confirmation via DCSA API.
                  </p>
                </div>
              </div>
              <button className="btn-close-modal" onClick={() => setCarrierBookModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleCarrierBookSubmit}>
              <div className="carrier-book-modal-body">
                {/* 1. WHY DIRECT CARRIER BOOKING? (Operational Use Case Box) */}
                <div className="carrier-usecase-banner">
                  <div className="carrier-usecase-header">
                    <div className="carrier-usecase-tag">
                      <Info size={14} />
                      <span>Why send it straight to the carrier</span>
                    </div>
                    <span className="carrier-standard-badge">Direct connection</span>
                  </div>
                  <p className="carrier-usecase-text">
                    Direct integration with shipping line booking engines connects your commercial quotation directly to the carrier's space management systems. It secures confirmed slot allocations, eliminates manual booking email delays, locks negotiated contract/spot tariffs to prevent invoice discrepancies, and automatically triggers end-to-end container tracking milestones.
                  </p>
                  <div className="carrier-usecase-grid">
                    <div className="carrier-usecase-item">
                      <div className="usecase-item-icon green">
                        <CheckCircle2 size={16} />
                      </div>
                      <div>
                        <strong>No re-typing</strong>
                        <span>The request goes to the carrier as entered here, not by email or portal</span>
                      </div>
                    </div>
                    <div className="carrier-usecase-item">
                      <div className="usecase-item-icon blue">
                        <Lock size={16} />
                      </div>
                      <div>
                        <strong>Answer comes back here</strong>
                        <span>The carrier's confirmation or rejection updates this booking</span>
                      </div>
                    </div>
                    <div className="carrier-usecase-item">
                      <div className="usecase-item-icon purple">
                        <RefreshCw size={16} />
                      </div>
                      <div>
                        <strong>Tracking can start itself</strong>
                        <span>Container updates can begin once the carrier confirms</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. DISPATCH OVERVIEW CARD */}
                <div className="carrier-dispatch-card">
                  <div className="carrier-dispatch-top">
                    <div className="carrier-brand-info">
                      <div className="carrier-logo-chip" style={{
                        background: booking.carrier_scac === 'MAEU' ? '#e0f2fe' : booking.carrier_scac === 'HLCU' ? '#fee2e2' : booking.carrier_scac === 'MSCU' ? '#fef3c7' : '#f1f5f9',
                        color: booking.carrier_scac === 'MAEU' ? '#0284c7' : booking.carrier_scac === 'HLCU' ? '#dc2626' : booking.carrier_scac === 'MSCU' ? '#b45309' : '#334155'
                      }}>
                        {booking.carrier_scac || 'CA'}
                      </div>
                      <div>
                        <div className="carrier-line-name">{booking.carrier_name}</div>
                        <div className="carrier-scac-text">{isAir(booking.transport_mode) ? 'Airline code' : 'SCAC'}: {booking.carrier_scac || 'Not set'}</div>
                      </div>
                    </div>
                    <div className="carrier-security-pill">
                      <ShieldCheck size={14} />
                      <span>Encrypted API Dispatch</span>
                    </div>
                  </div>

                  {/* Route Visual Diagram */}
                  <div className="carrier-route-diagram">
                    <div className="route-port origin">
                      <span className="route-port-label">{isAir(booking.transport_mode) ? 'ORIGIN AIRPORT' : 'PORT OF LOADING (POL)'}</span>
                      <strong className="route-port-code">{booking.origin_port}</strong>
                      <span className="route-port-date">ETD: {booking.etd ? new Date(booking.etd).toLocaleDateString() : 'Immediate Schedule'}</span>
                    </div>
                    <div className="route-connector">
                      <div className="route-line-dashed"></div>
                      <div className="route-vessel-badge">
                        {isAir(booking.transport_mode) ? <Plane size={14} /> : <Ship size={14} />}
                        <span>{isAir(booking.transport_mode) ? (booking.flight_number ? `Flight ${booking.flight_number}` : 'Air transit') : 'Direct Ocean Transit'}</span>
                      </div>
                    </div>
                    <div className="route-port dest">
                      <span className="route-port-label">{isAir(booking.transport_mode) ? 'DESTINATION AIRPORT' : 'PORT OF DISCHARGE (POD)'}</span>
                      <strong className="route-port-code">{booking.destination_port}</strong>
                      <span className="route-port-date">ETA: {booking.eta ? new Date(booking.eta).toLocaleDateString() : 'Calculated on Dispatch'}</span>
                    </div>
                  </div>

                  {/* Metrics Specs Grid */}
                  <div className="carrier-specs-row">
                    <div className="carrier-spec-col">
                      <span className="spec-label">{isAir(booking.transport_mode) ? 'PACKAGING' : 'EQUIPMENT & PACKAGING'}</span>
                      <strong className="spec-val">{cargo_summary?.packaging_type || 'Not set'}</strong>
                    </div>
                    <div className="carrier-spec-col">
                      <span className="spec-label">GROSS WEIGHT / VOLUME</span>
                      <strong className="spec-val">{cargo_summary?.total_weight_kg ? `${cargo_summary.total_weight_kg.toLocaleString()} kg` : 'Weight not set'} • {cargo_summary?.total_volume_cbm ? `${cargo_summary.total_volume_cbm} CBM` : 'Volume not set'}{isAir(booking.transport_mode) && booking.chargeable_weight_kg ? ` • ${Number(booking.chargeable_weight_kg).toLocaleString()} kg chargeable` : ''}</strong>
                    </div>
                    <div className="carrier-spec-col">
                      <span className="spec-label">COMMERCIAL RATE LOCK</span>
                      <strong className="spec-val highlight">
                        {commercial_quote ? (
                          `$${Number(commercial_quote.sell_price || commercial_quote.total_sell_price || commercial_quote.buy_price || 0).toLocaleString()} (${commercial_quote.quote_reference || `Quote #${commercial_quote.id}`})`
                        ) : (
                          'Agreed Contract Rate'
                        )}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 3. DISPATCH CONFIGURATION CONTROLS */}
                <div className="carrier-form-section">
                  <div className="carrier-form-row">
                    <div className="form-group flex-1">
                      <label className="form-label">Service & Movement Mode</label>
                      <select 
                        className="form-select"
                        value={movementType}
                        onChange={(e) => setMovementType(e.target.value)}
                      >
                        {isAir(booking.transport_mode) ? (
                          <>
                            <option value="AIRPORT_AIRPORT">Airport to airport</option>
                            <option value="DOOR_AIRPORT">Door to airport (pickup at the shipper)</option>
                            <option value="AIRPORT_DOOR">Airport to door (delivery to the consignee)</option>
                            <option value="DOOR_DOOR">Door to door</option>
                          </>
                        ) : (
                          <>
                            <option value="CY_CY">CY / CY (Container Yard to Container Yard)</option>
                            <option value="DOOR_CY">Door / CY (Factory Pickup to Container Yard)</option>
                            <option value="CY_DOOR">CY / Door (Container Yard to Consignee Door)</option>
                            <option value="CFS_CFS">CFS / CFS (Container Freight Station)</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div className="form-group flex-1">
                      <label className="form-label">{isAir(booking.transport_mode) ? 'Air waybill' : 'Bill of Lading Documentation Release'}</label>
                      <select 
                        className="form-select"
                        value={releaseType}
                        onChange={(e) => setReleaseType(e.target.value)}
                      >
                        {isAir(booking.transport_mode) ? (
                          <>
                            <option value="EAWB">Electronic air waybill (e-AWB)</option>
                            <option value="PAPER_AWB">Paper air waybill</option>
                          </>
                        ) : (
                          <>
                            <option value="WAYBILL">Express Sea Waybill (Instant Electronic Release)</option>
                            <option value="ORIGINAL_BL">Original Ocean Bill of Lading (3/3 Paper OBL)</option>
                            <option value="TELEX">Telex / Electronic Cargo Release (EDR)</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="form-group" style={{ marginTop: '12px' }}>
                    <label className="form-label">Special Instructions & Handling Notes for Carrier</label>
                    <textarea
                      className="form-textarea"
                      rows="3"
                      placeholder="e.g. Standard dry cargo, clean sweep container, direct discharge at destination terminal..."
                      value={carrierInstructions}
                      onChange={(e) => setCarrierInstructions(e.target.value)}
                    />
                  </div>

                  <div className="carrier-checkbox-row">
                    <label className="carrier-checkbox-label">
                      <input 
                        type="checkbox"
                        checked={autoProvisionTracking}
                        onChange={(e) => setAutoProvisionTracking(e.target.checked)}
                      />
                      <span>
                        <strong>Start tracking automatically:</strong> once the carrier confirms, show container updates here (gate-in, departure, transshipment, discharge).
                      </span>
                    </label>
                  </div>
                </div>

                {/* 4. TRUST & SECURITY PROTOCOL */}
                <div className="carrier-protocol-footer">
                  <Lock size={12} />
                  <span>Sending the same request twice won't create a second booking.</span>
                </div>
              </div>

              {/* Modal Footer Buttons */}
              <div className="carrier-book-modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setCarrierBookModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-submit-carrier-direct"
                  disabled={submittingCarrierBook}
                >
                  {submittingCarrierBook ? (
                    <>
                      <RefreshCw size={15} className="spin" />
                      <span>Submitting to Carrier API...</span>
                    </>
                  ) : (
                    <>
                      <Zap size={16} />
                      <span>Confirm & Dispatch Carrier Booking</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ShippingInstructionsModal
        isOpen={isSiModalOpen}
        onClose={() => setIsSiModalOpen(false)}
        initialData={{
          booking_reference: detail?.booking?.carrier_booking_reference || detail?.booking?.booking_number,
          carrier_name: detail?.booking?.carrier_name,
          vessel_name: detail?.booking?.vessel_name,
          voyage_number: detail?.booking?.voyage_number,
          port_of_loading: detail?.booking?.origin_port,
          port_of_discharge: detail?.booking?.destination_port,
          customer_name: detail?.source_rfq?.customer_name,
        }}
        onSaved={loadBookingDetail}
      />

      {/* ── RESOLVE SUBMISSION UNKNOWN MODAL ── */}
      {isResolveModalOpen && (
        <div className="modal-overlay" onClick={() => setIsResolveModalOpen(false)}>
          <div className="carrier-book-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="carrier-book-modal-header">
              <div className="carrier-book-header-left">
                <div className="carrier-book-icon-badge" style={{ background: '#fef3c7', color: '#b45309' }}>
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="carrier-book-title">Resolve Unknown Submission</h3>
                  <p className="carrier-book-subtitle">
                    Record an auditable resolution after manually verifying intake with the carrier.
                  </p>
                </div>
              </div>
              <button className="btn-close-modal" onClick={() => setIsResolveModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleResolveSubmit}>
              <div className="carrier-book-modal-body">
                <div className="carrier-usecase-banner" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: '#92400e' }}>
                    <strong>Please check first:</strong> the connection timed out while sending, so we can't tell if the carrier received this booking, and MSC doesn't let us look it up automatically. Check the MSC website or call MSC before you choose below, so you don't book the space twice.
                  </p>
                </div>

                <div className="form-group" style={{ marginTop: '14px' }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Verification Resolution</label>
                  <select
                    className="form-select"
                    value={resolutionType}
                    onChange={(e) => setResolutionType(e.target.value)}
                  >
                    <option value="NOT_ACCEPTED_BY_CARRIER">Carrier Did NOT Receive / Did Not Accept (Unlock Resubmission)</option>
                    <option value="CONFIRMED_BY_CARRIER">Carrier Accepted (Link Carrier Booking/Request Reference)</option>
                  </select>
                </div>

                {resolutionType === 'CONFIRMED_BY_CARRIER' && (
                  <div className="form-group" style={{ marginTop: '12px' }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>Official Carrier Reference (from MSC Portal / Support) *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g. MSC-CONF-99210 or request UUID"
                      value={resolutionRef}
                      onChange={(e) => setResolutionRef(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="form-group" style={{ marginTop: '12px' }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Audit Notes & Verification Justification *</label>
                  <textarea
                    className="form-textarea"
                    rows="3"
                    placeholder="e.g. Checked MSC direct portal: no allotment found for channel ref BKG-18133-7001; verified with support ticket #98721."
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="carrier-book-modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setIsResolveModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-detail-action"
                  style={{ background: '#b45309', color: '#ffffff' }}
                  disabled={resolvingSubmission}
                >
                  {resolvingSubmission ? 'Recording Resolution...' : 'Confirm & Apply Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── PHASE 4.4: CARRIER AMENDMENT & CANCELLATION MODALS ── */}
      <AmendBookingModal
        isOpen={isAmendModalOpen}
        onClose={() => setIsAmendModalOpen(false)}
        booking={booking}
        cargoSummary={cargo_summary}
        onSuccess={loadBookingDetail}
      />

      <CancelBookingModal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        booking={booking}
        onSuccess={loadBookingDetail}
      />
    </div>
  );
}
