import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Film,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
  UsersRound,
  Vote,
} from "lucide-react";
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
        <section className="relative overflow-hidden bg-[#071a40] px-6 pb-10 pt-36 text-white md:pt-40">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_52%_32%,rgba(25,107,227,.3),transparent_22%),radial-gradient(circle_at_96%_28%,rgba(214,255,44,.14),transparent_20%),radial-gradient(circle_at_6%_90%,rgba(0,180,255,.14),transparent_22%)]" />
          <div className="pointer-events-none absolute left-[34%] top-[18%] size-96 rounded-full border border-[#d6ff2c]/30 blur-[1px]" />
          <div className="pointer-events-none absolute left-[38%] top-[23%] size-72 rounded-full border border-cyan-300/25" />
          <div className="relative mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.32fr_.82fr] lg:items-center">
            <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_13rem] lg:items-center">
              <div>
                <p className="inline-flex items-center gap-2 border border-[#d6ff2c]/50 bg-[#0a2048]/75 px-4 py-2 text-xs font-bold uppercase tracking-[.2em] text-[#d6ff2c]">
                  <Sparkles size={14} /> {contestCampaign.label || "EireTech360 presents"}
                </p>
                <h1 className="mt-7 text-5xl font-extrabold leading-[.86] tracking-[-.06em] md:text-7xl">
                  Brand Reel <span className="block text-[#d6ff2c]">Challenge</span>
                </h1>
                <p className="mt-5 text-2xl font-bold leading-tight text-white md:text-3xl">
                  Show your brand. <span className="italic text-[#d6ff2c]">Own the moment.</span>
                </p>
                <div className="mt-6 inline-flex items-center gap-3 border border-[#ffca28] bg-[#ffb300] px-4 py-3 text-[#071a40] shadow-[0_12px_30px_rgba(255,179,0,.26)]">
                  <Trophy className="size-6" fill="currentColor" />
                  <span className="text-sm font-extrabold uppercase tracking-[.12em]">Win €100 cash prize</span>
                </div>
                <p className="mt-6 max-w-xl text-lg leading-relaxed text-blue-100/85">
                  {contestCampaign.description ||
                    "Post your business reel, get approved, and bring your audience to vote. The most-voted reel wins an exciting cash prize."}
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <a
                    href="#contest-form"
                    className="inline-flex items-center gap-3 bg-[#d6ff2c] px-5 py-3.5 font-bold text-[#071a40] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                  >
                    <Upload size={18} /> Submit your reel <ArrowRight size={18} />
                  </a>
                  <Link
                    to="/contest/vote"
                    className="inline-flex items-center gap-3 border border-white/35 bg-white/5 px-5 py-3.5 font-bold text-white transition hover:border-[#d6ff2c] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                  >
                    <Vote size={18} /> View the Voting Zone <ArrowRight size={18} />
                  </Link>
                </div>
              </div>

              <div className="relative mx-auto hidden w-52 lg:block" aria-hidden="true">
                <div className="absolute -inset-10 rounded-full border border-[#d6ff2c]/45" />
                <div className="absolute -inset-4 rounded-full border border-cyan-300/35" />
                <div className="relative rotate-[6deg] rounded-[2rem] border-[5px] border-slate-200 bg-[#050e25] p-2 shadow-[0_25px_55px_rgba(0,0,0,.55)]">
                  <div className="mx-auto h-4 w-20 rounded-full bg-slate-900" />
                  <div className="relative mt-2 h-72 overflow-hidden rounded-[1.45rem] bg-[radial-gradient(circle_at_65%_20%,rgba(214,255,44,.38),transparent_25%),linear-gradient(155deg,#163b8f,#071a40_60%,#0b254f)]">
                    <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/55 to-transparent" />
                    <Film className="absolute left-5 top-6 size-7 text-white" />
                    <div className="absolute inset-0 grid place-items-center">
                      <span className="grid size-16 place-items-center rounded-full border-2 border-white bg-white/10 pl-1 text-white backdrop-blur-sm">
                        <ArrowRight className="size-7 rotate-[-45deg]" />
                      </span>
                    </div>
                    <div className="absolute inset-x-4 bottom-4 flex items-center justify-between text-[10px] font-bold text-white">
                      <span>0:00 / 0:30</span><span className="text-[#d6ff2c]">YOUR REEL</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-[1.75rem] border border-[#d6ff2c]/80 bg-[linear-gradient(145deg,rgba(19,106,221,.98),rgba(7,29,83,.99)_68%)] p-6 shadow-[0_25px_70px_rgba(0,0,0,.38)] md:p-8">
              <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#d6ff2c]/25 blur-3xl" />
              <div className="relative">
                <div className="flex items-center justify-center gap-3 border-b border-white/20 pb-4 text-xl font-extrabold uppercase tracking-wide text-[#d6ff2c]">
                  <Trophy className="size-7" fill="currentColor" /> Win €100 cash prize
                </div>
                <img
                  src={contestPrizeImage}
                  alt="€100 winner cash prize"
                  className="mx-auto h-48 w-full max-w-sm object-contain drop-shadow-[0_16px_22px_rgba(0,0,0,.5)]"
                />
                <p className="-mt-5 text-center text-xl font-bold text-white">For the top-voted reel</p>
                <p className="mt-1 text-center text-sm font-semibold text-blue-100/85">Bring your audience. Earn their votes. Take the prize.</p>
                <div className="mt-6 space-y-2">
                  {[
                    [Film, "Open for business reel submissions"],
                    [UsersRound, "Public voting — your audience decides"],
                    [BadgeCheck, "Approved entries appear in the Voting Zone"],
                  ].map(([Icon, label]) => {
                    const BenefitIcon = Icon as typeof Film;
                    return (
                      <div key={label as string} className="flex items-center gap-3 border border-white/15 bg-[#061940]/70 px-3 py-3 text-sm font-semibold text-blue-50">
                        <BenefitIcon className="size-5 shrink-0 text-[#d6ff2c]" /> {label as string}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 border border-white/20 bg-white/5 px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#d6ff2c]">
                    {contestCampaign.endsAt.trim() ? "Campaign closes in" : "Contest status"}
                  </p>
                  <div className="mt-2">
                    {contestCampaign.endsAt.trim() ? (
                      <ContestCountdown compact />
                    ) : (
                      <p className="text-sm font-semibold text-white">Submissions are open now</p>
                    )}
                  </div>
                </div>
                <Link
                  to="/contest/vote"
                  className="mt-5 inline-flex w-full items-center justify-center gap-3 rounded-xl bg-[#d6ff2c] px-5 py-4 font-bold text-[#071a40] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d6ff2c]"
                >
                  <UsersRound size={19} /> Meet the entries & vote <ArrowRight size={18} />
                </Link>
              </div>
            </div>
          </div>
          <div className="relative mx-auto mt-10 grid max-w-7xl border-t border-white/15 pt-7 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Sparkles, "Grow your brand", "Get reel exposure and audience engagement."],
              [Film, "Get noticed", "Showcase your creativity and business story."],
              [Trophy, "Win cash prize", "Take home €100 for the top-voted reel."],
              [UsersRound, "Build credibility", "Gain visibility and trust for your brand."],
            ].map(([Icon, title, description], index) => {
              const BenefitIcon = Icon as typeof Film;
              return (
                <div key={title as string} className={`flex gap-4 px-4 py-4 ${index > 0 ? "lg:border-l lg:border-white/20" : ""}`}>
                  <BenefitIcon className="mt-0.5 size-7 shrink-0 text-[#d6ff2c]" />
                  <div>
                    <h2 className="font-bold text-white">{title as string}</h2>
                    <p className="mt-1 text-sm leading-snug text-blue-100/75">{description as string}</p>
                  </div>
                </div>
              );
            })}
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
