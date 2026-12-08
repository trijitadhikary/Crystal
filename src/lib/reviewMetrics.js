export const REVIEW_DIMENSIONS = ['output_quality', 'attendance', 'teamwork'];

export function overallScore(review) {
  if (!review || REVIEW_DIMENSIONS.some((key) => !Number.isInteger(Number(review[key])) || Number(review[key]) < 1 || Number(review[key]) > 5)) return null;
  return Math.round(REVIEW_DIMENSIONS.reduce((total, key) => total + Number(review[key]), 0) / 3 * 100) / 100;
}

export function validateReviewPayload(review) {
  if (!review || typeof review !== 'object') throw new Error('Review data is required.');
  if (!review.employee_id || !review.manager_id || !review.team_id) throw new Error('Review must belong to an authenticated manager, team, and employee.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(review.period || '')) throw new Error('Review month must use YYYY-MM format.');
  if (REVIEW_DIMENSIONS.some((key) => !Number.isInteger(review[key]) || review[key] < 1 || review[key] > 5)) {
    throw new Error('Each review score must be an integer from 1 to 5.');
  }
  if (typeof review.comment !== 'string' || review.comment.trim().length < 10 || review.comment.length > 5000) {
    throw new Error('Comment must contain 10 to 5000 characters.');
  }
  return review;
}

export function aggregateTeamReviews(reviews, employees, period) {
  const currentByEmployee = new Map();
  reviews.filter((review) => review.period === period)
    .forEach((review) => currentByEmployee.set(review.employee_id, review));
  const current = [...currentByEmployee.values()];
  const reviewedIds = new Set(current.map((review) => review.employee_id));
  const byEmployee = employees.map((employee) => {
    const history = reviews
      .filter((review) => review.employee_id === employee.id)
      .slice()
      .sort((a, b) => a.period.localeCompare(b.period));
    const last = history[history.length - 1] || null;
    const previous = history[history.length - 2] || null;
    const change = last && previous
      ? Number(last.overall ?? overallScore(last)) - Number(previous.overall ?? overallScore(previous))
      : null;
    return { employee, history, last, change };
  });
  const average = current.length
    ? current.reduce((sum, review) => sum + Number(review.overall ?? overallScore(review)), 0) / current.length
    : null;

  return {
    period,
    reviewedIds,
    reviewedCount: reviewedIds.size,
    notReviewed: employees.filter((employee) => !reviewedIds.has(employee.id)),
    byEmployee,
    average,
  };
}

export function heuristicTrend(reviews) {
  const ordered = [...reviews].sort((a, b) => a.period.localeCompare(b.period)).slice(-3);
  if (ordered.length < 2) {
    return { trend: 'stable', headline: 'Not enough history yet', summary: 'A trend needs at least two monthly reviews.', strengths: [], focus: [], actions: [] };
  }
  const withOverall = ordered.map((review) => ({ ...review, overall: Number(review.overall ?? overallScore(review)) }));
  const first = withOverall[0];
  const end = withOverall[withOverall.length - 1];
  const delta = end.overall - first.overall;
  const changes = ['overall', ...REVIEW_DIMENSIONS]
    .flatMap((key) => withOverall.slice(1).map((review, index) => Number(review[key]) - Number(withOverall[index][key])));
  const movedUp = changes.some((change) => change >= 0.5);
  const movedDown = changes.some((change) => change <= -0.5);
  const trend = movedUp && movedDown ? 'mixed' : delta >= 0.5 ? 'improving' : delta <= -0.5 ? 'declining' : 'stable';
  const labels = [['output_quality', 'Output Quality'], ['attendance', 'Attendance'], ['teamwork', 'Teamwork']];
  const byDimension = labels.map(([key, label]) => ({ label, score: Number(end[key]) })).sort((a, b) => a.score - b.score);
  return {
    trend,
    headline: `Overall ${first.overall.toFixed(1)} → ${end.overall.toFixed(1)} over ${withOverall.length} months`,
    summary: byDimension[0].score === byDimension[2].score
      ? `Scores are ${trend}. All three dimensions are at ${byDimension[0].score}/5 in the latest review.`
      : `Scores are ${trend}. Strongest area is ${byDimension[2].label} (${byDimension[2].score}/5); weakest is ${byDimension[0].label} (${byDimension[0].score}/5).`,
    strengths: [byDimension[2].label],
    focus: byDimension[0].score < byDimension[2].score ? [byDimension[0].label] : [],
    actions: [],
  };
}
