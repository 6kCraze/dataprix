"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Calibration, FreshTyres, KeptPlace, TyreWear } from "@/components/charts/Evidence";
import { LapCharts } from "@/components/charts/LapCharts";
import { WhatIfs } from "@/components/charts/TheBet";
import { Replay } from "@/components/replay/Replay";
import { Built } from "@/components/sections/Built";
import { Decision } from "@/components/sections/Decision";
import { Duel } from "@/components/sections/Duel";
import { Engineer, type Reply } from "@/components/sections/Engineer";
import { Investigation } from "@/components/sections/Investigation";
import { BlurFade } from "@/components/ui/blur-fade";
import { Clock, useJson } from "@/lib/replay";
import type { Lap, Model } from "@/lib/types";

const H2 = "text-[clamp(2.1rem,4.6vw,3.6rem)] leading-[1.02] font-extrabold";

export function Home({ model, examples, score }: { model: Model; examples: Reply[]; score: { right: number; asked: number } }) {
  const lap = useJson<Lap>("/data/lap58.json");
  const clock = useMemo(() => (lap ? new Clock(lap.drivers.HAM.t[lap.drivers.HAM.t.length - 1]) : null), [lap]);
  const corner = lap?.checkpoints.find((c) => c.label === "Turn 16")?.gap;
  return (
    <main>
      <Replay lap={lap} clock={clock} />
      <Investigation model={model} />
      <section id="lap" className="wrap pt-28">
        <div className="grid gap-x-12 gap-y-5 lg:grid-cols-[1fr_1fr]">
          <h2 className={H2}>The famous pass didn&rsquo;t settle it</h2>
          <div className="space-y-4 text-[17px] leading-relaxed text-soft">
            <p>Everyone remembers Verstappen diving past at Turn 5. But Hamilton fought back down the next two straights, and at the end of the second sector official timing had them level to the thousandth of a second. The gap only opened for good from Turn 9.</p>
            {corner && <p>The winning margin flatters Verstappen too. Hamilton slowed before the line. At the last corner the gap was about {corner.toFixed(1)} seconds, not {lap!.checkpoints[lap!.checkpoints.length - 1].gap.toFixed(1)}.</p>}
          </div>
        </div>
        <div className="mt-10 min-h-[620px]">{lap && clock && <LapCharts lap={lap} clock={clock} />}</div>
      </section>
      <Decision model={model} />
      <section id="evidence" className="wrap pt-28">
        <h2 className={H2}>The evidence</h2>
        <p className="mt-5 max-w-[66ch] text-[17px] leading-relaxed text-soft">Four things decide a call like this: how fast tyres fade, who gets past at a restart, who keeps their place after stopping, and how long safety cars last. I measured each one across {model.meta.races} races.</p>
        <div className="mt-9 grid gap-4 lg:grid-cols-6">
          <BlurFade inView className="lg:col-span-4" direction="up"><TyreWear model={model} className="h-full" /></BlurFade>
          <BlurFade inView className="lg:col-span-2" delay={0.08} direction="up"><FreshTyres model={model} className="h-full" /></BlurFade>
          <BlurFade inView className="lg:col-span-3" direction="up"><KeptPlace model={model} className="h-full" /></BlurFade>
          <BlurFade inView className="lg:col-span-3" delay={0.08} direction="up"><Calibration model={model} className="h-full" /></BlurFade>
          <div className="lg:col-span-6"><WhatIfs model={model} /></div>
          <div className="lg:col-span-6"><Duel model={model} /></div>
        </div>
        <p className="mt-6 text-[16px] text-soft">Every step, with the queries behind it, is in the <Link href="/research" className="font-semibold text-ink underline decoration-ver decoration-2 underline-offset-4">research write-up</Link>. To look through any race yourself, open the <Link href="/explore" className="font-semibold text-ink underline decoration-ham decoration-2 underline-offset-4">race explorer</Link>.</p>
      </section>
      <Engineer examples={examples} score={score} />
      <Built model={model} />
    </main>
  );
}
