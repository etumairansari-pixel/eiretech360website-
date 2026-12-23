# Brand Reel Challenge — free setup

## 2026 final result

The News Peek won 3–1. The one-time `scripts/close-brand-reel-2026.sql` transaction saved the standings in `public.contest_results` and revoked the service role's ability to insert entries and call `record_browser_vote`. It has already run in production. Both Edge Functions return HTTP 410 and the two public pages use the snapshot in `supabase/functions/_shared/contest-result.ts`.

Keep the 2026 records intact when setting up a new contest. Separate its entries, votes and permissions from the closed contest before enabling submissions. The open-contest instructions and browser tests below apply to development and future campaigns.

## Open contest setup

Businesses submit public YouTube, Instagram, TikTok or Facebook links. The Voting Zone shows covers or automatically loads players near the viewport. Players unload when scrolled away. The submission function resolves supported share redirects once and keeps the original link for Watch. Some platforms require sign-in or disable embedding.

The Voting Zone shows 24 entries per page with a 25-row lookahead and deterministic creation-date/ID ordering. The moderation list supports up to 500 entries. In **Contest entries → Edit preview**, check **18+** for confirmed age restrictions. This hides all media on that card. For public videos without a working embed, enter an approved HTTPS cover image URL. Clear the cover to use the automatic preview.

**Current voting mode** uses one click and no email, login or CAPTCHA. The browser posts to `cast-browser-vote`. The Edge Function derives keyed hashes with the existing server key and passes them to the service-only `record_browser_vote` transaction. Each browser has one vote for the whole campaign. Existing OTP votes remain in the totals. There is no browser ID on past email votes, so the two systems cannot identify the same person. Rotating the hash key also changes browser identities.

Run `scripts/verify-contest-scale.mjs` and `scripts/verify-contest-theme.mjs` against a local production preview with Playwright available (or `PLAYWRIGHT_MODULE` set). They exercise 300 mock entries, pagination, previews, vote retries and duplicate feedback. API calls are mocked.

## Local one-click voting

Run `npm run contest:local` and open [the local Voting Zone](http://127.0.0.1:4188/contest/vote). This dedicated preview uses three sample entries, disables reel submissions and stores votes in an embedded PostgreSQL database under `~/.eiretech360/contest-preview`. Social previews still use the original platforms.

For `npm run dev`, set `VITE_LOCAL_CONTEST=on` in `.env.development.local` and restart for a separate local database in `~/.eiretech360/contest-dev`. Without it, normal development connects to the configured Supabase project. Use the local demo for vote tests.

Voting creates a random browser ID backed by local storage and a 180-day first-party cookie. One browser hash can vote once across all entries. A matching device signature and network triggers a ten-minute cooldown. This signal uses language, time zone, screen characteristics, CPU count, touch support and browser family. People with similar devices on the same network can share a cooldown. Changing devices or clearing storage and waiting can bypass the check.

The local API uses the loopback socket address, limits attempts to 30 per minute and accepts up to eight votes per minute per address. Network and device checks use keyed hashes. Activity records expire logically after ten minutes and are removed on subsequent voting activity. Run `node scripts/local-contest/verify.mjs` for an isolated in-memory test.

## 1. Database and Edge Functions

Apply the contest migrations in order through `202612170003_browser_votes.sql`. Deploy the preview and voting functions, release the page, then apply `202612170004_pause_email_voting.sql` to disable the previous voting path.

```bash
supabase functions deploy submit-contest-entry
supabase functions deploy cast-browser-vote
```

The public site needs only the existing client-safe values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

The server-only `SUPABASE_SERVICE_ROLE_KEY` belongs only in the Edge Function secrets and the protected admin backend. Never add it to `VITE_` variables or client code.

## 2. Restoring email voting

To revert, set `emailVoting` to `true` in `src/lib/voting-mode.ts`, restore the original `cast-contest-vote` Edge Function if needed and rebuild. At cutover, grant execute on `public.cast_contest_vote(uuid)` to `authenticated` and revoke execute on `public.record_browser_vote(uuid,text,text,text)` from `service_role`. This changes only voting, leaving email authentication available for other features. Check the settings below before reverting.

In Supabase: **Authentication → Providers → Email**, enable email sign-in. In **Authentication → SMTP settings**, add the existing Hostinger mailbox (for example `vote@eiretech360.com`). Use the Hostinger SMTP host, port, username and mailbox password shown in hPanel.

For a six-digit code, configure **both Confirm signup and Magic link or OTP** templates to use `supabase/templates/voting-otp.html`. New voters receive the signup template; returning voters receive the magic-link template. Both must contain `{{ .Token }}` without a confirmation link, and the Email OTP length must be 6. The app verifies that token using `verifyOtp(..., { type: "email" })`.

On Windows, after `npx supabase login`, run `powershell -NoProfile -File scripts/configure-voting-email.ps1` to update and verify just these remote settings. This preserves the existing SMTP settings. Committing `config.toml` alone does not update the hosted project.

Instagram entries use the public Instagram embed when no thumbnail has been supplied. The account must be public and allow embedding. A direct Watch on Instagram link remains available if the visitor's browser or Instagram blocks the embed.

This is passwordless for the voter: no profile screen and no password. Supabase securely maps the verified email to one authentication identity, and the database allows that identity one total vote in the contest.

## 3. Free anti-spam protection

Create a free Cloudflare Turnstile widget for the production domain, then add:

```env
# Frontend build environment — safe to expose
VITE_TURNSTILE_SITE_KEY=your_turnstile_site_key

# Supabase Edge Function secret — never expose in the browser
TURNSTILE_SECRET_KEY=your_turnstile_secret_key
```

Turnstile on business submissions is optional and is enabled by the configured secret. Browser voting does not use Turnstile. The submission function limits a business email to three entries every 15 minutes.

## 4. Admin moderation

Open the content admin and choose **Contest entries**. Pending links can be approved, rejected, or returned to pending. Only approved entries appear in `/contest/vote`; applicant emails are never exposed in the public voting list.

## Local URLs

- Submit a reel: `http://localhost:8080/contest`
- Voting Zone: `http://localhost:8080/contest/vote`
- Moderation: `http://localhost:5174` → **Contest entries**

For the local admin list, set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. It is read only by the local Node admin process and must not be committed.
