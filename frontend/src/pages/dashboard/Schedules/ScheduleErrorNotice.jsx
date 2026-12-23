import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import { AlertCircle, ArrowRight, RotateCw } from 'lucide-react';

/** Plain-language error box for schedule searches, with a next step. */
export default function ScheduleErrorNotice({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="results-alert-box error schedule-error-notice" role="alert">
      <AlertCircle size={18} />
      <div className="msg-content">
        <strong>{error.title}</strong>
        <p>{error.message}</p>
        {(error.action || onRetry) && (
          <div className="sen-actions">
            {error.action && (
              <Link to={error.action.to} className="sen-link">
                {error.action.label} <ArrowRight size={13} />
              </Link>
            )}
            {onRetry && !error.action && (
              <button type="button" className="sen-retry" onClick={onRetry}>
                <RotateCw size={13} /> Try again
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

ScheduleErrorNotice.propTypes = {
  error: PropTypes.shape({
    title: PropTypes.string,
    message: PropTypes.string,
    action: PropTypes.shape({ label: PropTypes.string, to: PropTypes.string }),
  }),
  onRetry: PropTypes.func,
};
