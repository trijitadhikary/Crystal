import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJson, validateCoachOutput, validateTrendOutput } from '../src/lib/aiValidation.js';

test('parses JSON responses with or without a fenced code block', () => {
  assert.deepEqual(parseJson('{"ok":true}'), { ok: true });
  assert.deepEqual(parseJson('```json\n{"ok":true}\n```'), { ok: true });
  assert.throws(() => parseJson('not json'), /valid JSON/);
});

test('validates coach shape and rejects unsupported dimensions or invalid scores', () => {
  const result = {
    alignment: 'mismatch',
    mismatches: [{ dimension: 'Attendance', note: 'Comment lacks evidence.' }],
    specificity: 3,
    issues: ['Add a concrete example.'],
    rewrite: 'A clear review with a next step.',
  };
  assert.equal(validateCoachOutput(result), result);
  assert.throws(() => validateCoachOutput({ ...result, alignment: 'consistent' }), /does not match/);
  assert.throws(() => validateCoachOutput({ ...result, alignment: 'unknown' }), /alignment/);
  assert.throws(() => validateCoachOutput({ ...result, specificity: 8 }), /specificity/);
  assert.throws(() => validateCoachOutput({ ...result, mismatches: [{ dimension: 'Compensation', note: 'No.' }] }), /mismatch details/);
});

test('validates trend response fields and bounds lists', () => {
  const result = {
    trend: 'mixed',
    headline: 'Mixed scores across recent months',
    summary: 'Quality rose while teamwork declined.',
    strengths: ['Output Quality'],
    focus: ['Teamwork'],
    actions: ['Review collaboration goals.'],
  };
  assert.equal(validateTrendOutput(result), result);
  assert.throws(() => validateTrendOutput({ ...result, trend: 'unknown' }), /invalid trend/);
  assert.throws(() => validateTrendOutput({ ...result, actions: ['a', 'b', 'c', 'd'] }), /recommendations/);
});
