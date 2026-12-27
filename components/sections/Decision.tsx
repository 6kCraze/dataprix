"use client";
import { ArrowRight, RotateCcw } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TheBet } from "@/components/charts/TheBet";
import { pct } from "@/components/charts/base";
import { BorderBeam } from "@/components/ui/border-beam";
import { MagicCard } from "@/components/ui/magic-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { playOnce, type Ending } from "@/lib/model.mjs";
import type { Model } from "@/lib/types";
import { cn } from "@/lib/utils";

type Call = "pit" | "stay";
const CARDS: { id: Call; title: string; good: string; bad: string }[] = [
  { id: "pit", title: "Pit", good: "Fresh soft tyres for the restart.", bad: "Verstappen can stay out, and probably takes the lead." },
  { id: "stay", title: "Stay out", good: "Hamilton keeps the lead.", bad: "Verstappen can stop, and restarts right behind on fresh tyres." },
];

export function Decision({ model }: { model: Model }) {
  const [call, setCall] = useState<Call | null>(null), t = model.answer.table, s = model.setup;
  return (
    <section id="decision" className="wrap pt-28">
      <h2 className="text-[clamp(2.1rem,4.6vw,3.6rem)] leading-[1.02] font-extrabold">You make the call</h2>
      <p className="mt-5 max-w-[66ch] text-[17px] leading-relaxed text-soft">
        Lap {s.sc_lap} of {s.last_lap}. A crash has brought out the safety car, so everyone must slow down and queue. Hamilton leads by {s.lead.toFixed(1)} seconds on tyres that have done {s.ham_age} laps. He reaches the pit entry first, so whatever he does, Verstappen can do the opposite. Nobody knows how long the safety car will stay.
      </p>
      <div className="mt-9 grid gap-4 md:grid-cols-2">
        {CARDS.map((c) => {
          const on = call === c.id, r = t[c.id];
          return (
            <button key={c.id} onClick={() => setCall(c.id)} aria-pressed={on} className="group relative overflow-hidden rounded-2xl text-left transition-transform duration-200 active:scale-[0.99]">
              <MagicCard className="h-full rounded-2xl" gradientColor="#1a2230" gradientFrom={c.id === "pit" ? "#e07b16" : "#14a89a"} gradientTo="#eef2f7" gradientOpacity={0.7}>
                <div className="relative p-6 md:p-8">
                  <div className="flex items-start justify-between gap-4"><span className="text-[clamp(2rem,3.6vw,3rem)] leading-none font-extrabold" style={{ fontStretch: "118%" }}>{c.title}</span>
                    <span className={cn("grid size-11 place-items-center rounded-full border border-line-strong transition-colors group-hover:bg-ink group-hover:text-[#0a0d12]", on && "bg-ink text-[#0a0d12]")}><ArrowRight className="size-5" /></span></div>
                  <p className="mt-5 text-[16px]">{c.good}</p><p className="mt-1 text-[16px] text-soft">{c.bad}</p>
                  <AnimatePresence>{call && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: on ? 0 : 0.35 }} className="overflow-hidden">
                      <div className="mt-6 border-t border-line pt-5">
                        <div className="flex items-baseline gap-3"><span className="text-[56px] leading-none font-extrabold whitespace-nowrap"><NumberTicker value={Math.round(r.estimate * 100)} className="tracking-tight text-ink dark:text-ink" />%</span><span className="text-[15px] text-soft">chance Hamilton finishes ahead</span></div>
                        <Interval r={r} color={c.id === "stay" ? "var(--color-ham)" : "#c3cede"} />
                      </div>
                    </motion.div>)}</AnimatePresence>
                </div>
              </MagicCard>
              {on && <BorderBeam size={160} duration={8} colorFrom="#e07b16" colorTo="#14a89a" borderWidth={2} />}
            </button>
          );
        })}
      </div>
      <AnimatePresence>{call && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.5 }} className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr]">
          <Endings model={model} call={call} /><TheBet model={model} />
        </motion.div>)}</AnimatePresence>
      <div className="mt-4 panel p-6 md:p-9">
        <h3 className="max-w-[26ch] text-[clamp(1.6rem,3vw,2.4rem)] leading-tight font-extrabold">So, should he have pitted? Probably not, but nobody could be sure.</h3>
        <div className="mt-4 grid gap-x-10 gap-y-4 text-[16.5px] leading-relaxed text-soft md:grid-cols-2">
          <p>Staying out gave Hamilton about a {pct(t.stay.estimate)} chance and stopping about {pct(t.pit.estimate)}. The two ranges overlap a lot. I refitted everything {model.meta.refits} times on reshuffled races, and staying out came out better in {pct(1 - model.answer.pit_better_share)} of them.</p>
          <p>So Mercedes made a reasonable bet and lost it. With one lap of racing left, a car in Hamilton&rsquo;s position holds on about {pct(t.one_lap_left.estimate)} of the time. Losing from there was unlucky, but not a freak result.</p>
          <p className="md:col-span-2">My first version of this called it a coin flip. Checking my own work turned up <Link href="/research#mistakes" className="font-semibold text-ink underline decoration-ver decoration-2 underline-offset-4">three mistakes</Link>, and fixing them changed the answer.</p>
        </div>
      </div>
    </section>
  );
}

