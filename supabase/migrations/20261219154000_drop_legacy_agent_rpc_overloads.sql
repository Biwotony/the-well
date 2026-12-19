-- PostgREST cannot choose between legacy and current signatures with the
-- same parameter names, which made agent-runner fail before reserving a run.
drop function if exists public.editorial_context(public.agent_type, jsonb, uuid);
drop function if exists public.reserve_agent_run(public.agent_type, uuid, jsonb, text, text, boolean);
drop function if exists public.fail_agent_run(uuid, text, jsonb, numeric);
