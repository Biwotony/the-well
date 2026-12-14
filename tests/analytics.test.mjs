import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import worker from "../worker/index.js";

test("the public asset and worker policies match and preserve framing protection", async () => {
  const response = await worker.fetch(new Request("https://example.test/"), { ASSETS: { fetch: () => new Response("ok") } });
  const policy = response.headers.get("content-security-policy");
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.ok(headers.includes("Content-Security-Policy: " + policy));
  assert.match(policy, /script-src 'self' https:\/\/www\.googletagmanager\.com;/);
  assert.match(policy, /connect-src [^;]*https:\/\/www\.google-analytics\.com/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
});

test("fake GA queue stays opt-in, strips private context, deduplicates and revokes", async () => {
  const source = await readFile(new URL("../src/lib/analytics.ts", import.meta.url), "utf8");
  const scripts = [];
  globalThis.window = {};
  globalThis.document = { head: { appendChild: s => scripts.push(s) }, createElement: () => ({}), cookie: "ohd_ga=1" };
  globalThis.location = { hostname: "ourhonestdays.com", search: "?utm_campaign=ohd_launch&utm_source=facebook&utm_medium=organic_social&utm_content=s01_a&email=private@example.org" };
  const make = async id => {
    const js = stripTypeScriptTypes(source.replace("import.meta.env.VITE_GA4_MEASUREMENT_ID", JSON.stringify(id)));
    return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  };
  const off = await make("");
  off.setPreference("allow", false);
  off.visit("home", "/");
  const metrics = await make("G-TEST123456");
  metrics.visit("home", "/");
  metrics.setPreference("allow", false);
  metrics.visit("studio", "/studio");
  assert.equal(scripts.length, 0);
  metrics.visit("story", "/stories/private-topic");
  metrics.visit("story", "/stories/private-topic");
  metrics.track("story_half");
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].referrerPolicy, "no-referrer");
  const events = () => window.dataLayer.filter(args => args[0] === "event").map(args => args[1]);
  assert.deepEqual(events(), ["page_view", "story_start", "story_half"]);
  assert.match(JSON.stringify(window.dataLayer), /s01_a/);
  assert.doesNotMatch(JSON.stringify(window.dataLayer), /private|studio|@/);
  metrics.visit("studio", "/studio");
  metrics.track("copy_feed_link");
  assert.equal(window["ga-disable-G-TEST123456"], true);
  assert.equal(events().length, 3);
  metrics.visit("journey", "/journeys");
  metrics.setPreference("decline", false);
  metrics.track("guide_print");
  assert.equal(events().length, 4);
  assert.match(document.cookie, /Max-Age=0/);
  location.search = "?utm_campaign=ohd_launch&utm_source=facebook&utm_medium=email&utm_content=private@example.org";
  const bad = await make("G-TEST999999");
  bad.setPreference("allow", false);
  bad.visit("stories", "/stories");
  assert.doesNotMatch(JSON.stringify(window.dataLayer), /private|studio|@/);
});
