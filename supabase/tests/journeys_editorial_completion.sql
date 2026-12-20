-- Journeys editorial completion: content, queue and readiness gate checks.
-- Run after 20261219180000_journeys_catalogue.sql and
-- 20261220120000_journeys_editorial_completion.sql (applying the editorial
-- migration twice first also proves it is idempotent).
do $$
declare
  standard_slugs text[] := array[
    'when-you-feel-married-but-lonely', 'finding-our-way-back-to-each-other',
    'when-every-conversation-becomes-a-fight', 'the-man-everybody-else-gets',
    'still-single-still-becoming', 'mothering-without-a-partner',
    'when-the-baby-hasn-t-come', 'loving-his-family-without-losing-my-peace',
    'when-your-children-no-longer-need-you-the-same-way', 'the-mother-i-wanted-to-be',
    'learning-to-live-after-losing-him', 'am-i-allowed-to-love-again',
    'starting-over-when-you-never-planned-to', 'who-am-i-beyond-being-needed',
    'when-god-seems-silent', 'making-peace-with-the-life-i-actually-have'];
  sensitive_slugs text[] := array[
    'when-i-no-longer-feel-desired', 'learning-to-speak-without-fear',
    'after-the-affair', 'forgiving-without-losing-yourself',
    'can-i-ever-trust-him-again', 'when-staying-is-hurting-you'];
begin
  if (select count(*) from public.journeys where slug = any (standard_slugs)
        and status = 'published' and generation_state = 'complete'
        and editorial_version is not null and editorial_checksum is not null) <> 16 then
    raise exception 'standard journeys are not all published and editorially complete';
  end if;

  if (select count(*) from public.journey_steps s
      join public.journeys j on j.id = s.journey_id
      where j.slug = any (standard_slugs)) <> 135 then
    raise exception 'expected 135 standard journey days';
  end if;

  if (select count(distinct s.title) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.opening) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.scripture_context) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.conversation) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.reflection_questions::text) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.practice) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.prayer) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.tomorrow_invitation) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id where j.slug = any (standard_slugs)) <> 135 then
    raise exception 'published days repeat editorial fields';
  end if;

  if exists (
    select 1 from public.journey_steps s
    join public.journeys j on j.id = s.journey_id
    where j.slug = any (standard_slugs)
      and concat_ws(' ', s.description, s.opening, s.scripture_context,
                    s.conversation, s.practice, s.prayer, s.tomorrow_invitation)
          ilike '%meet me in the life I am actually living%'
  ) then
    raise exception 'seed template prayer survives in a published day';
  end if;

  if (select count(*) from app_private.journey_generation_queue q
      join public.journeys j on j.id = q.journey_id
      where j.slug = any (standard_slugs) and q.state = 'done'
        and q.payload ->> 'editorial_checksum' is not null) <> 135 then
    raise exception 'generation queue was not consumed for standard journeys';
  end if;

  if exists (select 1 from public.journeys
             where slug = any (sensitive_slugs) and status <> 'in_review') then
    raise exception 'safety-sensitive journeys must remain in review';
  end if;

  if (select count(*) from app_private.journey_generation_queue q
      join public.journeys j on j.id = q.journey_id
      where j.slug = any (sensitive_slugs) and q.state = 'human') <> 50 then
    raise exception 'safety-sensitive queue rows must be held for human judgement';
  end if;
end $$;

-- The readiness gate blocks publishing a safety-sensitive journey, an
-- unfinished journey, and a journey that repeats a published day.
do $$
declare
  probe_id uuid;
begin
  perform set_config('request.jwt.claim.sub',
    (select user_id::text from public.user_roles where role = 'admin' order by user_id limit 1), true);
  perform set_config('request.jwt.claims',
    jsonb_build_object(
      'sub', (select user_id::text from public.user_roles where role = 'admin' order by user_id limit 1),
      'role', 'authenticated')::text, true);

  begin
    update public.journeys set status = 'published' where slug = 'after-the-affair';
    raise exception 'sensitive journey was published';
  exception when others then
    if sqlerrm not like '%not ready to publish%' then raise; end if;
  end;
  if exists (select 1 from public.journeys
             where slug = 'after-the-affair' and status <> 'in_review') then
    raise exception 'sensitive journey left review after blocked publish';
  end if;

  insert into public.journeys (slug, title, summary, duration_days, status, origin)
  values ('editorial-readiness-probe', 'Editorial Readiness Probe',
          'A probe journey used to prove the publication readiness gate blocks unfinished days.',
          1, 'draft', 'human')
  returning id into probe_id;
  insert into public.journey_steps (journey_id, step_number, title, description)
  values (probe_id, 1, 'Day 1: Probe', 'An unfinished probe day.');
  update public.journeys set status = 'in_review' where id = probe_id;
  begin
    update public.journeys set status = 'published' where id = probe_id;
    raise exception 'unfinished journey was published';
  exception when others then
    if sqlerrm not like '%not ready to publish%' then raise; end if;
  end;

  -- Even with completion recorded, copying a published day is repetitive
  -- and must not publish.
  update public.journeys set status = 'draft' where id = probe_id;
  update public.journey_steps s set
    title = source.title,
    description = source.description,
    opening = source.opening,
    scripture_reference = source.scripture_reference,
    scripture_context = source.scripture_context,
    conversation = source.conversation,
    reflection_questions = source.reflection_questions,
    practice = source.practice,
    prayer = source.prayer,
    tomorrow_invitation = source.tomorrow_invitation,
    generation_state = 'complete',
    editorial_version = source.editorial_version,
    editorial_checksum = source.editorial_checksum
  from public.journey_steps source
  join public.journeys j on j.id = source.journey_id
  where s.journey_id = probe_id
    and j.slug = 'when-you-feel-married-but-lonely' and source.step_number = 1;
  update public.journeys
  set generation_state = 'complete', editorial_version = 'probe'
  where id = probe_id;
  update public.journeys set status = 'in_review' where id = probe_id;
  begin
    update public.journeys set status = 'published' where id = probe_id;
    raise exception 'repetitive journey was published';
  exception when others then
    if sqlerrm not like '%repeat editorial fields%' then raise; end if;
  end;

  update public.journeys set status = 'draft' where id = probe_id;
  delete from public.journey_steps where journey_id = probe_id;
  delete from public.journeys where id = probe_id;
end $$;
