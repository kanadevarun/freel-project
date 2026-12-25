import { Link } from 'react-router-dom';
import LogisticsHQLogo from '../Brand/LogisticsHQLogo';
import './Footer.css';
import { CONTACT } from '../../constants/contact';

const columns = [
  {
    heading: 'Product',
    links: [
      { label: 'Sales & CRM', path: '/services/sales-crm' },
      { label: 'RFQs & Quotes', path: '/services/quotes' },
      { label: 'Bookings & Schedules', path: '/services/carrier-bookings' },
      { label: 'Shipments & Tracking', path: '/services/shipments' },
      { label: 'Billing & Finance', path: '/services/billing' },
      { label: 'Team & Approvals', path: '/services/team-control' },
    ],
  },
  {
    heading: 'For your team',
    links: [
      { label: 'Sales teams', path: '/solutions/for-sales' },
      { label: 'Pricing desk', path: '/solutions/for-pricing' },
      { label: 'Operations', path: '/solutions/for-operations' },
      { label: 'Finance', path: '/solutions/for-finance' },
      { label: 'Owners & managers', path: '/solutions/for-owners' },
      { label: 'Carrier connections', path: '/solutions/carrier-connections' },
    ],
  },
  {
    heading: 'Free tools',
    links: [
      { label: 'Trade Intelligence', path: '/trade-intelligence' },
      { label: 'CBM calculator', path: '/tools/cbm-calculator' },
      { label: 'Duty calculator', path: '/tools/duty-calculator' },
      { label: 'Container sizes', path: '/reference/container-sizes' },
      { label: 'HSN codes', path: '/reference/hsn-codes' },
      { label: 'Port directory', path: '/reference/ports' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About us', path: '/about' },
      { label: 'Book a demo', path: '/demo' },
      { label: 'Contact', path: '/contact' },
      { label: 'Blog', path: '/blog' },
      { label: 'Sign in', path: '/login' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="footer" id="site-footer">
      <div className="footer-container">
        <div className="footer-grid">
          <div className="footer-brand">
            <LogisticsHQLogo variant="footer" linkTo="/" className="footer-logo" />
            <p className="footer-tagline">
              Software for freight forwarders. Enquiries, quotes, carrier bookings, shipments and invoices in one place.
            </p>
          </div>

          {columns.map((col) => (
            <div key={col.heading}>
              <h4 className="footer-heading">{col.heading}</h4>
              <ul className="footer-link-list">
                {col.links.map((link) => (
                  <li key={link.path}><Link to={link.path} className="footer-link">{link.label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <div className="footer-copyright">
            © {new Date().getFullYear()} LogisticsHQ. All rights reserved.
          </div>
          <div className="footer-socials">
            <a href={`mailto:${CONTACT.email}`} className="social-link">{CONTACT.email}</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
