create or replace function public.editorial_context(p_agent text,p_input jsonb,p_user uuid) returns jsonb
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
   ctx:=jsonb_build_object('assignment',case when mode='rewrite' then jsonb_build_object('title',i.payload->'title','episode',i.payload->'episode')
     when mode='desk' then i.payload-array['editorial_notes','limitations','generated_content'] else i.payload end,'revision_notes',case when mode='rewrite' then i.note end);
 end if;
 if mode is distinct from 'desk' and p_agent in ('story_intelligence','content_factory','growth_retention') then
   ctx:=ctx||jsonb_build_object('owner_approved_priorities',
     (select left((payload->'priorities')::text,650) from app_private.inbox where kind='reports' and state='approved' order by created_at desc limit 1));
 end if;
 if p_agent in ('chief_operator','growth_retention') then return ctx||jsonb_build_object('weekly',app_private.weekly_snapshot()); end if;
 ctx:=ctx||jsonb_build_object('preferences',(select jsonb_agg(detail) from (select detail from app_private.editorial_memory where bucket='preferences' order by (decision='house style') desc,created_at desc limit 6) p));
 if mode='desk' then return ctx; end if;
 return ctx||jsonb_build_object(
 'reader_counts_unverified',app_private.weekly_snapshot()->'unverified_event_counts',
 'lessons',(select jsonb_agg(left(detail,240)) from (select detail from app_private.editorial_memory where bucket<>'preferences' and not exists
    (select from app_private.inbox i2 where i2.id=item_id and i2.kind='research')
    order by created_at desc limit 4) r),
 'approved_research',(select jsonb_agg(left(payload->>'text',600)) from (select payload from app_private.inbox where kind='research' and state='approved' order by created_at desc limit 3) q),
 'audience_insights',(select left(payload::text,600) from app_private.inbox where kind='campaigns' and state='approved' order by created_at desc limit 1));
end $$;
revoke all on function public.editorial_context from public,anon,authenticated;
grant execute on function public.editorial_context to service_role;

