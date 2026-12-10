import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrationStats, ruleFindings, similarity } from '../src/lib/calibration.js';
import { validateCalibrationOutput, validateFollowUp, validateNextStep } from '../src/lib/aiValidation.js';

const employees = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cy' }];
const r = (employee_id, period, q, at, t, comment) => ({
  employee_id, employee_name: employees.find((e) => e.id === employee_id).name, period,
  output_quality: q, attendance: at, teamwork: t, comment,
});

test('computes scale use, halo, like-for-like drift and near-duplicates', () => {
  const same = 'Delivered the reporting work on time and helped the team with reviews every week.';
  const reviews = [
    r('a', '2026-09', 3, 3, 3, same), r('b', '2026-09', 3, 3, 3, same), r('c', '2026-09', 3, 4, 3, 'Varied month with a long and detailed comment about several projects and outcomes.'),
    r('a', '2026-10', 4, 4, 4, 'Better month. Next step: lead the retro.'), r('b', '2026-10', 3, 4, 3, 'Steady.'), r('c', '2026-10', 4, 4, 3, 'Good. Next step: pair with Ana.'),
    r('a', '2026-11', 4, 4, 5, 'Led the retro well, as agreed last month.'), r('b', '2026-11', 4, 4, 4, 'Fine.'), r('c', '2026-11', 5, 4, 4, 'Strong month on the API.'),
  ];
  const s = calibrationStats(reviews, employees);
  assert.deepEqual(s.periods, ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(s.distribution, [0, 0, 11, 14, 2]);
  assert.equal(s.identical, 4);
  assert.equal(s.rising, true);
  assert.equal(s.matched.people, 3);
  assert.equal(s.duplicatePairCount, 1);
  assert.equal(s.followThrough.withStep, 2);
  assert.equal(s.followThrough.addressed, 1);
  assert.equal(s.followThrough.missed[0].employee, 'Cy');
  const types = ruleFindings(s).map((f) => f.type);
  assert.ok(types.includes('spread') && types.includes('halo') && types.includes('duplicates') && types.includes('follow_through'));
  assert.equal(similarity(same, same), 1);
});

test('flags personality and personal-life wording, and ignores a part-done month for drift', () => {
  const reviews = [
    r('a', '2026-10', 3, 3, 3, 'Great work but the attitude in meetings needs to change.'),
    r('b', '2026-10', 2, 4, 3, 'Struggled with output, probably because of family stuff.'),
    r('a', '2026-11', 5, 5, 5, 'Excellent month.'),
  ];
  const s = calibrationStats(reviews, employees);
  assert.deepEqual(s.language.map((l) => l.category), ['personality', 'personal life']);
  assert.equal(s.rising, false);
});

test('keeps only AI wording flags that quote the real comment', () => {
  const reviews = [r('a', '2026-10', 3, 3, 3, 'Great work but the attitude in meetings needs to change.')];
  const out = validateCalibrationOutput({
    headline: 'One concern', summary: 'Mostly fine.', actions: ['Re-read Ana\'s review.'],
    findings: [{ type: 'language', severity: 'act', title: 'Personality wording', detail: 'One comment judges attitude.' }],
    language: [
      { employee: 'Ana', period: '2026-10', quote: 'the attitude in meetings', issue: 'Judges personality.', suggestion: 'Describe the behaviour.' },
      { employee: 'Ana', period: '2026-10', quote: 'is lazy', issue: 'Invented.', suggestion: 'n/a' },
    ],
  }, reviews);
  assert.equal(out.language.length, 1);
  assert.throws(() => validateCalibrationOutput({ headline: 'x', summary: 'y', actions: [], findings: [{ type: 'mood', severity: 'act', title: 't', detail: 'd' }] }, reviews));
});

test('validates the coach follow-up fields', () => {
  assert.deepEqual(validateFollowUp({ status: 'addressed', note: 'Mentions it.' }, true), { status: 'addressed', note: 'Mentions it.' });
  assert.deepEqual(validateFollowUp({ status: 'addressed', note: 'x' }, false), { status: 'none', note: '' });
  assert.equal(validateFollowUp({ status: 'none', note: '' }, true), null);
  assert.equal(validateFollowUp({ status: 'maybe', note: '' }, true), null);
  assert.equal(validateNextStep('Next step: lead the retro.'), 'lead the retro.');
  assert.equal(validateNextStep(''), null);
});

test('finds gendered pronouns in AI prose but not in labels or exact quotes', async () => {
  const { genderedPronouns, proseOf } = await import('../src/lib/aiValidation.js');
  assert.deepEqual(genderedPronouns(['By November his quality score fell.']), ['his']);
  assert.deepEqual(genderedPronouns(['Their output and other work improved; Sheila helped.']), []);
  const reply = JSON.stringify({ summary: 'Daniel slipped.', language: [{ quote: 'her attitude', issue: 'Judges personality.' }] });
  assert.deepEqual(genderedPronouns(proseOf(reply, true)), []);
  assert.deepEqual(genderedPronouns(proseOf('She did well.', false)), ['she']);
});
