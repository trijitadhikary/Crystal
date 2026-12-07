-- Reference schema for AI agent evaluation services.
-- Keep separate from schema.sql so the check-in prototype remains unchanged.

create table if not exists public.ai_eval_agents (
  id            uuid primary key default gen_random_uuid(),
  source_system text not null,
  external_key  text not null,
  name          text not null,
  description   text,
  created_at    timestamptz not null default now(),
  unique (source_system, external_key)
);

create table if not exists public.ai_eval_agent_versions (
  id                uuid primary key default gen_random_uuid(),
  agent_id          uuid not null references public.ai_eval_agents (id) on delete cascade,
  version           text not null,
  source_version_id text,
  config            jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  unique (agent_id, version),
  unique (id, agent_id)
);

create table if not exists public.ai_eval_datasets (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  version     text not null,
  description text,
  source      text,
  created_at  timestamptz not null default now(),
  unique (name, version)
);

create table if not exists public.ai_eval_dataset_cases (
  id               uuid primary key default gen_random_uuid(),
  dataset_id       uuid not null references public.ai_eval_datasets (id) on delete cascade,
  case_key         text not null,
  input_payload    jsonb not null,
  expected_output  jsonb,
  context          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  unique (dataset_id, case_key),
  unique (id, dataset_id)
);

create table if not exists public.ai_eval_experiments (
  id                    uuid primary key default gen_random_uuid(),
  agent_id              uuid not null references public.ai_eval_agents (id) on delete cascade,
  name                  text not null,
  description           text,
  mlflow_tracking_uri   text,
  mlflow_experiment_id  text,
  tags                  jsonb not null default '{}'::jsonb,
  created_at            timestamptz not null default now(),
  unique (agent_id, name),
  unique (id, agent_id),
  check ((mlflow_tracking_uri is null) = (mlflow_experiment_id is null))
);

create table if not exists public.ai_eval_runs (
  id                    uuid primary key default gen_random_uuid(),
  experiment_id         uuid not null,
  agent_id              uuid not null,
  agent_version_id      uuid not null,
  dataset_id            uuid references public.ai_eval_datasets (id) on delete restrict,
  run_type              text not null check (run_type in ('offline', 'online')),
  status                text not null default 'queued'
                        check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  started_at            timestamptz,
  completed_at          timestamptz,
  window_start          timestamptz,
  window_end            timestamptz,
  mlflow_tracking_uri   text,
  mlflow_run_id         text,
  triggered_by          text,
  parameters            jsonb not null default '{}'::jsonb,
  error_message         text,
  created_at            timestamptz not null default now(),
  unique (id, dataset_id),
  foreign key (experiment_id, agent_id)
    references public.ai_eval_experiments (id, agent_id) on delete cascade,
  foreign key (agent_version_id, agent_id)
    references public.ai_eval_agent_versions (id, agent_id) on delete restrict,
  check (run_type <> 'offline' or dataset_id is not null),
  check (status <> 'running' or started_at is not null),
  check (status in ('queued', 'running') or completed_at is not null),
  check (completed_at is null or started_at is null or completed_at >= started_at),
  check ((mlflow_tracking_uri is null) = (mlflow_run_id is null)),
  check (window_end is null or window_start is null or window_end >= window_start)
);

create table if not exists public.ai_eval_observations (
  id                uuid primary key default gen_random_uuid(),
  run_id            uuid not null,
  dataset_id        uuid,
  dataset_case_id   uuid,
  source_trace_id   text,
  status            text not null default 'succeeded'
                    check (status in ('succeeded', 'failed', 'skipped')),
  observed_at       timestamptz not null default now(),
  input_payload     jsonb not null default '{}'::jsonb,
  output_payload    jsonb,
  expected_output   jsonb,
  latency_ms        bigint check (latency_ms is null or latency_ms >= 0),
  input_tokens      integer check (input_tokens is null or input_tokens >= 0),
  output_tokens     integer check (output_tokens is null or output_tokens >= 0),
  error_message     text,
  unique (id, run_id),
  foreign key (run_id)
    references public.ai_eval_runs (id) on delete cascade,
  foreign key (run_id, dataset_id)
    references public.ai_eval_runs (id, dataset_id) on delete cascade,
  foreign key (dataset_case_id, dataset_id)
    references public.ai_eval_dataset_cases (id, dataset_id),
  check (dataset_case_id is null or dataset_id is not null)
);

