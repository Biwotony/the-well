CREATE OR REPLACE FUNCTION public.execute_orchestration_job(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j app_private.orchestration_jobs; i app_private.inbox; result jsonb:='{}'; v_slot text; snapshot_metrics jsonb;
begin
 if not app_private.orchestration_active() then raise exception 'orchestration_not_enabled'; end if;
 select * into j from app_private.orchestration_jobs where id=p_job and status='running' for update;
 if not found then raise exception 'job_not_running'; end if;
 v_slot:=coalesce(j.payload->>'slot',to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD'));
 if j.transition='research_scout' then
   result:=jsonb_build_object('research_items',app_private.run_research_scout(v_slot));
 elsif j.transition='analytics_snapshot' then
   snapshot_metrics:=app_private.verified_analytics_snapshot();
   insert into app_private.analytics_snapshots(slot,metrics,checksum)
   values(v_slot,snapshot_metrics,md5(snapshot_metrics::text))
   on conflict(slot) do nothing;
   result:=jsonb_build_object('slot',v_slot,'source','verified_server_aggregates');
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
end $function$;
