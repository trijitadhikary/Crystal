// Deterministic sample history so trends, summaries and the HR assistant have data to work with.
// Covers the three months before the current one, plus about half the team in the current month.
import { EMPLOYEES, MANAGERS } from './users.js';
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

export function buildSeed(now = new Date()) {
  const cur = currentPeriod(now);
  const periods = [shiftPeriod(cur, -3), shiftPeriod(cur, -2), shiftPeriod(cur, -1)];
  const mgr = MANAGERS[0];
  const rows = [];
  EMPLOYEES.forEach((emp, idx) => {
    const p = PROFILES[emp.id];
    const months = idx % 2 === 0 ? [...periods, cur] : periods; // even-indexed people already reviewed this month
    months.forEach((period, step) => {
      const [q, a, t] = p.base.map((b, i) => clamp(b + p.drift[i] * step));
      const project = PROJECTS[(idx + step) % PROJECTS.length];
      const comment = `${PHRASES.q[q]} on ${project}; ${PHRASES.a[a]}. ${PHRASES.t[t]}.`;
      const [y, m] = period.split('-').map(Number);
      const created = new Date(y, m - 1, Math.min(26, 20 + (idx % 6)), 10, 0, 0);
      rows.push({
        employee_id: emp.id, employee_name: emp.name,
        manager_id: mgr.id, manager_name: mgr.name,
        period, output_quality: q, attendance: a, teamwork: t, comment,
        ai_check: null,
        created_at: (created > now ? now : created).toISOString(),
      });
    });
  });
  return rows;
}
