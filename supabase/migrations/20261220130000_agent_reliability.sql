-- Agent reliability: single weekly entry point, budget deferral, stranded-job
-- recovery, prior-run verification and protected editorial-review capacity.
--
-- This migration changes no budget totals: per-agent rows and the global
-- daily limit are untouched. It only partitions how a scheduled run may draw
-- on its own agent limit, so brief generation cannot consume the capacity the
-- Editorial Desk needs later in the same chain, and a Content Factory draft
-- cannot consume the whole Content Factory limit before a rewrite is due.
-- Applying it schedules nothing and enables nothing.

-- ---------------------------------------------------------------------------
-- Job state: deferred is a first-class, visible state. available_at is the
-- next attempt time for both queued retries and budget deferrals.
-- ---------------------------------------------------------------------------
alter table app_private.orchestration_jobs
  add column if not exists deferrals int not null default 0
    check (deferrals between 0 and 7);

do $$
declare constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'app_private.orchestration_jobs'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%status%'
    and pg_get_constraintdef(oid) like '%queued%';
  if constraint_name is not null then
    execute format('alter table app_private.orchestration_jobs drop constraint %I', constraint_name);
  end if;
end $$;

alter table app_private.orchestration_jobs
  add constraint orchestration_jobs_status_check
  check (status in ('queued','deferred','running','succeeded','failed','cancelled'));

-- ---------------------------------------------------------------------------
-- Budget classes. share_of_agent_limit caps scheduled, non-protected classes.
-- Protected classes (desk, rewrite) may draw on the full agent limit, which
-- is exactly the capacity the non-protected cap leaves behind. Manual owner
-- runs are not class-capped: the reserve exists for the autonomous chain.
-- ---------------------------------------------------------------------------
create table if not exists app_private.agent_budget_classes (
  agent public.agent_type not null,
  budget_class text not null check (budget_class in ('brief','desk','draft','rewrite','assets','general')),
  share_of_agent_limit numeric(4,3) not null check (share_of_agent_limit > 0 and share_of_agent_limit <= 1),
  protected boolean not null default false,
  primary key (agent, budget_class)
);
insert into app_private.agent_budget_classes(agent, budget_class, share_of_agent_limit, protected) values
  ('story_intelligence', 'brief',   0.500, false),
  ('story_intelligence', 'desk',    0.500, true),
  ('content_factory',    'draft',   0.750, false),
  ('content_factory',    'rewrite', 0.250, true),
  ('growth_retention',   'general', 1.000, false),
  ('growth_retention',   'assets',  1.000, false),
  ('chief_operator',     'general', 1.000, false)
on conflict (agent, budget_class) do nothing;
revoke all on app_private.agent_budget_classes from public, anon, authenticated;
grant select on app_private.agent_budget_classes to service_role;
alter table app_private.agent_budget_classes enable row level security;

create or replace function app_private.budget_class_for(p_agent public.agent_type, p_input jsonb)
returns text language sql immutable set search_path='' as $$
  select case
    when p_input->>'workflow' in ('desk','rewrite','draft','assets') then p_input->>'workflow'
    when p_agent = 'story_intelligence' then 'brief'
    when p_agent = 'content_factory' then 'draft'
    else 'general'
  end
$$;

-- Budget accounting in reserve_agent_run uses date_trunc('day', now()), and
-- the database runs in UTC, so the next window opens at UTC midnight. Two
-- minutes of slack keeps the processor off the exact boundary.
create or replace function app_private.next_budget_window() returns timestamptz
language sql stable set search_path='' as $$
  select ((date_trunc('day', now() at time zone 'UTC') + interval '1 day')
          at time zone 'UTC') + interval '2 minutes'
$$;

