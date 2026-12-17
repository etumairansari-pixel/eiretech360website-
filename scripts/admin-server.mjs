/**
 * The content admin.
 *
 * Serves the editor UI from admin/ and a small API over the files in content/.
 * Saves are drafts; only Publish writes the canonical content files and runs a
 * production build.
 *
 * Runs on localhost only. It writes to the working tree, so it is a local tool,
 * not something to expose.
 *
 * Start with: npm run admin
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { iconCatalog } from "./icon-catalog.mjs";
import {
  COOKIE,
  createSession,
  destroySession,
  isValidSession,
  loginLockRemaining,
  readCookie,
  readPasswordHash,
  recordLoginFailure,
  recordLoginSuccess,
  verifyPassword,
} from "./admin-auth.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentDir = path.join(rootDir, "content");
const pagesDir = path.join(contentDir, "pages");
const draftFile = path.join(rootDir, ".admin-draft.json");
const blogFile = path.join(contentDir, "blog.json");
// Served by the site's dev server from public/, and copied into every build.
const uploadsDir = path.join(rootDir, "public/uploads");

const PORT = Number(process.env.ADMIN_PORT ?? 5174);
const SITE_URL = process.env.SITE_DEV_URL ?? "http://localhost:8080";

const passwordHash = readPasswordHash();

if (!passwordHash) {
  console.error("\n  No admin password is set.\n");
  console.error("  Set one first:  npm run admin:password\n");
  console.error("  It is stored as a hash in .env.local, which git ignores.\n");
  process.exit(1);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");

/** Reads an admin-only setting without loading any VITE client environment. */
function envValue(name) {
  if (process.env[name]) return process.env[name].trim();
  const envFile = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envFile)) return "";
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`).exec(line);
    if (match) return match[1].replace(/^["']|["']$/g, "");
  }
  return "";
}

async function supabaseAdminRequest(method, restPath, body) {
  const url = envValue("VITE_SUPABASE_URL");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    const error = new Error(
      "Contest entries are not configured. Add VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local, then restart npm run admin.",
    );
    error.statusCode = 503;
    throw error;
  }

  // New Supabase `sb_secret_…` keys are opaque API keys, not JWTs. Sending
  // one as a Bearer token makes the gateway reject it. Legacy service-role
  // JWTs still require the Authorization header.
  const headers = {
    apikey: key,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;

  const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/${restPath}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message ?? "Supabase could not complete that request.");
    error.statusCode = 502;
    throw error;
  }
  return payload;
}

function readDraft() {
  try {
    return readJson(draftFile);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------
   Reading
------------------------------------------------------------------ */

function loadContent() {
  const site = readJson(path.join(contentDir, "site.json"));

  const base = {
    site,
    pages: Object.fromEntries(
      site.routes.map((route) => [route.key, readJson(path.join(pagesDir, route.key + ".json"))]),
    ),
    services: readJson(path.join(contentDir, "services.json")),
    platforms: readJson(path.join(contentDir, "platforms.json")),
    testimonials: readJson(path.join(contentDir, "testimonials.json")),
    projects: readJson(path.join(contentDir, "projects.json")),
    blog: fs.existsSync(blogFile) ? readJson(blogFile) : [],
  };

  return base;
}

/** The images an editor can pick for a service card. */
function imageCatalog() {
  const dir = path.join(rootDir, "src/assets");
  return fs
    .readdirSync(dir)
    .filter((file) => /^(svc|project)-.*\.jpg$/.test(file))
    .map((file) => file.replace(/\.jpg$/, ""))
    .sort();
}

/* ------------------------------------------------------------------
   Validation

   The site imports these files directly, so a bad save would break the build
   rather than show an error in the UI. Everything is checked before a byte is
   written, and the response says exactly which field is wrong.
------------------------------------------------------------------ */

function validate(next) {
  const errors = [];

  const require = (value, where) => {
    if (typeof value !== "string" || value.trim() === "") errors.push(`${where} cannot be empty`);
  };

  if (!next.site || !Array.isArray(next.site.routes)) {
    return ["site.routes is missing"];
  }

  require(next.site.site?.url, "Site URL");
  require(next.site.site?.name, "Site name");

  if (next.site.site?.url && !/^https?:\/\/[^\s/]+/.test(next.site.site.url)) {
    errors.push("Site URL must start with http:// or https://");
  }
  if (next.site.contact?.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(next.site.contact.email)) {
    errors.push("Contact email is not a valid address");
  }

  const promotion = next.site.promotion;
  if (promotion !== undefined && (promotion === null || typeof promotion !== "object")) {
    errors.push("Homepage poster settings are invalid");
  } else if (promotion?.enabled && !String(promotion.desktopImage ?? "").trim()) {
    errors.push("Homepage poster: upload a desktop poster before turning it on");
  }

  const contestCampaign = next.site.contestCampaign;
  if (contestCampaign !== undefined && (contestCampaign === null || typeof contestCampaign !== "object")) {
    errors.push("Contest campaign settings are invalid");
  } else if (contestCampaign && typeof contestCampaign.enabled !== "boolean") {
    errors.push("Contest campaign: public visibility must be on or off");
  }

  const seenSlug = new Map();
  const seenKey = new Set();

  for (const route of next.site.routes) {
    require(route.key, "A page key");
    require(route.navLabel, `${route.key}: navigation label`);
    require(route.footerLabel, `${route.key}: footer label`);

    if (seenKey.has(route.key)) errors.push(`Two pages share the key "${route.key}"`);
    seenKey.add(route.key);

    // The home page is the only one allowed an empty slug.
    if (route.slug === "") {
      if (route.key !== "home")
        errors.push(`${route.key}: only the home page may have an empty slug`);
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(route.slug)) {
      errors.push(
        `${route.key}: the slug "${route.slug}" must be lower-case letters, numbers and single hyphens`,
      );
    }

    if (seenSlug.has(route.slug)) {
      errors.push(
        `"${route.slug || "/"}" is used by both ${seenSlug.get(route.slug)} and ${route.key}`,
      );
    }
    seenSlug.set(route.slug, route.key);

    const page = next.pages?.[route.key];
    if (!page) {
      errors.push(`${route.key}: page content is missing`);
      continue;
    }

    require(page.seo?.title, `${route.key}: meta title`);
    require(page.seo?.description, `${route.key}: meta description`);

    if (page.seo?.canonical && !/^https?:\/\//.test(page.seo.canonical)) {
      errors.push(`${route.key}: canonical URL must start with http:// or https://`);
    }

    if (route.key === "home") {
      if (!Array.isArray(page.hero?.headline) || page.hero.headline.length === 0) {
        errors.push("home: the headline needs at least one line");
      }
    } else {
      require(page.hero?.title, `${route.key}: page heading`);
    }
  }

  const interns = next.pages?.volunteer?.interns;
  if (interns !== undefined) {
    if (!interns || typeof interns !== "object") {
      errors.push("volunteer: intern showcase is invalid");
    } else {
      require(interns.title, "volunteer: intern section heading");
      if (!Array.isArray(interns.profiles)) {
        errors.push("volunteer: intern profiles must be a list");
      } else {
        interns.profiles.forEach((profile, index) => {
          const name = `Intern profile ${index + 1}`;
          require(profile?.name, `${name}: full name`);
          require(profile?.role, `${name}: internship role`);
          const linkedin = String(profile?.linkedin ?? "").trim();
          if (linkedin && !/^https?:\/\//i.test(linkedin)) {
            errors.push(`${name}: LinkedIn URL must start with http:// or https://`);
          }
        });
      }
    }
  }

  if (!seenKey.has("home")) errors.push("The home page cannot be removed");
  if (!seenKey.has("contact")) errors.push("The contact page cannot be removed");

  for (const [list, label] of [
    [next.services, "services"],
    [next.platforms, "platforms"],
    [next.testimonials, "testimonials"],
    [next.projects, "projects"],
  ]) {
    if (!Array.isArray(list)) errors.push(`${label} must be a list`);
  }

  const serviceSlugs = new Set();
  for (const service of next.services ?? []) {
    require(service.title, "A service title");
    const slug = String(service.slug ?? "").trim();
    if (!slug) continue;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.push(
        `${service.title || "A service"}: the page address "${slug}" must be lower-case letters, numbers and single hyphens`,
      );
    } else if (serviceSlugs.has(slug)) {
      errors.push(`The page address "${slug}" is used by more than one service`);
    }
    serviceSlugs.add(slug);
  }
  for (const group of next.platforms ?? []) require(group.title, "A platform group title");
  const serviceAddresses = new Set((next.services ?? []).map((s) => String(s.slug ?? "").trim()));
  // A bullet point page that names nothing would render as a link to nowhere.
  for (const service of next.services ?? []) {
    const pages = service.pointPages;
    if (!Array.isArray(pages)) continue;
    if (pages.length > (service.points?.length ?? 0)) {
      errors.push(
        `${service.title || "A service"}: there are more bullet point pages than bullet points`,
      );
    }
    for (const page of pages) {
      const target = String(page ?? "").trim();
      if (target && !serviceAddresses.has(target)) {
        errors.push(`${service.title || "A service"}: "${target}" is not a service page address`);
      }
    }
  }
  for (const project of next.projects ?? []) {
    require(project.title, "A project name");
    const service = String(project.service ?? "").trim();
    if (!serviceAddresses.has(service)) {
      errors.push(`${project.title || "A project"}: "${service}" is not a service page address`);
    }
  }
  for (const quote of next.testimonials ?? []) {
    require(quote.name, "A testimonial name");
    require(quote.quote, `${quote.name || "A testimonial"}: the quote`);
  }

  errors.push(...validateBlog(next.blog));

  // Unresolvable link targets would render as a link to nowhere.
  const keys = new Set(next.site.routes.map((r) => r.key));
  const checkLink = (value, where) => {
    if (!value) return;
    if (/^(https?:)?\/\//.test(value)) return;
    if (!keys.has(value)) errors.push(`${where}: "${value}" is not a page key or a URL`);
  };

  for (const route of next.site.routes) {
    const page = next.pages?.[route.key];
    if (!page) continue;
    checkLink(page.cta?.buttonTo, `${route.key}: call-to-action link`);
    checkLink(page.hero?.primaryTo, `${route.key}: primary button link`);
    checkLink(page.hero?.secondaryTo, `${route.key}: secondary button link`);
  }

  if (promotion?.link) checkLink(promotion.link, "Homepage poster link");

  return errors;
}

