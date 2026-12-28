"use client";
import { RotateCcw } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TheBet } from "@/components/charts/TheBet";
import { pct } from "@/components/charts/base";
import { playOnce, type Ending } from "@/lib/model.mjs";
import type { Model, Range } from "@/lib/types";
import { cn } from "@/lib/utils";

type Call = "pit" | "stay";
const SIDES: { id: Call; title: string; good: string; bad: string }[] = [
  { id: "pit", title: "Pit", good: "Fresh soft tyres for the restart.", bad: "Verstappen can stay out, and probably takes the lead." },
  { id: "stay", title: "Stay out", good: "Hamilton keeps the lead.", bad: "Verstappen can stop, and restarts right behind on fresh tyres." },
];

export function Decision({ model }: { model: Model }) {
  const [call, setCall] = useState<Call | null>(null), t = model.answer.table, s = model.setup;
  return (
    <section id="decision" className="pt-28 md:pt-36">
      <div className="wrap grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.1fr_1fr]">
        <h2 className="display text-[clamp(3.4rem,9.4vw,8.5rem)]">You make the call</h2>
        <p className="max-w-[60ch] text-[18px] leading-[1.5] text-soft">Lap {s.sc_lap} of {s.last_lap}. A crash has brought out the safety car, so everyone must slow down and queue. Hamilton leads by {s.lead.toFixed(1)} seconds on tyres that have done {s.ham_age} laps. He reaches the pit entry first, so whatever he does, Verstappen can do the opposite. Nobody knows how long the safety car will stay.</p>
      </div>
      <div className="mt-12 flex flex-col md:h-[min(82svh,820px)] md:min-h-[620px] md:flex-row">{SIDES.map((c) => <Half key={c.id} c={c} r={t[c.id]} call={call} pick={() => setCall(c.id)} />)}</div>
      <AnimatePresence>{call && (
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.45, ease: [0.16, 1, 0.3, 1] }} className="wrap mt-16 grid grid-cols-1 gap-x-14 gap-y-14 lg:grid-cols-[1fr_1.1fr]">
          <Endings model={model} call={call} /><TheBet model={model} />
        </motion.div>)}</AnimatePresence>
      <div className="wrap mt-16 grid gap-x-12 gap-y-8 border-t-[3px] border-ink pt-8 lg:grid-cols-[1fr_1.25fr]">
        <h3 className="display text-[clamp(2.6rem,5vw,4.6rem)]">A fair bet that lost</h3>
        <div className="max-w-[66ch] space-y-4 text-[18px] leading-[1.55] text-soft">
          <p>Staying out gave Hamilton about a {pct(t.stay.estimate)} chance and stopping about {pct(t.pit.estimate)}. The two ranges overlap a lot. I refitted everything {model.meta.refits} times on reshuffled races, and staying out came out better in {pct(1 - model.answer.pit_better_share)} of them.</p>
          <p>So Mercedes made a reasonable bet and lost it. With one lap of racing left, a car in Hamilton&rsquo;s position holds on about {pct(t.one_lap_left.estimate)} of the time. Losing from there was unlucky, but not a freak result.</p>
          <p>My first version of this called it a coin flip. Checking my own work turned up <Link href="/research#mistakes" className="link">three mistakes</Link>, and fixing them changed the answer.</p>
        </div>
      </div>
    </section>
  );
}

