import { ArrowUpRight, Trophy } from "lucide-react";
import { Shell } from "@/components/site/Shell";
import { runnerUp, winner } from "../../../supabase/functions/_shared/contest-result";

export function ContestResult() {
  return (
    <Shell>
      <section data-contest-result className="bg-[#0c193a] px-6 pb-20 pt-28 text-white md:pt-40">
        <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1fr_38%] lg:gap-24">
          <div>
            <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.18em] text-[#e3ff43] sm:text-sm">
              <Trophy aria-hidden="true" className="size-6 shrink-0" /> Brand Reel Challenge
            </p>
            <h1 className="mt-6 text-[clamp(2.25rem,6vw,5.5rem)] font-bold leading-[1.03] tracking-tighter text-white">
              {winner.name} <span className="block text-[#e3ff43]">wins {winner.prize}!</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-200 md:text-lg">
              Congratulations to {winner.name} for winning the cash prize with the most votes.
              Thank you to everyone who entered and voted.
            </p>
            <a className="mt-7 inline-flex items-center gap-5 bg-[#e3ff43] px-5 py-4 font-bold text-[#0c193a] hover:bg-white focus-visible:outline-offset-4"
              href={winner.reel} target="_blank" rel="noopener noreferrer">
              Watch the winning reel <ArrowUpRight aria-hidden="true" size={20} />
            </a>
            <div className="mt-10 max-w-lg">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-white">Final results</h2>
              <ol className="divide-y divide-white/20 border-y border-white/20">
                {[winner, runnerUp].map((entry, index) => (
                  <li key={entry.name} className="flex items-center gap-3 py-4 font-semibold first:text-[#e3ff43]">
                    <span className="font-mono text-sm">0{index + 1}</span>
                    {entry.name}
                    <span className="ml-auto whitespace-nowrap">{entry.votes} {entry.votes === 1 ? "vote" : "votes"}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-sm text-slate-300">Voting and submissions are closed.</p>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[410px]">
            <div aria-hidden="true" className="absolute inset-0 rotate-3 bg-[#e3ff43]" />
            <iframe
              className="relative block h-[min(152vw,660px)] w-full border-0 bg-white"
              title={`Winning reel by ${winner.name} on Instagram`}
              src={`${winner.reel}embed/`}
              allow="encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
            />
          </div>
        </div>
      </section>
    </Shell>
  );
}
