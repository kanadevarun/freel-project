import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import { TI_HUB_PATH } from '../catalog';
import './KnowledgeBreadcrumb.css';

/**
 * Breadcrumb trail for Trade Intelligence pages. The hub is the first crumb unless `root` overrides it.
 * Pass the remaining crumbs in order; the last one is rendered as the current page.
 *
 *   <KnowledgeBreadcrumb items={[{ label: 'Guides', to: '/trade-intelligence#guides' }, { label: 'Incoterms' }]} />
 */
export default function KnowledgeBreadcrumb({ items = [], tone = 'light', root = { label: 'Trade Intelligence', to: TI_HUB_PATH } }) {
  const crumbs = [root, ...items];
  return (
    <nav className={`kn-breadcrumb kn-breadcrumb--${tone}`} aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, i) => {
          const isLast = i === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${i}`}>
              {crumb.to && !isLast ? (
                <Link to={crumb.to}>{crumb.label}</Link>
              ) : (
                <span aria-current={isLast ? 'page' : undefined}>{crumb.label}</span>
              )}
              {!isLast && <span className="kn-breadcrumb-sep" aria-hidden="true">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

KnowledgeBreadcrumb.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ label: PropTypes.string.isRequired, to: PropTypes.string })),
  tone: PropTypes.oneOf(['light', 'dark']),
  root: PropTypes.shape({ label: PropTypes.string.isRequired, to: PropTypes.string }),
};
