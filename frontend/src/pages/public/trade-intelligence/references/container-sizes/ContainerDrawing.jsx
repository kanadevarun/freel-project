import PropTypes from 'prop-types';
import { formatLength } from './data';

// Every drawing uses the same metres-to-pixels scale, so a 20' box really is
// half the length of a 40' one and a high cube really is taller.
const SCALE = 40; // px per metre: 13.56 m (45') = 542 px
const VIEW_W = 600;
const BASE_Y = 128; // floor line
const LEFT = 34;

export default function ContainerDrawing({ c, colour, units }) {
  const w = c.internal.l * SCALE;
  const h = c.internal.h * SCALE;
  const top = BASE_Y - h;
  const dark = `color-mix(in srgb, ${colour} 68%, #0f172a)`;
  const light = `color-mix(in srgb, ${colour} 82%, #fff)`;
  const flat = c.family === 'flat-rack';
  const reefer = c.family === 'reefer';
  const open = c.family === 'open-top';
  const unit = reefer ? 26 : 0; // cooling unit at the front end
  const ribs = [];
  for (let x = LEFT + unit + 10; x < LEFT + w - 34; x += 9) ribs.push(x);

  return (
    <svg className="cs-drawing" viewBox={`0 0 ${VIEW_W} 176`} role="img"
      aria-label={`${c.name}, ${formatLength(c.internal.l, units)} long and ${formatLength(c.internal.h, units)} high inside, drawn to scale`}>
      {/* ground shadow */}
      <ellipse cx={LEFT + w / 2} cy={BASE_Y + 6} rx={w / 2 + 6} ry="4" fill="rgba(15,23,42,0.08)" />

      {flat ? (
        <g>
          <rect x={LEFT} y={BASE_Y - 12} width={w} height="12" rx="2" fill={colour} />
          <rect x={LEFT} y={top} width="10" height={h} rx="2" fill={dark} />
          <rect x={LEFT + w - 10} y={top} width="10" height={h} rx="2" fill={dark} />
          {[0.25, 0.5, 0.75].map((f) => (
            <rect key={f} x={LEFT + w * f - 1} y={BASE_Y - 12} width="2" height="12" fill={dark} opacity="0.5" />
          ))}
        </g>
      ) : (
        <g>
          <rect x={LEFT} y={top} width={w} height={h} rx="4" fill={colour} />
          {ribs.map((x) => <rect key={x} x={x} y={top + 6} width="3" height={h - 12} fill={light} opacity="0.55" />)}
          {/* top and bottom rails */}
          {open
            ? <line x1={LEFT + 4} y1={top + 2} x2={LEFT + w - 4} y2={top + 2} stroke="#0f172a" strokeOpacity="0.45" strokeWidth="3" strokeDasharray="7 5" />
            : <rect x={LEFT} y={top} width={w} height="6" rx="3" fill={dark} />}
          <rect x={LEFT} y={BASE_Y - 6} width={w} height="6" rx="2" fill={dark} />
          {/* door end with locking bars */}
          <rect x={LEFT + w - 30} y={top + 6} width="30" height={h - 12} fill={dark} opacity="0.35" />
          <line x1={LEFT + w - 15} y1={top + 6} x2={LEFT + w - 15} y2={BASE_Y - 6} stroke={dark} strokeWidth="1.5" />
          {[LEFT + w - 24, LEFT + w - 8].map((x) => (
            <line key={x} x1={x} y1={top + 10} x2={x} y2={BASE_Y - 10} stroke="#f8fafc" strokeOpacity="0.8" strokeWidth="2" />
          ))}
          {reefer && (
            <g>
              <rect x={LEFT} y={top} width={unit} height={h} rx="4" fill="#cbd5e1" />
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <line key={i} x1={LEFT + 5} y1={top + 14 + i * ((h - 28) / 5)} x2={LEFT + unit - 5} y2={top + 14 + i * ((h - 28) / 5)} stroke="#64748b" strokeWidth="2" />
              ))}
            </g>
          )}
        </g>
      )}

      {/* length */}
      <g className="cs-dim">
        <line x1={LEFT} y1={BASE_Y + 20} x2={LEFT + w} y2={BASE_Y + 20} />
        <line x1={LEFT} y1={BASE_Y + 15} x2={LEFT} y2={BASE_Y + 25} />
        <line x1={LEFT + w} y1={BASE_Y + 15} x2={LEFT + w} y2={BASE_Y + 25} />
        <text x={LEFT + w / 2} y={BASE_Y + 31} textAnchor="middle" dominantBaseline="hanging">{formatLength(c.internal.l, units)}</text>
      </g>
      {/* height */}
      <g className="cs-dim">
        <line x1={LEFT - 14} y1={top} x2={LEFT - 14} y2={BASE_Y} />
        <line x1={LEFT - 19} y1={top} x2={LEFT - 9} y2={top} />
        <line x1={LEFT - 19} y1={BASE_Y} x2={LEFT - 9} y2={BASE_Y} />
        <text x={LEFT - 20} y={top + h / 2} textAnchor="middle" transform={`rotate(-90 ${LEFT - 20} ${top + h / 2})`}>{formatLength(c.internal.h, units)}</text>
      </g>
    </svg>
  );
}

ContainerDrawing.propTypes = {
  c: PropTypes.shape({
    name: PropTypes.string.isRequired,
    family: PropTypes.string.isRequired,
    internal: PropTypes.shape({ l: PropTypes.number, h: PropTypes.number }).isRequired,
  }).isRequired,
  colour: PropTypes.string.isRequired,
  units: PropTypes.oneOf(['metric', 'imperial']).isRequired,
};
