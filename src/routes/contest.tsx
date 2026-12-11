import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Film, ShieldCheck, Sparkles, Vote } from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Shell } from "@/components/site/Shell";
import { Turnstile } from "@/components/contest/Turnstile";
import { ContestCountdown } from "@/components/contest/CampaignCountdown";
import { contestCampaign, headFor } from "@/content";
import {
  contestIsConfigured,
  contestSubmissionFromForm,
  platformForReelUrl,
  submitContestEntry,
} from "@/lib/contest";

const seo = {
  title: "Brand Reel Challenge | EireTech360",
  description: "Submit your business reel to the EireTech360 Brand Reel Challenge.",
  robots: "noindex, nofollow",
};

export const Route = createFileRoute("/contest")({
  head: () => headFor("contest", seo),
  component: ContestPage,
});

function ContestPage() {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<"success" | "error" | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const onTurnstileVerify = useCallback((token: string) => setTurnstileToken(token), []);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (!contestCampaign.enabled) return <Navigate to="/" replace />;
  if (pathname === "/contest/vote") return <Outlet />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (sending || !form.reportValidity()) return;

    const payload = contestSubmissionFromForm(new FormData(form), turnstileToken);
    if (!platformForReelUrl(payload.reelUrl)) {
      setErrorMessage("Please use a public YouTube, Instagram or TikTok reel link.");
      setStatus("error");
      return;
    }

    setSending(true);
    setStatus(null);
    setErrorMessage("");
    try {
      await submitContestEntry(payload);
      form.reset();
      setTurnstileToken("");
      setStatus("success");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "We could not submit your reel. Please try again shortly.",
      );
      setStatus("error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Shell>
      <div className="min-h-screen bg-[#f5f8fc] text-[#091a35]">
        <section className="overflow-hidden bg-[#071a40] px-6 pb-16 pt-36 text-white md:pb-24 md:pt-44">
          <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.05fr_.95fr] lg:items-end">
            <div>
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d6ff2c]/35 bg-white/5 px-4 py-2 text-xs font-bold uppercase tracking-[.2em] text-[#d6ff2c]">
                <Sparkles size={14} /> {contestCampaign.label || "EireTech360 presents"}
              </p>
              <h1 className="max-w-3xl text-5xl font-extrabold leading-[.96] tracking-tight md:text-7xl">
                Show your brand. <span className="text-[#d6ff2c]">Own the moment.</span>
              </h1>
              <p className="mt-7 max-w-2xl text-lg leading-relaxed text-blue-100/80">
                {contestCampaign.description ||
                  "Post your best business reel on YouTube, Instagram or TikTok. Submit the link, get approved, and bring your community to vote."}
              </p>
              <div className="mt-8 flex flex-wrap gap-3 text-sm font-semibold text-blue-100">
                {[
                  ["1", "Post your reel"],
                  ["2", "Submit the link"],
                  ["3", "Get votes"],
                ].map(([number, label]) => (
                  <span
                    key={number}
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2"
                  >
                    <b className="grid size-5 place-items-center rounded-full bg-[#d6ff2c] text-xs text-[#071a40]">
                      {number}
                    </b>
                    {label}
                  </span>
                ))}
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#164eb5] via-[#092b72] to-[#071a40] p-7 shadow-[0_30px_90px_rgba(0,0,0,.36)]">
              <div className="absolute -right-20 -top-20 size-64 rounded-full bg-[#d6ff2c]/20 blur-3xl" />
              <div className="relative">
                <p className="text-xs font-bold uppercase tracking-[.22em] text-[#d6ff2c]">
                  {contestCampaign.title || "Brand Reel Challenge"}
                </p>
                <Film className="mt-10 size-12 text-white" strokeWidth={1.4} />
                <p className="mt-5 text-3xl font-bold leading-tight">
                  One reel could put your brand in front of the room.
                </p>
                <div className="mt-7 border-t border-white/10 pt-5">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[.16em] text-blue-100/65">
                    Campaign countdown
                  </p>
                  <ContestCountdown />
                </div>
                <Link
                  to="/contest/vote"
                  className="mt-8 inline-flex w-full items-center justify-between rounded-xl bg-[#d6ff2c] px-5 py-4 font-bold text-[#071a40] transition hover:bg-white"
                >
                  Explore Voting Zone <ArrowRight size={18} />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl gap-10 px-6 py-16 lg:grid-cols-[.72fr_1.28fr] lg:py-24">
          <aside className="lg:sticky lg:top-28 lg:h-fit">
            <p className="text-sm font-bold uppercase tracking-[.18em] text-[#156ac4]">
              How it works
            </p>
            <h2 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight">
              Your video stays on its original platform.
            </h2>
            <p className="mt-5 leading-relaxed text-slate-600">
              No video file upload, storage bill or slow website. We show a business preview and
              send viewers to your public reel.
            </p>
            <ul className="mt-8 space-y-4 text-sm font-medium text-slate-700">
              <li className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#64a70b]" /> Admin approval
                before public display
              </li>
              <li className="flex gap-3">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#64a70b]" /> One verified
                email, one contest vote
              </li>
              <li className="flex gap-3">
                <Vote className="mt-0.5 size-5 shrink-0 text-[#64a70b]" /> Votes stay hidden from
                voter identities
              </li>
            </ul>
          </aside>

          <form id="contest-form" onSubmit={submit} className="dm-contact-form" aria-busy={sending}>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-6">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">
                  Submit your business reel
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                  It will stay pending until an EireTech360 admin approves it.
                </p>
              </div>
              <Link
                to="/contest/vote"
                className="inline-flex items-center gap-2 text-sm font-bold text-[#156ac4] hover:text-[#0c4f9a]"
              >
                View Voting Zone <ArrowRight size={16} />
              </Link>
            </div>

            {!contestIsConfigured ? (
              <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Local setup mode: connect Supabase and apply the Contest Hub migration before
                submissions can be accepted.
              </p>
            ) : null}

            <div className="dm-contact-fields">
              <label>
                Business name *
                <input
                  required
                  name="businessName"
                  maxLength={120}
                  placeholder="Your brand or shop"
                  autoComplete="organization"
                />
              </label>
              <label>
                Your name *
                <input
                  required
                  name="contactName"
                  maxLength={100}
                  placeholder="Contact person"
                  autoComplete="name"
                />
              </label>
              <label>
                Business email *
                <input
                  required
                  type="email"
                  name="email"
                  maxLength={254}
                  placeholder="you@business.com"
                  autoComplete="email"
                />
              </label>
              <label>
                Website or social profile
                <input
                  type="url"
                  name="website"
                  maxLength={300}
                  placeholder="https://"
                  autoComplete="url"
                />
              </label>
              <label>
                Reel category
                <input name="category" maxLength={80} placeholder="Fashion, food, tech..." />
              </label>
              <label>
                Public reel link *
                <input
                  required
                  type="url"
                  name="reelUrl"
                  maxLength={500}
                  placeholder="YouTube, Instagram or TikTok URL"
                />
              </label>
            </div>
            <label className="mt-6 flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-600">
              <input required type="checkbox" className="mt-1 size-4 accent-[#156ac4]" />
              <span>
                I confirm this reel is public, belongs to my business, and can be featured in the
                EireTech360 Voting Zone.
              </span>
            </label>
            <div className="mt-5">
              <Turnstile onVerify={onTurnstileVerify} />
            </div>
            <div
              role="status"
              aria-live="polite"
              className={status ? `dm-contact-status ${status}` : undefined}
            >
              {status === "success"
                ? "Reel received. Our team will review it before it appears in the Voting Zone."
                : status === "error"
                  ? errorMessage
                  : ""}
            </div>
            <div className="dm-actions">
              <button
                disabled={sending || !contestIsConfigured}
                className="dm-button"
                type="submit"
              >
                {sending ? "Submitting…" : "Submit for approval"} <ArrowRight size={17} />
              </button>
              <span className="text-xs text-slate-500">
                You will not be published automatically.
              </span>
            </div>
          </form>
        </section>
      </div>
    </Shell>
  );
}
