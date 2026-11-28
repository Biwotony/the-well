-- These are behavioral checks executed against real PostgreSQL, not regex checks.
insert into auth.users(id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.user_roles set role='editor'
where user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

-- Seed data must remain draft under the corrected publication gate.
do $$ begin
  if (select status from public.story_series where slug='learning-to-stay') <> 'draft' then
    raise exception 'seed leaked a published series';
  end if;
  if (select status from public.journeys where slug='a-more-present-love') <> 'draft' then
    raise exception 'seed leaked a published journey';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
set role authenticated;
do $$ begin
  begin
    insert into public.story_submissions
      (author_id, working_title, body, pen_name, private_review_consent, status)
    values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Unauthorized submission',
       repeat('Sensitive story text. ', 12), 'Writer', true, 'accepted');
    raise exception 'SUBMISSION_INSERT_BYPASS';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false);
set role authenticated;
do $$ begin
  begin
    insert into public.story_series(id, slug, title, summary, status)
    values ('44444444-4444-4444-8444-444444444444',
            'bypass-story', 'Bypass story',
            'A summary that is long enough for the check constraint.', 'published');
    raise exception 'PUBLISHED_INSERT_BYPASS';
  exception when others then
    if sqlerrm not like '%new content must begin as an unapproved draft%' then raise; end if;
  end;
end $$;

insert into public.story_series(id, slug, title, summary, status)
values ('44444444-4444-4444-8444-444444444444',
        'reviewed-story', 'Reviewed story',
        'A summary that is long enough for the check constraint.', 'draft');
update public.story_series set status='in_review'
where id='44444444-4444-4444-8444-444444444444';
update public.story_series set status='published'
where id='44444444-4444-4444-8444-444444444444';

do $$ begin
  if not exists (select 1 from public.editorial_audit
    where entity_id='44444444-4444-4444-8444-444444444444'
      and action='human_publish_approval') then
    raise exception 'successful publish lacked audit log';
  end if;
end $$;

update public.story_series set status='archived'
where id='44444444-4444-4444-8444-444444444444';
update public.story_series set status='draft'
where id='44444444-4444-4444-8444-444444444444';

do $$ begin
  if exists (select 1 from public.story_series
    where id='44444444-4444-4444-8444-444444444444'
      and (approved_by is not null or approved_at is not null or published_at is not null)) then
    raise exception 'archive to draft did not reset approval';
  end if;
end $$;
update public.story_series set title='Revised reviewed story'
where id='44444444-4444-4444-8444-444444444444';
update public.story_series set status='in_review'
where id='44444444-4444-4444-8444-444444444444';
update public.story_series set status='published'
where id='44444444-4444-4444-8444-444444444444';

insert into public.journeys(id,slug,title,summary,duration_days,status)
values('55555555-5555-4555-8555-555555555555',
       'gated-journey','Gated journey','A safe journey for tests.',14,'draft');
insert into public.journey_steps(journey_id,step_number,title,description)
values('55555555-5555-4555-8555-555555555555',1,'Starting point','Begin with care.');
update public.journeys set status='in_review'
where id='55555555-5555-4555-8555-555555555555';
update public.journeys set status='published'
where id='55555555-5555-4555-8555-555555555555';

do $$ begin
  begin
    insert into public.journey_steps(journey_id,step_number,title,description)
    values('55555555-5555-4555-8555-555555555555',2,'Unauthorized edit','Must not succeed.');
    raise exception 'JOURNEY_STEP_BYPASS';
  exception when others then
    if sqlerrm not like '%journey steps cannot change%' then raise; end if;
  end;
end $$;
reset role;

-- A member must not see editorial drafts.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
set role authenticated;
do $$ begin
  if exists (select 1 from public.story_series where slug='learning-to-stay') then
    raise exception 'member can read an unpublished draft';
  end if;
  if not exists (select 1 from public.story_series where slug='reviewed-story') then
    raise exception 'member cannot read a properly published story';
  end if;
end $$;
reset role;

-- Editors can inspect agent feature flags without receiving budget mutation.
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false);
set role authenticated;
do $$ begin
  if not exists (
    select 1 from public.agent_budgets where agent = 'content_factory'
  ) then
    raise exception 'editor cannot read content factory activation state';
  end if;
end $$;
reset role;

-- Member progress writes remain server-owned until a points-awarding RPC exists.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
set role authenticated;
do $$ begin
  begin
    insert into public.challenge_completions (
      user_id, challenge_id, points_awarded
    ) values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '99999999-9999-4999-8999-999999999999', 999999
    );
    raise exception 'MEMBER_POINTS_WRITE_BYPASS';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- Service maintenance has no auth.uid(), but must still emit an audit row.
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.jwt.claim.role', 'service_role', false);
update public.story_series set status = 'archived'
where id = '44444444-4444-4444-8444-444444444444';
do $$ begin
  if not exists (
    select 1 from public.editorial_audit
    where entity_id = '44444444-4444-4444-8444-444444444444'
      and new_status = 'archived' and actor_id is null
  ) then
    raise exception 'service-role maintenance was not audited safely';
  end if;
end $$;
select set_config('request.jwt.claim.role', '', false);

-- Agent runtime recovery and spend accounting must fail closed without losing
-- already-paid private output.
update app_private.agent_global_budget
set enabled = true, daily_limit_usd = 100;

update public.agent_budgets
set enabled = true, daily_limit_usd = 10, max_input_tokens = 6000,
    max_output_tokens = 3000, max_model_calls = 1;

