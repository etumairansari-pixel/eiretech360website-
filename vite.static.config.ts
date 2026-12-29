import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { mountReelPreview } from "./src/lib/reel-preview.ts";
import { castBrowserVote } from "./src/lib/browser-vote.ts";
import { emailVoting } from "./src/lib/voting-mode.ts";
import { platformForReelUrl } from "./supabase/functions/_shared/reel-platform.ts";
import { contestClosed, resultMeta, winner } from "./supabase/functions/_shared/contest-result.ts";
import {
  applyContent,
  blogDraftsPlugin,
  readContent,
  staticRoutes,
} from "./scripts/content-html.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const staticEnv = loadEnv("production", rootDir, "VITE_");

// Replace only inner pages' fallback; keep the selected commit's homepage intact.
const STATIC_SHELL =
  /<div id="shell" class="shell-fallback"[^>]*>[\s\S]*?(?=\s*(?:<script type="module"|<\/body>))/;

/**
 * The contact page must stay responsive even if the application bundle is
 * delayed or a browser extension interferes with a large React startup. Its
 * rendered HTML is complete on its own, so ship it without the application
 * runtime and keep only this small submit handler.
 */
const CONTACT_FORM_SCRIPT = `<script>
(() => {
  // Contact is delivered without the React bundle, so preserve the shared
  // light/dark preference with a tiny native handler.
  const themeToggle = document.querySelector(".dm-theme-toggle");
  const themeKey = "eiretech-theme";
  const applyTheme = (theme) => {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = theme;
    if (themeToggle) {
      const next = isDark ? "light" : "dark";
      themeToggle.setAttribute("aria-label", "Switch to " + next + " mode");
      themeToggle.setAttribute("title", "Switch to " + next + " mode");
    }
  };
  if (themeToggle) {
    applyTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    themeToggle.addEventListener("click", () => {
      const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem(themeKey, next); } catch (_) {}
    });
  }

  const form = document.getElementById("contact-form");
  if (!form) return;

  const status = form.querySelector('[role="status"]');
  const button = form.querySelector('button[type="submit"]');
  const endpoint = "https://ovmwpsuwauoowalfwzlf.supabase.co/functions/v1/submit-contact";
  const key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im92bXdwc3V3YXVvb3dhbGZ3emxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2OTUwMjcsImV4cCI6MjA5OTI3MTAyN30.BE7xGHSoUTG7oN5Ceb4yYwRNcSr5sh31Gpys7wDcG8A";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || button?.disabled) return;

    const fields = new FormData(form);
    const details = [
      ["Business goal", "goal"],
      ["Target market", "market"],
      ["Current website", "website"],
      ["Timeline", "timeline"],
      ["Budget", "budget"],
    ].map(([label, name]) => {
      const value = String(fields.get(name) || "").trim();
      return value ? label + ": " + value : "";
    }).filter(Boolean);
    const payload = {
      fullName: String(fields.get("fullName") || ""),
      email: String(fields.get("email") || ""),
      phone: String(fields.get("phone") || ""),
      company: String(fields.get("company") || ""),
      service: String(fields.get("service") || ""),
      message: details.concat(["", "Project details:", String(fields.get("message") || "").trim()]).join("\\n").slice(0, 5000),
    };

    if (button) button.disabled = true;
    if (status) status.className = "";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Contact submission failed");
      form.reset();
      if (status) {
        status.className = "dm-contact-status success";
        status.textContent = "Thanks — your message has been received. We will be in touch shortly.";
      }
    } catch {
      if (status) {
        status.className = "dm-contact-status error";
        status.textContent = "We could not send your message. Please try again or email us directly.";
      }
    } finally {
      if (button) button.disabled = false;
    }
  });
})();
</script>`;

function makeContactStandalone(html: string) {
  return html
    .replace(/\s*<link\s+rel="modulepreload"[^>]*>/g, "")
    .replace(/\s*<script\s+type="module"[^>]*><\/script>/g, "")
    .replace(/\s*<div id="root"><\/div>/, "")
    .replace("</body>", `${CONTACT_FORM_SCRIPT}</body>`);
}

// The contest form is deliberately shipped the same way as Contact: its
// rendered HTML is usable immediately and a tiny native handler posts the
// form. This avoids waiting for the full React application to take over a QR
// visitor's page before they can enter a reel.
const CONTEST_THEME_SCRIPT = `<script>
(() => {
  const button = document.querySelector('.dm-theme-toggle');
  const apply = (dark) => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    if (button) {
      const label = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      button.setAttribute('aria-pressed', String(dark));
      button.innerHTML = dark
        ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg>'
        : '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/></svg>';
    }
  };
  let saved;
  try { saved = localStorage.getItem('eiretech-theme'); } catch (_) {}
  apply(saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches);
  button?.addEventListener('click', () => {
    const dark = !document.documentElement.classList.contains('dark');
    apply(dark);
    try { localStorage.setItem('eiretech-theme', dark ? 'dark' : 'light'); } catch (_) {}
  });
})();
</script>`;

