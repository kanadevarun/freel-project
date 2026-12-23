import PropTypes from 'prop-types';
import './RouteFallback.css';

/** Shown while a page's code chunk loads. Keeps the surrounding layout on screen. */
export default function RouteFallback({ fullScreen = false }) {
  return (
    <div className={`route-fallback ${fullScreen ? 'route-fallback--full' : ''}`} role="status" aria-live="polite">
      <span className="route-fallback-spinner" aria-hidden="true" />
      <span className="route-fallback-label">Loading…</span>
    </div>
  );
}

RouteFallback.propTypes = { fullScreen: PropTypes.bool };
