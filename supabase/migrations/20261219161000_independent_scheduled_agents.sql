-- Independent weekly agents. Applying this migration does not enable or schedule
-- anything: an owner must set the scheduler config, create Vault secrets, set
-- the matching Edge Function secret, then call enable_agent_schedules().

create table if not exists app_private.agent_scheduler_config (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  owner_user_id uuid references auth.users(id),
  orchestration_enabled boolean not null default false,
  kill_switch boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into app_private.agent_scheduler_config(singleton) values(true) on conflict do nothing;
revoke all on app_private.agent_scheduler_config from public, anon, authenticated;
grant select, update on app_private.agent_scheduler_config to service_role;

-- Complete compact inventory. No LIMIT: completeness is a contract, and the
-- runner rejects the run before reserving spend if total/items disagree.
create or replace function app_private.published_story_inventory()
returns jsonb language sql stable security definer set search_path='' as $$
with episodes as (
  select series_id, count(*)::int episode_count,
         coalesce(sum(reading_minutes),0)::int reading_minutes
  from public.story_episodes where status='published' group by series_id
), stories as (
  select s.id, s.slug, s.title, s.summary, s.sensitive_topics, s.status,
         coalesce(e.episode_count,0) episode_count,
         coalesce(e.reading_minutes,0) reading_minutes,
         lower(concat_ws(' ',s.title,s.summary,array_to_string(s.sensitive_topics,' '))) haystack
  from public.story_series s
  left join episodes e on e.series_id=s.id
  where s.status='published'
), items as (
  select jsonb_build_object(
    'id',id,'title',title,'slug',slug,
    'rooms',array_remove(array[
      case when haystack ~ '(conflict|marriage|intimacy|cheating|conversation|closeness|betrayal)' then 'marriage' end,
      case when haystack ~ '(begin|grief|identity|purpose|loss|growth)' then 'becoming' end,
      case when haystack ~ '(boundar|distance|repair|belong|connection|friendship)' then 'connection' end,
      case when haystack ~ '(faith|grace|prayer|forgive|scripture|christian)' then 'faith' end
    ],null),
    'themes',sensitive_topics,
    'summary',left(summary,180),
    'summary_truncated',char_length(summary)>180,
    'reading_minutes',reading_minutes,
    'episode_count',episode_count,
    'status',status
  ) item,
  concat_ws('|',id::text,slug,title,status::text,reading_minutes::text,episode_count::text,
            array_to_string(sensitive_topics,','),md5(summary)) checksum_line
  from stories
)
select jsonb_build_object(
  'complete',true,
  'total',(select count(*) from items),
  'checksum',md5(coalesce((select string_agg(checksum_line,E'\n' order by checksum_line) from items),'')),
  'items',coalesce((select jsonb_agg(item order by item->>'slug') from items),'[]'::jsonb)
)
$$;
revoke all on function app_private.published_story_inventory() from public, anon, authenticated;
grant execute on function app_private.published_story_inventory() to service_role;

-- Reassert editorial_context with catalogue-wide inventory for editorial agents.
create or replace function public.editorial_context(p_agent text,p_input jsonb,p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i app_private.inbox; mode text:=p_input->>'workflow'; ctx jsonb:='{}'; inventory jsonb;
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
 if p_agent in ('story_intelligence','content_factory','growth_retention') then
   inventory:=app_private.published_story_inventory();
   ctx:=ctx||jsonb_build_object('published_story_inventory',inventory);
 elsif p_agent='chief_operator' then
   inventory:=app_private.published_story_inventory();
   ctx:=ctx||jsonb_build_object('published_story_inventory',
     jsonb_build_object('complete',inventory->'complete','total',inventory->'total','checksum',inventory->'checksum'));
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
revoke all on function public.editorial_context(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.editorial_context(text,jsonb,uuid) to service_role;

-- Scheduled reservations are deliberately narrow. Content Factory and Growth
-- can never be scheduled through this path; budgets remain in reserve logic.
create or replace function public.reserve_agent_run(p_agent agent_type, p_requested_by uuid, p_input jsonb, p_model text, p_idempotency_key text, p_request_fingerprint text, p_reserved_cost_usd numeric, p_scheduled boolean DEFAULT false)
RETURNS TABLE(run_id uuid, run_status agent_run_status, duplicate boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare
  existing public.agent_runs%rowtype; per_agent public.agent_budgets%rowtype;
  global_budget app_private.agent_global_budget%rowtype;
  agent_spend numeric := 0; global_spend numeric := 0; created_id uuid;
begin
  if p_scheduled and p_agent not in ('chief_operator','story_intelligence') and not (
    coalesce(p_input->>'orchestration_job_id','') ~ '^[0-9a-f-]{36}$' and exists(
      select from app_private.agent_scheduler_config c where c.singleton and c.enabled
        and c.orchestration_enabled and not c.kill_switch)) then
    raise exception 'scheduled_agent_not_allowed';
  end if;
  if p_scheduled and not exists(
    select from app_private.agent_scheduler_config c
    join public.user_roles r on r.user_id=c.owner_user_id and r.role='admin'
    where c.singleton and c.enabled and c.owner_user_id=p_requested_by
  ) then raise exception 'scheduler_not_enabled'; end if;
  if p_requested_by is null then raise exception 'requested_by_required'; end if;
  if coalesce(length(trim(p_idempotency_key)),0)<8 or length(p_idempotency_key)>128 then raise exception 'invalid_idempotency_key'; end if;
  if coalesce(length(trim(p_request_fingerprint)),0)<>64 then raise exception 'invalid_request_fingerprint'; end if;
  if coalesce(length(trim(p_model)),0)=0 or length(p_model)>160 then raise exception 'invalid_model'; end if;
  if p_reserved_cost_usd is null or p_reserved_cost_usd<=0 then raise exception 'pricing_not_configured'; end if;
  perform pg_advisory_xact_lock(hashtextextended('agent-global-budget',0));
  perform pg_advisory_xact_lock(hashtextextended('agent-budget:'||p_agent::text,0));
  update public.agent_runs set status='failed',error_message='stale_run_timeout_reaped',finished_at=now()
  where agent=p_agent and status in ('queued','running')
    and coalesce(started_at,created_at)<now()-interval '5 minutes';
  select * into existing from public.agent_runs
  where agent=p_agent and idempotency_key=p_idempotency_key limit 1;
  if found then
    if existing.request_fingerprint is distinct from p_request_fingerprint then
      raise exception 'idempotency_key_reused_with_different_request';
    end if;
    return query select existing.id,existing.status,true; return;
  end if;
  if exists(select 1 from public.agent_runs where agent=p_agent and status in ('queued','running')) then
    raise exception 'agent_run_already_active';
  end if;
  select * into per_agent from public.agent_budgets where agent=p_agent for update;
  if not found or not per_agent.enabled then raise exception 'agent_disabled'; end if;
  select * into global_budget from app_private.agent_global_budget where singleton for update;
  if not found or not global_budget.enabled then raise exception 'global_agent_budget_disabled'; end if;
  select coalesce(sum(case when status in ('queued','running') then reserved_cost_usd
    when status in ('succeeded','failed') then coalesce(actual_cost_usd,reserved_cost_usd) else 0 end),0)
  into agent_spend from public.agent_runs
  where agent=p_agent and created_at>=date_trunc('day',now());
  select coalesce(sum(case when status in ('queued','running') then reserved_cost_usd
    when status in ('succeeded','failed') then coalesce(actual_cost_usd,reserved_cost_usd) else 0 end),0)
  into global_spend from public.agent_runs where created_at>=date_trunc('day',now());
  if agent_spend+p_reserved_cost_usd>per_agent.daily_limit_usd then raise exception 'agent_daily_budget_exhausted'; end if;
  if global_spend+p_reserved_cost_usd>global_budget.daily_limit_usd then raise exception 'global_daily_budget_exhausted'; end if;
  insert into public.agent_runs(agent,status,scheduled,requested_by,input,model,idempotency_key,
    request_fingerprint,reserved_cost_usd,model_calls,started_at)
  values(p_agent,'running',p_scheduled,p_requested_by,coalesce(p_input,'{}'::jsonb),p_model,
    p_idempotency_key,p_request_fingerprint,p_reserved_cost_usd,0,now())
  returning id into created_id;
  return query select created_id,'running'::public.agent_run_status,false;
end $function$;
revoke all on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) from public,anon,authenticated;
grant execute on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) to service_role;

create or replace function public.scheduled_agent_owner()
returns uuid language sql stable security definer set search_path='' as $$
  select c.owner_user_id from app_private.agent_scheduler_config c
  join public.user_roles r on r.user_id=c.owner_user_id and r.role='admin'
  where c.singleton and c.enabled
$$;
revoke all on function public.scheduled_agent_owner() from public,anon,authenticated;
grant execute on function public.scheduled_agent_owner() to service_role;

-- Called only by pg_cron after explicit enablement. Vault holds project_url
-- and agent_scheduler_secret; the same scheduler secret is an Edge Function
-- secret. pg_net is asynchronous and does not retry, while the slot key makes
-- any duplicate dispatch return the existing run instead of spending twice.
create or replace function app_private.dispatch_scheduled_agent(p_agent text)
returns bigint language plpgsql security definer set search_path='' as $$
declare request_id bigint; slot text:=to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD');
begin
  if p_agent not in ('chief_operator','story_intelligence') then raise exception 'scheduled_agent_not_allowed'; end if;
  if not exists(select from app_private.agent_scheduler_config where singleton and enabled) then
    raise exception 'scheduler_not_enabled';
  end if;
  execute $q$
    select net.http_post(
      url:=(select decrypted_secret from vault.decrypted_secrets where name='project_url')||'/functions/v1/agent-runner',
      headers:=jsonb_build_object('content-type','application/json',
        'x-agent-scheduler-secret',(select decrypted_secret from vault.decrypted_secrets where name='agent_scheduler_secret')),
      body:=jsonb_build_object('scheduled',true,'agent',$1,'slot',$2),
      timeout_milliseconds:=60000)
  $q$ into request_id using p_agent,slot;
  return request_id;
end $$;
revoke all on function app_private.dispatch_scheduled_agent(text) from public,anon,authenticated;

create or replace function app_private.enable_agent_schedules()
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from app_private.agent_scheduler_config c
    join public.user_roles r on r.user_id=c.owner_user_id and r.role='admin'
    where c.singleton and c.owner_user_id is not null) then
    raise exception 'scheduler_owner_admin_required';
  end if;
  if to_regnamespace('cron') is null or to_regnamespace('net') is null or to_regnamespace('vault') is null then
    raise exception 'pg_cron_pg_net_vault_required';
  end if;
  if (select count(*) from vault.decrypted_secrets where name in ('project_url','agent_scheduler_secret'))<>2 then
    raise exception 'scheduler_vault_secrets_required';
  end if;
  update app_private.agent_scheduler_config set enabled=true,updated_at=now() where singleton;
  perform cron.schedule('ohd-story-intelligence-weekly','0 7 * * 1',
    $job$select app_private.dispatch_scheduled_agent('story_intelligence')$job$);
  perform cron.schedule('ohd-chief-operator-weekly','30 7 * * 1',
    $job$select app_private.dispatch_scheduled_agent('chief_operator')$job$);
end $$;
revoke all on function app_private.enable_agent_schedules() from public,anon,authenticated;

create or replace function app_private.disable_agent_schedules()
returns void language plpgsql security definer set search_path='' as $$
begin
  update app_private.agent_scheduler_config set enabled=false,updated_at=now() where singleton;
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job
    where jobname in ('ohd-story-intelligence-weekly','ohd-chief-operator-weekly');
  end if;
end $$;
revoke all on function app_private.disable_agent_schedules() from public,anon,authenticated;
