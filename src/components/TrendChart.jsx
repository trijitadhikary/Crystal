import { useEffect, useRef, useState } from 'react';
import { DIMENSIONS } from './Bits.jsx';
import { shortPeriod } from '../lib/dates.js';

const COLORS = { overall: 'var(--accent)', output_quality: 'var(--c1)', attendance: 'var(--c2)', teamwork: 'var(--c3)' };

// Line chart drawn at real pixel size; redraws on resize.
export default function TrendChart({ reviews }) {
  const box = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (reviews.length === 0) return null;
  const H = 220, padL = 28, padR = 16, padT = 14, padB = 28;
  const n = reviews.length;
  const x = (i) => (n === 1 ? (padL + w - padR) / 2 : padL + (i * (w - padL - padR)) / (n - 1));
  const y = (v) => padT + ((5 - v) * (H - padT - padB)) / 4;
  const line = (k) => reviews.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(r[k])).toFixed(1)}`).join('');
  const narrow = w < 460;
  return (
    <figure className="chart">
      <div ref={box} className="chart-box">
        <svg width={w} height={H} role="img" aria-label="Score history chart">
          {[1, 2, 3, 4, 5].map((v) => (
            <g key={v}>
              <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} className="grid" />
              <text x={padL - 10} y={y(v) + 4} className="axis" textAnchor="end">{v}</text>
            </g>
          ))}
          {reviews.map((r, i) => (!narrow || n <= 6 || (n - 1 - i) % 2 === 0) && (
            <text key={r.period} x={x(i)} y={H - 8} className="axis" textAnchor={n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"}>{shortPeriod(r.period)}</text>
          ))}
          {DIMENSIONS.map((d) => <path key={d.key} d={line(d.key)} className="dim-line" stroke={COLORS[d.key]} />)}
          <path d={line('overall')} className="overall-line" stroke={COLORS.overall} />
          {reviews.map((r, i) => <circle key={i} cx={x(i)} cy={y(Number(r.overall))} r="4.5" fill={COLORS.overall} />)}
        </svg>
      </div>
      <figcaption className="legend">
        <span><i style={{ background: COLORS.overall }} />Overall</span>
        {DIMENSIONS.map((d) => <span key={d.key}><i style={{ background: COLORS[d.key] }} />{d.label}</span>)}
      </figcaption>
    </figure>
  );
}
