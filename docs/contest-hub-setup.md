# Brand Reel Challenge — free setup

This feature does **not** upload or host videos. A business posts a public reel on YouTube, Instagram, or TikTok, then submits the link. The website stores only its details and link; viewers watch on the original platform. That keeps the contest free and the Voting Zone fast even with 100+ reels.

## 1. Database and Edge Functions

Apply `supabase/migrations/202611170001_create_contest_hub.sql` in the Supabase SQL editor (or with the Supabase CLI). Then deploy both functions:

```bash
supabase functions deploy submit-contest-entry
supabase functions deploy cast-contest-vote
```

The public site needs only the existing client-safe values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

The server-only `SUPABASE_SERVICE_ROLE_KEY` belongs only in the Edge Function secrets and the protected admin backend. Never add it to `VITE_` variables or client code.

## 2. Email OTP through the existing Hostinger Business Email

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

The submit function enforces Turnstile automatically when its secret exists. In Supabase **Authentication → Bot and Abuse Protection**, enable CAPTCHA and add the same Turnstile keys; the voting page passes the CAPTCHA token before it asks Supabase to send an OTP. It also has a no-cost database guard: the same email can submit at most three reels every 15 minutes. The database's unique `one email identity / one contest vote` rule protects the final vote.

## 4. Admin moderation

Open the content admin and choose **Contest entries**. Pending links can be approved, rejected, or returned to pending. Only approved entries appear in `/contest/vote`; applicant emails are never exposed in the public voting list.

## Local URLs

- Submit a reel: `http://localhost:8080/contest`
- Voting Zone: `http://localhost:8080/contest/vote`
- Moderation: `http://localhost:5174` → **Contest entries**

For the local admin list, set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. It is read only by the local Node admin process and must not be committed.
