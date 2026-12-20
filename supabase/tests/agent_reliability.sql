-- Agent reliability assertions. Runs after autonomous_orchestration.sql in a
-- database with every migration through 20261220130000_agent_reliability.sql
-- applied. Everything rolls back.
begin;

-- Stub pg_cron, pg_net and Vault only where they do not exist, so the
-- enable and kill paths can be proved without a scheduler. Transactional
-- DDL means the stubs disappear on rollback.
do $$
begin
  if to_regnamespace('cron') is null then
    execute 'create schema cron';
    execute 'create table cron.job(jobid bigint generated always as identity primary key,
               jobname text unique, schedule text, command text)';
    execute $func$create function cron.schedule(text,text,text) returns bigint
      language sql as $body$
        insert into cron.job(jobname,schedule,command) values($1,$2,$3)
        on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command
        returning jobid $body$ $func$;
    execute $func$create function cron.unschedule(bigint) returns boolean
      language sql as $body$ delete from cron.job where jobid=$1 returning true $body$ $func$;
  end if;
  if to_regnamespace('net') is null then
    execute 'create schema net';
  end if;
  if to_regnamespace('vault') is null then
    execute 'create schema vault';
    execute 'create table vault.decrypted_secrets(name text primary key, decrypted_secret text)';
    execute $i$insert into vault.decrypted_secrets values
      ('project_url','https://example.invalid'),
      ('agent_scheduler_secret','fixture-secret-fixture-secret-fixture')$i$;
  end if;
end $$;

do $$
declare
  owner uuid; job jsonb; job_id uuid; brief uuid; story uuid; r uuid; n int;
  job_state text; att int;
