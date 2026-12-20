import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Deliberate public metadata allowlist. Never include story text, unpublished material or identities.
const entries = JSON.parse(await readFile("content/public-reading-index.json", "utf8"));
const journeys = JSON.parse(await readFile("content/public-journey-index.json", "utf8"));
const client = "dist/client";
const shell = await readFile(join(client, "index.html"), "utf8");
const origin = "https://ourhonestdays.com";
const escape = text => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const pages = [
  { path: "/", image: entries[0]?.image },
  { path: "/stories", title: "Stories", description: "Explore Christian reflections on the relationships and changes that shape us." },
  { path: "/journeys", title: "Guided journeys", description: "Find a guided journey through marriage, family, grief or a fresh start, with daily stories, Scripture, reflection and prayer." },
  { path: "/challenges/before-you-say-yes", title: "Before you say yes", description: "Take five minutes to think about the last favour you agreed to before checking your plans, with a reflection on James 1:19." },
  { path: "/studio", title: "Editorial Studio", private: true },
  { path: "/share", title: "Page unavailable", private: true },
  { path: "/about", title: "About", description: "Original fiction and grounded Christian reflections on marriage, grief, caregiving and starting again." },
  { path: "/privacy", title: "Privacy & Analytics Policy", description: "How we handle reading privacy, email and optional analytics.", private: true },
];
for (const {slug,title,description,image,days,readings,original} of journeys) {
  if (!/^[a-z0-9-]+$/.test(slug) || !entries.some(e => e.image===image) ||
      (original && days!==readings.length) || readings.some((s,i)=>s===readings[i-1] || !entries.some(e=>e.slug===s)))
    throw new Error("Check journey readings for "+slug);
  pages.push({path:"/journeys/"+slug,title,description,image,journey:true});
}
for (const entry of entries) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug) || !Number.isSafeInteger(entry.episode) || entry.episode < 1 ||
      !/^\/assets\/the-well\/(?:stories\/)?[a-z0-9-]+\.(jpg|webp)$/.test(entry.image)) throw new Error("Check the public reading index.");
  pages.push({ ...entry, path: `/stories/${entry.slug}/episodes/${entry.episode}` });
}
if (new Set(pages.map(page => page.path)).size !== pages.length) throw new Error("Duplicate reading index URL");
for (const page of pages) {
  const url = origin + page.path;
  let html = shell.replaceAll(`"${origin}/"`, `"${url}"`);
  if (entries[0]) {
    html = html.replace(/property="og:image" content="[^"]*"/, () => `property="og:image" content="${origin}${entries[0].image}"`);
  }
  if (page.title) {
    const title = escape(page.title + " — Our Honest Days");
    html = html.replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
      .replace(/property="og:title" content="[^"]*"/, () => `property="og:title" content="${title}"`);
  }
  if (page.description) html = html.replace(/((?:name="description"|property="og:description")\s+content=")[^"]*"/g,
    (_, prefix) => prefix + escape(page.description) + '"');
  if (page.episode) html = html.replace('property="og:type" content="website"', 'property="og:type" content="article"');
  if (page.private) html = html.replace('content="index, follow"', 'content="noindex, nofollow, noarchive"');
  if (page.image) {
    const image = page.image;
    const small = image.replace(/(\.[a-z]+)$/, image.endsWith("stay.webp") ? "-768$1" : "-640$1");
    const sizes = image.endsWith("stay.webp") ? [768, 1430] : [640, image.endsWith("jpg") ? 1440 : 960];
    html = html.replace(/property="og:image" content="[^"]*"/, `property="og:image" content="${origin}${image}"`)
      ;
    if (!page.journey) html = html.replace("</head>", `  <link rel="preload" as="image" href="${image}" imagesrcset="${small} ${sizes[0]}w, ${image} ${sizes[1]}w" imagesizes="(max-width: 860px) 100vw, 52vw" fetchpriority="high" />\n  </head>`);
  }
  const file = join(client, page.path === "/" ? "index.html" : page.path + ".html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  if (page.path === "/") await writeFile(join(client, "app-shell.asset"), html);
}
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter(p => !p.private).map(p => `  <url><loc>${origin}${p.path}</loc></url>`).join("\n")}
</urlset>
`;
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Our Honest Days</title><link>${origin}/stories</link><description>Christian stories for relationships and change</description>
${pages.filter(p => p.episode).map(p => `<item><title>${escape(p.title)}</title><link>${origin}${p.path}</link><guid>${origin}${p.path}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${escape(p.description)}</description></item>`).join("\n")}
</channel></rss>
`;
await writeFile(join(client, "sitemap.xml"), sitemap);
await writeFile(join(client, "feed.xml"), feed);
console.log(`Prepared ${entries.length} public reading links, RSS and sitemap`);