create or replace function app_private.unschedule_cron_jobs(p_names text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
  if to_regnamespace('cron') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = any($1)'
      using p_names;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Single weekly entry point. While orchestration is enabled, the standalone
-- Story Intelligence and Chief Operator schedules must not exist, dispatch
-- must refuse, and a standalone scheduled reservation must be rejected, so
-- the same weekly work can never be bought twice through two doors.
-- ---------------------------------------------------------------------------
create or replace function app_private.enable_agent_schedules()
returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select from app_private.agent_scheduler_config
            where singleton and orchestration_enabled and not kill_switch) then
    raise exception 'orchestration_single_entry_active';
  end if;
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

-- Stopping covers every door: orchestration, its processor, the standalone
-- schedules and the scheduler enabled flag. disable pauses queued work,
-- kill cancels it. A model call already reserved cannot be recalled, but no
-- new claim or reservation can start once either has run.
create or replace function app_private.disable_agent_schedules()
returns void language plpgsql security definer set search_path='' as $$
begin
  update app_private.agent_scheduler_config
   set enabled=false,orchestration_enabled=false,kill_switch=true,updated_at=now()
   where singleton;
  perform app_private.unschedule_cron_jobs(array[
    'ohd-orchestration-weekly','ohd-orchestration-process',
    'ohd-story-intelligence-weekly','ohd-chief-operator-weekly']);
end $$;
revoke all on function app_private.disable_agent_schedules() from public,anon,authenticated;

create or replace function app_private.dispatch_scheduled_agent(p_agent text)
returns bigint language plpgsql security definer set search_path='' as $$
declare request_id bigint; slot text:=to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD');
begin
  if p_agent not in ('chief_operator','story_intelligence') then raise exception 'scheduled_agent_not_allowed'; end if;
  if exists(select from app_private.agent_scheduler_config
            where singleton and orchestration_enabled and not kill_switch) then
    raise exception 'orchestration_single_entry_active';
  end if;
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

-- Enabling orchestration no longer enables the standalone schedules as a
-- side effect. It validates the same owner and secrets, schedules only the
-- orchestration entry and processor, and removes any standalone jobs left
-- from an earlier configuration.
create or replace function app_private.enable_autonomous_orchestration() returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from app_private.agent_scheduler_config c
    join public.user_roles r on r.user_id=c.owner_user_id and r.role='admin'
    where c.singleton and c.owner_user_id is not null) then
    raise exception 'scheduler_owner_admin_required';
  end if;
  if to_regnamespace('cron') is null or to_regnamespace('net') is null or to_regnamespace('vault') is null
  then raise exception 'pg_cron_pg_net_vault_required'; end if;
  if (select count(*) from vault.decrypted_secrets where name in ('project_url','agent_scheduler_secret'))<>2 then
    raise exception 'scheduler_vault_secrets_required';
  end if;
  update app_private.agent_scheduler_config
   set enabled=true,orchestration_enabled=true,kill_switch=false,updated_at=now()
   where singleton;
  perform cron.schedule('ohd-orchestration-weekly','45 6 * * 1',
    $job$select app_private.enqueue_weekly_orchestration()$job$);
  perform cron.schedule('ohd-orchestration-process','*/15 * * * *',
    $job$select app_private.dispatch_orchestration()$job$);
  perform app_private.unschedule_cron_jobs(array[
    'ohd-story-intelligence-weekly','ohd-chief-operator-weekly']);
  perform app_private.audit_orchestration('orchestration_enabled');
end $$;

create or replace function app_private.kill_autonomous_orchestration() returns void
language plpgsql security definer set search_path='' as $$
begin
  update app_private.agent_scheduler_config
   set enabled=false,kill_switch=true,orchestration_enabled=false,updated_at=now()
   where singleton;
  update app_private.orchestration_jobs
   set status='cancelled',finished_at=now(),error='kill_switch'
   where status in ('queued','deferred');
  perform app_private.unschedule_cron_jobs(array[
    'ohd-orchestration-weekly','ohd-orchestration-process',
    'ohd-story-intelligence-weekly','ohd-chief-operator-weekly']);
  perform app_private.audit_orchestration('kill_switch_activated');
