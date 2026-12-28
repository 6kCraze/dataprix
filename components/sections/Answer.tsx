"use client";
import { ArrowUpRight } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { pct } from "@/components/charts/base";
import type { Model, Range } from "@/lib/types";

const EASE = [0.16, 1, 0.3, 1] as const;

/** The answer as a race: each choice drives as far as Hamilton's chance of finishing ahead. */
export function Answer({ model }: { model: Model }) {
  const m = model.meta, t = model.answer.table, box = useRef<HTMLDivElement>(null), go = useInView(box, { once: true, amount: 0.35 });
  return (
    <section id="answer" className="overflow-hidden bg-sc text-[#0d1117]">
      <div className="wrap pt-[14svh]">
        <h2 className="display -ml-[0.04em] text-[clamp(5.6rem,27vw,11rem)] leading-[0.78] md:text-[clamp(8rem,18.2vw,18rem)] md:whitespace-nowrap">Probably not.</h2>
        <div className="mt-8 grid gap-x-12 gap-y-4 text-[19px] leading-[1.5] md:mt-10 md:grid-cols-2 md:text-[22px]">
          <p className="max-w-[34ch] font-bold">Staying out gave Hamilton about a {pct(t.stay.estimate)} chance of the title. Stopping would have given him about {pct(t.pit.estimate)}.</p>
          <p className="max-w-[46ch]">Nobody can rerun a race, so I worked that out from what happened in {m.races} others. The ranges are wide, so nobody could have been sure on the night either.</p>
        </div>
      </div>
      <div ref={box} className="asphalt relative mt-12 md:mt-16">
        <div className="kerb h-3" />
        <Lane label="Stay out" r={t.stay} go={go} delay={0.1} />
        <div className="h-1 bg-[repeating-linear-gradient(90deg,#f4f6f8_0_52px,transparent_52px_104px)]" />
        <Lane label="Stop for new tyres" r={t.pit} go={go} delay={0.25} />
        <div className="kerb h-3" />
        <div className="chequer pointer-events-none absolute inset-y-3 right-0 w-[28px] md:w-[56px]" aria-hidden />
      </div>
      <p className="wrap py-7 text-[16px] font-semibold md:py-9">Each car stops at Hamilton&rsquo;s chance of finishing ahead, with the finish line at 100%. The striped kerb covers everything that fits the evidence (90% range).</p>
    </section>
  );
}

function Lane({ label, r, go, delay }: { label: string; r: Range; go: boolean; delay: number }) {
  const still = useReducedMotion(), at = Math.round(r.estimate * 100), [n, setN] = useState(0);
  useEffect(() => {
    if (!go) return; if (still) { setN(at); return; }
    let id = 0; const t0 = performance.now() + delay * 1000; const f = (now: number) => { const k = Math.max(0, Math.min(1, (now - t0) / 1900)); setN(Math.round(at * (1 - (1 - k) ** 4))); if (k < 1) id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  }, [go, at, delay, still]);
  const move = { duration: still ? 0 : 1.9, delay: still ? 0 : delay, ease: EASE };
  return (
    <div className="relative h-[190px] md:h-[250px]">
      <div className="absolute inset-y-0 left-0 w-[calc(100%-28px)] md:w-[calc(100%-56px)]">
        <div className="kerb absolute bottom-0 h-2 opacity-90" style={{ left: pct(r.low), right: `${100 - r.high * 100}%` }} />
        <motion.div className="absolute inset-y-0" initial={{ left: "-24%" }} animate={go ? { left: `${r.estimate * 100}%` } : undefined} transition={move}>
          <span className="absolute top-1/2 right-0 h-[46%] w-[120vw] -translate-y-1/2 bg-[linear-gradient(180deg,rgb(0_0_0/0.5)_0_16%,transparent_16%_84%,rgb(0_0_0/0.5)_84%)] [mask-image:linear-gradient(270deg,#000,transparent_60%)]" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cars/ham-top.webp" alt="" className="absolute top-1/2 right-0 w-[clamp(170px,22vw,330px)] max-w-none -translate-y-1/2 drop-shadow-[0_10px_10px_rgb(0_0_0/0.55)]" />
          <span className="figure-xl absolute top-1/2 left-[0.12em] hidden -translate-y-1/2 text-[clamp(4rem,9.6vw,9rem)] text-sc sm:block">{n}%</span>
        </motion.div>
        <p className="wrap absolute inset-x-0 top-4 flex items-baseline justify-between gap-4 text-[18px] font-extrabold md:top-5 md:text-[22px]"><span>{label}</span><span className="figure-xl text-[2.6rem] text-sc sm:hidden">{n}%</span></p>
        <span className="sr-only">{label}: {at}% chance of finishing ahead, with {pct(r.low)} to {pct(r.high)} fitting the evidence.</span>
      </div>
    </div>
  );
}

/** The four steps behind the number, each opening its part of the research. */
export function Steps({ model }: { model: Model }) {
  const m = model.meta, r = model.restarts.backtest, ty = model.tyres.backtest, better = (r.log_loss_base - r.log_loss_model) / r.log_loss_base;
  const steps = [
    { id: "data", title: "Collect every race", figure: m.laps.toLocaleString("en-US"), unit: "laps", text: `Every race from ${m.first_year} to ${m.last_year}, pulled from three sources into one database and checked against official results.` },
    { id: "tyre-model", title: "Measure tyre wear", figure: ty.stops.toLocaleString("en-US"), unit: "pit stops to test on", text: "A regression that compares cars on the same lap of the same race, so fuel and weather cancel out." },
    { id: "calibration", title: "Predict overtakes", figure: pct(better), unit: "less error than a plain average", text: "A logistic regression for who gets past at a restart, scored only on races it had never seen." },
    { id: "decision", title: "Simulate the call", figure: String(m.refits), unit: "refits", text: "Every safety car length, with Verstappen always picking his best reply, repeated on reshuffled races to measure doubt." },
  ];
  return (
    <section id="method" className="wrap pt-28 md:pt-36">
      <h2 className="display text-[clamp(3.2rem,8vw,7.25rem)]">How I worked it out</h2>
      <ol className="mt-10 border-t-[3px] border-ink">{steps.map((s, i) => (
        <li key={s.id} className="border-b border-line-strong"><Link href={`/research#${s.id}`} className="group relative grid items-center gap-x-8 gap-y-3 overflow-hidden px-1 py-7 transition-[padding,color] duration-300 hover:text-bg md:grid-cols-[1.15fr_0.8fr_1.3fr_auto] md:hover:px-6">
          <span className="absolute inset-0 -z-10 origin-left scale-x-0 bg-ink transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-x-100" aria-hidden />
          <span className="display text-[clamp(2.3rem,3.6vw,3.4rem)]"><span className="mr-3 text-dim transition-colors group-hover:text-sc">{i + 1}</span>{s.title}</span>
          <span><span className="figure-xl block text-[clamp(2.6rem,4vw,3.8rem)] transition-colors group-hover:text-sc">{s.figure}</span><span className="mt-1.5 block text-[15px] font-semibold">{s.unit}</span></span>
          <span className="max-w-[48ch] text-[17px] leading-[1.45] text-soft transition-colors group-hover:text-bg/80">{s.text}</span>
          <ArrowUpRight className="hidden size-7 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 md:block" />
        </Link></li>))}</ol>
    </section>
  );
}
