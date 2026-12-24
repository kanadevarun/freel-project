import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, ClipboardList, Clock, Construction, MapPin, Package, Snowflake, Truck } from 'lucide-react';

/* ─── Scroll Reveal ─── */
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



const vehicleTypes = [
  { icon: Truck, title: 'Full Truck Load (FTL)', desc: 'A dedicated truck for one customer\'s cargo. Keep the truck, route, documents and costs on the shipment.', color: 'from-amber-400 to-amber-600' },
  { icon: Package, title: 'Part Load (LTL)', desc: 'Shared truck space for smaller loads. Record each consignment on its own shipment, with its own charges.', color: 'from-blue-400 to-blue-600' },
  { icon: Construction, title: 'ODC & Heavy Haulage', desc: 'Oversized cargo with permits and route surveys. Keep the paperwork with the job so nothing is missed.', color: 'from-purple-400 to-purple-600' },
  { icon: Anchor, title: 'Port Shuttles', desc: 'Truck legs to and from the port, on the same shipment as the ocean booking, so the whole move is in one record.', color: 'from-red-400 to-red-600' },
  { icon: Snowflake, title: 'Cold Chain / Reefer', desc: 'Temperature-controlled moves for pharma and perishables. Note the set temperature and keep the logs as documents.', color: 'from-teal-400 to-teal-600' },
  { icon: ClipboardList, title: 'Documents on the job', desc: 'Upload lorry receipts, e-way bills and proof of delivery to the shipment, and approve or reject each one.', color: 'from-indigo-400 to-indigo-600' },
];

const topLanes = [
  { from: 'Delhi NCR', to: 'Mumbai (JNPT)', dist: '1,400 km', time: '24-28 hrs', rate: 'Port lane' },
  { from: 'Mumbai', to: 'Bengaluru', dist: '980 km', time: '18-22 hrs', rate: 'Metro to metro' },
  { from: 'Delhi', to: 'Kolkata', dist: '1,500 km', time: '28-32 hrs', rate: 'Eastern corridor' },
  { from: 'Chennai', to: 'Hyderabad', dist: '630 km', time: '12-14 hrs', rate: 'Southern lane' },
  { from: 'Pune', to: 'JNPT Port', dist: '160 km', time: '4-5 hrs', rate: 'Port shuttle' },
  { from: 'Ahmedabad', to: 'Delhi', dist: '940 km', time: '16-20 hrs', rate: 'Industrial lane' },
];

import CinematicShipmentJourney from './CinematicShipmentJourney';
import JourneyBridge from './JourneyBridge';
import IndustriesWeMove from './IndustriesWeMove';
import WhyChooseFreel from './WhyChooseFreel';
import RoadFreightCTA from './RoadFreightCTA';
import './RoadTransport.css';

