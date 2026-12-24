import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './RoadFreightCTA.css';

const trustItems = [
  'Quotes & approvals',
  'Truck legs on the job',
  'Documents checked',
  'Invoices & payments',
];

const supportItems = [
  'Quotes',
  'Bookings',
  'Milestones',
  'Documents',
  'Invoices',
];

export default function RoadFreightCTA() {
  const ref = useRef(null);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setIsActive(true); },
      { threshold: 0.2 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} className={`cta-hero ${isActive ? 'is-active' : ''}`}>
      {/* Cinematic background */}
      <img
        src="/images/endless_highway_sunrise.png"
        alt="Freight corridor at sunrise"
        className="cta-hero-img"
      />
      <div className="cta-overlay" />

      {/* Centered content */}
      <div className="cta-content">

        {/* Eyebrow */}
        <span className="cta-eyebrow">Software For Freight Forwarders</span>

        {/* Headline */}
        <h2 className="cta-headline">
          The Trucks Move The Freight.<br />
          LogisticsHQ Keeps The Job Together.
        </h2>

        {/* Supporting text */}
        <div className="cta-support">
          <div className="cta-support-items">
            {supportItems.map((item, i) => (
              <React.Fragment key={item}>
                <span className="cta-support-item">{item}</span>
                {i < supportItems.length - 1 && (
                  <span className="cta-support-sep">·</span>
                )}
              </React.Fragment>
            ))}
          </div>
          <p className="cta-support-tagline">
            One workspace for every part of the job, from the first quote to the final payment.
          </p>
        </div>

        {/* CTA Buttons */}
        <div className="cta-buttons">
          <Link to="/demo" className="cta-btn-primary">
            Book A Demo →
          </Link>
          <Link to="/services" className="cta-btn-secondary">
            See The Platform
          </Link>
        </div>

        {/* Trust Bar */}
        <div className="cta-trust-bar">
          {trustItems.map(item => (
            <span key={item} className="cta-trust-item">{item}</span>
          ))}
        </div>

      </div>
    </section>
  );
}
