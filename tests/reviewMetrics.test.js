import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateTeamReviews, heuristicTrend, overallScore, validateReviewPayload } from '../src/lib/reviewMetrics.js';

const row = (period, output_quality, attendance, teamwork, employee_id = 'e01') => ({
  period, output_quality, attendance, teamwork, employee_id,
});

test('aggregates only the selected month and tracks completion once per employee', () => {
  const employees = [{ id: 'e01', name: 'Priya' }, { id: 'e02', name: 'Marcus' }];
  const result = aggregateTeamReviews([
    row('2026-10', 2, 2, 2),
    row('2026-11', 3, 3, 3),
    row('2026-11', 4, 4, 4),
    row('2026-11', 5, 5, 5, 'e02'),
  ], employees, '2026-11');

  assert.equal(result.reviewedCount, 2);
  assert.equal(result.notReviewed.length, 0);
  assert.equal(result.average, 4.5);
  assert.equal(result.byEmployee[0].change, 1);
});

test('calculates scores and chronological trends from unsorted reviews', () => {
  const reviews = [
    row('2026-03', 4, 3, 4),
    row('2026-01', 2, 2, 2),
    row('2026-02', 3, 3, 3),
  ];
  assert.equal(overallScore(reviews[0]), 3.67);
  assert.equal(heuristicTrend(reviews).trend, 'improving');
  assert.equal(heuristicTrend([reviews[0]]).trend, 'stable');
  assert.equal(overallScore(row('2026-03', 6, 3, 4)), null);
});

test('marks opposing score movements as a mixed trend', () => {
  const reviews = [
    row('2026-01', 3, 3, 3),
    row('2026-02', 4, 2, 3),
    row('2026-03', 4, 2, 3),
  ];
  assert.equal(heuristicTrend(reviews).trend, 'mixed');
});

test('rejects invalid review payloads instead of persisting them', () => {
  const valid = {
    employee_id: 'e01', manager_id: 'auth-user-id', team_id: 'engineering',
    period: '2026-12', output_quality: 4, attendance: 3, teamwork: 5, comment: 'Specific review feedback.',
  };
  assert.equal(validateReviewPayload(valid), valid);
  assert.throws(() => validateReviewPayload({ ...valid, attendance: 6 }), /integer from 1 to 5/);
  assert.throws(() => validateReviewPayload({ ...valid, period: '2026-13' }), /YYYY-MM/);
  assert.throws(() => validateReviewPayload({ ...valid, comment: 'short' }), /10 to 5000/);
  assert.throws(() => validateReviewPayload({ ...valid, team_id: '' }), /authenticated manager/);
});