/* ═══════════════════════════════════════════ */
/*           ROAD TRANSPORT PAGE              */
/* ═══════════════════════════════════════════ */
export default function RoadTransport() {

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('rt-in-view');
        }
      });
    }, { threshold: 0.15 });

    const elements = document.querySelectorAll('.rt-reveal');
    elements.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, []);

  return (
    <div>
      {/* ═══ CINEMATIC HERO — 100vh ═══ */}
      <section className="rt-hero rt-reveal" id="rt-hero">

        {/* Background Video */}
        <video
          className="rt-hero__video rt-anim-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
        >
          <source
            src="/videos/road-freight/Convoy_of_trucks_moving_highway_202606071649.mp4"
            type="video/mp4"
          />
        </video>

        {/* Cinematic Overlay */}
        <div className="rt-hero__overlay" />

        {/* Floating Caption (Replacing huge glass stats) */}
        <div className="rt-caption">
          <div className="rt-caption__dot"></div>
          TRUCK LEGS ON THE SAME SHIPMENT
        </div>

        {/* ─── Content ─── */}
        <div className="rt-hero__content">

          {/* Eyebrow Badge */}
          <div className="rt-badge rt-anim-badge">
            <Truck className="rt-badge__icon" size={14} aria-hidden="true" />
            ROAD TRANSPORT IN LOGISTICSHQ
          </div>

          {/* Main Headline */}
          <h1 className="rt-headline rt-anim-headline">
            <span className="rt-headline__line">Road Freight.</span>
          </h1>

          {/* Sub-headline */}
          <p className="rt-headline--sub rt-anim-headline">
            Every Truck Leg,<br />
            On The Same Job.
          </p>

          {/* Subtext */}
          <p className="rt-subtext rt-anim-subtext">
            From the factory gate to the port and on to the customer, keep road legs,
            FTL and part loads on the same shipment as the main job, with documents,
            costs and invoices in one record.
          </p>

          {/* CTAs */}
          <div className="rt-ctas rt-anim-ctas">
            <Link to="/demo" className="rt-btn-primary">
              Book a demo
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </Link>
            <Link to="/services/shipments" className="rt-btn-secondary">
              Shipments &amp; tracking
            </Link>
          </div>

        </div>

        {/* Scroll Indicator */}
        <div className="rt-scroll-indicator">
          SCROLL
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <polyline points="19 12 12 19 5 12" />
          </svg>
        </div>
      </section>

      {/* ═══ NARRATIVE BRIDGE ═══ */}
      <JourneyBridge />

      {/* ═══ THE NATION IN MOTION (SCROLL EXPERIENCE) ═══ */}
      <CinematicShipmentJourney />

      {/* ═══ INDUSTRIES WE MOVE ═══ */}
      <IndustriesWeMove />

      {/* ═══ WHY CHOOSE FREEL ═══ */}
      <WhyChooseFreel />

      {/* ═══ VEHICLE TYPES ═══ */}
      <section className="py-32 bg-white relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-20">
            <span className="text-amber-500 font-bold tracking-widest uppercase text-sm mb-3 block">
              Every Kind Of Road Job
            </span>
            <h2 className="text-4xl md:text-5xl font-extrabold text-brand-navy mb-4 leading-tight">
              Run Any Kind Of Road Job
            </h2>
            <p className="text-slate-500 text-lg max-w-2xl mx-auto">
              Whoever owns the trucks, your team keeps each road job's documents, costs and milestones in LogisticsHQ.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {vehicleTypes.map((v, i) => (
              <Reveal key={i} delay={`delay-${(i % 3) * 100}`}>
                <div className="bg-slate-50/50 rounded-[2rem] p-8 border border-slate-200/60 hover:border-amber-300 hover:shadow-2xl hover:bg-white transition-all group h-full flex flex-col justify-between">
                  <div>
                    <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${v.color} flex items-center justify-center text-white shadow-lg mb-6 group-hover:scale-110 transition-transform`}>
                      <v.icon size={26} aria-hidden="true" />
                    </div>
                    <h3 className="text-xl font-bold text-slate-800 mb-3 group-hover:text-amber-500 transition-colors">
                      {v.title}
                    </h3>
                    <p className="text-slate-500 text-sm leading-relaxed mb-6">{v.desc}</p>
                  </div>
                  <div className="inline-flex items-center text-xs font-bold text-brand-indigo group-hover:translate-x-1.5 transition-transform cursor-pointer">
                    In LogisticsHQ <span className="ml-1">→</span>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>



      {/* ═══ TOP LANES ═══ */}
      <section className="py-32 bg-slate-50 border-t border-slate-200/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row justify-between items-end mb-16">
            <div>
              <span className="text-amber-500 font-bold tracking-widest uppercase text-sm mb-3 block">
                Common Indian Lanes
              </span>
              <h2 className="text-4xl md:text-5xl font-extrabold text-brand-navy mb-4 leading-tight">
                Typical Road Corridors
              </h2>
              <p className="text-slate-500 text-lg max-w-2xl">
                Typical distances and driving times on busy Indian lanes, for planning. Real times depend on the truck, the route and the stops.
              </p>
            </div>
            <Link
              to="/tools/transit-time"
              className="mt-6 md:mt-0 text-brand-indigo font-bold hover:text-amber-500 transition-colors inline-flex items-center gap-1"
            >
              Estimate transit time <span>→</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {topLanes.map((lane, i) => (
              <Reveal key={i} delay={`delay-${(i % 3) * 100}`}>
                <div className="bg-white rounded-2xl p-6 border border-slate-200/60 hover:border-amber-400 hover:shadow-xl transition-all cursor-pointer flex justify-between items-center group">
                  <div>
                    <div className="flex items-center text-lg font-bold text-slate-800 mb-2">
                      {lane.from} <span className="text-amber-500 mx-2">→</span> {lane.to}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden="true" /> {lane.dist}</span>
                      <span className="text-slate-300">|</span>
                      <span className="inline-flex items-center gap-1"><Clock size={13} aria-hidden="true" /> {lane.time}</span>
                      <span className="text-slate-300">|</span>
                      <span className="text-amber-600 font-bold">{lane.rate}</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center text-amber-500 group-hover:bg-amber-500 group-hover:text-white transition-all shadow-sm">
                    ↗
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ PREMIUM CLOSING CTA ═══ */}
      <RoadFreightCTA />
    </div>
  );
}
