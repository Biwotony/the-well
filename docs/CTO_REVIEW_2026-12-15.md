# Our Honest Days engineering review

15 December 2026 · [Reviewed source 4c35b3f](https://github.com/Biwotony/the-well/tree/4c35b3fb8437f15b726776d5b11f7e3ff2e9d830) · Sites v17

## Decision

Keep publishing open stories. Defer compulsory email access and paid automation. Spend the next two weeks making reader identity, publication and rollback predictable. The current traffic evidence does not justify another host, a rewrite, a new database or more agents.

The strongest work is the separation of database permissions from the UI, explicit publication checks, optional analytics, bounded AI calls and protected runtime checks. The largest risks sit between systems. A deployment can pass while database behavior remains untested, a generated feed can outlive an archived story, and a template change for readers can disrupt the editor login.

## Before requiring email

### 1. Prove the reader boundary in CI · database owner · 1–2 days

[CI](../.github/workflows/ci.yml) enumerates eight migrations and ends at the November recovery migration. Production has nine. The [December migration](../supabase/migrations/20261215130520_reader_email_and_story_previews.sql) contains the actual subscriber policies, trigger, restrictive policy and privileged reader function. The [contract test](../tests/public-content-contract.test.mjs) checks source strings. Neither executes that SQL. The [test Auth table](../tests/security-db-setup.sql) only declares id and metadata. Adding the missing filename alone will fail.

Use a disposable Supabase stack or model all referenced Auth columns and triggers. Apply every migration in filename order, fail on omissions, then run these assertions with synthetic records. Keep production credentials out of CI.

| Actor or condition | Expected result with the gate on |
| --- | --- |
| Anonymous, unverified or anonymous Auth identity | Direct protected body reads denied. Reader function returns a locked preview, empty excerpt and at most 1,400 characters. |
| Confirmed reader | Published text available. No drafts, future dates or other subscribers' information. |
| Archived parent, unpublished child, future parent | No public result through either path. |
| Member changing preferences | Only own weekly flag writable after confirmation. No changes to identity, role or confirmation state. |
| Editor and admin | Authorized review remains possible. Exercise both public and private reads because restrictive policies also affect authenticated staff. |

Repeat with the gate off, an empty exception list, one-paragraph stories and sign-out in another tab. Assert no stale body remains visible after an account switch. Roll back the isolated fixtures.

**Why this matters.** Read-only production counts showed 18 published, due episode rows across 18 series. Two parents were archived. Both the public policy and the reader function check the parent. The resulting 16 public series agree with the 16 generated entries by count. Counts alone cannot prove identical slugs or images. Keep those two states as test fixtures.

### 2. Make email a tested product flow · product and identity owners · 1–2 days after sender setup

The production access switch was off with zero exceptions. The dashboard showed default confirmation links and custom SMTP off. [ReaderGate](../src/ReaderGate.tsx) accepts exactly six digits. [Studio](../src/lib/supabase.ts) requests a link back to /studio with account creation disabled. They share Auth templates. A code-only template change could strand editors. Local Auth also has email confirmation disabled in [config](../supabase/config.toml).

- Configure a verified sender and compatible signup and returning-user templates in staging. Retain the staff link flow or migrate both clients together. Verify actual delivery, code length, expiry, resend, denial and staff redirects on two providers. A send timestamp does not demonstrate inbox delivery.
- Check provider rate limits and abuse monitoring. The 60-second UI timer only helps the person using that page. Add server-side protections if telemetry warrants them.
- Make sign-out discoverable from reading pages. Test a shared browser, account switching and expired sessions. Rehearse restoring open reading before rollout. Never use an admin as the test reader.

### 3. Treat subscriber consent as independent data · privacy owner · 1 day

The trigger runs on new users and certain changes. One confirmed, non-deleted, non-anonymous account lacked a subscriber row. It may be a staff account. Determine eligibility before reconciling. A verified reader can read without a subscriber row, while an update to a missing row cannot save an opt-in.

Keep opt-in false on any approved backfill. Require confirmed **and** opted in for delivery. Test email changes, withdrawal and deletion. The signup captures a story slug alongside email even before confirmation. Sensitive topics can be inferred from that pairing. Justify it, minimize retention and restrict exports. Define expiry for unconfirmed records and record consent wording/version if sending newsletters. Current preference timestamps alone do not retain change history. The gate's recovery text points to About. Verify that readers can complete the promised action there.

## Next sprint

| Priority and evidence | Change and acceptance test |
| --- | --- |
| **High · editorial integrity**. [Static metadata](../scripts/prepare-public-routes.mjs) comes from an independent JSON list. Runtime cover mapping adds another source. | Compare approved slug, number, date and image tuples at release. Fail on extra or missing entries. After archival, verify the feed, sitemap, direct metadata and cached previews. Keep private text outside the generator. |
| **High · consent usability**. CookieConsentModal in [Prototype](../src/Prototype.tsx) locks body scrolling and declares a modal without implementing focus containment, focus restoration or Escape handling. | Reuse the installed accessible dialog primitive. Verify keyboard-only use, non-consenting dismissal, reopening and policy navigation at 320px and 200% zoom. Do not equate dismissal with permission. |
| **High · analytics privacy**. [Analytics](../src/lib/analytics.ts) filters campaign values, generalizes location and honors GPC. External stream settings remain independent. | Test a production-like origin with intercepted requests. Expect no tag before choice or after refusal, no story slug, token, personal answer or search text after acceptance. Verify withdrawal in two tabs and disabled enhanced measurement. Check that the added prompt does not hide the first reading task. |
| **Medium · reliability**. The series query walks all 24-row pages. Journeys and practices cap at 12 each. Direct links depend on the catalog. Episode and step limits are 50 and 60. | Add a published lookup by slug independent of listing limits. Test the 13th journey, 13th practice and a failed secondary query. Load the selected story first and defer unrelated catalog work. |
| **Medium · operations**. Separate Sites and GitHub commits, an alternate Netlify configuration, and a deployment build that removes index.html create room for drift. | Record GitHub SHA, tree hash, archive hash, host version and prior version per release. Verify cold deep links and previous-version restoration. Perform a separate database restore exercise with measured recovery time. |
| **Medium · supply chain**. CI uses version tags and a manually maintained SQL list. | Pin third-party actions to reviewed immutable revisions, automate update reviews, scan history for secrets in a trusted environment and verify branch rules. Require meaningful commit descriptions. The last two commits have identical one-file titles. |

## Production security and cost review

The Supabase security advisor flagged the reader function under both anonymous and authenticated roles. These are two grants to the same intentionally privileged function. Its empty search path and explicit publication predicates are useful safeguards. Keep a narrow return shape and review changes to function ownership and grants. Revoking anonymous execution would break previews. The two knowledge tables have RLS and no policies, consistent with private access. Preserve that default and test browser denial. Leaked-password protection was flagged. Review enabled password providers before prioritizing it for a passwordless site.

Performance advice comprised 22 unindexed foreign keys, 27 unused indexes and six overlapping permissive policy findings. Review query latency and join plans first. Preserve uniqueness and rare maintenance paths. Check the effective union of role permissions before combining policies. Health advisor returned no findings during the check. It cannot certify availability or recovery.

[Agent runner](../supabase/functions/agent-runner/index.ts) checks the authenticated user, editorial role and budget. [Embedding](../supabase/functions/kb-embed/index.ts) checks the ingestion secret. Both functions rely on their own checks with platform JWT verification disabled. Preserve negative tests on every deployment. Keep retrieved text untrusted, preserve provenance and licensing constraints, and review draft citations manually.

No per-agent budget was enabled. Eleven historical Content Factory runs comprised seven gateway 403s, two invalid JSON responses, one input limit failure and one success. Recorded cost totaled USD 0.000520. This is a small trial history, not a provider invoice or an estimate of current reliability. Reconcile provider usage, test failure accounting with mocks, and require a separately approved capped trial before spending. Keep schedules off. The weekly SQL snippet conflicts with the runner's explicit scheduled-request rejection.

## Simplify without rebuilding

1. **One operating guide.** Keep the README, deployment instructions, security model and current review easy to find. Mark milestone reports historical. Check references before removing old screenshot scripts. Never delete applied migrations to tidy the tree.
2. **One public release path.** Retain Sites. Keep Netlify only with a documented owner and tested fallback procedure. Retire the obsolete scheduling recipe. Remove duplicate static sitemap inputs only after comparing generated outputs.
3. **Smaller changes.** Prototype.tsx has 2,083 lines and prototype.css has 3,184 in this checkout. Extract the consent dialog first, then reader/session handling and Studio. Add behavior tests before each extraction. Preserve device runtime files. File size alone is not a reason to rewrite working features.
4. **Measure outcomes.** Track aggregate story starts, sustained reads, next-story clicks, successful verification and opt-in separately. Report consent coverage and avoid interpreting opt-in users as the entire audience. Before gating all stories, set a rollback criterion for delivery failures and reading abandonment.

## Evidence and limits

Reviewed the 179-file tracked inventory, with targeted inspection of application code, database policies and migrations, Edge Functions, knowledge ingestion boundaries, CI, packaging, configuration, prior audits and tests. Production checks used read-only aggregate queries and advisor results. No reader records, secrets or content were exported into this report.

[GitHub CI](https://github.com/Biwotony/the-well/actions/runs/49561452158) passed at the reviewed revision. Local verification passed 28 runtime hashes, TypeScript, Vite, 40 Node tests and structural validation of 24 agent evaluation cases. Initial gzip was 59.0 KB JS and 14.0 KB CSS. A first test against deployment output failed because index.html had been removed by design. Rebuilding the normal output restored the expected test order. Lighthouse checks six reports for completeness and runtime errors. Scores alone do not fail this workflow.

This review did not rerun Playwright or Lighthouse locally, test real inbox delivery, validate every historical commit or asset license, inspect every line, conduct penetration testing, exercise live paid agents, certify legal compliance, or restore a production backup. No production settings changed.
