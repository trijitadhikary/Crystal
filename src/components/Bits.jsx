// Small shared UI pieces.
export const DIMENSIONS = [
  { key: 'output_quality', label: 'Output Quality', short: 'Quality' },
  { key: 'attendance', label: 'Attendance', short: 'Attendance' },
  { key: 'teamwork', label: 'Teamwork', short: 'Teamwork' },
];

export const SCALE = { 1: 'Well below', 2: 'Below', 3: 'Meets', 4: 'Strong', 5: 'Exceptional' };

export function ScorePips({ value }) {
  return (
    <span className="pips" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= value ? `on s${value}` : ''} />)}
    </span>
  );
}

export function Overall({ value }) {
  const v = Number(value);
  return <span className={`overall s${Math.round(v)}`}>{v.toFixed(1)}</span>;
}

export function Delta({ value }) {
  if (value == null || Math.abs(value) < 0.01) return <span className="delta flat">—</span>;
  return <span className={`delta ${value > 0 ? 'up' : 'down'}`}>{value > 0 ? '▲' : '▼'} {Math.abs(value).toFixed(1)}</span>;
}

export function Provider({ name }) {
  if (!name) return null;
  return <span className="provider">via {name}</span>;
}

export function TrendCard({ state, onRun, title = 'AI trend summary' }) {
  const { loading, data, error } = state;
  return (
    <section className="card trend">
      <div className="card-head">
        <h3>{title}</h3>
        <button className="btn small" onClick={onRun} disabled={loading}>{loading ? 'Thinking…' : data ? 'Refresh' : 'Summarise'}</button>
      </div>
      {loading && <div className="skeleton"><i /><i /><i /></div>}
      {error && <p className="error">{error}</p>}
      {data && !loading && (
        <div className="trend-body">
          <p className="trend-headline"><span className={`badge t-${data.trend}`}>{data.trend}</span>{data.headline}</p>
          <p>{data.summary}</p>
          <div className="trend-cols">
            {data.strengths?.length > 0 && <div><h4>Strengths</h4><ul>{data.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
            {data.focus?.length > 0 && <div><h4>Focus areas</h4><ul>{data.focus.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          </div>
          {data.actions?.length > 0 && <div className="actions"><h4>Suggested actions for next month</h4><ol>{data.actions.map((s, i) => <li key={i}>{s}</li>)}</ol></div>}
          <Provider name={data.provider} />
        </div>
      )}
    </section>
  );
}
