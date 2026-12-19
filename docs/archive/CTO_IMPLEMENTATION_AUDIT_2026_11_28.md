# OUR HONEST DAYS — CTO implementation audit

Date: November 28, 2026

Repository: `Biwotony/the-well`

Implementation branch: `codex/agent-runtime-hardening`

## Executive result

This change hardens the paid AI execution boundary, removes deploy and repository bloat, establishes Cloudflare-backed OpenAI Sites as the canonical website host, adds an enforceable initial-bundle budget, and keeps the device simulator behind its explicit `?preview=device` entry. It also incorporates the seven additional gaps in the second production engineering audit: editor feature-flag visibility, member progress-write integrity, service-role audit safety, HNSW candidate ordering, Edge Function cleanup/privacy, CI agent-evaluation coverage, and canonical edge routing. No production budget, schedule, database migration, repository visibility, release tag, or provider credential is changed by this branch.

The highest-risk runtime defects identified in the audit are addressed in a forward-only migration. An abandoned run is recovered after five minutes, failed runs retain any incurred cost, provider overruns retain private output while setting an audit flag, model-call limits are enforced, and Content Factory storage is idempotent per run. The Edge Function now records usage before parsing and schema validation so a paid but invalid response cannot disappear from spend accounting.

## Repository instructions and source validation

The repository contains and follows:

- `AGENTS.md`: protected runtime boundaries, mobile simulator contract, brand direction, and required runtime checks.
- `README.md`: project commands and current operating model.

No `CONTRIBUTING.md` or equivalent contributor guide was present. The audit was validated against `origin/main` before implementation; several claims were stale. Production public content already reads exclusively from Supabase, fixture data is restricted to an explicit localhost-only demo query, and the source `content/editorial/expanded-launch-stories.json` is not present or referenced. The device simulator was already off by default, so it was preserved instead of deleted.

## Implemented controls

### Agent runtime and database

`20261128120000_harden_agent_runtime_recovery.sql` adds:

- transactional stale-run recovery under the existing advisory-lock order;
- failed-run cost inclusion in per-agent and global daily spend;
- `budget_overrun` recording without discarding already-paid private output;
- explicit `p_model_calls` validation against `agent_budgets.max_model_calls`;
- unique per-run series and episode indexes plus idempotent draft retrieval;
- covering indexes for daily spend aggregation; and
- explicit revocation from `PUBLIC`, `anon`, and `authenticated`, with execution granted only to `service_role`.

The same migration adds read-only `agent_budgets` visibility for editors while preserving admin-only mutation, removes direct member writes to enrollments and challenge completions, permits service-role maintenance to create an audit event without a fake user UUID, and restructures knowledge retrieval so a bounded nearest-neighbor CTE can use the HNSW index before document-policy filtering and editorial reranking.

The RPC signatures are not overloaded because Supabase/PostgREST does not support overloaded API functions reliably. The migration drops the superseded signatures before creating the usage-aware replacements.

`agent-runner/index.ts` now accumulates model-call count, input tokens, output tokens, and cost immediately after the gateway response. Validation and storage failures pass those values to `fail_agent_run`. If the provider omits both usage and reported cost after accepting the call, the reservation is recorded conservatively.

### Hosting, assets, and repository size

The live `ourhonestdays.com` origin returned HTTP 200 behind Cloudflare on November 28, 2026. The obsolete `vercel.json` website-host definition was removed. `.openai/hosting.json`, `worker/wrangler.json`, `worker/index.js`, and `public/_headers` remain because they form one Cloudflare-backed Sites deployment path. Vercel AI Gateway remains an independent model-routing dependency, not a website host.

The Worker now redirects `www.ourhonestdays.com` to the apex with HTTP 301 before asset lookup, marks SPA shell fallbacks `Cache-Control: no-cache`, and sends a restrictive CSP covering scripts, styles, images, Supabase connections, fonts, objects, base URLs, frames, forms, and insecure-request upgrades. Static-first responses receive the matching header policy through `public/_headers`.

Two unoptimized source PNGs totaling 5.76 MB were removed after the production seed was changed to the existing WebP asset. Historical PR screenshots and the large design-source image were removed from Git HEAD. CI now uploads Lighthouse, Playwright report, and test-result evidence with 30-day retention; screenshot output directories are ignored.