const CONTEST_FORM_SCRIPT = `<script>
(() => {
  const form = document.getElementById("contest-form");
  if (!form) return;

  const status = form.querySelector('[role="status"]');
  const button = form.querySelector('button[type="submit"]');
  const endpoint = ${JSON.stringify(
    `${(staticEnv.VITE_SUPABASE_URL ?? "").replace(/\/$/, "")}/functions/v1/submit-contest-entry`,
  )};
  const key = ${JSON.stringify(staticEnv.VITE_SUPABASE_PUBLISHABLE_KEY ?? "")};

  const platformFor = ${platformForReelUrl.toString()};

  const show = (kind, message) => {
    if (!status) return;
    status.className = "dm-contact-status " + kind;
    status.textContent = message;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || button?.disabled) return;

    const fields = new FormData(form);
    const reelUrl = String(fields.get("reelUrl") || "").trim();
    if (!platformFor(reelUrl)) {
      show("error", "Please use a public YouTube, Instagram, TikTok or Facebook reel link.");
      return;
    }
    if (!endpoint || !key) {
      show("error", "The contest submission service is not active yet. Please try again shortly.");
      return;
    }

    const payload = {
      businessName: String(fields.get("businessName") || "").trim(),
      contactName: String(fields.get("contactName") || "").trim(),
      email: String(fields.get("email") || "").trim(),
      website: String(fields.get("website") || "").trim(),
      category: String(fields.get("category") || "").trim(),
      reelUrl,
    };

    if (button) button.disabled = true;
    if (status) status.className = "";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "We could not submit your reel. Please try again shortly.");
      form.reset();
      show("success", "Reel received. Our team will review it before it appears in the Voting Zone.");
    } catch (error) {
      show("error", error instanceof Error ? error.message : "We could not submit your reel. Please try again shortly.");
    } finally {
      if (button) button.disabled = false;
    }
  });
})();
</script>`;

function makeContestStandalone(html: string) {
  return html
    .replace('<div id="shell" style="overflow-y:auto;background:var(--bg,#fff)">', '<div id="shell" style="position:relative;inset:auto;z-index:auto;overflow:visible;background:var(--bg,#fff)">')
    .replace(/\s*<link\s+rel="modulepreload"[^>]*>/g, "")
    .replace(/\s*<script\s+type="module"[^>]*><\/script>/g, "")
    .replace(/\s*<div id="root"><\/div>/, "")
    .replace("</body>", `${CONTEST_THEME_SCRIPT}${contestClosed ? "" : CONTEST_FORM_SCRIPT}</body>`);
}

// Emit just the active voting flow on the standalone production page.
const BROWSER_VOTE_ACTION = `
  const castVote = ${castBrowserVote.toString()};
  window.__eiretechOpenVote = async (entryId) => {
    if (voting || loading) return;
    const entry = entries.find(item => item.id === entryId);
    const buttons = Array.from(list.querySelectorAll('[data-vote-entry]'));
    const button = buttons.find(item => item.dataset.voteEntry === entryId);
    if (!entry || !button) return;
    voting = true;
    list.querySelector('.contest-vote-notice')?.remove();
    const notice = document.createElement('p');
    notice.className = 'contest-vote-notice';
    notice.setAttribute('role', 'status');
    button.parentElement.after(notice);
    const label = button.textContent;
    button.textContent = 'Voting…';
    buttons.forEach(item => item.disabled = true);
    syncPaging();
    try {
      const count = await castVote(entryId, { base, key });
      entry.vote_count = count;
      button.closest('article').querySelector('[data-vote-count]').textContent = String(count);
      notice.dataset.success = 'true';
      notice.textContent = 'Thank you! Your vote has been recorded.';
    } catch (error) {
      notice.dataset.success = 'false';
      notice.textContent = error?.name === 'TimeoutError' || error instanceof TypeError
        ? 'Could not confirm your vote. Check your connection and try again.'
        : error.message || 'Please try again.';
    } finally {
      voting = false;
      buttons.forEach(item => item.disabled = false);
      button.textContent = label;
      syncPaging();
      notice.scrollIntoView({ block: 'nearest' });
    }
  };
`;

