// Data layer. Uses Supabase when configured; otherwise falls back to a browser-local demo store
// so the hosted page still works before a database is connected.
import { createClient } from '@supabase/supabase-js';
import { buildSeed } from './seed.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: false } }) : null;
export const backend = supabase ? 'supabase' : 'local';
export const supabaseUrl = URL || null;

const LS_KEY = 'crystal.reviews.v1';
const withOverall = (r) => ({
  ...r,
  overall: Math.round(((r.output_quality + r.attendance + r.teamwork) / 3) * 100) / 100,
});

function localRead() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* storage unavailable */ }
  const seeded = buildSeed().map((r, i) => ({ id: `local-${i}`, updated_at: r.created_at, ...r }));
  localWrite(seeded);
  return seeded;
}
function localWrite(rows) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(rows)); } catch { /* ignore */ }
}

export async function listReviews() {
  if (!supabase) return localRead().map(withOverall);
  const { data, error } = await supabase.from('reviews').select('*').order('period', { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

// One review per employee per month: submitting again for the same month updates it.
export async function saveReview(review) {
  const now = new Date().toISOString();
  if (!supabase) {
    const rows = localRead();
    const i = rows.findIndex((r) => r.employee_id === review.employee_id && r.period === review.period);
    if (i >= 0) rows[i] = { ...rows[i], ...review, updated_at: now };
    else rows.push({ id: `local-${Date.now()}`, created_at: now, updated_at: now, ...review });
    localWrite(rows);
    return withOverall(rows[i >= 0 ? i : rows.length - 1]);
  }
  const { data, error } = await supabase
    .from('reviews')
    .upsert({ ...review, updated_at: now }, { onConflict: 'employee_id,period' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function loadSampleHistory() {
  const rows = buildSeed();
  if (!supabase) { localWrite(rows.map((r, i) => ({ id: `local-${i}`, updated_at: r.created_at, ...r }))); return; }
  const { error } = await supabase.from('reviews').upsert(rows, { onConflict: 'employee_id,period', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}
