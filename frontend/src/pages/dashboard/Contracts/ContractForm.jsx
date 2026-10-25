import React, { useState, useEffect, useRef } from 'react';
import { 
  X, Save, FileText, Building2, Calendar, 
  DollarSign, Truck, Plane, Ship, Layers, ShieldCheck,
  ChevronDown, CheckCircle, Hash, Users, Sparkles, AlertCircle, Upload
} from 'lucide-react';
import toast from 'react-hot-toast';
import { contractsService } from '../../../services/contractsService';
import { customerService } from '../../../services/customerService';
import { useAuth } from '../../../context/AuthContext';
import './ContractForm.css';

const DEFAULT_CARRIERS = [
  { id: 'c-1', name: 'Maersk Line', type: 'Carrier', scac: 'MAEU' },
  { id: 'c-2', name: 'MSC Mediterranean Shipping Co', type: 'Carrier', scac: 'MSCU' },
  { id: 'c-3', name: 'CMA CGM Group', type: 'Carrier', scac: 'CMDU' },
  { id: 'c-4', name: 'Hapag-Lloyd', type: 'Carrier', scac: 'HLCU' },
  { id: 'c-5', name: 'Ocean Network Express (ONE)', type: 'Carrier', scac: 'ONEY' },
  { id: 'c-6', name: 'Evergreen Marine', type: 'Carrier', scac: 'EGLV' },
  { id: 'c-7', name: 'Cargolux Airlines', type: 'Carrier', scac: 'CLX' },
  { id: 'c-8', name: 'Emirates SkyCargo', type: 'Carrier', scac: 'UAE' },
];

const DEFAULT_VENDORS = [
  { id: 'v-1', name: 'Apex Drayage & Intermodal', type: 'Vendor' },
  { id: 'v-2', name: 'EuroLogistics Port CFS Hub', type: 'Vendor' },
  { id: 'v-3', name: 'Rotterdam Terminal Operations', type: 'Vendor' },
  { id: 'v-4', name: 'Hamburg Customs & Drayage Hub', type: 'Vendor' },
  { id: 'v-5', name: 'Pacific Coast Container Freight', type: 'Vendor' },
];

const CONTRACT_CATEGORIES = [
  { value: 'CUSTOMER_SLA', label: 'Customer Contract', sub: 'Client rate agreement, volume tiers, guaranteed transit' },
  { value: 'CARRIER_AGREEMENT', label: 'Carrier Agreement', sub: 'Ocean / Air rate agreement, committed allocations' },
  { value: 'VENDOR_CONTRACT', label: 'Vendor Contract', sub: 'Drayage, warehouse storage, terminal & customs terms' },
];

const TRANSPORT_MODES = [
  { value: 'OCEAN', label: 'Ocean Freight (FCL / LCL)', icon: <Ship size={14} className="text-blue" /> },
  { value: 'AIR', label: 'Air Cargo Express', icon: <Plane size={14} className="text-blue" /> },
  { value: 'ROAD', label: 'Road Transport / Drayage', icon: <Truck size={14} className="text-emerald" /> },
  { value: 'MULTIMODAL', label: 'Multimodal / Combined', icon: <Layers size={14} className="text-purple" /> }
];

const CURRENCIES = [
  { value: 'USD', label: 'USD ($)', symbol: '$' },
  { value: 'EUR', label: 'EUR (€)', symbol: '€' },
  { value: 'GBP', label: 'GBP (£)', symbol: '£' },
  { value: 'SGD', label: 'SGD (S$)', symbol: 'S$' },
  { value: 'INR', label: 'INR (₹)', symbol: '₹' },
];

