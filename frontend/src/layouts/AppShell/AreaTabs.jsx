import { NavLink, useLocation } from 'react-router-dom';
import { useRBAC } from '../../context/RBACContext';
import { visibleAreas, findLocation, tabMatches } from './navConfig';
import './AreaTabs.css';

/**
 * Tabs for the pages inside the current area, e.g. Shipments · Bookings · Track.
 * Hidden when the area has only one page the user can open.
 */
export default function AreaTabs() {
  const { can } = useRBAC();
  const { pathname } = useLocation();
  const loc = findLocation(pathname, visibleAreas(can));
  if (!loc || loc.area.tabs.length < 2) return null;

  return (
    <nav className="area-tabs" aria-label={`${loc.area.label} pages`}>
      {loc.area.tabs.map((tab) => {
        const active = tabMatches(tab, pathname);
        return (
          <NavLink
            key={tab.path}
            to={tab.path}
            className={() => `area-tab ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {tab.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