create table if not exists public.ai_eval_metrics (
  id            uuid primary key default gen_random_uuid(),
  metric_key    text not null unique,
  display_name  text not null,
  description   text,
  goal          text not null default 'none'
                check (goal in ('higher_is_better', 'lower_is_better', 'none')),
  config        jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create table if not exists public.ai_eval_metric_values (
  id              uuid primary key default gen_random_uuid(),
  run_id          uuid not null references public.ai_eval_runs (id) on delete cascade,
  observation_id  uuid,
  metric_id       uuid not null references public.ai_eval_metrics (id) on delete restrict,
  value           double precision not null,
  details         jsonb not null default '{}'::jsonb,
  computed_at     timestamptz not null default now(),
  foreign key (observation_id, run_id)
    references public.ai_eval_observations (id, run_id) on delete cascade
);

create unique index if not exists ai_eval_run_metric_aggregate_idx
  on public.ai_eval_metric_values (run_id, metric_id)
  where observation_id is null;

create unique index if not exists ai_eval_observation_metric_idx
  on public.ai_eval_metric_values (observation_id, metric_id)
  where observation_id is not null;

create unique index if not exists ai_eval_observation_case_idx
  on public.ai_eval_observations (run_id, dataset_case_id)
  where dataset_case_id is not null;

create unique index if not exists ai_eval_source_trace_idx
  on public.ai_eval_observations (run_id, source_trace_id)
  where source_trace_id is not null;

create unique index if not exists ai_eval_mlflow_run_idx
  on public.ai_eval_runs (mlflow_tracking_uri, mlflow_run_id)
  where mlflow_run_id is not null;

create unique index if not exists ai_eval_mlflow_experiment_idx
  on public.ai_eval_experiments (mlflow_tracking_uri, mlflow_experiment_id)
  where mlflow_experiment_id is not null;

create index if not exists ai_eval_run_agent_started_idx
  on public.ai_eval_runs (agent_id, started_at desc);

create index if not exists ai_eval_run_experiment_created_idx
  on public.ai_eval_runs (experiment_id, created_at desc);

create index if not exists ai_eval_observation_run_time_idx
  on public.ai_eval_observations (run_id, observed_at desc);

create index if not exists ai_eval_metric_value_run_idx
  on public.ai_eval_metric_values (run_id, metric_id);

alter table public.ai_eval_agents enable row level security;
alter table public.ai_eval_agent_versions enable row level security;
alter table public.ai_eval_datasets enable row level security;
alter table public.ai_eval_dataset_cases enable row level security;
alter table public.ai_eval_experiments enable row level security;
alter table public.ai_eval_runs enable row level security;
alter table public.ai_eval_observations enable row level security;
alter table public.ai_eval_metrics enable row level security;
alter table public.ai_eval_metric_values enable row level security;

revoke all on public.ai_eval_agents, public.ai_eval_agent_versions,
  public.ai_eval_datasets, public.ai_eval_dataset_cases, public.ai_eval_experiments,
  public.ai_eval_runs, public.ai_eval_observations, public.ai_eval_metrics,
  public.ai_eval_metric_values from public, anon, authenticated;

grant select, insert, update, delete on public.ai_eval_agents, public.ai_eval_agent_versions,
  public.ai_eval_datasets, public.ai_eval_dataset_cases, public.ai_eval_experiments,
  public.ai_eval_runs, public.ai_eval_observations, public.ai_eval_metrics,
  public.ai_eval_metric_values to service_role;
