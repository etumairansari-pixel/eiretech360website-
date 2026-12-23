import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { ArrowRight, ExternalLink, MailCheck, Play, ShieldCheck, Trophy, UsersRound, Vote } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Turnstile } from "@/components/contest/Turnstile";
import { Shell } from "@/components/site/Shell";
import { ContestResult } from "@/components/contest/ContestResult";
import { contestCampaign, headFor } from "@/content";
import contestPrizeImage from "@/assets/contest-prize-100-winner.png";
import { mountReelPreview } from "@/lib/reel-preview";
import { castBrowserVote } from "@/lib/browser-vote";
import { emailVoting } from "@/lib/voting-mode";
import {
  castContestVote,
  contestIsConfigured,
  loadApprovedContestEntries,
  localVoting,
  showResults,
  resultMeta,
  platformLabel,
  requestContestEmailOtp,
  verifyContestEmailOtp,
  type ContestEntry,
} from "@/lib/contest";

const seo = {
  title: "Voting Zone | EireTech360 Brand Reel Challenge",
  description: "Explore approved business reels and vote for your favourite.",
  robots: "noindex, nofollow",
  ...(showResults && resultMeta),
};

export const Route = createFileRoute("/contest/vote")({
  head: () => headFor("contest-vote", seo),
  component: showResults ? ContestResult : VotePage,
});

