import { FileText, MapPin, Receipt, ShieldCheck } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import './WhyChooseFreel.css';

function useOnScreen(ref, rootMargin = '0px') {
  const [isIntersecting, setIntersecting] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIntersecting(true);
        }
      },
      { rootMargin, threshold: 0.2 }
    );
    if (ref.current) {
      observer.observe(ref.current);
    }
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return isIntersecting;
}

function AnimatedCounter({ active, target, duration = 1500, suffix = "" }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (active && target > 0) {
      let start = 0;
      const increment = target / (duration / 16);
      const timer = setInterval(() => {
        start += increment;
        if (start >= target) {
          setCount(target);
          clearInterval(timer);
        } else {
          setCount(Math.floor(start));
        }
      }, 16);
      return () => clearInterval(timer);
    } else {
      setCount(target > 0 ? 0 : target);
    }
  }, [active, target, duration]);

  if (typeof target === 'string') {
    return <>{target}{suffix}</>; // Handle 24/7 as string
  }

  return <>{count.toLocaleString()}{suffix}</>;
}

export default function WhyChooseFreel() {
  const sectionRef = useRef(null);
  const isActive = useOnScreen(sectionRef, '-50px');

  const valueBlocks = [
    {
      icon: Receipt,
      target: 0,
      suffix: "",
      titleSuffix: "One Record Per Job",
      desc: "Quote, booking, truck legs, documents and invoice on the same shipment."
    },
    {
      icon: MapPin,
      target: 0,
      suffix: "",
      titleSuffix: "Milestones & Problems",
      desc: "Update milestones as the truck moves; delays and holds are flagged for your team."
    },
    {
      icon: FileText,
      target: 0,
      suffix: "",
      titleSuffix: "Documents Checked",
      desc: "Lorry receipts, e-way bills and proof of delivery uploaded and approved on the job."
    },
    {
      icon: ShieldCheck,
      target: 0,
      suffix: "",
      titleSuffix: "Access By Role",
      desc: "Operations, finance and sales each see what they need, and nothing more."
    }
  ];

  return (
    <section ref={sectionRef} className={`wcf-container ${isActive ? 'is-active' : ''}`}>
      <div className="max-w-7xl mx-auto px-6">
        
        {/* Header */}
        <div className="mb-16">
          <span className="wcf-eyebrow">Why LogisticsHQ</span>
          <h2 className="wcf-headline">Road Jobs Without The Paper Chase</h2>
          <p className="wcf-subheadline">
            Software for freight forwarders: keep every road leg in the same workspace as the rest of the job.
          </p>
        </div>

        {/* 2-Column Layout */}
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          
          {/* LEFT: Premium Image */}
          <div className="wcf-image-wrapper">
            <img src="/images/logistics_control_tower.png" alt="Logistics Control Tower" className="wcf-image" />
          </div>

          {/* RIGHT: Value Blocks */}
          <div className="flex flex-col">
            {valueBlocks.map((block, idx) => (
              <div key={idx} className="wcf-value-block" style={{ transitionDelay: `${0.2 + (idx * 0.15)}s` }}>
                <div className="wcf-icon"><block.icon size={24} aria-hidden="true" /></div>
                <div>
                  <h3 className="wcf-block-title">
                    {block.target > 0 || typeof block.target === 'string' ? (
                      <span className="text-amber-500 mr-1">
                        <AnimatedCounter active={isActive} target={block.target} suffix={block.suffix} />
                      </span>
                    ) : null}
                    {block.titleSuffix}
                  </h3>
                  <p className="wcf-block-desc">{block.desc}</p>
                </div>
              </div>
            ))}
          </div>

        </div>

      </div>
    </section>
  );
}
