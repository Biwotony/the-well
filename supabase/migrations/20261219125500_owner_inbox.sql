create table app_private.inbox (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('research','stories','assets','campaigns','reports','briefs')),
 title text not null, payload jsonb not null, state text not null default 'pending',
 run_id uuid references public.agent_runs, parent_id uuid references app_private.inbox,
 retries int not null default 0 check(retries between 0 and 2),
 note text, version int not null default 1, created_at timestamptz not null default now(),
 unique(run_id,kind)
);
create table app_private.editorial_memory (
 id uuid primary key default gen_random_uuid(), item_id uuid references app_private.inbox,
 bucket text not null check(bucket in ('preferences','revisions','performance','rejected')),
 decision text not null, detail text not null, actor uuid default auth.uid(), created_at timestamptz default now()
);
revoke all on app_private.inbox,app_private.editorial_memory from public,anon,authenticated;
alter table app_private.inbox enable row level security;
alter table app_private.editorial_memory enable row level security;
create index editorial_recent on app_private.editorial_memory(bucket,created_at desc);
create index inbox_recent on app_private.inbox(created_at desc);
insert into app_private.editorial_memory(bucket,decision,detail) values
 ('preferences','house style','Write original fiction with lived domestic details, quiet humor and natural dialogue. Keep Scripture in context, avoid tidy sermons and check continuity. Use at least 2,000 narrative words. Require photorealistic HD images with plausible anatomy, furniture supports and lighting. Use ivory, clay and charcoal for 4:5 cards.');

create table app_private.reader_totals (
 day date not null default current_date, metric text not null, channel text not null, hits bigint not null default 1,
 primary key(day,metric,channel)
);
alter table app_private.reader_totals enable row level security;
revoke all on app_private.reader_totals from public,anon,authenticated;
create function public.reader_tally(p_metric text,p_channel text) returns void language plpgsql security definer set search_path='' as $fn$
begin
 if p_metric in ('story_start','story_half','story_end_visible','read_3min','read_next','share')
    and p_channel in ('facebook','email','whatsapp','other') then
   insert into app_private.reader_totals as t(metric,channel) values(p_metric,p_channel)
     on conflict(day,metric,channel) do update set hits=t.hits+1;
 end if;
end $fn$;
revoke all on function public.reader_tally from public;
grant execute on function public.reader_tally to anon,authenticated;

create function app_private.weekly_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'since',now()-interval '7 days',
 'queue',(select jsonb_object_agg(state,n) from (select state,count(*) n from app_private.inbox group by state) q),
 'decisions',(select jsonb_object_agg(decision,n) from (select decision,count(*) n from app_private.editorial_memory where created_at>=now()-interval '7 days' group by decision) q),
 'published_this_week',(select count(*) from public.story_episodes where published_at>=now()-interval '7 days' and status='published'),
 'confirmed_weekly_opt_ins',(select count(*) from public.subscribers where confirmed and weekly_opt_in),
 'runs',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days'),
 'failed',(select count(*) from public.agent_runs where created_at>=now()-interval '7 days' and status='failed'),
 'cost_usd',(select coalesce(sum(actual_cost_usd),0) from public.agent_runs where created_at>=now()-interval '7 days'),
 'unverified_event_counts',(select jsonb_object_agg(metric||' / '||channel,n) from (select metric,channel,sum(hits) n from app_private.reader_totals where day>=current_date-6 group by metric,channel) t),
 'reader_signals',(select jsonb_agg(detail) from (select detail from app_private.editorial_memory where bucket='performance' and created_at>=now()-interval '7 days' order by created_at desc limit 4) r))
$$;

create function app_private.draft_stamp(r uuid) returns text language sql stable set search_path='' as $$
 select md5(((to_jsonb(s)-'updated_at'-'status')::text)||((to_jsonb(e)-'updated_at'-'status')::text))
 from public.story_series s join public.story_episodes e on e.series_id=s.id where s.agent_run_id=r and e.agent_run_id=r
