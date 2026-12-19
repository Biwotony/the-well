-- Reassert the reviewed PR #28 definitions verbatim. Production drifted from
-- GitHub despite the earlier migration being recorded as applied.
CREATE OR REPLACE FUNCTION app_private.check_owner_release()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.origin is distinct from old.origin or new.agent_run_id is distinct from old.agent_run_id then raise exception 'immutable_agent_origin'; end if;
 if new.status='published' and old.status<>'published' and (old.agent_run_id is not null or old.origin='agent')
   and not exists(
     select from app_private.inbox i join public.agent_runs r on r.id=i.run_id
     where i.kind='stories' and i.run_id=old.agent_run_id and i.state='releasing'
       and r.agent='content_factory' and r.status='succeeded'
   )
 then raise exception 'owner_inbox_release_required'; end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.reserve_agent_run(p_agent agent_type, p_requested_by uuid, p_input jsonb, p_model text, p_idempotency_key text, p_request_fingerprint text, p_reserved_cost_usd numeric, p_scheduled boolean DEFAULT false)
 RETURNS TABLE(run_id uuid, run_status agent_run_status, duplicate boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      when status = 'failed' then coalesce(actual_cost_usd, reserved_cost_usd)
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
      when status = 'failed' then coalesce(actual_cost_usd, reserved_cost_usd)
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
$function$;

CREATE OR REPLACE FUNCTION public.fail_agent_run(p_run_id uuid, p_error_code text, p_validation_errors jsonb, p_actual_cost_usd numeric, p_input_tokens integer, p_output_tokens integer, p_model_calls integer)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.agent_runs set
    status = 'failed',
    error_message = left(coalesce(p_error_code, 'agent_run_failed'), 300),
    validation_errors = coalesce(p_validation_errors, '[]'::jsonb),
    actual_cost_usd = coalesce(actual_cost_usd, case
      when p_actual_cost_usd > 0 then p_actual_cost_usd
      when p_model_calls=0 and model_calls=0 then 0
      else null end),
    input_tokens = coalesce(p_input_tokens, input_tokens),
    output_tokens = coalesce(p_output_tokens, output_tokens),
    model_calls = greatest(model_calls, coalesce(p_model_calls, 0)),
    finished_at = now()
  where id = p_run_id and status in ('queued', 'running');
$function$;

-- A missing gateway receipt is a pending reservation, never an actual charge.
alter table app_private.agent_responses alter column actual_cost_usd drop not null;
CREATE OR REPLACE FUNCTION public.agent_response_io(p_run uuid, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r public.agent_runs%rowtype;
 a app_private.agent_responses%rowtype;
 d jsonb;
 ids jsonb;
begin
 select * into strict r from public.agent_runs where id=p_run for update;
 if p_action='save' then
   if r.status <> 'running' then raise exception 'inactive_run'; end if;
   insert into app_private.agent_responses(run_id,raw_text,finish_reason,input_tokens,output_tokens,actual_cost_usd,provider_id,citations)
   values(p_run,p_data->>'raw_text',p_data->>'finish_reason',(p_data->>'input_tokens')::int,(p_data->>'output_tokens')::int,
     (p_data->>'actual_cost_usd')::numeric,p_data->>'provider_id',p_data->'citations');
   -- The receipt and its accounting details must survive the same crash.
   update public.agent_runs set model_calls=1,actual_cost_usd=(p_data->>'actual_cost_usd')::numeric,
     input_tokens=(p_data->>'input_tokens')::int,output_tokens=(p_data->>'output_tokens')::int,
     provider_generation_id=p_data->>'provider_id',knowledge_citations=p_data->'citations'
     where id=p_run;
   return '{"state":"raw_saved"}';
 end if;
 select * into a from app_private.agent_responses where run_id=p_run;
 if not found then
   if p_action='read' then return null; end if;
   raise exception 'missing_saved_response';
 end if;
 if p_action='read' then
   return to_jsonb(a)||jsonb_build_object('agent',r.agent,'status',r.status,'stale',r.status='running' and a.saved_at < now()-interval '5 minutes');
 elsif p_action='error' then
   update app_private.agent_responses set parse_state='parse_failed',parse_error=p_data->>'error'
    where run_id=p_run and parse_state<>'parsed';
 elsif p_action='parsed' then
   if r.status<>'succeeded' then raise exception 'run_not_complete'; end if;
   update app_private.agent_responses set parse_state='parsed',parse_error=null where run_id=p_run;
 elsif p_action in ('finish','recover') then
   if r.status='succeeded' then return '{"duplicate":true}'; end if;
   if p_action='finish' and r.status<>'running' then raise exception 'inactive_run'; end if;
   if p_action='recover' and r.status<>'failed' and
      not (r.status='running' and a.saved_at < now()-interval '5 minutes') then raise exception 'not_stale'; end if;
   if a.actual_cost_usd is null or a.input_tokens is null or a.output_tokens is null
      or a.finish_reason is distinct from 'stop' or a.actual_cost_usd<0
      or (r.model_calls=1 and (r.actual_cost_usd is distinct from a.actual_cost_usd or
          r.input_tokens is distinct from a.input_tokens or r.output_tokens is distinct from a.output_tokens))
      or r.model_calls not in (0,1)
      or a.actual_cost_usd >= 'Infinity'::numeric then raise exception 'recovery_disallowed'; end if;
   -- complete_agent_run records the actual cost and flags overruns on both paths.
   update public.agent_runs set status='running',error_message=null,validation_errors='[]' where id=p_run;
   if r.agent='content_factory' then
     d:=p_data->'draft';
     if d is null or p_data->'output' is null then raise exception 'missing_draft'; end if;
     select to_jsonb(x) into ids from public.store_content_factory_draft(p_run,p_data->>'slug',d->>'title',
       d->>'summary',d->>'featuredQuote',array(select jsonb_array_elements_text(d->'sensitiveTopics')),
       d->>'episodeTitle',d->>'episodeExcerpt',d->>'episodeBody',(d->>'readingMinutes')::int) x;
   end if;
   perform public.complete_agent_run(p_run,p_data->'output',a.actual_cost_usd,a.input_tokens,a.output_tokens,
     a.provider_id,a.citations,1);
   update app_private.agent_responses set parse_state='parsed',parse_error=null where run_id=p_run;
   return jsonb_build_object('draft',ids);
 else raise exception 'unknown_action';
 end if;
 return '{}'::jsonb;
end $function$;
-- Unauthenticated counters are not evidence. Keep consented GA reporting and owner imports.
revoke execute on function public.reader_tally(text,text) from public,anon,authenticated;
create or replace function app_private.weekly_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'since',now()-interval '7 days',
 'queue',(select jsonb_object_agg(state,n) from (select state,count(*) n from app_private.inbox group by state) q),
 'decisions',(select jsonb_object_agg(decision,n) from (select decision,count(*) n from app_private.editorial_memory where created_at>=now()-interval '7 days' group by decision) q),
 'published_this_week',(select count(*) from public.story_episodes where published_at>=now()-interval '7 days' and status='published'),
 'confirmed_weekly_opt_ins',(select count(*) from public.subscribers where confirmed and weekly_opt_in),
 'runs',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days'),
 'failed',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days' and status='failed'),
 'cost_usd',(select coalesce(sum(actual_cost_usd),0) from public.agent_runs where created_at>=now()-interval '7 days'),
 'pending_cost_holds_usd',(select coalesce(sum(reserved_cost_usd),0) from public.agent_runs where created_at>=now()-interval '7 days' and status='failed' and actual_cost_usd is null),
 'reader_signals',(select jsonb_agg(detail) from (select detail from app_private.editorial_memory where bucket='performance' and created_at>=now()-interval '7 days' order by created_at desc limit 4) r))
$$;


create or replace function public.editorial_context(p_agent text,p_input jsonb,p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i app_private.inbox; mode text:=p_input->>'workflow'; ctx jsonb:='{}';
begin
 if mode is not null then
   if not exists(select from public.user_roles where user_id=p_user and role='admin') then raise exception 'owner_only'; end if;
   select * into i from app_private.inbox where id=(p_input->>'item_id')::uuid;
   if not found or i.version is distinct from (p_input->>'version')::int or not (
    (mode='desk' and i.state='desk' and i.kind='stories' and p_agent='story_intelligence') or
    (mode='rewrite' and i.state in ('ai_revision','owner_revision') and i.kind='stories' and p_agent='content_factory') or
    (mode='draft' and i.state='approved' and i.kind='briefs' and p_agent='content_factory') or
    (mode='assets' and i.state in ('approved','released','scheduled') and i.kind='stories' and p_agent='growth_retention')
   ) then raise exception 'invalid_workflow_step'; end if;
   ctx:=jsonb_build_object('assignment',case when mode='rewrite' then jsonb_build_object('title',i.payload->'title','episode',i.payload->'episode')
     when mode='desk' then i.payload-array['editorial_notes','limitations','generated_content'] else i.payload end,'revision_notes',case when mode='rewrite' then i.note end);
 end if;
 if mode is distinct from 'desk' and p_agent in ('story_intelligence','content_factory','growth_retention') then
   ctx:=ctx||jsonb_build_object('owner_approved_priorities',
     (select left((payload->'priorities')::text,650) from app_private.inbox where kind='reports' and state='approved' order by created_at desc limit 1));
 end if;
 if p_agent in ('chief_operator','growth_retention') then return ctx||jsonb_build_object('weekly',app_private.weekly_snapshot()); end if;
 ctx:=ctx||jsonb_build_object('preferences',(select jsonb_agg(detail) from (select detail from app_private.editorial_memory where bucket='preferences' order by (decision='house style') desc,created_at desc limit 6) p));
 if mode='desk' then return ctx; end if;
 return ctx||jsonb_build_object(
 'lessons',(select jsonb_agg(left(detail,240)) from (select detail from app_private.editorial_memory where bucket<>'preferences' and not exists
    (select from app_private.inbox i2 where i2.id=item_id and i2.kind='research')
    order by created_at desc limit 4) r),
 'approved_research',(select jsonb_agg(left(payload->>'text',600)) from (select payload from app_private.inbox where kind='research' and state='approved' order by created_at desc limit 3) q),
 'audience_insights',(select left(payload::text,600) from app_private.inbox where kind='campaigns' and state='approved' order by created_at desc limit 1));
end $$;
revoke all on function public.editorial_context from public,anon,authenticated;
grant execute on function public.editorial_context to service_role;


revoke all on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) from public,anon,authenticated;
revoke all on function public.fail_agent_run(uuid,text,jsonb,numeric,integer,integer,integer) from public,anon,authenticated;
revoke all on function public.agent_response_io(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) to service_role;
grant execute on function public.fail_agent_run(uuid,text,jsonb,numeric,integer,integer,integer) to service_role;
grant execute on function public.agent_response_io(uuid,text,jsonb) to service_role;
