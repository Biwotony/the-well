# Independent scheduled agents

This is the foundation for autonomous editorial operation. It removes Tony's
browser session from two weekly jobs while keeping publication, sending and
external distribution behind the Owner Inbox.

## What runs

| Job | Schedule (UTC) | Output | Human gate |
| --- | --- | --- | --- |
| Story Intelligence | Monday 07:00 | Catalogue-wide gap and brief recommendation | Owner Inbox `briefs`, pending |
| Chief Operator | Monday 07:30 | Weekly health, cost, failure and priority report | Owner Inbox `reports`, pending |

Content Factory is never scheduled by this foundation because it needs an
approved brief. Growth & Retention is not scheduled because verified audience
metrics are not yet derived server-side to a standard safe for autonomous use.
No job publishes, sends email, posts to Facebook, changes permissions, deploys
software or triggers another agent.

## Authentication and identity

`pg_cron` calls `app_private.dispatch_scheduled_agent`, which uses `pg_net` to
invoke `agent-runner`. The project URL and `agent_scheduler_secret` live in
Supabase Vault. The same scheduler secret must be set as the Edge Function
secret `AGENT_SCHEDULER_SECRET` (at least 32 characters). The runner compares
it in constant time, accepts only the two scheduled agents, rejects caller
supplied input, and builds the input itself.

Runs are attributed to the explicitly configured admin in
`app_private.agent_scheduler_config.owner_user_id`, resolved server-side. No
personal session or refresh token is stored. Disabling the config or removing
that admin role stops new scheduled reservations.

## Budgets, idempotency and audit

Existing per-agent and global daily budgets, one-active-run rule, reservation
accounting, unknown-cost holds and response recovery are unchanged. Each slot
uses `scheduled:<agent>:<week-start-date>` as its idempotency key, so duplicate
cron or `pg_net` dispatch returns the existing run rather than spending again.
`pg_net` does not retry; a missed dispatch is visible as a missing weekly run
and can be investigated without risking a duplicate charge. Successful output
is routed to the Owner Inbox by the existing trigger.

## Complete story inventory

`editorial_context` supplies Story Intelligence, Content Factory and Growth &
Retention with every published series as compact metadata: id, title, slug,
derived rooms, themes from `sensitive_topics`, a summary capped at 180
characters with a truncation flag, total published reading minutes, episode
count and status. Full bodies are excluded. Chief Operator receives only the
inventory total and checksum.

Completeness is proven in three places. The SQL function has no `LIMIT`, it
returns `complete`, `total`, all `items`, and a deterministic MD5 checksum over
ordered story identity and metadata lines. The runner rejects the request
before budget reservation or model spend if `items.length !== total`, the
checksum is malformed, or any item lacks id, slug or title. The SQL test inserts
28 published stories and asserts the returned item count equals the total.

## Rollout, in order

1. Merge only after Tony's explicit merge decision.
2. Add the missing PR #29, PR #30 and this migration to the CI migration
   sequence, plus `supabase/tests/scheduled_agents.sql`, using an identity with
   workflow-file permission. Until then CI does not prove the full chain.
3. Apply the migration. It creates a disabled config and schedules nothing.
4. Deploy `agent-runner` from the merged commit and run the unauthenticated
   no-spend smoke check.
5. Set `owner_user_id` to Tony's existing admin user and confirm the role.
6. Generate a new random scheduler secret. Store it in Vault as
   `agent_scheduler_secret`, store the project URL as `project_url`, and set
   the same value as Edge Function secret `AGENT_SCHEDULER_SECRET`. Never put
   the value in Git, chat or cron SQL text.
7. Enable `pg_cron` and `pg_net`, then call
   `app_private.enable_agent_schedules()` once.
8. Verify both jobs in `cron.job`, then wait for the first slot or dispatch one
   slot deliberately with Tony's spend approval. Verify one run per agent, its
   actual cost, scheduled flag, Owner Inbox row and inventory total/checksum.
9. To stop immediately, call `app_private.disable_agent_schedules()`. This
   disables reservations first and unschedules both jobs.

## Remaining autonomy boundary

Full diagram autonomy needs a separate orchestration state machine for research
approval, brief approval, drafting, desk review, bounded revision, archive,
assets, analytics feedback and distribution. Auto-publish and auto-send are not
implemented here and need Tony's explicit boundary decision, including which
actions may cross from private draft to public or external audience without a
human tap, what quality and safeguarding thresholds apply, and how quickly the
kill switch must halt work already queued.
