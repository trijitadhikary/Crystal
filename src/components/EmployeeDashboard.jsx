import { useEffect, useMemo, useState } from 'react';
import { listReviews } from '../lib/store.js';
import { errorMessage } from '../lib/errors.js';
import { TrendCard, Overall, DIMENSIONS } from './Bits.jsx';
import TrendChart from './TrendChart.jsx';
import Timeline from './Timeline.jsx';
import useTrend from './useTrend.js';
import CheckInPrep from './CheckInPrep.jsx';

export default function EmployeeDashboard({ employee }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active = true;
    setAll(null);
    setError('');
    listReviews(employee.teamId, employee.employeeId)
      .then((reviews) => { if (active) setAll(reviews); })
      .catch((e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [employee.teamId, employee.employeeId, reloadKey]);
  const mine = useMemo(
    () => (all || []).filter((r) => r.employee_id === employee.employeeId).sort((a, b) => a.period.localeCompare(b.period)),
    [all, employee.employeeId],
  );
  const [trend, rerun] = useTrend(employee, mine, mine.length >= 2);

  if (error) {
    return (
      <div className="error page">
        <p>Could not load reviews: {error}</p>
        <button className="btn" onClick={() => setReloadKey((key) => key + 1)}>Retry</button>
      </div>
    );
  }
  if (!all) return <p className="loading page">Loading your history…</p>;
  const last = mine[mine.length - 1];
  const avg = (k) => (mine.length ? (mine.reduce((s, r) => s + Number(r[k]), 0) / mine.length).toFixed(1) : '—');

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
      <CheckInPrep employee={employee} reviews={mine} />
      <h2 className="section-title">Timeline</h2>
      <Timeline reviews={mine} />
    </div>
  );
}
