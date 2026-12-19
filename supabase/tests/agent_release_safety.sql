begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.user_roles where role='admin' limit 1),true);
do $test$
declare operation text; r uuid; s uuid; e uuid; reply jsonb; receipt jsonb; data jsonb;
begin
 if has_function_privilege('anon','public.reader_tally(text,text)','execute')
 or has_function_privilege('authenticated','public.reader_tally(text,text)','execute') then raise exception 'untrusted counters still writable'; end if;

 -- Legacy rows have an agent origin but no run ID.
 insert into public.story_series(slug,title,summary,origin,created_by)
 values('legacy-'||gen_random_uuid(),'Legacy story','Private story predating agent run tracking.','agent',auth.uid()) returning id into s;
 insert into public.story_episodes(series_id,episode_number,title,excerpt,body,origin,created_by)
 values(s,1,'Legacy episode','Private excerpt','Private draft','agent',auth.uid()) returning id into e;
 begin
   update public.story_series set origin='human' where id=s;
   raise exception 'legacy series origin changed';
 exception when others then if sqlerrm<>'immutable_agent_origin' then raise; end if; end;
 begin
   update public.story_episodes set origin='human' where id=e;
   raise exception 'legacy episode origin changed';
 exception when others then if sqlerrm<>'immutable_agent_origin' then raise; end if; end;

 -- A crash in the old two-step writer cannot leave a publishable series or episode.
 insert into public.agent_runs(agent,status,requested_by) values('content_factory','running',auth.uid()) returning id into r;
 select series_id,episode_id into s,e from public.store_content_factory_draft(r,'orphan-'||r,'Orphan story',
  'Private orphan draft created only for the test.','Mock quote','{}','Orphan episode','Mock excerpt',repeat('word ',2100),11);
 update public.story_series set status='in_review' where id=s;
 update public.story_episodes set status='in_review' where id=e;
 begin
   update public.story_series set status='published' where id=s;
   raise exception 'orphan series escaped';
 exception when others then if sqlerrm<>'owner_inbox_release_required' then raise; end if; end;
 begin
   update public.story_episodes set status='published' where id=e;
   raise exception 'orphan episode escaped';
 exception when others then if sqlerrm<>'owner_inbox_release_required' then raise; end if; end;
 perform public.fail_agent_run(r,'preflight','[]',0,null,null,0);
 if (select actual_cost_usd from public.agent_runs where id=r) is distinct from 0 then raise exception 'preflight wrongly charged'; end if;

 -- Exclude the earlier CI overrun fixture from this isolated day.
 update public.agent_runs set created_at=current_date-interval '2 days' where agent='growth_retention';
 update public.agent_budgets set enabled=true,daily_limit_usd=0.01 where agent='growth_retention';
 select run_id into r from public.reserve_agent_run('growth_retention',auth.uid(),'{}','mock','lost-response-1',repeat('a',64),0.01,false);
 perform public.fail_agent_run(r,'timeout','[]',0,null,null,1);
 if exists(select from public.agent_runs where id=r and actual_cost_usd is not null) then raise exception 'unknown spend reported as actual'; end if;
 begin
   perform public.reserve_agent_run('growth_retention',auth.uid(),'{}','mock','lost-response-2',repeat('b',64),0.01,false);
   raise exception 'failed reservation escaped cap';
 exception when others then if sqlerrm<>'agent_daily_budget_exhausted' then raise; end if; end;

 insert into public.agent_runs(agent,status,requested_by,reserved_cost_usd) values('content_factory','running',auth.uid(),0.01) returning id into r;
 receipt:='{"raw_text":"fixture","finish_reason":"stop","actual_cost_usd":0.008,"input_tokens":100,"output_tokens":2100,"citations":[]}';
 perform public.agent_response_io(r,'save',receipt);
 data:=jsonb_build_object('slug','atomic-'||r,'draft',jsonb_build_object('title','Private story','summary','A test summary for transaction checks.',
    'featuredQuote','Quote','sensitiveTopics','[]'::jsonb,'episodeTitle','Private story','episodeExcerpt','A short excerpt','episodeBody',repeat('word ',2100),'readingMinutes',11),
    'output','{"title":"Private story","episode":{"body":"word"}}'::jsonb);
 if not exists(select from public.agent_runs where id=r and model_calls=1 and actual_cost_usd=0.008 and output_tokens=2100) then raise exception 'missing saved accounting'; end if;
 begin
   perform public.agent_response_io(r,'recover',data);
   raise exception 'active run recovered';
 exception when others then if sqlerrm<>'not_stale' then raise; end if; end;
 -- Force failure after inserting the draft. The write must roll back.
 update public.agent_budgets set max_output_tokens=2000 where agent='content_factory';
 begin
   perform public.agent_response_io(r,'finish',data);
   raise exception 'unexpected completion';
 exception when others then if sqlerrm<>'usage_exceeded_run_limit' then raise; end if; end;
 if exists(select from public.story_series where agent_run_id=r) then raise exception 'partial draft'; end if;
 update public.agent_budgets set max_output_tokens=3000 where agent='content_factory';
 update app_private.agent_responses set saved_at=now()-interval '6 minutes' where run_id=r;
 perform public.agent_response_io(r,'recover',data);
 reply:=public.agent_response_io(r,'recover',data);
 if reply->>'duplicate' is distinct from 'true' or (select count(*) from public.story_series where agent_run_id=r)<>1 or
    not exists(select from app_private.inbox where run_id=r and state='desk') then raise exception 'bad replay'; end if;

 -- A paid, otherwise valid result must survive either path with one charge and one private draft.
 receipt:=receipt||'{"actual_cost_usd":0.0125}'::jsonb;
 foreach operation in array array['finish','recover'] loop
   insert into public.agent_runs(agent,status,requested_by,reserved_cost_usd)
   values('content_factory','running',auth.uid(),0.01) returning id into r;
   data:=data||jsonb_build_object('slug','overrun-'||r);
   perform public.agent_response_io(r,'save',receipt);
   if operation='recover' then
     perform public.fail_agent_run(r,'interrupted','[]',0.0125,100,2100,1);
   end if;
   perform public.agent_response_io(r,operation,data);
   if not exists(
     select from public.agent_runs ar
     join app_private.agent_responses a on a.run_id=ar.id
     join app_private.inbox i on i.run_id=ar.id and i.kind='stories'
     join public.story_series ss on ss.agent_run_id=ar.id
     join public.story_episodes ep on ep.agent_run_id=ar.id and ep.series_id=ss.id
     where ar.id=r and ar.status='succeeded' and ar.budget_overrun
       and ar.actual_cost_usd=0.0125 and ar.reserved_cost_usd=0.01 and ar.model_calls=1
       and a.parse_state='parsed' and i.state='desk' and ss.status='draft' and ep.status='draft'
   ) then raise exception 'overrun accounting or private routing failed for %',operation; end if;
 end loop;
end $test$;
rollback;
