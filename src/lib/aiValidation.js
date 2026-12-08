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
