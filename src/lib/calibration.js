// Calibration and fairness: patterns that only show up across many reviews, never in a single one.
// Every number here is computed in code; the AI (in ai.js) only explains and prioritises them and
// reviews the wording of comments. The findings built here are also the offline fallback.
import { REVIEW_DIMENSIONS, overallScore } from './reviewMetrics.js';
import { followUpOf } from './followThrough.js';

const LABELS = { output_quality: 'Output Quality', attendance: 'Attendance', teamwork: 'Teamwork' };

// Words about personality rather than behaviour, or about personal life and protected characteristics.
// A hit is a prompt to re-read the comment, not proof of bias.
export const LANGUAGE_RULES = [
  { category: 'personality', pattern: /\b(attitude|abrasive|aggressive|emotional|bossy|pushy|shrill|lazy|arrogant|moody|temperamental|difficult person|not a (?:good )?(?:culture|cultural) fit|culture fit|personality)\b/i },
  { category: 'personal life', pattern: /\b(family|kids?|children|pregnan\w*|maternity|paternity|married|wife|husband|religio\w*|church|mosque|temple|accent|disabilit\w*|health|illness|sick|medical)\b/i },
];

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sd = (xs) => {
  const m = mean(xs);
  return xs.length > 1 ? Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) : 0;
};
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const wordCount = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;
const tokens = (s) => new Set((s || '').toLowerCase().match(/[a-z]{3,}/g) || []);
export function similarity(a, b) {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  x.forEach((w) => { if (y.has(w)) shared += 1; });
  return shared / (x.size + y.size - shared);
}
const overallOf = (r) => Number(r.overall ?? overallScore(r));

