-- Crystal Check-ins schema. Run once in the Supabase SQL editor.
-- One row per employee per month.
create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  employee_id    text not null,
  employee_name  text not null,
  manager_id     text not null,
  manager_name   text not null,
  period         text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- review month, YYYY-MM
  output_quality smallint not null check (output_quality between 1 and 5),
  attendance     smallint not null check (attendance between 1 and 5),
  teamwork       smallint not null check (teamwork between 1 and 5),
  overall        numeric(3,2) generated always as (round((output_quality + attendance + teamwork) / 3.0, 2)) stored,
  comment        text not null check (length(comment) > 0),
  ai_check       jsonb,                                                      -- AI coach verdict at submit time
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (employee_id, period)
);

create index if not exists reviews_employee_idx on public.reviews (employee_id, period);

-- Prototype access: login is hardcoded in the app, so the anon key may read and write reviews.
-- For production, switch to Supabase Auth and restrict rows by auth.uid().
alter table public.reviews enable row level security;
drop policy if exists "prototype read" on public.reviews;
drop policy if exists "prototype insert" on public.reviews;
drop policy if exists "prototype update" on public.reviews;
create policy "prototype read"   on public.reviews for select to anon, authenticated using (true);
create policy "prototype insert" on public.reviews for insert to anon, authenticated with check (true);
create policy "prototype update" on public.reviews for update to anon, authenticated using (true) with check (true);
grant select, insert, update on public.reviews to anon, authenticated;
