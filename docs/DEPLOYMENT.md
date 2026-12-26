# Deployment

Our Honest Days production is served by Cloudflare Pages from the public GitHub repository `Biwotony/the-well`. Supabase provides the database, authentication, Edge Functions and scheduled jobs. Vercel is used only for AI Gateway model routing by the editorial agents.

## Production hosting

Cloudflare Pages project `our-honest-days` auto-deploys the `main` branch.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `pnpm build` |
| Build output directory | `dist/client` |
| Root directory | Repository root |
| Node.js | 24 |
| Production domains | `ourhonestdays.com` and `www.ourhonestdays.com` |

The apex domain serves the site. The `www` hostname redirects to the apex with a 301 while preserving the path and query string. DNS is managed in Cloudflare, DNSSEC is enabled, and the Spacemail MX, SPF, DKIM, DMARC and autodiscover records must be preserved during any DNS work.

Cloudflare Pages Production and Preview environments contain `NODE_VERSION`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The GA4 stream ID comes from .env.production and tracking requires consent. Only browser-safe publishable credentials belong in `VITE_` variables. Never add a Supabase secret or service-role key to the web build.

Netlify has been removed from the deployment path and its configuration file has been deleted. Do not recreate a Netlify copy for previews or production.

OpenAI Sites has been removed from the deployment path. Its private rollback project was deleted on 26 December 2026 after the seven-day window, and its `.openai` metadata, worker, build preparation script and worker tests were removed together. Do not recreate a Sites copy for previews or production.

`pnpm build` is the Cloudflare Pages production build: it typechecks, runs Vite and prepares the public routes, sitemap and feed in `dist/client`.

## Supabase

Production content, reader access, editorial workflow and agent state live in Supabase. Apply reviewed migrations from `supabase/migrations`, then deploy the Edge Functions that changed:

```bash
supabase functions deploy agent-runner
supabase functions deploy kb-embed
```

Keep server-only secrets in Supabase Edge Function secrets and Vault. The scheduler uses Vault entries `agent_scheduler_secret` and `project_url`, with the matching `AGENT_SCHEDULER_SECRET` Edge Function secret. Do not copy secret values into this repository or deployment notes.

Reader authentication uses a six-digit email code with a 60-second expiry. Studio access remains restricted by database roles and row-level security. Publication requires the owner approval gate, and agents cannot publish or send externally by themselves.

## Editorial agents and schedules

The four editorial agents run server-side through `agent-runner` and Vercel AI Gateway. Their combined configured daily budget is USD 0.0809, with per-agent and global controls enforced before model spend.

Current UTC schedules are:

| Job | Schedule |
| --- | --- |
| Autonomous orchestration | Mondays at 06:45 |
| Orchestration queue processing | Every 15 minutes |

Outputs stop in the Owner Approval Inbox. The kill switches are `app_private.kill_autonomous_orchestration()` and `app_private.disable_agent_schedules()`. See [Scheduled agents](SCHEDULED-AGENTS.md) and [Autonomous orchestration](AUTONOMOUS-ORCHESTRATION.md) for operational detail.

## Release process

1. Work from a fresh branch based on current `origin/main`. Preserve unrelated local changes.
2. Run the relevant checks:

   ```bash
   pnpm check:runtime
   pnpm typecheck
   pnpm test:security
   pnpm test:agents
   pnpm build
   pnpm check:bundle-size
   ```

3. Run Playwright with `pnpm test:runtime` when browser behaviour, routing or responsive layout changes.
4. Open a pull request and wait for the owner's explicit merge instruction.
5. After merge, verify that Cloudflare Pages deployed the exact merge commit. A merge alone is not proof that production changed.
6. Check the homepage, `/stories`, one episode deep link, `/journeys`, one journey deep link, signed-out `/studio`, an unknown route, the `www` redirect, sitemap, feed, robots file and security headers.
7. Confirm that demonstration fixtures are absent from production and that published journeys and stories load from Supabase.

Database migrations and Edge Function deployments are separate release steps. Verify them independently rather than assuming a Cloudflare Pages deployment applied them.
