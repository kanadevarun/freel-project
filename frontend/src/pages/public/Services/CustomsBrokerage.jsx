import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calculator, FileCheck2, FolderOpen, Handshake, Hash, ScrollText } from 'lucide-react';
import UseCases from '../product/UseCases';

/* ─── Scroll Reveal Hook ─── */
function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('opacity-100', 'translate-y-0');
          el.classList.remove('opacity-0', 'translate-y-8');
          obs.unobserve(el);
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -50px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return ref;
}

function Reveal({ children, className = '', delay = '' }) {
  const ref = useReveal();
  return (
    <div ref={ref} className={`transition-all duration-1000 opacity-0 translate-y-8 ${delay} ${className}`}>
      {children}
    </div>
  );
}

const chaStats = [
  { value: 'Docs', label: 'Kept with the job', desc: 'Bills of entry, shipping bills, invoices and certificates on the shipment' },
  { value: 'Checked', label: 'Approve or reject', desc: 'Every document approved or rejected with a reason' },
  { value: 'HSN', label: 'Codes to hand', desc: 'Free HSN reference for quotes and shipments' },
  { value: 'Duty', label: 'Estimate first', desc: 'Free duty calculator before you quote' },
];

const customsCapabilities = [
  { icon: FolderOpen, title: 'Customs documents on the job', desc: 'Upload bills of entry, shipping bills, invoices, packing lists and certificates to the shipment they belong to.', color: 'from-amber-400 to-amber-600' },
  { icon: FileCheck2, title: 'Document checks', desc: 'Approve or reject each document with a reason, so nothing goes to your broker or to customs unchecked.', color: 'from-blue-400 to-blue-600' },
  { icon: Hash, title: 'HSN codes to hand', desc: 'Look up HS headings in the free HSN reference and keep the code with the quote and the shipment.', color: 'from-purple-400 to-purple-600' },
  { icon: Calculator, title: 'Duty before you quote', desc: 'Estimate BCD, SWS and IGST with the free duty calculator, then add the costs to the quote as charges.', color: 'from-teal-400 to-teal-600' },
  { icon: AlertTriangle, title: 'Holds flagged', desc: 'A customs hold or examination is raised as a problem on the shipment and stays on the dashboard until it is resolved.', color: 'from-green-400 to-green-600' },
  { icon: Handshake, title: 'Works with your CHA', desc: 'LogisticsHQ does not file with ICEGATE. Your customs broker files; your team keeps the job, documents and costs together.', color: 'from-indigo-400 to-indigo-600' },
];

const calculatorCommodities = [
  {
    name: 'Lithium-Ion Battery Cells',
    hsn: '8507.60.00',
    bcd: 10,  // Basic Customs Duty %
    sws: 10,  // Social Welfare Surcharge (10% of BCD)
    igst: 18, // Integrated GST %
    incentive: 'Example rates',
  },
  {
    name: 'Active Pharmaceutical Ingredients (APIs)',
    hsn: '2933.39.19',
    bcd: 7.5,
    sws: 10,
    igst: 18,
    incentive: 'Example rates',
  },
  {
    name: 'Crystalline Solar PV Modules',
    hsn: '8541.43.00',
    bcd: 40,
    sws: 10,
    igst: 18,
    incentive: 'Example rates',
  },
];

const CUSTOMS_USE_CASES = [
  { who: 'Documentation', title: 'A certificate with the wrong consignee', moment: 'The certificate of origin arrives with a consignee that does not match the invoice.', steps: ['Reject the document with the reason', 'The problem shows on the shipment', 'The corrected copy replaces it'], outcome: 'The mistake is caught before your broker files.' },
  { who: 'Pricing', title: 'Duty in the quote, not after it', moment: 'An importer wants a door-delivered price for lithium cells.', steps: ['Estimate BCD, SWS and IGST with the duty calculator', 'Check the current rate for the HSN code', 'Add the estimate to the quote as charges'], outcome: 'The customer sees the landed cost up front.' },
  { who: 'Operations', title: 'Cargo held for examination', moment: 'Customs selects the container for examination at Nhava Sheva.', steps: ['Raise the hold as a problem on the shipment', 'It stays on the dashboard until resolved', 'Notes and documents kept with it'], outcome: 'Everyone knows why the cargo is waiting.' },
];

