import { DIMENSIONS, Overall, ScorePips, Delta } from './Bits.jsx';
import { fmtDate, periodLabel } from '../lib/dates.js';
import { followUpOf, nextStepOf } from '../lib/followThrough.js';

// Newest-first timeline of monthly reviews.
export default function Timeline({ reviews }) {
  if (!reviews.length) return <p className="empty">No reviews yet. Your first monthly check-in will appear here.</p>;
  const sorted = [...reviews].sort((a, b) => b.period.localeCompare(a.period));
  return (
    <ol className="timeline">
      {sorted.map((r, i) => {
        const prev = sorted[i + 1];
        const step = nextStepOf(r);
        const followUp = prev ? followUpOf(r, prev) : null;
        return (
          <li key={r.id || r.period} className="tl-item">
            <div className="tl-when">
              <b>{periodLabel(r.period, { month: 'short' })}</b>
              <span>{r.period.slice(0, 4)}</span>
            </div>
            <div className="tl-body card">
              <div className="tl-top">
                <div className="tl-overall"><Overall value={r.overall} /><span>overall</span><Delta value={prev ? r.overall - prev.overall : null} /></div>
                <div className="tl-dims">
                  {DIMENSIONS.map((d) => (
                    <div key={d.key} className="dim"><span>{d.label}</span><ScorePips value={r[d.key]} /><b>{r[d.key]}</b></div>
                  ))}
                </div>
              </div>
              <blockquote>{r.comment}</blockquote>
              {(followUp?.step || step) && (
                <div className="tl-steps">
                  {followUp?.step && (
                    <p className={`follow ${followUp.status}`}>
                      <b>{followUp.status === 'addressed' ? '✓ Followed up:' : '○ Not followed up:'}</b>
                      {' '}{periodLabel(prev.period, { month: 'long' })}’s next step, “{followUp.step}”
                    </p>
                  )}
                  {step && <p className="follow next"><b>Next step:</b> {step}</p>}
                </div>
              )}
              <p className="meta">{r.manager_name} · {fmtDate(r.updated_at || r.created_at)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
