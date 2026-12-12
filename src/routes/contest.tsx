import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, ShieldCheck, Sparkles, Trophy, Upload, Vote } from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Shell } from "@/components/site/Shell";
import { Turnstile } from "@/components/contest/Turnstile";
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
        <section className="relative overflow-hidden bg-[#071a40] px-6 pb-16 pt-36 text-white md:pb-20 md:pt-40">
          <div className="pointer-events-none absolute -left-32 bottom-[-17rem] size-[38rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="pointer-events-none absolute -right-28 -top-48 size-[32rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="relative mx-auto grid max-w-7xl gap-12 lg:grid-cols-[.95fr_1.05fr] lg:items-center">
            <div className="relative mx-auto w-full max-w-xl py-8 lg:py-0">
              <p className="mb-7 inline-flex items-center gap-2 -rotate-2 text-sm font-extrabold uppercase tracking-[.2em] text-white md:text-base">
                <Sparkles className="size-5 text-[#d6ff2c]" /> {contestCampaign.label || "Now live · EireTech360 presents"}
              </p>
              <div className="relative rotate-[-3deg] rounded-[2.4rem] border-[6px] border-white bg-[#d6ff2c] p-6 text-[#071a40] md:p-9">
                <span className="absolute -left-5 top-14 size-14 rounded-full bg-[#d6ff2c]" />
                <span className="absolute -right-4 -top-8 size-24 rounded-full bg-[#c7ed18]" />
                <p className="relative text-5xl font-black uppercase leading-[.84] tracking-[-.07em] md:text-7xl">
                  Brand reel
                </p>
                <p className="relative mt-5 rounded-2xl bg-[#071a40] px-5 py-4 text-4xl font-black uppercase leading-none tracking-[-.055em] text-white md:text-6xl">
                  Challenge
                </p>
                <div className="relative mt-7 inline-flex rotate-[2deg] items-center gap-2 rounded-xl bg-white px-4 py-3 text-lg font-black uppercase leading-none shadow-none md:text-xl">
                  Show your brand. <span className="bg-[#d6ff2c] px-1.5 py-1">Own the moment.</span>
                </div>
              </div>
            </div>

            <div className="max-w-3xl lg:pl-5">
              <p className="flex items-center gap-4 text-sm font-bold uppercase tracking-[.25em] text-[#d6ff2c]">
                <span className="h-px w-12 bg-[#d6ff2c]" /> Join the contest
              </p>
              <h1 className="mt-6 text-5xl font-extrabold leading-[.93] tracking-[-.055em] md:text-7xl">
                Show Your Brand.<br />
                <span className="text-[#d6ff2c]">Own The Moment.</span>
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-blue-100/90 md:text-xl">
                {contestCampaign.description ||
                  "Post your business reel, get approved, and bring your audience to vote. The most-voted reel wins an exciting cash prize."}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 bg-[#ffb300] px-4 py-2.5 text-sm font-black uppercase tracking-[.08em] text-[#071a40]">
                  <Trophy className="size-5" fill="currentColor" /> Win €100 cash prize
                </span>
                <img src={contestPrizeImage} alt="€100 winner prize" className="h-16 w-24 object-contain" />
              </div>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#contest-form" className="inline-flex items-center gap-3 rounded-xl bg-[#d6ff2c] px-5 py-4 font-bold text-[#071a40] transition hover:bg-white">
                  <Upload size={20} /> Submit your reel now <ArrowRight size={20} />
                </a>
                <Link to="/contest/vote" className="inline-flex items-center gap-3 rounded-xl border-2 border-white px-5 py-4 font-bold text-white transition hover:border-[#d6ff2c] hover:text-[#d6ff2c]">
                  <Vote size={20} /> View the Voting Zone <ArrowRight size={20} />
                </Link>
              </div>
              <div className="mt-9 flex flex-wrap gap-3">
                {[["1", "Post your reel"], ["2", "Submit the link"], ["3", "Get votes"]].map(([number, label]) => (
                  <span key={number} className="inline-flex items-center gap-3 rounded-xl border border-[#52658c] bg-[#0b214c] px-4 py-3 text-sm font-bold text-white">
                    <b className="grid size-8 place-items-center rounded-full bg-[#d6ff2c] text-[#071a40]">{number}</b>
                    {label}
                  </span>
                ))}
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
