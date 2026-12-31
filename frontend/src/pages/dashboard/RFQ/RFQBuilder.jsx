import React, { useState, useEffect } from 'react';
import { parseShipmentText } from './utils/parseShipmentText';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { rfqService } from '../../../services/rfqService';
import api from '../../../services/api';
import { OCEAN_CARRIERS_ENABLED } from '../../../config/features';
import { chargeableWeightKg } from '../../../utils/air';
import './RFQPage.css';

/**
 * RFQBuilder is a modal component for Smart AI Extraction.
 */
export default function RFQBuilder({ onClose, onSuccess, lead, initialData }) {
  const navigate = useNavigate();
  const [rawText, setRawText] = useState(initialData?.notes || '');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  
  // Extracted Data
  const [extractedData, setExtractedData] = useState(null);
  
  // Form State (initially populated from AI or route prefill)
  const [formData, setFormData] = useState({
    customer_id: '',
    origin: initialData?.origin || '',
    destination: initialData?.destination || '',
    incoterms: '',
    // Cargo: airline offers and rate cards price the RFQ from its weight and volume.
    commodity: '',
    pieces: '',
    weight_kg: '',
    volume_cbm: '',
    ready_date: '',
    // Air-first release: default to air unless ocean screens are switched on.
    transport_mode: initialData?.transport_mode ? (initialData.transport_mode === 'AIR' ? 'AIR' : 'SEA') : (OCEAN_CARRIERS_ENABLED ? 'SEA' : 'AIR'),
  });

  const [customers, setCustomers] = useState([]);
  const [selectedCustomerName, setSelectedCustomerName] = useState('');
  const [loadingCustomer, setLoadingCustomer] = useState(false);

  useEffect(() => {
    async function resolveCustomer() {
      if (!lead) return;
      setLoadingCustomer(true);
      try {
        const res = await api.get('/api/v1/companies');
        const list = Array.isArray(res) ? res : (res?.data || []);
        setCustomers(list);

        const match = list.find(c => c.name.toLowerCase() === lead.company_name.toLowerCase());
        if (match) {
          setFormData(prev => ({
            ...prev,
            customer_id: match.id.toString(),
            origin: lead.location || '',
          }));
          setSelectedCustomerName(match.name);
        } else {
          // No customer yet: it is created on submit, so opening the form (or
          // the effect running twice) never adds duplicate or unused customers.
          setFormData(prev => ({ ...prev, origin: lead.location || '' }));
          setSelectedCustomerName(lead.company_name + ' (new customer)');
        }
      } catch (err) {
        console.error('Failed to resolve customer:', err);
        toast.error('Failed to link customer profile');
      } finally {
        setLoadingCustomer(false);
      }
    }

    resolveCustomer();
  }, [lead]);

  useEffect(() => {
    async function fetchCustomersList() {
      if (lead) return;
      try {
        const res = await api.get('/api/v1/companies');
        const list = Array.isArray(res) ? res : (res?.data || []);
        setCustomers(list);
      } catch (err) {
        console.error('Failed to fetch customers:', err);
      }
    }
    fetchCustomersList();
  }, [lead]);

  useEffect(() => {
    if (initialData) {
      setFormData(prev => ({
        ...prev,
        origin: initialData.origin || prev.origin,
        destination: initialData.destination || prev.destination,
      }));
      if (initialData.notes) {
        setRawText(initialData.notes);
      }
    }
  }, [initialData]);

  const handleExtract = async () => {
    if (!rawText.trim()) {
      toast.error('Please paste a shipment request first');
      return;
    }

    setIsExtracting(true);
    try {
      const local = parseShipmentText(rawText);
      let data = local.data;
      // The AI service is optional: when it answers, it fills what the built-in reader missed.
      try {
        const response = await rfqService.parseShipmentRequest(rawText);
        const ai = response?.data?.data || {};
        const n = v => { const x = parseFloat(String(v ?? '').replace(/,/g, '')); return x > 0 ? x : undefined; };
        data = {
          ...data,
          origin: data.origin || ai.origin || undefined,
          destination: data.destination || ai.destination || undefined,
          incoterms: data.incoterms || ai.incoterms || undefined,
          weight_kg: data.weight_kg ?? n(ai.weight_kg ?? ai.weight),
          volume_cbm: data.volume_cbm ?? n(ai.volume_cbm ?? ai.volume),
          commodity: data.commodity || ai.commodity || undefined,
        };
      } catch {
        // No AI service here: the built-in reader's result stands.
      }
      const missing = ['origin', 'destination'].filter(k => !data[k])
        .concat(!data.weight_kg && !data.volume_cbm ? ['weight'] : [], !data.incoterms ? ['incoterms'] : []);
      const found = 4 - missing.length;
      setExtractedData({ confidence_score: Math.round((found / 4) * 100), missing_fields: missing });

      if (found === 0 && !data.pieces && !data.commodity) {
        toast.error('No route, weight or terms found. Fill in the form below.');
        return;
      }
      setFormData(prev => ({
        ...prev,
        origin: data.origin || prev.origin,
        destination: data.destination || prev.destination,
        incoterms: data.incoterms || prev.incoterms,
        weight_kg: data.weight_kg ?? prev.weight_kg,
        volume_cbm: data.volume_cbm ?? prev.volume_cbm,
        pieces: data.pieces ?? prev.pieces,
        commodity: data.commodity || prev.commodity,
        transport_mode: data.transport_mode && (data.transport_mode === 'AIR' || OCEAN_CARRIERS_ENABLED) ? data.transport_mode : prev.transport_mode,
      }));
      toast.success(missing.length ? `Details filled in. Still needed: ${missing.join(', ')}` : 'Details filled in. Check them before saving.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const needsNewCustomer = !formData.customer_id && lead;
    if (!formData.customer_id && !needsNewCustomer) {
      toast.error('Customer ID is required');
      return;
    }
    const kg = parseFloat(formData.weight_kg);
    const cbm = parseFloat(formData.volume_cbm);
    if (formData.transport_mode === 'AIR' && !(kg > 0) && !(cbm > 0)) {
      toast.error('Add the cargo weight or volume, so the RFQ can be priced');
      return;
    }

    setIsSubmitting(true);
    try {
      let customerId = formData.customer_id;
      if (needsNewCustomer) {
        const newCust = await api.post('/api/v1/companies', {
          name: lead.company_name,
          contact_name: lead.contact_name || '',
          contact_email: lead.email || '',
          contact_phone: lead.phone || '',
        });
        const createdCust = newCust?.data || newCust;
        if (!createdCust?.id) throw new Error('Customer could not be created');
        customerId = String(createdCust.id);
        setFormData(prev => ({ ...prev, customer_id: customerId }));
      }
      const payload = {
        customer_id: parseInt(customerId, 10),
        origin: formData.origin,
        destination: formData.destination,
        incoterms: formData.incoterms,
        transport_mode: formData.transport_mode,
        target_date: formData.ready_date ? `${formData.ready_date}T00:00:00Z` : undefined,
        items: kg > 0 || cbm > 0 ? [{
          description: formData.commodity.trim() || 'General cargo',
          quantity: parseInt(formData.pieces, 10) || 1,
          weight_kg: kg > 0 ? kg : undefined,
          volume_cbm: cbm > 0 ? cbm : undefined,
        }] : [],
      };
      if (lead) {
        payload.lead_id = lead.id;
      }
      
      const res = await rfqService.createRFQ(payload);
      const created = res?.data || res;
      toast.success(created?.rfq_number ? `RFQ ${created.rfq_number} Created Successfully!` : 'RFQ Created Successfully!');
      if (onSuccess) {
        await onSuccess(created);
      }
      if (created && created.id) {
        navigate(`/dashboard/rfqs/${created.id}`);
      }
    } catch (error) {
      console.error('Failed to create RFQ:', error);
      toast.error('Failed to create RFQ');
    } finally {
      setIsSubmitting(false);
    }
  };


  const getConfidenceClass = (score) => {
    if (score >= 80) return 'high';
    if (score >= 50) return 'medium';
    return 'low';
  };

  // Portal to <body> so it sits above the lead drawer (also portaled there).
  return createPortal(
    <div className="modal-backdrop rfq-builder-backdrop">
      <div className="modal-container rfq-builder-modal">
        <div className="modal-header">
          <h2>Create RFQ</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        
        <div className="modal-body">
          {/* AI Smart Extraction Section */}
          <div className="ai-extract-section">
            <div className="ai-extract-header">
              <div className="ai-extract-title">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                  <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
                Smart Extraction
              </div>
            </div>
            
            <textarea
              className="ai-textarea"
              placeholder="Paste customer email, WhatsApp message, or raw text here..."
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
            
            <div className="ai-extract-actions">
              <button 
                type="button"
                className="btn-ai" 
                onClick={handleExtract}
                disabled={isExtracting || !rawText}
              >
                {isExtracting ? (
                  <>
                    <span className="spinner-small"></span> Parsing...
                  </>
                ) : (
                  <>✨ AI Parse</>
                )}
              </button>
            </div>

            {/* AI Results Banner */}
            {extractedData && (
              <div className="ai-results-banner">
                <div className={`ai-confidence ${getConfidenceClass(extractedData.confidence_score)}`}>
                  Confidence Score: {extractedData.confidence_score}%
                </div>
                
                {extractedData.missing_fields.length > 0 && (
                  <div className="ai-missing-fields">
                    <div className="ai-missing-title">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                        <line x1="12" y1="9" x2="12" y2="13"></line>
                        <line x1="12" y1="17" x2="12.01" y2="17"></line>
                      </svg>
                      Missing Fields
                    </div>
                    <div className="ai-missing-tags">
                      {extractedData.missing_fields.map((field, idx) => (
                        <span key={idx} className="ai-missing-tag">
                          {field}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Form Section */}
          <form onSubmit={handleSubmit} className="standard-form">
            <div className="form-group">
              <label>Customer *</label>
              {lead ? (
                <input
                  type="text"
                  className="form-control"
                  value={selectedCustomerName || (loadingCustomer ? 'Resolving Customer Profile...' : 'Loading...')}
                  disabled
                  style={{ background: '#F1F5F9', color: '#64748B' }}
                />
              ) : (
                <select
                  className="form-control"
                  value={formData.customer_id}
                  onChange={e => setFormData({...formData, customer_id: e.target.value})}
                  required
                >
                  <option value="">Select customer...</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              )}
            </div>
            
            <div className="form-group">
              <label id="rfq-mode-label">Mode</label>
              <div role="radiogroup" aria-labelledby="rfq-mode-label" style={{ display: 'flex', gap: 8 }}>
                {[['AIR', 'Air freight'], ['SEA', 'Sea freight']].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={formData.transport_mode === value}
                    className={formData.transport_mode === value ? 'btn-primary' : 'btn-secondary'}
                    onClick={() => setFormData({ ...formData, transport_mode: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="originPort">{formData.transport_mode === 'AIR' ? 'Origin airport' : 'Origin'}</label>
                <input 
                  id="originPort"
                  name="originPort"
                  type="text" 
                  className="form-control"
                  value={formData.origin}
                  placeholder={formData.transport_mode === 'AIR' ? 'e.g. BOM' : undefined}
                  onChange={e => setFormData({...formData, origin: e.target.value})}
                />
              </div>
              <div className="form-group">
                <label htmlFor="destinationPort">{formData.transport_mode === 'AIR' ? 'Destination airport' : 'Destination'}</label>
                <input 
                  id="destinationPort"
                  name="destinationPort"
                  type="text" 
                  className="form-control"
                  value={formData.destination}
                  placeholder={formData.transport_mode === 'AIR' ? 'e.g. DXB' : undefined}
                  onChange={e => setFormData({...formData, destination: e.target.value})}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Incoterms</label>
              <input 
                type="text" 
                className="form-control"
                value={formData.incoterms}
                onChange={e => setFormData({...formData, incoterms: e.target.value})}
                placeholder="e.g. FOB, CIF, EXW"
              />
            </div>
            
            <fieldset className="rfq-cargo">
              <legend>Cargo {formData.transport_mode === 'AIR' && <span className="rfq-cargo-req">(weight or volume required)</span>}</legend>
              <div className="form-group">
                <label htmlFor="rfqCommodity">What is it?</label>
                <input id="rfqCommodity" type="text" className="form-control" value={formData.commodity}
                  onChange={e => setFormData({ ...formData, commodity: e.target.value })} placeholder="e.g. Pharmaceuticals, garments" />
              </div>
              <div className="rfq-cargo-grid">
                <div className="form-group">
                  <label htmlFor="rfqPieces">Pieces</label>
                  <input id="rfqPieces" type="number" min="1" step="1" className="form-control" value={formData.pieces}
                    onChange={e => setFormData({ ...formData, pieces: e.target.value })} placeholder="e.g. 20" />
                </div>
                <div className="form-group">
                  <label htmlFor="rfqWeight">Total weight (kg)</label>
                  <input id="rfqWeight" type="number" min="0" step="0.1" className="form-control" value={formData.weight_kg}
                    onChange={e => setFormData({ ...formData, weight_kg: e.target.value })} placeholder="e.g. 310" />
                </div>
                <div className="form-group">
                  <label htmlFor="rfqVolume">Total volume (CBM)</label>
                  <input id="rfqVolume" type="number" min="0" step="0.01" className="form-control" value={formData.volume_cbm}
                    onChange={e => setFormData({ ...formData, volume_cbm: e.target.value })} placeholder="e.g. 2.4" />
                </div>
                <div className="form-group">
                  <label htmlFor="rfqReady">Cargo ready</label>
                  <input id="rfqReady" type="date" className="form-control" value={formData.ready_date}
                    onChange={e => setFormData({ ...formData, ready_date: e.target.value })} />
                </div>
              </div>
              {formData.transport_mode === 'AIR' && (parseFloat(formData.weight_kg) > 0 || parseFloat(formData.volume_cbm) > 0) && (
                <p className="rfq-cargo-chargeable" aria-live="polite">
                  Chargeable weight: <strong>{chargeableWeightKg(parseFloat(formData.weight_kg) || 0, parseFloat(formData.volume_cbm) || 0).toLocaleString()} kg</strong>
                  <span> (the higher of actual weight and volume weight, 1 CBM = 166.67 kg)</span>
                </p>
              )}
            </fieldset>

            <div className="modal-footer" style={{ marginTop: '24px' }}>
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Create RFQ'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}
