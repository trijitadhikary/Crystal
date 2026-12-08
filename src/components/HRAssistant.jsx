import { useState } from 'react';
import { askHR } from '../lib/ai.js';
import { errorMessage } from '../lib/errors.js';
import { Provider } from './Bits.jsx';

const SUGGESTIONS = [
  "Who hasn't been reviewed this month?",
  'Whose scores have dropped over the last 3 months?',
  'Who are the top 3 performers and why?',
  'Which reviews have vague comments that need more detail?',
  'Is anyone struggling with attendance?',
  'Who would be a good mentor for teamwork?',
];

// Renders the assistant's plain-text answer, treating "- " lines as bullets. Text only, never HTML.
function Answer({ text }) {
  const blocks = [];
  let list = null;
  text.split('\n').forEach((line, i) => {
    const m = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    const clean = (s) => s.replace(/\*\*(.*?)\*\*/g, '$1');
    if (m) { if (!list) { list = []; blocks.push(<ul key={`u${i}`}>{list}</ul>); } list.push(<li key={i}>{clean(m[1])}</li>); }
    else { list = null; if (line.trim()) blocks.push(<p key={i}>{clean(line)}</p>); }
  });
  return <div className="answer">{blocks}</div>;
}

export default function HRAssistant({ reviews, employees }) {
  const [q, setQ] = useState('');
  const [thread, setThread] = useState([]);
  const [busy, setBusy] = useState(false);

  async function ask(question) {
    const text = (question ?? q).trim();
    if (!text || busy) return;
    setQ(''); setBusy(true);
    setThread((t) => [{ q: text, a: null }, ...t]);
    try {
      const res = await askHR(text, reviews, employees);
      setThread((t) => [{ q: text, a: res }, ...t.slice(1)]);
    } catch (error) {
      setThread((t) => [{ q: text, a: { text: `Could not answer: ${errorMessage(error)}`, provider: 'error' } }, ...t.slice(1)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hr">
      <form className="card ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <h3>Ask about your team in plain English</h3>
        <div className="ask-row">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Who hasn't been reviewed this month?" aria-label="Question" />
          <button className="btn primary" disabled={busy || !q.trim()}>{busy ? 'Thinking…' : 'Ask'}</button>
        </div>
        <div className="chips">{SUGGESTIONS.map((s) => <button type="button" key={s} className="chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}</div>
        <p className="hint">Answers use only the review data in this tool. Review counts are computed exactly and handed to the AI as facts.</p>
      </form>
      {thread.map((t, i) => (
        <div className="card qa" key={thread.length - i}>
          <p className="q">{t.q}</p>
          {t.a ? <><Answer text={t.a.text} /><Provider name={t.a.provider} /></> : <div className="skeleton"><i /><i /></div>}
        </div>
      ))}
    </section>
  );
}
