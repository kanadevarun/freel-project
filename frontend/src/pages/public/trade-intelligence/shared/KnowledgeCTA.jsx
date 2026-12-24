import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import './KnowledgeCTA.css';

/**
 * Closing call to action for Trade Intelligence pages. Defaults send readers
 * into the product: an RFQ for a real quote, or a demo.
 */
export default function KnowledgeCTA({
  title = 'Ready to move real cargo?',
  text = 'Quote with your own carrier rates, book with connected carriers and manage every shipment in one place with LogisticsHQ.',
  primary = { label: 'See how quoting works', to: '/solutions/rfq' },
  secondary = { label: 'Book a demo', to: '/demo' },
}) {
  return (
    <section className="kn-cta">
      <div className="kn-cta-card">
        <div className="kn-cta-copy">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <div className="kn-cta-actions">
          {primary && (
            <Link to={primary.to} className="kn-cta-btn kn-cta-btn--primary">
              {primary.label} →
            </Link>
          )}
          {secondary && (
            <Link to={secondary.to} className="kn-cta-btn kn-cta-btn--secondary">
              {secondary.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

const linkShape = PropTypes.shape({ label: PropTypes.string.isRequired, to: PropTypes.string.isRequired });

KnowledgeCTA.propTypes = {
  title: PropTypes.string,
  text: PropTypes.string,
  primary: linkShape,
  secondary: linkShape,
};