end $$;

-- ---------------------------------------------------------------------------
-- Stranded-job recovery. The runner's longest model call is bounded at 100
-- seconds and pg_net at 120, so a job still running after 20 minutes has
-- lost its executor. A linked run that already succeeded completes the job
-- without new spend. Anything else is requeued while attempts remain, then
-- failed. Attempts are bounded by the existing 0..3 check.
-- ---------------------------------------------------------------------------
create or replace function app_private.recover_stranded_orchestration_jobs()
returns int language plpgsql security definer set search_path='' as $$
declare j app_private.orchestration_jobs; recovered int := 0;
begin
  update app_private.orchestration_jobs
   set status='failed',finished_at=now(),error='attempts_exhausted'
   where status in ('queued','deferred') and attempts >= 3;

  for j in
    select * from app_private.orchestration_jobs
    where status='running' and claimed_at < now() - interval '20 minutes'
    for update skip locked
  loop
    recovered := recovered + 1;
    if exists(select from public.agent_runs r
              where r.status='succeeded'
                and (r.id = j.run_id
                     or r.idempotency_key like 'orchestration:' || j.id || '%')) then
      update app_private.orchestration_jobs
       set status='succeeded',finished_at=now(),error=null,
           run_id=coalesce(j.run_id,
             (select r.id from public.agent_runs r
              where r.status='succeeded'
                and r.idempotency_key like 'orchestration:' || j.id || '%'
              order by r.created_at desc limit 1))
       where id=j.id;
      perform app_private.audit_orchestration('job_recovered_succeeded',j.item_id,j.id,
        j.run_id,'running','succeeded',j.transition);
    elsif j.attempts >= 3 then
      update app_private.orchestration_jobs
       set status='failed',finished_at=now(),error='stranded_timeout'
       where id=j.id;
      perform app_private.audit_orchestration('job_failed',j.item_id,j.id,j.run_id,
        'running','failed',j.transition,jsonb_build_object('error','stranded_timeout'));
      perform app_private.learn_editorial_memory(j.item_id,'failed',
        j.transition || ' stranded after ' || j.attempts || ' attempts','failed:' || j.id);
    else
      update app_private.orchestration_jobs
       set status='queued',available_at=now(),claimed_at=null,error='stranded_recovered'
       where id=j.id;
      perform app_private.audit_orchestration('job_stranded_recovered',j.item_id,j.id,
        j.run_id,'running','queued',j.transition,
        jsonb_build_object('attempts',j.attempts));
    end if;
  end loop;
  return recovered;
end $$;

