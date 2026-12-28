"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Calibration, FreshTyres, KeptPlace, TyreWear } from "@/components/charts/Evidence";
import { LapCharts } from "@/components/charts/LapCharts";
import { WhatIfs } from "@/components/charts/TheBet";
import { Race } from "@/components/race/Race";
import { Answer, Steps } from "@/components/sections/Answer";
import { Built } from "@/components/sections/Built";
import { Decision } from "@/components/sections/Decision";
import { Duel } from "@/components/sections/Duel";
import { Engineer, type Reply } from "@/components/sections/Engineer";
import { Clock, useJson } from "@/lib/replay";
import type { Lap, Model } from "@/lib/types";

const H2 = "display text-[clamp(3.4rem,8vw,7.25rem)]";

export function Home({ model, examples, score }: { model: Model; examples: Reply[]; score: { right: number; asked: number } }) {
  const lap = useJson<Lap>("/data/lap58.json");
  const clock = useMemo(() => (lap ? new Clock(lap.drivers.HAM.t[lap.drivers.HAM.t.length - 1]) : null), [lap]);
  const corner = lap?.checkpoints.find((c) => c.label === "Turn 16")?.gap;
  return (
    <main>
      <Race lap={lap} clock={clock} />
      <Answer model={model} />
      <Steps model={model} />
      <section id="lap" className="wrap pt-28 md:pt-36">
        <div className="grid items-end gap-x-14 gap-y-6 lg:grid-cols-[1.15fr_1fr]">
          <h2 className={H2}>The famous pass didn&rsquo;t settle it</h2>
          <div className="max-w-[60ch] space-y-4 text-[18px] leading-[1.5] text-soft">
            <p>Everyone remembers Verstappen diving past at Turn 5. But Hamilton fought back down the next two straights, and at the end of the second sector official timing had them level to the thousandth of a second. The gap only opened for good from Turn 9.</p>
            {corner && <p>The winning margin flatters Verstappen too. Hamilton slowed before the line. At the last corner the gap was about {corner.toFixed(1)} seconds, not {lap!.checkpoints[lap!.checkpoints.length - 1].gap.toFixed(1)}.</p>}
          </div>
        </div>
        <div className="mt-14 min-h-[820px]">{lap && clock && <LapCharts lap={lap} clock={clock} />}</div>
      </section>
      <Decision model={model} />
      <section id="evidence" className="pt-28 md:pt-36">
        <div className="wrap">
          <div className="grid items-end gap-x-14 gap-y-6 lg:grid-cols-[1.15fr_1fr]"><h2 className={H2}>The evidence</h2><p className="max-w-[60ch] text-[18px] leading-[1.5] text-soft">Four things decide a call like this: how fast tyres fade, who gets past at a restart, who keeps their place after stopping, and how long safety cars last. I measured each one across {model.meta.races} races.</p></div>
          <div className="mt-16 space-y-24 md:mt-24 md:space-y-32"><TyreWear model={model} /><FreshTyres model={model} /><KeptPlace model={model} /><Calibration model={model} /></div>
        </div>
        <div className="mt-28 md:mt-36"><Duel model={model} /></div>
        <div className="wrap py-28 md:py-36"><WhatIfs model={model} />
          <p className="mt-14 max-w-[70ch] text-[18px] leading-[1.5] text-soft">Every step, with the queries behind it, is in the <Link href="/research" className="link">research write-up</Link>. To look through any race yourself, open the <Link href="/explore" className="link">race explorer</Link>.</p></div>
      </section>
      <Engineer examples={examples} score={score} />
      <Built model={model} />
    </main>
  );
}