/**
 * The blog articles. Mirrored in admin/server/api.php; both ends have to agree.
 * Drafts only need a title and an address, since they are never built.
 */
function validateBlog(blog) {
  if (blog === undefined) return [];
  if (!Array.isArray(blog)) return ["blog must be a list"];

  const errors = [];
  const seen = new Set();

  for (const post of blog) {
    const name = String(post?.title ?? "").trim() || "An article";
    if (!String(post?.title ?? "").trim()) errors.push("An article has no title");

    const slug = String(post?.slug ?? "");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.push(
        `${name}: the page address "${slug}" must be lower-case letters, numbers and single hyphens`,
      );
    } else if (seen.has(slug)) {
      errors.push(`The page address "${slug}" is used by more than one article`);
    }
    seen.add(slug);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(post?.date ?? ""))) {
      errors.push(`${name}: the publication date must be set`);
    }
    if (typeof post?.body !== "string") errors.push(`${name}: the article text is missing`);

    if (!post?.draft) {
      if (
        !String(post?.body ?? "")
          .replace(/<[^>]*>/g, "")
          .trim()
      ) {
        errors.push(`${name}: a published article needs some text`);
      }
      if (post?.cover && !String(post?.coverAlt ?? "").trim()) {
        errors.push(`${name}: the cover image needs alt text`);
      }
    }
  }

  return errors;
}