export default function ContractForm({ contract, onClose, onSuccess }) {
  const isEdit = !!contract;
  const { user } = useAuth();
  const fileInputRef = useRef(null);

  const defaultOwner =
    user?.full_name ||
    (user?.name && !user.name.includes('@') ? user.name : null) ||
    (user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : null) ||
    user?.email ||
    'Commercial Lead';

  // Form State
  const [formData, setFormData] = useState({
    contract_name: '',
    contract_reference: '',
    contract_type: 'CUSTOMER_SLA',
    party_id: 1,
    party_name: '',
    transport_mode: 'OCEAN',
    status: 'ACTIVE',
    currency: 'USD',
    contract_value: '',
    effective_date: new Date().toISOString().split('T')[0],
    expiry_date: '',
    owner: defaultOwner,
    description: '',
    notes: '',
  });

  const [attachedFile, setAttachedFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Counterparty selector options
  const [customers, setCustomers] = useState([]);
  const [partyInputMode, setPartyInputMode] = useState('SELECT'); // 'SELECT' | 'CUSTOM'

  // Load real customer records
  useEffect(() => {
    let isMounted = true;
    customerService.getCustomers({ limit: 50 })
      .then(res => {
        if (!isMounted) return;
        const list = Array.isArray(res?.customers) ? res.customers : (Array.isArray(res) ? res : []);
        setCustomers(list);
      })
      .catch(() => {
        // Fallback default customers
        if (isMounted) {
          setCustomers([
            { id: 101, name: 'Apex Global Logistics Corp', company_name: 'Apex Global Logistics Corp' },
            { id: 102, name: 'Nordic Trans Solutions AB', company_name: 'Nordic Trans Solutions AB' },
            { id: 103, name: 'Bharat Tech Exports Pvt Ltd', company_name: 'Bharat Tech Exports Pvt Ltd' },
          ]);
        }
      });
    return () => { isMounted = false; };
  }, []);

  // Initialize editing data
  useEffect(() => {
    if (contract) {
      setFormData({
        contract_name: contract.contract_name || '',
        contract_reference: contract.contract_reference || '',
        contract_type: contract.contract_type || 'CUSTOMER_SLA',
        party_id: contract.party_id || 1,
        party_name: contract.party_name || '',
        transport_mode: contract.transport_mode || 'OCEAN',
        status: contract.status || 'ACTIVE',
        currency: contract.currency || 'USD',
        contract_value: contract.contract_value || '',
        effective_date: contract.effective_date || '',
        expiry_date: contract.expiry_date || '',
        owner: contract.owner || defaultOwner,
        description: contract.description || '',
        notes: contract.notes || '',
      });
      setPartyInputMode('SELECT');
    }
  }, [contract, defaultOwner]);

  // Available counterparties based on selected category
  const getAvailableParties = () => {
    if (formData.contract_type === 'CUSTOMER_SLA') {
      return customers.map(c => ({
        id: c.id,
        name: c.company_name || c.name,
        type: 'Customer',
      }));
    }
    if (formData.contract_type === 'CARRIER_AGREEMENT') {
      return DEFAULT_CARRIERS;
    }
    return DEFAULT_VENDORS;
  };

  const availableParties = getAvailableParties();

  // If party_name is blank and party options loaded, default to first party
  useEffect(() => {
    if (!formData.party_name && availableParties.length > 0 && !isEdit) {
      setFormData(prev => ({
        ...prev,
        party_id: availableParties[0].id,
        party_name: availableParties[0].name,
      }));
    }
  }, [formData.contract_type, availableParties.length, isEdit]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handlePartySelect = (e) => {
    const val = e.target.value;
    if (val === 'CUSTOM_INPUT') {
      setPartyInputMode('CUSTOM');
      setFormData(prev => ({ ...prev, party_id: 0, party_name: '' }));
      return;
    }
    const selected = availableParties.find(p => String(p.id) === String(val) || p.name === val);
    if (selected) {
      setFormData(prev => ({
        ...prev,
        party_id: typeof selected.id === 'number' ? selected.id : 1,
        party_name: selected.name,
      }));
    }
  };

  const handleCategoryChange = (e) => {
    const newCat = e.target.value;
    setFormData(prev => ({
      ...prev,
      contract_type: newCat,
      party_name: '', // Reset counterparty when switching category
    }));
    setPartyInputMode('SELECT');
  };

  const validate = () => {
    const errs = {};
    if (!formData.contract_name || !formData.contract_name.trim()) {
      errs.contract_name = 'Contract name is required';
    }
    if (!formData.party_name || !formData.party_name.trim()) {
      errs.party_name = 'Counterparty is required';
    }
    if (!formData.effective_date) {
      errs.effective_date = 'Effective date is required';
    }
    if (!formData.expiry_date) {
      errs.expiry_date = 'Expiry date is required';
    }
    if (formData.effective_date && formData.expiry_date && formData.effective_date > formData.expiry_date) {
      errs.expiry_date = 'Expiry date cannot be earlier than effective date';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      toast.error('Please resolve the highlighted validation errors');
      return;
    }

    setIsSubmitting(true);
    try {
      // Auto-generate reference if empty
      const payload = {
        ...formData,
        contract_reference: formData.contract_reference?.trim() 
          ? formData.contract_reference.trim() 
          : `CNT-2026-${String(Date.now()).slice(-4)}`,
        contract_value: formData.contract_value ? Number(formData.contract_value) : 0,
      };

      if (isEdit) {
        await contractsService.updateContract(contract.id, payload);
        toast.success('Contract updated successfully');
      } else {
        await contractsService.createContract(payload);
        toast.success('Contract created successfully');
      }

      // If document was attached, upload it
      if (attachedFile) {
        await contractsService.uploadContract(attachedFile).catch(() => null);
      }

      onSuccess();
    } catch (err) {
      console.error('Failed to save contract', err);
      toast.error(err?.response?.data?.error?.message || err.message || 'Failed to save contract');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="contract-form-overlay" onClick={onClose}>
      <div className="contract-form-modal premium-form-window" onClick={e => e.stopPropagation()}>
        
        {/* Modal Header */}
        <div className="cf-modal-header">
          <div className="cf-header-left">
            <div className="cf-header-icon-box">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="cf-modal-title">{isEdit ? 'Edit Contract' : 'New Contract'}</h2>
              <p className="cf-modal-sub">
                {isEdit ? 'Update agreement terms, counterparty, and commercial validity.' : 'Register a new customer agreement, carrier contract, or vendor agreement.'}
              </p>
            </div>
          </div>
          <button type="button" className="cf-close-btn" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="cf-form">
          <div className="cf-form-body">
            
            {/* Section 1: Required Agreement Details */}
            <div className="cf-section-title">
              <ShieldCheck size={14} className="text-blue" />
              <span>Agreement Core Parameters</span>
            </div>

            <div className="cf-grid-2">
              <div className="cf-field">
                <label htmlFor="contract_name">Contract Name <span className="cf-req">*</span></label>
                <input
                  id="contract_name"
                  type="text"
                  name="contract_name"
                  className={`cf-input ${errors.contract_name ? 'is-invalid' : ''}`}
                  value={formData.contract_name}
                  onChange={handleChange}
                  placeholder="e.g. Asia-Pacific Annual Shipper Agreement 2026"
                />
                {errors.contract_name && <span className="cf-err-msg">{errors.contract_name}</span>}
              </div>

              <div className="cf-field">
                <label htmlFor="contract_type">Contract Category <span className="cf-req">*</span></label>
                <select
                  id="contract_type"
                  name="contract_type"
                  className="cf-select"
                  value={formData.contract_type}
                  onChange={handleCategoryChange}
                >
                  {CONTRACT_CATEGORIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cf-grid-2">
              <div className="cf-field">
                <label htmlFor="party_name">Counterparty <span className="cf-req">*</span></label>
                {partyInputMode === 'SELECT' ? (
                  <div className="cf-counterparty-select-wrap">
                    <select
                      id="party_name"
                      className={`cf-select ${errors.party_name ? 'is-invalid' : ''}`}
                      value={formData.party_name || ''}
                      onChange={handlePartySelect}
                    >
                      <option value="" disabled>Select Counterparty...</option>
                      {availableParties.map(p => (
                        <option key={p.id} value={p.name}>{p.name}</option>
                      ))}
                      <option value="CUSTOM_INPUT">+ Type Custom Counterparty Name...</option>
                    </select>
                  </div>
                ) : (
                  <div className="cf-custom-party-wrap">
                    <input
                      id="party_name"
                      type="text"
                      name="party_name"
                      className={`cf-input ${errors.party_name ? 'is-invalid' : ''}`}
                      value={formData.party_name}
                      onChange={handleChange}
                      placeholder="Enter counterparty company name..."
                    />
                    <button
                      type="button"
                      className="cf-btn-text"
                      onClick={() => setPartyInputMode('SELECT')}
                    >
                      Choose from list
                    </button>
                  </div>
                )}
                {errors.party_name && <span className="cf-err-msg">{errors.party_name}</span>}
              </div>

              <div className="cf-field">
                <label htmlFor="contract_reference">Contract Reference Code <span className="cf-opt">(Optional)</span></label>
                <input
                  id="contract_reference"
                  type="text"
                  name="contract_reference"
                  className="cf-input font-mono"
                  value={formData.contract_reference}
                  onChange={handleChange}
                  placeholder="e.g. CNT-2026-MSK-01 (Auto-generated if empty)"
                />
              </div>
            </div>

            {/* Section 2: Validity Window */}
            <div className="cf-section-title">
              <Calendar size={14} className="text-blue" />
              <span>Validity & Lifecycle Schedule</span>
            </div>

            <div className="cf-grid-2">
              <div className="cf-field">
                <label htmlFor="effective_date">Effective Date <span className="cf-req">*</span></label>
                <input
                  id="effective_date"
                  type="date"
                  name="effective_date"
                  className={`cf-input ${errors.effective_date ? 'is-invalid' : ''}`}
                  value={formData.effective_date}
                  onChange={handleChange}
                />
                {errors.effective_date && <span className="cf-err-msg">{errors.effective_date}</span>}
              </div>

              <div className="cf-field">
                <label htmlFor="expiry_date">Expiry Date <span className="cf-req">*</span></label>
                <input
                  id="expiry_date"
                  type="date"
                  name="expiry_date"
                  className={`cf-input ${errors.expiry_date ? 'is-invalid' : ''}`}
                  value={formData.expiry_date}
                  onChange={handleChange}
                />
                {errors.expiry_date && <span className="cf-err-msg">{errors.expiry_date}</span>}
              </div>
            </div>

            {/* Section 3: Commercial & Mode Settings */}
            <div className="cf-section-title">
              <DollarSign size={14} className="text-blue" />
              <span>Commercial Terms & Scope</span>
            </div>

            <div className="cf-grid-3">
              <div className="cf-field">
                <label>Transport Mode</label>
                <select
                  name="transport_mode"
                  className="cf-select"
                  value={formData.transport_mode}
                  onChange={handleChange}
                >
                  {TRANSPORT_MODES.map(m => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>

              <div className="cf-field">
                <label>Currency</label>
                <select
                  name="currency"
                  className="cf-select"
                  value={formData.currency}
                  onChange={handleChange}
                >
                  {CURRENCIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div className="cf-field">
                <label>Contract Value</label>
                <input
                  type="number"
                  name="contract_value"
                  className="cf-input"
                  value={formData.contract_value}
                  onChange={handleChange}
                  placeholder="e.g. 500000"
                  min="0"
                />
              </div>
            </div>

            <div className="cf-field">
              <label>Internal Commercial Owner</label>
              <input
                type="text"
                name="owner"
                className="cf-input"
                value={formData.owner}
                onChange={handleChange}
                placeholder="Name or email of account manager"
              />
            </div>

            <div className="cf-field">
              <label>Commercial Notes & Key Terms</label>
              <textarea
                name="notes"
                className="cf-textarea"
                rows={2}
                value={formData.notes}
                onChange={handleChange}
                placeholder="Payment terms (e.g. Net 30), agreed detention free days, volume commitments, or GRI caveats..."
              />
            </div>

            {/* Section 4: Document Attachment (Optional) */}
            <div className="cf-section-title">
              <Upload size={14} className="text-blue" />
              <span>Contract Document Attachment (Optional)</span>
            </div>

            <div className="cf-upload-box" onClick={() => fileInputRef.current?.click()}>
              <input 
                type="file" 
                ref={fileInputRef} 
                style={{ display: 'none' }}
                onChange={(e) => setAttachedFile(e.target.files?.[0] || null)}
                accept=".pdf,.docx,.xlsx,.doc"
              />
              <Upload size={20} className="text-muted" />
              <div className="cf-upload-text">
                {attachedFile ? (
                  <span className="cf-file-selected">
                    Selected file: <strong>{attachedFile.name}</strong> ({Math.round(attachedFile.size / 1024)} KB)
                  </span>
                ) : (
                  <span>Click to select signed master agreement or rate annexure (PDF, DOCX)</span>
                )}
              </div>
            </div>

          </div>

          {/* Modal Footer */}
          <div className="cf-modal-footer">
            <button type="button" className="cf-btn-cancel" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="cf-btn-submit" disabled={isSubmitting} id="btn-submit-contract">
              <Save size={15} />
              <span>{isSubmitting ? 'Saving...' : (isEdit ? 'Save Changes' : 'Create Contract')}</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