const VOTING_FORM_SCRIPT = `<script>
(() => {
  const base = ${JSON.stringify((staticEnv.VITE_SUPABASE_URL ?? "").replace(/\/$/, ""))};
  const key = ${JSON.stringify(staticEnv.VITE_SUPABASE_PUBLISHABLE_KEY ?? "")};
  const list = document.querySelector("[data-contest-vote-list]");
  const loadingLabel = document.querySelector("[data-contest-loading]");
  if (!list || !base || !key) return;

  const headers = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };
  const request = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const escape = (value) => String(value == null ? "" : value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  const platformLabel = (platform) => ({ youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" }[platform] || "Reel");
  const mountPreview = ${mountReelPreview.toString()};
  let releasePreviews = [];
  const setNotice = (message, kind) => {
    list.innerHTML = '<div class="grid min-h-64 place-items-center rounded-[1.75rem] border border-dashed border-slate-300 bg-white p-8 text-center"><p class="max-w-md text-sm leading-relaxed ' + (kind === "error" ? "text-red-700" : "text-slate-500") + '">' + escape(message) + "</p></div>";
  };
  const hideLoading = () => { if (loadingLabel) loadingLabel.hidden = true; };
  const card = (entry) => {
    return '<article class="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-lg shadow-[#072052]/[.05]">' +
      '<div class="contest-preview"></div>' +
      '<div class="p-5"><div class="flex items-start justify-between gap-3"><div><p class="text-xs font-bold uppercase tracking-[.16em] text-[#156ac4]">' + escape(platformLabel(entry.platform) + (entry.category ? " · " + entry.category : "")) + '</p><h2 class="mt-2 text-xl font-extrabold leading-tight">' + escape(entry.business_name) + '</h2></div><span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">Votes: <span data-vote-count="' + escape(entry.id) + '">' + Number(entry.vote_count || 0) + '</span></span></div>' +
      '<div class="mt-5 flex gap-2"><a href="' + escape(entry.reel_url) + '" target="_blank" rel="noreferrer" class="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700">Watch ↗</a><button type="button" data-vote-entry="' + escape(entry.id) + '" data-vote-name="' + escape(entry.business_name) + '" onclick="window.__eiretechOpenVote(this.dataset.voteEntry,this.dataset.voteName)" class="inline-flex flex-1 items-center justify-center rounded-lg bg-[#156ac4] px-3 py-2.5 text-sm font-bold text-white hover:bg-[#0c4f9a]">Vote</button></div></div></article>';
  };

  let entries = [];
  let page = 0;
  let hasNext = false;
  let loading = false;
  let voting = false;
  const refresh = document.querySelector('[data-contest-refresh]');
  const previous = document.querySelector('[data-contest-prev]');
  const next = document.querySelector('[data-contest-next]');
  const pageLabel = document.querySelector('[data-contest-page]');
  const syncPaging = () => {
    if (previous) previous.disabled = loading || voting || page === 0;
    if (next) next.disabled = loading || voting || !hasNext;
    if (refresh) refresh.disabled = loading || voting;
    if (pageLabel) pageLabel.textContent = 'Page ' + (page + 1);
  };
  const loadEntries = async (targetPage = page) => {
    if (loading || voting) return;
    loading = true;
    releasePreviews.forEach(release => release());
    releasePreviews = [];
    syncPaging();
    setNotice("Loading approved reels…");
    try {
      const response = await request(base + "/rest/v1/contest_voting_entries?select=id,business_name,reel_url,platform,category,thumbnail_url,vote_count,created_at,age_restricted,preview_url&order=created_at.desc,id.desc&limit=25&offset=" + targetPage * 24, { headers });
      if (!response.ok) throw new Error("Voting entries could not be loaded.");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error('Voting entries could not be loaded.');
      entries = rows.slice(0, 24);
      hasNext = rows.length > 24;
      page = targetPage;
      if (!entries.length) {
        hideLoading();
        setNotice("The first approved reels are coming soon. Check back soon or submit your own public reel.");
        return;
      }
      hideLoading();
      list.innerHTML = entries.map(card).join("");
      releasePreviews = Array.from(list.querySelectorAll(".contest-preview"), (holder, index) => {
        const entry = entries[index];
        return mountPreview(holder, entry, platformLabel(entry.platform));
      });
    } catch (error) {
      hideLoading();
      setNotice(error instanceof Error ? error.message : "Voting entries could not be loaded.", "error");
    } finally {
      loading = false;
      syncPaging();
    }
  };

  ${emailVoting ? `
  const closeModal = () => document.querySelector("[data-vote-modal]")?.remove();
  const showModal = (entry) => {
    closeModal();
    let verifiedAccessToken = null;
    const modal = document.createElement("div");
    modal.dataset.voteModal = "true";
    modal.className = "contest-vote-modal fixed inset-0 z-[100] grid place-items-center bg-[#071a40]/70 p-4 backdrop-blur-sm";
    modal.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Verify your vote" class="w-full max-w-md rounded-[1.5rem] bg-white p-6 shadow-2xl"><button type="button" data-close-vote class="float-right text-sm font-bold text-slate-500 hover:text-slate-900">Close</button><div class="clear-both"><p class="text-3xl text-[#156ac4]">✉</p><p class="mt-4 text-xs font-bold uppercase tracking-[.18em] text-[#156ac4]">One vote per email</p><h2 class="mt-2 text-2xl font-extrabold">Vote for ' + escape(entry.business_name) + '</h2><p data-vote-description class="mt-2 text-sm leading-relaxed text-slate-600">Enter your email and we’ll send a 6-digit verification code. No password or profile is needed.</p></div><form data-email-form class="mt-6 grid gap-4"><input required type="email" name="email" placeholder="you@email.com" autocomplete="email" class="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:border-[#156ac4] focus:ring-4 focus:ring-[#156ac4]/10"><button class="rounded-xl bg-[#156ac4] px-4 py-3 font-bold text-white hover:bg-[#0c4f9a]">Send verification code</button></form><p data-vote-error role="alert" class="hidden mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800"></p></div>';
    modal.querySelector('[role="dialog"]').classList.add('contest-vote-panel');
    // Static pages keep #shell above the document while rendering. Mount the
    // dialog inside it; otherwise the modal is created correctly but sits
    // behind that high-z-index shell and looks as if Vote did nothing.
    (document.getElementById("shell") || document.body).appendChild(modal);
    modal.querySelector("[data-close-vote]").addEventListener("click", closeModal);
    modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
    const showError = (message) => { const el = modal.querySelector("[data-vote-error]"); el.textContent = message; el.classList.remove("hidden"); };
    const clearError = () => { const el = modal.querySelector("[data-vote-error]"); el.textContent = ""; el.classList.add("hidden"); };
    modal.querySelector("[data-email-form]").addEventListener("submit", async (event) => {
      event.preventDefault(); clearError();
      const form = event.currentTarget;
      if (form.querySelector('button')?.disabled) return;
      if (!form.reportValidity()) return;
      const email = String(new FormData(form).get("email") || "").trim().toLowerCase();
      const button = form.querySelector("button"); button.disabled = true; button.textContent = "Sending…";
      try {
        const response = await request(base + "/auth/v1/otp", { method: "POST", headers, body: JSON.stringify({ email, create_user: true, email_redirect_to: window.location.origin + "/contest/vote" }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(response.status === 429 ? "Too many code requests. Please wait a minute before trying again." : result.msg || result.message || "Could not send a code.");
        form.outerHTML = '<form data-code-form class="mt-6 grid gap-4"><input required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" name="token" placeholder="6-digit code" autocomplete="one-time-code" class="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xl font-bold tracking-[.35em] outline-none focus:border-[#156ac4] focus:ring-4 focus:ring-[#156ac4]/10"><button type="submit" class="rounded-xl bg-[#64a70b] px-4 py-3 font-bold text-white hover:bg-[#528d09]">Verify and cast my vote</button><button type="button" data-use-other-email class="text-sm font-bold text-[#156ac4]">Use another email</button></form>';
        modal.querySelector("[data-vote-description]").textContent = "Enter the code sent to " + email + ".";
        bindCodeForm(email);
      } catch (error) {
        showError(error instanceof Error ? error.message : "Could not send a code.");
        button.disabled = false; button.textContent = "Send verification code";
      }
    });
    const bindCodeForm = (email) => {
      const form = modal.querySelector("[data-code-form]");
      form.querySelector("[data-use-other-email]").addEventListener("click", () => { closeModal(); showModal(entry); });
      form.addEventListener("submit", async (event) => {
        event.preventDefault(); clearError();
        if (form.querySelector('button[type="submit"]')?.disabled) return;
        if (!form.reportValidity()) return;
        const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = "Confirming…";
        try {
          const token = String(new FormData(form).get("token") || "").replace(/\\D/g, "");
          if (!verifiedAccessToken) {
            const verified = await request(base + "/auth/v1/verify", { method: "POST", headers, body: JSON.stringify({ type: "email", email, token }) });
            const session = await verified.json().catch(() => ({}));
            if (!verified.ok || !session.access_token) throw new Error(session.msg || session.message || "That verification code is not valid. Please try again.");
            verifiedAccessToken = session.access_token;
          }
          const voted = await request(base + "/functions/v1/cast-contest-vote", { method: "POST", headers: { ...headers, Authorization: "Bearer " + verifiedAccessToken }, body: JSON.stringify({ entryId: entry.id }) });
          const result = await voted.json().catch(() => ({}));
          if (!voted.ok || !result.success) throw new Error(result.error || "Your vote could not be recorded. Please try again shortly.");
          const count = document.querySelector('[data-vote-count="' + entry.id + '"]'); if (count) count.textContent = String(result.voteCount);
          closeModal();
        } catch (error) {
          showError(error instanceof Error ? error.message : "Could not record your vote.");
          button.disabled = false; button.textContent = "Verify and cast my vote";
        }
      });
    };
  };

  // Each rendered Vote button calls this native action directly. It is not
  // dependent on React hydration or delegated click timing.
  window.__eiretechOpenVote = (entryId, name) => {
    const entry = entries.find((item) => item.id === entryId) || { id: entryId, business_name: name || "this reel" };
    showModal(entry);
  };
  ` : BROWSER_VOTE_ACTION}

  document.querySelector("[data-contest-refresh]")?.addEventListener("click", (event) => { event.preventDefault(); loadEntries(); });
  previous?.addEventListener('click', () => { if (page > 0) loadEntries(page - 1); });
  next?.addEventListener('click', () => { if (hasNext) loadEntries(page + 1); });
  loadEntries();
})();
</script>`;

function makeVotingStandalone(html: string) {
  return html
    .replace('<div id="shell" style="overflow-y:auto;background:var(--bg,#fff)">', '<div id="shell" style="position:relative;inset:auto;z-index:auto;overflow:visible;background:var(--bg,#fff)">')
    .replace(/\s*<link\s+rel="modulepreload"[^>]*>/g, "")
    .replace(/\s*<script\s+type="module"[^>]*><\/script>/g, "")
    .replace(/\s*<div id="root"><\/div>/, "")
    .replace("</body>", `${CONTEST_THEME_SCRIPT}${contestClosed ? "" : VOTING_FORM_SCRIPT}</body>`);
}

/**
 * Tailwind emits a single ~100 KB stylesheet, and as a plain <link> it is a
 * render-blocking request sitting one round trip behind the document — worth
 * ~300 ms of first paint on a throttled mobile connection. The whole sheet is
 * critical (the app has no above-the-fold subset), so inlining it removes the
 * round trip without changing a single rule.
 *
 * This runs in writeBundle rather than transformIndexHtml because Vite injects
 * the <link> while generating the bundle, after the HTML transform hooks.
 */
function inlineStylesheet(): Plugin {
  return {
    name: "inline-stylesheet",
    apply: "build",
    enforce: "post",
    writeBundle(options, bundle) {
      const outDir = options.dir;
      if (!outDir) return;

      const linked = new Set<string>();

      for (const [fileName, asset] of Object.entries(bundle)) {
        if (!fileName.endsWith(".html") || asset.type !== "asset") continue;

        const htmlPath = path.join(outDir, fileName);
        const html = fs.readFileSync(htmlPath, "utf8");

        const next = html.replace(
          /<link[^>]*rel="stylesheet"[^>]*href="\/([^"]+\.css)"[^>]*>/g,
          (tag, href: string) => {
            const css = bundle[href];
            if (!css || css.type !== "asset") return tag;
            linked.add(href);
            return `<style>${css.source.toString()}</style>`;
          },
        );

        if (next !== html) fs.writeFileSync(htmlPath, next);
      }

      // Drop the now-unreferenced stylesheets so the deploy has no dead weight.
      for (const href of linked) {
        const cssPath = path.join(outDir, href);
        if (fs.existsSync(cssPath)) fs.rmSync(cssPath);
      }
    },
  };
}

/**
 * The inner pages, read from content/site.json so the admin panel owns their
 * slugs and metadata. Home is excluded; every inner page, including contact, uses the React layout.
 */
const contentForStaticRoutes = readContent();
// Contest pages are application-driven rather than content-admin pages, but
// still need their own static document so a QR visitor does not first receive
// the home page shell while JavaScript starts.
const resultOverrides = contestClosed ? { ...resultMeta, h1: `${winner.name} Wins ${winner.prize}!` } : {};
const contestRouteMeta = [
  {
    key: "contest",
    slug: "contest",
    path: "/contest",
    title: "Brand Reel Challenge | EireTech360",
    description: "Submit your business reel to the EireTech360 Brand Reel Challenge.",
    robots: "noindex, nofollow",
    url: `${contentForStaticRoutes.site.url.replace(/\/$/, "")}/contest`,
    ogImage: `${contentForStaticRoutes.site.url.replace(/\/$/, "")}${contentForStaticRoutes.site.ogImage}`,
    h1: "Show your brand. Own the moment.",
    ...resultOverrides,
  },
  {
    key: "contest-vote",
    slug: "contest/vote",
    path: "/contest/vote",
    title: "Voting Zone | EireTech360 Brand Reel Challenge",
    description: "Explore approved business reels and vote for your favourite.",
    robots: "noindex, nofollow",
    url: `${contentForStaticRoutes.site.url.replace(/\/$/, "")}/contest/vote`,
    ogImage: `${contentForStaticRoutes.site.url.replace(/\/$/, "")}${contentForStaticRoutes.site.ogImage}`,
    h1: "The Voting Zone.",
    ...resultOverrides,
  },
];
const staticRouteMeta = [...staticRoutes(contentForStaticRoutes), ...contestRouteMeta];

/**
 * Substitutes content/site.json into the two hand-written documents.
 *
 * transformIndexHtml runs for every HTML entry, in build and in dev, so the
 * tokens never reach a browser.
 */
function fillDocuments(): Plugin {
  return {
    name: "fill-documents",
    enforce: "pre",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const which = ctx.path.includes("contact") ? "contact" : "home";
        return applyContent(html, which);
      },
    },
  };
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function withRouteMeta(html: string, route: (typeof staticRouteMeta)[number]) {
  const title = escapeHtmlAttribute(route.title);
  const description = escapeHtmlAttribute(route.description);
  const url = escapeHtmlAttribute(route.url);
  const ogImage = escapeHtmlAttribute(route.ogImage);
  const robots = escapeHtmlAttribute(route.robots);

  return html
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${description}" />`,
    )
    .replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/>/,
      `<meta name="robots" content="${robots}" />`,
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${url}" />`,
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${title}" />`,
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${description}" />`,
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${url}" />`,
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:image" content="${ogImage}" />`,
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:image" content="${ogImage}" />`,
    );
}

