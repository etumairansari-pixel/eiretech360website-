import { useEffect, useMemo, useState } from "react";
import { contestCampaign, linkTo } from "@/content";

type TimeLeft = { days: number; hours: number; minutes: number; seconds: number } | null;

function calculateTimeLeft(endsAt: string): TimeLeft {
  const end = Date.parse(endsAt);
  if (!Number.isFinite(end)) return null;
  const difference = Math.max(0, end - Date.now());
  return {
    days: Math.floor(difference / 86_400_000),
    hours: Math.floor((difference / 3_600_000) % 24),
    minutes: Math.floor((difference / 60_000) % 60),
    seconds: Math.floor((difference / 1_000) % 60),
  };
}

function useCampaignTime(endsAt: string) {
  const [time, setTime] = useState<TimeLeft>(null);

  useEffect(() => {
    // A blank or invalid date means the UI only shows “Deadline to be
    // announced”. Do not keep a one-second timer running in that case.
    if (!Number.isFinite(Date.parse(endsAt))) {
      setTime(null);
      return;
    }

    const update = () => setTime(calculateTimeLeft(endsAt));
    update();
    const interval = window.setInterval(update, 1_000);
    return () => window.clearInterval(interval);
  }, [endsAt]);

  return time;
}

export function ContestCountdown({ compact = false }: { compact?: boolean }) {
  const time = useCampaignTime(contestCampaign.endsAt);
  const hasDeadline = Boolean(contestCampaign.endsAt.trim() && time);
  const values = useMemo(
    () =>
      time
        ? [
            [time.days, "days"],
            [time.hours, "hrs"],
            [time.minutes, "min"],
            [time.seconds, "sec"],
          ]
        : [],
    [time],
  );

  if (!hasDeadline) {
    return (
      <span
        className={
          compact ? "text-[11px] font-semibold text-blue-100/75" : "text-sm text-blue-100/75"
        }
      >
        Deadline to be announced
      </span>
    );
  }

  return (
    <div
      className={`flex items-center ${compact ? "gap-1.5" : "gap-2"}`}
      aria-label="Time remaining in the contest"
    >
      {values.map(([value, label]) => (
        <span
          key={label}
          className={`grid rounded-lg border border-white/15 bg-white/10 text-center ${compact ? "min-w-9 px-1.5 py-1" : "min-w-13 px-2 py-2"}`}
        >
          <b
            className={
              compact ? "text-sm leading-none text-white" : "text-xl leading-none text-white"
            }
          >
            {String(value).padStart(2, "0")}
          </b>
          <small className="mt-1 text-[8px] font-bold uppercase tracking-[.12em] text-blue-100/70">
            {label}
          </small>
        </span>
      ))}
    </div>
  );
}

/** Homepage advertising strip. It is fully content-admin managed and vanishes when disabled. */
export function ContestCampaignBanner() {
  const target = contestCampaign.link.trim() || "/contest";
  const poster = contestCampaign.posterImage?.trim();
  if (!contestCampaign.enabled || !poster) return null;

  return (
    <section
      className="relative overflow-hidden bg-[#06163a] px-4 pb-5 pt-24 text-white md:px-8 md:pb-6 md:pt-28"
      aria-label="Current contest"
    >
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-2xl border border-white/15 bg-[#06163a] shadow-[0_20px_55px_rgba(0,0,0,.25)]">
        <a
          href={linkTo(target)}
          className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#d6ff2c]"
        >
          <img
            src={poster}
            alt={contestCampaign.posterAlt?.trim() || contestCampaign.title || "Current contest"}
            className="block aspect-[2.1/1] w-full object-cover object-center sm:aspect-[3/1] lg:aspect-[4.7/1]"
          />
        </a>
        {contestCampaign.endsAt.trim() ? (
          <div className="absolute bottom-3 left-3 rounded-xl border border-white/15 bg-[#06163a]/85 px-3 py-2 backdrop-blur-md sm:bottom-4 sm:left-4 sm:px-4">
            <p className="mb-1 text-[8px] font-bold uppercase tracking-[.16em] text-[#d6ff2c]">
              Contest closes in
            </p>
            <ContestCountdown compact />
          </div>
        ) : null}
      </div>
    </section>
  );
}