/* ------------------------------------------------------------------
   Image uploads
------------------------------------------------------------------ */

const UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * Stores an uploaded blog image or homepage poster and returns its URL.
 *
 * Posters live separately from editorial media so the live admin can include
 * exactly the currently selected desktop and mobile files in its Git commit.
 */
async function storeUpload({ name, type, data, target }) {
  if (!UPLOAD_TYPES.has(type)) throw new Error("Use a JPG, PNG, WebP or GIF image.");
  if (!["blog", "poster"].includes(target)) {
    throw new Error("Choose a valid image upload destination.");
  }
  if (typeof data !== "string" || !data) throw new Error("The upload was empty.");

  const input = Buffer.from(data, "base64");
  if (input.length > 8 * 1024 * 1024) throw new Error("That image is larger than 8 MB.");

  const { default: sharp } = await import("sharp");
  const image = sharp(input, { animated: type === "image/gif" });
  // Fails on anything that is not really an image, whatever its type claimed.
  const meta = await image.metadata().catch(() => ({}));
  if (!meta.width || !meta.height) throw new Error("That file is not a readable image.");

  const stem =
    String(name ?? "image")
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "image";
  const suffix = (await import("node:crypto")).randomBytes(3).toString("hex");

  const folder = target === "poster" ? "posters" : "blog";
  const dir = path.join(uploadsDir, folder);
  fs.mkdirSync(dir, { recursive: true });

  let file;
  if (type === "image/gif") {
    file = `${stem}-${suffix}.gif`;
    fs.writeFileSync(path.join(dir, file), input);
  } else {
    file = `${stem}-${suffix}.webp`;
    await image
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(path.join(dir, file));
  }

  return `/uploads/${folder}/${file}`;
}