export function calibrationStats(reviews, employees, { months = 3, duplicateThreshold = 0.8 } = {}) {
  const periods = [...new Set(reviews.map((r) => r.period))].sort().slice(-months);
  const window = reviews.filter((r) => periods.includes(r.period)).sort((a, b) => a.period.localeCompare(b.period) || String(a.employee_name).localeCompare(String(b.employee_name)));
  const names = new Map(employees.map((e) => [e.id, e.name]));
  const nameOf = (r) => r.employee_name || names.get(r.employee_id) || r.employee_id;

  // 1. How the 1-5 scale is used.
  const all = window.flatMap((r) => REVIEW_DIMENSIONS.map((k) => Number(r[k])));
  const distribution = [1, 2, 3, 4, 5].map((n) => all.filter((x) => x === n).length);
  const middleShare = all.length ? (distribution[2] + distribution[3]) / all.length : 0;
  const dimensions = REVIEW_DIMENSIONS.map((k) => {
    const xs = window.map((r) => Number(r[k]));
    return { key: k, label: LABELS[k], average: xs.length ? round(mean(xs)) : null, spread: round(sd(xs)) };
  });

  // 2. Halo effect: all three scores identical, as if the person got one score copied three times.
  const identical = window.filter((r) => r.output_quality === r.attendance && r.attendance === r.teamwork).length;

  // 3. Drift in the team average, month by month. A month can be part-done, so the drift check
  // compares like with like: only people reviewed in every month of the window.
  const monthly = periods.map((p) => {
    const rs = window.filter((r) => r.period === p);
    return { period: p, count: rs.length, average: rs.length ? round(mean(rs.map(overallOf))) : null };
  });
  const everyMonth = employees.filter((e) => periods.every((p) => window.some((r) => r.employee_id === e.id && r.period === p))).map((e) => e.id);
  const matched = periods.map((p) => {
    const rs = window.filter((r) => r.period === p && everyMonth.includes(r.employee_id));
    return rs.length ? round(mean(rs.map(overallOf))) : null;
  });
  const rising = periods.length >= 3 && everyMonth.length >= 3 && matched.every((m, i) => i === 0 || m > matched[i - 1]);
  const drift = periods.length >= 2 && everyMonth.length ? round(matched[matched.length - 1] - matched[0]) : 0;

  // 4. Near-identical comments, for different people or different months.
  const duplicatePairs = [];
  for (let i = 0; i < window.length; i += 1) {
    for (let j = i + 1; j < window.length; j += 1) {
      const s = similarity(window[i].comment, window[j].comment);
      if (s >= duplicateThreshold) {
        duplicatePairs.push({ a: { employee: nameOf(window[i]), period: window[i].period }, b: { employee: nameOf(window[j]), period: window[j].period }, similarity: round(s) });
      }
    }
  }
  const commentsWithTwin = new Set(duplicatePairs.flatMap((p) => [`${p.a.employee}|${p.a.period}`, `${p.b.employee}|${p.b.period}`])).size;
  duplicatePairs.sort((x, y) => y.similarity - x.similarity);

  // 5. How much written feedback each person gets.
  const perPerson = employees.map((e) => {
    const rs = window.filter((r) => r.employee_id === e.id);
    return { employee: e.name, reviews: rs.length, words: rs.length ? Math.round(mean(rs.map((r) => wordCount(r.comment)))) : null };
  }).filter((p) => p.reviews > 0);
  const medianWords = median(perPerson.map((p) => p.words));
  const thinFeedback = medianWords ? perPerson.filter((p) => p.words < medianWords * 0.6).sort((a, b) => a.words - b.words) : [];

  // 6. Wording to re-read.
  const language = window.flatMap((r) => LANGUAGE_RULES.flatMap(({ category, pattern }) => {
    const m = (r.comment || '').match(pattern);
    return m ? [{ employee: nameOf(r), period: r.period, term: m[0], category }] : [];
  }));

  // 7. Reviews saved even though the AI coach said scores and comment disagreed.
  const overrides = window.filter((r) => r.ai_check?.overridden).map((r) => ({ employee: nameOf(r), period: r.period }));

  // 8. Follow-through on last month's next step.
  const byEmployee = new Map();
  reviews.forEach((r) => byEmployee.set(r.employee_id, [...(byEmployee.get(r.employee_id) || []), r]));
  const followUps = window.flatMap((r) => {
    const history = (byEmployee.get(r.employee_id) || []).filter((x) => x.period < r.period).sort((a, b) => a.period.localeCompare(b.period));
    const f = followUpOf(r, history[history.length - 1]);
    return f.status === 'none' ? [] : [{ employee: nameOf(r), period: r.period, status: f.status, step: f.step }];
  });
  const addressed = followUps.filter((f) => f.status === 'addressed').length;

  return {
    periods,
    reviewCount: window.length,
    scoreCount: all.length,
    distribution,
    middleShare: round(middleShare),
    extremes: distribution[0] + distribution[1] + distribution[4],
    dimensions,
    identical,
    identicalShare: window.length ? round(identical / window.length) : 0,
    monthly,
    matched: { people: everyMonth.length, averages: matched },
    drift,
    rising,
    duplicatePairs: duplicatePairs.slice(0, 8),
    duplicatePairCount: duplicatePairs.length,
    commentsWithTwin,
    medianWords,
    thinFeedback,
    language,
    overrides,
    followThrough: { withStep: followUps.length, addressed, missed: followUps.filter((f) => f.status === 'not_mentioned') },
  };
}

const pct = (x) => `${Math.round(x * 100)}%`;

