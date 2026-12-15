# Our Honest Days

[Read the stories](https://ourhonestdays.com) · [Story library](https://ourhonestdays.com/stories) · [Engineering review](docs/CTO_REVIEW_2026-12-15.md)

Our Honest Days publishes Christian fiction, reflections and guided practices about marriage, grief, identity and faith. The repository and some internal identifiers retain the original name **THE WELL**.

## Start a local demo

Use Node.js 24 and pnpm 11.25.0. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm check:runtime
pnpm dev
```

Open the printed localhost URL with `?content=demo` appended. No account or environment file is required. Try searching for **Learning to Stay**, opening an episode and moving to the next part. Use `?preview=device&content=demo` for the device simulator. See [AGENTS.md](AGENTS.md) before touching the protected runtime.

For integration work, copy `.env.example` to `.env.local` and replace both placeholders with a development Supabase URL and publishable key. Remove the demo query. Without configuration, localhost cannot load the live catalog. The production apex has browser-safe defaults in [supabase.ts](src/lib/supabase.ts). Never put server keys, SMTP passwords or ingestion secrets in a Vite variable.

## Find the right code

| Concern | Entry point | What to know |
| --- | --- | --- |
| Public site | [Prototype.tsx](src/Prototype.tsx), [CSS](src/prototype.css) | Discover, Stories, Journeys, About and Privacy. Reflections and practice progress reset on reload. |
| Reading | [Public repository](src/lib/public-content.ts), [reader access](src/ReaderGate.tsx) | Stable links use `/stories/:seriesSlug/episodes/:episodeNumber`. The database decides how much text to return. |
| Editorial | [Studio data](src/lib/editorial.ts), [auth](src/lib/supabase.ts) | Existing staff use `/studio`. Check role and publication policies in Postgres. Public submissions are closed. |
| Discovery | [Reading index](content/public-reading-index.json), [route generator](scripts/prepare-public-routes.mjs) | Static metadata, RSS and sitemap ship at build time. Supabase serves the live catalog. |
| Analytics | [Client](src/lib/analytics.ts), [operator guide](docs/GA4.md) | Optional GA4 on the apex. Check both consent paths and Global Privacy Control. |
| Backend | [Migrations](supabase/migrations), [functions](supabase/functions) | Compare applied migration history before any database release. Website publishing does not apply SQL. |

## Verify a change

```sh
pnpm check:runtime
pnpm typecheck
pnpm test:security
pnpm test:agents
pnpm exec playwright install chromium
pnpm test:runtime
pnpm build
pnpm check:bundle-size
pnpm test:sites
```

The [CI workflow](.github/workflows/ci.yml) also runs a dependency audit, a disposable PostgreSQL policy suite and six Lighthouse reports. The SQL suite currently stops before the reader migration. A green run alone cannot authorize a sign-in rollout.

**If the Sites tests report a missing index**, run `pnpm build` again. The final Sites packaging step deliberately removes the client index so the Worker handles root requests. Test the ordinary build first.

## Publish and recover

1. Record the reviewed GitHub SHA, passing checks and last known good Sites version. Compare the source trees because the hosting repository has its own commit IDs.
2. Check the reading index against public series **and** episodes, including dates, covers and removals. Never include full bodies or private drafts in public build inputs.
3. Run the checks above. Confirm `dist/client/index.html`, `dist/server/index.js`, `dist/.openai/hosting.json` and `.openai/hosting.json` exist. Run `pnpm build:sites` for the final Worker package.
4. Publish the tested package to the existing public Sites project. Check the apex, www redirect, a cold story URL, a practice, the feed and the consent dialog. Verify that Studio still requires authorization.
5. On regression, restore the previous known good Sites version and repeat smoke checks. Database state, email settings and any newly public metadata need separate review.

## Operational boundaries

- **Reader access** was open at the December 15 review. Keep it open until new and returning readers can verify codes and staff can still sign in. Email verification and weekly email permission are separate.
- **AI** is manual and budget-controlled. Keep budgets disabled. The runner rejects scheduled requests. The historical weekly SQL snippet is incompatible with this configuration. [Agent contracts](docs/AI-AGENTS.md) and [knowledge base](knowledge-base/README.md) cover the supporting systems.
- **Hosting** uses the Sites Worker. A Netlify configuration exists for a separate static target. GitHub CI by itself does not publish to Sites.

See the [current risk register and acceptance tests](docs/CTO_REVIEW_2026-12-15.md). Earlier PR reports describe their own releases and may contain superseded steps.
