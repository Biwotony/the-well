#!/usr/bin/env node
// Deterministically generate (or check) the journeys editorial completion
// migration from the curated content in journeys-editorial-content.mjs.
//
//   node scripts/generate-journeys-editorial.mjs          write migration
//   node scripts/generate-journeys-editorial.mjs --check  verify in sync

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEditorialDays,
  renderMigration,
  validateEditorialContent,
} from "./journeys-editorial-content.mjs";

export const MIGRATION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "supabase",
  "migrations",
  "20261220120000_journeys_editorial_completion.sql",
);

const days = buildEditorialDays();
const { errors, stats } = validateEditorialContent(days);
if (errors.length) {
  console.error(`Journeys editorial content is invalid:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

const migration = renderMigration(days);
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(MIGRATION_PATH, "utf8");
  } catch {
    console.error(`Migration is missing: ${MIGRATION_PATH}`);
    process.exit(1);
  }
  if (current !== migration) {
    console.error("Migration is out of sync with journeys-editorial-content.mjs. Regenerate it.");
    process.exit(1);
  }
  console.log(
    `Journeys editorial migration in sync: ${stats.journeys} journeys, ${stats.days} days, ` +
    `unique per field ${JSON.stringify(stats.unique)}, ${stats.sentences} distinct sentences.`,
  );
} else {
  writeFileSync(MIGRATION_PATH, migration);
  console.log(
    `Wrote ${MIGRATION_PATH}: ${stats.journeys} journeys, ${stats.days} days, ` +
    `unique per field ${JSON.stringify(stats.unique)}.`,
  );
}
