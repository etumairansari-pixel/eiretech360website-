import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Film, ShieldCheck, Upload, Vote } from "lucide-react";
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
        <section className="relative overflow-hidden bg-[#071a40] px-4 pb-7 pt-24 text-white sm:px-6 sm:pb-16 sm:pt-36 md:pb-20 md:pt-40">
          <div className="pointer-events-none absolute -left-32 bottom-[-17rem] size-[38rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="pointer-events-none absolute -right-28 -top-48 size-[32rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="relative mx-auto grid max-w-7xl gap-6 sm:gap-12 lg:grid-cols-[.95fr_1.05fr] lg:items-center">
            <div className="relative mx-auto w-full max-w-[17rem] py-2 sm:max-w-xl sm:py-8 lg:py-0">
              <div className="absolute inset-3 rotate-[8deg] rounded-[1.7rem] bg-[#9bc411] sm:inset-5" />
              <div className="absolute inset-2 -rotate-[4deg] rounded-[1.7rem] bg-[#d6ff2c] sm:inset-3" />
              <div className="relative rounded-[1.25rem] border-2 border-[#d6ff2c] bg-[#507c0d] p-4 text-white sm:rounded-[1.7rem] sm:p-7 md:p-9">
                <div className="flex items-center justify-between gap-4 text-sm font-black uppercase tracking-wide sm:text-lg">
                  <span>Brand reel</span>
                  <Film className="size-8 text-[#d6ff2c]" />
                </div>
                <p className="mt-2 inline-block -rotate-1 bg-[#d6ff2c] px-3 py-1.5 text-3xl font-black uppercase leading-none tracking-[-.055em] text-[#071a40] sm:mt-3 sm:px-4 sm:py-2 sm:text-4xl md:text-5xl">
                  Challenge
                </p>
                <div className="my-4 h-px bg-white/40 sm:my-7" />
                <img
                  src={contestPrizeImage}
                  alt="€100 winner cash prize"
                  className="mx-auto h-24 w-full max-w-[13rem] object-contain drop-shadow-[0_12px_16px_rgba(0,0,0,.32)] sm:h-40 sm:max-w-sm md:h-48 md:max-w-md lg:h-[16.25rem] lg:max-w-lg"
                />
                <div className="mt-1 flex items-center justify-center gap-2 text-xs font-bold text-white/90 sm:mt-3 sm:text-sm">
                  Top-voted reel wins it all <ArrowRight className="size-4 text-[#d6ff2c]" />
                </div>
              </div>
            </div>

            <div className="max-w-3xl lg:pl-5">
              <h1 className="text-[2.45rem] font-extrabold leading-[.9] tracking-[-.055em] sm:text-5xl md:text-7xl">
                Show Your Brand.<br />
                <span className="text-[#d6ff2c]">Own The Moment.</span>
              </h1>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-8 sm:flex sm:flex-wrap sm:gap-3">
                <a href="#contest-form" className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d6ff2c] px-3 py-3 text-xs font-bold text-[#071a40] transition hover:bg-white sm:gap-3 sm:rounded-xl sm:px-5 sm:py-4 sm:text-base">
                  <Upload size={18} /> Submit reel <ArrowRight size={18} />
                </a>
                <Link to="/contest/vote" className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-white px-3 py-3 text-xs font-bold text-white transition hover:border-[#d6ff2c] hover:text-[#d6ff2c] sm:gap-3 sm:rounded-xl sm:px-5 sm:py-4 sm:text-base">
                  <Vote size={18} /> Vote <ArrowRight size={18} />
                </Link>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2 sm:mt-9 sm:flex sm:flex-wrap sm:gap-3">
                {[["1", "Post your reel"], ["2", "Submit the link"], ["3", "Get votes"]].map(([number, label]) => (
                  <span key={number} className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#52658c] bg-[#0b214c] px-2 py-2 text-[10px] font-bold text-white sm:gap-3 sm:rounded-xl sm:px-4 sm:py-3 sm:text-sm">
                    <b className="grid size-6 place-items-center rounded-full bg-[#d6ff2c] text-[#071a40] sm:size-8">{number}</b>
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
            <div className="mt-6 rounded-xl border border-[#156ac4]/15 bg-white/70 p-4 text-sm leading-relaxed text-slate-700">
              <p className="font-bold text-[#071a40]">Before you submit</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Upload your video publicly to YouTube, Instagram or TikTok.</li>
                <li>Copy its public link and paste it into the form.</li>
              </ol>
            </div>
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
                  First upload your video publicly to YouTube, Instagram or TikTok, then paste its
                  link below. It will stay pending until an EireTech360 admin approves it.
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
                  placeholder="Paste your public YouTube, Instagram or TikTok link"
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
