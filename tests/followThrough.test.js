import test from 'node:test';
import assert from 'node:assert/strict';
import { extractNextStep, followUpHeuristic, followUpOf, nextStepOf, previousStepFor } from '../src/lib/followThrough.js';
import { buildSeed } from '../src/lib/seed.js';

test('finds the next step a comment sets, and ignores comments that set none', () => {
  assert.equal(extractNextStep('Solid month. Next step: document the API for the wider team.'), 'document the API for the wider team.');
  assert.equal(extractNextStep('Good month. Priya should start pairing with Sam on the API work.'), 'Priya should start pairing with Sam on the API work.');
  assert.equal(extractNextStep('Shipped solid work on billing; reliable attendance. Collaborated well.'), null);
  assert.equal(extractNextStep("Last month's goal on punctuality: clear progress. Focus on testing earlier."), 'Focus on testing earlier.');
});

test('prefers the next step saved with a review over re-reading its comment', () => {
  assert.equal(nextStepOf({ comment: 'Next step: a.', ai_check: { next_step: 'Run the retro' } }), 'Run the retro');
  assert.equal(nextStepOf({ comment: 'Next step: lead the next retro.' }), 'lead the next retro.');
  assert.equal(nextStepOf(null), null);
});

test('checks whether a review follows up the previous next step', () => {
  assert.equal(followUpHeuristic('improve meeting punctuality', 'Punctuality at meetings improved a lot.').status, 'addressed');
  assert.equal(followUpHeuristic('improve meeting punctuality', "Last month's goal: done.").status, 'addressed');
  assert.equal(followUpHeuristic('improve meeting punctuality', 'Great code quality this month.').status, 'not_mentioned');
  assert.equal(followUpHeuristic(null, 'Anything').status, 'none');
  const prev = { period: '2026-10', comment: 'Next step: improve meeting punctuality.' };
  const saved = { period: '2026-11', comment: 'Good month.', ai_check: { follow_up: { status: 'addressed', note: 'Covered in person.' } } };
  assert.equal(followUpOf(saved, prev).status, 'addressed');
  assert.equal(previousStepFor([saved, prev], '2026-12').review, saved);
  assert.equal(previousStepFor([saved, prev], '2026-11').step, 'improve meeting punctuality.');
});

test('sample history sets a next step every month and usually follows it up', () => {
  const employees = Array.from({ length: 20 }, (_, i) => ({ id: `e${String(i + 1).padStart(2, '0')}`, name: `P${i}` }));
  const rows = buildSeed(employees, { id: 'm', name: 'Alex', teamId: 't' }, new Date(2026, 11, 10));
  assert.ok(rows.every((r) => extractNextStep(r.comment)));
  const later = rows.filter((r) => r.period !== '2026-09');
  const followed = later.filter((r) => r.comment.startsWith("Last month's goal")).length;
  assert.ok(followed > later.length * 0.6 && followed < later.length);
});

test('prepares rule-based check-in questions from the latest review', async () => {
  const { rulePrep } = await import('../src/lib/checkInPrep.js');
  const { validatePrepOutput } = await import('../src/lib/aiValidation.js');
  const prep = rulePrep([
    { period: '2026-10', output_quality: 4, attendance: 3, teamwork: 4, comment: 'Good work.' },
    { period: '2026-11', output_quality: 3, attendance: 2, teamwork: 3, comment: 'Late starts. Next step: be on time for every stand-up.' },
  ]);
  assert.equal(prep.step, 'be on time for every stand-up.');
  assert.equal(prep.questions.length, 3);
  assert.match(prep.questions[0], /Attendance/);
  assert.deepEqual(rulePrep([]).questions, []);
  assert.throws(() => validatePrepOutput({ questions: ['Only one?'], reflection: ['x'] }));
  assert.deepEqual(validatePrepOutput({ questions: ['a?', 'b?'], reflection: ['c'] }).bring, []);
});