// Plain findings from the numbers alone. Shown when the AI is unavailable, and given to the AI as its starting point.
export function ruleFindings(s) {
  const f = [];
  if (!s.reviewCount) return f;
  if (s.middleShare >= 0.8) {
    f.push({ type: 'spread', severity: 'watch', title: 'Scores bunch in the middle', detail: `${pct(s.middleShare)} of all scores are a 3 or a 4, so the scale barely separates strong and weak work.` });
  } else {
    f.push({ type: 'spread', severity: 'ok', title: 'The whole scale is in use', detail: `${pct(s.middleShare)} of scores are a 3 or a 4, with ${s.extremes} scores of 1, 2 or 5.` });
  }
  const flat = s.dimensions.filter((d) => d.spread < 0.5);
  if (flat.length) f.push({ type: 'spread', severity: 'watch', title: `${flat.map((d) => d.label).join(' and ')} barely varies`, detail: `Scores differ by less than half a point on average (spread ${flat.map((d) => d.spread).join(', ')}), so this dimension says little about who is doing well.` });
  if (s.identicalShare >= 0.4) f.push({ type: 'halo', severity: 'watch', title: 'Many reviews give one score three times', detail: `${s.identical} of ${s.reviewCount} reviews (${pct(s.identicalShare)}) score all three dimensions the same, which can mean they are not judged separately.` });
  if (s.rising && s.drift >= 0.3) f.push({ type: 'drift', severity: 'watch', title: 'Team average rises every month', detail: `For the ${s.matched.people} people reviewed in every month, the average went ${s.matched.averages.map((a) => a.toFixed(2)).join(' → ')}. Check the comments show matching improvement, not gradual score inflation.` });
  if (s.duplicatePairCount) f.push({ type: 'duplicates', severity: s.commentsWithTwin >= s.reviewCount / 3 ? 'act' : 'watch', title: 'Near-identical comments', detail: `${s.commentsWithTwin} of ${s.reviewCount} comments closely match another comment (${s.duplicatePairCount} pairs), e.g. ${s.duplicatePairs[0].a.employee} (${s.duplicatePairs[0].a.period}) and ${s.duplicatePairs[0].b.employee} (${s.duplicatePairs[0].b.period}).` });
  if (s.thinFeedback.length) f.push({ type: 'depth', severity: 'watch', title: 'Some people get much less written feedback', detail: `${s.thinFeedback.map((p) => `${p.employee} (${p.words} words)`).join(', ')} get under 60% of the typical ${s.medianWords} words per comment.` });
  if (s.language.length) f.push({ type: 'language', severity: 'act', title: 'Wording to re-read', detail: `${s.language.length} comment${s.language.length === 1 ? '' : 's'} mention personality or personal life, e.g. "${s.language[0].term}" for ${s.language[0].employee} (${s.language[0].period}).` });
  if (s.overrides.length) f.push({ type: 'overrides', severity: 'watch', title: 'Saved despite a mismatch flag', detail: `${s.overrides.length} review${s.overrides.length === 1 ? ' was' : 's were'} saved after the coach said the scores and comment disagree: ${s.overrides.map((o) => `${o.employee} (${o.period})`).join(', ')}.` });
  const ft = s.followThrough;
  if (ft.withStep) {
    const rate = ft.addressed / ft.withStep;
    f.push({ type: 'follow_through', severity: rate >= 0.7 ? 'ok' : rate >= 0.4 ? 'watch' : 'act', title: 'Follow-through on next steps', detail: `${ft.addressed} of ${ft.withStep} reviews say how the previous month's next step went (${pct(rate)}).` });
  } else {
    f.push({ type: 'follow_through', severity: 'watch', title: 'No next steps to follow up', detail: 'None of the earlier reviews set a clear next step, so there is nothing to follow up. End each comment with one concrete action.' });
  }
  const rank = { act: 0, watch: 1, ok: 2 };
  return f.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function ruleReport(s) {
  const findings = ruleFindings(s);
  const concerns = findings.filter((x) => x.severity !== 'ok').length;
  return {
    headline: concerns ? `${concerns} pattern${concerns === 1 ? '' : 's'} worth a look across ${s.reviewCount} reviews` : `No calibration concerns across ${s.reviewCount} reviews`,
    summary: 'These checks are computed from the scores and comments alone.',
    findings,
    language: s.language.slice(0, 5).map((l) => ({ employee: l.employee, period: l.period, quote: l.term, issue: `Mentions ${l.category}.`, suggestion: 'Describe the observable behaviour and its effect on the work instead.' })),
    actions: [],
  };
}
