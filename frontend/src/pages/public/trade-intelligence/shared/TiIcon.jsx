import PropTypes from 'prop-types';
import {
  Anchor, BarChart3, BookOpen, Briefcase, Calculator, Coins, Container, Earth, FileStack, FileText, Globe, Hash, Landmark,
  Map, Newspaper, Package, Plane, PlaneTakeoff, Ruler, Scale, ShieldCheck, Ship, Target, Timer, TrendingUp, TriangleAlert, Zap,
} from 'lucide-react';

/** The catalog keeps short emoji keys; pages draw them as SVG icons (no emoji as icons). */
const ICONS = {
  '📚': BookOpen, '🌐': Globe, '✈️': Plane, '📦': Package, '📄': FileText, '🚢': Ship, '🛡️': ShieldCheck,
  '🧮': Calculator, '📐': Ruler, '⚖️': Scale, '🏗️': Container, '💲': Coins, '⏱️': Timer, '💰': Landmark,
  '🌍': Earth, '📈': TrendingUp, '📊': BarChart3, '📑': FileStack, '⚡': Zap, '🎯': Target, '📰': Newspaper,
  '💼': Briefcase, '⚓': Anchor, '⚠️': TriangleAlert, '📏': Ruler, '🔢': Hash, '🗺️': Map, '🛫': PlaneTakeoff,
};

export default function TiIcon({ name, size = 20 }) {
  const Icon = ICONS[name];
  return Icon ? <Icon size={size} strokeWidth={2} aria-hidden="true" /> : null;
}
TiIcon.propTypes = { name: PropTypes.string, size: PropTypes.number };
