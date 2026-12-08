import { createClient } from '@supabase/supabase-js';
import { buildSeed } from './seed.js';
import { overallScore, validateReviewPayload } from './reviewMetrics.js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = SUPABASE_URL && KEY ? createClient(SUPABASE_URL, KEY) : null;
export const supabaseUrl = SUPABASE_URL || null;

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  return supabase;
}

function raiseIfError(error) {
  if (error) throw new Error(error.message || 'Supabase request failed.');
}

export async function signIn(email, password) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  raiseIfError(error);
}

export async function requestPasswordReset(email) {
  const client = requireSupabase();
  const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  raiseIfError(error);
}

export async function resetPassword(password) {
  const client = requireSupabase();
  const { error } = await client.auth.updateUser({ password });
  raiseIfError(error);
}

export async function signOut() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  raiseIfError(error);
}

export async function getProfile(authUser) {
  const client = requireSupabase();
  const { data: profile, error } = await client
    .from('profiles')
    .select('user_id, role, team_id, employee_id, display_name')
    .eq('user_id', authUser.id)
    .single();
  raiseIfError(error);
  if (!['manager', 'employee'].includes(profile.role) || !profile.team_id) {
    throw new Error('Your account does not have a valid team role. Contact an administrator.');
  }

  if (profile.role === 'employee') {
    const { data: employee, error: employeeError } = await client
      .from('employees')
      .select('id, name, title')
      .eq('id', profile.employee_id)
      .eq('team_id', profile.team_id)
      .single();
    raiseIfError(employeeError);
    return { id: authUser.id, name: employee.name, title: employee.title, role: 'employee', employeeId: employee.id, teamId: profile.team_id };
  }
  return { id: authUser.id, name: profile.display_name, title: 'Manager', role: 'manager', teamId: profile.team_id };
}

export async function listEmployees(teamId) {
  if (!teamId) throw new Error('A team ID is required to list employees.');
  const client = requireSupabase();
  const { data, error } = await client
    .from('employees')
    .select('id, name, title')
    .eq('team_id', teamId)
    .order('name');
  raiseIfError(error);
  return data || [];
}

export async function listReviews(teamId, employeeId) {
  if (!teamId) throw new Error('A team ID is required to list reviews.');
  const client = requireSupabase();
  let query = client
    .from('reviews')
    .select('*')
    .eq('team_id', teamId);
  if (employeeId) query = query.eq('employee_id', employeeId);
  const { data, error } = await query.order('period', { ascending: true });
  raiseIfError(error);
  return (data || []).map((review) => ({ ...review, overall: Number(review.overall ?? overallScore(review)) }));
}

export async function saveReview(review) {
  validateReviewPayload(review);
  const now = new Date().toISOString();
  const client = requireSupabase();
  const { data, error } = await client
    .from('reviews')
    .upsert({ ...review, updated_at: now }, { onConflict: 'employee_id,period' })
    .select()
    .single();
  raiseIfError(error);
  return { ...data, overall: Number(data.overall ?? overallScore(data)) };
}

export async function loadSampleHistory(manager, employees) {
  const client = requireSupabase();
  const rows = buildSeed(employees, manager).map((row) => ({ ...row, updated_at: row.created_at }));
  const { error } = await client.from('reviews').upsert(rows, { onConflict: 'employee_id,period', ignoreDuplicates: true });
  raiseIfError(error);
}
