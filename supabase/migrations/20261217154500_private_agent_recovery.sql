-- Parse state is separate from billing. No client table or RPC access.
create table app_private.agent_responses (
 run_id uuid primary key references public.agent_runs(id) on delete cascade,
 raw_text text not null, finish_reason text, input_tokens integer, output_tokens integer,
 actual_cost_usd numeric(18,6) not null, provider_id text, citations jsonb not null,
 parse_state text not null default 'raw_saved' check (parse_state in ('raw_saved','parsed','parse_failed')),
 parse_error text, saved_at timestamptz not null default now()
);
alter table app_private.agent_responses enable row level security;
revoke all on app_private.agent_responses from public,anon,authenticated;

create function public.agent_response_io(p_run uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r public.agent_runs%rowtype;
 a app_private.agent_responses%rowtype;
 d jsonb;
 ids jsonb;
begin
 select * into strict r from public.agent_runs where id=p_run for update;
 if p_action='save' then
   if r.status <> 'running' then raise exception 'inactive_run'; end if;
   insert into app_private.agent_responses(run_id,raw_text,finish_reason,input_tokens,output_tokens,actual_cost_usd,provider_id,citations)
   values(p_run,p_data->>'raw_text',p_data->>'finish_reason',(p_data->>'input_tokens')::int,(p_data->>'output_tokens')::int,
     (p_data->>'actual_cost_usd')::numeric,p_data->>'provider_id',p_data->'citations');
   return '{"state":"raw_saved"}';
 end if;
 select * into a from app_private.agent_responses where run_id=p_run;
 if not found then return null; end if;
 if p_action='read' then
   return to_jsonb(a)||jsonb_build_object('agent',r.agent,'status',r.status);
 elsif p_action='error' then
   update app_private.agent_responses set parse_state='parse_failed',parse_error=p_data->>'error'
    where run_id=p_run and parse_state<>'parsed';
 elsif p_action='parsed' then
   if r.status<>'succeeded' then raise exception 'run_not_complete'; end if;
   update app_private.agent_responses set parse_state='parsed',parse_error=null where run_id=p_run;
 elsif p_action='recover' then
   if r.status='succeeded' then return '{"duplicate":true}'; end if;
   if r.status <> 'failed' or r.model_calls<>1 or a.input_tokens is null or a.output_tokens is null
      or r.actual_cost_usd is distinct from a.actual_cost_usd or a.finish_reason is distinct from 'stop'
      or r.input_tokens is distinct from a.input_tokens or r.output_tokens is distinct from a.output_tokens
      or a.actual_cost_usd > r.reserved_cost_usd + 0.000001 then raise exception 'recovery_disallowed'; end if;
   -- Transactional replay, same locked run, no second reservation.
   update public.agent_runs set status='running',error_message=null,validation_errors='[]' where id=p_run;
   if r.agent='content_factory' then
     d:=p_data->'draft';
     select to_jsonb(x) into ids from public.store_content_factory_draft(p_run,p_data->>'slug',d->>'title',
       d->>'summary',d->>'featuredQuote',array(select jsonb_array_elements_text(d->'sensitiveTopics')),
       d->>'episodeTitle',d->>'episodeExcerpt',d->>'episodeBody',(d->>'readingMinutes')::int) x;
   end if;
   perform public.complete_agent_run(p_run,p_data->'output',a.actual_cost_usd,a.input_tokens,a.output_tokens,
     a.provider_id,a.citations,r.model_calls);
   update app_private.agent_responses set parse_state='parsed',parse_error=null where run_id=p_run;
   return jsonb_build_object('draft',ids);
 else raise exception 'unknown_action';
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.agent_response_io(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.agent_response_io(uuid,text,jsonb) to service_role;
