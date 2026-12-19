import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const projectFile = (path) => new URL(`../${path}`, import.meta.url);

test("knowledge tables and retrieval stay server-only", async () => {
  const sql = await readFile(projectFile("knowledge-base/schema.sql"), "utf8");
  for (const table of ["kb_documents", "kb_chunks"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security;`, "i"));
    assert.match(sql, new RegExp(`revoke all on public\\.${table} from anon, authenticated;`, "i"));
  }
  assert.match(sql, /revoke all on function public\.match_kb_chunks[\s\S]+from public, anon, authenticated;/i);
  assert.match(sql, /grant execute on function public\.match_kb_chunks[\s\S]+to service_role;/i);
  assert.match(sql, /least\(coalesce\(match_count, 8\), 25\)/i);
  assert.match(sql, /operator\(extensions\.<=>\)/i);
  assert.match(sql, /embedding extensions\.vector_cosine_ops/i);
  assert.match(sql, /for update skip locked/i);
  assert.match(sql, /d\.ingestion_policy = 'production_rag'/i);
  assert.match(sql, /revoke all on function public\.claim_kb_embedding_chunks\(integer\) from public, anon, authenticated;/i);
  assert.match(sql, /grant execute on function public\.claim_kb_embedding_chunks\(integer\) to service_role;/i);
});

test("ingestion excludes restricted and licensed sources", async () => {
  const source = await readFile(projectFile("knowledge-base/scripts/import-corpus.mjs"), "utf8");
  assert.match(source, /doc\.production_eligible && doc\.license_status === 'public_domain_us'/);
  assert.match(source, /\/functions\/v1\/kb-embed/);
  assert.doesNotMatch(source, /\/functions\/v1\/embed['"]/);

  const catalog = JSON.parse(await readFile(projectFile("knowledge-base/config/catalog.json"), "utf8"));
  const licensed = catalog.find((book) => book.external_id === "licensed-rosenau-celebration-sex");
  assert.equal(licensed.ingestion_policy, "blocked_pending_ai_ingestion_license");
  assert.ok(licensed.risk_tags.includes("do_not_embed"));
});

test("chunks are configured for the embedding model ceiling", async () => {
  const builder = await readFile(projectFile("knowledge-base/scripts/build-corpus.ps1"), "utf8");
  const verifier = await readFile(projectFile("knowledge-base/scripts/verify-corpus.ps1"), "utf8");
  assert.match(builder, /\[int\]\$MaxChunkChars = 1800/);
  assert.match(verifier, /token_estimate -gt 512/);
});

test("local embedding backfill is production-only and edge-compatible", async () => {
  const source = await readFile(projectFile("knowledge-base/scripts/embed-local.mjs"), "utf8");
  assert.match(source, /doc\.production_eligible/);
  assert.match(source, /doc\.license_status === 'public_domain_us'/);
  assert.match(source, /doc\.ingestion_policy === 'production_rag'/);
  assert.match(source, /Supabase\/gte-small/);
  assert.match(source, /dtype: 'q8'/);
  assert.match(source, /output\.dims\[1\] !== 384/);
});

test("embedding worker requires a dedicated ingestion secret", async () => {
  const source = await readFile(projectFile("supabase/functions/kb-embed/index.ts"), "utf8");
  assert.match(source, /INTERNAL_INGESTION_SECRET/);
  assert.match(source, /crypto\.subtle\.digest\('SHA-256'/);
  assert.match(source, /Number\.isFinite\(requestedLimit\)/);
  assert.match(source, /rpc\('claim_kb_embedding_chunks'/);
  assert.match(source, /Math\.min\(Math\.trunc\(requestedLimit\), 5\)/);
  assert.match(source, /return json\(\{ error: 'claim_failed' \}, 500\)/);
  assert.doesNotMatch(source, /return json\(\{ error: error\.message/);
  assert.match(source, /recordedCode = 'claim_cleanup_failed'/);
});

test("vector retrieval preserves HNSW candidate ordering before policy reranking", async () => {
  const migration = await readFile(projectFile("supabase/migrations/20261128120000_harden_agent_runtime_recovery.sql"), "utf8");
  assert.match(migration, /with candidate_chunks as materialized/i);
  assert.match(migration, /order by c\.embedding operator\(extensions\.<=>\) query_embedding/i);
  assert.match(migration, /limit greatest\(3, least\(coalesce\(match_count, 8\), 25\) \* 3\)/i);
  assert.match(migration, /join public\.kb_documents d on d\.id = c\.document_id/i);
});

test("agent retrieval is production-only and cannot bypass draft publication", async () => {
  const source = await readFile(projectFile("supabase/functions/agent-runner/index.ts"), "utf8");
  const migration = await readFile(projectFile("supabase/migrations/20261111123000_secure_agent_runtime.sql"), "utf8");
  assert.match(source, /allowed_policies:\s*\['production_rag'\]/);
  assert.match(source, /permitted_reference_excerpts/);
  assert.match(source, /knowledge_citations/);
  const safety = await readFile(new URL("../supabase/migrations/20261219143000_agent_release_safety.sql", import.meta.url), "utf8");
  assert.doesNotMatch(source, /rpc\('store_content_factory_draft'/);
  assert.match(source, /responseIO\(run.run_id, 'finish', \{ draft, slug, output: recordedOutput/);
  assert.match(safety, /public\.store_content_factory_draft\([\s\S]+perform public\.complete_agent_run\(/);
  assert.match(migration, /insert into public\.story_series[\s\S]+?'draft'[\s\S]+?'agent'/i);
  assert.match(migration, /insert into public\.story_episodes[\s\S]+?'draft'[\s\S]+?'agent'/i);
  assert.doesNotMatch(source, /allowed_policies:\s*\[[^\]]*historical_rag/);
  assert.doesNotMatch(source, /status:\s*"published"/);
  assert.doesNotMatch(migration, /insert into public\.story_(?:series|episodes)[\s\S]{0,500}?'published'/i);
});
