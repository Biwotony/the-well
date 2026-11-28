-- Recover crashed AI runs, account for every billed model call, and make draft
-- persistence idempotent. Budgets and scheduled runs remain disabled by default.

alter table public.agent_runs
  add column if not exists budget_overrun boolean not null default false;

create unique index if not exists story_series_unique_agent_run_idx
  on public.story_series (agent_run_id)
  where agent_run_id is not null;

create unique index if not exists story_episodes_unique_agent_run_idx
  on public.story_episodes (agent_run_id)
  where agent_run_id is not null;

create index if not exists agent_runs_agent_created_at_spend_idx
  on public.agent_runs (agent, created_at desc)
  include (status, reserved_cost_usd, actual_cost_usd);

create index if not exists agent_runs_created_at_spend_idx
  on public.agent_runs (created_at desc)
  include (agent, status, reserved_cost_usd, actual_cost_usd);

-- Editors need read-only visibility into activation flags. Mutation remains
-- restricted to the existing admin policy.
drop policy if exists "agent_budgets_editor_read" on public.agent_budgets;
create policy "agent_budgets_editor_read"
on public.agent_budgets for select
to authenticated
using (app_private.has_role(array['editor', 'admin']::public.app_role[]));

-- Member progress is session-only in the current product. Remove direct write
-- paths so clients cannot forge points or enroll against unpublished content.
revoke insert, update on public.journey_enrollments from authenticated;
revoke insert, update on public.challenge_completions from authenticated;

drop policy if exists "enrollments_own" on public.journey_enrollments;
create policy "enrollments_select_own"
on public.journey_enrollments for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "completions_own" on public.challenge_completions;
create policy "completions_select_own"
on public.challenge_completions for select
to authenticated
using ((select auth.uid()) = user_id);

-- Maintenance performed with service_role has no auth.uid(). Preserve the
-- audit event without converting an operational archive into a NOT NULL error.
alter table public.editorial_audit alter column actor_id drop not null;

create or replace function app_private.audit_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    insert into public.editorial_audit (
      entity_table, entity_id, action, actor_id, old_status, new_status, metadata
    ) values (
      tg_table_name,
      new.id,
      case when new.status = 'published' then 'human_publish_approval' else 'status_change' end,
      (select auth.uid()),
      old.status,
      new.status,
      jsonb_build_object(
        'origin', new.origin,
        'request_role', nullif(current_setting('request.jwt.claim.role', true), '')
      )
    );
  end if;
  return new;
end;
$$;

revoke all on function app_private.audit_publication() from public;

