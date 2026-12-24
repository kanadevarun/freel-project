import PropTypes from 'prop-types';
import {
  Anchor, BarChart3, BookOpen, Briefcase, Calculator, Coins, Container, Earth, FileStack, FileText, Globe, Hash, Landmark,
  Map, Newspaper, Package, Plane, PlaneTakeoff, Ruler, Scale, ShieldCheck, Ship, Target, Timer, TrendingUp, TriangleAlert, Zap,
  Banknote, Handshake, Link2, Puzzle, Radio, RefreshCw, Rocket, Route, ShoppingCart, TrainFront,
} from 'lucide-react';

/** The catalog keeps short emoji keys; pages draw them as SVG icons (no emoji as icons). */
const ICONS = {
  '📚': BookOpen, '🌐': Globe, '✈️': Plane, '📦': Package, '📄': FileText, '🚢': Ship, '🛡️': ShieldCheck,
  '🧮': Calculator, '📐': Ruler, '⚖️': Scale, '🏗️': Container, '💲': Coins, '⏱️': Timer, '💰': Landmark,
  '🌍': Earth, '📈': TrendingUp, '📊': BarChart3, '📑': FileStack, '⚡': Zap, '🎯': Target, '📰': Newspaper,
  '💼': Briefcase, '⚓': Anchor, '⚠️': TriangleAlert, '📏': Ruler, '🔢': Hash, '🗺️': Map, '🛫': PlaneTakeoff,
  '📘': BookOpen, '🤝': Handshake, '🏦': Banknote, '📡': Radio, '🔄': RefreshCw, '🔗': Link2, '🚆': TrainFront,
  '🛒': ShoppingCart, '🛣️': Route, '🧩': Puzzle, '🚀': Rocket,
};

export default function TiIcon({ name, size = 20 }) {
  const Icon = ICONS[name];
  const Shown = Icon || Rocket;
  return <Shown size={size} strokeWidth={2} aria-hidden="true" />;
}
TiIcon.propTypes = { name: PropTypes.string, size: PropTypes.number };