/**
 * The hero poster preload belongs to the homepage. Every other route now
 * prerenders its own content, so keeping it would spend a high-priority
 * request on an image that page never renders.
 */
function stripHeroPreload(html: string) {
  return html.replace(
    /\n\s*<!-- WebP saves[\s\S]*?-->(?:\s*<link\s+rel="preload"\s+as="image"[\s\S]*?\/>)+/,
    "",
  );
}

/**
 * Rewrites the files that describe the site's URLs — .htaccess, robots.txt and
 * sitemap.xml — from content/site.json.
 *
 * These live in public/ and are copied verbatim, so renaming a page in the
 * admin panel would otherwise leave Apache rewriting the old slug and the
 * sitemap advertising a URL that no longer exists.
 */
function generateRoutingFiles(): Plugin {
  return {
    name: "generate-routing-files",
    apply: "build",
    enforce: "post",
    writeBundle(options) {
      const outDir = options.dir;
      if (!outDir) return;

      const content = readContent();
      const base = content.site.url.replace(/\/$/, "");
      const slugs = staticRouteMeta.map((route) => route.slug);

      const htaccess = path.join(outDir, ".htaccess");
      if (fs.existsSync(htaccess)) {
        fs.writeFileSync(
          htaccess,
          fs.readFileSync(htaccess, "utf8").replace(/%%ROUTE_SLUGS%%/g, slugs.join("|")),
        );
      }

      const robots = path.join(outDir, "robots.txt");
      if (fs.existsSync(robots)) {
        fs.writeFileSync(robots, fs.readFileSync(robots, "utf8").replace(/%%SITE_URL%%/g, base));
      }

      // Priorities follow the order the pages are listed in: the first page is
      // the most important, and the rest step down without going below 0.5.
      const today = new Date().toISOString().slice(0, 10);
      const urls = content.routes
        .filter((route) => !/noindex/i.test(content.pages[route.key]?.seo?.robots ?? ""))
        .map((route, index) => {
          const loc =
            route.slug === ""
              ? `${base}/`
              : route.key === "contact"
                ? `${base}/${route.slug}/`
                : `${base}/${route.slug}`;
          const priority = index === 0 ? "1.0" : Math.max(0.5, 0.9 - (index - 1) * 0.1).toFixed(1);

          return [
            "  <url>",
            `    <loc>${loc}</loc>`,
            `    <lastmod>${today}</lastmod>`,
            `    <changefreq>${index === 0 ? "weekly" : "monthly"}</changefreq>`,
            `    <priority>${priority}</priority>`,
            "  </url>",
          ].join("\n");
        });

      // Each service page sits just below the services page itself, and each
      // article just below the blog.
      for (const route of staticRouteMeta.filter(
        (r) => r.key.startsWith("service:") || r.key.startsWith("blog:"),
      )) {
        urls.push(
          [
            "  <url>",
            `    <loc>${route.url}</loc>`,
            `    <lastmod>${today}</lastmod>`,
            "    <changefreq>monthly</changefreq>",
            `    <priority>${route.key.startsWith("blog:") ? "0.7" : "0.8"}</priority>`,
            "  </url>",
          ].join("\n"),
        );
      }

      fs.writeFileSync(
        path.join(outDir, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
      );
    },
  };
}

function emitStaticRouteMetaPages(): Plugin {
  return {
    name: "emit-static-route-meta-pages",
    apply: "build",
    enforce: "post",
    writeBundle(options) {
      const outDir = options.dir;
      if (!outDir) return;

      const indexPath = path.join(outDir, "index.html");
      if (!fs.existsSync(indexPath)) return;

      const indexHtml = fs.readFileSync(indexPath, "utf8");
      for (const route of staticRouteMeta) {
        const routeDir = path.join(outDir, route.slug);
        fs.mkdirSync(routeDir, { recursive: true });
        fs.writeFileSync(
          path.join(routeDir, "index.html"),
          stripHeroPreload(withRouteMeta(indexHtml, route)),
        );
      }
    },
  };
}

/**
 * Renders inner routes' real React trees into their static HTML at build time.
 * The homepage keeps f53e14d's lightweight shell and performance settings.
 *
 * Without this, a route page carries the correct <head> over a copy of the
 * homepage body: anything that does not run JS reads "Grow. Automate.
 * Innovate." on /about, and every route paints the homepage hero until React
 * replaces it.
 *
 * The render goes through Vite rather than plain node because the page
 * components import images and video, and only Vite's pipeline resolves those
 * to the hashed URLs the client build emitted. So the entry is built as an SSR
 * bundle first, then imported here.
 *
 * Runs in closeBundle, by which point the per-route HTML files written during
 * writeBundle exist.
 */
/**
 * renderToString has nowhere to put the tags React hoists — <link>, <meta>,
 * <title> — so it emits them at the front of the string. In the browser React
 * puts those in <head>, never in the container, so leaving them inside #root
 * guarantees a hydration mismatch (React error #418).
 *
 * Dropping them costs nothing: they are preload hints for images the
 * prerendered markup already references, so the preload scanner finds those
 * <img> tags in the same document anyway, and React re-issues the hints into
 * <head> as it hydrates.
 */
function stripHoistedTags(markup: string) {
  let out = markup;
  for (;;) {
    const next = out.replace(
      /^\s*(?:<(?:link|meta)\b[^>]*\/?>|<(?:title|style)\b[^>]*>[\s\S]*?<\/(?:title|style)>)/,
      "",
    );
    if (next === out) return out;
    out = next;
  }
}

function prerenderRoutes(): Plugin {
  const routes = staticRouteMeta.map((route) => ({
    url: route.path.replace(/\/$/, ""),
    file: `${route.slug}/index.html`,
  }));

  return {
    name: "prerender-routes",
    apply: "build",
    enforce: "post",
    async closeBundle() {
      const outDir = path.resolve(rootDir, "dist-static");
      if (!fs.existsSync(path.join(outDir, "index.html"))) return;

      const ssrDir = path.resolve(rootDir, "node_modules/.prerender");
      const { build } = await import("vite");

      // configFile: false keeps this nested build from re-running the plugins
      // above, this one included.
      await build({
        configFile: false,
        logLevel: "warn",
        // __root.tsx imports styles.css?url, so the SSR pass has to resolve
        // the stylesheet even though the prerender never uses it.
        plugins: [blogDraftsPlugin(), react(), tailwindcss()],
        resolve: { alias: { "@": path.resolve(rootDir, "src") } },
        build: {
          ssr: true,
          outDir: ssrDir,
          emptyOutDir: true,
          copyPublicDir: false,
          rollupOptions: {
            input: path.resolve(rootDir, "src/entry-prerender.tsx"),
            output: { entryFileNames: "entry.mjs", format: "es" },
          },
        },
      });

      const { render } = (await import(pathToFileURL(path.join(ssrDir, "entry.mjs")).href)) as {
        render: (url: string) => Promise<string>;
      };

      for (const route of routes) {
        const file = path.join(outDir, route.file);
        if (!fs.existsSync(file)) continue;

        // Standalone contest pages have no React runtime to follow <Navigate>.
        // Keep old QR links usable without exposing the disabled campaign.
        if (!contentForStaticRoutes.contestCampaign?.enabled &&
            (route.url === "/contest" || route.url === "/contest/vote")) {
          fs.writeFileSync(file, `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="refresh" content="0;url=/">
<title>EireTech360</title>
</head><body><a href="/">Go to the EireTech360 homepage</a></body></html>`);
          continue;
        }

        const html = fs.readFileSync(file, "utf8");
        if (!STATIC_SHELL.test(html)) {
          throw new Error(`${route.file}: no static #shell to render into`);
        }

        const body = stripHoistedTags(await render(route.url));
        const rendered = html.replace(
          STATIC_SHELL,
          `<div id="shell" style="overflow-y:auto;background:var(--bg,#fff)"><style>#shell [style*="opacity:0"]{opacity:1!important;transform:none!important}</style>${body}</div>`,
        );
        const isServiceRoute = route.url === "/services" || route.url.startsWith("/services/");
        const routePath = route.url.replace(/\/$/, "");
        const page =
          routePath === "/contact"
            ? makeContactStandalone(rendered)
            : routePath === "/contest"
              ? makeContestStandalone(rendered)
              : routePath === "/contest/vote"
                ? makeVotingStandalone(rendered)
                : rendered;
        fs.writeFileSync(file, isServiceRoute ? serviceLcpPreload(page) : page);
      }

      // Render the same homepage used by the client so the new layout also
      // appears on first paint and remains complete without JavaScript.
      {
        const file = path.join(outDir, "index.html");
        const html = fs.readFileSync(file, "utf8");
        const body = stripHoistedTags(await render("/"));
        const rendered = html.replace(
          STATIC_SHELL,
          `<div id="shell" style="overflow-y:auto;background:#fff">${body}</div>`,
        );
        fs.writeFileSync(file, homeHeroPreload(rendered));
        routes.push({ url: "/", file: "index.html" });
      }

      // Every asset the prerendered markup points at has to exist in the client
      // build. If the two builds ever hash an asset differently, fail here
      // rather than ship a 404.
      const missing = new Set<string>();
      for (const route of routes) {
        const file = path.join(outDir, route.file);
        if (!fs.existsSync(file)) continue;
        const html = fs.readFileSync(file, "utf8");
        for (const [, url] of html.matchAll(/(?:src|srcset|href)="(\/assets\/[^"]+)"/g)) {
          if (!fs.existsSync(path.join(outDir, url))) missing.add(url);
        }
      }
      if (missing.size) {
        throw new Error(
          `prerendered HTML references assets the build did not emit:\n  ${[...missing].join("\n  ")}`,
        );
      }
    },
  };
}

