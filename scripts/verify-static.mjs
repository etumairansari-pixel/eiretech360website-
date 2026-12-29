/**
 * Checks that the static build carries what content/site.json says it should.
 *
 * The invariant is "what the admin panel shows is what shipped": every title,
 * description, canonical and H1 in dist-static has to match the content file.
 * That is what keeps an edit made in the admin from silently failing to reach
 * the deployed HTML.
 *
 * It also reports, without failing, where the live values have moved away from
 * the titles and descriptions originally supplied in the SEO sheet
 * (content/seo-baseline.json) — so an intentional rewrite is visible and an
 * accidental one is caught.
 *
 * Usage: node scripts/verify-static.mjs [outDir]
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blogRoutes, publishedPosts, serviceRoutes, slugify } from "./content-html.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(rootDir, file), "utf8"));
const site = readJson("content/site.json");

/** Each route entry merged with its own copy file, in navigation order. */
const content = {
  site: site.site,
  pages: site.routes.map((route) => ({
    ...route,
    ...readJson("content/pages/" + route.key + ".json"),
  })),
};
const baseline = readJson("content/seo-baseline.json");

const outDir = path.resolve(process.argv[2] ?? path.join(rootDir, "dist-static"));
for (const route of ["contest", "contest/vote"]) {
  const html = fs.readFileSync(path.join(outDir, route, "index.html"), "utf8");
  if (!site.contestCampaign?.enabled) {
    assert.ok(html.includes('<meta http-equiv="refresh" content="0;url=/">'), `${route} must redirect home when hidden`);
    assert.doesNotMatch(html, /data-contest-result|contest-form|data-vote-entry|<script\b|The News Peek/i, route);
    continue;
  }
  const announcement = html.match(/<section data-contest-result[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? "";
  assert.match(announcement, /The News Peek/, route);
  assert.match(announcement.replace(/<[^>]+>/g, ""), /The News Peek Wins €100!/, route);
  assert.doesNotMatch(announcement, /vot(e|ing)|final results|<iframe|<a\b|<button|<ol\b/i, route);
  assert.doesNotMatch(html, /Cliffs Of Puff|DhEEMqxuiAU|winning reel|\d+ votes?\b/i, route);
  assert.doesNotMatch(html, /<button\b[^>]*\bdata-vote-entry\b|id="contest-form"|\/functions\/v1\/(cast-browser-vote|submit-contest-entry)/, route);
}
const base = content.site.url.replace(/\/$/, "");

const decode = (value) =>
  value
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

const plain = (value) =>
  decode(value.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

/** Strips the highlight markers an editor writes into headings. */
const unmark = (value) =>
  String(value)
    .replace(/\[\/?(gg|g|b)\]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const homeKey = "home";
const contactKey = "contact";

// `/contact/` is intentionally a static document with no React runtime. Any
// React Router link that enters it must request a full document navigation;
// otherwise the previous page's SPA runtime remains active and can remount the
// interactive contact route instead of loading the protected static document.
const navSource = fs.readFileSync(path.join(rootDir, "src/components/site/Nav.tsx"), "utf8");
const footerSource = fs.readFileSync(path.join(rootDir, "src/components/site/Footer.tsx"), "utf8");
assert.ok(
  navSource.includes('reloadDocument={l.key === "contact" || l.key === "contest"}'),
  "Navbar contact and contest links must force a full document navigation",
);
assert.ok(
  footerSource.includes('reloadDocument={p.key === "contact"}') &&
    /to=\{pathFor\("contact"\)\}[\s\S]*?reloadDocument/.test(footerSource),
  "Footer contact links must force a full document navigation",
);

for (const page of content.pages) {
  const dir = page.slug === "" ? "" : page.slug;
  const file = path.join(outDir, dir, "index.html");

  assert.ok(fs.existsSync(file), `${file} was not emitted — check the page's slug`);

  const html = fs.readFileSync(file, "utf8");
  const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";
  const label = page.slug === "" ? "/" : `/${page.slug}`;

  assert.ok(!/%%[A-Z0-9_]+%%/.test(html), `${label}: an unsubstituted %%TOKEN%% reached the page`);

  const titles = [...head.matchAll(/<title>(.*?)<\/title>/g)].map((m) => decode(m[1]));
  assert.deepEqual(titles, [page.seo.title], `${label}: exact title`);

  for (const key of ['name="description"', 'property="og:description"']) {
    const tags = [...head.matchAll(new RegExp(`<meta\\s+${key}\\s+content="([^"]*)"`, "g"))];
    assert.deepEqual(
      tags.map((m) => decode(m[1])),
      [page.seo.description],
      `${label}: ${key}`,
    );
  }

  const canonical =
    page.seo.canonical ??
    (page.slug === ""
      ? `${base}/`
      : page.key === contactKey
        ? `${base}/${page.slug}/`
        : `${base}/${page.slug}`);
  assert.ok(head.includes(`rel="canonical" href="${canonical}"`), `${label}: canonical`);

  // The homepage shell writes the headline as separate chunks; everything else
  // renders one heading from the hero title.
  const expectedH1 =
    page.key === homeKey
      ? unmark(page.hero.headline.join("")).replace(/\s+/g, "")
      : unmark(page.hero.title).replace(/\s+/g, "");

  const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => plain(m[1]));
  assert.equal(headings.length, 1, `${label}: exactly one H1`);
  assert.equal(
    headings[0].replace(/\s+/g, ""),
    expectedH1,
    `${label}: real route content without JavaScript`,
  );

  if (page.key !== homeKey && page.key !== contactKey) {
    // The services listing intentionally preloads its first content image for
    // mobile LCP. All other non-homepage routes must stay free of the old
    // homepage poster preload.
    const allowsRouteImagePreload = page.key === "services";
    assert.ok(
      !html.includes(unmark(content.pages[0].hero.headline.join(""))) &&
        (allowsRouteImagePreload || !html.includes('as="image"')),
      `${label}: no homepage fallback or hero preload`,
    );
  }

  if (page.key === homeKey) {
    if (!site.contestCampaign?.enabled) {
      assert.doesNotMatch(html, /href="\/contest(?:\/vote)?\/?"/i, "Hidden contest must stay off the homepage");
    }
    if (!site.promotion?.enabled) {
      assert.doesNotMatch(html, /<section\b[^>]*class="dm-promo-section"/, "Disabled promotion must stay off the homepage");
    }
    assert.ok(
      html.includes('class="dm-home-hero dm-cinematic-hero"') &&
        html.includes('class="dm-cinematic-media"') &&
        html.includes("<picture>"),
      "Homepage cinematic hero and responsive poster must render without JavaScript",
    );
  }

  if (page.key === contactKey) {
    assert.ok(html.includes('id="contact-form"'), "Contact must render its named form");
    assert.ok(
      html.includes('form.addEventListener("submit"'),
      "Contact must include the standalone submit handler",
    );
    assert.ok(
      html.includes('themeToggle.addEventListener("click"') &&
        html.includes('localStorage.setItem(themeKey, next)'),
      "Contact must keep the standalone light/dark theme toggle",
    );
    assert.ok(
      html.includes('class="dm-nav') &&
        html.includes("dm-footer") &&
        !html.includes('<script type="module"') &&
        !html.includes("modulepreload") &&
        !html.includes('id="root"'),
      "Contact must keep the shared layout without loading the application runtime or React root",
    );
  }

  console.log(`Verified ${label}: metadata and route content match content/site.json`);
}

// Every service has its own page, carrying its own metadata and heading.
const serviceList = readJson("content/services.json");
const servicePages = serviceRoutes({ site: content.site, services: serviceList });
assert.equal(
  new Set(servicePages.map((page) => page.slug)).size,
  servicePages.length,
  "Each service needs its own page address",
);

for (const page of servicePages) {
  const file = path.join(outDir, page.slug, "index.html");
  const label = `/${page.slug}`;
  assert.ok(fs.existsSync(file), `${file} was not emitted`);

  const html = fs.readFileSync(file, "utf8");
  const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";

  const titles = [...head.matchAll(/<title>(.*?)<\/title>/g)].map((m) => decode(m[1]));
  assert.deepEqual(titles, [page.title], `${label}: exact title`);
  const descriptions = [...head.matchAll(/<meta\s+name="description"\s+content="([^"]*)"/g)];
  assert.deepEqual(
    descriptions.map((m) => decode(m[1])),
    [page.description],
    `${label}: description`,
  );
  assert.ok(head.includes(`rel="canonical" href="${page.url}"`), `${label}: canonical`);

  const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => plain(m[1]));
  assert.deepEqual(headings, [page.h1], `${label}: exactly one H1, the service title`);

  const service = serviceList.find(
    (s) => label === `/services/${String(s.slug ?? "").trim() || slugify(s.title)}`,
  );
  for (const point of service.points) {
    assert.ok(html.includes(`id="${slugify(point)}"`), `${label}: a section for "${point}"`);
  }

  console.log(`Verified ${label}: metadata, heading and a section per bullet point`);
}

// A footer capability pointing at a missing service page would be a dead link.
for (const line of site.footer.capabilities) {
  const slug = (line.split("|")[1] ?? "").trim();
  if (!slug) continue;
  assert.ok(
    servicePages.some((page) => page.slug === `services/${slug}`),
    `Footer capability "${line}": "${slug}" is not a service page`,
  );
  const html = fs.readFileSync(path.join(outDir, "services", "index.html"), "utf8");
  assert.ok(html.includes(`href="/services/${slug}"`), `Footer links to /services/${slug}`);
}

// A platform group's related service must be a real service page.
for (const group of readJson("content/platforms.json")) {
  const slug = (String(group.service ?? "").split("|")[1] ?? "").trim();
  if (!slug) continue;
  assert.ok(
    servicePages.some((page) => page.slug === `services/${slug}`),
    `Platform group "${group.title}": "${slug}" is not a service page`,
  );
}

// Check useful route copy, not an arbitrary SEO word target. Google has no
// preferred word count; navigation and footer text must not mask a missing body.
const homeCopy = readJson("content/pages/home.json");
const contactCopy = readJson("content/pages/contact.json");
const platformCopy = readJson("content/pages/platforms.json");
const afterSeparator = (line) => line.split("|").slice(1).join("|").trim();
for (const [label, file, requiredCopy] of [
  [
    "/",
    "index.html",
    [
      homeCopy.mission.body,
      homeCopy.why.body,
      ...homeCopy.why.reasons.map((reason) => reason.text),
    ],
  ],
  [
    "/contact/",
    "contact/index.html",
    [
      ...contactCopy.process.steps.map(afterSeparator),
      ...contactCopy.faq.items.map(afterSeparator),
    ],
  ],
  [
    "/platforms",
    "platforms/index.html",
    [
      platformCopy.approach.intro,
      ...platformCopy.approach.points.map(afterSeparator),
      ...readJson("content/platforms.json").map((group) => group.desc),
    ],
  ],
]) {
  const html = fs.readFileSync(path.join(outDir, file), "utf8");
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/)?.[1];
  assert.ok(body, `${label}: a complete HTML body is required`);
  const text = plain(
    body
      .replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  );
  for (const copy of requiredCopy) {
    assert.ok(copy?.trim(), `${label}: required route copy must not be empty`);
    assert.ok(text.includes(unmark(copy)), `${label}: missing crawlable copy: ${copy}`);
  }
  const words = text.split(" ").filter(Boolean).length;
  console.log(`Verified ${label}: ${words} words readable without JavaScript`);
}

// A gallery line naming an image that does not exist would silently drop out.
for (const service of serviceList) {
  for (const line of service.gallery ?? []) {
    const key = line.split("|")[0].trim();
    assert.ok(
      ["jpg", "webp", "png"].some((ext) =>
        fs.existsSync(path.join(rootDir, "src/assets", `${key}.${ext}`)),
      ),
      `${service.title}: the portfolio image "${key}" is not in src/assets`,
    );
  }
  for (const line of service.videos ?? []) {
    const key = line.split("|")[0].trim();
    for (const file of [`video-${key}.mp4`, `video-${key}-poster.webp`]) {
      assert.ok(
        fs.existsSync(path.join(rootDir, "src/assets", file)),
        `${service.title}: the reel file "${file}" is not in src/assets`,
      );
    }
  }
  if (service.videoPoint) {
    assert.ok(
      service.points.includes(service.videoPoint),
      `${service.title}: "${service.videoPoint}" is not one of its bullet points`,
    );
  }
  if (service.galleryPoint) {
    assert.ok(
      service.points.includes(service.galleryPoint),
      `${service.title}: "${service.galleryPoint}" is not one of its bullet points`,
    );
  }
}

// Every case study has to land on a real service page, next to its bullet point.
for (const project of readJson("content/projects.json")) {
  const page = servicePages.find((p) => p.slug === `services/${project.service}`);
  assert.ok(page, `${project.title}: "${project.service}" is not a service page`);
  const html = fs.readFileSync(path.join(outDir, page.slug, "index.html"), "utf8");
  assert.ok(
    html.includes(`id="work-${slugify(project.title)}"`),
    `${project.title}: the case study is missing from /${page.slug}`,
  );
  if (project.point) {
    const service = serviceList.find((s) => `services/${s.slug}` === page.slug);
    assert.ok(
      service.points.includes(project.point),
      `${project.title}: "${project.point}" is not one of ${service.title}'s bullet points`,
    );
  }
  console.log(`Verified ${project.title}: case study on /${page.slug}`);
}

// Every published article has its own page with its own metadata and heading,
// and every image it shows has to have shipped with the build.
const blogFile = path.join(rootDir, "content/blog.json");
const blogPosts = fs.existsSync(blogFile) ? JSON.parse(fs.readFileSync(blogFile, "utf8")) : [];
const blogPages = blogRoutes({ site: content.site, blog: blogPosts });
assert.equal(
  new Set(blogPages.map((page) => page.slug)).size,
  blogPages.length,
  "Each article needs its own page address",
);

for (const page of blogPages) {
  const file = path.join(outDir, page.slug, "index.html");
  const label = `/${page.slug}`;
  assert.ok(fs.existsSync(file), `${file} was not emitted`);

  const html = fs.readFileSync(file, "utf8");
  const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";

  const titles = [...head.matchAll(/<title>(.*?)<\/title>/g)].map((m) => decode(m[1]));
  assert.deepEqual(titles, [page.title], `${label}: exact title`);
  const descriptions = [...head.matchAll(/<meta\s+name="description"\s+content="([^"]*)"/g)];
  assert.deepEqual(
    descriptions.map((m) => decode(m[1])),
    [page.description],
    `${label}: description`,
  );
  assert.ok(head.includes(`rel="canonical" href="${page.url}"`), `${label}: canonical`);

  const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => plain(m[1]));
  assert.deepEqual(headings, [page.h1], `${label}: exactly one H1, the article title`);
  assert.ok(
    html.includes('class="blog-prose"'),
    `${label}: the article body renders without JavaScript`,
  );
  // The body is sanitized before render; this catches that step being skipped.
  const body = html.split('class="blog-prose"')[1]?.split("</article>")[0] ?? "";
  assert.ok(
    !/<script|<iframe|\son[a-z]+\s*=|javascript:/i.test(body),
    `${label}: the article body contains markup the sanitizer should have removed`,
  );

  console.log(`Verified ${label}: metadata, heading and article body`);
}

