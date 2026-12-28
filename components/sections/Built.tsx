"use client";
import { ChartSpline, Database, Dices, Flag, Gauge, Layers, MessagesSquare, MonitorPlay, Radio } from "lucide-react";
import { forwardRef, useRef, type ReactNode } from "react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { Model } from "@/lib/types";
import { cn } from "@/lib/utils";

const Node = forwardRef<HTMLDivElement, { icon: ReactNode; title: string; text: string; strong?: boolean }>(({ icon, title, text, strong }, ref) => (
  <div ref={ref} className={cn("relative z-10 flex items-center gap-3 rounded-[3px] border border-line-strong bg-raised p-4", strong && "border-ink bg-ink text-bg [&_.text-soft]:text-bg/75")}><span className="shrink-0 [&_svg]:size-6">{icon}</span><span><span className="block text-[17px] leading-tight font-extrabold">{title}</span><span className="mt-0.5 block text-[15px] leading-snug text-soft">{text}</span></span></div>
));
Node.displayName = "Node";

export function Built({ model }: { model: Model }) {
  const box = useRef<HTMLDivElement>(null), r = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const links: [number, number][] = [[0, 3], [1, 3], [2, 3], [3, 4], [3, 5], [3, 6], [4, 7], [5, 7], [6, 8]], m = model.meta;
  return (
    <section id="built" className="wrap py-28 md:py-36">
      <h2 className="display text-[clamp(3.4rem,8vw,7.25rem)]">How it was built</h2>
      <p className="mt-7 max-w-[62ch] text-[18px] leading-[1.5] text-soft">Three free sources that describe races differently, one clean database, and models that are only trusted once they beat a simple guess on races they have never seen.</p>
      <dl className="mt-9 grid grid-cols-2 gap-x-8 gap-y-6 border-t-[3px] border-b border-t-ink border-b-line-strong py-8 md:grid-cols-4">
        {[[m.races, "races, every one from 2021 to 2026"], [m.laps, "laps cleaned and checked"], [m.pit_stops, "pit stops timed"], [m.refits, "refits to measure uncertainty"]].map(([n, label]) => <div key={label as string}><dt className="sr-only">{label}</dt><dd><NumberTicker value={n as number} className="figure-xl text-[clamp(3rem,5.6vw,5.2rem)] tracking-normal text-ink dark:text-ink" /><span className="mt-3 block text-[16px] font-semibold text-soft">{label}</span></dd></div>)}
      </dl>
      <div ref={box} className="relative mt-10 hidden grid-cols-[1fr_1fr_1.1fr_1fr] items-center gap-14 lg:grid">
        <div className="space-y-5"><Node ref={r[0]} icon={<Flag />} title="FastF1" text="Laps, tyres and telemetry, 2021 to 2022" /><Node ref={r[1]} icon={<Gauge />} title="OpenF1" text="Laps, tyres and stops, 2023 to 2026" /><Node ref={r[2]} icon={<Layers />} title="Jolpica" text="Official results, used to check the rest" /></div>
        <Node ref={r[3]} strong icon={<Database />} title="One database" text="DuckDB, 8 tables, rebuilt in seconds" />
        <div className="space-y-5"><Node ref={r[4]} icon={<ChartSpline />} title="Tyre model" text="Same-lap comparisons, tested on unseen races" /><Node ref={r[5]} icon={<Dices />} title="Restart and decision model" text="Odds, best replies and uncertainty" /><Node ref={r[6]} icon={<Radio />} title="Race engineer" text="Plain English to SQL, read-only and guarded" /></div>
        <div className="space-y-16"><Node ref={r[7]} strong icon={<MonitorPlay />} title="This site" text="The same model runs in your browser" /><Node ref={r[8]} icon={<MessagesSquare />} title="Live questions" text="Answers with the query shown" /></div>
        {links.map(([a, b], i) => <AnimatedBeam key={i} containerRef={box} fromRef={r[a]} toRef={r[b]} duration={4 + (i % 3)} delay={i * 0.35} pathColor="#0d1117" pathOpacity={0.45} pathWidth={2} gradientStartColor="#ee6a0c" gradientStopColor="#ffd60a" />)}
      </div>
      <div className="mt-20 border-t-[3px] border-ink">
        {[["The first version failed", "My first tyre model treated fuel as a trend over the race. On unseen races it did worse than guessing the average, because fuel and tyre age change together every lap. Comparing cars on the same lap fixed it."],
          ["Then I tried to break it", "Checking the decision model turned up three mistakes, including one where it peeked at laps it was meant to predict. Fixing them moved the answer from a coin flip to a lean towards staying out. Abu Dhabi's own ending is kept out of the evidence."],
          ["What it can't tell you", "Telemetry shows what happened, not what a driver intended. Late safety cars are rare, so the ranges are wide. The replay keeps the cars side by side for clarity: the data has one line for both."]].map(([t, b]) => <div key={t} className="grid gap-x-12 gap-y-3 border-b border-line-strong py-7 md:grid-cols-[1fr_1.5fr]"><h3 className="display text-[clamp(2.2rem,3.6vw,3.2rem)]">{t}</h3><p className="max-w-[66ch] text-[18px] leading-[1.5] text-soft">{b}</p></div>)}
      </div>
    </section>
  );
}
