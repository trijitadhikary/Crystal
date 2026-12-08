-- Crystal Check-ins schema and migration from the original demo schema.
-- Create Auth users in Supabase first, then provision their profiles as described in README.md.

create table if not exists public.teams (
  id text primary key,
  name text not null
);

insert into public.teams (id, name)
values ('engineering', 'Engineering')
on conflict (id) do update set name = excluded.name;

create table if not exists public.employees (
  id text primary key,
  name text not null,
  title text not null,
  team_id text not null references public.teams(id)
);

insert into public.employees (id, name, title, team_id) values
  ('e01', 'Priya Shah', 'Frontend Engineer', 'engineering'),
  ('e02', 'Marcus Lee', 'Backend Engineer', 'engineering'),
  ('e03', 'Sofia Alvarez', 'Product Designer', 'engineering'),
  ('e04', 'Daniel Kim', 'QA Engineer', 'engineering'),
  ('e05', 'Amara Okafor', 'Data Analyst', 'engineering'),
  ('e06', 'Liam O''Connor', 'DevOps Engineer', 'engineering'),
  ('e07', 'Hana Suzuki', 'Frontend Engineer', 'engineering'),
  ('e08', 'Noah Fischer', 'Backend Engineer', 'engineering'),
  ('e09', 'Isabel Costa', 'Product Manager', 'engineering'),
  ('e10', 'Ethan Brooks', 'Support Engineer', 'engineering'),
  ('e11', 'Zara Ahmed', 'UX Researcher', 'engineering'),
  ('e12', 'Lucas Martin', 'Mobile Engineer', 'engineering'),
  ('e13', 'Mei Chen', 'Data Engineer', 'engineering'),
  ('e14', 'Omar Haddad', 'Security Engineer', 'engineering'),
  ('e15', 'Grace Wilson', 'Technical Writer', 'engineering'),
  ('e16', 'Ravi Patel', 'Backend Engineer', 'engineering'),
  ('e17', 'Chloe Dubois', 'Frontend Engineer', 'engineering'),
  ('e18', 'Jonas Berg', 'QA Engineer', 'engineering'),
  ('e19', 'Aisha Bello', 'Customer Success', 'engineering'),
  ('e20', 'Tom Novak', 'Mobile Engineer', 'engineering')
on conflict (id) do update
set name = excluded.name, title = excluded.title, team_id = excluded.team_id;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('manager', 'employee')),
  team_id text not null references public.teams(id),
  employee_id text references public.employees(id),
  display_name text not null,
  constraint profiles_role_employee_check check (
    (role = 'manager' and employee_id is null) or
    (role = 'employee' and employee_id is not null)
  )
);

create unique index if not exists profiles_employee_unique
on public.profiles (employee_id)
where employee_id is not null;

create or replace function public.validate_profile_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  employee_team text;
begin
  if new.role = 'employee' then
    select e.team_id into employee_team
    from public.employees e
    where e.id = new.employee_id;
    if employee_team is null or employee_team <> new.team_id then
      raise exception 'Employee profile must use the employee''s assigned team';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_validate_scope on public.profiles;
create trigger profiles_validate_scope
before insert or update of role, team_id, employee_id on public.profiles
for each row execute function public.validate_profile_scope();

create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  employee_id    text not null references public.employees(id),
  employee_name  text not null,
  manager_id     text not null,
  manager_name   text not null,
  team_id        text references public.teams(id),
  period         text not null check (period ~ '^\\d{4}-(0[1-9]|1[0-2])$'),
  output_quality smallint not null check (output_quality between 1 and 5),
  attendance     smallint not null check (attendance between 1 and 5),
  teamwork       smallint not null check (teamwork between 1 and 5),
  overall        numeric(3,2) generated always as (round((output_quality + attendance + teamwork) / 3.0, 2)) stored,
  comment        text not null,
  ai_check       jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (employee_id, period)
);

alter table public.reviews add column if not exists team_id text references public.teams(id);
alter table public.reviews drop constraint if exists reviews_employee_id_fkey;
alter table public.reviews
  add constraint reviews_employee_id_fkey
  foreign key (employee_id) references public.employees(id) not valid;
