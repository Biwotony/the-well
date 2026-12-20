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

Cloudflare Pages Production and Preview environments contain `NODE_VERSION`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Only browser-safe publishable credentials belong in `VITE_` variables. Never add a Supabase secret or service-role key to the web build.

Netlify has been removed from the deployment path and its configuration file has been deleted. Do not recreate a Netlify copy for previews or production.

OpenAI Sites is retained only as a private rollback during the seven-day cleanup window. Its `.openai` metadata, worker, build preparation script and worker tests remain in the repository until that rollback is retired, after which they should be removed together in a separate cleanup change. Sites is not production, does not auto-deploy from GitHub, and must not be reconnected to the production domains.

The builds are separate. `pnpm build` is the Cloudflare Pages production build: it typechecks, runs Vite and prepares the public routes, sitemap and feed in `dist/client`, and it prepares no Sites output and needs neither the `.openai/` metadata nor the Sites worker to produce `dist/client` (the `prebuild` runtime check still hashes the protected `worker/index.js` and Sites preparation script while the rollback is retained, so removing those files after the rollback ends must update that lock in the same cleanup change). `pnpm build:sites` is only for a Sites rollback handoff: it runs `pnpm build` and then the Sites deployment preparation, which adds `dist/server/` and `dist/.openai/` and removes `dist/client/index.html` so the root reaches the Sites worker. `pnpm test:sites` is self-contained while the rollback exists: it runs `pnpm build`, then the non-deployment Sites preparation, then the worker tests, so it needs no prior build and leaves `dist/client/index.html` in place. Because that test run leaves a non-deployment `dist`, rerun `pnpm build:sites` after testing if a deployment package is what will be handed off.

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
| Story Intelligence | Mondays at 07:00 |
| Chief Operator | Mondays at 07:30 |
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
   pnpm test:sites
   pnpm build
   pnpm check:bundle-size
   ```

3. Run Playwright with `pnpm test:runtime` when browser behaviour, routing or responsive layout changes.
4. Open a pull request and wait for the owner's explicit merge instruction.
5. After merge, verify that Cloudflare Pages deployed the exact merge commit. A merge alone is not proof that production changed.
6. Check the homepage, `/stories`, one episode deep link, `/journeys`, one journey deep link, signed-out `/studio`, an unknown route, the `www` redirect, sitemap, feed, robots file and security headers.
7. Confirm that demonstration fixtures are absent from production and that published journeys and stories load from Supabase.

Database migrations and Edge Function deployments are separate release steps. Verify them independently rather than assuming a Cloudflare Pages deployment applied them.
