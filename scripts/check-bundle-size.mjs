import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = resolve(root, "dist/client");
const html = await readFile(resolve(outputRoot, "index.html"), "utf8");

const limits = {
  js: 150 * 1024,
  css: 30 * 1024,
};

const initialAssets = [
  ...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g),
].map((match) => match[1]);

if (initialAssets.length === 0) throw new Error("No initial JS or CSS assets found in dist/client/index.html");

const totals = { js: 0, css: 0 };
for (const asset of new Set(initialAssets)) {
  const type = asset.endsWith(".css") ? "css" : "js";
  const file = resolve(outputRoot, asset.replace(/^\//, ""));
  totals[type] += gzipSync(await readFile(file), { level: 9 }).byteLength;
}

for (const type of ["js", "css"]) {
  const measuredKb = (totals[type] / 1024).toFixed(1);
  const limitKb = (limits[type] / 1024).toFixed(0);
  console.log(`Initial ${type.toUpperCase()}: ${measuredKb} KB gzip (limit ${limitKb} KB)`);
  if (totals[type] > limits[type]) {
    throw new Error(`Initial ${type.toUpperCase()} exceeds the ${limitKb} KB gzip budget`);
  }
}
