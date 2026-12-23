import React, { useState } from 'react';
import {
  Send,
  RotateCcw,
  Clock,
  Ship,
  Anchor,
  Compass,
  MapPin,
  Layers,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Lock,
  FileCheck,
  ShieldCheck,
  X
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  mscJitService,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS,
  FACILITY_TYPES,
  PORT_CALL_PHASES,
  PORT_CALL_SERVICES,
  DELAY_REASONS
} from '../../../services/mscJitService';
import { useRBAC } from '../../../context/RBACContext';

const IMO_REGEX = /^\d{7}$/;
const UNLOC_REGEX = /^[A-Z]{2}[A-Z2-9]{3}$/;

export default function JitSubmitTimestampForm({ onSuccess }) {
  const { can } = useRBAC();
  const hasWritePermission = can('SETTINGS', 'CREATE');

  // Form state matching domain.SubmitJitTimestampRequest
  const [formData, setFormData] = useState({
    // Strictly Required
    vesselImoNumber: '',
    unLocationCode: '',
    facilityTypeCode: 'BRTH',
    operationsEventTypeCode: 'ARRI',
    eventClassifierCode: 'ACT',
    eventDateTime: '',

    // Optional Fields
    vesselName: '',
    carrierServiceCode: '',
    carrierVoyageNumber: '',
    carrierExportVoyageNumber: '',
    carrierImportVoyageNumber: '',
    portVisitReference: '',
    transportCallSequenceNumber: '',
    facilitySMDGCode: '',
    terminalCode: '',
    berthLocation: '',
    publisherName: '',
    publisherRole: 'CARRIER',
    portCallPhaseTypeCode: '',
    portCallServiceTypeCode: '',
    delayReasonCode: '',
    remark: '',
    isFakeCall: false,
  });

  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState(null);
  const [submissionSuccess, setSubmissionSuccess] = useState(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [ambiguousWarning, setAmbiguousWarning] = useState(null);

  // Validate required inputs
  const validateForm = () => {
    const errors = {};
    const imo = formData.vesselImoNumber.trim();
    const unloc = formData.unLocationCode.trim().toUpperCase();
    const dt = formData.eventDateTime.trim();

    if (!imo) {
      errors.vesselImoNumber = '7-digit Vessel IMO Number is mandatory.';
    } else if (!IMO_REGEX.test(imo)) {
      errors.vesselImoNumber = 'Must be exactly 7 digits (e.g. 9839272).';
    }

    if (!unloc) {
      errors.unLocationCode = 'UN/LOCODE is mandatory.';
    } else if (!UNLOC_REGEX.test(unloc)) {
      errors.unLocationCode = 'Must be a 5-character port code (e.g. BEANR).';
    }

    if (!formData.facilityTypeCode) {
      errors.facilityTypeCode = 'Facility Type Code is mandatory.';
    }

    if (!formData.operationsEventTypeCode) {
      errors.operationsEventTypeCode = 'Operations Event Type is mandatory.';
    }

    if (!formData.eventClassifierCode) {
      errors.eventClassifierCode = 'Event Classifier Code is mandatory.';
    }

    if (!dt) {
      errors.eventDateTime = 'Event Date & Time is mandatory.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleOpenConfirmation = (e) => {
    e.preventDefault();
    setSubmissionError(null);
    setSubmissionSuccess(null);
    setAmbiguousWarning(null);

    if (!validateForm()) {
      toast.error('Please complete all required fields correctly before reviewing.');
      return;
    }

    setShowConfirmModal(true);
  };

  const handleConfirmedSubmit = async () => {
    setShowConfirmModal(false);
    setIsSubmitting(true);
    setSubmissionError(null);
    setSubmissionSuccess(null);
    setAmbiguousWarning(null);

    // Format ISO 8601 datetime with timezone if user input lacks offset
    let isoDateTime = formData.eventDateTime.trim();
    if (isoDateTime && !isoDateTime.includes('Z') && !isoDateTime.match(/[+-]\d{2}:\d{2}$/)) {
      isoDateTime = `${isoDateTime}:00Z`;
    }

    const payload = {
      vesselImoNumber: formData.vesselImoNumber.trim(),
      unLocationCode: formData.unLocationCode.trim().toUpperCase(),
      facilityTypeCode: formData.facilityTypeCode,
      operationsEventTypeCode: formData.operationsEventTypeCode,
      eventClassifierCode: formData.eventClassifierCode,
      eventDateTime: isoDateTime,
      vessel: formData.vesselName.trim() ? { vesselName: formData.vesselName.trim() } : undefined,
      carrierVoyageNumber: formData.carrierVoyageNumber.trim() || undefined,
      carrierExportVoyageNumber: formData.carrierExportVoyageNumber.trim() || undefined,
      carrierImportVoyageNumber: formData.carrierImportVoyageNumber.trim() || undefined,
      carrierServiceCode: formData.carrierServiceCode.trim() || undefined,
      portVisitReference: formData.portVisitReference.trim() || undefined,
      transportCallSequenceNumber: formData.transportCallSequenceNumber ? Number(formData.transportCallSequenceNumber) : undefined,
      publisherRole: formData.publisherRole || undefined,
      publisher: formData.publisherName.trim() ? { publisherName: formData.publisherName.trim() } : undefined,
      portCallPhaseTypeCode: formData.portCallPhaseTypeCode || undefined,
      portCallServiceTypeCode: formData.portCallServiceTypeCode || undefined,
      delayReasonCode: formData.delayReasonCode || undefined,
      remark: formData.remark.trim() || undefined,
      fakeCallIndicator: Boolean(formData.isFakeCall),
    };

    try {
      const res = await mscJitService.submitTimestamp(payload);
      setSubmissionSuccess({
        message: 'Operational milestone timestamp accepted and confirmed by MSC gateway.',
        submissionId: res?.submission_id || res?.data?.submission_id,
        statusCode: res?.status_code || res?.data?.status_code || 201,
      });
      toast.success('Timestamp submitted successfully to MSC!');
      if (onSuccess) {
        setTimeout(onSuccess, 1500);
      }
    } catch (err) {
      console.error('Timestamp submission failed:', err);
      const statusCode = err?.status || err?.details?.status_code || 500;
      const code = err?.code || '';

      if (statusCode === 409 || code === 'DUPLICATE_SUBMISSION') {
        setSubmissionError({
          title: 'Duplicate Submission Blocked',
          message: err?.message || 'An identical operational timestamp for this vessel, port, and event time was already submitted within the last 10 minutes.',
          isDuplicate: true,
        });
      } else if (statusCode === 504 || statusCode === 502 || code === 'AMBIGUOUS_TIMEOUT') {
        setAmbiguousWarning({
          title: 'Ambiguous Gateway Outcome (Timeout)',
          message: 'The submission request timed out while awaiting MSC gateway confirmation. An ambiguous status record has been logged. DO NOT retry immediately — please inspect the Submission History audit log to check if MSC processed the milestone.',
        });
      } else {
        setSubmissionError({
          title: 'Submission Failed',
          message: err?.message || 'Carrier gateway rejected timestamp submission. Please verify voyage, IMO and location parameters.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFormData({
      vesselImoNumber: '',
      unLocationCode: '',
      facilityTypeCode: 'BRTH',
      operationsEventTypeCode: 'ARRI',
      eventClassifierCode: 'ACT',
      eventDateTime: '',
      vesselName: '',
      carrierServiceCode: '',
      carrierVoyageNumber: '',
      carrierExportVoyageNumber: '',
      carrierImportVoyageNumber: '',
      portVisitReference: '',
      transportCallSequenceNumber: '',
      facilitySMDGCode: '',
      terminalCode: '',
      berthLocation: '',
      publisherName: '',
      publisherRole: 'CARRIER',
      portCallPhaseTypeCode: '',
      portCallServiceTypeCode: '',
      delayReasonCode: '',
      remark: '',
      isFakeCall: false,
    });
    setFormErrors({});
    setSubmissionError(null);
    setSubmissionSuccess(null);
    setAmbiguousWarning(null);
  };

  if (!hasWritePermission) {
    return (
      <div className="jit-card" data-testid="jit-write-locked">
        <div className="jit-alert warning">
          <Lock size={20} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">Write Permission Required (SETTINGS:CREATE)</div>
            <div>
              Your workspace role does not have authorization to transmit operational write commands to MSC carrier systems. You can view existing events and submission history in read-only mode. Contact your organization administrator to request operational timestamp write access.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="jit-submit-timestamp-form" data-testid="jit-submit-timestamp-form">
      {/* ── Success Banner ── */}
      {submissionSuccess && (
        <div className="jit-alert success" data-testid="jit-submit-success">
          <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">Submission Confirmed by MSC</div>
            <div>{submissionSuccess.message}</div>
            {submissionSuccess.submissionId && (
              <div style={{ fontWeight: 700, marginTop: 4 }}>
                Internal Audit ID: #{submissionSuccess.submissionId}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Ambiguous Timeout Warning ── */}
      {ambiguousWarning && (
        <div className="jit-alert warning" data-testid="jit-submit-ambiguous">
          <AlertTriangle size={20} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">{ambiguousWarning.title}</div>
            <div>{ambiguousWarning.message}</div>
          </div>
        </div>
      )}

      {/* ── Error Banner ── */}
      {submissionError && (
        <div className="jit-alert error" data-testid="jit-submit-error">
          <AlertCircle size={20} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">{submissionError.title}</div>
            <div>{submissionError.message}</div>
          </div>
        </div>
      )}

      {/* ── Submission Form Card ── */}
      <div className="jit-card">
        <div className="jit-card-header">
          <div>
            <h2 className="jit-card-title">
              <Send size={18} /> Transmit Operational Milestone Timestamp
            </h2>
            <p className="jit-card-subtitle">
              Publish authoritative port call arrival, berthing, departure, or operational progress milestones directly to MSC.
            </p>
          </div>
          <span className="sph-spec-tag">POST /timestamps</span>
        </div>

        {/* 10-Minute Safety Notice */}
        <div className="jit-alert info" style={{ marginBottom: 20 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">Idempotency & Duplicate Suppression Active</div>
            <div>
              LogisticsHQ computes a deterministic SHA-256 fingerprint for this milestone. Submissions with identical vessel, port, event type, and timestamp within a <strong>10-minute window</strong> are automatically blocked to prevent ghost milestones.
            </div>
          </div>
        </div>

        <form onSubmit={handleOpenConfirmation} noValidate>
          {/* ── Group 1: Required Milestone Details ── */}
          <div className="jit-section" style={{ marginBottom: 16 }}>
            <h3 className="jit-section-title">
              <Clock size={16} /> Required Milestone Parameters *
            </h3>
            <div className="jit-form-grid">
              {/* Vessel IMO */}
              <div className="jit-form-group">
                <label htmlFor="vesselImoNumber" className="jit-label">
                  Vessel IMO Number *
                  <span className="jit-label-hint">7 digits</span>
                </label>
                <input
                  id="vesselImoNumber"
                  data-testid="input-submit-imo"
                  type="text"
                  placeholder="e.g. 9839272"
                  maxLength={7}
                  className={`jit-input ${formErrors.vesselImoNumber ? 'error' : ''}`}
                  value={formData.vesselImoNumber}
                  onChange={(e) => setFormData({ ...formData, vesselImoNumber: e.target.value })}
                  required
                />
                {formErrors.vesselImoNumber && (
                  <span className="jit-field-error" data-testid="error-submit-imo">{formErrors.vesselImoNumber}</span>
                )}
              </div>

              {/* UN Location Code */}
              <div className="jit-form-group">
                <label htmlFor="unLocationCode" className="jit-label">
                  Port (UN/LOCODE) *
                  <span className="jit-label-hint">5 uppercase chars</span>
                </label>
                <input
                  id="unLocationCode"
                  data-testid="input-submit-unloc"
                  type="text"
                  placeholder="e.g. BEANR"
                  maxLength={5}
                  className={`jit-input ${formErrors.unLocationCode ? 'error' : ''}`}
                  value={formData.unLocationCode}
                  onChange={(e) => setFormData({ ...formData, unLocationCode: e.target.value.toUpperCase() })}
                  required
                />
                {formErrors.unLocationCode && (
                  <span className="jit-field-error" data-testid="error-submit-unloc">{formErrors.unLocationCode}</span>
                )}
              </div>

              {/* Facility Type */}
              <div className="jit-form-group">
                <label htmlFor="facilityTypeCode" className="jit-label">
                  Facility Type *
                </label>
                <select
                  id="facilityTypeCode"
                  data-testid="select-submit-facility"
                  className="jit-select"
                  value={formData.facilityTypeCode}
                  onChange={(e) => setFormData({ ...formData, facilityTypeCode: e.target.value })}
                  required
                >
                  <option value="BRTH">BRTH — Marine Berth</option>
                  <option value="PBTH">PBTH — Pilot Boarding Station</option>
                  <option value="ANCH">ANCH — Port Anchorage Ground</option>
                  <option value="PILV">PILV — Pilot Vessel</option>
                </select>
              </div>

              {/* Operations Event Type */}
              <div className="jit-form-group">
                <label htmlFor="operationsEventTypeCode" className="jit-label">
                  Operations Event Type *
                </label>
                <select
                  id="operationsEventTypeCode"
                  data-testid="select-submit-optype"
                  className="jit-select"
                  value={formData.operationsEventTypeCode}
                  onChange={(e) => setFormData({ ...formData, operationsEventTypeCode: e.target.value })}
                  required
                >
                  <option value="ARRI">ARRI — Vessel Arrival</option>
                  <option value="DEPA">DEPA — Vessel Departure</option>
                  <option value="STRT">STRT — Start Operations</option>
                  <option value="CMPL">CMPL — Complete Operations</option>
                </select>
              </div>

              {/* Event Classifier */}
              <div className="jit-form-group">
                <label htmlFor="eventClassifierCode" className="jit-label">
                  Event Classifier *
                </label>
                <select
                  id="eventClassifierCode"
                  data-testid="select-submit-classifier"
                  className="jit-select"
                  value={formData.eventClassifierCode}
                  onChange={(e) => setFormData({ ...formData, eventClassifierCode: e.target.value })}
                  required
                >
                  <option value="ACT">ACT — Actual (Completed Event)</option>
                  <option value="EST">EST — Estimated (Target Milestone)</option>
                  <option value="PLN">PLN — Planned (Service Schedule)</option>
                  <option value="REQ">REQ — Requested (Terminal Target)</option>
                </select>
              </div>

              {/* Event Date & Time */}
              <div className="jit-form-group">
                <label htmlFor="eventDateTime" className="jit-label">
                  Event Date & Time (UTC) *
                  <span className="jit-label-hint">ISO 8601</span>
                </label>
                <input
                  id="eventDateTime"
                  data-testid="input-submit-datetime"
                  type="datetime-local"
                  className={`jit-input ${formErrors.eventDateTime ? 'error' : ''}`}
                  value={formData.eventDateTime}
                  onChange={(e) => setFormData({ ...formData, eventDateTime: e.target.value })}
                  required
                />
                {formErrors.eventDateTime && (
                  <span className="jit-field-error" data-testid="error-submit-datetime">{formErrors.eventDateTime}</span>
                )}
              </div>
            </div>
          </div>

          {/* ── Group 2: Vessel & Voyage Context ── */}
          <div className="jit-section" style={{ marginBottom: 16 }}>
            <h3 className="jit-section-title">
              <Ship size={16} /> Vessel & Liner Service Context
            </h3>
            <div className="jit-form-grid">
              <div className="jit-form-group">
                <label htmlFor="vesselName" className="jit-label">Vessel Name</label>
                <input
                  id="vesselName"
                  type="text"
                  placeholder="e.g. MSC ISABELLA"
                  className="jit-input"
                  value={formData.vesselName}
                  onChange={(e) => setFormData({ ...formData, vesselName: e.target.value })}
                />
              </div>

              <div className="jit-form-group">
                <label htmlFor="carrierServiceCode" className="jit-label">Liner Service Code</label>
                <input
                  id="carrierServiceCode"
                  type="text"
                  placeholder="e.g. LION"
                  className="jit-input"
                  value={formData.carrierServiceCode}
                  onChange={(e) => setFormData({ ...formData, carrierServiceCode: e.target.value })}
                />
              </div>

              <div className="jit-form-group">
                <label htmlFor="carrierVoyageNumber" className="jit-label">Carrier Voyage Number</label>
                <input
                  id="carrierVoyageNumber"
                  type="text"
                  placeholder="e.g. 2411W"
                  className="jit-input"
                  value={formData.carrierVoyageNumber}
                  onChange={(e) => setFormData({ ...formData, carrierVoyageNumber: e.target.value })}
                />
              </div>

              <div className="jit-form-group">
                <label htmlFor="portVisitReference" className="jit-label">Port Visit Reference</label>
                <input
                  id="portVisitReference"
                  type="text"
                  placeholder="e.g. PVR-ANR-0081"
                  className="jit-input"
                  value={formData.portVisitReference}
                  onChange={(e) => setFormData({ ...formData, portVisitReference: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* ── Group 3: Operational Details & Publisher ── */}
          <div className="jit-section" style={{ marginBottom: 16 }}>
            <h3 className="jit-section-title">
              <Layers size={16} /> Operational Context & Remarks
            </h3>
            <div className="jit-form-grid">
              <div className="jit-form-group">
                <label htmlFor="publisherRole" className="jit-label">Publisher Role</label>
                <select
                  id="publisherRole"
                  className="jit-select"
                  value={formData.publisherRole}
                  onChange={(e) => setFormData({ ...formData, publisherRole: e.target.value })}
                >
                  <option value="CARRIER">CARRIER (Shipping Line)</option>
                  <option value="PORT_AUTHORITY">PORT_AUTHORITY</option>
                  <option value="TERMINAL_OPERATOR">TERMINAL_OPERATOR</option>
                  <option value="STEVEDORE">STEVEDORE</option>
                </select>
              </div>

              <div className="jit-form-group">
                <label htmlFor="portCallPhaseTypeCode" className="jit-label">Port Call Phase</label>
                <select
                  id="portCallPhaseTypeCode"
                  className="jit-select"
                  value={formData.portCallPhaseTypeCode}
                  onChange={(e) => setFormData({ ...formData, portCallPhaseTypeCode: e.target.value })}
                >
                  <option value="">None / Not Specified</option>
                  <option value="INBD">INBD — Inbound Approach</option>
                  <option value="ALNG">ALNG — Alongside Berth</option>
                  <option value="SHFT">SHFT — Shifting Position</option>
                  <option value="OUBD">OUBD — Outbound Departure</option>
                </select>
              </div>

              <div className="jit-form-group">
                <label htmlFor="delayReasonCode" className="jit-label">Delay Reason Code (if any)</label>
                <select
                  id="delayReasonCode"
                  className="jit-select"
                  value={formData.delayReasonCode}
                  onChange={(e) => setFormData({ ...formData, delayReasonCode: e.target.value })}
                >
                  <option value="">No Delay Reported</option>
                  <option value="WEA">WEA — Adverse Weather</option>
                  <option value="CON">CON — Port Congestion</option>
                  <option value="TEC">TEC — Technical Issue</option>
                  <option value="LAB">LAB — Labor Shortage</option>
                  <option value="ACC">ACC — Maritime Accident</option>
                  <option value="NAV">NAV — Channel Navigational Limit</option>
                </select>
              </div>

              <div className="jit-form-group full-width">
                <label htmlFor="remark" className="jit-label">Operational Remark</label>
                <input
                  id="remark"
                  type="text"
                  placeholder="e.g. All lines made fast at Quay 913, gangway lowered."
                  maxLength={255}
                  className="jit-input"
                  value={formData.remark}
                  onChange={(e) => setFormData({ ...formData, remark: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="jit-form-actions">
            <button
              type="button"
              className="btn-jit-secondary"
              onClick={handleReset}
              disabled={isSubmitting}
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>

            <button
              type="submit"
              className="btn-jit-primary"
              disabled={isSubmitting}
              data-testid="btn-submit-timestamp"
            >
              <Send size={15} />
              <span>{isSubmitting ? 'Transmitting to MSC...' : 'Review & Submit Timestamp'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* ── Review & Confirmation Modal ── */}
      {showConfirmModal && (
        <div className="jit-modal-overlay" data-testid="jit-confirm-modal" onClick={() => setShowConfirmModal(false)}>
          <div className="jit-modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="jit-modal-title">Confirm JIT Operational Milestone</h3>
            <p className="jit-modal-desc">
              You are about to transmit an authoritative operational milestone timestamp to MSC systems. Please review the parameters below.
            </p>

            <div className="jit-modal-summary">
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Vessel IMO:</span>
                <span className="mono" style={{ fontWeight: 700 }}>{formData.vesselImoNumber} {formData.vesselName ? `(${formData.vesselName})` : ''}</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Port Location:</span>
                <span style={{ fontWeight: 700, color: '#1E3A8A' }}>{formData.unLocationCode} ({formData.facilityTypeCode})</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Milestone Event:</span>
                <span style={{ fontWeight: 700 }}>{formData.operationsEventTypeCode} • {OPERATIONS_EVENT_TYPES[formData.operationsEventTypeCode]?.label}</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Classification:</span>
                <span style={{ fontWeight: 700 }}>{formData.eventClassifierCode} • {EVENT_CLASSIFIERS[formData.eventClassifierCode]?.label}</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Event Date & Time:</span>
                <span style={{ fontWeight: 700 }}>{formData.eventDateTime}</span>
              </div>
              {formData.carrierVoyageNumber && (
                <div className="jit-modal-summary-row">
                  <span style={{ color: '#64748B' }}>Voyage Number:</span>
                  <span>{formData.carrierVoyageNumber}</span>
                </div>
              )}
            </div>

            <div className="jit-modal-actions">
              <button
                type="button"
                className="btn-jit-secondary"
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="btn-jit-primary"
                onClick={handleConfirmedSubmit}
                disabled={isSubmitting}
                data-testid="btn-confirm-submit"
              >
                <CheckCircle2 size={15} />
                <span>Confirm & Submit to MSC</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

