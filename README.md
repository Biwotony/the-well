# Our Honest Days

Our Honest Days is a Christian storytelling and guided-journey platform at [ourhonestdays.com](https://ourhonestdays.com/). It combines published episodic stories, daily practices, guided journeys, an email reader gate, a private editorial studio, Supabase authentication and data, and four budget-controlled editorial agents.

The public repository is `Biwotony/the-well`. The repository name and some internal asset paths retain the earlier `the-well` identifier, while the public brand is Our Honest Days.

## Current product

- Published stories are discoverable and searchable, with stable series and episode URLs.
- Story episodes use an email reader gate. Readers receive a six-digit code that expires after 60 seconds, and the same expiry governs the sign-in link.
- Guided journeys are published as structured daily readings with Scripture, reflection, a small practice and prayer. Safety-sensitive journeys remain in review until a person approves them.
- Public challenges and journey progress remain browser-session features unless authenticated persistence is explicitly introduced.
- The private Studio provides the Owner Approval Inbox, Editorial Desk and Editorial Memory. Agents may research, brief, draft, review and revise internally, but publication and external sending stop for owner approval.
- Story submissions remain closed until consent, safeguarding, retention, deletion and moderation procedures are approved.
- A clearly labelled demonstration catalogue is available only on `localhost` or `127.0.0.1` with `?content=demo`. Production never falls back to demonstration fixtures.
- The device preview remains available with `?preview=device` and preserves the protected mobile runtime.

## Production architecture

| Layer | Current service | Role |
| --- | --- | --- |
| Web app | React, Vite and TypeScript | Responsive website, Studio and device preview |
| Production hosting | Cloudflare Pages project `our-honest-days` | Auto-deploys GitHub `main` with `pnpm build` and publishes `dist/client` |
| Database and Auth | Supabase | Postgres, row-level security, email authentication, Edge Functions, Vault and scheduled jobs |
| Editorial models | Vercel AI Gateway | Model routing for the server-side editorial agents only, not website hosting |
| Source control | GitHub public repository | `Biwotony/the-well` |

Netlify is no longer part of the deployment path. OpenAI Sites is retained only as a private rollback during the seven-day cleanup window, with its coupled build code kept until that rollback is retired. It is not production and must not receive the production custom domains again. The builds are separate: `pnpm build` prepares only the Cloudflare Pages client in `dist/client` and needs neither the `.openai/` metadata nor the Sites worker to produce it, while `pnpm build:sites` additionally prepares the Sites deployment package for a rollback handoff.

## Editorial agents

Story Intelligence, Content Factory, Growth & Retention and Chief Operator run through the Supabase `agent-runner` Edge Function. Their combined configured daily budget is USD 0.0809. Autonomous orchestration runs on Mondays at 06:45 UTC, Story Intelligence at 07:00 UTC and Chief Operator at 07:30 UTC, while the orchestration queue is processed every 15 minutes. Outputs stop in the Owner Approval Inbox before publication or sending.

See [AI agents](docs/AI-AGENTS.md), [Scheduled agents](docs/SCHEDULED-AGENTS.md) and [Autonomous orchestration](docs/AUTONOMOUS-ORCHESTRATION.md).

## Local development

Requirements are Node.js 24 and pnpm 11.25.0.

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Add the Supabase project URL and browser-safe publishable key to `.env.local` for live content and authentication. Never place a Supabase secret or service-role key in a `VITE_` variable.

## Verification

```bash
pnpm check:runtime
pnpm typecheck
pnpm test:security
pnpm test:agents
pnpm test:sites
pnpm build
pnpm check:bundle-size
pnpm test:runtime
```

`pnpm test:sites` remains part of verification only while the private OpenAI Sites rollback exists. It is self-contained: it runs the production build and the non-deployment Sites preparation before the worker tests, so it needs no prior build and leaves `dist/client/index.html` in place. Playwright tests require the configured browser dependencies.

## Documentation

- [Deployment](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Journeys](docs/JOURNEYS.md)
- [Knowledge base](docs/KNOWLEDGE-BASE.md)
- [Analytics](docs/GA4.md)
- [Historical reports](docs/archive/)

## Repository map

```text
src/app/                     production application shell and app-level styles
src/website/                 public website and Studio surfaces
src/mobile/                  protected device-preview runtime
src/lib/                     Supabase, analytics, editorial and public-content clients
content/                     public reading index and retained editorial source material
public/                      production assets, headers, robots and manifest
scripts/                     build preparation and verification utilities
supabase/migrations/         database schema, security and scheduled-agent history
supabase/functions/          agent-runner, kb-embed and shared server code
tests/                       contract, security, agent, Sites and browser tests
docs/                        current runbooks, with dated reports in docs/archive
```
