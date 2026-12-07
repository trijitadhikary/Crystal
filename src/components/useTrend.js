import { useCallback, useEffect, useState } from 'react';
import { summariseTrend } from '../lib/ai.js';

// Generates (and caches per data version) the AI trend summary for one employee.
export default function useTrend(employee, reviews, auto = true) {
  const version = reviews.map((r) => `${r.period}:${r.updated_at || r.created_at}`).join('|');
  const cacheKey = `crystal.trend.${employee.id}`;
  const [state, setState] = useState({ loading: false, data: null, error: null });

  const run = useCallback(async (force = false) => {
    if (reviews.length < 2) { setState({ loading: false, data: null, error: 'A trend needs at least two monthly reviews.' }); return; }
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (c && c.version === version) { setState({ loading: false, data: c.data, error: null }); return; }
      } catch { /* ignore */ }
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    const data = await summariseTrend(employee, reviews);
    try { localStorage.setItem(cacheKey, JSON.stringify({ version, data })); } catch { /* ignore */ }
    setState({ loading: false, data, error: null });
  }, [employee, reviews, version, cacheKey]);

  useEffect(() => { setState({ loading: false, data: null, error: null }); if (auto) run(false); }, [employee.id, version]); // eslint-disable-line

  return [state, () => run(true)];
}
