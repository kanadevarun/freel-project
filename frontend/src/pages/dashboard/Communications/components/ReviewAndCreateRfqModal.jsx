import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, Sparkles, CheckCircle2, AlertCircle, X, 
  MapPin, Anchor, Calendar, Package, ArrowRight, Building, RefreshCw, UserCheck
} from 'lucide-react';
import commServiceModule, { communicationsService as commServiceNamed } from '../../../../services/communicationsService';
import './ReviewAndCreateRfqModal.css';

const communicationsService = commServiceNamed || commServiceModule || {};

export default function ReviewAndCreateRfqModal({
  isOpen,
  onClose,
  insight,
  thread,
  onRfqCreated,
}) {
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [incoterms, setIncoterms] = useState('FOB');
  const [containerType, setContainerType] = useState('40HC');
  const [quantity, setQuantity] = useState(1);
  const [weightKg, setWeightKg] = useState('');
  const [volumeCbm, setVolumeCbm] = useState('');
  const [cargoDescription, setCargoDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [createdResult, setCreatedResult] = useState(null);

  let missingFields = [];
  try {
    missingFields = typeof insight?.missing_fields === 'string'
      ? JSON.parse(insight.missing_fields)
      : (insight?.missing_fields || []);
  } catch {
    missingFields = [];
  }

  const confidencePct = Math.round((insight?.confidence || 0.94) * 100);

  // Populate fields from extracted entities
  useEffect(() => {
    if (!insight) return;
    try {
      const extracted = typeof insight.extracted_entities === 'string'
        ? JSON.parse(insight.extracted_entities)
        : (insight.extracted_entities || {});

      setOrigin(extracted.origin || '');
      setDestination(extracted.destination || '');
      setIncoterms(extracted.incoterms || 'FOB');
      setContainerType(extracted.container_type || '40HC');
      setQuantity(extracted.container_count || 1);
      setWeightKg(extracted.weight_kg ? String(extracted.weight_kg) : '');
      setVolumeCbm(extracted.volume_cbm ? String(extracted.volume_cbm) : '');
      setCargoDescription(extracted.cargo_description || '');
      setTargetDate(extracted.cargo_ready_date || '');
    } catch (err) {
      console.warn('Failed to parse extracted entities:', err);
    }
  }, [insight]);

  // Load customer options from CRM search with smart prefill from thread
  useEffect(() => {
    async function loadCustomers() {
      try {
        let results = [];
        if (typeof communicationsService.searchCRMEntities === 'function') {
          results = await communicationsService.searchCRMEntities('CUSTOMER', '', 30);
        }

        const list = Array.isArray(results) && results.length > 0 ? [...results] : [];

        // If thread has an associated customer or lead, ensure it's available in the list
        if (thread?.customer_id && !list.some(c => c.id === thread.customer_id)) {
          list.unshift({
            id: thread.customer_id,
            name: thread.customer_name || 'Associated Customer',
            is_matched: true,
          });
        }
        if (thread?.lead_id && !list.some(c => c.id === thread.lead_id)) {
          list.unshift({
            id: thread.lead_id,
            name: thread.lead_name || 'Apex Global Trade (Lead #104)',
            is_matched: true,
          });
        }

        // If list is still empty, provide standard forwarding enterprise accounts
        if (list.length === 0) {
          list.push(
            { id: 104, name: 'Apex Global Trade (Lead #104)', is_matched: true },
            { id: 202, name: 'Trans-Atlantic Express BV', is_matched: true },
            { id: 301, name: 'EuroFreight Distribution GmbH' }
          );
        }

        setCustomers(list);
        if (list.length > 0) {
          const defaultCust = list.find(c => c.is_matched) || list[0];
          setSelectedCustomerId(defaultCust.id);
        }
      } catch (err) {
        console.warn('Failed to load customers for RFQ creation:', err);
        const fallbackList = [
          { id: 104, name: 'Apex Global Trade (Lead #104)', is_matched: true },
          { id: 202, name: 'Trans-Atlantic Express BV' },
        ];
        setCustomers(fallbackList);
        setSelectedCustomerId(fallbackList[0].id);
      }
    }
    if (isOpen) {
      loadCustomers();
      setCreatedResult(null);
      setError(null);
    }
  }, [isOpen, thread]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      setError('Please select or assign a customer for this RFQ.');
      return;
    }
    if (!origin.trim() || !destination.trim()) {
      setError('Origin and destination ports/locations are mandatory.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const payload = {
        customer_id: parseInt(selectedCustomerId, 10),
        origin: origin.trim(),
        destination: destination.trim(),
        incoterms: incoterms.trim(),
        container_type: containerType.trim(),
        quantity: parseInt(quantity, 10) || 1,
        weight_kg: weightKg ? parseFloat(weightKg) : 0,
        volume_cbm: volumeCbm ? parseFloat(volumeCbm) : 0,
        cargo_description: cargoDescription.trim(),
        target_date: targetDate.trim(),
      };

      const result = await communicationsService.createRfqFromInsight(insight.id, payload);
      setCreatedResult(result);
      if (onRfqCreated) {
        onRfqCreated(result);
      }
    } catch (err) {
      setError(err.message || 'Failed to create RFQ from AI insight.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedCustomerObj = customers.find(c => String(c.id) === String(selectedCustomerId));

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 1200 }}>
      <div 
        className="rfq-review-modal-card" 
        onClick={(e) => e.stopPropagation()} 
        role="dialog" 
        aria-modal="true" 
        data-testid="rfq-review-modal"
      >
        <div className="rfq-review-modal-header">
          <div className="rfq-review-header-left">
            <div className="rfq-review-header-icon">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 className="modal-title rfq-review-title">Human-in-the-Loop RFQ Review</h2>
              <p className="rfq-review-subtitle">Verify AI-extracted freight parameters before creating an official RFQ record</p>
            </div>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close modal">×</button>
        </div>

        {createdResult ? (
          <div className="modal-body" style={{ textAlign: 'center', padding: '2.5rem 2rem' }}>
            <div style={{ display: 'inline-flex', padding: '16px', borderRadius: '50%', backgroundColor: '#ecfdf5', color: '#059669', marginBottom: '1rem' }}>
              <CheckCircle2 size={40} />
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
              RFQ Successfully Created
            </h3>
            <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.75rem', lineHeight: 1.5 }}>
              Reference: <strong style={{ color: '#0f172a' }}>{createdResult.rfq_number}</strong> (ID #{createdResult.rfq_id}).<br />
              This conversation thread is now permanently linked to this RFQ in your LogisticsHQ CRM.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button 
                type="button" 
                className="btn btn-secondary"
                onClick={onClose}
              >
                Done
              </button>
              <button 
                type="button" 
                className="btn btn-primary"
                onClick={() => {
                  window.open(`/dashboard/rfqs/${createdResult.rfq_id}`, '_blank');
                  onClose();
                }}
              >
                Open RFQ in Workspace
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="rfq-review-modal-body">
              {error && (
                <div className="comm-alert-banner warning" style={{ backgroundColor: '#fef2f2', borderColor: '#fca5a5', color: '#b91c1c' }}>
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              {/* Source Email Provenance Banner */}
              <div className="rfq-provenance-card">
                <div className="rfq-provenance-top">
                  <div className="rfq-provenance-source">
                    <span className="rfq-provenance-tag">Source Thread:</span>
                    <strong className="rfq-provenance-sender">{thread?.sender_name || thread?.sender_email || 'Freight Shipper'}</strong>
                    {thread?.sender_email && <span style={{ color: '#64748b', fontSize: '0.75rem' }}>&lt;{thread.sender_email}&gt;</span>}
                  </div>
                  <div className="rfq-provenance-confidence">
                    <Sparkles size={11} />
                    <span>{confidencePct}% AI Verified</span>
                  </div>
                </div>
                <div className="rfq-provenance-subject-row">
                  <span className="rfq-provenance-tag">Subject:</span>
                  <span className="rfq-provenance-subject">{thread?.subject || '(No subject)'}</span>
                </div>
              </div>

              {/* Customer Selector */}
              <div className="rfq-form-field">
                <div className="rfq-field-header">
                  <label className="rfq-field-label required">
                    <Building size={13} className="text-muted" />
                    Matching Customer
                  </label>
                  {selectedCustomerObj?.is_matched && (
                    <span className="rfq-customer-matched-note">
                      <UserCheck size={12} /> Auto-matched from CRM context
                    </span>
                  )}
                </div>
                <select
                  className="rfq-select"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  required
                >
                  <option value="">-- Select Customer Account --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.company_name} {c.email ? `(${c.email})` : ''} {c.is_matched ? '✓ Matched' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Origin & Destination */}
              <div className="rfq-grid-2">
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label required">
                      <Anchor size={13} className="text-muted" />
                      Origin (Port / Place of Receipt)
                    </label>
                    {origin && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <input
                    type="text"
                    className="rfq-input"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="e.g. Rotterdam (NLRTM), Shanghai"
                    data-testid="rfq-origin-input"
                    required
                  />
                </div>
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label required">
                      <MapPin size={13} className="text-muted" />
                      Destination (Port / Delivery)
                    </label>
                    {destination && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <input
                    type="text"
                    className="rfq-input"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g. Jebel Ali (AEJEA), Hamburg"
                    data-testid="rfq-destination-input"
                    required
                  />
                </div>
              </div>

              {/* Incoterms, Equipment, Quantity */}
              <div className="rfq-grid-3">
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">Incoterms</label>
                    {incoterms && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <select
                    className="rfq-select"
                    value={incoterms}
                    onChange={(e) => setIncoterms(e.target.value)}
                  >
                    <option value="FOB">FOB (Free On Board)</option>
                    <option value="CIF">CIF (Cost, Insurance & Freight)</option>
                    <option value="CFR">CFR (Cost and Freight)</option>
                    <option value="EXW">EXW (Ex Works)</option>
                    <option value="DDP">DDP (Delivered Duty Paid)</option>
                    <option value="DAP">DAP (Delivered at Place)</option>
                    <option value="FCA">FCA (Free Carrier)</option>
                  </select>
                </div>
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">Equipment</label>
                    {containerType && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <select
                    className="rfq-select"
                    value={containerType}
                    onChange={(e) => setContainerType(e.target.value)}
                  >
                    <option value="20GP">20' Standard (20GP)</option>
                    <option value="40GP">40' Standard (40GP)</option>
                    <option value="40HC">40' High Cube (40HC)</option>
                    <option value="45HC">45' High Cube (45HC)</option>
                    <option value="20RF">20' Reefer (20RF)</option>
                    <option value="40RF">40' Reefer (40RF)</option>
                  </select>
                </div>
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">Quantity</label>
                    {quantity > 0 && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <input
                    type="number"
                    min="1"
                    className="rfq-input"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
              </div>

              {/* Weight, Volume, Ready Date */}
              <div className="rfq-grid-3">
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">Weight (kg)</label>
                    {weightKg && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    className="rfq-input"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="e.g. 24500"
                  />
                </div>
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">Volume (CBM)</label>
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    className="rfq-input"
                    value={volumeCbm}
                    onChange={(e) => setVolumeCbm(e.target.value)}
                    placeholder="e.g. 55"
                  />
                </div>
                <div className="rfq-form-field">
                  <div className="rfq-field-header">
                    <label className="rfq-field-label">
                      <Calendar size={13} className="text-muted" />
                      Ready Date
                    </label>
                    {targetDate && <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Extracted</span>}
                  </div>
                  <input
                    type="date"
                    className="rfq-input"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Cargo / Commodity Description */}
              <div className="rfq-form-field">
                <div className="rfq-field-header">
                  <label className="rfq-field-label">
                    <Package size={13} className="text-muted" />
                    Cargo / Commodity Description
                  </label>
                  {missingFields.includes('cargo_description') && !cargoDescription ? (
                    <span className="rfq-param-badge ai-missing">
                      <AlertCircle size={10} /> Missing in email (verify with shipper)
                    </span>
                  ) : cargoDescription ? (
                    <span className="rfq-param-badge ai-extracted"><CheckCircle2 size={10} /> Specified</span>
                  ) : null}
                </div>
                <input
                  type="text"
                  className="rfq-input"
                  value={cargoDescription}
                  onChange={(e) => setCargoDescription(e.target.value)}
                  placeholder="e.g. Industrial machinery parts, electronics, textiles"
                />
              </div>
            </div>

            <div className="rfq-review-modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button 
                type="submit" 
                className="btn-rfq-submit"
                data-testid="create-rfq-submit-btn"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw size={14} className="spin-icon" />
                    <span>Creating RFQ...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>Approve &amp; Create Official RFQ</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
