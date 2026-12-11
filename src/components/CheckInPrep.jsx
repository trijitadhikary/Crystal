import { useEffect, useState } from 'react';
import { prepareCheckIn } from '../lib/ai.js';
import { errorMessage } from '../lib/errors.js';
import { Provider } from './Bits.jsx';

// Employee card: questions to ask, things to reflect on and evidence to bring to the next check-in.
// Runs on request and is cached until the employee's reviews change.
export default function CheckInPrep({ employee, reviews }) {
  const version = reviews.map((r) => `${r.period}:${r.updated_at || r.created_at}`).join('|');
  const cacheKey = `crystal.prep.${employee.id}`;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && cached.version === version) setData(cached.data);
    } catch { /* ignore */ }
  }, [cacheKey, version]);

  async function run() {
    setBusy(true);
    setError('');
    try {
      const result = await prepareCheckIn(employee, reviews);
      setData(result);
      try { localStorage.setItem(cacheKey, JSON.stringify({ version, data: result })); } catch { /* ignore */ }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!reviews.length) return null;
  return (
    <section className="card prep">
      <div className="card-head">
        <div className="cal-intro">
          <h3>Get ready for your next check-in</h3>
          <p className="sub">Questions to ask your manager and things to think about first, based only on your own reviews.</p>
        </div>
        <button className="btn small" onClick={run} disabled={busy}>{busy ? 'Preparing…' : data ? 'Refresh' : 'Prepare'}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {busy && <div className="skeleton"><i /><i /><i /></div>}
      {data && !busy && (
        <div className="prep-body">
          {data.step && <div className="prev-step"><h4>Your latest next step</h4><p>“{data.step}”</p></div>}
          <div className="trend-cols">
            <div><h4>Questions to ask</h4><ol>{data.questions.map((q, i) => <li key={i}>{q}</li>)}</ol></div>
            <div><h4>Think about beforehand</h4><ul>{data.reflection.map((q, i) => <li key={i}>{q}</li>)}</ul>
              {data.bring?.length > 0 && <><h4>Bring along</h4><ul>{data.bring.map((q, i) => <li key={i}>{q}</li>)}</ul></>}
            </div>
          </div>
          <Provider name={data.provider} />
        </div>
      )}
    </section>
  );
}