function VotePage() {
  const [entries, setEntries] = useState<ContestEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ContestEntry | null>(null);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const busy = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; message: string; ok: boolean } | null>(null);

  async function vote(entry: ContestEntry) {
    if (emailVoting && !localVoting) {
      setSelected(entry);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setPending(entry.id);
    setNotice(null);
    try {
      const count = await castBrowserVote(entry.id, localVoting ? undefined : {
        base: (import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, ""),
        key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      });
      setEntries(current => current.map(item => item.id === entry.id ? { ...item, vote_count: count } : item));
      setNotice({ id: entry.id, ok: true, message: "Thank you! Your vote has been recorded." });
    } catch (error) {
      setNotice({ id: entry.id, ok: false, message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  useEffect(() => {
    let active = true;
    const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await loadApprovedContestEntries(25, page * 24);
      if (!active) return;
      setEntries(rows.slice(0, 24));
      setHasNext(rows.length > 24);
    } catch (reason) {
      if (active) setError(reason instanceof Error ? reason.message : "Voting entries could not be loaded.");
    } finally {
      if (active) setLoading(false);
    }
    };
    void refresh();
    return () => { active = false; };
  }, [page, refreshKey]);

  if (!contestCampaign.enabled) return <Navigate to="/" replace />;

  return (
    <Shell>
      <div className="contest-voting-page min-h-screen">
        <section className="relative overflow-hidden bg-[#071a40] px-6 pb-14 pt-36 text-white md:pb-20 md:pt-44">
          <div className="pointer-events-none absolute -right-28 -top-48 size-[32rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="pointer-events-none absolute -bottom-64 left-12 size-[30rem] rounded-full border-[2rem] border-[#19325f]" />
          <div className="relative mx-auto flex max-w-7xl flex-col gap-7 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="inline-flex items-center gap-2 border border-[#d6ff2c]/60 bg-[#0a2048] px-3 py-1.5 text-xs font-bold uppercase tracking-[.22em] text-[#d6ff2c]">
                <Vote className="size-4" /> Brand Reel Challenge
              </p>
              <h1 className="mt-4 max-w-3xl text-5xl font-extrabold leading-[.98] tracking-tight md:text-7xl">
                The <span className="text-[#d6ff2c]">Voting Zone.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-blue-100/80">
                {localVoting || !emailVoting
                  ? "Choose your favourite reel. One click casts your only vote across the contest."
                  : "Watch the approved business reels on their original platforms. Your verified email can cast one vote across the whole contest."}
              </p>
            </div>
            <div className="w-full shrink-0 border-2 border-[#ffcf31] bg-[#ffb300] p-4 text-[#071a40] sm:max-w-96 md:w-96">
              <div className="flex items-center justify-between gap-3">
                <p className="inline-flex items-center gap-2 text-sm font-extrabold uppercase tracking-[.13em]">
                  <Trophy className="size-5" fill="currentColor" /> Win €100
                </p>
                <span className="text-[10px] font-bold uppercase tracking-[.14em] text-[#071a40]/70">Cash prize</span>
              </div>
              <div className="mt-1 flex items-center gap-3">
                <img
                  src={contestPrizeImage}
                  alt="€100 winner prize"
                  className="h-24 w-40 shrink-0 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,.45)]"
                />
                <p className="text-sm font-bold leading-relaxed">
                  The top-voted reel takes home the prize.
                </p>
              </div>
              <Link
                to="/contest"
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#071a40] px-5 py-3 text-sm font-bold text-white transition hover:bg-white hover:text-[#071a40]"
              >
                <UsersRound size={17} /> Submit a reel <ArrowRight size={17} />
              </Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-6 py-12 md:py-18">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <p className="inline-flex items-center gap-2 text-sm text-slate-600">
              <ShieldCheck className="size-5 text-[#64a70b]" />
              {localVoting ? "Local preview · One vote per browser" : emailVoting ? "One verified email = one total vote" : "One vote across the entire contest"}
            </p>
            <button
              data-contest-refresh
              disabled={!!pending || loading}
              onClick={() => setRefreshKey((key) => key + 1)}
              className="text-sm font-bold text-[#156ac4] hover:text-[#0c4f9a]"
            >
              Refresh entries
            </button>
          </div>
          {(localVoting || !emailVoting) && (
            <p className="mb-5 text-sm text-slate-600">
              {localVoting && "Votes here only count locally. "}
              When you vote, we save a browser ID in cookies and local storage and check device and network details to prevent repeat votes.
            </p>
          )}
          {!localVoting && !contestIsConfigured ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              Local setup mode: approved entries will appear here once Supabase is connected and the
              Contest Hub migration is applied.
            </div>
          ) : null}
          {error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
              {error}
            </div>
          ) : null}
          {loading ? (
            <p data-contest-loading className="py-16 text-center text-sm text-slate-500">
              Loading approved reels…
            </p>
          ) : null}
          {!loading && !error && entries.length === 0 ? <EmptyVotingZone /> : null}
          <div data-contest-vote-list className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((entry) => (
              <ReelCard key={entry.id} entry={entry} onVote={() => void vote(entry)}
                pending={pending} notice={notice?.id === entry.id ? notice : null} />
            ))}
          </div>
          <div data-contest-pagination className="mt-8 flex items-center justify-center gap-4">
            <button data-contest-prev disabled={loading || page === 0} onClick={() => setPage(page - 1)} className="rounded-lg border px-4 py-3 font-bold disabled:opacity-40">Previous</button>
            <span data-contest-page aria-live="polite">Page {page + 1}</span>
            <button data-contest-next disabled={loading || !hasNext} onClick={() => setPage(page + 1)} className="rounded-lg border px-4 py-3 font-bold disabled:opacity-40">Next</button>
          </div>
        </section>
      </div>
      {emailVoting && !localVoting && selected ? (
        <VoteModal
          entry={selected}
          onClose={() => setSelected(null)}
          onVoted={(votes) => {
            setEntries((current) =>
              current.map((entry) =>
                entry.id === selected.id ? { ...entry, vote_count: votes } : entry,
              ),
            );
            setSelected(null);
          }}
        />
      ) : null}
    </Shell>
  );
}

function EmptyVotingZone() {
  return (
    <div className="grid min-h-64 place-items-center rounded-[1.75rem] border border-dashed border-slate-300 bg-white p-8 text-center">
      <div>
        <Play className="mx-auto size-10 text-[#156ac4]" strokeWidth={1.4} />
        <h2 className="mt-4 text-xl font-extrabold">The first approved reels are coming soon.</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
          Business submissions are reviewed before they appear here. Check back soon or submit your
          own public reel.
        </p>
        <Link
          to="/contest"
          className="mt-5 inline-flex items-center gap-2 font-bold text-[#156ac4]"
        >
          Submit a reel <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
}

function ReelCard({ entry, onVote, pending, notice }: {
  entry: ContestEntry;
  onVote: () => void;
  pending: string | null;
  notice: { message: string; ok: boolean } | null;
}) {
  const preview = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [notice]);
  useEffect(() => {
    if (preview.current) return mountReelPreview(preview.current, entry, platformLabel(entry.platform));
  }, [entry.id, entry.reel_url, entry.preview_url, entry.platform, entry.thumbnail_url, entry.age_restricted, entry.business_name]);
  return (
    <article className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-lg shadow-[#072052]/[.05]">
      <div ref={preview} className="contest-preview" />
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#156ac4]">
              {platformLabel(entry.platform)}
              {entry.category ? ` · ${entry.category}` : ""}
            </p>
            <h2 className="mt-2 text-xl font-extrabold leading-tight">{entry.business_name}</h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
            <Vote className="size-3.5" /> {entry.vote_count}
          </span>
        </div>
        <div className="mt-5 flex gap-2">
          <a
            href={entry.reel_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700 hover:border-[#156ac4] hover:text-[#156ac4]"
          >
            Watch <ExternalLink className="size-4" />
          </a>
          <button
            type="button"
            data-vote-entry={entry.id}
            data-vote-name={entry.business_name}
            disabled={pending !== null}
            onClick={onVote}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#156ac4] px-3 py-2.5 text-sm font-bold text-white hover:bg-[#0c4f9a]"
          >
            {pending === entry.id ? "Voting…" : "Vote"} <Vote className="size-4" />
          </button>
        </div>
        {notice && (
          <p ref={feedback} role="status" className="contest-vote-notice" data-success={notice.ok}>
            {notice.message}
          </p>
        )}
      </div>
    </article>
  );
}

function VoteModal({
  entry,
  onClose,
  onVoted,
}: {
  entry: ContestEntry;
  onClose: () => void;
  onVoted: (votes: number) => void;
}) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const onTurnstileVerify = useCallback((value: string) => setTurnstileToken(value), []);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      await requestContestEmailOtp(email, turnstileToken);
      setStage("code");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send a code.");
    } finally {
      setWorking(false);
    }
  }
  async function confirmVote(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      await verifyContestEmailOtp(email, token);
      const result = await castContestVote(entry.id);
      onVoted(result.voteCount);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not record your vote.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verify your vote"
      className="contest-vote-modal fixed inset-0 z-[100] grid place-items-center bg-[#071a40]/70 p-4 backdrop-blur-sm"
    >
      <div className="contest-vote-panel w-full max-w-md rounded-[1.5rem] p-6 shadow-2xl">
        <button
          onClick={onClose}
          className="float-right text-sm font-bold text-slate-500 hover:text-slate-900"
        >
          Close
        </button>
        <div className="clear-both">
          <MailCheck className="size-9 text-[#156ac4]" />
          <p className="mt-4 text-xs font-bold uppercase tracking-[.18em] text-[#156ac4]">
            One vote per email
          </p>
          <h2 className="mt-2 text-2xl font-extrabold">Vote for {entry.business_name}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {stage === "email"
              ? "Enter your email and we’ll send a 6-digit verification code. No password or profile is needed."
              : `Enter the code sent to ${email}.`}
          </p>
        </div>
        {stage === "email" ? (
          <form onSubmit={sendCode} className="mt-6 grid gap-4">
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@email.com"
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:border-[#156ac4] focus:ring-4 focus:ring-[#156ac4]/10"
              autoComplete="email"
            />
            <Turnstile onVerify={onTurnstileVerify} />
            <button
              disabled={working}
              className="rounded-xl bg-[#156ac4] px-4 py-3 font-bold text-white hover:bg-[#0c4f9a] disabled:opacity-60"
            >
              {working ? "Sending…" : "Send verification code"}
            </button>
          </form>
        ) : (
          <form onSubmit={confirmVote} className="mt-6 grid gap-4">
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={token}
              onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))}
              placeholder="6-digit code"
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xl font-bold tracking-[.35em] outline-none focus:border-[#156ac4] focus:ring-4 focus:ring-[#156ac4]/10"
              autoComplete="one-time-code"
            />
            <button
              type="submit"
              disabled={working}
              className="rounded-xl bg-[#64a70b] px-4 py-3 font-bold text-white hover:bg-[#528d09] disabled:opacity-60"
            >
              {working ? "Confirming…" : "Verify and cast my vote"}
            </button>
            <button
              type="button"
              onClick={() => setStage("email")}
              className="text-sm font-bold text-[#156ac4]"
            >
              Use another email
            </button>
          </form>
        )}
        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
