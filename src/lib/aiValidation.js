const DIMENSIONS = new Set(['Output Quality', 'Attendance', 'Teamwork']);
const stringList = (value, limit, maxLength) =>
  Array.isArray(value) && value.length <= limit && value.every((item) => typeof item === 'string' && item.trim() && item.length <= maxLength);

export function parseJson(text) {
  if (typeof text !== 'string') throw new Error('AI response must be text.');
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error('AI did not return valid JSON.');
  }
}

export function validateCoachOutput(output) {
  if (!output || !['consistent', 'mismatch'].includes(output.alignment)) throw new Error('AI coach returned an invalid alignment.');
  if (!Array.isArray(output.mismatches) || output.mismatches.length > 3 || !output.mismatches.every((item) =>
    item && DIMENSIONS.has(item.dimension) && typeof item.note === 'string' && item.note.trim() && item.note.length <= 500)) {
    throw new Error('AI coach returned invalid mismatch details.');
  }
  if ((output.alignment === 'consistent') !== (output.mismatches.length === 0)) {
    throw new Error('AI coach alignment does not match its mismatch details.');
  }
  if (!Number.isInteger(output.specificity) || output.specificity < 1 || output.specificity > 5) throw new Error('AI coach returned an invalid specificity score.');
  if (!stringList(output.issues, 10, 500)) throw new Error('AI coach returned invalid feedback issues.');
  if (typeof output.rewrite !== 'string' || output.rewrite.length > 1500) throw new Error('AI coach returned an invalid rewrite.');
  return output;
}

export function validateTrendOutput(output) {
  if (!output || !['improving', 'stable', 'declining', 'mixed'].includes(output.trend)) throw new Error('AI returned an invalid trend.');
  if (typeof output.headline !== 'string' || !output.headline.trim() || output.headline.length > 120) throw new Error('AI returned an invalid trend headline.');
  if (typeof output.summary !== 'string' || !output.summary.trim() || output.summary.length > 1000) throw new Error('AI returned an invalid trend summary.');
  if (!stringList(output.strengths, 2, 200) || !stringList(output.focus, 2, 200) || !stringList(output.actions, 3, 300)) {
    throw new Error('AI returned invalid trend recommendations.');
  }
  return output;
}

const FOLLOW_UP = ['addressed', 'not_mentioned', 'none'];

// Coach output fields for next-step follow-through. Missing or malformed fields return null so the
// caller can fill them from the rule-based check instead of discarding the whole coach answer.
export function validateFollowUp(value, hadPreviousStep) {
  if (!value || !FOLLOW_UP.includes(value.status) || typeof value.note !== 'string' || value.note.length > 400) return null;
  if (!hadPreviousStep) return { status: 'none', note: '' };
  if (value.status === 'none') return null;
  return { status: value.status, note: value.note.trim() };
}

export function validateNextStep(value) {
  if (typeof value !== 'string') return null;
  const step = value.trim().replace(/^next steps?\s*[:\-–—]\s*/i, '');
  return step.length >= 8 && step.length <= 300 ? step : null;
}

const FINDING_TYPES = new Set(['spread', 'halo', 'drift', 'duplicates', 'depth', 'language', 'overrides', 'follow_through']);
const SEVERITIES = new Set(['ok', 'watch', 'act']);

// Calibration report. Language flags are kept only when the quote really appears in that person's
// comment for that month, so the AI cannot put words in a manager's mouth.
export function validateCalibrationOutput(output, reviews) {
  if (!output || typeof output.headline !== 'string' || !output.headline.trim() || output.headline.length > 160) throw new Error('AI returned an invalid calibration headline.');
  if (typeof output.summary !== 'string' || !output.summary.trim() || output.summary.length > 1200) throw new Error('AI returned an invalid calibration summary.');
  if (!Array.isArray(output.findings) || output.findings.length > 8 || !output.findings.every((f) =>
    f && FINDING_TYPES.has(f.type) && SEVERITIES.has(f.severity) &&
    typeof f.title === 'string' && f.title.trim() && f.title.length <= 120 &&
    typeof f.detail === 'string' && f.detail.trim() && f.detail.length <= 600)) {
    throw new Error('AI returned invalid calibration findings.');
  }
  if (!stringList(output.actions, 4, 300)) throw new Error('AI returned invalid calibration actions.');
  const language = Array.isArray(output.language) ? output.language : [];
  const grounded = language.slice(0, 6).filter((l) => {
    if (!l || [l.employee, l.period, l.quote, l.issue, l.suggestion].some((x) => typeof x !== 'string' || !x.trim() || x.length > 400)) return false;
    const review = reviews.find((r) => r.employee_name === l.employee && r.period === l.period);
    return !!review && review.comment.toLowerCase().includes(l.quote.toLowerCase().replace(/^["“]|["”]$/g, '').trim());
  });
  const rank = { act: 0, watch: 1, ok: 2 };
  return { ...output, findings: [...output.findings].sort((a, b) => rank[a.severity] - rank[b.severity]), language: grounded };
}

// Gendered pronouns the prompts forbid: people are referred to by first name or "they".
const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/gi;
// Fields that hold labels or exact quotes of a manager's comment, which must not be reworded.
const NOT_PROSE = new Set(['quote', 'employee', 'period', 'dimension', 'type', 'severity', 'status', 'alignment', 'trend']);

export function genderedPronouns(texts) {
  const found = new Set();
  for (const text of texts) for (const m of String(text).matchAll(GENDERED)) found.add(m[0].toLowerCase());
  return [...found];
}

// Every piece of prose in an AI reply: all strings in a JSON reply except labels and quotes, or the whole text.
export function proseOf(text, json) {
  if (!json) return [text];
  const out = [];
  const walk = (value, key) => {
    if (typeof value === 'string') { if (!NOT_PROSE.has(key)) out.push(value); }
    else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(v, k));
  };
  try { walk(parseJson(text)); } catch { return [text]; }
  return out;
}

export function validatePrepOutput(output) {
  if (!output || !stringList(output.questions, 3, 300) || output.questions.length < 2) throw new Error('AI returned invalid check-in questions.');
  if (!stringList(output.reflection, 3, 300) || output.reflection.length < 1) throw new Error('AI returned invalid reflection prompts.');
  if (!stringList(output.bring ?? [], 2, 300)) throw new Error('AI returned invalid evidence suggestions.');
  return { questions: output.questions, reflection: output.reflection, bring: output.bring ?? [] };
}