function Interval({ r, color }: { r: { estimate: number; low: number; high: number }; color: string }) {
  return (
    <div className="mt-4">
      <div className="relative h-2.5 rounded-full bg-white/8"><div className="absolute inset-y-0 rounded-full opacity-40" style={{ left: pct(r.low), right: `${100 - r.high * 100}%`, background: color }} /><div className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${r.estimate * 100}%` }} /></div>
      <p className="mt-2.5 text-[13.5px] text-dim">Anywhere from {pct(r.low)} to {pct(r.high)} fits the evidence (90% range).</p>
    </div>
  );
}

function Endings({ model, call }: { model: Model; call: Call }) {
  const [runs, setRuns] = useState<Ending[]>([]), [shown, setShown] = useState(0), [hot, setHot] = useState<number | null>(null), still = useReducedMotion(), timer = useRef(0);
  const roll = () => { setRuns(Array.from({ length: 100 }, () => playOnce(model, call))); setShown(still ? 100 : 0); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(roll, [call]);
  useEffect(() => { if (shown >= 100 || !runs.length) return; timer.current = window.setTimeout(() => setShown((n) => Math.min(100, n + 2)), 26); return () => clearTimeout(timer.current); }, [shown, runs]);
  const seen = runs.slice(0, shown), won = seen.filter((r) => r.hamiltonAhead).length, h = hot !== null ? seen[hot] : null;
  return (
    <figure className="panel flex flex-col p-5 md:p-6">
      <div className="flex items-start justify-between gap-4"><figcaption><h3 className="text-[19px] font-bold">Play the ending 100 times</h3><p className="mt-1.5 text-[14.5px] leading-relaxed text-soft">Each square is one simulated finish, with a safety car length drawn from real races.</p></figcaption>
        <button onClick={roll} className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-line-strong px-3.5 text-sm font-semibold transition-colors hover:bg-white/8"><RotateCcw className="size-4" />Again</button></div>
      <div className="mt-5 grid grid-cols-10 gap-1.5" onPointerLeave={() => setHot(null)}>{Array.from({ length: 100 }, (_, i) => { const r = seen[i]; return (
        <span key={i} onPointerEnter={() => setHot(i)} className={cn("aspect-square rounded-[5px] transition-colors duration-200", !r && "bg-white/5", r?.hamiltonAhead && "bg-ham", r && !r.hamiltonAhead && "bg-ver", hot === i && r && "ring-2 ring-ink")} />); })}</div>
      <div className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[14px] whitespace-nowrap sm:text-[15px]"><span className="flex items-center gap-2"><span className="size-3 rounded-[3px] bg-ham" /><b>{won}</b> Hamilton ahead</span><span className="flex items-center gap-2"><span className="size-3 rounded-[3px] bg-ver" /><b>{seen.length - won}</b> Verstappen ahead</span></div>
      <p className="mt-3 min-h-[2.6em] text-[13.5px] leading-snug text-dim">{h ? `Safety car stayed ${h.scLaps}${h.scLaps === 6 ? " or more" : ""} ${h.scLaps === 1 ? "lap" : "laps"}, leaving ${h.racingLaps || "no"} ${h.racingLaps === 1 ? "lap" : "laps"} of racing. Verstappen ${h.reply === "pits" ? "stopped" : "stayed out"}. ${h.hamiltonAhead ? "Hamilton" : "Verstappen"} finished ahead.` : "Point at a square to see how that race ended."}</p>
    </figure>
  );
}