-- Claim one job. Protected review work (desk, rewrite) is claimed before new
-- generation, so a deferred review is never queued behind fresh briefs on
-- the day its budget window opens. The idempotency key carries the attempt,
-- so a legitimate retry after a failed run is a new reservation, while a
-- duplicate dispatch inside one attempt still returns the existing run.
create or replace function public.claim_orchestration_job()
returns jsonb language plpgsql security definer set search_path='' as $$
declare j app_private.orchestration_jobs; i app_private.inbox; inp jsonb; metrics jsonb;
begin
 if not app_private.orchestration_active() then return null; end if;
 perform app_private.recover_stranded_orchestration_jobs();
 select * into j from app_private.orchestration_jobs
  where status in ('queued','deferred') and available_at<=now() and attempts<3
  order by case when transition in ('desk','rewrite') then 0 else 1 end,
           available_at, created_at
  for update skip locked limit 1;
 if not found then return null; end if;
 update app_private.orchestration_jobs
  set status='running',attempts=attempts+1,claimed_at=now(),error=null
  where id=j.id returning * into j;
 if j.item_id is not null then select * into i from app_private.inbox where id=j.item_id; end if;
 metrics:=app_private.verified_analytics_snapshot();
 inp:=case j.transition
  when 'story_intelligence' then jsonb_build_object(
    'brief','Use the complete published inventory, approved research, editorial memory, Growth audience insights and verified analytics in context. Identify the strongest next story gap and recommend exactly one concrete brief first, with overlap and safety notes.',
    'knowledge_query','Christian marriage honest conversation repair trust tenderness',
    'constraints','Internal brief only. Stop before drafting or publishing.')
  when 'draft' then jsonb_build_object('workflow','draft','item_id',i.id,'version',i.version,
    'brief',coalesce(i.payload#>>'{recommendations,0}',i.title),
    'knowledge_query',coalesce(i.payload#>>'{recommendations,0}',i.title),
    'constraints','Private draft only. Stop in Editorial Desk; never publish or send.')
  when 'desk' then jsonb_build_object('workflow','desk','item_id',i.id,'version',i.version,
    'brief','Independently review this private draft against the desk checks. Pass only if every check passes; safety uncertainty means human.',
    'constraints','Review only. Never rewrite, publish or send.')
  when 'rewrite' then jsonb_build_object('workflow','rewrite','item_id',i.id,'version',i.version,
    'brief','Revise the private draft only to address the Editorial Desk notes, preserving originality and safety.',
    'knowledge_query',i.title,'constraints','Private revision only. Maximum two AI revisions; never publish or send.')
  when 'assets' then jsonb_build_object('workflow','assets','item_id',i.id,'version',i.version,
    'objective','Prepare private Facebook, email, card, SEO and image-brief assets for this desk-passed story.',
    'verified_metrics',metrics,'constraints','Prepare only. Stop in Owner Inbox before Facebook posting or email sending.')
  when 'growth' then jsonb_build_object(
    'objective','Propose one low-pressure growth or retention experiment and campaign from verified server-side aggregates and the complete inventory.',
    'verified_metrics',metrics,'constraints','Private campaign proposal only. Never send, post or spend.')
  when 'chief' then jsonb_build_object(
    'objective','Produce the weekly owner report covering health, costs, failures, queue, archive reasons, inventory checksum, analytics limits and items waiting for owner publish/send approval.',
    'system_snapshot',metrics,'constraints','Private Owner Inbox report only. Never publish, send, deploy or change permissions.')
  else '{}'::jsonb end;
 if j.agent is not null then inp:=inp||jsonb_build_object('orchestration_job_id',j.id); end if;
 perform app_private.audit_orchestration('job_claimed',j.item_id,j.id,null,'queued','running',j.transition,
   jsonb_build_object('attempt',j.attempts));
 return jsonb_build_object('id',j.id,'transition',j.transition,'item_id',j.item_id,
   'agent',j.agent,'workflow',j.workflow,'input',inp,'attempts',j.attempts,
   'idempotency_key','orchestration:'||j.id||':attempt:'||j.attempts);
end $$;
revoke all on function public.claim_orchestration_job() from public,anon,authenticated;
grant execute on function public.claim_orchestration_job() to service_role;

-- Finish one job. Success is verified against the linked run, never taken
-- on trust: a duplicate execution that finds its prior run failed is a
-- failure, not a success. Budget exhaustion defers to the next budget
-- window without consuming an attempt, bounded at seven deferrals.
-- Transient and output-format failures requeue with backoff while attempts
-- remain. Everything else fails, as before.
create or replace function public.finish_orchestration_job(p_job uuid,p_run uuid,p_ok boolean,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
  j app_private.orchestration_jobs;
  effective_ok boolean := p_ok;
  err text := p_error;
  retryable boolean;
begin
  select * into j from app_private.orchestration_jobs
   where id=p_job and status='running' for update;
  if not found then return; end if;

  if effective_ok and j.agent is not null then
    if p_run is null then
      effective_ok := false; err := 'missing_agent_run';
    elsif not exists(select from public.agent_runs
                     where id=p_run and status='succeeded') then
      effective_ok := false;
      err := case when exists(select from public.agent_runs
                              where id=p_run and status='failed')
                  then 'prior_run_failed' else 'prior_run_not_succeeded' end;
    end if;
  end if;

  if effective_ok then
    update app_private.orchestration_jobs
     set status='succeeded',run_id=p_run,error=null,finished_at=now()
     where id=j.id returning * into j;
    perform app_private.audit_orchestration('job_succeeded',j.item_id,j.id,p_run,
      'running','succeeded',j.transition);
    return;
  end if;

  if err like 'agent_daily_budget_exhausted%'
     or err like 'global_daily_budget_exhausted%' then
    if j.deferrals < 7 then
      update app_private.orchestration_jobs
       set status='deferred',run_id=coalesce(p_run,run_id),error=err,
           deferrals=deferrals+1,attempts=greatest(attempts-1,0),
           available_at=app_private.next_budget_window(),claimed_at=null
       where id=j.id returning * into j;
      perform app_private.audit_orchestration('job_deferred',j.item_id,j.id,p_run,
        'running','deferred',j.transition,
        jsonb_build_object('error',err,'deferrals',j.deferrals,
                           'next_attempt_at',j.available_at));
      return;
    end if;
    err := err || ':deferrals_exhausted';
  end if;

  retryable := err in ('prior_run_failed','prior_run_not_succeeded',
                       'agent_run_already_active','orchestration_step_failed',
                       'gateway_response_truncated','gateway_response_invalid_json',
                       'gateway_response_schema_invalid','gateway_response_incomplete',
                       'agent_run_failed')
               or err like 'gateway\_5%' or err = 'gateway_429';
  if retryable and j.attempts < 3 then
    update app_private.orchestration_jobs
     set status='queued',run_id=coalesce(p_run,run_id),error=err,
         available_at=now() + make_interval(mins => 15 * j.attempts),
         claimed_at=null
     where id=j.id returning * into j;
    perform app_private.audit_orchestration('job_retry_queued',j.item_id,j.id,p_run,
      'running','queued',j.transition,
      jsonb_build_object('error',err,'attempts',j.attempts,
                         'next_attempt_at',j.available_at));
    return;
  end if;

  update app_private.orchestration_jobs
   set status='failed',run_id=coalesce(p_run,run_id),error=err,finished_at=now()
   where id=j.id returning * into j;
  perform app_private.audit_orchestration('job_failed',j.item_id,j.id,p_run,
    'running','failed',j.transition,jsonb_build_object('error',err));
  perform app_private.learn_editorial_memory(j.item_id,'failed',
    j.transition||' failed: '||coalesce(err,'unknown'),'failed:'||j.id);
end $$;
revoke all on function public.finish_orchestration_job(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.finish_orchestration_job(uuid,uuid,boolean,text) to service_role;

-- ---------------------------------------------------------------------------
-- Reservations. Based on the orchestration-era definition, with three
-- additions: the single-entry guard for standalone scheduled runs, the
-- budget-class cap for scheduled non-protected classes, and linking the
-- reserved run back to its orchestration job so stranded recovery and
-- duplicate checks can see it. Per-agent and global caps are unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.reserve_agent_run(p_agent agent_type,p_requested_by uuid,p_input jsonb,p_model text,p_idempotency_key text,p_request_fingerprint text,p_reserved_cost_usd numeric,p_scheduled boolean default false)
returns table(run_id uuid,run_status agent_run_status,duplicate boolean)
language plpgsql security definer set search_path='' as $$
declare existing public.agent_runs%rowtype; per_agent public.agent_budgets%rowtype;
 global_budget app_private.agent_global_budget%rowtype; agent_spend numeric:=0;
 global_spend numeric:=0; class_spend numeric:=0; class_share numeric;
 run_class text; created_id uuid;
begin
 if p_scheduled then
   if not exists(select from app_private.agent_scheduler_config c
     join public.user_roles r on r.user_id=c.owner_user_id and r.role='admin'
     where c.singleton and c.enabled and c.owner_user_id=p_requested_by)
   then raise exception 'scheduler_not_enabled'; end if;
   if p_input ? 'orchestration_job_id' then
     if not app_private.orchestration_active() or not exists(
       select from app_private.orchestration_jobs j
       where j.id=(p_input->>'orchestration_job_id')::uuid and j.status='running'
         and j.agent=p_agent and j.workflow is not distinct from (p_input->>'workflow')
         and (j.item_id is null or j.item_id=(p_input->>'item_id')::uuid))
     then raise exception 'orchestration_job_invalid'; end if;
   elsif exists(select from app_private.agent_scheduler_config
                where singleton and orchestration_enabled and not kill_switch) then
     raise exception 'orchestration_single_entry_active';
   elsif p_agent not in ('chief_operator','story_intelligence') then
     raise exception 'scheduled_agent_not_allowed';
   end if;
 end if;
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
 select * into existing from public.agent_runs where agent=p_agent and idempotency_key=p_idempotency_key limit 1;
 if found then
   if existing.request_fingerprint is distinct from p_request_fingerprint then
     raise exception 'idempotency_key_reused_with_different_request'; end if;
   if p_input ? 'orchestration_job_id' then
     update app_private.orchestration_jobs set run_id=existing.id
      where id=(p_input->>'orchestration_job_id')::uuid and status='running';
   end if;
   return query select existing.id,existing.status,true; return;
 end if;
 if exists(select 1 from public.agent_runs where agent=p_agent and status in ('queued','running'))
 then raise exception 'agent_run_already_active'; end if;
 select * into per_agent from public.agent_budgets where agent=p_agent for update;
 if not found or not per_agent.enabled then raise exception 'agent_disabled'; end if;
 select * into global_budget from app_private.agent_global_budget where singleton for update;
 if not found or not global_budget.enabled then raise exception 'global_agent_budget_disabled'; end if;
 select coalesce(sum(case when status in ('queued','running') then reserved_cost_usd
   when status in ('succeeded','failed') then coalesce(actual_cost_usd,reserved_cost_usd) else 0 end),0)
 into agent_spend from public.agent_runs where agent=p_agent and created_at>=date_trunc('day',now());
 select coalesce(sum(case when status in ('queued','running') then reserved_cost_usd
   when status in ('succeeded','failed') then coalesce(actual_cost_usd,reserved_cost_usd) else 0 end),0)
 into global_spend from public.agent_runs where created_at>=date_trunc('day',now());
 if agent_spend+p_reserved_cost_usd>per_agent.daily_limit_usd then raise exception 'agent_daily_budget_exhausted'; end if;
 if global_spend+p_reserved_cost_usd>global_budget.daily_limit_usd then raise exception 'global_daily_budget_exhausted'; end if;
 if p_scheduled then
   run_class := app_private.budget_class_for(p_agent, coalesce(p_input,'{}'));
   select share_of_agent_limit into class_share
     from app_private.agent_budget_classes
    where agent=p_agent and budget_class=run_class and not protected;
   if class_share is not null and class_share < 1 then
     select coalesce(sum(case when status in ('queued','running') then reserved_cost_usd
       when status in ('succeeded','failed') then coalesce(actual_cost_usd,reserved_cost_usd) else 0 end),0)
     into class_spend from public.agent_runs
     where agent=p_agent and created_at>=date_trunc('day',now())
       and app_private.budget_class_for(agent, input)=run_class;
     if class_spend+p_reserved_cost_usd>class_share*per_agent.daily_limit_usd then
       raise exception 'agent_daily_budget_exhausted';
     end if;
   end if;
 end if;
 insert into public.agent_runs(agent,status,scheduled,requested_by,input,model,idempotency_key,
   request_fingerprint,reserved_cost_usd,model_calls,started_at)
 values(p_agent,'running',p_scheduled,p_requested_by,coalesce(p_input,'{}'),p_model,
   p_idempotency_key,p_request_fingerprint,p_reserved_cost_usd,0,now())
 returning id into created_id;
 if p_input ? 'orchestration_job_id' then
   update app_private.orchestration_jobs set run_id=created_id
    where id=(p_input->>'orchestration_job_id')::uuid and status='running';
 end if;
 return query select created_id,'running'::public.agent_run_status,false;
end $$;
revoke all on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) from public,anon,authenticated;
grant execute on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) to service_role;


-- Editorial context, reasserted from the orchestration definition with one
-- repair: lessons again exclude memory rows tied to research items. That
-- filter was dropped when the inventory context was added, which let a
-- rejected research source reach Story Intelligence through lessons even
-- though approved_research correctly excluded it.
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
    (mode='assets' and i.kind='stories' and p_agent='growth_retention' and
      (i.state in ('approved','released','scheduled') or
       (i.state='pending' and i.payload->>'desk_verdict'='pass')))
   ) then raise exception 'invalid_workflow_step'; end if;
   ctx:=jsonb_build_object('assignment',case when mode='rewrite' then jsonb_build_object('title',i.payload->'title','episode',i.payload->'episode')
     when mode='desk' then i.payload-array['editorial_notes','limitations','generated_content'] else i.payload end,
     'revision_notes',case when mode='rewrite' then i.note end);
 end if;
 inventory:=app_private.published_story_inventory();
 if p_agent in ('story_intelligence','content_factory','growth_retention') then
   ctx:=ctx||jsonb_build_object('published_story_inventory',inventory);
 elsif p_agent='chief_operator' then
   ctx:=ctx||jsonb_build_object('published_story_inventory',jsonb_build_object(
     'complete',inventory->'complete','total',inventory->'total','checksum',inventory->'checksum'));
 end if;
 ctx:=ctx||jsonb_build_object('verified_analytics',app_private.verified_analytics_snapshot());
 if mode is distinct from 'desk' and p_agent in ('story_intelligence','content_factory','growth_retention') then
   ctx:=ctx||jsonb_build_object('owner_approved_priorities',
     (select left((payload->'priorities')::text,650) from app_private.inbox where kind='reports' and state='approved' order by created_at desc limit 1),
     'growth_audience_insights',
     (select left(payload::text,900) from app_private.inbox where kind='campaigns' order by created_at desc limit 1),
     'chief_priorities',
     (select left((payload->'priorities')::text,900) from app_private.inbox where kind='reports' order by created_at desc limit 1));
 end if;
 if p_agent in ('chief_operator','growth_retention') then
   return ctx||jsonb_build_object('weekly',app_private.weekly_snapshot()); end if;
 ctx:=ctx||jsonb_build_object('preferences',(select jsonb_agg(detail) from
   (select detail from app_private.editorial_memory where bucket='preferences'
    order by (decision='house style') desc,created_at desc limit 6)p));
 if mode='desk' then return ctx; end if;
 return ctx||jsonb_build_object(
  'lessons',(select jsonb_agg(left(detail,240)) from (select detail from app_private.editorial_memory
    where bucket<>'preferences' and not exists
      (select from app_private.inbox i2 where i2.id=item_id and i2.kind='research')
    order by created_at desc limit 6)r),
  'approved_research',(select coalesce(jsonb_agg(jsonb_build_object(
      'text',left(payload->>'text',600),'citations',payload->'citations')),'[]')
    from (select payload from app_private.inbox where kind='research' and state='approved'
      order by created_at desc limit 3)q),
  'audience_insights',(select left(payload::text,900) from app_private.inbox
    where kind='campaigns' order by created_at desc limit 1));
end $$;
revoke all on function public.editorial_context(text,jsonb,uuid) from public,anon,authenticated;

revoke all on function app_private.budget_class_for(public.agent_type,jsonb),
  app_private.next_budget_window(),
  app_private.unschedule_cron_jobs(text[]),
  app_private.recover_stranded_orchestration_jobs(),
  app_private.enable_autonomous_orchestration(),
  app_private.kill_autonomous_orchestration()
  from public,anon,authenticated;
