// Periods are "YYYY-MM" strings in the viewer's local time.
export const currentPeriod = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const shiftPeriod = (period, delta) => {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return currentPeriod(d);
};

export const periodLabel = (period, opts = { month: 'long', year: 'numeric' }) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, opts);
};

export const shortPeriod = (p) => periodLabel(p, { month: 'short', year: '2-digit' });

export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
