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
rule, reservation accounting and unknown-cost holds remain authoritative.
Paid jobs are not automatically retried after failure.

## Enable and stop

Apply migrations, deploy agent-runner, configure the scheduler owner and
secrets as in `SCHEDULED-AGENTS.md`, enable pg_cron/pg_net/Vault, then call
`app_private.enable_autonomous_orchestration()` once. This also enables the
original weekly Story/Chief schedules; orchestration jobs are idempotent by
week and item version.

Emergency stop: `app_private.kill_autonomous_orchestration()`. It sets the
kill switch, disables orchestration, cancels queued jobs and unschedules the
orchestration cron jobs. A model call already in flight cannot be recalled,
but no new reservation can start after the switch is set.
