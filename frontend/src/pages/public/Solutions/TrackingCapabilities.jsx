import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import './TrackingCapabilities.css';

const CAPABILITIES = [
  {
    id: 1,
    badge: "Live Tracking",
    title: "Carrier Milestones",
    description: "Container milestones from MSC, Maersk, ONE and Hapag-Lloyd, refreshed onto each shipment.",
    features: ["Container Events", "Vessel & Voyage", "Carrier Refresh"],
    media: "/videos/shipment-tracking/Global_visibility_trade_routes_a…_202606161858.mp4",
    type: "video"
  },
  {
    id: 2,
    badge: "ETA Intelligence",
    title: "Arrival Dates",
    description: "Planned and latest arrival dates side by side, with a days-late flag when a shipment slips.",
    features: ["Planned ETA", "Latest ETA", "Days Late"],
    media: "/videos/shipment-tracking/Logistics_dashboard_with_animate…_202606161822.mp4",
    type: "video"
  },
  {
    id: 3,
    badge: "Exception Control",
    title: "Exception Management",
    description: "Delays, holds and missing documents raised as problems, open until someone resolves them.",
    features: ["Late Flags", "Customs Holds", "Resolve & Close"],
    media: "/images/shipment-tracking/Featureless_figure_reviewing_log…_202606161832.jpeg",
    type: "image"
  },
  {
    id: 4,
    badge: "Team Updates",
    title: "Team Notifications",
    description: "Your team is notified in LogisticsHQ when a shipment needs attention, so updates reach the customer sooner.",
    features: ["In-App Alerts", "Problem Alerts", "Milestone Updates"],
    media: "/videos/shipment-tracking/Customer_visibility_shipment_tra…_202606161853.mp4",
    type: "video"
  },
  {
    id: 5,
    badge: "Control Tower",
    title: "One Shipment List",
    description: "Every shipment in one list, filtered by status, carrier and date, with an export to spreadsheet.",
    features: ["Status Filters", "Carrier Filters", "CSV Export"],
    media: "/videos/shipment-tracking/Control_tower_monitoring_dashboa…_202606161854.mp4",
    type: "video"
  },
  {
    id: 6,
    badge: "Delivery Verification",
    title: "Proof Of Delivery",
    description: "Upload proof of delivery to the shipment and keep a full history of who changed what.",
    features: ["POD Upload", "Document Checks", "Change History"],
    media: "/videos/shipment-tracking/Delivery_agent_confirms_package_…_202606161851.mp4",
    type: "video"
  }
];

export default function TrackingCapabilities() {
  return (
    <section className="tc-section">
      <div className="tc-container">
        
        {/* HEADER */}
        <div className="tc-header">
          <div className="tc-label">REAL-TIME TRACKING INTELLIGENCE</div>
          <h2 className="tc-title">
            Everything You Need To Monitor <span className="tc-gradient-text">Freight</span>
          </h2>
          <p className="tc-subtitle">
            Track shipments, predict delays, manage exceptions, notify customers, and gain complete operational visibility from a single platform.
          </p>
          
          <div className="tc-trust-metrics">
            <div className="tc-trust-pill">MSC · Maersk · ONE · Hapag-Lloyd</div>
            <div className="tc-trust-pill">Problems flagged</div>
            <div className="tc-trust-pill">Sample data shown</div>
          </div>
        </div>

        {/* CAPABILITIES GRID */}
        <div className="tc-grid">
          {CAPABILITIES.map((cap, index) => (
            <motion.div 
              key={cap.id}
              className="tc-card"
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.6, delay: index * 0.1, ease: "easeOut" }}
            >
              <div className="tc-card-media-wrapper">
                {cap.type === 'video' ? (
                  <video 
                    src={cap.media} 
                    autoPlay 
                    loop 
                    muted 
                    playsInline 
                    className="tc-card-media"
                  />
                ) : (
                  <img 
                    src={cap.media} 
                    alt={cap.title} 
                    className="tc-card-media"
                  />
                )}
              </div>
              <div className="tc-card-content">
                <div className="tc-card-badge">{cap.badge}</div>
                <h3 className="tc-card-title">{cap.title}</h3>
                <p className="tc-card-desc">{cap.description}</p>
                <div className="tc-features-wrapper">
                  {cap.features.map((feature, i) => (
                    <div key={i} className="tc-feature-pill">
                      <Check size={16} className="tc-feature-check" />
                      {feature}
                    </div>
                  ))}
                </div>
                
                {/* Arrow Icon Top Right */}
                <div className="tc-card-arrow">
                  <ArrowRight size={20} />
                </div>
              </div>
            </motion.div>
          ))}
        </div>

      </div>
    </section>
  );
}
