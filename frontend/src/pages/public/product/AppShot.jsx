import PropTypes from 'prop-types';

/** A screenshot of the app inside a browser frame, labelled as sample data. */
export default function AppShot({ src, alt, tilt = false }) {
  return (
    <figure className={`prd-shot${tilt ? ' prd-shot--tilt' : ''}`}>
      <div className="prd-shot-bar" aria-hidden="true">
        <span /><span /><span />
        <em>app.logisticshq.in</em>
      </div>
      <img src={src} alt={alt} loading="lazy" width="1400" height="956" />
      <figcaption>Sample data</figcaption>
    </figure>
  );
}

AppShot.propTypes = { src: PropTypes.string.isRequired, alt: PropTypes.string.isRequired, tilt: PropTypes.bool };
