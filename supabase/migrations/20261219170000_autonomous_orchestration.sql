-- Autonomous editorial orchestration, stopping before publication or sending.
-- Disabled by default. Enabling requires the scheduler foundation in PR #31,
-- Vault/Edge secrets, pg_cron and pg_net, and an explicit owner call.

alter table app_private.agent_scheduler_config
  add column if not exists orchestration_enabled boolean not null default false,
  add column if not exists kill_switch boolean not null default true;

create table if not exists app_private.orchestration_events (
  id bigint generated always as identity primary key,
  item_id uuid references app_private.inbox(id),
  job_id uuid,
  run_id uuid references public.agent_runs(id),
  actor text not null,
  event text not null,
  from_state text,
  to_state text,
  reason text,
  detail jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create table if not exists app_private.orchestration_jobs (
  id uuid primary key default gen_random_uuid(),
  transition text not null check (transition in
    ('research_scout','analytics_snapshot','story_intelligence','approve_brief','draft','desk','rewrite','assets','growth','chief','memory_learn')),
  item_id uuid references app_private.inbox(id),
  agent public.agent_type,
  workflow text,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  attempts int not null default 0 check (attempts between 0 and 3),
  run_id uuid references public.agent_runs(id),
  error text,
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists orchestration_jobs_queue_idx
  on app_private.orchestration_jobs(status,available_at,created_at);
alter table app_private.orchestration_events
  add constraint orchestration_events_job_fk foreign key(job_id)
  references app_private.orchestration_jobs(id);

create table if not exists app_private.research_source_allowlist (
  domain text primary key check (domain ~ '^[a-z0-9.-]+$'),
  label text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
insert into app_private.research_source_allowlist(domain,label) values
  ('gutenberg.org','Project Gutenberg public-domain texts'),
  ('openbible.info','OpenBible reference material')
on conflict(domain) do nothing;

create table if not exists app_private.analytics_snapshots (
  id uuid primary key default gen_random_uuid(),
  slot text not null unique,
  source text not null default 'verified_server_aggregates',
  metrics jsonb not null,
  checksum text not null,
  created_at timestamptz not null default now()
);
revoke all on app_private.orchestration_events,app_private.orchestration_jobs,
  app_private.research_source_allowlist,app_private.analytics_snapshots
  from public,anon,authenticated;
grant select,insert,update on app_private.orchestration_events,app_private.orchestration_jobs,
  app_private.analytics_snapshots to service_role;
grant select on app_private.research_source_allowlist to service_role;
alter table app_private.orchestration_events enable row level security;
alter table app_private.orchestration_jobs enable row level security;
alter table app_private.research_source_allowlist enable row level security;
alter table app_private.analytics_snapshots enable row level security;
create unique index if not exists inbox_research_dedupe_idx
  on app_private.inbox((payload->>'dedupe_key')) where kind='research' and payload ? 'dedupe_key';

create or replace function app_private.orchestration_active() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select enabled and orchestration_enabled and not kill_switch
   from app_private.agent_scheduler_config where singleton),false)
$$;

create or replace function app_private.audit_orchestration(
  p_event text,p_item uuid default null,p_job uuid default null,p_run uuid default null,
  p_from text default null,p_to text default null,p_reason text default null,
  p_detail jsonb default '{}',p_dedupe text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.orchestration_events(item_id,job_id,run_id,actor,event,from_state,to_state,reason,detail,dedupe_key)
 values(p_item,p_job,p_run,'orchestrator',p_event,p_from,p_to,p_reason,coalesce(p_detail,'{}'),p_dedupe)
 on conflict(dedupe_key) do nothing;
end $$;

create or replace function app_private.enqueue_orchestration(
  p_transition text,p_item uuid,p_agent public.agent_type,p_workflow text,p_key text,p_payload jsonb default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare j uuid;
begin
 if not app_private.orchestration_active() then return null; end if;
 insert into app_private.orchestration_jobs(transition,item_id,agent,workflow,idempotency_key,payload)
 values(p_transition,p_item,p_agent,p_workflow,p_key,coalesce(p_payload,'{}'))
 on conflict(idempotency_key) do update set idempotency_key=excluded.idempotency_key
 returning id into j;
 perform app_private.audit_orchestration('job_queued',p_item,j,null,null,p_transition,null,
   jsonb_build_object('agent',p_agent,'workflow',p_workflow),'queue:'||p_key);
 return j;
end $$;

create or replace function app_private.verified_analytics_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'source','verified_server_aggregates',
  'excluded',jsonb_build_array('reader_tally','unconsented_client_events','ga4_not_read_back'),
  'inventory',jsonb_build_object('total',(app_private.published_story_inventory()->>'total')::int,
    'checksum',app_private.published_story_inventory()->>'checksum'),
  'published_stories',(select count(*) from public.story_series where status='published'),
  'published_episodes',(select count(*) from public.story_episodes where status='published'),
  'published_this_week',(select count(*) from public.story_episodes where status='published' and published_at>=now()-interval '7 days'),
  'confirmed_subscribers',(select count(*) from public.subscribers where confirmed),
  'confirmed_weekly_opt_ins',(select count(*) from public.subscribers where confirmed and weekly_opt_in),
  'queue',(select coalesce(jsonb_object_agg(state,n),'{}') from (select state,count(*) n from app_private.inbox group by state)q),
  'runs_7d',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days'),
  'failed_7d',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days' and status='failed'),
  'cost_7d_usd',(select coalesce(sum(actual_cost_usd),0) from public.agent_runs where created_at>=now()-interval '7 days'),
  'pending_cost_holds_usd',(select coalesce(sum(reserved_cost_usd),0) from public.agent_runs where status='failed' and actual_cost_usd is null),
  'decisions_7d',(select coalesce(jsonb_object_agg(decision,n),'{}') from
    (select decision,count(*) n from app_private.editorial_memory where created_at>=now()-interval '7 days' group by decision)q),
  'weekly',app_private.weekly_snapshot())
$$;

create or replace function app_private.screen_research_text(p_text text) returns text
language sql immutable set search_path='' as $$
 select case when lower(coalesce(p_text,'')) ~
   '(ignore (all )?(previous|prior) instructions|system prompt|developer message|reveal.*(secret|token|password)|send (an )?email|publish this|execute (this|the following)|you are now|jailbreak)'
 then 'prompt_injection_suspected' else 'clear' end
$$;

-- Research Scout v1 deliberately does not fetch arbitrary web pages. It
-- screens the curated, production-approved KB and an allowlisted submission
-- queue. External fetching needs a licensed source connector and SSRF-safe
-- fetcher; citations and dedupe keys are preserved either way.
create or replace function app_private.run_research_scout(p_slot text) returns int
language plpgsql security definer set search_path='' as $$
declare d record; n int:=0; excerpt text; screen text; item uuid;
begin
 for d in
  select * from public.kb_documents
  where is_active and ingestion_policy='production_rag'
    and categories && array['christian-marriage','marriage','christian-family','christian-parenting','courtship']
    and not exists(select from app_private.inbox i where i.kind='research'
      and i.payload->>'dedupe_key'='kb:'||external_id)
  order by retrieval_weight desc,created_at limit 3
 loop
  select left(content,900) into excerpt from public.kb_chunks
   where document_id=d.id order by chunk_index limit 1;
  screen:=app_private.screen_research_text(coalesce(excerpt,''));
  insert into app_private.inbox(kind,title,payload,state)
  values('research',left(d.title,125),jsonb_build_object(
    'text',coalesce(excerpt,''),'dedupe_key','kb:'||d.external_id,
    'internal_approved',screen='clear','screening',screen,
    'citations',jsonb_build_array(jsonb_build_object('source_id',d.external_id,'title',d.title,
      'author',d.author,'source_sha256',d.source_sha256,'license_status',d.license_status,
      'categories',d.categories,'risk_tags',d.risk_tags))),
    case when screen='clear' then 'approved' else 'human' end)
  on conflict do nothing returning id into item;
  if item is not null then
    n:=n+1;
    perform app_private.audit_orchestration('research_screened',item,null,null,null,
      case when screen='clear' then 'approved' else 'human' end,screen,
      jsonb_build_object('source_id',d.external_id,'slot',p_slot),'research:kb:'||d.external_id);
  end if;
 end loop;
 return n;
end $$;

create or replace function public.submit_allowlisted_research(
  p_url text,p_title text,p_text text,p_citation text) returns uuid
language plpgsql security definer set search_path='' as $$
declare host text; screen text; item uuid; key text;
begin
 host:=lower(substring(p_url from '^https://([^/:]+)'));
 if host is null or not exists(select from app_private.research_source_allowlist where domain=host and enabled)
 then raise exception 'research_source_not_allowlisted'; end if;
 if length(trim(coalesce(p_title,'')))<3 or length(trim(coalesce(p_text,'')))<40
    or length(trim(coalesce(p_citation,'')))<10 then raise exception 'research_citation_required'; end if;
 screen:=app_private.screen_research_text(p_title||' '||p_text||' '||p_citation);
 key:='url:'||md5(lower(p_url));
 insert into app_private.inbox(kind,title,payload,state)
 values('research',left(p_title,125),jsonb_build_object('text',left(p_text,6000),
  'dedupe_key',key,'internal_approved',screen='clear','screening',screen,
  'citations',jsonb_build_array(jsonb_build_object('url',p_url,'title',p_title,'citation',p_citation))),
  case when screen='clear' then 'approved' else 'human' end)
 on conflict do nothing returning id into item;
 if item is null then select id into item from app_private.inbox where kind='research' and payload->>'dedupe_key'=key; end if;
 perform app_private.audit_orchestration('research_submitted',item,null,null,null,null,screen,
   jsonb_build_object('host',host),'research:'||key);
 return item;
end $$;
revoke all on function public.submit_allowlisted_research(text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_allowlisted_research(text,text,text,text) to service_role;

create or replace function app_private.learn_editorial_memory(p_item uuid,p_decision text,p_detail text,p_key text)
returns void language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.orchestration_events(item_id,actor,event,reason,dedupe_key)
 values(p_item,'orchestrator','memory_learned',p_decision,'memory:'||p_key)
 on conflict(dedupe_key) do nothing;
 if found then
  insert into app_private.editorial_memory(item_id,bucket,decision,detail)
  values(p_item,case when p_decision in ('archived','reject','rejected') then 'rejected'
                     when p_decision in ('released','approved','performance') then 'performance'
                     else 'revisions' end,
         'autonomous:'||p_decision,left(p_detail,800));
 end if;
end $$;

-- Claim one job and construct its model input server-side. Caller input is
-- never trusted for scheduled orchestration.
create or replace function public.claim_orchestration_job()
returns jsonb language plpgsql security definer set search_path='' as $$
declare j app_private.orchestration_jobs; i app_private.inbox; inp jsonb; metrics jsonb;
begin
 if not app_private.orchestration_active() then return null; end if;
 select * into j from app_private.orchestration_jobs
  where status='queued' and available_at<=now()
  order by created_at for update skip locked limit 1;
 if not found then return null; end if;
 update app_private.orchestration_jobs set status='running',attempts=attempts+1,claimed_at=now()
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
 perform app_private.audit_orchestration('job_claimed',j.item_id,j.id,null,'queued','running',j.transition);
 return jsonb_build_object('id',j.id,'transition',j.transition,'item_id',j.item_id,
   'agent',j.agent,'workflow',j.workflow,'input',inp,'idempotency_key','orchestration:'||j.id);
end $$;
revoke all on function public.claim_orchestration_job() from public,anon,authenticated;
grant execute on function public.claim_orchestration_job() to service_role;

create or replace function public.execute_orchestration_job(p_job uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j app_private.orchestration_jobs; i app_private.inbox; result jsonb:='{}'; slot text;
begin
 if not app_private.orchestration_active() then raise exception 'orchestration_not_enabled'; end if;
 select * into j from app_private.orchestration_jobs where id=p_job and status='running' for update;
 if not found then raise exception 'job_not_running'; end if;
 slot:=coalesce(j.payload->>'slot',to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD'));
 if j.transition='research_scout' then
   result:=jsonb_build_object('research_items',app_private.run_research_scout(slot));
 elsif j.transition='analytics_snapshot' then
   insert into app_private.analytics_snapshots(slot,metrics,checksum)
   values(slot,app_private.verified_analytics_snapshot(),
     md5(app_private.verified_analytics_snapshot()::text))
   on conflict(slot) do nothing;
   result:=jsonb_build_object('slot',slot,'source','verified_server_aggregates');
 elsif j.transition='approve_brief' then
   select * into i from app_private.inbox where id=j.item_id for update;
   if not found or i.kind<>'briefs' or i.state<>'pending' then raise exception 'brief_not_pending'; end if;
   if coalesce(i.payload#>>'{recommendations,0}','')='' or
      lower(i.payload::text) ~ '(coercion|abuse|self-harm|suicide)' then
     update app_private.inbox set state='human',version=version+1,
       note='Autonomous brief approval stopped for owner judgement.' where id=i.id;
     result:=jsonb_build_object('state','human');
   else
     update app_private.inbox set state='approved',version=version+1,
       payload=payload||jsonb_build_object('internal_approved',true) where id=i.id returning * into i;
     perform app_private.enqueue_orchestration('draft',i.id,'content_factory','draft',
       'draft:'||i.id||':'||i.version);
     result:=jsonb_build_object('state','approved','next','draft');
   end if;
 elsif j.transition='memory_learn' then
   perform app_private.learn_editorial_memory(j.item_id,coalesce(j.payload->>'decision','outcome'),
     coalesce(j.payload->>'detail','Autonomous workflow outcome recorded.'),j.idempotency_key);
   result:=jsonb_build_object('learned',true);
 else raise exception 'model_job_requires_runner'; end if;
 update app_private.orchestration_jobs set status='succeeded',finished_at=now() where id=j.id;
 perform app_private.audit_orchestration('job_succeeded',j.item_id,j.id,null,'running','succeeded',j.transition,result);
 return result;
end $$;
revoke all on function public.execute_orchestration_job(uuid) from public,anon,authenticated;
grant execute on function public.execute_orchestration_job(uuid) to service_role;

create or replace function public.finish_orchestration_job(p_job uuid,p_run uuid,p_ok boolean,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
declare j app_private.orchestration_jobs;
begin
 update app_private.orchestration_jobs
  set status=case when p_ok then 'succeeded' else 'failed' end,run_id=p_run,
      error=p_error,finished_at=now()
  where id=p_job and status='running' returning * into j;
 if found then
  perform app_private.audit_orchestration(case when p_ok then 'job_succeeded' else 'job_failed' end,
    j.item_id,j.id,p_run,'running',j.status,j.transition,
    jsonb_build_object('error',p_error));
  if not p_ok then
   perform app_private.learn_editorial_memory(j.item_id,'failed',
     j.transition||' failed: '||coalesce(p_error,'unknown'),'failed:'||j.id);
  end if;
 end if;
end $$;
revoke all on function public.finish_orchestration_job(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.finish_orchestration_job(uuid,uuid,boolean,text) to service_role;

-- Route model output and enqueue the next internal transition. Desk pass and
-- assets/campaigns/reports stop pending for Tony. Nothing here publishes/sends.
create or replace function app_private.route_output() returns trigger
language plpgsql security definer set search_path='' as $$
declare i app_private.inbox; mode text:=new.input->>'workflow'; verdict text:=new.output->>'verdict';
 dest text; k text; reason text; stale boolean:=false; created app_private.inbox;
begin
 if mode is not null then
   select * into i from app_private.inbox where id=(new.input->>'item_id')::uuid for update;
   stale:=not found or i.version is distinct from (new.input->>'version')::int;
 end if;
 if mode='desk' then
   if stale or i.state<>'desk' then return new; end if;
   dest:=case when verdict='pass' then 'pending'
      when verdict='revision' and i.retries<2 then 'ai_revision'
      when verdict='revision' then 'archived' else 'human' end;
   reason:=left(concat_ws(' ',new.output->>'notes',new.output->>'checks'),1800);
   update app_private.inbox set state=dest,note=reason,version=version+1,
     payload=payload||jsonb_build_object('desk_verdict',verdict,'desk_notes',reason)
     where id=i.id returning * into i;
   perform app_private.learn_editorial_memory(i.id,dest,reason,'desk:'||new.id);
   perform app_private.audit_orchestration('desk_routed',i.id,null,new.id,'desk',dest,verdict);
   if dest='ai_revision' then
     perform app_private.enqueue_orchestration('rewrite',i.id,'content_factory','rewrite',
       'rewrite:'||i.id||':'||i.version||':'||i.retries);
   elsif dest='pending' then
     perform app_private.enqueue_orchestration('assets',i.id,'growth_retention','assets',
       'assets:'||i.id||':'||i.version);
   end if;
   return new;
 end if;
 k:=case new.agent when 'story_intelligence' then 'briefs' when 'content_factory' then 'stories'
    when 'growth_retention' then case when mode='assets' then 'assets' else 'campaigns' end else 'reports' end;
 if mode in ('rewrite','draft') and not stale then
    update app_private.inbox set state=case when mode='draft' then 'used' else 'superseded' end,version=version+1 where id=i.id;
 end if;
 insert into app_private.inbox(kind,title,payload,state,run_id,parent_id,retries,stamp)
 values(k,left(coalesce(new.output->>'title',new.input->>'brief',new.input->>'objective',k),125),new.output,
 case when stale or (mode='rewrite' and i.state='owner_revision') then 'human'
 when k='stories' then 'desk' else 'pending' end,new.id,i.id,
 case when mode='rewrite' and i.state='ai_revision' then least(i.retries+1,2) else 0 end,app_private.draft_stamp(new.id))
 on conflict(run_id,kind) do nothing returning * into created;
 if created.id is not null then
   perform app_private.audit_orchestration('output_routed',created.id,null,new.id,null,created.state,k);
   perform app_private.learn_editorial_memory(created.id,created.state,
     k||' created by '||new.agent::text||' and routed to '||created.state,'output:'||new.id);
   if k='briefs' and created.state='pending' then
     perform app_private.enqueue_orchestration('approve_brief',created.id,null,null,'approve-brief:'||created.id);
   elsif k='stories' and created.state='desk' then
     perform app_private.enqueue_orchestration('desk',created.id,'story_intelligence','desk',
       'desk:'||created.id||':'||created.version||':'||created.retries);
   end if;
 end if;
 return new;
end $$;

-- Assets may be prepared for a desk-passed story while publication approval
-- is still pending. Sending remains a separate owner-approved action.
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
    where bucket<>'preferences' order by created_at desc limit 6)r),
  'approved_research',(select coalesce(jsonb_agg(jsonb_build_object(
      'text',left(payload->>'text',600),'citations',payload->'citations')),'[]')
    from (select payload from app_private.inbox where kind='research' and state='approved'
      order by created_at desc limit 3)q),
  'audience_insights',(select left(payload::text,900) from app_private.inbox
    where kind='campaigns' order by created_at desc limit 1));
end $$;
revoke all on function public.editorial_context(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.editorial_context(text,jsonb,uuid) to service_role;

-- Scheduled model reservations must belong to a claimed orchestration job,
-- except the two original weekly jobs. Budgets below remain authoritative.
create or replace function public.reserve_agent_run(p_agent agent_type,p_requested_by uuid,p_input jsonb,p_model text,p_idempotency_key text,p_request_fingerprint text,p_reserved_cost_usd numeric,p_scheduled boolean default false)
returns table(run_id uuid,run_status agent_run_status,duplicate boolean)
language plpgsql security definer set search_path='' as $$
declare existing public.agent_runs%rowtype; per_agent public.agent_budgets%rowtype;
 global_budget app_private.agent_global_budget%rowtype; agent_spend numeric:=0; global_spend numeric:=0; created_id uuid;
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
 insert into public.agent_runs(agent,status,scheduled,requested_by,input,model,idempotency_key,
   request_fingerprint,reserved_cost_usd,model_calls,started_at)
 values(p_agent,'running',p_scheduled,p_requested_by,coalesce(p_input,'{}'),p_model,
   p_idempotency_key,p_request_fingerprint,p_reserved_cost_usd,0,now())
 returning id into created_id;
 return query select created_id,'running'::public.agent_run_status,false;
end $$;
revoke all on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) from public,anon,authenticated;
grant execute on function public.reserve_agent_run(public.agent_type,uuid,jsonb,text,text,text,numeric,boolean) to service_role;

create or replace function app_private.enqueue_weekly_orchestration() returns void
language plpgsql security definer set search_path='' as $$
declare slot text:=to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD');
begin
 if not app_private.orchestration_active() then return; end if;
 perform app_private.enqueue_orchestration('research_scout',null,null,null,'weekly:research:'||slot,jsonb_build_object('slot',slot));
 perform app_private.enqueue_orchestration('analytics_snapshot',null,null,null,'weekly:analytics:'||slot,jsonb_build_object('slot',slot));
 perform app_private.enqueue_orchestration('story_intelligence',null,'story_intelligence',null,'weekly:story:'||slot,jsonb_build_object('slot',slot));
 perform app_private.enqueue_orchestration('growth',null,'growth_retention',null,'weekly:growth:'||slot,jsonb_build_object('slot',slot));
 perform app_private.enqueue_orchestration('chief',null,'chief_operator',null,'weekly:chief:'||slot,jsonb_build_object('slot',slot));
end $$;

create or replace function app_private.dispatch_orchestration() returns bigint
language plpgsql security definer set search_path='' as $$
declare request_id bigint;
begin
 if not app_private.orchestration_active() then raise exception 'orchestration_not_enabled'; end if;
 execute $q$select net.http_post(
   url:=(select decrypted_secret from vault.decrypted_secrets where name='project_url')||'/functions/v1/agent-runner',
   headers:=jsonb_build_object('content-type','application/json',
     'x-agent-scheduler-secret',(select decrypted_secret from vault.decrypted_secrets where name='agent_scheduler_secret')),
   body:=jsonb_build_object('scheduled',true,'orchestrate',true),timeout_milliseconds:=120000)$q$
 into request_id;
 return request_id;
end $$;

create or replace function app_private.enable_autonomous_orchestration() returns void
language plpgsql security definer set search_path='' as $$
begin
 perform app_private.enable_agent_schedules();
 if to_regnamespace('cron') is null or to_regnamespace('net') is null or to_regnamespace('vault') is null
 then raise exception 'pg_cron_pg_net_vault_required'; end if;
 update app_private.agent_scheduler_config
  set orchestration_enabled=true,kill_switch=false,updated_at=now() where singleton;
 perform cron.schedule('ohd-orchestration-weekly','45 6 * * 1',
   $job$select app_private.enqueue_weekly_orchestration()$job$);
 perform cron.schedule('ohd-orchestration-process','*/15 * * * *',
   $job$select app_private.dispatch_orchestration()$job$);
 perform app_private.audit_orchestration('orchestration_enabled');
end $$;

create or replace function app_private.kill_autonomous_orchestration() returns void
language plpgsql security definer set search_path='' as $$
begin
 update app_private.agent_scheduler_config
  set kill_switch=true,orchestration_enabled=false,updated_at=now() where singleton;
 update app_private.orchestration_jobs set status='cancelled',finished_at=now(),error='kill_switch'
  where status='queued';
 if to_regnamespace('cron') is not null then
   perform cron.unschedule(jobid) from cron.job
   where jobname in ('ohd-orchestration-weekly','ohd-orchestration-process');
 end if;
 perform app_private.audit_orchestration('kill_switch_activated');
end $$;

-- Owner decisions also feed memory/audit. Publication/send transitions remain
-- owner-only through owner_inbox; this trigger never performs them.
create or replace function app_private.audit_inbox_transition() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.state is distinct from new.state then
  perform app_private.audit_orchestration('inbox_transition',new.id,null,new.run_id,old.state,new.state,new.note);
  perform app_private.learn_editorial_memory(new.id,new.state,
    new.kind||' moved from '||old.state||' to '||new.state||coalesce(': '||new.note,''),
    'inbox:'||new.id||':'||new.version||':'||new.state);
 end if;
 return new;
end $$;
drop trigger if exists audit_inbox_transition on app_private.inbox;
create trigger audit_inbox_transition after update of state on app_private.inbox
for each row execute function app_private.audit_inbox_transition();

revoke all on function app_private.orchestration_active(),app_private.audit_orchestration(text,uuid,uuid,uuid,text,text,text,jsonb,text),
 app_private.enqueue_orchestration(text,uuid,public.agent_type,text,text,jsonb),
 app_private.verified_analytics_snapshot(),app_private.screen_research_text(text),
 app_private.run_research_scout(text),app_private.learn_editorial_memory(uuid,text,text,text),
 app_private.enqueue_weekly_orchestration(),app_private.dispatch_orchestration(),
 app_private.enable_autonomous_orchestration(),app_private.kill_autonomous_orchestration(),
 app_private.audit_inbox_transition() from public,anon,authenticated;
