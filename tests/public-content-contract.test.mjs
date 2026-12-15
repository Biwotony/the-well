import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const repositoryUrl = new URL("../src/lib/public-content.ts", import.meta.url);
const fixtureUrl = new URL("../src/lib/public-content-fixtures.ts", import.meta.url);
const prototypeUrl = new URL("../src/Prototype.tsx", import.meta.url);

test("public queries request only approved publication states", async () => {
  const source = await readFile(repositoryUrl, "utf8");
  assert.match(source, /\.eq\("status", "published"\)/);
  assert.match(source, /\.lte\("published_at", visibleAt\)/);
  assert.match(source, /\.lte\("published_at", now\(\)\)/);
  assert.doesNotMatch(source, /service_role|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY/i);
});

test("public reads are bounded and use explicit field lists", async () => {
  const source = await readFile(repositoryUrl, "utf8");
  assert.match(source, /\.limit\(24\)/);
  assert.match(source, /\.limit\(50\)/);
  assert.doesNotMatch(source, /\.select\(["'`]\*["'`]\)/);
});

test("fixtures require a labeled localhost-only demo request", async () => {
  const [fixtures, prototype] = await Promise.all([
    readFile(fixtureUrl, "utf8"),
    readFile(prototypeUrl, "utf8"),
  ]);
  assert.match(fixtures, /demoPublicContentRepository/);
  const navigation = await readFile(new URL("../src/website/navigation.tsx", import.meta.url), "utf8");
  assert.match(navigation, /hostname === "localhost"/);
  assert.match(navigation, /hostname === "127\.0\.0\.1"/);
  assert.match(prototype, /Local demonstration content/);
  assert.match(prototype, /Nothing on this page is published production data/);
});

test("story reflection is explicitly session-only", async () => {
  const source = await readFile(new URL("../src/website/StoryReader.tsx", import.meta.url), "utf8");
  assert.match(source, /stays only in this browser session/);
  assert.match(source, /never sent to the database/);
});

test("each published story has its own local cover and responsive variant", async () => {
  const entries = JSON.parse(await readFile(new URL("../content/public-reading-index.json", import.meta.url), "utf8"));
  const photos = new Map();
  for (const { slug, image } of entries) {
    const bytes = await readFile(new URL("../public" + image, import.meta.url));
    const key = bytes.toString("base64");
    assert.ok(!photos.has(key) || photos.get(key) === slug, "Duplicate cover for " + slug);
    photos.set(key, slug);
    const small = image.replace(/(\.[a-z]+)$/, image.endsWith("stay.webp") ? "-768$1" : "-640$1");
    assert.ok((await readFile(new URL("../public" + small, import.meta.url))).length > 0);
  }
});

test("story previews use the restricted reader endpoint and never fall back to direct reads", async () => {
  const repository = await readFile(repositoryUrl, "utf8");
  assert.match(repository, /rpc\("reader_episodes"/);
  assert.doesNotMatch(repository, /from\("story_episodes"\)/);
  const gate = await readFile(new URL("../src/ReaderGate.tsx", import.meta.url), "utf8");
  assert.match(gate, /shouldCreateUser: true/);
  assert.match(gate, /verifyOtp/);
  assert.match(gate, /autoComplete="one-time-code"/);
  assert.match(gate, /if \(weekly\)/);
  assert.doesNotMatch(gate, /localStorage|gtag|console\./);
});