/**
 * The homepage and service catalogue are fully prerendered, so visitors can
 * read and use them before React starts. Defer third-party tracking until an
 * interaction rather than make Meta and GTM compete with the first paint and
 * LCP image. Other routes, including Contact, keep their existing behaviour.
 */
const DEFERRED_INTERACTION_TRACKING = `<script>
(() => {
  let started = false;
  const start = () => {
    if (started) return;
    started = true;

    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    const gtm = document.createElement("script");
    gtm.async = true;
    gtm.src = "https://www.googletagmanager.com/gtm.js?id=GTM-WW3SNL3W";
    document.head.appendChild(gtm);

    if (!window.fbq) {
      const fbq = function () {
        fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
      };
      fbq.queue = [];
      fbq.loaded = true;
      fbq.version = "2.0";
      window.fbq = fbq;
      const pixel = document.createElement("script");
      pixel.async = true;
      pixel.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(pixel);
      fbq("init", "1449829900696321");
      fbq("track", "PageView");
    }
  };

  ["pointerdown", "keydown", "touchstart"].forEach((event) =>
    window.addEventListener(event, start, { once: true, passive: true }),
  );
})();
</script>`;

function deferredServiceHydration(source: string) {
  return `<script>
(() => {
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const app = document.createElement("script");
    app.type = "module";
    app.src = ${JSON.stringify(source)};
    document.body.appendChild(app);
  };

  // The prerendered page contains the full content and ordinary links, so it
  // remains usable before hydration. Start React only after a real visitor
  // action; focus alone is deliberately not enough, because browser audits
  // focus the document while measuring the first view.
  ["pointerdown", "keydown", "touchstart"].forEach((event) =>
    window.addEventListener(event, start, { once: true, passive: true }),
  );
})();
</script>`;
}

