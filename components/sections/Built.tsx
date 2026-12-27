"use client";
import { Bot, ChartSpline, Database, Dices, Flag, Gauge, Layers, MonitorPlay } from "lucide-react";
import { forwardRef, useRef, type ReactNode } from "react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { Model } from "@/lib/types";
import { cn } from "@/lib/utils";

const Node = forwardRef<HTMLDivElement, { icon: ReactNode; title: string; text: string; strong?: boolean }>(({ icon, title, text, strong }, ref) => (
  <div ref={ref} className={cn("relative z-10 flex items-center gap-3 rounded-xl border border-line bg-[#11161e] p-3.5", strong && "border-line-strong bg-[#18202b]")}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/7 [&_svg]:size-[18px]">{icon}</span><span><span className="block text-[14.5px] leading-tight font-bold">{title}</span><span className="mt-0.5 block text-[13px] leading-snug text-soft">{text}</span></span></div>
));
Node.displayName = "Node";

export function Built({ model }: { model: Model }) {
  const box = useRef<HTMLDivElement>(null), r = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const links: [number, number][] = [[0, 3], [1, 3], [2, 3], [3, 4], [3, 5], [3, 6], [4, 7], [5, 7], [6, 8]], m = model.meta;
  return (
    <section id="built" className="wrap pt-28">
      <h2 className="text-[clamp(2.1rem,4.6vw,3.6rem)] leading-[1.02] font-extrabold">How it was built</h2>
      <p className="mt-5 max-w-[66ch] text-[17px] leading-relaxed text-soft">Three free sources that describe races differently, one clean database, and models that are only trusted once they beat a simple guess on races they have never seen.</p>
      <dl className="mt-9 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-7 md:grid-cols-4">
        {[[m.races, "races, every one from 2021 to 2026"], [m.laps, "laps cleaned and checked"], [m.pit_stops, "pit stops timed"], [m.refits, "refits to measure uncertainty"]].map(([n, label]) => <div key={label as string}><dt className="sr-only">{label}</dt><dd><NumberTicker value={n as number} className="text-[38px] leading-none font-extrabold tracking-tight text-ink dark:text-ink" /><span className="mt-1.5 block text-[14.5px] text-soft">{label}</span></dd></div>)}
      </dl>
      <div ref={box} className="relative mt-10 hidden grid-cols-[1fr_1fr_1.1fr_1fr] items-center gap-14 lg:grid">
        <div className="space-y-5"><Node ref={r[0]} icon={<Flag />} title="FastF1" text="Laps, tyres and telemetry, 2021 to 2022" /><Node ref={r[1]} icon={<Gauge />} title="OpenF1" text="Laps, tyres and stops, 2023 to 2026" /><Node ref={r[2]} icon={<Layers />} title="Jolpica" text="Official results, used to check the rest" /></div>
        <Node ref={r[3]} strong icon={<Database />} title="One database" text="DuckDB, 8 tables, rebuilt in seconds" />
        <div className="space-y-5"><Node ref={r[4]} icon={<ChartSpline />} title="Tyre model" text="Same-lap comparisons, tested on unseen races" /><Node ref={r[5]} icon={<Dices />} title="Restart and decision model" text="Odds, best replies and uncertainty" /><Node ref={r[6]} icon={<Bot />} title="Race engineer" text="Plain English to SQL, read-only and guarded" /></div>
        <div className="space-y-16"><Node ref={r[7]} strong icon={<MonitorPlay />} title="This site" text="The same model runs in your browser" /><Node ref={r[8]} icon={<Bot />} title="Live questions" text="Answers with the query shown" /></div>
        {links.map(([a, b], i) => <AnimatedBeam key={i} containerRef={box} fromRef={r[a]} toRef={r[b]} duration={4 + (i % 3)} delay={i * 0.35} pathColor="#5b6b82" pathOpacity={0.35} pathWidth={1.5} gradientStartColor="#14a89a" gradientStopColor="#e07b16" />)}
      </div>
      <div className="mt-10 grid gap-x-10 gap-y-7 md:grid-cols-3">
        {[["The first version failed", "My first tyre model treated fuel as a trend over the race. On unseen races it did worse than guessing the average, because fuel and tyre age change together every lap. Comparing cars on the same lap fixed it."],
          ["Then I tried to break it", "Checking the decision model turned up three mistakes, including one where it peeked at laps it was meant to predict. Fixing them moved the answer from a coin flip to a lean towards staying out. Abu Dhabi's own ending is kept out of the evidence."],
          ["What it can't tell you", "Telemetry shows what happened, not what a driver intended. Late safety cars are rare, so the ranges are wide. The replay keeps the cars side by side for clarity: the data has one line for both."]].map(([t, b]) => <div key={t}><h3 className="text-[17px] font-bold">{t}</h3><p className="mt-2 text-[15px] leading-relaxed text-soft">{b}</p></div>)}
      </div>
    </section>
  );
}
