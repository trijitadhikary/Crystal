// Deterministic sample history so trends, summaries and the HR assistant have data to work with.
// Covers the three months before the current one, plus about half the team in the current month.
import { currentPeriod, shiftPeriod } from './dates.js';

// Per-employee story: starting level per dimension and a monthly drift.
const PROFILES = {
  e01: { base: [4, 5, 4], drift: [0.3, 0, 0.2] },
  e02: { base: [3, 4, 3], drift: [0.4, 0, 0.3] },
  e03: { base: [5, 4, 5], drift: [0, 0, 0] },
  e04: { base: [4, 3, 4], drift: [-0.5, -0.4, -0.3] },
  e05: { base: [3, 5, 4], drift: [0.3, 0, 0] },
  e06: { base: [4, 4, 3], drift: [0, 0, 0.4] },
  e07: { base: [2, 3, 3], drift: [0.6, 0.3, 0.3] },
  e08: { base: [4, 2, 4], drift: [0, 0.5, 0] },
  e09: { base: [5, 5, 4], drift: [-0.2, 0, 0] },
  e10: { base: [3, 3, 3], drift: [-0.4, -0.5, -0.2] },
  e11: { base: [4, 4, 5], drift: [0, 0, 0] },
  e12: { base: [3, 4, 2], drift: [0.2, 0, 0.5] },
  e13: { base: [5, 4, 4], drift: [0, 0, 0.2] },
  e14: { base: [4, 5, 3], drift: [0, 0, -0.3] },
  e15: { base: [4, 4, 4], drift: [0.2, 0.2, 0] },
  e16: { base: [3, 2, 3], drift: [-0.3, -0.2, -0.4] },
  e17: { base: [4, 4, 4], drift: [0, 0, 0] },
  e18: { base: [3, 4, 4], drift: [0.4, 0, 0.2] },
  e19: { base: [4, 5, 5], drift: [0, 0, 0] },
  e20: { base: [2, 4, 3], drift: [0.5, 0, 0.3] },
};

const clamp = (n) => Math.max(1, Math.min(5, Math.round(n)));

const PHRASES = {
  q: {
    5: 'Delivered work that needed almost no revision',
    4: 'Shipped solid work with only minor review comments',
    3: 'Output met the bar but needed a couple of rework cycles',
    2: 'Several deliverables came back with defects or missing pieces',
    1: 'Most deliverables did not meet the agreed standard',
  },
  a: {
    5: 'always present and on time for stand-ups and planning',
    4: 'reliable attendance with one short-notice absence',
    3: 'missed a few stand-ups without letting the team know',
    2: 'frequent late starts made coordination hard',
    1: 'attendance was a serious problem this month',
  },
  t: {
    5: 'Went out of the way to unblock teammates and ran a great knowledge-share',
    4: 'Collaborated well in reviews and was helpful in pairing sessions',
    3: 'Worked fine with others but rarely volunteered help',
    2: 'Some friction in code reviews; feedback came across as dismissive',
    1: 'Did not engage with the team and blocked a shared deliverable',
  },
};

const PROJECTS = ['the billing revamp', 'the mobile onboarding flow', 'the Q4 reporting pipeline',
  'the support-ticket triage tool', 'the design-system migration', 'the search relevance work'];

// Each review ends with a next step aimed at the weakest dimension, and most later reviews say how
// the previous one went. A few deliberately skip the follow-up, as real reviews do.
const NEXT = {
  q: 'Next step: check each deliverable against its acceptance criteria before handing it over, to cut rework.',
  a: 'Next step: be on time for every stand-up and flag any absence in the team channel beforehand.',
  t: 'Next step: pair with a teammate once a week and give at least one constructive code review each sprint.',
  stretch: (project) => `Next step: run a knowledge-share session on ${project} for the wider team.`,
};
const GOAL = { q: 'cutting rework', a: 'punctuality at stand-ups', t: 'pairing and code reviews' };

function focusOf([q, a, t]) {
  if (Math.min(q, a, t) >= 4) return 'stretch';
  return [['q', q], ['a', a], ['t', t]].sort((x, y) => x[1] - y[1])[0][0];
}

function followUpLine(focus, prevScores, scores, prevProject) {
  if (focus === 'stretch') {
    const before = prevScores.reduce((x, y) => x + y, 0);
    const now = scores.reduce((x, y) => x + y, 0);
    return now >= before
      ? `Last month's goal of a knowledge-share session on ${prevProject}: delivered and well received.`
      : `Last month's goal of a knowledge-share session on ${prevProject}: postponed, so it carries over.`;
  }
  const i = { q: 0, a: 1, t: 2 }[focus];
  const change = scores[i] - prevScores[i];
  if (change > 0) return `Last month's goal on ${GOAL[focus]}: clear progress.`;
  if (change === 0) return `Last month's goal on ${GOAL[focus]}: some progress, not yet consistent.`;
  return `Last month's goal on ${GOAL[focus]}: not done yet, so it stays the priority.`;
}

export function buildSeed(employees, manager, now = new Date()) {
  const cur = currentPeriod(now);
  const periods = [shiftPeriod(cur, -3), shiftPeriod(cur, -2), shiftPeriod(cur, -1)];
  const rows = [];
  employees.forEach((emp, idx) => {
    const p = PROFILES[emp.id];
    if (!p) return;
    const months = idx % 2 === 0 ? [...periods, cur] : periods; // even-indexed people already reviewed this month
    let previous = null;
    months.forEach((period, step) => {
      const scores = p.base.map((b, i) => clamp(b + p.drift[i] * step));
      const [q, a, t] = scores;
      const project = PROJECTS[(idx + step) % PROJECTS.length];
      const focus = focusOf(scores);
      const opener = previous && (idx + step) % 4 !== 3 ? `${followUpLine(previous.focus, previous.scores, scores, previous.project)} ` : '';
      const next = focus === 'stretch' ? NEXT.stretch(project) : NEXT[focus];
      const comment = `${opener}${PHRASES.q[q]} on ${project}; ${PHRASES.a[a]}. ${PHRASES.t[t]}. ${next}`;
      previous = { focus, scores, project };
      const [y, m] = period.split('-').map(Number);
      const created = new Date(y, m - 1, Math.min(26, 20 + (idx % 6)), 10, 0, 0);
      rows.push({
        employee_id: emp.id, employee_name: emp.name,
        manager_id: manager.id, manager_name: manager.name, team_id: manager.teamId,
        period, output_quality: q, attendance: a, teamwork: t, comment,
        ai_check: null,
        created_at: (created > now ? now : created).toISOString(),
      });
    });
  });
  return rows;
}
