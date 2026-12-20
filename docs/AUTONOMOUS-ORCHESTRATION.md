# Autonomous editorial orchestration

Boundary: autonomous until publish or send. Tony approves story publication,
Facebook posting and email sending. Nothing in this layer performs those
actions.

## Flow

Weekly enqueue (Monday 06:45 UTC) creates idempotent jobs for Research Scout,
verified analytics snapshot, Story Intelligence, Growth & Retention and Chief
Operator. A processor dispatch every 15 minutes claims one job at a time.

Research Scout screens curated production-approved knowledge-base documents and
allowlisted submissions. It records citations, licence metadata, dedupe keys
and prompt-injection screening. It does not fetch arbitrary web pages: external
research still needs a licensed source connector and an SSRF-safe fetcher.

Story Intelligence receives the complete published inventory, approved
research, editorial memory, Growth insights, Chief priorities and verified
analytics. A safe brief is internally approved and enqueues Content Factory.
Drafts route to Editorial Desk. Desk revision enqueues rewrite, with the
existing maximum of two AI revisions before archive or human judgement. Desk
pass remains pending for Tony's publish approval and enqueues private asset
preparation. Assets, campaigns and reports remain pending for Tony's send or
publish decision.

Growth and Chief use verified server-side aggregates only: inventory checksum,
published counts, confirmed subscribers and weekly opt-ins, queue, decisions,
run failures, costs and pending holds. Reader tally and unconsented client
events are excluded. GA4 is not read back yet, so story-level reader behaviour
is not claimed.

Every enqueue, claim, route, transition, failure and kill-switch action writes
an append-only orchestration event. Decisions and outcomes also write deduped
editorial-memory lessons. Existing per-agent and global budgets, one-active-run
rule and unknown-cost holds remain authoritative, and no budget total changes.
Reservations are estimates from the server-built prompt size plus a
per-workflow expected output, with the gateway call capped per workflow, so a
brief and the Editorial Desk review that follows it can both fit inside the
Story Intelligence limit on the same day. Scheduled brief generation may draw
at most half of that limit, and a scheduled draft at most three quarters of
the Content Factory limit, which reserves the remainder for Editorial Desk
and rewrite work. Desk and rewrite jobs are also claimed before new
generation. A job blocked only by a daily budget is deferred to the next UTC
budget window without consuming an attempt, up to seven deferrals, instead
of failing. Transient and output-format failures requeue with backoff while
the three-attempt bound remains, a job whose executor disappears is recovered
after twenty minutes, and a duplicate execution is only marked successful
when its prior run actually succeeded.

## Enable and stop

Apply migrations, deploy agent-runner, configure the scheduler owner and
secrets as in `SCHEDULED-AGENTS.md`, enable pg_cron/pg_net/Vault, then call
`app_private.enable_autonomous_orchestration()` once. Orchestration is the
single weekly entry point: enabling it schedules only the orchestration
entry and processor and removes the standalone Story Intelligence and Chief
Operator weekly jobs, and standalone dispatch or reservation is refused
while it is enabled, so weekly work cannot be bought twice.

Emergency stop: `app_private.kill_autonomous_orchestration()`. It sets the
kill switch, disables orchestration and the scheduler, cancels queued and
deferred jobs, and unschedules the orchestration, processor and standalone
cron jobs. `app_private.disable_agent_schedules()` stops the same doors
without cancelling waiting work. A model call already reserved cannot be
recalled, but no new claim or reservation can start after either is set.
