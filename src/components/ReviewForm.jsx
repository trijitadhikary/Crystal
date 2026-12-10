import { useEffect, useState } from 'react';
import { DIMENSIONS, SCALE, Provider } from './Bits.jsx';
import { coachReview, refineFeedback } from '../lib/ai.js';
import { saveReview } from '../lib/store.js';
import { currentPeriod, shiftPeriod, periodLabel } from '../lib/dates.js';
import { errorMessage } from '../lib/errors.js';
import { extractNextStep, previousStepFor } from '../lib/followThrough.js';

const blank = { output_quality: 0, attendance: 0, teamwork: 0 };

export default function ReviewForm({ employee, manager, history, onSaved }) {
  const cur = currentPeriod();
  const [period, setPeriod] = useState(cur);
  const existing = history.find((r) => r.period === period);
  const [scores, setScores] = useState(blank);
  const [comment, setComment] = useState('');
  const [coach, setCoach] = useState(null);       // last AI check result
  const [refinement, setRefinement] = useState(null);
  const [checkedText, setCheckedText] = useState(''); // what the last check was run on
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);

  // Load an existing review for the chosen month, or start empty.
  useEffect(() => {
    setScores(existing ? { output_quality: existing.output_quality, attendance: existing.attendance, teamwork: existing.teamwork } : blank);
    setComment(existing ? existing.comment : '');
    setCoach(existing?.ai_check ? { ...existing.ai_check, next_step: existing.ai_check.next_step || extractNextStep(existing.comment) } : null);
    setRefinement(null);
    setCheckedText(existing?.ai_check ? key(existing, existing.comment) : '');
  }, [employee.id, period, existing?.id]); // eslint-disable-line
  useEffect(() => setMsg(null), [employee.id, period]);

  const key = (s, c) => `${s.output_quality}${s.attendance}${s.teamwork}|${c.trim()}`;
  const complete = DIMENSIONS.every((d) => scores[d.key] > 0) && comment.trim().length >= 10;
  const stale = coach && checkedText !== key(scores, comment);
  const prior = history
    .filter((r) => r.period < period)
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-3);
  const { review: prevReview, step: prevStep } = previousStepFor(history, period);

  async function runCoach() {
    setBusy('coach'); setMsg(null);
    try {
      const res = await coachReview({ employee, scores, comment, history: prior, previousStep: prevStep });
      setCoach(res);
      setCheckedText(key(scores, comment));
      return res;
    } catch (err) {
      setMsg({ type: 'error', text: `AI check failed: ${errorMessage(err)}` });
      return null;
    } finally {
      setBusy('');
    }
  }

  async function runRefinement() {
    setBusy('refine');
    setMsg(null);
    setRefinement(null);
    try {
      setRefinement(await refineFeedback({ employee, scores, comment: comment.trim() }));
    } catch (err) {
      setMsg({ type: 'error', text: `Feedback refinement failed: ${errorMessage(err)}` });
    } finally {
      setBusy('');
    }
  }

  async function submit(e, force = false) {
    e?.preventDefault();
    if (!complete) { setMsg({ type: 'error', text: 'Score all three dimensions and write a comment of at least a sentence.' }); return; }
    let check = coach;
    if (!check || stale) check = await runCoach();
    if (!check) return;
    if (check.alignment === 'mismatch' && !force) {
      setMsg({ type: 'warn', text: 'The AI coach thinks the comment and scores disagree. Review the flags below, then submit anyway or adjust.' });
      return;
    }
    setBusy('save');
    try {
      const saved = await saveReview({
        employee_id: employee.id, employee_name: employee.name,
        manager_id: manager.id, manager_name: manager.name, team_id: manager.teamId,
        period, ...scores, comment: comment.trim(),
        ai_check: {
          alignment: check.alignment, mismatches: check.mismatches, specificity: check.specificity, provider: check.provider,
          overridden: check.alignment === 'mismatch' && force,
          next_step: check.next_step || extractNextStep(comment) || null,
          follow_up: prevStep && check.follow_up && check.follow_up.status !== 'none' ? { status: check.follow_up.status, note: check.follow_up.note } : null,
        },
      });
      setMsg({ type: 'ok', text: `Saved ${employee.name}'s ${periodLabel(period)} review.` });
      if (onSaved) {
        try {
          await onSaved(saved);
        } catch (err) {
          setMsg({ type: 'error', text: `Saved review, but refresh failed: ${errorMessage(err)}` });
        }
      }
    } catch (err) {
      setMsg({ type: 'error', text: `Could not save: ${errorMessage(err)}` });
    } finally {
      setBusy('');
    }
  }

  return (
    <form className="card review-form" onSubmit={submit}>
      <div className="card-head">
        <h3>{existing ? 'Update review' : 'New review'}</h3>
        <select aria-label="Review month" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {[0, -1, -2].map((d) => { const p = shiftPeriod(cur, d); return <option key={p} value={p}>{periodLabel(p)}{history.some((r) => r.period === p) ? ' ✓' : ''}</option>; })}
        </select>
      </div>

      <ul className="scale-guide" aria-label="Score guide">
        {[1, 2, 3, 4, 5].map((n) => <li key={n}><b>{n}</b>{SCALE[n]}</li>)}
      </ul>

      {DIMENSIONS.map((d) => (
        <fieldset key={d.key} className="scale">
          <legend>{d.label}</legend>
          <div className="scale-row">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`seg s${n} ${scores[d.key] === n ? 'on' : ''}`}>
                <input type="radio" name={d.key} value={n} checked={scores[d.key] === n} onChange={() => { setScores({ ...scores, [d.key]: n }); setRefinement(null); setMsg(null); }} />
                <b>{n}</b><span>{SCALE[n]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      {prevReview && (
        <div className={`prev-step ${prevStep ? '' : 'none'}`}>
          {prevStep ? (
            <>
              <h4>Next step set in {periodLabel(prevReview.period)}</h4>
              <p>“{prevStep}”</p>
              <span className="hint">Say how this went, and end with a new next step. The AI coach checks both.</span>
            </>
          ) : (
            <span className="hint">The {periodLabel(prevReview.period)} review didn't set a clear next step. End this one with one, so next month's review can follow it up.</span>
          )}
        </div>
      )}

      <label htmlFor="comment" className="lbl">Comment</label>
      <textarea id="comment" rows={5} value={comment}
        onChange={(e) => { setComment(e.target.value); setRefinement(null); setMsg(null); }}
        placeholder="What did they deliver, how did they work with others, and what should they do next month?" />

      <div className="form-actions">
        <button type="button" className="btn" onClick={runRefinement} disabled={!complete || !!busy}>
          {busy === 'refine' ? 'Refining…' : 'Refine feedback'}
        </button>
        <button type="button" className="btn" onClick={runCoach} disabled={!complete || !!busy}>
          {busy === 'coach' ? 'Checking…' : 'Check with AI coach'}
        </button>
        <button type="submit" className="btn primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : existing ? 'Update review' : 'Submit review'}</button>
      </div>

      {msg && (
        <div className={`msg ${msg.type}`} role={msg.type === 'error' ? 'alert' : 'status'}>
          {msg.text}
          {msg.type === 'warn' && <button type="button" className="btn small" onClick={(e) => submit(e, true)}>Submit anyway</button>}
        </div>
      )}

      {refinement && (
        <div className="rewrite">
          <h4>Polished draft</h4>
          <p>{refinement.rewrite}</p>
          <button type="button" className="btn small" onClick={() => {
            setComment(refinement.rewrite);
            setCoach(null);
            setCheckedText('');
            setRefinement(null);
            setMsg(null);
          }}>Use polished text</button>
          <Provider name={refinement.provider} />
        </div>
      )}

      {coach && (
        <div className={`coach ${coach.alignment}`}>
          <div className="coach-head">
            <b>{coach.alignment === 'mismatch' ? 'Scores and comment disagree' : 'Scores and comment are consistent'}</b>
            {coach.specificity && <span className="spec">Specificity {coach.specificity}/5</span>}
            {stale && <span className="stale">edited since check</span>}
          </div>
          {coach.mismatches?.length > 0 && (
            <ul className="flags">{coach.mismatches.map((m, i) => <li key={i}><b>{m.dimension}:</b> {m.note}</li>)}</ul>
          )}
          {coach.follow_up && coach.follow_up.status !== 'none' && (
            <p className={`follow ${coach.follow_up.status}`}>
              <b>{coach.follow_up.status === 'addressed' ? '✓ Follows up last month’s next step.' : '○ Doesn’t say how last month’s next step went.'}</b>
              {coach.follow_up.note ? ` ${coach.follow_up.note}` : ''}
            </p>
          )}
          {coach.next_step
            ? <p className="follow next"><b>Next step this review sets:</b> {coach.next_step}</p>
            : coach.alignment && <p className="follow not_mentioned"><b>○ No clear next step yet.</b> End the comment with one concrete action for next month.</p>}
          {coach.issues?.length > 0 && <ul className="issues">{coach.issues.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          {coach.rewrite && (
            <div className="rewrite">
              <h4>Suggested rewrite</h4>
              <p>{coach.rewrite}</p>
              <button type="button" className="btn small" onClick={() => { setComment(coach.rewrite); setMsg(null); }}>Use this text</button>
              <span className="hint"> Replace any [placeholder] with a real example before submitting.</span>
            </div>
          )}
          <Provider name={coach.provider} />
        </div>
      )}
    </form>
  );
}
