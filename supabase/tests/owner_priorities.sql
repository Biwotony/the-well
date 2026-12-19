begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.user_roles where role='admin' limit 1),true);
do $check$
declare a jsonb; r uuid;
begin
 a:=public.owner_inbox('create','{"kind":"research","note":"REJECTED_SOURCE"}')->'items'->0;
 perform public.owner_inbox('reject',a||'{"note":"Not an approved source"}');
 insert into public.agent_runs(agent,status,input,requested_by) values('chief_operator','running','{}',auth.uid()) returning id into r;
 update public.agent_runs set status='succeeded',output='{"priorities":[{"action":"Draft more domestic scenes"}]}' where id=r;
 select to_jsonb(t) into a from app_private.inbox t where run_id=r;
 perform public.owner_inbox('approve',a);
 if public.editorial_context('story_intelligence','{}',auth.uid())::text like '%REJECTED_SOURCE%' then raise exception 'source leak'; end if;
 if public.editorial_context('growth_retention','{}',auth.uid())::text not like '%domestic scenes%' then raise exception 'priorities missing'; end if;
end $check$;
rollback;
