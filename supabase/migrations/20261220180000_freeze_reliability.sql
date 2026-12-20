-- Preserve published manuscripts. Replace only exact copies of packaged covers.
create view public.reader_series with (security_invoker=true) as
with packaged(slug,digest) as (values
  ('a-table-for-eight','a075bb0a07d9c3af16fd21db5f990cf19a5ba242dd6a5e0e8a85a92183fab646'),
  ('something-hed-think-cost-too-much','d5c42ba86c7ceffe15b220e7a5f54202c0bb901b2df53e609c226ce6d36f0a29'),
  ('the-days-i-could-keep','6ec9127de1148fd70b2a4d85b6e60b290b4f9f1bd643a780bf11a1077d759ce5'),
  ('the-key-on-her-ring','5e234676e3b6489cdd14524e2613f3c207c27067f6c586f553953c2d7fa5b9ae'),
  ('the-train-gets-there','6a3c7fc8b66c897a1659c3f5ef943eef2cb05709bdc73f0d09405cf5fffee7cc'),
  ('three-knocks','be4f691f3648a6d1d114342217afe282d1a230eb40e6b2b818164f18d8ed7ac6')
)
select s.id,s.slug,s.title,s.summary,s.featured_quote,s.sensitive_topics,s.status,s.published_at,
 case when p.slug is not null and encode(sha256(convert_to(s.cover_url,'UTF8')),'hex')=p.digest
 then '/assets/the-well/stories/'||s.slug||'.jpg' else s.cover_url end as cover_url
 from public.story_series s left join packaged p using(slug)
 where s.status='published' and s.published_at<=now();
revoke all on public.reader_series from public,anon,authenticated;
grant select on public.reader_series to anon,authenticated;

-- Admit the maximum cost of each workflow without changing daily budgets.
update app_private.agent_budget_classes set share_of_agent_limit=0.700
 where agent='story_intelligence' and budget_class='brief' and share_of_agent_limit=0.500;
update app_private.agent_budget_classes set share_of_agent_limit=0.860
 where agent='content_factory' and budget_class='draft' and share_of_agent_limit=0.750;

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
  'reservation_overruns_7d',(select count(*) from public.agent_runs
    where created_at>=now()-interval '7 days' and actual_cost_usd>reserved_cost_usd),
  'reservation_excess_usd_7d',(select coalesce(sum(actual_cost_usd-reserved_cost_usd),0)
    from public.agent_runs where created_at>=now()-interval '7 days' and actual_cost_usd>reserved_cost_usd),
  'guardrail_holds_7d',(select count(*) from app_private.orchestration_jobs
    where finished_at>=now()-interval '7 days' and error in ('guardrail_blocked','guardrail_owner_required')),
  'pending_cost_holds_usd',(select coalesce(sum(reserved_cost_usd),0) from public.agent_runs where status='failed' and actual_cost_usd is null),
  'decisions_7d',(select coalesce(jsonb_object_agg(decision,n),'{}') from
    (select decision,count(*) n from app_private.editorial_memory where created_at>=now()-interval '7 days' group by decision)q),
  'weekly',app_private.weekly_snapshot())
$$;
revoke all on function app_private.verified_analytics_snapshot() from public,anon,authenticated;

create or replace function app_private.notify_guardrail_hold() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into app_private.inbox(kind,title,payload,state,parent_id)
  values ('reports','Growth request held for owner review',
    jsonb_build_object('type','guardrail_hold','reason',new.error,'job',new.id,
      'action','Review privately. No message was sent and no model was called.'),
    'human',new.item_id);
  return new;
end $$;
revoke all on function app_private.notify_guardrail_hold() from public,anon,authenticated;
create trigger notify_guardrail_hold after update of status on app_private.orchestration_jobs
for each row when (old.status='running' and new.status='failed'
  and new.error in ('guardrail_blocked','guardrail_owner_required'))
execute function app_private.notify_guardrail_hold();
