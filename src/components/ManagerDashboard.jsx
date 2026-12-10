import { useCallback, useEffect, useMemo, useState } from 'react';
import { listEmployees, listReviews, loadSampleHistory } from '../lib/store.js';
import { aggregateTeamReviews } from '../lib/reviewMetrics.js';
import { currentPeriod, shiftPeriod, periodLabel } from '../lib/dates.js';
import { errorMessage } from '../lib/errors.js';
import { Overall, Delta, TrendCard } from './Bits.jsx';
import ReviewForm from './ReviewForm.jsx';
import TrendChart from './TrendChart.jsx';
import Timeline from './Timeline.jsx';
import HRAssistant from './HRAssistant.jsx';
import CalibrationReport from './CalibrationReport.jsx';
import useTrend from './useTrend.js';

export default function ManagerDashboard({ manager }) {
  const [reviews, setReviews] = useState(null);
  const [employees, setEmployees] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('team');
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleError, setSampleError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [data, roster] = await Promise.all([listReviews(manager.teamId), listEmployees(manager.teamId)]);
      setReviews(data);
      setEmployees(roster);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    }
  }, [manager.teamId]);
  useEffect(() => { load().catch(() => {}); }, [load]);

  async function loadSamples() {
    setLoadingSample(true);
    setSampleError('');
    try {
      await loadSampleHistory(manager, employees);
      await load();
    } catch (e) {
      setSampleError(errorMessage(e));
    } finally {
      setLoadingSample(false);
    }
  }

  const facts = useMemo(() => (reviews && employees ? aggregateTeamReviews(reviews, employees, currentPeriod()) : null), [reviews, employees]);
  const cur = currentPeriod();

  if (error) return <p className="error page">Could not load reviews: {error}</p>;
  if (!reviews || !employees || !facts) return <p className="loading page">Loading team…</p>;

  const avgNow = facts.average;
  const previousFacts = aggregateTeamReviews(reviews, employees, shiftPeriod(cur, -1));
  const avgPrev = previousFacts.average;
  const flagged = reviews.filter((r) => r.period === cur && r.ai_check?.overridden).length;
  const declining = facts.byEmployee.filter((x) => x.change != null && x.change <= -0.5);
  const reviewedIds = facts.reviewedIds;

  const list = facts.byEmployee
    .filter(({ employee }) => employee.name.toLowerCase().includes(q.toLowerCase()) || employee.title.toLowerCase().includes(q.toLowerCase()))
    .filter(({ employee, change }) => filter === 'all' || (filter === 'pending' ? !reviewedIds.has(employee.id) : change != null && change <= -0.5));

  const sel = selected && employees.find((e) => e.id === selected);

  return (
    <div className="page">
      <div className="page-head row">
        <div>
          <h1>{facts.reviewedCount} of {employees.length} reviewed for {periodLabel(cur)}</h1>
          <p className="sub">Score each person 1–5 on three dimensions. The AI coach checks every comment against its scores before it is saved.</p>
        </div>
        <nav className="tabs" aria-label="Manager views">
          <button className={tab === 'team' ? 'on' : ''} onClick={() => setTab('team')}>Team</button>
          <button className={tab === 'calibration' ? 'on' : ''} onClick={() => setTab('calibration')}>Calibration</button>
          <button className={tab === 'ask' ? 'on' : ''} onClick={() => setTab('ask')}>Ask HR assistant</button>
        </nav>
      </div>

      <div className="progress" aria-hidden="true"><i style={{ width: `${employees.length ? (facts.reviewedCount / employees.length) * 100 : 0}%` }} /></div>

      <div className="stats">
        <button className="stat link" onClick={() => { setTab('team'); setFilter('pending'); }}><span>Still to review</span><b>{facts.notReviewed.length}</b></button>
        <div className="stat"><span>Team average this month</span><b>{avgNow != null ? avgNow.toFixed(2) : '—'}</b>{avgNow != null && avgPrev != null && <Delta value={avgNow - avgPrev} />}</div>
        <button className="stat link" onClick={() => { setTab('team'); setFilter('declining'); }}><span>Dropped ≥0.5 since last review</span><b>{declining.length}</b></button>
        <div className="stat"><span>Submitted despite AI mismatch flag</span><b>{flagged}</b></div>
      </div>

      {reviews.length === 0 && (
        <div className="msg warn">No reviews in the database yet.
          <button className="btn small" onClick={loadSamples} disabled={loadingSample}>
            {loadingSample ? 'Loading sample history…' : 'Load 3 months of sample history'}
          </button>
          {sampleError && <span className="error" role="alert">Could not load sample history: {sampleError}</span>}
        </div>
      )}

      {tab === 'ask' && <HRAssistant reviews={reviews} employees={employees} />}
      {tab === 'calibration' && <CalibrationReport reviews={reviews} employees={employees} />}

      {tab === 'team' && (
        <div className="mgr">
          <aside className="roster card">
            <input type="search" placeholder="Search name or role" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search team" />
            <div className="filters">
              {[['all', 'All'], ['pending', 'Not reviewed'], ['declining', 'Declining']].map(([k, l]) => (
                <button key={k} className={`chip ${filter === k ? 'strong' : ''}`} onClick={() => setFilter(k)}>{l}</button>
              ))}
            </div>
            <ul>
              {list.map(({ employee, last, change }) => (
                <li key={employee.id}>
                  <button className={`person ${selected === employee.id ? 'on' : ''}`} onClick={() => setSelected(employee.id)}>
                    <span className="pname">{employee.name}<small>{employee.title}</small></span>
                    <span className="pscore">
                      {last ? <Overall value={last.overall} /> : <span className="none">—</span>}
                      <Delta value={change} />
                    </span>
                    <span className={`status ${reviewedIds.has(employee.id) ? 'done' : 'todo'}`}>{reviewedIds.has(employee.id) ? 'Done' : 'To do'}</span>
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="empty">Nobody matches.</li>}
            </ul>
          </aside>
          <section className="detail">
            {sel ? (
              <EmployeeDetail key={sel.id} employee={sel} manager={manager}
                reviews={reviews.filter((r) => r.employee_id === sel.id).sort((a, b) => a.period.localeCompare(b.period))}
                onSaved={load} />
            ) : (
              <div className="card placeholder">
                <h3>Pick someone to review</h3>
                <p>Start with the {facts.notReviewed.length} people not yet reviewed for {periodLabel(cur)}:</p>
                <div className="chips">
                  {facts.notReviewed.map((e) => <button key={e.id} className="chip" onClick={() => setSelected(e.id)}>{e.name}</button>)}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function EmployeeDetail({ employee, manager, reviews, onSaved }) {
  const [trend, rerun] = useTrend(employee, reviews, false);
  return (
    <>
      <div className="detail-head">
        <h2>{employee.name}</h2><span className="sub">{employee.title}</span>
      </div>
      <ReviewForm employee={employee} manager={manager} history={reviews} onSaved={onSaved} />
      <TrendCard state={trend} onRun={rerun} title="AI trend summary & suggested actions" />
      {reviews.length > 0 && <section className="card"><h3>Score history</h3><TrendChart reviews={reviews} /></section>}
      <h3 className="section-title">Past reviews</h3>
      <Timeline reviews={reviews} />
    </>
  );
}
