import {
  useState,
  useEffect,
} from 'react';
import {
  Building2,
  CreditCard,
  UserCheck,
  Send,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Copy,
  Check,
  Mail,
} from 'lucide-react';
import {
  sportalService,
} from '../../services/sportalService';


const STAGES = [
  { num: 1, label: 'Company', icon: Building2 },
  { num: 2, label: 'Contact & plan', icon: CreditCard },
  { num: 3, label: 'Customer admin', icon: UserCheck },
  { num: 4, label: 'Review & invite', icon: Send },
];

const EMPTY_FORM = {
  name: '',
  legal_name: '',
  company_type: 'Private Limited',
  website: '',
  address: '',
  city: '',
  state: '',
  country: 'India',
  postal_code: '',
  tax_number: '',
  registration_number: '',
  primary_email: '',
  phone_number: '',
  selected_plan: '',
  admin_first_name: '',
  admin_last_name: '',
  admin_email: '',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inputCls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white outline-none focus:border-navy-900';

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="block font-semibold text-slate-700 mb-1">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {hint && <span className="block mt-1 text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

/**
 * Onboards a freight forwarder: creates (or updates) the company in LogisticsHQ,
 * then emails its Super Admin an invitation to set a password and sign in.
 * `prefill` fills the form from a website demo request.
 */
export function CustomerOnboardingModal({ isOpen, onClose, initialOrg = null, prefill = null, onSuccess }) {
  const [currentStage, setCurrentStage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [plans, setPlans] = useState([]);
  const [targetOrg, setTargetOrg] = useState(initialOrg);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [result, setResult] = useState(null); // { org, invitation }
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentStage(1);
    setErrorMessage('');
    setResult(null);
    setCopied(false);
    setTargetOrg(initialOrg);
    const org = initialOrg || {};
    const p = prefill || {};
    setFormData({
      ...EMPTY_FORM,
      name: org.name || p.company_name || '',
      legal_name: org.legal_name || '',
      company_type: org.company_type || EMPTY_FORM.company_type,
      website: org.website || '',
      address: org.address || '',
      city: org.city || p.city || '',
      state: org.state || '',
      country: org.country || p.country || EMPTY_FORM.country,
      postal_code: org.postal_code || '',
      tax_number: org.tax_number || '',
      registration_number: org.registration_number || '',
      primary_email: org.primary_email || p.email || '',
      phone_number: org.phone_number || p.phone || '',
      admin_first_name: p.first_name || '',
      admin_last_name: p.last_name || '',
      admin_email: p.email || org.primary_email || '',
    });
    sportalService
      .getSubscriptionPlans()
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.plans || res?.data?.plans || [];
        const active = list.filter((pl) => pl.is_active !== false);
        setPlans(active);
        setFormData((prev) => ({ ...prev, selected_plan: prev.selected_plan || active[0]?.name || '' }));
      })
      .catch(() => setPlans([]));
  }, [isOpen, initialOrg, prefill]);

  if (!isOpen) return null;

  const isExisting = Boolean(targetOrg?.id);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMessage) setErrorMessage('');
  };

  // What is missing before a stage can be left; '' when it is complete.
  const stageProblem = (stage) => {
    if (stage === 1 && !formData.name.trim()) return 'Enter the company name.';
    if (stage === 2) {
      if (!EMAIL_RE.test(formData.primary_email.trim())) return 'Enter a valid company email.';
      if (!isExisting && !formData.selected_plan) return 'Choose a plan.';
    }
    if (stage === 3) {
      if (!formData.admin_first_name.trim()) return "Enter the admin's first name.";
      if (!EMAIL_RE.test(formData.admin_email.trim())) return "Enter the admin's email. The invitation goes there.";
    }
    return '';
  };

  const goTo = (stage) => {
    for (let s = 1; s < stage; s += 1) {
      const problem = stageProblem(s);
      if (problem) {
        setCurrentStage(s);
        setErrorMessage(problem);
        return;
      }
    }
    if (stage === 3 && !formData.admin_email) {
      setFormData((prev) => ({ ...prev, admin_email: prev.primary_email }));
    }
    setErrorMessage('');
    setCurrentStage(stage);
  };

  const orgPayload = () => ({
    name: formData.name.trim(),
    legal_name: formData.legal_name.trim(),
    company_type: formData.company_type,
    website: formData.website.trim(),
    address: formData.address.trim(),
    city: formData.city.trim(),
    state: formData.state.trim(),
    country: formData.country.trim(),
    postal_code: formData.postal_code.trim(),
    tax_number: formData.tax_number.trim(),
    registration_number: formData.registration_number.trim(),
    primary_email: formData.primary_email.trim(),
    phone_number: formData.phone_number.trim(),
  });

  const handleSubmit = async () => {
    for (let s = 1; s <= 3; s += 1) {
      const problem = stageProblem(s);
      if (problem) {
        setCurrentStage(s);
        setErrorMessage(problem);
        return;
      }
    }
    setSubmitting(true);
    setErrorMessage('');
    let org = targetOrg;
    try {
      if (org?.id) {
        await sportalService.updateOrganization(org.id, orgPayload());
      } else {
        const created = await sportalService.createOrganization({ ...orgPayload(), initial_plan: formData.selected_plan });
        org = created?.organization || created;
        setTargetOrg(org); // a retry after a failed invite updates this company instead of creating another
      }
    } catch (err) {
      setErrorMessage(`The company was not saved: ${err.message}`);
      setSubmitting(false);
      return;
    }
    try {
      const invitation = await sportalService.inviteCustomerUser(org.id, {
        email: formData.admin_email.trim(),
        first_name: formData.admin_first_name.trim(),
        last_name: formData.admin_last_name.trim(),
        role_name: 'SUPER_ADMIN',
      });
      setResult({ org, invitation });
      onSuccess?.(org);
    } catch (err) {
      setErrorMessage(`The company is saved, but the invitation failed: ${err.message}. Fix it and click Send invitation again.`);
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(result.invitation.activation_link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage('Could not copy. Select the link and copy it by hand.');
    }
  };

  const orgCode = (o) => `ORG-${String(o.id).padStart(4, '0')}`;
  const planName = formData.selected_plan;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="relative w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-slate-200 my-6 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50/90">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
              <Building2 className="h-5 w-5 text-sky-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="onboarding-title" className="text-base font-bold text-slate-900 tracking-tight">
                  {isExisting ? `Onboard ${targetOrg.name}` : 'Onboard a new customer'}
                </h2>
                {isExisting && (
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">{orgCode(targetOrg)}</span>
                )}
              </div>
              <p className="text-xs text-slate-500">Add the forwarder's company, then email their admin an invitation to LogisticsHQ.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-200">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper */}
        {!result && (
          <div className="border-b border-slate-200 bg-white px-6 py-3 overflow-x-auto">
            <ol className="flex items-center gap-2 min-w-max">
              {STAGES.map((s) => {
                const isCurrent = currentStage === s.num;
                const isPast = currentStage > s.num;
                return (
                  <li key={s.num}>
                    <button
                      type="button"
                      onClick={() => goTo(s.num)}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        isCurrent
                          ? 'bg-navy-900 text-white'
                          : isPast
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-bold ${isCurrent ? 'bg-sky-400 text-navy-950' : isPast ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {isPast ? <Check className="w-3 h-3 stroke-[3]" /> : s.num}
                      </span>
                      <span>{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="mx-6 mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="p-6 overflow-y-auto flex-1 space-y-5 text-slate-800 text-xs">
          {/* RESULT */}
          {result && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-900 text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>{result.org.name} is set up as {orgCode(result.org)}</span>
                </div>
                <p className="text-emerald-800">
                  Invitation for <strong>{result.invitation.email}</strong> as Super Admin. The link works until{' '}
                  {new Date(result.invitation.expires_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.
                </p>
              </div>

              {result.invitation.email_sent ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-900">
                  <Mail className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>The invitation email was sent from LogisticsHQ. They click the link, set a password and sign in.</span>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>The email was not sent</strong>
                    {result.invitation.email_error ? ` (${result.invitation.email_error})` : ''}. Copy the link below and send it to them yourself.
                  </span>
                </div>
              )}

              {result.invitation.activation_link && (
                <Field label="Invitation link">
                  <div className="flex gap-2">
                    <input readOnly value={result.invitation.activation_link} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono bg-slate-50`} />
                    <button type="button" onClick={copyLink} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold hover:bg-slate-100">
                      {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </Field>
              )}
            </div>
          )}

          {/* STEP 1: COMPANY */}
          {!result && currentStage === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Company name" required>
                <input name="name" value={formData.name} onChange={handleChange} placeholder="e.g. Apex Freight" className={inputCls} autoFocus />
              </Field>
              <Field label="Legal name" hint="As on the GST certificate. Left blank, the company name is used.">
                <input name="legal_name" value={formData.legal_name} onChange={handleChange} placeholder="e.g. Apex Freight Pvt Ltd" className={inputCls} />
              </Field>
              <Field label="Company type">
                <select name="company_type" value={formData.company_type} onChange={handleChange} className={inputCls}>
                  <option value="Private Limited">Private Limited</option>
                  <option value="Public Limited">Public Limited</option>
                  <option value="LLP">LLP / Partnership</option>
                  <option value="Sole Proprietorship">Sole Proprietorship</option>
                </select>
              </Field>
              <Field label="Website">
                <input type="url" name="website" value={formData.website} onChange={handleChange} placeholder="https://" className={inputCls} />
              </Field>
              <Field label="GSTIN" hint="Printed on their quotes and invoices.">
                <input name="tax_number" value={formData.tax_number} onChange={handleChange} className={`${inputCls} uppercase font-mono`} />
              </Field>
              <Field label="Company registration no. (CIN)">
                <input name="registration_number" value={formData.registration_number} onChange={handleChange} className={`${inputCls} font-mono`} />
              </Field>
              <div className="md:col-span-2">
                <Field label="Address">
                  <input name="address" value={formData.address} onChange={handleChange} className={inputCls} />
                </Field>
              </div>
              <Field label="City">
                <input name="city" value={formData.city} onChange={handleChange} className={inputCls} />
              </Field>
              <Field label="State">
                <input name="state" value={formData.state} onChange={handleChange} className={inputCls} />
              </Field>
              <Field label="Country">
                <input name="country" value={formData.country} onChange={handleChange} className={inputCls} />
              </Field>
              <Field label="PIN code">
                <input name="postal_code" value={formData.postal_code} onChange={handleChange} className={inputCls} />
              </Field>
            </div>
          )}

          {/* STEP 2: CONTACT & PLAN */}
          {!result && currentStage === 2 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Company email" required hint="Their main business email, for billing and notices.">
                  <input type="email" name="primary_email" value={formData.primary_email} onChange={handleChange} placeholder="ops@company.com" className={inputCls} />
                </Field>
                <Field label="Phone">
                  <input type="tel" name="phone_number" value={formData.phone_number} onChange={handleChange} placeholder="+91" className={inputCls} />
                </Field>
              </div>
              {isExisting ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600">This company already has a plan. Change it on the Subscriptions page.</p>
              ) : (
                <div>
                  <span className="block font-semibold text-slate-700 mb-2">Plan<span className="text-red-600"> *</span></span>
                  {plans.length === 0 ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">No plans could be loaded. Check that the server is running, then reopen this form.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label="Plan">
                      {plans.map((p) => {
                        const selected = formData.selected_plan === p.name;
                        const price = p.price_monthly ?? p.monthly_price ?? p.price;
                        return (
                          <button
                            type="button"
                            key={p.id}
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setFormData((prev) => ({ ...prev, selected_plan: p.name }))}
                            className={`text-left rounded-xl border p-4 transition-colors ${selected ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-600' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900 text-sm">{p.name}</span>
                              {price != null && <span className="font-bold text-slate-900">${Number(price).toLocaleString()}/mo</span>}
                            </div>
                            {p.description && <p className="mt-1 text-[11px] text-slate-500">{p.description}</p>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] text-slate-500">The plan starts today and runs month to month. Billing is managed on the Subscriptions page.</p>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: CUSTOMER ADMIN */}
          {!result && currentStage === 3 && (
            <div className="space-y-4">
              <p className="text-slate-600">
                The person who runs LogisticsHQ for this company, usually the owner or CEO. They become its <strong>Super Admin</strong> and can add their own team afterwards.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="First name" required>
                  <input name="admin_first_name" value={formData.admin_first_name} onChange={handleChange} className={inputCls} autoFocus />
                </Field>
                <Field label="Last name">
                  <input name="admin_last_name" value={formData.admin_last_name} onChange={handleChange} className={inputCls} />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Email" required hint="The invitation is sent here, and it becomes their login. Use their work email.">
                    <input type="email" name="admin_email" value={formData.admin_email} onChange={handleChange} placeholder="name@company.com" className={inputCls} />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: REVIEW */}
          {!result && currentStage === 4 && (
            <div className="space-y-4">
              <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {[
                  ['Company', `${formData.name}${formData.legal_name ? ` (${formData.legal_name})` : ''}`],
                  ['GSTIN', formData.tax_number || 'Not given'],
                  ['Address', [formData.address, formData.city, formData.state, formData.country].filter(Boolean).join(', ') || 'Not given'],
                  ['Company email', formData.primary_email],
                  ['Plan', isExisting ? 'Unchanged' : planName],
                  ['Super Admin', `${formData.admin_first_name} ${formData.admin_last_name}`.trim() + ` · ${formData.admin_email}`],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-3 gap-3 px-4 py-2.5">
                    <dt className="font-semibold text-slate-600">{k}</dt>
                    <dd className="col-span-2 text-slate-900 break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-900 space-y-1.5">
                <p className="font-bold">When you click Send invitation:</p>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>{isExisting ? 'The company details are updated.' : `The company is created on the ${planName} plan, with the standard roles (Super Admin, Sales, Pricing, Operations, Finance, Documentation, HR).`}</li>
                  <li>{formData.admin_email} gets an email from LogisticsHQ with a link that works for 7 days.</li>
                  <li>They set their name and password, and land in their own, empty LogisticsHQ dashboard.</li>
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4 bg-slate-50">
          {result ? (
            <>
              <span />
              <button type="button" onClick={onClose} className="px-5 py-2 rounded-lg bg-navy-900 text-xs font-bold text-white hover:bg-navy-800">Done</button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={currentStage === 1 || submitting}
                onClick={() => goTo(currentStage - 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <span className="text-xs font-semibold text-slate-500">Step {currentStage} of {STAGES.length}</span>
              {currentStage < STAGES.length ? (
                <button type="button" onClick={() => goTo(currentStage + 1)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-xs font-bold text-white hover:bg-navy-800">
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{submitting ? 'Sending…' : 'Send invitation'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