do $$
declare
  stale_run_id uuid := '60000000-0000-4000-8000-000000000001';
  replacement_run_id uuid;
begin
  insert into public.agent_runs (
    id, agent, status, requested_by, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, started_at
  ) values (
    stale_run_id, 'content_factory', 'running',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'test/model',
    'stale-run-0001', repeat('a', 64), 0.01, now() - interval '6 minutes'
  );

  select r.run_id into replacement_run_id
  from public.reserve_agent_run(
    'content_factory', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{}'::jsonb,
    'test/model', 'replacement-0001', repeat('b', 64), 0.01, false
  ) r;

  if not exists (
    select 1 from public.agent_runs
    where id = stale_run_id and status = 'failed'
      and error_message = 'stale_run_timeout_reaped'
      and actual_cost_usd = reserved_cost_usd
  ) then
    raise exception 'stale agent run was not reaped and conservatively charged';
  end if;
  if replacement_run_id is null then
    raise exception 'stale agent run did not unblock a replacement';
  end if;

  update public.agent_runs
  set status = 'failed', actual_cost_usd = 0, finished_at = now()
  where id = replacement_run_id;
end $$;

do $$
begin
  update public.agent_budgets
  set daily_limit_usd = 0.015
  where agent = 'story_intelligence';

  insert into public.agent_runs (
    agent, status, requested_by, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, actual_cost_usd, started_at, finished_at
  ) values (
    'story_intelligence', 'failed', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'test/model', 'failed-spend-0001', repeat('c', 64), 0.01, 0.01, now(), now()
  );

  begin
    perform public.reserve_agent_run(
      'story_intelligence', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{}'::jsonb,
      'test/model', 'failed-spend-0002', repeat('d', 64), 0.01, false
    );
    raise exception 'FAILED_RUN_SPEND_BYPASS';
  exception when others then
    if sqlerrm not like '%agent_daily_budget_exhausted%' then raise; end if;
  end;
end $$;

do $$
declare
  overrun_run_id uuid := '60000000-0000-4000-8000-000000000002';
begin
  insert into public.agent_runs (
    id, agent, status, requested_by, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, started_at
  ) values (
    overrun_run_id, 'growth_retention', 'running',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'test/model',
    'overrun-0001', repeat('e', 64), 0.01, now()
  );

  perform public.complete_agent_run(
    overrun_run_id, '{"result":"private"}'::jsonb, 0.02, 100, 50,
    'test-generation', '[]'::jsonb, 1
  );

  if not exists (
    select 1 from public.agent_runs
    where id = overrun_run_id and status = 'succeeded'
      and actual_cost_usd = 0.02 and budget_overrun
  ) then
    raise exception 'provider overrun discarded output or missed overrun flag';
  end if;
end $$;

do $$
declare
  calls_run_id uuid := '60000000-0000-4000-8000-000000000003';
begin
  insert into public.agent_runs (
    id, agent, status, requested_by, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, started_at
  ) values (
    calls_run_id, 'chief_operator', 'running',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'test/model',
    'model-calls-0001', repeat('f', 64), 0.01, now()
  );

  begin
    perform public.complete_agent_run(
      calls_run_id, '{}'::jsonb, 0.01, 100, 50,
      'test-generation', '[]'::jsonb, 2
    );
    raise exception 'MODEL_CALL_LIMIT_BYPASS';
  exception when others then
    if sqlerrm not like '%model_calls_exceeded_limit%' then raise; end if;
  end;

  update public.agent_runs set status = 'failed', finished_at = now()
  where id = calls_run_id;
end $$;

do $$
declare
  draft_run_id uuid := '60000000-0000-4000-8000-000000000004';
  first_series uuid;
  first_episode uuid;
  second_series uuid;
  second_episode uuid;
begin
  insert into public.agent_runs (
    id, agent, status, requested_by, model, idempotency_key,
    request_fingerprint, reserved_cost_usd, started_at
  ) values (
    draft_run_id, 'content_factory', 'running',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'test/model',
    'draft-idempotency-0001', repeat('1', 64), 0.01, now()
  );

  select d.series_id, d.episode_id into first_series, first_episode
  from public.store_content_factory_draft(
    draft_run_id, 'generated-idempotent-draft', 'Generated private draft',
    'A private summary long enough for the database constraint.', 'A careful quote.',
    array['conflict'], 'A private first episode', 'Private excerpt',
    'Private body that remains subject to human editorial review.', 6
  ) d;

  select d.series_id, d.episode_id into second_series, second_episode
  from public.store_content_factory_draft(
    draft_run_id, 'generated-idempotent-draft', 'Generated private draft',
    'A private summary long enough for the database constraint.', 'A careful quote.',
    array['conflict'], 'A private first episode', 'Private excerpt',
    'Private body that remains subject to human editorial review.', 6
  ) d;

  if first_series is distinct from second_series or first_episode is distinct from second_episode then
    raise exception 'content factory retry returned different draft identifiers';
  end if;
  if (select count(*) from public.story_series where agent_run_id = draft_run_id) <> 1
     or (select count(*) from public.story_episodes where agent_run_id = draft_run_id) <> 1 then
    raise exception 'content factory retry created duplicate drafts';
  end if;

  update public.agent_runs set status = 'failed', finished_at = now()
  where id = draft_run_id;
end $$;

select 'BEHAVIORAL SECURITY TESTS PASSED' as result;