### Frontend delivery

The default website and opt-in device preview now enter through separate lazy modules under a Suspense boundary. The protected `App.tsx` runtime hash was updated through the repository's integrity command after type checking. The production bundle gate measures the JS and CSS referenced by `dist/client/index.html` and fails above 150 KB or 30 KB gzip respectively.

Current measured initial assets:

| Asset | Gzip | Gate |
| --- | ---: | ---: |
| Initial JavaScript | 59.0 KB | 150 KB |
| Initial CSS | 11.5 KB | 30 KB |

`Prototype.tsx` remains a large shared feature module. A deeper feature-directory extraction, including a Studio-only dynamic chunk, should be a separate regression-controlled change rather than mixed into the security migration. The current split creates an enforceable baseline without deleting the protected simulator runtime.

Studio now parses bounded `FunctionsHttpError.context` payloads so operators see the actual safe agent failure code, publishes directly from `in_review` through the database gate, and omits full episode bodies from the initial workspace query. A full body is fetched only when an editor opens that episode.

The gateway timeout is reduced from 60 to 45 seconds, failure cleanup is isolated so a database cleanup outage cannot strip the HTTP/CORS response, and reporting identifiers are SHA-256-derived instead of reversible user-ID fragments. The embedding worker no longer returns raw PostgreSQL messages and isolates per-chunk cleanup failures. Agent output validation measures trimmed string length so whitespace cannot satisfy required text.

## Verification evidence

Commands run from the repository root:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test:security` | Passed, 19/19 |
| `pnpm test:agents` | Passed, 6/6 contracts and 24/24 evaluation fixtures |
| `pnpm check:runtime` | Passed, 28 protected files |
| `pnpm build` | Passed; Sites client, Worker, routing, and hosting metadata generated |
| `pnpm check:bundle-size` | Passed; 59.0 KB JS and 11.5 KB CSS gzip |
| `pnpm test:sites` | Passed, 10/10 |
| `pnpm test:runtime` | Passed, 35/35 on the final run |
| `pnpm exec playwright test tests/mobile-runtime.spec.ts -g "Carousel preserves momentum" --repeat-each=3` | Passed, 3/3 during diagnosis of one earlier timing-sensitive failure |
| `git log --all -S "eyJhbGciOi"` plus tracked-file scan | No JWT-shaped secret prefix found |
| `git log --all -S "sk-"` plus tracked-file scan | Historical matches were binary image false positives; no current tracked text match found |

The local machine does not have Docker, and the Supabase CLI binary download timed out at the package registry. Therefore the PostgreSQL behavioral assertions could not be executed locally. CI is updated to use pinned `pgvector/pgvector:0.8.7-pg17-bookworm`, apply the complete migration chain, and run the new stale recovery, failed spend, overrun, call-limit, and idempotency assertions.

## Deliberately pending external actions

These actions require an owner decision or a passing CI run and are not performed by this branch:

1. Change the GitHub repository from public to private, enable automatic head-branch deletion, prune remote branches, or create `v0.1.0`.
2. Apply the new migration to Supabase project `najwlozwzcvlbwkbrmxt`.
3. Enable the global or per-agent production budgets, schedules, or recurring provider usage.
4. Rewrite Git history with `git filter-repo`; removing binaries from HEAD is safe, while history rewriting would invalidate clones and open work.
5. Complete feature-by-feature extraction from `Prototype.tsx`; this should preserve current screenshots and browser behavior in its own PR.

## Release sequence

1. Require the GitHub CI PostgreSQL job and complete browser suite to pass on the pull request.
2. Review the migration with a production backup and inspect Supabase database advisors.
3. Apply the migration while agent budgets remain disabled, then execute the four recovery assertions against a staging or transaction-scoped database session.
4. Deploy the Edge Function and website from the same reviewed commit, then perform one authorized private agent run with a unique idempotency key.
5. Enable spend only after the resulting run records tokens, calls, cost, and private draft identifiers correctly; keep automatic publication impossible.

Rollback is forward-only: disable both budget gates first, deploy the previous Edge Function if necessary, and add a corrective migration. Do not drop the audit columns or unique indexes while production runs reference them.
