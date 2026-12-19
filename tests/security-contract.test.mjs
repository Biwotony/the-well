import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migrationUrl = new URL("../supabase/migrations/20261103091345_initial_the_well_schema.sql", import.meta.url);
const hardeningMigrationUrl = new URL("../supabase/migrations/20261104190000_harden_publication_gate.sql", import.meta.url);
const agentRuntimeMigrationUrl = new URL("../supabase/migrations/20261111123000_secure_agent_runtime.sql", import.meta.url);
const agentRecoveryMigrationUrl = new URL("../supabase/migrations/20261128120000_harden_agent_runtime_recovery.sql", import.meta.url);
const agentUrl = new URL("../supabase/functions/agent-runner/index.ts", import.meta.url);
const authUrl = new URL("../src/lib/supabase.ts", import.meta.url);
const editorialUrl = new URL("../src/lib/editorial.ts", import.meta.url);
const prototypeUrl = new URL("../src/Prototype.tsx", import.meta.url);

test("every exposed product table enables row-level security", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  const required = [
    "profiles",
    "user_roles",
    "story_series",
    "story_episodes",
    "challenges",
    "journeys",
    "journey_steps",
    "journey_enrollments",
    "challenge_completions",
    "story_submissions",
    "moderation_events",
    "agent_runs",
    "agent_budgets",
    "editorial_audit",
  ];

  for (const table of required) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security;`, "i"));
  }
});

test("publication is guarded by a human editor trigger and audit log", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /human editor approval required/i);
  assert.match(sql, /old\.status <> 'in_review'/i);
  assert.match(sql, /human_publish_approval/i);
  assert.match(sql, /create trigger story_series_publish_gate/i);
});

test("launch hardening covers inserts, transition integrity, and server-owned approval metadata", async () => {
  const sql = await readFile(hardeningMigrationUrl, "utf8");
  assert.match(sql, /new content must begin as an unapproved draft/i);
  assert.match(sql, /invalid editorial status transition/i);
  assert.match(sql, /approval metadata is managed by the publication gate/i);
  assert.match(sql, /new\.approved_by := actor/i);
  assert.match(sql, /before insert or update on public\.story_series/i);
  assert.match(sql, /published content must be archived and reviewed before editing/i);
  assert.match(sql, /revoke all on function app_private\.enforce_publish_gate\(\) from public, anon, authenticated/i);
});

test("editor authentication refuses public signup and verifies the database-backed role", async () => {
  const source = await readFile(authUrl, "utf8");
  assert.match(source, /shouldCreateUser:\s*false/);
  assert.match(source, /auth\.getUser\(\)/);
  assert.match(source, /from\("user_roles"\)/);
  assert.match(source, /role === "editor" \|\| role === "admin"/);
  assert.match(source, /auth\.onAuthStateChange/);
  assert.match(source, /auth\.signOut\(\)/);
  assert.match(source, /window\.location\.hostname === "ourhonestdays\.com"/);
  assert.match(source, /sb_publishable_/);
  assert.doesNotMatch(source, /service_role|sb_secret_/i);
  assert.doesNotMatch(source, /user_metadata.*role|raw_user_meta_data.*role/i);
});

test("the browser uses guarded lifecycle transitions and never forges approval fields", async () => {
  const source = await readFile(editorialUrl, "utf8");
  assert.match(source, /\.update\(\{ status: to \}\)/);
  assert.match(source, /\.eq\("status", from\)/);
  assert.match(source, /itemId, "in_review", "published"/);
  assert.match(source, /"context" in error && error\.context instanceof Response/);
  assert.match(source, /error\.context\.json\(\)/);
  assert.match(source, /select\("id,series_id,episode_number,title,excerpt,reading_minutes,status,origin,updated_at"\)/);
  assert.match(source, /export async function loadEditorialEpisode/);
  assert.doesNotMatch(source, /approved_by|approved_at|published_at/);
});

test("the lean pilot does not accept or claim to store story submissions", async () => {
  const source = await readFile(prototypeUrl, "utf8");
  const closed = source.match(/function WebsiteSubmission[\s\S]*?\n}/)?.[0];
  assert.ok(closed);
  assert.match(closed, /Return home/);
  assert.doesNotMatch(closed, /<form|<input|<textarea|fetch\(|supabase|submission[s ]|publication requires/i);
  assert.doesNotMatch(source, /Send for private review|Received safely/i);
});

test("the AI runner can only create draft-origin content", async () => {
  const source = await readFile(agentUrl, "utf8");
  const migration = await readFile(agentRuntimeMigrationUrl, "utf8");
  const safety = await readFile(new URL("../supabase/migrations/20261219143000_agent_release_safety.sql", import.meta.url), "utf8");
  assert.doesNotMatch(source, /rpc\('store_content_factory_draft'/);
  assert.match(source, /responseIO\(run.run_id, 'finish', \{ draft, slug, output: recordedOutput/);
  assert.match(safety, /public\.store_content_factory_draft\([\s\S]+perform public\.complete_agent_run\(/);
  assert.match(migration, /insert into public\.story_series[\s\S]+?'draft'[\s\S]+?'agent'/i);
  assert.match(migration, /insert into public\.story_episodes[\s\S]+?'draft'[\s\S]+?'agent'/i);
  assert.doesNotMatch(source, /status:\s*"published"/);
  assert.doesNotMatch(migration, /insert into public\.story_(?:series|episodes)[\s\S]{0,500}?'published'/i);
  assert.match(source, /agent_daily_budget_exhausted/);
});

test("the AI runtime recovers stale work and accounts for billed failures", async () => {
  const [source, migration] = await Promise.all([
    readFile(agentUrl, "utf8"),
    readFile(agentRecoveryMigrationUrl, "utf8"),
  ]);
  assert.match(migration, /stale_run_timeout_reaped/);
  const safety = await readFile(new URL("../supabase/migrations/20261219143000_agent_release_safety.sql", import.meta.url), "utf8");
  assert.equal(safety.match(/when status = 'failed' then coalesce\(actual_cost_usd, reserved_cost_usd\)/gi)?.length, 2);
  assert.match(migration, /budget_overrun = p_actual_cost_usd >/i);
  assert.match(migration, /p_model_calls > limits\.max_model_calls/i);
  assert.match(migration, /story_series_unique_agent_run_idx/i);
  assert.match(migration, /agent_budgets_editor_read/i);
  assert.match(migration, /revoke insert, update on public\.challenge_completions from authenticated/i);
  assert.match(migration, /alter table public\.editorial_audit alter column actor_id drop not null/i);
  assert.match(source, /p_actual_cost_usd: modelCalls && !accumulatedCostUsd \? null : accumulatedCostUsd/);
  assert.match(source, /p_model_calls: modelCalls/);
  assert.match(source, /AbortSignal\.timeout\(45_000\)/);
  assert.match(source, /sha256\(`reporting:\$\{userId\}`\)/);
  assert.match(source, /catch \{\s*console\.error\('agent_run_cleanup_failed'/s);
  assert.doesNotMatch(migration, /grant execute[\s\S]{0,180}to (?:anon|authenticated)/i);
});
