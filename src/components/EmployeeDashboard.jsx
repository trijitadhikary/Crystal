import { useEffect, useMemo, useState } from 'react';
import { listReviews } from '../lib/store.js';
import { errorMessage } from '../lib/errors.js';
import { TrendCard, Overall, DIMENSIONS } from './Bits.jsx';
import TrendChart from './TrendChart.jsx';
import Timeline from './Timeline.jsx';
import useTrend from './useTrend.js';

export default function EmployeeDashboard({ employee }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    listReviews(employee.teamId, employee.employeeId).then(setAll).catch((e) => setError(errorMessage(e)));
  }, [employee.teamId, employee.employeeId]);
  const mine = useMemo(() => (all || []).filter((r) => r.employee_id === employee.id).sort((a, b) => a.period.localeCompare(b.period)), [all, employee.id]);
  const [trend, rerun] = useTrend(employee, mine, mine.length >= 2);

  if (error) return <p className="error page">Could not load reviews: {error}</p>;
  if (!all) return <p className="loading page">Loading your history…</p>;
  const last = mine[mine.length - 1];
  const avg = (k) => (mine.reduce((s, r) => s + Number(r[k]), 0) / mine.length).toFixed(1);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Your check-ins</h1>
        <p className="sub">{employee.title} · {mine.length} monthly review{mine.length === 1 ? '' : 's'}</p>
      </div>
      {last && (
        <div className="stats">
          <div className="stat big"><span>Latest overall</span><Overall value={last.overall} /></div>
          {DIMENSIONS.map((d) => <div className="stat" key={d.key}><span>{d.label} avg</span><b>{avg(d.key)}</b></div>)}
        </div>
      )}
      <div className="grid-2">
        <section className="card"><h3>Score history</h3><TrendChart reviews={mine} /></section>
        <TrendCard state={trend} onRun={rerun} title="Your trend, in plain English" />
      </div>
      <h2 className="section-title">Timeline</h2>
      <Timeline reviews={mine} />
    </div>
  );
}