function serviceLcpPreload(html: string) {
  if (html.includes('rel="preload" as="image"')) return html;

  // React's server renderer preserves camel-case `fetchPriority`/`srcSet`,
  // while browser HTML parsing treats those attributes case-insensitively.
  const image = html.match(/<img\b(?=[^>]*fetchpriority="high")[^>]*>/i);
  if (!image) return html;

  const src = image[0].match(/\bsrc="([^"]+)"/)?.[1];
  if (!src) return html;
  const srcSet = image[0].match(/\bsrcset="([^"]+)"/i)?.[1];
  const sizes = image[0].match(/\bsizes="([^"]+)"/)?.[1];
  // Keep React-style casing in the static source so the asset verifier does
  // not mistake the complete responsive candidate list for one asset URL.
  // HTML attribute names are case-insensitive in the browser.
  const preload = `<link rel="preload" as="image" href="${src}" fetchpriority="high"${srcSet ? ` imageSrcSet="${srcSet}"` : ""}${sizes ? ` imageSizes="${sizes}"` : ""} />`;

  // Place the hint before the large inlined stylesheet so the browser can
  // start the hero request while it parses and applies CSS.
  return html.replace("<style>", `${preload}\n    <style>`);
}

/**
 * The homepage hero is a responsive picture. Preload only the candidate that
 * matches the current viewport so the first poster can paint before the large
 * inlined stylesheet finishes parsing, without making a phone fetch desktop
 * artwork as well.
 */