export default function CustomsBrokerage() {
  const [commodityIdx, setCommodityIdx] = useState(0);
  const [assessableValue, setAssessableValue] = useState(1000000); // 10 Lakhs default

  const current = calculatorCommodities[commodityIdx];
  
  // Calculations
  const bcdAmount = (assessableValue * current.bcd) / 100;
  const swsAmount = (bcdAmount * current.sws) / 100;
  const subtotalForIgst = assessableValue + bcdAmount + swsAmount;
  const igstAmount = (subtotalForIgst * current.igst) / 100;
  const totalDuties = bcdAmount + swsAmount + igstAmount;
  const totalLandedCost = assessableValue + totalDuties;

  return (
    <div className="bg-white min-h-screen overflow-hidden">
      {/* ═══ HERO ═══ */}
      <section className="relative pt-32 pb-32 lg:pt-48 lg:pb-48 bg-gradient-to-br from-indigo-50/20 via-slate-50 to-teal-50/20 text-slate-900 overflow-hidden">
        {/* Port Operations Watermark Background */}
        <div className="absolute inset-0 z-0">
          <img
            src="/assets/port_operations.png"
            alt="Port Customs Operations Terminal"
            className="w-full h-full object-cover object-center opacity-[0.12] scale-105 mix-blend-multiply"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/40 to-slate-50/80"></div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-7xl h-full pointer-events-none opacity-40">
            <div className="absolute -top-[10%] right-[-5%] w-[450px] h-[450px] rounded-full bg-brand-indigo/10 blur-3xl"></div>
            <div className="absolute bottom-[-10%] left-[-5%] w-[550px] h-[550px] rounded-full bg-brand-teal/10 blur-3xl"></div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <Reveal>
              <div>
                <div className="inline-flex items-center justify-center px-4 py-1.5 mb-6 text-xs font-bold text-brand-indigo bg-brand-indigo/10 rounded-full border border-brand-indigo/20 tracking-widest uppercase">
                  <ScrollText size={14} className="mr-2" aria-hidden="true" /> Customs in LogisticsHQ
                </div>
                <h1 className="text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight mb-6 leading-tight text-slate-900">
                  Customs Work, <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-indigo to-brand-teal">
                    Kept With The Job
                  </span>
                </h1>
                <p className="text-xl text-slate-600 max-w-2xl font-light leading-relaxed mb-10">
                  LogisticsHQ keeps customs documents, HSN codes, duty estimates and holds on the shipment they belong to, so your team and your customs broker work from the same record.
                </p>

                <div className="flex flex-wrap gap-4">
                  <Link
                    to="/demo"
                    className="px-8 py-4 bg-brand-indigo hover:bg-indigo-700 text-white font-bold rounded-full transition-colors shadow-[0_0_20px_rgba(90,79,207,0.3)]"
                  >
                    Book a demo
                  </Link>
                  <a
                    href="#duty-calculator-demo"
                    className="px-8 py-4 bg-white/80 border border-slate-200 text-slate-700 font-bold rounded-full hover:bg-slate-100 hover:border-slate-300 transition-colors shadow-sm backdrop-blur-md"
                  >
                    Estimate duty
                  </a>
                </div>
              </div>
            </Reveal>

            {/* Visual Hero Element - a shipment's customs documents (sample data) */}
            <Reveal delay="delay-200">
              <div className="relative bg-white/80 rounded-3xl border border-slate-200/80 backdrop-blur-md p-6 shadow-2xl overflow-hidden">
                <div className="absolute -top-32 -right-32 w-64 h-64 bg-brand-teal/10 rounded-full blur-[80px]"></div>
                <div className="flex justify-between items-center relative z-10 mb-5">
                  <div>
                    <div className="text-sm text-slate-500 mb-1">Shipment documents</div>
                    <div className="text-slate-800 font-bold text-xl">Nhava Sheva → Jebel Ali</div>
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">1 problem</span>
                </div>
                <div className="relative z-10 space-y-3">
                  <div className="flex items-center justify-between gap-3 bg-slate-50/80 border border-slate-100 rounded-xl px-4 py-3">
                    <span className="font-semibold text-slate-800 text-sm">Commercial invoice</span>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full border bg-green-50 text-green-700 border-green-200">✓ Approved</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 bg-slate-50/80 border border-slate-100 rounded-xl px-4 py-3">
                    <span className="font-semibold text-slate-800 text-sm">Packing list</span>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full border bg-green-50 text-green-700 border-green-200">✓ Approved</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 bg-slate-50/80 border border-slate-100 rounded-xl px-4 py-3">
                    <span className="font-semibold text-slate-800 text-sm">Bill of entry</span>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full border bg-amber-50 text-amber-700 border-amber-200">Waiting for broker</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 bg-slate-50/80 border border-slate-100 rounded-xl px-4 py-3">
                    <span className="font-semibold text-slate-800 text-sm">Certificate of origin</span>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full border bg-red-50 text-red-700 border-red-200">✗ Rejected: wrong consignee</span>
                  </div>
                </div>
                <div className="relative z-10 mt-5 flex justify-between text-xs text-slate-400">
                  <span>HSN 8507.60 on the quote</span>
                  <span>Sample data</span>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ═══ STATS BAR (Floating) ═══ */}
      <Reveal>
        <section className="max-w-6xl mx-auto px-4 sm:px-6 relative z-20 -mt-10">
          <div className="bg-white rounded-[2rem] p-8 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.06)] border border-slate-100 grid grid-cols-2 md:grid-cols-4 gap-6 divide-x-0 md:divide-x divide-slate-100">
            {chaStats.map((s, i) => (
              <div key={i} className="text-center group">
                <div className="text-3xl md:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-br from-brand-indigo to-brand-teal mb-2 group-hover:scale-105 transition-transform">
                  {s.value}
                </div>
                <div className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-1">{s.label}</div>
                <div className="text-xs text-slate-400 px-2">{s.desc}</div>
              </div>
            ))}
          </div>
        </section>
      </Reveal>

      {/* ═══ CUSTOMS CAPABILITIES GRID ═══ */}
      <section className="py-32 bg-white relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-20">
            <span className="text-brand-indigo font-bold tracking-widest uppercase text-sm mb-3 block">
              Customs in LogisticsHQ
            </span>
            <h2 className="text-4xl md:text-5xl font-extrabold text-brand-navy mb-4 leading-tight">
              Everything Customs Needs, On The Shipment
            </h2>
            <p className="text-slate-500 text-lg max-w-2xl mx-auto">
              Documents, checks, HSN codes, duty estimates and holds, in the same record as the quote, the booking and the invoice.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {customsCapabilities.map((v, i) => (
              <Reveal key={i} delay={`delay-${(i % 3) * 100}`}>
                <div className="bg-slate-50/50 rounded-[2rem] p-8 border border-slate-200/60 hover:border-brand-indigo/60 hover:shadow-2xl hover:bg-white transition-all group h-full flex flex-col justify-between">
                  <div>
                    <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${v.color} flex items-center justify-center text-white shadow-lg mb-6 group-hover:scale-110 transition-transform`}>
                      <v.icon size={26} strokeWidth={2} aria-hidden="true" />
                    </div>
                    <h3 className="text-xl font-bold text-slate-800 mb-3 group-hover:text-brand-indigo transition-colors">
                      {v.title}
                    </h3>
                    <p className="text-slate-500 text-sm leading-relaxed mb-6">{v.desc}</p>
                  </div>
                  <Link to="/services/shipments" className="inline-flex items-center text-xs font-bold text-brand-indigo group-hover:translate-x-1.5 transition-transform">
                    See it on the shipment <span className="ml-1" aria-hidden="true">→</span>
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ INTERACTIVE LIVE DUTY & LANDED COST CALCULATOR WIDGET ═══ */}
      <section id="duty-calculator-demo" className="py-32 bg-brand-navy text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxwYXRoIGQ9Ik0zNiAzNHYtNGgtdjRoLTR2NGgtdjRoNHY0aDR2LTRoNHptMC0xMnYtNGgtdjRoLTR2NGgtdjRoNHY0aDR2LTRoNHptLTExIDEwaC00djRoLTR2LTRoLTR2LTRoNHYtNGg0djRoNHY0em0tMTEgMTBoLTR2NGgtdjRoLTR2LTRoNHYtNGg0djRoNHY0em0xMSAwaC00djRoLTR2LTRoLTR2LTRoNHYtNGg0djRoNHY0em0xMSAwaC00djRoLTR2LTRoLTR2LTRoNHYtNGg0djRoNHY0eiIgZmlsbD0iI2ZmZmZmZiIgZmlsbC1vcGFjaXR5PSIwLjAyIi8+PC9nPjwvc3ZnPg==')] opacity-50 z-0"></div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            
            <Reveal>
              <div>
                <span className="text-brand-teal font-bold tracking-widest uppercase text-sm mb-3 block">
                  Landed Cost Simulator
                </span>
                <h2 className="text-4xl md:text-5xl font-extrabold mb-6">Interactive Duty Calculator</h2>
                <p className="text-slate-300 text-lg mb-8 leading-relaxed">
                  Indian customs duty is built in layers (Basic Duty, SWS, IGST). Pick an example and move the CIF value to see how it adds up. The rates here are examples: check the current tariff for your HSN code, or use the full duty calculator.
                </p>

                {/* Commodity Selection Buttons */}
                <div className="space-y-4 mb-8">
                  {calculatorCommodities.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCommodityIdx(idx)}
                      className={`w-full text-left p-5 rounded-2xl border transition-all ${
                        commodityIdx === idx
                          ? 'bg-white/10 border-brand-teal shadow-[0_0_15px_rgba(0,191,165,0.2)]'
                          : 'bg-transparent border-white/10 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-white text-md">{item.name}</span>
                        <span className="text-xs font-mono bg-white/10 text-brand-teal px-2.5 py-1 rounded-full">
                          HSN {item.hsn}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-2 font-mono">
                        Basic Duty: {item.bcd}% • IGST: {item.igst}% • {item.incentive}
                      </div>
                    </button>
                  ))}
                </div>

                {/* CIF / Assessable Value Slider */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <div className="flex justify-between text-xs font-bold font-mono text-slate-300 mb-3">
                    <span>ASSESSABLE CIF VALUE (INR)</span>
                    <span className="text-brand-teal text-sm">₹{assessableValue.toLocaleString('en-IN')}</span>
                  </div>
                  <input
                    type="range"
                    min="100000"
                    max="10000000"
                    step="100000"
                    value={assessableValue}
                    onChange={(e) => setAssessableValue(Number(e.target.value))}
                    className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-brand-teal"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-2">
                    <span>₹1 Lakh</span>
                    <span>₹50 Lakhs</span>
                    <span>₹1 Crore</span>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Simulated Duty Assessment Receipt Sheet */}
            <Reveal delay="delay-200">
              <div className="bg-white rounded-[2.5rem] p-8 text-slate-800 shadow-2xl border border-slate-200 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-brand-indigo/5 rounded-full blur-3xl pointer-events-none"></div>

                <div className="relative z-10">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-4 mb-6">
                    <div>
                      <div className="font-mono text-slate-400 text-xs uppercase">Duty estimate (example rates)</div>
                      <div className="text-slate-800 font-bold text-lg">Example duty estimate</div>
                    </div>
                    <div className="text-xs bg-slate-100 text-brand-indigo px-3 py-1.5 rounded-full font-bold uppercase tracking-wide">
                      Estimate
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex justify-between text-sm text-slate-500 font-mono">
                      <span>Commodity Profile:</span>
                      <span className="text-slate-800 font-bold text-right max-w-[200px] truncate">{current.name}</span>
                    </div>
                    <div className="flex justify-between text-sm text-slate-500 font-mono border-b border-slate-100 pb-2">
                      <span>HS Tariff Code:</span>
                      <span className="text-slate-800 font-bold font-mono">{current.hsn}</span>
                    </div>

                    <div className="flex justify-between text-sm text-slate-600 font-medium mt-4">
                      <span>Assessable CIF Value (A)</span>
                      <span className="font-mono">₹{assessableValue.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="flex justify-between text-sm text-slate-600">
                      <span>Basic Customs Duty (B) <span className="text-slate-400 font-mono">[{current.bcd}%]</span></span>
                      <span className="font-mono text-slate-800">₹{bcdAmount.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="flex justify-between text-sm text-slate-600">
                      <span>Social Welfare Surcharge (C) <span className="text-slate-400 font-mono">[10% of BCD]</span></span>
                      <span className="font-mono text-slate-800">₹{swsAmount.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="flex justify-between text-sm text-slate-600">
                      <span>Integrated GST (D) <span className="text-slate-400 font-mono">[{current.igst}% of A+B+C]</span></span>
                      <span className="font-mono text-slate-800">₹{igstAmount.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="border-t border-slate-200/80 pt-4 mt-6">
                      <div className="flex justify-between text-sm font-bold text-slate-800 uppercase">
                        <span>Total Customs Duties</span>
                        <span className="text-brand-indigo font-mono">₹{totalDuties.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between text-xs text-slate-400 font-mono mt-1">
                        <span>Landed Cost overhead</span>
                        <span>+ {((totalDuties / assessableValue) * 100).toFixed(1)}%</span>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 mt-6 flex justify-between items-center">
                      <div>
                        <div className="text-xs text-slate-500 font-bold uppercase tracking-wider">Estimated Landed Cost</div>
                        <div className="text-[10px] text-slate-400 font-mono">CIF Value + Total Duties</div>
                      </div>
                      <div className="text-2xl font-black text-brand-navy font-mono">
                        ₹{totalLandedCost.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex gap-3">
                    <Link
                      to="/reference/hsn-codes"
                      className="flex-1 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all font-mono text-center"
                    >
                      Look up HSN codes
                    </Link>
                    <Link
                      to="/tools/duty-calculator"
                      className="flex-1 py-3.5 bg-brand-indigo text-white text-xs font-bold rounded-xl hover:bg-indigo-700 transition-all font-mono text-center flex items-center justify-center"
                    >
                      Full duty calculator →
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ═══ USE CASES ═══ */}
      <div className="prd-page prd-c-indigo">
        <UseCases cases={CUSTOMS_USE_CASES} title="Customs moments, handled" subtitle="What customs work looks like when the documents, checks and holds live on the shipment." />
      </div>

      {/* ═══ CTA SECTION ═══ */}
      <section className="py-24 bg-white text-center">
        <Reveal>
          <div className="max-w-3xl mx-auto px-4">
            <h2 className="text-4xl md:text-5xl font-black text-brand-navy mb-6">Bring Customs Into The Same Workspace</h2>
            <p className="text-lg text-slate-600 mb-10">
              Keep customs documents, duty estimates and holds with your quotes, bookings and invoices. Book a demo and we will show you how.
            </p>
            <Link
              to="/demo"
              className="inline-flex items-center gap-2 px-10 py-5 bg-gradient-to-r from-brand-indigo to-indigo-700 text-white font-bold text-lg rounded-full hover:shadow-[0_10px_30px_rgba(90,79,207,0.3)] transition-all hover:-translate-y-1"
            >
              Book a demo <span>→</span>
            </Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
