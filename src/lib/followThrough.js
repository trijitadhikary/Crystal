// Next-step follow-through: each review should end with one next step, and the following month's
// review should say how it went. These helpers work without the AI, so the timeline and the
// calibration report can use them on any review, including ones saved before this feature existed.

const SENTENCES = /[^.!?\n]+[.!?]*/g;
const EXPLICIT = /\b(next step|next month|goal for next|going forward|for the coming month|by next)\b/i;
const IMPLICIT = /\b(should|must|aim to|try to|needs? to|plan to|will|wants? to|is encouraged to|would benefit from)\b|^(focus|work|keep|start|try|aim|make|get|take|set|share|document|pair|improve|reduce|run|lead|own|book)\b/i;
const LOOKS_BACK = /\b(last month|previous (?:month|review|step|goal)|follow-?up)\b/i;
const STOP = new Set(('the and for with that this from into more each every their they them then than have has had was were are ' +
  'been being will would should could about after before during over under next month step goal team work make sure least ' +
  'once week one two keep start also just very much some what when your onto').split(' '));

const clean = (s) => s.replace(/^[\s\-–—:;,]+|[\s]+$/g, '').replace(/\s+/g, ' ');

// The forward-looking action in a review comment, or null when it sets none.
export function extractNextStep(comment) {
  if (typeof comment !== 'string' || !comment.trim()) return null;
  const sentences = (comment.match(SENTENCES) || []).map(clean).filter((s) => s && !LOOKS_BACK.test(s));
  const labelled = sentences.find((s) => /^\s*next steps?\s*[:\-–—]/i.test(s));
  const pick = labelled || [...sentences].reverse().find((s) => EXPLICIT.test(s)) || [...sentences].reverse().find((s) => IMPLICIT.test(s));
  if (!pick) return null;
  const step = clean(pick.replace(/^\s*next steps?\s*[:\-–—]\s*/i, ''));
  if (step.length < 8) return null;
  return step.length > 240 ? `${step.slice(0, 237)}…` : step;
}

// The next step a saved review set: the one recorded when it was saved, else read from its comment.
export function nextStepOf(review) {
  if (!review) return null;
  const saved = review.ai_check?.next_step;
  return typeof saved === 'string' && saved.trim() ? saved.trim() : extractNextStep(review.comment);
}

const stem = (w) => {
  let s = w.replace(/'s$/, '');
  if (s.length > 4) s = s.replace(/s$/, '');
  if (s.length > 5) s = s.replace(/(?:ing|ed|e)$/, '');
  return s;
};
const words = (s) => new Set((s.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).filter((w) => !STOP.has(w)).map(stem));

// Rule-based check: does a comment say anything about the previous month's next step?
export function followUpHeuristic(previousStep, comment) {
  if (!previousStep) return { status: 'none', note: 'The previous review set no clear next step.' };
  const text = typeof comment === 'string' ? comment : '';
  if (LOOKS_BACK.test(text) || /\b(as agreed|as planned|did (?:not|n't) happen|still open|made progress|progress on)\b/i.test(text)) {
    return { status: 'addressed', note: 'The comment refers back to last month.' };
  }
  const target = words(previousStep);
  const seen = words(text);
  const shared = [...target].filter((w) => seen.has(w));
  if (target.size && (shared.length >= 2 || shared.length / target.size >= 0.4)) {
    return { status: 'addressed', note: `The comment mentions ${shared.slice(0, 3).join(', ')}.` };
  }
  return { status: 'not_mentioned', note: 'The comment does not say how last month\'s next step went.' };
}

// The review before `period` for one employee, and the step it set.
export function previousStepFor(history, period) {
  const before = (history || []).filter((r) => r.period < period).sort((a, b) => a.period.localeCompare(b.period));
  const review = before[before.length - 1] || null;
  return { review, step: nextStepOf(review) };
}

// How a review followed up its predecessor: the saved AI verdict if there is one, else the rule-based check.
export function followUpOf(review, previousReview) {
  const step = nextStepOf(previousReview);
  if (!step) return { status: 'none', note: '', step: null };
  const saved = review?.ai_check?.follow_up;
  if (saved && ['addressed', 'not_mentioned'].includes(saved.status)) return { ...saved, step };
  return { ...followUpHeuristic(step, review?.comment), step };
}
