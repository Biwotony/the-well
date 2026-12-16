# Our Honest Days (THE WELL)

Our Honest Days is a mobile-first Christian storytelling platform, live at [ourhonestdays.com](https://ourhonestdays.com). The public brand is **Our Honest Days**; `the-well` is the internal repository name and legacy identifiers in the database and assets keep that name unless a migration specifically requires otherwise.

Stories are fictional, editorially written with AI assistance and reviewed by an editor. They are not interviews or personal testimonies, and the site is for reflection and education rather than counselling or professional advice.

## What works

- Published-only, mobile-first discovery with search, stable story URLs, and episodic reading. Published stories are fully open to read without an account or email gate.
- Public challenges (practices) and guided journeys, with completion kept in the current browser session.
- An editorial queue with an explicit human approval step before publication.
- Supabase email Magic Link integration using a browser-safe publishable key, for editor and reader-account features.
- Four server-side agent contracts: Story Intelligence, Content Factory, Growth & Retention, and Chief Operator. AI features stay disabled until an explicit model, key, and per-agent budget are configured.
- Database-level RLS, role separation, publish-state trigger, and append-only editorial audit records.
- Dormant manual agent infrastructure with scheduled execution explicitly rejected.

Published story content lives in Supabase, not in this repository. Publishing a story in the database does not by itself update the static sitemap, RSS feed, room assignment, or read-time metadata; see the publishing checklist below.

Without credentials, the public library shows an honest unavailable/empty state and Magic Link remains in preview mode. Supabase-backed reads and actions activate after `.env.local` is configured. A clearly labelled local fixture demonstration is available only on `localhost` or `127.0.0.1` by adding `?content=demo`; it is never enabled automatically or accepted on production hosts.

## Public content routes

- `/` — homepage and featured story.
- `/stories` — searches published story titles and summaries; room filters use `?room=marriage`, `?room=becoming`, `?room=connection`, and `?room=faith`.
- `/stories/:seriesSlug/episodes/:episodeNumber` — stable episodic reader URL. Always share the full URL including `/episodes/:episodeNumber`; the bare `/stories/:seriesSlug` path is not a reader route.
- `/journeys` and `/journeys/:journeySlug` — published journeys.
- `/challenges/:challengeSlug` — a published practice.
- `/about` and `/privacy` — about and privacy pages. Keep both in step with the live reader model whenever access, email capture, or analytics behaviour changes.

The browser sends no anonymous completion or reflection writes. Story check-ins, challenge completion, and journey progress are session-only until authenticated persistence is reviewed in a later release.

## Publishing checklist

When a story is published in Supabase, also confirm:

1. It is assigned to at least one room, so room browsers can find it.
2. The listing title matches the episode heading.
3. Catalogue and story-page read times agree (estimate at 200 words per minute).
4. The hero image matches the story.
5. `public/sitemap.xml` and the RSS feed include the new story, which requires a rebuild/redeploy because they are generated at build time by `scripts/prepare-public-routes.mjs`.
6. The story page carries the fiction disclosure and, for sensitive topics, safeguarding signposting.

## Stack

| Layer | Default | Notes |
| --- | --- | --- |
| Web app | React 19 + Vite 8 + TypeScript | Open source |
| Hosting | Netlify (`netlify.toml`, publishes `dist/client`) | Production serves `ourhonestdays.com`; a Cloudflare Worker build for OpenAI Sites is also prepared by the build scripts |
| Database/Auth | Supabase | Magic Link, Postgres, RLS, Edge Functions |
| Images | Project-owned generated assets | No runtime image API cost |
| AI | Vercel AI Gateway-compatible endpoint | Disabled until an explicit model, key, and per-agent budget are configured |
| Source control | GitHub | **This repository is public.** Never commit secrets, service-role keys, or private editorial material |

As of June 3, 2026, new Supabase Free projects using the default email provider cannot customise Auth email templates. Magic Links still work with the default template; custom branding requires custom SMTP and must be approved as a separate cost/operations decision. See the [Supabase changelog](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier).

## Local start

Requirements: Node.js 24+ and pnpm 11.25.0.

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Open the URL printed by Vite. Without Supabase values, Magic Link and publish actions clearly remain in preview mode.

## Supabase setup

1. Create a free Supabase project only after confirming the project region and organisation.
2. Copy `.env.example` to `.env.local` and add the project URL plus `sb_publishable_...` key.
3. Set Auth → URL Configuration to the production origin and add local/preview redirect origins.
4. Link the CLI and apply the migration:

   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy agent-runner
   supabase functions deploy kb-embed
   ```

5. Add server-only Edge Function secrets from `supabase/functions/agent-runner/.env.example`.
6. Promote the first editor by updating `public.user_roles` from the Supabase SQL editor while authenticated as the project owner.

Never place a Supabase secret or service-role key in a `VITE_` variable, and never commit a real `.env` file. Browser-safe publishable keys are the only Supabase credentials that may appear in client configuration.

## Verification

```bash
pnpm typecheck
pnpm test:agents
pnpm test:security
pnpm check:runtime
pnpm test:runtime
pnpm build
pnpm test:sites
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Security and approval model](docs/SECURITY.md)
- [Four-agent contracts](docs/AI-AGENTS.md)
- [PR 5 AI activation report](docs/PR5_AI_ACTIVATION_REPORT.md)
- [PR 9 final verification and first trial plan](docs/PR9_FINAL_VERIFICATION_AND_TRIAL_PLAN.md)
- [Deployment runbook](docs/DEPLOYMENT.md)
- The selected visual direction and editorial rules are documented in [AGENTS.md](AGENTS.md); large design-source binaries are retained in temporary review artefacts rather than Git.

## Repository map

```text
src/                         responsive and mobile product UI plus Supabase browser client
src/lib/public-content.ts    bounded, published-only public query repository
src/lib/public-content-fixtures.ts  localhost-only labelled demonstration data
content/                     public reading index and content artefacts
public/assets/the-well/      production-owned editorial images
public/sitemap.xml           generated at build time; lags database publishing until redeploy
scripts/                     build, public-route, runtime and bundle checks
supabase/migrations/         schema, RLS, roles, audit, approval gate
supabase/functions/          server-only agent runner
supabase/snippets/           opt-in scheduled draft generation
tests/                       runtime and security-contract tests
docs/                        architecture, security, AI, deployment documentation
worker/                      Cloudflare Worker output for the Sites build
```