-- Select nearest vector candidates first so PostgreSQL can use the HNSW index,
-- then apply document policy filters and editorial weighting to that bounded set.
create or replace function public.match_kb_chunks(
  query_embedding extensions.vector(384),
  match_count integer default 8,
  minimum_similarity real default 0.45,
  allowed_policies text[] default array['production_rag']::text[],
  allowed_categories text[] default null
)
returns table (
  chunk_id bigint,
  document_external_id text,
  title text,
  author text,
  section_title text,
  content text,
  categories text[],
  risk_tags text[],
  theological_tier text,
  ingestion_policy text,
  similarity real,
  weighted_score real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with candidate_chunks as materialized (
    select
      c.id,
      c.document_id,
      c.section_title,
      c.content,
      (c.embedding operator(extensions.<=>) query_embedding) as distance
    from public.kb_chunks c
    where c.embedding is not null
    order by c.embedding operator(extensions.<=>) query_embedding
    limit greatest(3, least(coalesce(match_count, 8), 25) * 3)
  )
  select
    c.id,
    d.external_id,
    d.title,
    d.author,
    c.section_title,
    c.content,
    d.categories,
    d.risk_tags,
    d.theological_tier,
    d.ingestion_policy,
    (1 - c.distance)::real as similarity,
    ((1 - c.distance) * d.retrieval_weight)::real as weighted_score
  from candidate_chunks c
  join public.kb_documents d on d.id = c.document_id
  where d.is_active
    and d.ingestion_policy = any(allowed_policies)
    and (allowed_categories is null or d.categories && allowed_categories)
    and (1 - c.distance) >= minimum_similarity
  order by weighted_score desc
  limit greatest(1, least(coalesce(match_count, 8), 25));
$$;

revoke all on function public.match_kb_chunks(extensions.vector, integer, real, text[], text[]) from public, anon, authenticated;
grant execute on function public.match_kb_chunks(extensions.vector, integer, real, text[], text[]) to service_role;

create or replace function public.reserve_agent_run(
  p_agent public.agent_type,
  p_requested_by uuid,
  p_input jsonb,
  p_model text,
  p_idempotency_key text,
  p_request_fingerprint text,
  p_reserved_cost_usd numeric,
  p_scheduled boolean default false
)
returns table (run_id uuid, run_status public.agent_run_status, duplicate boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  existing public.agent_runs%rowtype;
  per_agent public.agent_budgets%rowtype;
  global_budget app_private.agent_global_budget%rowtype;
  agent_spend numeric := 0;
  global_spend numeric := 0;
  created_id uuid;
begin
  if p_scheduled then
    raise exception 'scheduled_agent_runs_disabled';
  end if;
  if p_requested_by is null then
    raise exception 'requested_by_required';
  end if;
  if coalesce(length(trim(p_idempotency_key)), 0) < 8 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key';
  end if;
  if coalesce(length(trim(p_request_fingerprint)), 0) <> 64 then
    raise exception 'invalid_request_fingerprint';
  end if;
  if coalesce(length(trim(p_model)), 0) = 0 or length(p_model) > 160 then
    raise exception 'invalid_model';
  end if;
  if p_reserved_cost_usd is null or p_reserved_cost_usd <= 0 then
    raise exception 'pricing_not_configured';
  end if;

  -- All reservations take these locks in the same order.
  perform pg_advisory_xact_lock(hashtextextended('agent-global-budget', 0));
  perform pg_advisory_xact_lock(hashtextextended('agent-budget:' || p_agent::text, 0));

  -- A Supabase Edge Function request is bounded to 60 seconds. Five minutes is
  -- therefore a conservative recovery window for an abandoned active row.
  update public.agent_runs
  set status = 'failed',
      error_message = 'stale_run_timeout_reaped',
      actual_cost_usd = coalesce(actual_cost_usd, reserved_cost_usd),
      finished_at = now()
  where agent = p_agent
    and status in ('queued', 'running')
    and coalesce(started_at, created_at) < now() - interval '5 minutes';

  select * into existing
  from public.agent_runs
  where agent = p_agent and idempotency_key = p_idempotency_key
  limit 1;

  if found then
    if existing.request_fingerprint is distinct from p_request_fingerprint then
      raise exception 'idempotency_key_reused_with_different_request';
    end if;
    return query select existing.id, existing.status, true;
    return;
  end if;

  if exists (
    select 1 from public.agent_runs
    where agent = p_agent and status in ('queued', 'running')
  ) then
    raise exception 'agent_run_already_active';
  end if;

  select * into per_agent
  from public.agent_budgets
  where agent = p_agent
  for update;
  if not found or not per_agent.enabled then
    raise exception 'agent_disabled';
  end if;

  select * into global_budget
  from app_private.agent_global_budget
  where singleton
  for update;
  if not found or not global_budget.enabled then
    raise exception 'global_agent_budget_disabled';
  end if;

  select coalesce(sum(
    case
      when status in ('queued', 'running') then reserved_cost_usd
      when status = 'succeeded' then coalesce(actual_cost_usd, reserved_cost_usd)
      when status = 'failed' then coalesce(actual_cost_usd, 0)
      else 0
    end
  ), 0)
  into agent_spend
  from public.agent_runs
  where agent = p_agent and created_at >= date_trunc('day', now());

  select coalesce(sum(
    case
      when status in ('queued', 'running') then reserved_cost_usd
      when status = 'succeeded' then coalesce(actual_cost_usd, reserved_cost_usd)
      when status = 'failed' then coalesce(actual_cost_usd, 0)
      else 0
    end
  ), 0)
  into global_spend
  from public.agent_runs
  where created_at >= date_trunc('day', now());

  if agent_spend + p_reserved_cost_usd > per_agent.daily_limit_usd then
    raise exception 'agent_daily_budget_exhausted';
  end if;
  if global_spend + p_reserved_cost_usd > global_budget.daily_limit_usd then
    raise exception 'global_daily_budget_exhausted';
  end if;

  insert into public.agent_runs (
    agent, status, scheduled, requested_by, input, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, model_calls, started_at
  ) values (
    p_agent, 'running', false, p_requested_by, coalesce(p_input, '{}'::jsonb), p_model,
    p_idempotency_key, p_request_fingerprint, p_reserved_cost_usd, 0, now()
  ) returning id into created_id;

  return query select created_id, 'running'::public.agent_run_status, false;
end;
$$;

-- PostgREST does not support overloaded RPC functions. Remove the previous
-- seven-argument definition before installing the usage-aware replacement.
drop function if exists public.complete_agent_run(uuid, jsonb, numeric, integer, integer, text, jsonb);

create function public.complete_agent_run(
  p_run_id uuid,
  p_output jsonb,
  p_actual_cost_usd numeric,
  p_input_tokens integer,
  p_output_tokens integer,
  p_provider_generation_id text,
  p_knowledge_citations jsonb,
  p_model_calls integer
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_run public.agent_runs%rowtype;
  limits public.agent_budgets%rowtype;
begin
  select * into current_run from public.agent_runs where id = p_run_id for update;
  if not found then raise exception 'agent_run_not_found'; end if;
  if current_run.status = 'succeeded' then return; end if;
  if current_run.status <> 'running' then raise exception 'agent_run_not_active'; end if;

  select * into limits from public.agent_budgets where agent = current_run.agent;
  if not found then raise exception 'agent_budget_unavailable'; end if;
  if p_input_tokens is null or p_output_tokens is null then raise exception 'usage_missing'; end if;
  if p_input_tokens > limits.max_input_tokens or p_output_tokens > limits.max_output_tokens then
    raise exception 'usage_exceeded_run_limit';
  end if;
  if p_model_calls is null or p_model_calls < 1 or p_model_calls > limits.max_model_calls then
    raise exception 'model_calls_exceeded_limit';
  end if;
  if p_actual_cost_usd is null or p_actual_cost_usd < 0 then raise exception 'actual_cost_missing'; end if;

  update public.agent_runs set
    status = 'succeeded',
    output = p_output,
    actual_cost_usd = p_actual_cost_usd,
    budget_overrun = p_actual_cost_usd > (current_run.reserved_cost_usd + 0.000001),
    input_tokens = p_input_tokens,
    output_tokens = p_output_tokens,
    model_calls = p_model_calls,
    provider_generation_id = nullif(left(p_provider_generation_id, 200), ''),
    knowledge_citations = coalesce(p_knowledge_citations, '[]'::jsonb),
    finished_at = now()
  where id = p_run_id;
end;
$$;

drop function if exists public.fail_agent_run(uuid, text, jsonb);

create function public.fail_agent_run(
  p_run_id uuid,
  p_error_code text,
  p_validation_errors jsonb,
  p_actual_cost_usd numeric,
  p_input_tokens integer,
  p_output_tokens integer,
  p_model_calls integer
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.agent_runs set
    status = 'failed',
    error_message = left(coalesce(p_error_code, 'agent_run_failed'), 300),
    validation_errors = coalesce(p_validation_errors, '[]'::jsonb),
    actual_cost_usd = greatest(0, coalesce(p_actual_cost_usd, 0)),
    input_tokens = coalesce(p_input_tokens, input_tokens),
    output_tokens = coalesce(p_output_tokens, output_tokens),
    model_calls = greatest(0, coalesce(p_model_calls, 0)),
    finished_at = now()
  where id = p_run_id and status in ('queued', 'running');
$$;

create or replace function public.store_content_factory_draft(
  p_run_id uuid,
  p_slug text,
  p_title text,
  p_summary text,
  p_featured_quote text,
  p_sensitive_topics text[],
  p_episode_title text,
  p_episode_excerpt text,
  p_episode_body text,
  p_reading_minutes integer
)
returns table (series_id uuid, episode_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_run public.agent_runs%rowtype;
  existing_series uuid;
  existing_episode uuid;
  created_series uuid;
  created_episode uuid;
begin
  select * into current_run from public.agent_runs where id = p_run_id for update;
  if not found or current_run.agent <> 'content_factory' or current_run.status <> 'running' then
    raise exception 'content_factory_run_not_active';
  end if;
  if current_run.requested_by is null then raise exception 'human_requester_required'; end if;

  select s.id, e.id into existing_series, existing_episode
  from public.story_series s
  join public.story_episodes e
    on e.series_id = s.id and e.agent_run_id = p_run_id
  where s.agent_run_id = p_run_id
  limit 1;

  if existing_series is not null and existing_episode is not null then
    return query select existing_series, existing_episode;
    return;
  end if;

  insert into public.story_series (
    slug, title, summary, featured_quote, sensitive_topics, status, origin,
    created_by, agent_run_id
  ) values (
    p_slug, left(p_title, 140), left(p_summary, 1000), nullif(p_featured_quote, ''),
    coalesce(p_sensitive_topics, '{}'), 'draft', 'agent', current_run.requested_by, p_run_id
  ) returning id into created_series;

  insert into public.story_episodes (
    series_id, episode_number, title, excerpt, body, reading_minutes, status,
    origin, created_by, agent_run_id
  ) values (
    created_series, 1, left(p_episode_title, 180), p_episode_excerpt, p_episode_body,
    greatest(1, least(coalesce(p_reading_minutes, 6), 90)), 'draft', 'agent',
    current_run.requested_by, p_run_id
  ) returning id into created_episode;

  return query select created_series, created_episode;
end;
$$;

revoke all on function public.reserve_agent_run(public.agent_type, uuid, jsonb, text, text, text, numeric, boolean) from public, anon, authenticated;
revoke all on function public.complete_agent_run(uuid, jsonb, numeric, integer, integer, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.fail_agent_run(uuid, text, jsonb, numeric, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.store_content_factory_draft(uuid, text, text, text, text, text[], text, text, text, integer) from public, anon, authenticated;

grant execute on function public.reserve_agent_run(public.agent_type, uuid, jsonb, text, text, text, numeric, boolean) to service_role;
grant execute on function public.complete_agent_run(uuid, jsonb, numeric, integer, integer, text, jsonb, integer) to service_role;
grant execute on function public.fail_agent_run(uuid, text, jsonb, numeric, integer, integer, integer) to service_role;
grant execute on function public.store_content_factory_draft(uuid, text, text, text, text, text[], text, text, text, integer) to service_role;

comment on column public.agent_runs.budget_overrun is
  'True when provider-reported spend exceeded the pre-call reservation; output remains private and recorded.';

comment on function public.complete_agent_run(uuid, jsonb, numeric, integer, integer, text, jsonb, integer) is
  'Records one bounded model result and flags, rather than discards, provider cost overruns.';

comment on function public.fail_agent_run(uuid, text, jsonb, numeric, integer, integer, integer) is
  'Records failed agent execution with any provider usage already incurred.';