for (const post of publishedPosts(blogPosts)) {
  const images = [
    post.cover,
    ...[...String(post.body).matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
  ];
  for (const src of images) {
    if (!src || !src.startsWith("/")) continue;
    assert.ok(
      fs.existsSync(path.join(outDir, src.split(/[?#]/)[0])),
      `${post.title}: the image "${src}" is not in the build — upload it again in the admin`,
    );
  }
}

const slugs = [
  ...content.pages.filter((page) => page.key !== homeKey).map((page) => page.slug),
  ...servicePages.map((page) => page.slug),
  ...blogPages.map((page) => page.slug),
  // These app-managed pages are deliberately noindex, so they are not content
  // routes or sitemap entries. They still receive dedicated static HTML for
  // QR-code visitors and must be handled directly by Apache.
  "contest",
  "contest/vote",
];

const rewrites = fs.readFileSync(path.join(outDir, ".htaccess"), "utf8");
assert.ok(
  rewrites.includes(`RewriteRule ^(${slugs.join("|")})/?$ $1/index.html [L]`),
  "Serve each crawler route directly",
);

const sitemap = fs.readFileSync(path.join(outDir, "sitemap.xml"), "utf8");
for (const page of content.pages) {
  if (/noindex/i.test(page.seo.robots ?? "")) continue;
  const loc =
    page.slug === ""
      ? `${base}/`
      : page.key === contactKey
        ? `${base}/${page.slug}/`
        : `${base}/${page.slug}`;
  assert.ok(sitemap.includes(`<loc>${loc}</loc>`), `sitemap.xml lists ${loc}`);
}
for (const page of [...servicePages, ...blogPages]) {
  assert.ok(sitemap.includes(`<loc>${page.url}</loc>`), `sitemap.xml lists ${page.url}`);
}

console.log("Static SEO checks passed; contact uses the shared standalone layout.");

// --- Drift against the supplied SEO sheet, reported but never fatal. --------
const drift = [];
for (const page of content.pages) {
  const expected = baseline.pages[page.key];
  if (!expected) continue;
  if (expected.title !== page.seo.title) {
    drift.push([`${page.key} title`, expected.title, page.seo.title]);
  }
  if (expected.description !== page.seo.description) {
    drift.push([`${page.key} description`, expected.description, page.seo.description]);
  }
}

if (drift.length) {
  console.log(`\n${drift.length} value(s) now differ from the supplied SEO sheet:`);
  for (const [what, was, now] of drift) {
    console.log(`  ${what}`);
    console.log(`    sheet: ${was}`);
    console.log(`    live:  ${now}`);
  }
  console.log("\nThat is expected once the SEO specialist has edited them.");
}
