// AI layer. Calls go, in order, to:
//   1. the Supabase Edge Function "ai" (holds a Groq/Gemini key server-side, see supabase/functions/ai)
//   2. Pollinations' free, keyless OpenAI-compatible endpoint
// Every feature also has a deterministic fallback so the tool never dead-ends when AI is down.
import { supabaseUrl } from './store.js';
import { EMPLOYEES } from './users.js';
import { currentPeriod, periodLabel } from './dates.js';

const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const PROXY = import.meta.env.VITE_AI_PROXY_URL || (supabaseUrl ? `${supabaseUrl}/functions/v1/ai` : null);
let proxyDown = false;

async function viaProxy(messages, json) {
  const res = await fetch(PROXY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ messages, json }),
  });
  if (!res.ok) {
    const err = new Error(`AI proxy ${res.status}`);
    err.missing = res.status === 404; // function not deployed
    throw err;
  }
  const data = await res.json();
  if (!data.text) throw new Error('AI proxy returned no text');
  return { text: data.text, provider: data.provider || 'edge function' };
}

async function viaPollinations(messages, json) {
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai', messages, temperature: 0.3, private: true,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Pollinations ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Pollinations returned no text');
  return { text, provider: 'Pollinations (free)' };
}

export async function chat(messages, { json = false } = {}) {
  if (PROXY && !proxyDown) {
    try { return await viaProxy(messages, json); } catch (e) {
      // Only stop using the proxy if it doesn't exist; provider errors (rate limits) are retried next call.
      if (e.missing) proxyDown = true;
      console.warn(e);
    }
  }
  return viaPollinations(messages, json);
}

function parseJson(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI did not return JSON');
  return JSON.parse(m[0]);
}

const fmtReview = (r) =>
  `${r.period} | quality ${r.output_quality}, attendance ${r.attendance}, teamwork ${r.teamwork} | "${r.comment}"`;

/* ---------- 1. Feedback coach: consistency + specificity check before a review is submitted ---------- */

export async function coachReview({ employee, scores, comment, history }) {
  const sys = `You are a calibration coach for a manager writing a monthly performance check-in.
Scores are 1-5 (1 = well below expectations, 3 = meets, 5 = exceptional) for Output Quality, Attendance and Teamwork.
Judge two things:
1. ALIGNMENT: does the tone and content of the comment match each score? Flag any dimension where the comment
   praises but the score is low (<=2), or criticises but the score is high (>=4), or where a dimension scored <=2 or 5
   is not mentioned at all (extreme scores need evidence).
2. SPECIFICITY: is the feedback concrete (named work, observable behaviour, impact, a next step) or vague?
Then rewrite the comment so it is specific, fair, matches the scores, keeps every fact the manager wrote,
invents no new facts (use [placeholder] where a concrete example is needed), and ends with one actionable next step.
Reply with JSON only:
{"alignment":"consistent"|"mismatch","mismatches":[{"dimension":"Output Quality|Attendance|Teamwork","note":"..."}],
 "specificity":1-5,"issues":["short, concrete problems with the draft"],"rewrite":"improved comment, max 90 words"}`;
  const user = `Employee: ${employee.name} (${employee.title})
Scores this month: Output Quality ${scores.output_quality}, Attendance ${scores.attendance}, Teamwork ${scores.teamwork}
Draft comment: """${comment}"""
Previous reviews (oldest first):
${history.length ? history.map(fmtReview).join('\n') : 'none'}`;
  try {
    const { text, provider } = await chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { json: true });
    const out = parseJson(text);
    return {
      alignment: out.alignment === 'mismatch' ? 'mismatch' : 'consistent',
      mismatches: Array.isArray(out.mismatches) ? out.mismatches : [],
      specificity: Number(out.specificity) || null,
      issues: Array.isArray(out.issues) ? out.issues : [],
      rewrite: typeof out.rewrite === 'string' ? out.rewrite : '',
      provider,
    };
  } catch (e) {
    console.warn('coach fallback', e);
    return { ...heuristicCheck(scores, comment), provider: 'offline rules (AI unavailable)' };
  }
}

const POS = /\b(great|excellent|outstanding|strong|fantastic|amazing|impressive|exceptional|reliable|helpful|solid|well done|exceeded|proactive)\b/gi;
const NEG = /\b(poor|late|missed|weak|lacking|struggl\w*|issues?|problems?|concern\w*|absent|sloppy|defects?|friction|needs? to improve|disappoint\w*)\b/gi;

export function heuristicCheck(scores, comment) {
  const pos = (comment.match(POS) || []).length;
  const neg = (comment.match(NEG) || []).length;
  const avg = (scores.output_quality + scores.attendance + scores.teamwork) / 3;
  const mismatches = [];
  if (avg <= 2.5 && pos > neg) mismatches.push({ dimension: 'Overall', note: 'Comment reads positive but the average score is low.' });
  if (avg >= 4 && neg > pos) mismatches.push({ dimension: 'Overall', note: 'Comment reads critical but the average score is high.' });
  const issues = [];
  const words = comment.trim().split(/\s+/).filter(Boolean).length;
  if (words < 15) issues.push('Comment is very short; add a concrete example and a next step.');
  if (!/\d|project|release|ticket|sprint|launch|review|meeting/i.test(comment)) issues.push('No specific work item or event is mentioned.');
  return { alignment: mismatches.length ? 'mismatch' : 'consistent', mismatches, specificity: words < 15 ? 1 : words < 40 ? 3 : 4, issues, rewrite: '' };
}

