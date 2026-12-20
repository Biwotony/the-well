begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.user_roles where role='admin' limit 1),true);
do $test$
declare inventory jsonb; owner uuid; r uuid; n int;
begin
 select user_id into owner from public.user_roles where role='admin' limit 1;
 -- Prove no silent truncation at catalogue scale.
 for n in 1..28 loop
   insert into public.story_series(slug,title,summary,sensitive_topics,status,origin,created_by)
   values('inventory-fixture-'||n,'Inventory fixture '||n,
     'A complete catalogue fixture about marriage, repair, faith and honest conversation for inventory testing.',
     array['marriage','repair'],'draft','human',owner);
 end loop;
 insert into public.story_episodes(series_id,episode_number,title,excerpt,body,reading_minutes,status,origin,created_by)
 select id,1,title,'Fixture excerpt','Fixture body',11,'draft','human',owner
 from public.story_series where slug like 'inventory-fixture-%';
 -- Publish through the editorial gate, as new content must begin as draft.
 update public.story_series set status='in_review' where slug like 'inventory-fixture-%';
 update public.story_series set status='published' where slug like 'inventory-fixture-%';
 update public.story_episodes set status='in_review'
  where series_id in (select id from public.story_series where slug like 'inventory-fixture-%');
 update public.story_episodes set status='published'
  where series_id in (select id from public.story_series where slug like 'inventory-fixture-%');
 inventory:=app_private.published_story_inventory();
 if (inventory->>'total')::int < 28
    or jsonb_array_length(inventory->'items') <> (inventory->>'total')::int
    or inventory->>'complete' <> 'true'
    or length(inventory->>'checksum') <> 32 then
   raise exception 'inventory incomplete: %',inventory;
 end if;
 if exists(select from jsonb_array_elements(inventory->'items') item
           where item->>'slug' like 'inventory-fixture-%'
             and (item->>'reading_minutes')::int<>11) then
   raise exception 'inventory reading time missing';
 end if;

 -- Scheduler is disabled by default and narrow even when enabled.
 update app_private.agent_scheduler_config set enabled=false,owner_user_id=owner where singleton;
 begin
   perform public.reserve_agent_run('chief_operator',owner,'{}','mock','scheduled-disabled-1',repeat('a',64),0.001,true);
   raise exception 'disabled scheduler reserved a run';
 exception when others then if sqlerrm<>'scheduler_not_enabled' then raise; end if; end;
 update app_private.agent_scheduler_config set enabled=true where singleton;
 begin
   perform public.reserve_agent_run('content_factory',owner,'{}','mock','scheduled-content-1',repeat('b',64),0.001,true);
   raise exception 'content factory was scheduled';
 exception when others then if sqlerrm<>'scheduled_agent_not_allowed' then raise; end if; end;
 begin
   perform public.reserve_agent_run('growth_retention',owner,'{}','mock','scheduled-growth-1',repeat('c',64),0.001,true);
   raise exception 'growth was scheduled';
 exception when others then if sqlerrm<>'scheduled_agent_not_allowed' then raise; end if; end;
 update public.agent_budgets set enabled=true where agent='chief_operator';
 select run_id into r from public.reserve_agent_run(
   'chief_operator',owner,'{}','mock','scheduled:chief_operator:2026-12-21',repeat('d',64),0.001,true);
 if not exists(select from public.agent_runs where id=r and scheduled and requested_by=owner) then
   raise exception 'scheduled run identity not recorded';
 end if;
 if (select run_id from public.reserve_agent_run(
   'chief_operator',owner,'{}','mock','scheduled:chief_operator:2026-12-21',repeat('d',64),0.001,true))<>r then
   raise exception 'schedule slot was not idempotent';
 end if;
 perform public.fail_agent_run(r,'fixture','[]',0,null,null,0);
end $test$;
rollback;