/** One choice, drawn as the piece of road it means: a painted pit box, or a lane that keeps moving. */
function Half({ c, r, call, pick }: { c: (typeof SIDES)[number]; r: Range; call: Call | null; pick: () => void }) {
  const on = call === c.id, pit = c.id === "pit";
  return (
    <button onClick={pick} aria-pressed={on} className={cn("asphalt group relative min-h-[560px] flex-1 overflow-hidden text-left transition-[flex-grow] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] outline-offset-[-6px] hover:md:grow-[1.35] focus-visible:md:grow-[1.35] md:min-h-0", on && "md:grow-[1.35]", pit && "bg-[#33383f] [background-blend-mode:screen]")}>
      {pit ? (
        <span aria-hidden className={cn("absolute top-1/2 right-[7%] h-[78%] w-[clamp(150px,19vw,290px)] -translate-y-1/2 border-[7px] border-b-0 border-sc transition-[transform,opacity] duration-700 group-hover:scale-[1.02]", call && !on && "opacity-30")}><span className="absolute inset-x-0 top-0 h-[7px] bg-sc" /><span className="display absolute -bottom-3 left-1/2 -translate-x-1/2 text-[5rem] text-sc">44</span></span>
      ) : (<>
        <span aria-hidden className="lane absolute inset-y-0 right-[calc(7%+clamp(190px,24vw,360px))] w-2 bg-[repeating-linear-gradient(180deg,#f4f6f8_0_70px,transparent_70px_150px)]" /><span aria-hidden className="kerb-v absolute inset-y-0 right-0 w-5" />
      </>)}
      <span aria-hidden className={cn("absolute top-1/2 right-[7%] flex h-[74%] w-[clamp(150px,19vw,290px)] items-center justify-center transition-transform duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]", pit ? (call ? (on ? "-translate-y-1/2" : "translate-y-[70%] opacity-70") : "-translate-y-[38%] group-hover:-translate-y-1/2") : "-translate-y-1/2 group-hover:-translate-y-[58%]", !pit && on && "-translate-y-[64%]")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/cars/ham-top.webp" alt="" className="w-[clamp(330px,42vw,640px)] max-w-none -rotate-90 drop-shadow-[-14px_0_12px_rgb(0_0_0/0.5)]" />
      </span>
      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(16_18_22/0.88)_10%,rgb(16_18_22/0.35)_62%,transparent)]" />
      <span className="relative flex h-full min-h-[560px] flex-col justify-between p-6 md:min-h-0 md:p-10">
        <span><span className="display block text-[clamp(4.4rem,8vw,7.6rem)]">{c.title}</span><span className="mt-5 block max-w-[14ch] md:max-w-[24ch] text-[19px] leading-[1.4] font-bold">{c.good}</span><span className="mt-1.5 block max-w-[15ch] md:max-w-[22ch] text-[19px] leading-[1.4] text-[#c4ccd6]">{c.bad}</span></span>
        {call ? (
          <motion.span initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: on ? 0.15 : 0.45, ease: [0.16, 1, 0.3, 1] }} className="block max-w-[330px]">
            <span className="figure-xl block text-[clamp(5.5rem,10vw,9.5rem)] text-sc">{pct(r.estimate)}</span><span className="mt-3 block text-[17px] font-bold">chance Hamilton finishes ahead</span>
            <span className="relative mt-4 block h-2 bg-white/20"><span className="kerb absolute inset-y-0" style={{ left: pct(r.low), right: `${100 - r.high * 100}%` }} /><span className="absolute -inset-y-1.5 w-1 -translate-x-1/2 bg-sc" style={{ left: `${r.estimate * 100}%` }} /></span>
            <span className="mt-2.5 block text-[15px] text-[#c4ccd6]">Anywhere from {pct(r.low)} to {pct(r.high)} fits the evidence (90% range).</span>
          </motion.span>
        ) : <span className="btn-sc self-start group-hover:bg-white">{pit ? "Bring him in" : "Leave him out"}</span>}
      </span>
    </button>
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
    <figure className="flex flex-col">
      <div className="flex items-start justify-between gap-6"><figcaption><h3 className="display text-[clamp(2.2rem,3.6vw,3.2rem)]">Play the ending 100 times</h3><p className="mt-3 max-w-[48ch] text-[16.5px] leading-[1.5] text-soft">Each car is the champion of one simulated finish, with a safety car length drawn from real races.</p></figcaption>
        <button onClick={roll} className="btn-ghost !h-11 shrink-0 !px-4 !text-[15px]"><RotateCcw className="size-4" />Again</button></div>
      <div className="mt-7 grid grid-cols-10 gap-[3px] sm:grid-cols-[repeat(20,minmax(0,1fr))]" onPointerLeave={() => setHot(null)}>{Array.from({ length: 100 }, (_, i) => { const r = seen[i]; return (
        <span key={i} data-ending onPointerEnter={() => setHot(i)} className={cn("relative grid aspect-[1/1.9] place-items-center overflow-hidden rounded-[2px] bg-tint transition-colors duration-200", r?.hamiltonAhead && "bg-ham", r && !r.hamiltonAhead && "bg-ver", hot === i && r && "z-10 scale-125 outline-[3px] outline-ink")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {r && <img src={r.hamiltonAhead ? "/cars/ham-mini.webp" : "/cars/ver-mini.webp"} alt="" className="absolute inset-[7%] h-[86%] w-[86%] object-contain" />}</span>); })}</div>
      <div className="mt-6 grid grid-cols-2 gap-6">{[[won, "Hamilton ahead", "bg-ham"], [seen.length - won, "Verstappen ahead", "bg-ver"]].map(([n, label, c]) => <p key={label as string} className="flex items-end gap-3"><b className="figure-xl min-w-[2ch] text-[3.6rem]">{n}</b><span className="flex items-center gap-2 pb-1 text-[16px] font-semibold"><span className={cn("size-3 rounded-[2px]", c)} />{label}</span></p>)}</div>
      <p className="mt-5 min-h-[3em] text-[15.5px] leading-[1.45] text-soft">{h ? `Safety car stayed ${h.scLaps}${h.scLaps === 6 ? " or more" : ""} ${h.scLaps === 1 ? "lap" : "laps"}, leaving ${h.racingLaps || "no"} ${h.racingLaps === 1 ? "lap" : "laps"} of racing. Verstappen ${h.reply === "pits" ? "stopped" : "stayed out"}. ${h.hamiltonAhead ? "Hamilton" : "Verstappen"} finished ahead.` : "Point at a car to see how that race ended."}</p>
    </figure>
  );
}
