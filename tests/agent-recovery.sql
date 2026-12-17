begin;
do $test$
declare rid uuid; saved jsonb;
 sample text := $story$```json
{"quote":"I can’t — \"please,\" he said.","body":"unfinished
```$story$;
begin
 if has_function_privilege('anon','public.agent_response_io(uuid,text,jsonb)','execute')
 or has_function_privilege('authenticated','public.agent_response_io(uuid,text,jsonb)','execute')
 or has_table_privilege('authenticated','app_private.agent_responses','select')
 or not has_function_privilege('service_role','public.agent_response_io(uuid,text,jsonb)','execute')
 then raise exception 'unexpected access'; end if;
 insert into public.agent_runs(agent,status,reserved_cost_usd,requested_by)
 select 'content_factory','running',0.0315,user_id from public.user_roles where role='admin' limit 1 returning id into strict rid;
 perform public.agent_response_io(rid,'save',jsonb_build_object('raw_text',sample,'finish_reason','stop','actual_cost_usd',0.012,'input_tokens',200,'output_tokens',400,'citations','[]'::jsonb));
 perform public.agent_response_io(rid,'error','{"error":"invalid_json: simulated failure"}');
 perform public.fail_agent_run(rid,'gateway_response_invalid_json','[]',0.012,200,400,1);
 saved:=public.agent_response_io(rid,'read','{}');
 if saved->>'raw_text' is distinct from sample or saved->>'parse_state' is distinct from 'parse_failed' then raise exception 'lost raw output'; end if;
 perform public.agent_response_io(rid,'recover',jsonb_build_object('slug','rollback-only-'||rid,'output','{}'::jsonb,'draft',jsonb_build_object(
 'title','Rollback only','summary','Synthetic test in a rolled back transaction','episodeTitle','Private test','episodeExcerpt','A test excerpt that stays private','episodeBody',repeat('fixture ',2100),'readingMinutes',11,'sensitiveTopics','[]'::jsonb)));
 if public.agent_response_io(rid,'recover','{}')->>'duplicate' is distinct from 'true'
 or (select count(*) from public.story_episodes where agent_run_id=rid and status='draft')<>1
 or not exists(select 1 from public.agent_runs where id=rid and actual_cost_usd=0.012 and model_calls=1 and status='succeeded')
 then raise exception 'replay broke billing or draft integrity'; end if;
end $test$;
select 'rollback smoke test passed' as result;
rollback;
