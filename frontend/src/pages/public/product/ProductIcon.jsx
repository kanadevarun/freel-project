import PropTypes from 'prop-types';
import {
  Activity, AlertOctagon, AlertTriangle, Anchor, Banknote, BarChart3, Bell, BookMarked, Building, Building2,
  Calculator, CalendarClock, CalendarSearch, CheckCircle2, ClipboardList, Clock, Container, FileMinus,
  FileSpreadsheet, FileText, FolderCheck, Hand, History, Inbox, KeyRound, Link2, LockKeyhole, MailCheck,
  Plug, Receipt, Route, Satellite, Search, Send, Ship, ShieldCheck, Sparkles, Stamp, Timer, UserCog,
  UserPlus, Users, Wallet,
} from 'lucide-react';

const ICONS = {
  Activity, AlertOctagon, AlertTriangle, Anchor, Banknote, BarChart3, Bell, BookMarked, Building, Building2,
  Calculator, CalendarClock, CalendarSearch, CheckCircle2, ClipboardList, Clock, Container, FileMinus,
  FileSpreadsheet, FileText, FolderCheck, Hand, History, Inbox, KeyRound, Link2, LockKeyhole, MailCheck,
  Plug, Receipt, Route, Satellite, Search, Send, Ship, ShieldCheck, Sparkles, Stamp, Timer, UserCog,
  UserPlus, Users, Wallet,
};

/** Icon by name, so the product page data (modules.js) can stay free of React. */
export default function ProductIcon({ name, size = 20 }) {
  const Icon = ICONS[name] || Sparkles;
  return <Icon size={size} aria-hidden="true" />;
}

ProductIcon.propTypes = { name: PropTypes.string.isRequired, size: PropTypes.number };
