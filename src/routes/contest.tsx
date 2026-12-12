import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Film, ShieldCheck, Sparkles, Vote } from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Shell } from "@/components/site/Shell";
import { Turnstile } from "@/components/contest/Turnstile";
import { ContestCountdown } from "@/components/contest/CampaignCountdown";
import { contestCampaign, headFor } from "@/content";
import contestPrizeImage from "@/assets/contest-prize-100-winner.png";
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
        <section className="relative overflow-hidden bg-[#071a40] px-6 pb-20 pt-36 text-white md:pb-28 md:pt-44">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_20%,rgba(38,99,210,.36),transparent_29%),radial-gradient(circle_at_4%_88%,rgba(214,255,44,.09),transparent_24%)]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          <div className="relative mx-auto grid max-w-7xl gap-14 lg:grid-cols-[1.12fr_.88fr] lg:items-center">
            <div className="max-w-3xl">
              <p className="mb-6 inline-flex items-center gap-2 border border-[#d6ff2c]/40 bg-[#0b204a]/80 px-4 py-2 text-xs font-bold uppercase tracking-[.2em] text-[#d6ff2c] shadow-[0_10px_30px_rgba(0,0,0,.15)]">
                <Sparkles size={14} /> {contestCampaign.label || "EireTech360 presents"}
              </p>
              <h1 className="text-5xl font-extrabold leading-[.92] tracking-[-.055em] md:text-7xl lg:text-8xl">
                Show your brand. <span className="text-[#d6ff2c]">Own the moment.</span>
              </h1>
              <p className="mt-8 max-w-xl text-lg leading-relaxed text-blue-100/80 md:text-xl">
                {contestCampaign.description ||
                  "Post your best business reel on YouTube, Instagram or TikTok. Submit the link, get approved, and bring your community to vote."}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#contest-form"
                  className="inline-flex items-center gap-3 bg-[#d6ff2c] px-5 py-3.5 font-bold text-[#071a40] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                >
                  Submit your reel <ArrowRight size={18} />
                </a>
                <Link
                  to="/contest/vote"
                  className="inline-flex items-center gap-3 border border-white/25 bg-white/5 px-5 py-3.5 font-bold text-white transition hover:border-[#d6ff2c] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                >
                  View the voting zone <ArrowRight size={18} />
                </Link>
              </div>
              <div className="mt-10 flex flex-wrap gap-2 text-sm font-semibold text-blue-100">
                {[
                  ["1", "Post your reel"],
                  ["2", "Submit the link"],
                  ["3", "Get votes"],
                ].map(([number, label]) => (
                  <span
                    key={number}
                    className="inline-flex items-center gap-2 border border-white/15 bg-white/[.045] px-3 py-2"
                  >
                    <b className="grid size-5 place-items-center bg-[#d6ff2c] text-xs text-[#071a40]">
                      {number}
                    </b>
                    {label}
                  </span>
                ))}
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-md border border-white/15 bg-gradient-to-br from-[#2259c9] via-[#10347d] to-[#081c44] p-2 shadow-[0_32px_90px_rgba(0,0,0,.4)]">
              <div className="absolute -right-16 -top-16 size-56 rounded-full bg-[#d6ff2c]/20 blur-3xl" />
              <div className="relative overflow-hidden border border-white/10 bg-[#09245a]/55 p-7 backdrop-blur-sm">
                <div className="flex items-start justify-between gap-4">
                  <p className="text-xs font-bold uppercase tracking-[.22em] text-[#d6ff2c]">
                    {contestCampaign.title || "Brand Reel Challenge"}
                  </p>
                  <span className="border border-[#d6ff2c]/40 bg-[#d6ff2c]/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#d6ff2c]">
                    Live
                  </span>
                </div>
                <div className="mt-10 grid size-15 place-items-center border border-white/20 bg-white/10">
                  <Film className="size-8 text-white" strokeWidth={1.5} />
                </div>
                <p className="mt-6 text-3xl font-bold leading-[1.08] tracking-tight">
                  Give your reel a stage beyond the scroll.
                </p>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-blue-100/75">
                  Approved entries appear in the public Voting Zone. Your audience can watch, then cast one verified vote.
                </p>
                <div className="mt-7 border-t border-white/15 pt-5">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[.16em] text-blue-100/65">
                    {contestCampaign.endsAt.trim() ? "Campaign closes in" : "Entries status"}
                  </p>
                  {contestCampaign.endsAt.trim() ? (
                    <ContestCountdown />
                  ) : (
                    <p className="text-sm font-semibold text-white">Open for business reel submissions</p>
                  )}
                </div>
                <div className="mt-6 flex items-center justify-between gap-4 border-y border-white/15 py-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#d6ff2c]">
                      Winner&apos;s prize
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white/75">Awarded to the top-voted reel</p>
                  </div>
                  <img
                    src={contestPrizeImage}
                    alt="€100 winner prize"
                    className="h-20 w-36 shrink-0 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,.45)]"
                  />
                </div>
                <Link
                  to="/contest/vote"
                  className="mt-8 inline-flex w-full items-center justify-between bg-[#d6ff2c] px-5 py-4 font-bold text-[#071a40] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                >
                  Meet the entries <ArrowRight size={18} />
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
