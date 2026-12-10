import { useMemo, useState } from 'react';
import { calibrationStats, ruleReport } from '../lib/calibration.js';
import { calibrationReview } from '../lib/ai.js';
import { periodLabel } from '../lib/dates.js';
import { errorMessage } from '../lib/errors.js';
import { Provider, SCALE } from './Bits.jsx';

const SEVERITY = { act: { icon: '!', label: 'Act now' }, watch: { icon: '◐', label: 'Watch' }, ok: { icon: '✓', label: 'OK' } };
const pct = (x) => `${Math.round(x * 100)}%`;

// How often each score 1-5 was given, across all three dimensions.
function ScaleUse({ distribution, total }) {
  const max = Math.max(1, ...distribution);
  const summary = distribution.map((n, i) => `${i + 1}: ${n}`).join(', ');
  return (
    <div className="scale-use" role="img" aria-label={`Scores given, out of ${total}: ${summary}`}>
      {distribution.map((n, i) => (
        <div key={i} className="su-col" title={`Score ${i + 1} (${SCALE[i + 1]}): ${n} of ${total} scores (${total ? pct(n / total) : '0%'})`}>
          <span className="su-n">{n}</span>
          <i style={{ height: `${(n / max) * 100}%` }} />
          <b>{i + 1}</b>
        </div>
      ))}
    </div>
  );
}

export default function CalibrationReport({ reviews, employees }) {
  const stats = useMemo(() => calibrationStats(reviews, employees), [reviews, employees]);
  const rules = useMemo(() => ruleReport(stats), [stats]);
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const report = ai || { ...rules, provider: null };
  const ft = stats.followThrough;
  const range = stats.periods.length ? `${periodLabel(stats.periods[0], { month: 'short', year: 'numeric' })} – ${periodLabel(stats.periods[stats.periods.length - 1], { month: 'short', year: 'numeric' })}` : '';

  async function run() {
    setBusy(true);
    setError('');
    try {
      setAi(await calibrationReview(stats, reviews));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!stats.reviewCount) return <div className="card"><h3>Calibration &amp; fairness check</h3><p className="hint">There are no reviews to check yet.</p></div>;

  return (
    <div className="calibration">
      <section className="card">
        <div className="card-head">
          <div className="cal-intro">
            <h3>Calibration &amp; fairness check</h3>
            <p className="sub">Patterns across your {stats.reviewCount} reviews from {range} that no single review shows. The numbers are computed; the AI explains them and reads the wording.</p>
          </div>
          <button className="btn primary" onClick={run} disabled={busy}>{busy ? 'Reviewing…' : ai ? 'Run again' : 'Run AI calibration review'}</button>
        </div>
        <div className="cal-stats">
          <div className="stat wide">
            <span>How the 1–5 scale is used ({stats.scoreCount} scores)</span>
            <ScaleUse distribution={stats.distribution} total={stats.scoreCount} />
            <span>{pct(stats.middleShare)} are a 3 or 4</span>
          </div>
          <div className="stat"><span>Same score on all three dimensions</span><b>{pct(stats.identicalShare)}</b><span>{stats.identical} of {stats.reviewCount} reviews</span></div>
          <div className="stat"><span>Comments that closely match another</span><b>{stats.commentsWithTwin}</b><span>of {stats.reviewCount} comments</span></div>
          <div className="stat"><span>Next steps followed up the month after</span><b>{ft.withStep ? `${ft.addressed}/${ft.withStep}` : '—'}</b><span>{ft.withStep ? 'reviews that had one to follow' : 'no earlier next steps found'}</span></div>
          <div className="stat"><span>Average, same {stats.matched.people} people each month</span><b>{stats.matched.averages.length ? stats.matched.averages[stats.matched.averages.length - 1]?.toFixed(2) : '—'}</b><span>{stats.matched.averages.map((a) => a?.toFixed(2)).join(' → ')}</span></div>
        </div>
      </section>

      {error && <p className="error" role="alert">Calibration review failed: {error}</p>}

      <section className={`card cal-report ${busy ? 'busy' : ''}`}>
        <p className="trend-headline">{report.headline}</p>
        <p className="hint">{ai ? report.summary : 'Rule-based findings from the numbers alone. Run the AI review for an explanation of each one and a read of the wording.'}</p>
        <ul className="findings">
          {report.findings.map((f, i) => (
            <li key={i} className={`finding ${f.severity}`}>
              <span className="sev"><i aria-hidden="true">{SEVERITY[f.severity].icon}</i>{SEVERITY[f.severity].label}</span>
              <div><b>{f.title}</b><p>{f.detail}</p></div>
            </li>
          ))}
        </ul>

        {report.language.length > 0 && (
          <>
            <h4>Wording to re-read</h4>
            <ul className="wording">
              {report.language.map((l, i) => (
                <li key={i}>
                  <span className="who">{l.employee} · {periodLabel(l.period, { month: 'short', year: 'numeric' })}</span>
                  <q>{l.quote}</q> — {l.issue}
                  <span className="better">Try: {l.suggestion}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {ai && report.language.length === 0 && <p className="hint">No wording problems found in the comments.</p>}

        {ft.missed.length > 0 && (
          <>
            <h4>Next steps nobody followed up</h4>
            <ul className="wording">
              {ft.missed.slice(0, 6).map((m, i) => (
                <li key={i}><span className="who">{m.employee} · {periodLabel(m.period, { month: 'short', year: 'numeric' })}</span>“{m.step}”</li>
              ))}
            </ul>
          </>
        )}

        {report.actions?.length > 0 && (
          <div className="actions"><h4>Suggested calibration actions</h4><ol>{report.actions.map((a, i) => <li key={i}>{a}</li>)}</ol></div>
        )}
        <Provider name={report.provider} />
      </section>
    </div>
  );
}
