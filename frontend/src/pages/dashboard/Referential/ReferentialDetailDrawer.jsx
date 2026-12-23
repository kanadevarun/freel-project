import React, { useState } from 'react';
import { X, Copy, Check, ExternalLink } from 'lucide-react';

/**
 * ReferentialDetailDrawer.jsx
 *
 * Slide-out inspection drawer for viewing deep attributes, DCSA specifications,
 * EDI legacy codes, and raw JSON payload of any selected master record.
 */
export default function ReferentialDetailDrawer({
  isOpen,
  onClose,
  title = 'Record Details',
  record = null,
  type = 'GENERIC',
}) {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !record) return null;

  const handleCopyJson = () => {
    try {
      navigator.clipboard.writeText(JSON.stringify(record, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Failed to copy to clipboard:', err);
    }
  };

  // Helper to format timestamps
  const formatTime = (ts) => {
    if (!ts) return 'N/A';
    try {
      return new Date(ts).toLocaleString();
    } catch {
      return ts;
    }
  };

  return (
    <div className="ref-drawer-overlay" onClick={onClose} data-testid="ref-drawer-overlay">
      <div
        className="ref-drawer-content"
        onClick={(e) => e.stopPropagation()}
        data-testid="ref-detail-drawer"
        role="dialog"
        aria-label={title}
      >
        {/* Drawer Header */}
        <div className="ref-drawer-header">
          <div>
            <span className="ref-tag">{type}</span>
            <h2 className="ref-drawer-title">{title}</h2>
          </div>
          <button
            type="button"
            className="ref-drawer-close"
            onClick={onClose}
            aria-label="Close drawer"
            data-testid="ref-drawer-close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="ref-drawer-body">
          {/* Key Attribute Grid */}
          <div className="ref-detail-grid">
            {type === 'ACTIVITY' && (
              <>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Activity Code</span>
                  <span className="ref-detail-value">{record.activity_code || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Carrier</span>
                  <span className="ref-detail-value">{record.carrier_code || 'MSC'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">DCSA Event Type</span>
                  <span className="ref-detail-value">{record.event_type || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Event Classifier</span>
                  <span className="ref-detail-value">{record.event_classifier || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Transport Mode</span>
                  <span className="ref-detail-value">{record.transport_mode || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Facility Type</span>
                  <span className="ref-detail-value">{record.facility_type || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Equipment Status</span>
                  <span className="ref-detail-value">{record.equipment_status || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Shipment Status</span>
                  <span className="ref-detail-value">{record.shipment_status || 'N/A'}</span>
                </div>
              </>
            )}

            {type === 'VESSEL' && (
              <>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">IMO Number</span>
                  <span className="ref-detail-value">{record.vessel_imo_number || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Vessel Name</span>
                  <span className="ref-detail-value">{record.vessel_name || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Call Sign</span>
                  <span className="ref-detail-value">{record.vessel_call_sign || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Flag Country</span>
                  <span className="ref-detail-value">{record.vessel_flag || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Fleet Status</span>
                  <span className="ref-detail-value">{record.status || 'ACTIVE'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Last Cached</span>
                  <span className="ref-detail-value">{formatTime(record.updated_at)}</span>
                </div>
              </>
            )}

            {type === 'UNLOCODE' && (
              <>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">UN/LOCODE</span>
                  <span className="ref-detail-value">{record.un_location_code || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Location Name</span>
                  <span className="ref-detail-value">{record.location_name || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Country Code</span>
                  <span className="ref-detail-value">{record.country_code || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Location Code</span>
                  <span className="ref-detail-value">{record.location_code || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Status</span>
                  <span className="ref-detail-value">{record.status || 'AI (Approved)'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Created At</span>
                  <span className="ref-detail-value">{formatTime(record.created_at)}</span>
                </div>
              </>
            )}

            {type === 'HSCODE' && (
              <>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Harmonized System Code</span>
                  <span className="ref-detail-value">{record.hs_code || 'N/A'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Status</span>
                  <span className="ref-detail-value">{record.status || 'ACTIVE'}</span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Chapter (2 digits)</span>
                  <span className="ref-detail-value">
                    {record.hs_code ? record.hs_code.substring(0, 2) : 'N/A'}
                  </span>
                </div>
                <div className="ref-detail-item">
                  <span className="ref-detail-label">Heading (4 digits)</span>
                  <span className="ref-detail-value">
                    {record.hs_code ? record.hs_code.substring(0, 4) : 'N/A'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Description / Glossary Section */}
          {(record.description || record.code_description || record.glossary) && (
            <div className="ref-detail-item">
              <span className="ref-detail-label">Description / Glossary</span>
              <p className="ref-detail-desc" style={{ margin: '0.25rem 0', lineHeight: '1.5', color: '#334155' }}>
                {record.description || record.code_description || record.glossary}
              </p>
              {record.glossary && record.description && (
                <p style={{ margin: '0.25rem 0', fontSize: '0.8rem', color: '#64748B', fontStyle: 'italic' }}>
                  {record.glossary}
                </p>
              )}
            </div>
          )}

          {/* EDI Mappings for Activities */}
          {type === 'ACTIVITY' && Array.isArray(record.edi_mappings) && record.edi_mappings.length > 0 && (
            <div className="ref-edi-panel">
              <span className="ref-edi-title">Associated EDI Legacy Mappings</span>
              <div className="ref-edi-grid">
                {record.edi_mappings.map((edi, idx) => (
                  <div key={idx} className="ref-edi-card">
                    <div className="ref-edi-field">
                      <span>EDI Activity Code:</span>
                      <strong>{edi.carrierEquipmentActivityCode || 'N/A'}</strong>
                    </div>
                    <div className="ref-edi-field">
                      <span>Equip Status:</span>
                      <strong>{edi.equipmentStatusCode || 'N/A'}</strong>
                    </div>
                    <div className="ref-edi-field">
                      <span>Shipment Status:</span>
                      <strong>{edi.shipmentStatusCode || 'N/A'}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Raw JSON View */}
          <div style={{ marginTop: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span className="ref-detail-label">Raw Record Payload</span>
              <button
                type="button"
                className="ref-btn-secondary"
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                onClick={handleCopyJson}
                data-testid="ref-copy-json"
              >
                {copied ? <Check size={13} color="#059669" /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="ref-raw-json">
              {JSON.stringify(record, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