begin
  select user_id into owner from public.user_roles where role='admin' limit 1;
  update app_private.agent_scheduler_config set owner_user_id=owner where singleton;
  update app_private.orchestration_jobs set status='cancelled'
   where status in ('queued','deferred','running');
  update public.agent_runs set created_at=created_at-interval '2 days'
   where created_at>=date_trunc('day',now());

  -- Single weekly entry: enabling orchestration schedules only the
  -- orchestration entry and processor, and removes standalone jobs left
  -- from an earlier configuration.
  perform cron.schedule('ohd-story-intelligence-weekly','0 7 * * 1','select 1');
  perform cron.schedule('ohd-chief-operator-weekly','30 7 * * 1','select 1');
  perform app_private.enable_autonomous_orchestration();
  if exists(select from cron.job where jobname in
      ('ohd-story-intelligence-weekly','ohd-chief-operator-weekly'))
     or (select count(*) from cron.job where jobname in
      ('ohd-orchestration-weekly','ohd-orchestration-process'))<>2
  then raise exception 'orchestration is not the single weekly entry'; end if;
  if not exists(select from app_private.agent_scheduler_config
      where singleton and enabled and orchestration_enabled and not kill_switch)
  then raise exception 'orchestration flags not set'; end if;

  -- The standalone door stays shut while orchestration is enabled, at
  -- dispatch, at enablement and at reservation.
  begin
    perform app_private.dispatch_scheduled_agent('story_intelligence');
    raise exception 'standalone dispatch allowed';
  exception when others then
    if sqlerrm<>'orchestration_single_entry_active' then raise; end if;
  end;
  begin
    perform app_private.enable_agent_schedules();
    raise exception 'standalone enable allowed';
  exception when others then
    if sqlerrm<>'orchestration_single_entry_active' then raise; end if;
  end;
  update public.agent_budgets set enabled=true where agent='story_intelligence';
  begin
    perform public.reserve_agent_run('story_intelligence',owner,'{}','mock',
      'standalone-weekly-1',repeat('a',64),0.001,true);
    raise exception 'standalone reservation allowed';
  exception when others then
    if sqlerrm<>'orchestration_single_entry_active' then raise; end if;
  end;

  -- Exercise the real weekly insert twice, including the ON CONFLICT path.
  for n in 1..2 loop
    perform app_private.enqueue_orchestration('analytics_snapshot',null,null,null,
      'test:snapshot:'||gen_random_uuid(),jsonb_build_object('slot','2026-01-05'));
    job:=public.claim_orchestration_job();
    if job->>'transition' is distinct from 'analytics_snapshot' then raise exception 'missing snapshot job'; end if;
    perform public.execute_orchestration_job((job->>'id')::uuid);
  end loop;
  if (select count(*) from app_private.analytics_snapshots where slot='2026-01-05' and checksum=md5(metrics::text))<>1
    then raise exception 'expected one weekly snapshot'; end if;

  -- Budget exhaustion defers to the next window without consuming an
  -- attempt, and the deferred job is not claimable early.
  perform app_private.enqueue_orchestration('growth',null,'growth_retention',null,
    'test:defer:'||gen_random_uuid());
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  if job->>'transition'<>'growth' then raise exception 'defer fixture claim failed %',job; end if;
  perform public.finish_orchestration_job(job_id,null,false,'global_daily_budget_exhausted');
  select status,deferrals,attempts into job_state,n,att from app_private.orchestration_jobs where id=job_id;
  if job_state<>'deferred' or n<>1 or att<>0
     or not exists(select from app_private.orchestration_jobs
        where id=job_id and available_at>now() and available_at<=now()+interval '25 hours')
  then raise exception 'budget deferral failed: % % %',job_state,n,att; end if;
  if public.claim_orchestration_job() is not null then
    raise exception 'deferred job claimed early';
  end if;
  update app_private.orchestration_jobs set status='cancelled' where id=job_id;

  -- Stranded running jobs are recovered with bounded attempts.
  perform app_private.enqueue_orchestration('growth',null,'growth_retention',null,
    'test:stranded:'||gen_random_uuid());
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  update app_private.orchestration_jobs
     set claimed_at=now()-interval '30 minutes' where id=job_id;
  job:=public.claim_orchestration_job();
  if (job->>'id')::uuid<>job_id or (job->>'attempts')::int<>2
     or job->>'idempotency_key' not like '%:attempt:2'
  then raise exception 'stranded job not recovered for retry %',job; end if;
  update app_private.orchestration_jobs
     set claimed_at=now()-interval '30 minutes',attempts=3 where id=job_id;
  job:=public.claim_orchestration_job();
  if job is not null
     or not exists(select from app_private.orchestration_jobs
        where id=job_id and status='failed' and error='stranded_timeout')
  then raise exception 'stranded job not failed at attempt bound: claim % state %',job,
    (select oj.status||'/'||coalesce(oj.error,'')||'/'||oj.attempts from app_private.orchestration_jobs oj where oj.id=job_id);
  end if;

  -- A duplicate execution whose prior run failed is never marked
  -- successful. It requeues while attempts remain, then a genuinely
  -- succeeded run completes it.
  insert into app_private.inbox(kind,title,payload,state)
  values('stories','Reliability desk story','{"title":"Reliability desk story"}','desk')
  returning id into story;
  perform app_private.enqueue_orchestration('desk',story,'story_intelligence','desk',
    'test:desk:'||story);
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  insert into public.agent_runs(agent,status,requested_by,actual_cost_usd)
  values('story_intelligence','failed',owner,0.001) returning id into r;
  perform public.finish_orchestration_job(job_id,r,true);
  if not exists(select from app_private.orchestration_jobs
      where id=job_id and status='queued' and error='prior_run_failed')
  then raise exception 'failed prior run marked successful'; end if;
  update app_private.orchestration_jobs set available_at=now() where id=job_id;
  job:=public.claim_orchestration_job();
  if (job->>'id')::uuid<>job_id then raise exception 'desk retry not claimed'; end if;
  insert into public.agent_runs(agent,status,requested_by,actual_cost_usd,output)
  values('story_intelligence','succeeded',owner,0.001,
    '{"verdict":"human","notes":"fixture","checks":[]}') returning id into r;
  perform public.finish_orchestration_job(job_id,r,true);
  if not exists(select from app_private.orchestration_jobs
      where id=job_id and status='succeeded' and run_id=r)
  then raise exception 'succeeded prior run did not complete job'; end if;
  update public.agent_runs set created_at=created_at-interval '2 days'
   where created_at>=date_trunc('day',now());
  update app_private.inbox set state='human' where id=story;

  -- Protected capacity: at production-shaped limits, a brief cannot draw
  -- more than 70% of the Story Intelligence limit, and the desk can still
  -- reserve against the capacity the brief left behind. Totals are the
  -- unchanged production shape, global 0.0809.
  update public.agent_budgets set enabled=true,daily_limit_usd=0.027
   where agent='story_intelligence';
  -- Token limits are set explicitly because earlier suites in the full CI
  -- chain mutate agent_budgets (security assertions cap every agent at
  -- 3000 output tokens); the mocked Content Factory completion below
  -- reports 3600 output tokens against the production-shaped 6000 limit,
  -- and complete_agent_run must still reject usage beyond it.
  update public.agent_budgets set enabled=true,daily_limit_usd=0.0315,
    max_input_tokens=12000,max_output_tokens=6000,max_model_calls=1
   where agent='content_factory';
  update app_private.agent_global_budget set enabled=true,daily_limit_usd=0.0809
   where singleton;
  perform app_private.enqueue_orchestration('story_intelligence',null,
    'story_intelligence',null,'test:brief:'||gen_random_uuid());
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  begin
    perform public.reserve_agent_run('story_intelligence',owner,
      jsonb_build_object('orchestration_job_id',job_id),'mock',
      'test-brief-over-cap',repeat('b',64),0.019,true);
    raise exception 'brief drew on desk reserve';
  exception when others then
    if sqlerrm<>'agent_daily_budget_exhausted' then raise; end if;
  end;
  select run_id into r from public.reserve_agent_run('story_intelligence',owner,
    jsonb_build_object('orchestration_job_id',job_id),'mock',
    'test-brief-in-cap',repeat('b',64),0.0189,true);
  if not exists(select from app_private.orchestration_jobs
      where id=job_id and run_id=r)
  then raise exception 'reserved run not linked to job'; end if;
  perform public.fail_agent_run(r,'fixture','[]',0.010,null,null,1);
  perform public.finish_orchestration_job(job_id,r,false,'agent_run_failed');
  update app_private.orchestration_jobs set status='cancelled' where id=job_id;

  update app_private.inbox set state='desk',version=version+1 where id=story;
  select version into n from app_private.inbox where id=story;
  perform app_private.enqueue_orchestration('desk',story,'story_intelligence','desk',
    'test:desk-reserve:'||story||':'||n);
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  select run_id into r from public.reserve_agent_run('story_intelligence',owner,
    jsonb_build_object('workflow','desk','item_id',story,'version',n,
      'orchestration_job_id',job_id),'mock',
    'test-desk-reserve',repeat('c',64),0.0144,true);
  perform public.fail_agent_run(r,'fixture','[]',0.008,null,null,1);
  perform public.finish_orchestration_job(job_id,r,false,'agent_run_failed');
  update app_private.orchestration_jobs set status='cancelled' where id=job_id;
  update app_private.inbox set state='human' where id=story;
  update public.agent_runs set created_at=created_at-interval '2 days'
   where created_at>=date_trunc('day',now());

  -- A draft cannot draw the whole Content Factory limit. A rewrite that
  -- cannot fit beside the draft defers through the budget path instead of
  -- failing, and protected claim priority puts it first next window.
  insert into app_private.inbox(kind,title,payload,state)
  values('briefs','Reliability brief',
    '{"recommendations":["A couple repairs trust after concealed spending."]}','approved')
  returning id into brief;
  perform app_private.enqueue_orchestration('draft',brief,'content_factory','draft',
    'test:draft:'||brief);
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  begin
    perform public.reserve_agent_run('content_factory',owner,
      jsonb_build_object('workflow','draft','item_id',brief,'version',1,
        'orchestration_job_id',job_id),'mock',
      'test-draft-over-cap',repeat('d',64),0.028,true);
    raise exception 'draft drew on rewrite reserve';
  exception when others then
    if sqlerrm<>'agent_daily_budget_exhausted' then raise; end if;
  end;
  select run_id into r from public.reserve_agent_run('content_factory',owner,
    jsonb_build_object('workflow','draft','item_id',brief,'version',1,
      'orchestration_job_id',job_id),'mock',
    'test-draft-in-cap',repeat('d',64),0.027,true);
  perform public.fail_agent_run(r,'fixture','[]',0.020,null,null,1);
  perform public.finish_orchestration_job(job_id,r,false,'agent_run_failed');
  update app_private.orchestration_jobs set status='cancelled' where id=job_id;

  update app_private.inbox set state='ai_revision',version=version+1 where id=story;
  select version into n from app_private.inbox where id=story;
  perform app_private.enqueue_orchestration('rewrite',story,'content_factory','rewrite',
    'test:rewrite:'||story||':'||n);
  perform app_private.enqueue_orchestration('growth',null,'growth_retention',null,
    'test:after-rewrite:'||gen_random_uuid());
  job:=public.claim_orchestration_job();
  job_id:=(job->>'id')::uuid;
  if job->>'transition'<>'rewrite' then
    raise exception 'protected rewrite not claimed first %',job;
  end if;
  begin
    perform public.reserve_agent_run('content_factory',owner,
      jsonb_build_object('workflow','rewrite','item_id',story,'version',n,
        'orchestration_job_id',job_id),'mock',
      'test-rewrite-same-day',repeat('e',64),0.022,true);
    raise exception 'rewrite exceeded agent limit beside draft';
  exception when others then
    if sqlerrm<>'agent_daily_budget_exhausted' then raise; end if;
  end;
  perform public.finish_orchestration_job(job_id,null,false,'agent_daily_budget_exhausted');
  if not exists(select from app_private.orchestration_jobs
      where id=job_id and status='deferred' and deferrals=1)
  then raise exception 'rewrite was not deferred to next window'; end if;
  update app_private.orchestration_jobs set status='cancelled'
   where status in ('queued','deferred','running');
  update public.agent_runs set created_at=created_at-interval '2 days'
   where created_at>=date_trunc('day',now());

  -- Complete Content Factory path, mocked: saved response, atomic finish,
  -- private draft, and routing into the Owner Inbox Editorial Desk. No
  -- publish or send state is reachable from here.
  insert into public.agent_runs(agent,status,requested_by,reserved_cost_usd)
  values('content_factory','running',owner,0.022) returning id into r;
  perform public.agent_response_io(r,'save',
    '{"raw_text":"fixture","finish_reason":"stop","actual_cost_usd":0.020,
      "input_tokens":5000,"output_tokens":3600,"citations":[]}'::jsonb);
  perform public.agent_response_io(r,'finish',jsonb_build_object(
    'slug','reliability-story-'||r,
    'draft',jsonb_build_object('title','Reliability story',
      'summary','A private reliability fixture story for the owner inbox.',
      'featuredQuote','Honesty became gentler.',
      'sensitiveTopics','["marital conflict"]'::jsonb,
      'episodeTitle','What they were protecting',
      'episodeExcerpt','A private fixture excerpt for review.',
      'episodeBody',repeat('word ',2100),'readingMinutes',11),
    'output','{"title":"Reliability story"}'::jsonb));
  if not exists(select from public.agent_runs where id=r and status='succeeded')
     or not exists(select from app_private.inbox
        where run_id=r and kind='stories' and state='desk')
     or not exists(select from public.story_series
        where agent_run_id=r and status='draft')
  then raise exception 'content factory path did not reach owner inbox desk'; end if;
  update app_private.orchestration_jobs set status='cancelled'
   where status in ('queued','deferred','running');

  job_id:=app_private.enqueue_orchestration('growth',null,'growth_retention',null,
    'test:hold:'||gen_random_uuid());
  job:=public.claim_orchestration_job();
  perform public.finish_orchestration_job(job_id,null,false,'guardrail_owner_required');
  perform public.finish_orchestration_job(job_id,null,false,'guardrail_owner_required');
  if (select count(*) from app_private.inbox where state='human' and payload->>'job'=job_id::text)<>1
  then raise exception 'missing or duplicated guardrail alert'; end if;
  update public.agent_runs set created_at=created_at-interval '8 days' where created_at>=now()-interval '7 days';
  insert into public.agent_runs(agent,status,requested_by,reserved_cost_usd)
    values('story_intelligence','running',owner,0.010) returning id into r;
  perform public.fail_agent_run(r,'fixture','[]',0.011,null,null,1);
  if (app_private.verified_analytics_snapshot()->>'reservation_overruns_7d')::int is distinct from 1
     or (app_private.verified_analytics_snapshot()->>'reservation_excess_usd_7d')::numeric is distinct from 0.001
  then raise exception 'incorrect reservation variance'; end if;

  -- Emergency stop covers orchestration, processor, standalone schedules
  -- and the scheduler enabled flag, and cancels waiting work.
  perform app_private.enqueue_orchestration('growth',null,'growth_retention',null,
    'test:kill:'||gen_random_uuid());
  perform cron.schedule('ohd-story-intelligence-weekly','0 7 * * 1','select 1');
  perform app_private.kill_autonomous_orchestration();
  if exists(select from cron.job where jobname like 'ohd-%')
     or exists(select from app_private.agent_scheduler_config where singleton
        and (enabled or orchestration_enabled or not kill_switch))
     or exists(select from app_private.orchestration_jobs
        where status in ('queued','deferred'))
     or public.claim_orchestration_job() is not null
  then raise exception 'kill switch does not cover every door'; end if;
end $$;
rollback;
