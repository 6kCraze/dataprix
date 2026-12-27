"use client";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { pct } from "@/components/charts/base";
import { BlurFade } from "@/components/ui/blur-fade";
import type { Model } from "@/lib/types";

/** The whole project in one screen: the answer, and the steps that led to it. */
export function Investigation({ model }: { model: Model }) {
  const m = model.meta, t = model.answer.table, r = model.restarts.backtest, ty = model.tyres.backtest, better = (r.log_loss_base - r.log_loss_model) / r.log_loss_base;
  const steps = [
    { id: "data", title: "Collect", figure: m.laps.toLocaleString("en-US"), unit: "laps", text: `Every race from ${m.first_year} to ${m.last_year}, pulled from three sources into one database and checked against official results.` },
    { id: "tyre-model", title: "Measure tyre wear", figure: ty.stops.toLocaleString("en-US"), unit: "pit stops to test on", text: "A regression that compares cars on the same lap of the same race, so fuel and weather cancel out." },
    { id: "calibration", title: "Predict overtakes", figure: pct(better), unit: "less error than a plain average", text: "A logistic regression for who gets past at a restart, scored only on races it had never seen." },
    { id: "decision", title: "Simulate the call", figure: String(m.refits), unit: "refits", text: "Every safety car length, with Verstappen always picking his best reply, repeated on reshuffled races to measure doubt." },
  ];
  return (
    <section id="answer" className="wrap pt-24">
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
        <h2 className="text-[clamp(2.1rem,4.6vw,3.6rem)] leading-[1.02] font-extrabold">The short answer: probably not</h2>
        <p className="text-[17px] leading-relaxed text-soft">Staying out gave Hamilton about a {pct(t.stay.estimate)} chance of the title. Stopping would have given him about {pct(t.pit.estimate)}. Nobody can rerun a race, so I worked that out from what happened in {m.races} others. Here is how.</p>
      </div>
      <ol className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{steps.map((s, i) => (
        <li key={s.id}><BlurFade inView delay={i * 0.07} direction="up" className="h-full">
          <Link href={`/research#${s.id}`} className="panel group flex h-full flex-col p-5 transition-colors hover:border-line-strong">
            <span className="flex items-center justify-between"><span className="text-[17px] font-bold">{i + 1}. {s.title}</span><ArrowUpRight className="size-4 text-dim transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" /></span>
            <span className="mt-5 text-[34px] leading-none font-extrabold">{s.figure}</span><span className="mt-1.5 text-[14px] text-soft">{s.unit}</span>
            <span className="mt-4 border-t border-line pt-4 text-[14.5px] leading-relaxed text-soft">{s.text}</span>
          </Link></BlurFade></li>))}</ol>
    </section>
  );
}
