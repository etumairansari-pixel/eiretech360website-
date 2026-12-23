import { Trophy } from "lucide-react";
import { Shell } from "@/components/site/Shell";
import { winner } from "../../../supabase/functions/_shared/contest-result";

export function ContestResult() {
  return (
    <Shell>
      <section
        data-contest-result
        className="grid min-h-[80svh] place-items-center bg-[#0c193a] px-5 pb-20 pt-40 text-center text-white"
      >
        <div>
          <p className="flex items-center justify-center gap-3 text-xs font-bold uppercase tracking-[0.18em] text-[#e3ff43] sm:text-sm">
            <Trophy aria-hidden="true" className="size-6 shrink-0" /> Brand Reel Challenge
          </p>
          <h1 className="mt-6 text-[clamp(2rem,10vw,6.5rem)] font-bold leading-[1.05] tracking-tighter text-white">
            {winner.name} <span className="block text-[#e3ff43]">Wins {winner.prize}!</span>
          </h1>
        </div>
      </section>
    </Shell>
  );
}