/* ---------- 2. Trend summary + improvement actions for one employee ---------- */

export async function summariseTrend(employee, reviews) {
  const recent = reviews.slice(-6);
  const sys = `You are an HR partner summarising an employee's monthly performance check-ins for the employee and their manager.
Use only the data given. Be specific: cite months, dimensions and what comments actually said. Warm, direct, no fluff.
Reply with JSON only:
{"trend":"improving"|"stable"|"declining"|"mixed","headline":"max 12 words",
 "summary":"2-3 sentences on the last 3 months in plain English",
 "strengths":["max 2"],"focus":["max 2 areas to improve, tied to the lowest or falling dimensions"],
 "actions":["2-3 concrete, doable next-month actions grounded in the comments"]}`;
  const user = `Employee: ${employee.name} (${employee.title})\nReviews, oldest first:\n${recent.map(fmtReview).join('\n')}`;
  try {
    const { text, provider } = await chat([{ role: 'system', content: sys }, { role: 'user', content: user }], { json: true });
    const o = parseJson(text);
    return { ...o, strengths: o.strengths || [], focus: o.focus || [], actions: o.actions || [], provider };
  } catch (e) {
    console.warn('trend fallback', e);
    return { ...heuristicTrend(recent), provider: 'offline rules (AI unavailable)' };
  }
}

const DIMS = [['output_quality', 'Output Quality'], ['attendance', 'Attendance'], ['teamwork', 'Teamwork']];

export function heuristicTrend(reviews) {
  const last = reviews.slice(-3);
  if (last.length < 2) return { trend: 'stable', headline: 'Not enough history yet', summary: 'A trend needs at least two monthly reviews.', strengths: [], focus: [], actions: [] };
  const first = last[0], end = last[last.length - 1];
  const delta = end.overall - first.overall;
  const trend = delta >= 0.5 ? 'improving' : delta <= -0.5 ? 'declining' : 'stable';
  const byDim = DIMS.map(([k, label]) => ({ label, v: end[k], d: end[k] - first[k] })).sort((a, b) => a.v - b.v);
  return {
    trend,
    headline: `Overall ${first.overall.toFixed(1)} → ${end.overall.toFixed(1)} over ${last.length} months`,
    summary: byDim[0].v === byDim[2].v
      ? `Scores are ${trend}. All three dimensions are at ${byDim[0].v}/5 in the latest review.`
      : `Scores are ${trend}. Strongest area is ${byDim[2].label} (${byDim[2].v}/5); weakest is ${byDim[0].label} (${byDim[0].v}/5).`,
    strengths: [byDim[2].label], focus: byDim[0].v < byDim[2].v ? [byDim[0].label] : [], actions: [],
  };
}

/* ---------- 3. HR assistant: plain-English questions over the whole team's data ---------- */

export function teamFacts(reviews, period = currentPeriod()) {
  const reviewed = new Set(reviews.filter((r) => r.period === period).map((r) => r.employee_id));
  const notReviewed = EMPLOYEES.filter((e) => !reviewed.has(e.id));
  const byEmp = EMPLOYEES.map((e) => {
    const rs = reviews.filter((r) => r.employee_id === e.id).sort((a, b) => a.period.localeCompare(b.period));
    const last = rs[rs.length - 1];
    const prev = rs[rs.length - 2];
    return { e, rs, last, change: last && prev ? last.overall - prev.overall : null };
  });
  return { period, reviewed: reviewed.size, notReviewed, byEmp };
}

export async function askHR(question, reviews) {
  const f = teamFacts(reviews);
  const roster = EMPLOYEES.map((e) => `${e.id} ${e.name} — ${e.title}`).join('\n');
  const rows = [...reviews]
    .sort((a, b) => a.period.localeCompare(b.period) || a.employee_name.localeCompare(b.employee_name))
    .map((r) => `${r.period} | ${r.employee_name} | Q${r.output_quality} A${r.attendance} T${r.teamwork} | avg ${Number(r.overall).toFixed(2)} | ${r.comment}`)
    .join('\n');
  const sys = `You are an HR assistant for a team of ${EMPLOYEES.length}. Answer the manager's question using ONLY the data below.
Today's month is ${periodLabel(f.period)} (${f.period}). Q = Output Quality, A = Attendance, T = Teamwork, scored 1-5.
Pre-computed facts you can trust:
- Reviewed this month: ${f.reviewed}/${EMPLOYEES.length}
- NOT reviewed this month: ${f.notReviewed.map((e) => e.name).join(', ') || 'nobody'}
Rules: name people explicitly; give numbers; keep it under 150 words; use short bullet lists for multiple people;
if the data cannot answer the question, say so. Never speculate about personal life, health or protected characteristics.

ROSTER:
${roster}

REVIEWS (period | name | scores | average | comment):
${rows}`;
  try {
    const { text, provider } = await chat([{ role: 'system', content: sys }, { role: 'user', content: question }]);
    return { text: text.trim(), provider };
  } catch (e) {
    console.warn('hr fallback', e);
    return {
      text: `The AI service is unreachable right now. Here is what I can compute without it:\n- ${f.reviewed}/${EMPLOYEES.length} reviewed for ${periodLabel(f.period)}\n- Not yet reviewed: ${f.notReviewed.map((e) => e.name).join(', ') || 'nobody'}`,
      provider: 'offline rules (AI unavailable)',
    };
  }
}