alter table public.reviews
  drop constraint if exists reviews_team_id_fkey;
alter table public.reviews
  add constraint reviews_team_id_fkey
  foreign key (team_id) references public.teams(id) not valid;
alter table public.reviews
  drop constraint if exists reviews_comment_length_check;
alter table public.reviews
  add constraint reviews_comment_length_check
  check (length(comment) between 10 and 5000) not valid;

-- Existing demo records belong to the single seeded team; unknown employee IDs stay unscoped.
update public.reviews r
set team_id = e.team_id
from public.employees e
where r.employee_id = e.id and r.team_id is null;

-- Validate legacy rows after the backfill so the database enforces these rules for all records.
alter table public.reviews validate constraint reviews_employee_id_fkey;
alter table public.reviews validate constraint reviews_team_id_fkey;
alter table public.reviews validate constraint reviews_comment_length_check;

create index if not exists reviews_employee_idx on public.reviews (employee_id, period);
create index if not exists reviews_team_period_idx on public.reviews (team_id, period);

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.current_profile_role()
returns text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select p.role from public.profiles p where p.user_id = (select auth.uid())
$$;

create or replace function private.current_team_id()
returns text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select p.team_id from public.profiles p where p.user_id = (select auth.uid())
$$;

create or replace function private.current_employee_id()
returns text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select p.employee_id from public.profiles p where p.user_id = (select auth.uid())
$$;

revoke all on function private.current_profile_role() from public, anon;
revoke all on function private.current_team_id() from public, anon;
revoke all on function private.current_employee_id() from public, anon;
grant execute on function private.current_profile_role() to authenticated;
grant execute on function private.current_team_id() to authenticated;
grant execute on function private.current_employee_id() to authenticated;
revoke all on function public.validate_profile_scope() from public, anon, authenticated;

alter table public.teams enable row level security;
alter table public.employees enable row level security;
alter table public.profiles enable row level security;
alter table public.reviews enable row level security;

drop policy if exists teams_select_member on public.teams;
create policy teams_select_member on public.teams
for select to authenticated
using (id = (select private.current_team_id()));

drop policy if exists employees_select_team_or_self on public.employees;
create policy employees_select_team_or_self on public.employees
for select to authenticated
using (
  (select private.current_profile_role()) = 'manager'
  and team_id = (select private.current_team_id())
  or (select private.current_profile_role()) = 'employee'
  and id = (select private.current_employee_id())
  and team_id = (select private.current_team_id())
);

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "prototype read" on public.reviews;
drop policy if exists "prototype insert" on public.reviews;
drop policy if exists "prototype update" on public.reviews;
drop policy if exists reviews_select_team_or_self on public.reviews;
create policy reviews_select_team_or_self on public.reviews
for select to authenticated
using (
  (select private.current_profile_role()) = 'manager'
  and team_id = (select private.current_team_id())
  or (select private.current_profile_role()) = 'employee'
  and employee_id = (select private.current_employee_id())
  and team_id = (select private.current_team_id())
);

drop policy if exists reviews_insert_team_manager on public.reviews;
create policy reviews_insert_team_manager on public.reviews
for insert to authenticated
with check (
  (select private.current_profile_role()) = 'manager'
  and team_id = (select private.current_team_id())
  and manager_id = (select auth.uid())::text
  and exists (
    select 1 from public.employees e
    where e.id = reviews.employee_id and e.team_id = reviews.team_id
  )
);

drop policy if exists reviews_update_team_manager on public.reviews;
create policy reviews_update_team_manager on public.reviews
for update to authenticated
using (
  (select private.current_profile_role()) = 'manager'
  and team_id = (select private.current_team_id())
)
with check (
  (select private.current_profile_role()) = 'manager'
  and team_id = (select private.current_team_id())
  and manager_id = (select auth.uid())::text
  and exists (
    select 1 from public.employees e
    where e.id = reviews.employee_id and e.team_id = reviews.team_id
  )
);

revoke all on public.teams, public.employees, public.profiles, public.reviews from anon, authenticated;
grant select on public.teams, public.employees, public.profiles to authenticated;
grant select, insert, update on public.reviews to authenticated;
