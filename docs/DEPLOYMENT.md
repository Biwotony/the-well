# Deployment Runbook

No external project is created or billed by this repository. Complete each stage deliberately.

## 1. GitHub

Use the existing private repository. Record the reviewed main commit and its CI result. Follow the [build and rollback checklist](../README.md#publish-and-recover).

## 2. Supabase

Use the existing project. Check migration history separately before database work. Test with disposable accounts in staging. Keep service keys server-side. Preserve the Studio callback and test both email templates before changing reader access.

## 3. Agent operations

Leave schedules and budgets disabled. The current runner rejects scheduled requests. The historical SQL snippet is incompatible with this release.

## 4. Web hosting

Cloudflare-backed OpenAI Sites is the canonical production host. Run `pnpm build` and `pnpm test:sites`; the protected template produces the Worker, static client, routing configuration, and hosting metadata. The source `.openai/hosting.json`, `worker/wrangler.json`, `worker/index.js`, and `public/_headers` are parts of this one deployment path, not competing host definitions.

The legacy Vercel hosting definition was removed after the live domain was verified behind Cloudflare. Vercel AI Gateway remains an independent model-routing service and is not the website host.

Browser configuration uses public Supabase URL and publishable key values and an optional public GA4 measurement ID. See [analytics settings](GA4.md).

Do not add `content=demo` to a production link. The code rejects fixture mode on non-local hostnames, but production smoke tests should still confirm that the demonstration banner and fixture titles are absent.

## 5. Release gate

Before production:

1. Pass `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm test:sites`.
2. Run Supabase advisors and verify RLS with anon/member/editor accounts.
3. Test Magic Link redirect on the exact production origin.
4. Confirm public submissions remain closed and test editorial approval in staging.
5. Keep all agent schedules disabled until evaluation and budget approval are signed off.
6. Open `/stories`, one episode deep link, `/journeys`, and one challenge deep link as an anonymous visitor. Confirm that only published rows appear and that an empty staging catalog renders a useful empty state.
