import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import { findItemByPath, isLive, sectionAnchor } from '../catalog';
import TiIcon from './TiIcon';
import './knowledge.css';
import './KnowledgeSidebar.css';

/**
 * "More in this section" panel for Trade Intelligence pages. Lists the other
 * pages in the current page's section, marking ones that are not live yet.
 */
export default function KnowledgeSidebar({ currentPath, title }) {
  const current = findItemByPath(currentPath);
  if (!current) return null;
  const { section } = current;
  const others = section.items.filter((item) => item.path !== current.path);

  return (
    <aside className="kn-sidebar" aria-label={`More ${section.title.toLowerCase()}`}>
      <h2 className="kn-sidebar-title">{title || `More ${section.title.toLowerCase()}`}</h2>
      <ul>
        {others.map((item) => (
          <li key={item.id}>
            <Link to={item.path} className="kn-sidebar-link">
              <span className="kn-sidebar-icon" aria-hidden="true"><TiIcon name={item.icon} size={18} /></span>
              <span className="kn-sidebar-label">{item.title}</span>
              {!isLive(item) && <span className="kn-soon-pill">Soon</span>}
            </Link>
          </li>
        ))}
      </ul>
      <Link to={sectionAnchor(section.id)} className="kn-sidebar-all">
        All {section.title.toLowerCase()} →
      </Link>
    </aside>
  );
}

KnowledgeSidebar.propTypes = {
  currentPath: PropTypes.string.isRequired,
  title: PropTypes.string,
};
