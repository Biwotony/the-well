import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  EDITORIAL_VERSION,
  JOURNEYS,
  SENSITIVE_JOURNEY_SLUGS,
  TEMPLATE_PHRASES,
  buildEditorialDays,
  journeyChecksum,
  renderMigration,
  validateEditorialContent,
} from "../scripts/journeys-editorial-content.mjs";

const days = buildEditorialDays();
const migrationUrl = new URL(
  "../supabase/migrations/20261220120000_journeys_editorial_completion.sql",
  import.meta.url,
);

test("all 135 published days are distinct in every editorial field", () => {
  const { errors, stats } = validateEditorialContent(days);
  assert.deepEqual(errors, []);
  assert.equal(stats.journeys, 16);
  assert.equal(stats.days, 135);
  for (const field of [
    "title", "description", "opening", "scriptureContext", "conversation",
    "reflectionQuestions", "practice", "prayer", "tomorrowInvitation",
  ]) {
    assert.equal(stats.unique[field], 135, `${field} must be unique on every published day`);
  }
  assert.equal(stats.unique.individualQuestions, 405);
});

test("no seed template phrase, em dash or counselling claim survives", () => {
  for (const day of days) {
    const text = JSON.stringify(day);
    for (const phrase of TEMPLATE_PHRASES) {
      assert.ok(!text.toLowerCase().includes(phrase.toLowerCase()), `${day.slug} day ${day.stepNumber}: ${phrase}`);
    }
    assert.doesNotMatch(text, /—|–/);
    assert.doesNotMatch(text, /\b(counselling|counseling|testimony|testimonies)\b/i);
  }
});

test("the six safety-sensitive journeys are not rewritten", () => {
  assert.equal(SENSITIVE_JOURNEY_SLUGS.length, 6);
  for (const slug of SENSITIVE_JOURNEY_SLUGS) {
    assert.ok(!JOURNEYS.some((journey) => journey.slug === slug), slug);
    assert.ok(!days.some((day) => day.slug === slug), slug);
  }
});

test("flagship journeys carry the extra editorial depth", () => {
  const flagships = JOURNEYS.filter((journey) => journey.flagship);
  assert.deepEqual(
    flagships.map((journey) => journey.slug),
    ["when-you-feel-married-but-lonely", "who-am-i-beyond-being-needed", "when-god-seems-silent"],
  );
  const averageWords = (selected) =>
    selected.reduce((sum, day) => sum + day.conversation.split(/\s+/).length, 0) / selected.length;
  assert.ok(
    averageWords(days.filter((day) => day.flagship)) >
      averageWords(days.filter((day) => !day.flagship)),
  );
});

test("checksums are deterministic and cover every day", () => {
  assert.deepEqual(buildEditorialDays(), days);
  assert.equal(new Set(days.map((day) => day.checksum)).size, 135);
  for (const journey of JOURNEYS) {
    assert.match(journeyChecksum(journey.slug, days), /^[0-9a-f]{64}$/);
  }
});

test("the migration is in sync and enforces publication readiness", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  assert.equal(migration, renderMigration(days));
  assert.match(migration, /journey_publication_readiness_gate/);
  assert.match(migration, /is not ready to publish/);
  assert.match(migration, /safety-sensitive journey has not completed human editorial review/);
  assert.match(migration, /days repeat editorial fields within the journey/);
  assert.match(migration, /days repeat editorial fields from another published journey/);
  assert.match(migration, /one or more days still contain seed template phrases/);
  assert.ok(migration.includes(`'${EDITORIAL_VERSION}'`));
  for (const slug of SENSITIVE_JOURNEY_SLUGS) {
    assert.ok(migration.includes(`'${slug}'`), slug);
  }
  // Story links, ids and challenge links are never rewritten.
  assert.doesNotMatch(migration, /set[^;]*story_series_id\s*=/i);
  assert.doesNotMatch(migration, /delete from public\.journey/i);
});