/** Serves public/uploads/ so images show in the editor, which runs on its own port. */
function serveUpload(pathname, res) {
  const relative = decodeURIComponent(pathname.slice("/uploads/".length));
  const file = path.resolve(uploadsDir, relative);
  if (
    !file.startsWith(uploadsDir + path.sep) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  const types = {
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
  };
  res.writeHead(200, {
    "Content-Type": types[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });
  fs.createReadStream(file).pipe(res);
}

/* ------------------------------------------------------------------
   Writing
------------------------------------------------------------------ */

function saveDraft(next) {
  const errors = validate(next);
  if (errors.length) return { ok: false, errors };

  const tmp = draftFile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n");
  fs.renameSync(tmp, draftFile);

  return { ok: true, draft: true };
}

function publishContent(next) {
  const errors = validate(next);
  if (errors.length) return { ok: false, errors };

  // Write canonical files only at publish time, so Save never creates a git
  // change and a draft survives refreshes without changing the public site.
  const atomic = (file, value) => {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
    fs.renameSync(tmp, file);
  };

  atomic(path.join(contentDir, "site.json"), next.site);
  for (const route of next.site.routes) {
    atomic(path.join(pagesDir, route.key + ".json"), next.pages[route.key]);
  }
  atomic(path.join(contentDir, "services.json"), next.services);
  atomic(path.join(contentDir, "platforms.json"), next.platforms);
  atomic(path.join(contentDir, "testimonials.json"), next.testimonials);
  atomic(path.join(contentDir, "projects.json"), next.projects);
  if (Array.isArray(next.blog)) atomic(blogFile, next.blog);

  // Any page file left behind by a removed page would still be imported by a
  // route that no longer exists, so clear it out.
  const keep = new Set(next.site.routes.map((r) => r.key + ".json"));
  for (const file of fs.readdirSync(pagesDir)) {
    if (file.endsWith(".json") && !keep.has(file)) {
      fs.rmSync(path.join(pagesDir, file));
    }
  }

  try {
    fs.rmSync(draftFile);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  return { ok: true };
}

/* ------------------------------------------------------------------
   Server
------------------------------------------------------------------ */

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

/**
 * @param {number} limit Content is text, so anything over 5 MB is a mistake or
 *   an attack; image uploads raise it to fit an 8 MB file as base64.
 */
function readBody(req, limit = 5_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

/** Runs the production build and returns its output. */
function runBuild() {
  return new Promise((resolve) => {
    const child = spawn("npm", ["run", "build"], {
      cwd: rootDir,
      shell: true,
      env: { ...process.env, FORCE_COLOR: "0" },
    });

    let output = "";
    child.stdout.on("data", (d) => (output += d.toString()));
    child.stderr.on("data", (d) => (output += d.toString()));
    child.on("close", (code) => resolve({ ok: code === 0, code, output: output.slice(-20000) }));
  });
}

const vite = await createViteServer({
  root: path.join(rootDir, "admin"),
  configFile: path.join(rootDir, "admin/vite.config.ts"),
  server: {
    middlewareMode: true,
    // Derived from ADMIN_PORT so a second instance does not collide with the
    // first one's hot-reload socket.
    hmr: { port: PORT + 19504 },
  },
  appType: "spa",
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const token = readCookie(req.headers.cookie, COOKIE);

  try {
    if (url.pathname === "/api/session" && req.method === "GET") {
      json(res, 200, { signedIn: isValidSession(token) });
      return;
    }

    if (url.pathname === "/api/login" && req.method === "POST") {
      const wait = loginLockRemaining();
      if (wait > 0) {
        json(res, 429, {
          ok: false,
          error: `Too many attempts. Try again in ${Math.ceil(wait / 1000)}s.`,
        });
        return;
      }

      const { password } = await readBody(req);

      if (typeof password !== "string" || !verifyPassword(password, passwordHash)) {
        recordLoginFailure();
        console.log(`  failed sign-in  ${new Date().toLocaleTimeString()}`);
        json(res, 401, { ok: false, error: "That password is not right." });
        return;
      }

      recordLoginSuccess();
      const session = createSession();

      res.setHeader(
        "Set-Cookie",
        // Path-scoped, not readable from JavaScript, and not sent on requests
        // another site initiates.
        `${COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`,
      );
      json(res, 200, { ok: true });
      return;
    }

    if (url.pathname === "/api/logout" && req.method === "POST") {
      destroySession(token);
      res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
      json(res, 200, { ok: true });
      return;
    }

    // Everything else under /api needs a session. The editor's own files are
    // still served — they hold no content, and gating them would mean fighting
    // Vite's module and hot-reload requests for nothing.
    if (url.pathname.startsWith("/api/") && !isValidSession(token)) {
      json(res, 401, { ok: false, error: "Sign in first." });
      return;
    }

    if (url.pathname === "/api/content" && req.method === "GET") {
      json(res, 200, {
        ...loadContent(),
        catalog: {
          icons: iconCatalog.map(({ name, label }) => ({ name, label })),
          images: imageCatalog(),
        },
        siteUrl: SITE_URL,
      });
      return;
    }

    if (url.pathname === "/api/content" && req.method === "PUT") {
      const next = await readBody(req);
      const result = saveDraft(next);
      json(res, result.ok ? 200 : 422, result);
      if (result.ok) {
        console.log(`  draft saved  ${new Date().toLocaleTimeString()}`);
      }
      return;
    }

    if (url.pathname === "/api/commit" && req.method === "POST") {
      const next = await readBody(req);
      const result = publishContent(next);
      if (!result.ok) {
        json(res, 422, { ok: false, code: 422, output: result.errors.join("\n") });
        return;
      }
      console.log("  running npm run build...");
      const build = await runBuild();
      console.log(build.ok ? "  publish ok" : "  build failed");
      json(res, 200, build);
      return;
    }

    if (url.pathname === "/api/upload" && req.method === "POST") {
      try {
        const upload = await readBody(req, 12_000_000);
        const imageUrl = await storeUpload(upload);
        console.log(`  image uploaded  ${imageUrl}`);
        json(res, 200, { ok: true, url: imageUrl });
      } catch (error) {
        json(res, 422, { ok: false, error: String(error.message ?? error) });
      }
      return;
    }

    if (url.pathname === "/api/inquiries" && req.method === "GET") {
      const inquiries = await supabaseAdminRequest(
        "GET",
        "contact_submissions?select=id,full_name,email,phone,company,service,message,status,created_at&order=created_at.desc&limit=100",
      );
      json(res, 200, { inquiries: Array.isArray(inquiries) ? inquiries : [] });
      return;
    }

    if (url.pathname === "/api/contest-entries" && req.method === "GET") {
      const entries = await supabaseAdminRequest(
        "GET",
        "contest_entries?select=id,business_name,contact_name,email,website,category,reel_url,platform,thumbnail_url,age_restricted,status,vote_count,created_at,approved_at&order=created_at.desc,id.desc&limit=500",
      );
      json(res, 200, { entries: Array.isArray(entries) ? entries : [] });
      return;
    }

    if (url.pathname === "/api/contest-entry-preview" && req.method === "POST") {
      const { id, restricted, cover } = await readBody(req);
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) ||
          typeof restricted !== "boolean" || typeof cover !== "string" || cover.length > 500 ||
          (cover && (!URL.canParse(cover) || !cover.startsWith("https://")))) {
        json(res, 422, { error: "Choose a valid entry and use an HTTPS cover URL or leave it empty." });
        return;
      }
      await supabaseAdminRequest("PATCH", `contest_entries?id=eq.${id}`, {
        thumbnail_url: cover || null, age_restricted: restricted, updated_at: new Date().toISOString(),
      });
      json(res, 200, { ok: true });
      return;
    }

    if (url.pathname === "/api/contest-entry-status" && req.method === "POST") {
      const { id, status } = await readBody(req);
      if (
        typeof id !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(id) ||
        !["pending", "approved", "rejected"].includes(status)
      ) {
        json(res, 422, { ok: false, error: "Choose a valid entry and status." });
        return;
      }
      const update = {
        status,
        approved_at: status === "approved" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      };
      await supabaseAdminRequest(
        "PATCH",
        `contest_entries?id=eq.${encodeURIComponent(id)}`,
        update,
      );
      json(res, 200, { ok: true });
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      json(res, 404, { error: "unknown endpoint" });
      return;
    }

    if (url.pathname.startsWith("/uploads/") && req.method === "GET") {
      serveUpload(url.pathname, res);
      return;
    }
  } catch (error) {
    json(res, error.statusCode ?? 400, {
      ok: false,
      error: String(error.message ?? error),
      errors: [String(error.message ?? error)],
    });
    return;
  }

  vite.middlewares(req, res);
});

/**
 * A port left behind by an earlier run is the usual way this fails, and the
 * raw EADDRINUSE stack says nothing about what to do next.
 */
server.on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;

  console.error(`\n  Port ${PORT} is already in use.\n`);
  console.error("  The editor is probably still running from an earlier terminal.");
  console.error(`  Open http://localhost:${PORT} — if that is it, use that window.\n`);
  console.error("  Otherwise close it and try again, or pick another port:");
  console.error(`      ADMIN_PORT=${PORT + 1} npm run admin\n`);
  process.exit(1);
});

// Vite's hot-reload socket picks its own port and collides the same way; move
// it with the server so a second instance on ADMIN_PORT does not fight the first.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  Eire Tech content admin\n`);
  console.log(`  Editor    http://localhost:${PORT}   (password required)`);
  console.log(`  Preview   ${SITE_URL}   (run \`npm run dev\` in another terminal)`);
  console.log(`  Content   ${path.relative(process.cwd(), contentDir)}`);
  console.log(`\n  Change the password with: npm run admin:password\n`);
});