$$;
revoke all on function app_private.draft_stamp from public,anon,authenticated;
alter table app_private.inbox add column stamp text;
create function public.owner_inbox(p_action text default 'read',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 i app_private.inbox; msg text:=trim(coalesce(p_data->>'note','')); k text:=p_data->>'kind';
 dest text; sid uuid; eid uuid;
begin
 if auth.uid() is null or not coalesce(app_private.has_role(array['admin']::public.app_role[]),false) then raise exception 'owner_only'; end if;
 if length(msg)>6000 then raise exception 'note_too_long'; end if;
 if p_action='create' then
   if length(msg)<3 or k not in ('research','assets','campaigns','preferences','performance') then raise exception 'invalid_submission'; end if;
   if k in ('preferences','performance') then
     if length(msg)>500 then raise exception 'memory_limit_500'; end if;
     insert into app_private.editorial_memory(bucket,decision,detail) values(k,'owner note',msg);
   else
     insert into app_private.inbox(kind,title,payload) values(k,left(msg,80),jsonb_build_object('text',msg));
   end if;
 elsif p_action in ('approve','reject','revise','schedule','resubmit','release','restore') then
   select * into i from app_private.inbox where id=(p_data->>'id')::uuid for update;
   if not found or i.version is distinct from (p_data->>'version')::int then raise exception 'refresh_required'; end if;
   if p_action in ('reject','revise','resubmit','schedule') and msg='' then raise exception 'note_required'; end if;
   if i.kind='stories' and p_action in ('approve','release') and
     (i.stamp is null or i.stamp is distinct from app_private.draft_stamp(i.run_id)) then raise exception 'draft_changed'; end if;
   if p_action='restore' and i.state='archived' then dest:='human';
   elsif p_action='reject' and i.state not in ('released','archived','superseded') then dest:='archived';
   elsif p_action='revise' and i.state not in ('released','archived','superseded') then dest:='owner_revision';
   elsif p_action='resubmit' and i.state='owner_revision' and i.kind in ('assets','research','campaigns') then
     dest:='pending'; i.payload:=jsonb_build_object('text',msg); i.title:=left(msg,80);
   elsif p_action='approve' and i.state in ('pending','human') then dest:='approved';
   elsif p_action='schedule' and i.state='approved' and i.kind in ('stories','assets','campaigns') then
     if msg::timestamptz<=now() then raise exception 'future_date_required'; end if; dest:='scheduled';
   elsif p_action='release' and i.kind='stories' and (i.state='approved' or (i.state='scheduled' and i.note::timestamptz<=now())) then
     select s.id,e.id into sid,eid from public.story_series s join public.story_episodes e on e.series_id=s.id
     where s.agent_run_id=i.run_id and e.agent_run_id=i.run_id and s.status='approved' and e.status='approved' for update of s,e;
     if not found then raise exception 'draft_changed'; end if;
     update app_private.inbox set state='releasing' where id=i.id;
     update public.story_series set status='published' where id=sid;
     update public.story_episodes set status='published' where id=eid;
     dest:='released';
   else raise exception 'invalid_transition'; end if;
   if i.kind='stories' and dest='approved' then
     select s.id,e.id into sid,eid from public.story_series s join public.story_episodes e on e.series_id=s.id
     where s.agent_run_id=i.run_id and e.agent_run_id=i.run_id and s.status='draft' and e.status='draft'
       and s.title=i.payload->>'title' and starts_with(e.body,btrim(i.payload#>>'{episode,body}')) for update of s,e;
     if not found then raise exception 'draft_changed'; end if;
     update public.story_series set status='in_review' where id=sid;
     update public.story_episodes set status='in_review' where id=eid;
     update public.story_series set status='approved' where id=sid;
     update public.story_episodes set status='approved' where id=eid;
   end if;
   if i.kind='stories' and i.state in ('approved','scheduled') and dest in ('owner_revision','archived') then
     update public.story_episodes set status='draft' where agent_run_id=i.run_id and status='approved';
     update public.story_series set status='draft' where agent_run_id=i.run_id and status='approved';
   end if;
   update app_private.inbox set state=dest,note=msg,payload=i.payload,title=i.title,version=version+1 where id=i.id;
   insert into app_private.editorial_memory(item_id,bucket,decision,detail)
   values(i.id,case when dest='archived' then 'rejected' else 'revisions' end,p_action,left(i.title||' • '||msg,800));
 elsif p_action is distinct from 'read' then raise exception 'unknown_action'; end if;
 return jsonb_build_object('weekly',app_private.weekly_snapshot(),
  'items',(select coalesce(jsonb_agg(r),'[]') from (select * from app_private.inbox order by state in ('released','archived','superseded'),created_at desc limit 100) r),
  'memory',(select coalesce(jsonb_agg(r),'[]') from (select bucket,decision,detail,created_at from app_private.editorial_memory order by created_at desc limit 50) r));
end $$;
revoke all on function public.owner_inbox from public,anon;
grant execute on function public.owner_inbox to authenticated;

create function public.editorial_context(p_agent text,p_input jsonb,p_user uuid) returns jsonb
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
   ctx:=jsonb_build_object('assignment',case when mode='rewrite' then i.payload->'episode' else i.payload end,'revision_notes',case when mode='rewrite' then i.note end);
 end if;
 if p_agent in ('chief_operator','growth_retention') then return ctx||jsonb_build_object('weekly',app_private.weekly_snapshot()); end if;
 ctx:=ctx||jsonb_build_object('preferences',(select jsonb_agg(detail) from (select detail from app_private.editorial_memory where bucket='preferences' order by created_at desc limit 5) p));
 if mode='desk' then return ctx; end if;
 return ctx||jsonb_build_object(
 'reader_counts_unverified',app_private.weekly_snapshot()->'unverified_event_counts',
 'lessons',(select jsonb_agg(left(detail,240)) from (select detail from app_private.editorial_memory where bucket<>'preferences' order by created_at desc limit 4) r),
 'approved_research',(select jsonb_agg(left(payload->>'text',600)) from (select payload from app_private.inbox where kind='research' and state='approved' order by created_at desc limit 3) q),
 'audience_insights',(select left(payload::text,600) from app_private.inbox where kind='campaigns' and state='approved' order by created_at desc limit 1));
end $$;
revoke all on function public.editorial_context from public,anon,authenticated;
grant execute on function public.editorial_context to service_role;

create function app_private.route_output() returns trigger language plpgsql security definer set search_path='' as $$
declare
 i app_private.inbox; mode text:=new.input->>'workflow'; verdict text:=new.output->>'verdict';
 dest text; k text; reason text; stale boolean:=false;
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
   update app_private.inbox set state=dest,note=reason,version=version+1 where id=i.id;
   insert into app_private.editorial_memory(item_id,bucket,decision,detail)
    values(i.id,case when dest='archived' then 'rejected' else 'revisions' end,
    case when dest='archived' then 'AI limit reached' else dest end,reason);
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
 on conflict(run_id,kind) do nothing;
 return new;
end $$;
create trigger route_editorial_output after update of status on public.agent_runs for each row
 when(new.status='succeeded' and old.status is distinct from new.status) execute function app_private.route_output();

revoke all on function app_private.weekly_snapshot(),app_private.route_output() from public,anon,authenticated;

create function app_private.check_owner_release() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.agent_run_id is distinct from old.agent_run_id then raise exception 'immutable_agent_origin'; end if;
 if new.status='published' and old.status<>'published' and old.agent_run_id is not null
   and exists(select from app_private.inbox where kind='stories' and run_id=old.agent_run_id and state<>'releasing')
 then raise exception 'owner_inbox_release_required'; end if;
 return new;
end $$;
revoke all on function app_private.check_owner_release from public,anon,authenticated;
create trigger owner_series_release before update on public.story_series for each row execute function app_private.check_owner_release();
create trigger owner_episode_release before update on public.story_episodes for each row execute function app_private.check_owner_release();