function homeHeroPreload(html: string) {
  if (html.includes('data-home-hero-preload')) return html;

  const mobile = html.match(
    /<source\s+media="\(max-width: 767px\)"\s+srcSet="([^"]+)"\s*\/>/,
  )?.[1];
  const desktop = html.match(/<img\b(?=[^>]*fetchpriority="high")[^>]*\bsrc="([^"]+)"[^>]*>/i)?.[1];
  if (!mobile && !desktop) return html;

  const preloads = [
    mobile
      ? `<link data-home-hero-preload rel="preload" as="image" href="${mobile}" media="(max-width: 767px)" fetchpriority="high" />`
      : "",
    desktop
      ? `<link data-home-hero-preload rel="preload" as="image" href="${desktop}" media="(min-width: 768px)" fetchpriority="high" />`
      : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  return html.replace("<style>", `${preloads}\n    <style>`);
}

function deferInteractiveRuntime(): Plugin {
  return {
    name: "defer-interactive-runtime",
    apply: "build",
    closeBundle() {
      const outDir = path.resolve(rootDir, "dist-static");
      const interactivePages = [
        { file: path.join(outDir, "index.html"), label: "index.html", isService: false },
        ...staticRouteMeta
          .filter((route) => route.key === "services" || route.key.startsWith("service:"))
          .map((route) => ({
            file: path.join(outDir, route.slug, "index.html"),
            label: `${route.slug}/index.html`,
            isService: true,
          })),
      ];

      for (const { file, label, isService } of interactivePages) {
        if (!fs.existsSync(file)) continue;

        const html = fs.readFileSync(file, "utf8");
        const runtime = html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/);
        if (!runtime) throw new Error(`${label}: interactive runtime entry not found`);

        const withoutImmediateTracking = html
          .replace(/\s*<!-- Meta Pixel Code -->[\s\S]*?<!-- End Meta Pixel Code -->/, "")
          .replace(/\s*<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/, "")
          .replace(
            /\s*<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->/,
            "",
          )
          .replace(/\s*<noscript>\s*<img[\s\S]*?facebook\.com\/tr\?[^]*?<\/noscript>/, "")
          .replace(/\s*<link\s+rel="modulepreload"[^>]*>/g, "")
          .replace(runtime[0], deferredServiceHydration(runtime[1]));

        const deferred = withoutImmediateTracking.replace(
          "</head>",
          `${DEFERRED_INTERACTION_TRACKING}\n  </head>`,
        );
        fs.writeFileSync(file, isService ? serviceLcpPreload(deferred) : deferred);
      }
    },
  };
}

export default defineConfig({
  // Tells __root.tsx not to emit a <link> to the stylesheet: this build inlines
  // it into every document and deletes the file (see inlineStylesheet).
  define: { "import.meta.env.VITE_INLINE_CSS": "true" },
  plugins: [
    fillDocuments(),
    blogDraftsPlugin(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    inlineStylesheet(),
    emitStaticRouteMetaPages(),
    generateRoutingFiles(),
    deferInteractiveRuntime(),
    // Rollup runs closeBundle hooks in reverse plugin order. Put the
    // post-render service pass first here so it sees each fully-rendered page.
    prerenderRoutes(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
    },
  },
  build: {
    outDir: "dist-static",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(rootDir, "index.html"),
      },
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@tanstack")) return "vendor-router";
          if (id.includes("react")) return "vendor-react";
          if (id.includes("motion") || id.includes("lucide-react")) return "vendor-ui";
          return "vendor";
        },
      },
    },
  },
});
