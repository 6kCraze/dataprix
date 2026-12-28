"use client";
import { motion } from "motion/react";
import { useId, useState } from "react";
import { pct } from "@/components/charts/base";
import { duel, type Tyre } from "@/lib/model.mjs";
import type { Model } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND = [["SOFT", "Soft", "bg-tyre-soft"], ["MEDIUM", "Medium", "bg-tyre-medium"], ["HARD", "Hard", "bg-tyre-hard"]] as const;

/** Pick any two tyres and see the odds of a pass after a restart. The car behind closes in as its chance goes up. */
export function Duel({ model }: { model: Model }) {
  const [ahead, setAhead] = useState<Tyre>({ compound: "HARD", age: 45 }), [behind, setBehind] = useState<Tyre>({ compound: "SOFT", age: 8 }), [laps, setLaps] = useState(1);
  const r = duel(model, ahead, behind, laps);
  return (
    <figure className="night asphalt overflow-hidden text-ink" id="duel">
      <div className="kerb h-3" />
      <div className="wrap pt-14 md:pt-20">
        <div className="grid items-end gap-x-12 gap-y-5 lg:grid-cols-[1fr_1fr]"><h3 className="display text-[clamp(3.2rem,8vw,7.25rem)]">Try any restart</h3><p className="max-w-[52ch] text-[18px] leading-[1.5] text-soft">Two equally fast cars, nose to tail, when the safety car goes in. It opens on the real tyres from Abu Dhabi.</p></div>
        <div className="relative mt-10 h-[clamp(96px,13.6vw,205px)]" aria-hidden>
          <span className="absolute inset-x-[-50vw] bottom-[13%] h-px bg-white/30" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cars/ham-side.webp" alt="" className="absolute right-0 bottom-[10%] w-[47%]" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img src="/cars/ver-side.webp" alt="" className="absolute bottom-0 w-[47%] drop-shadow-[0_6px_8px_rgb(0_0_0/0.6)]" initial={false} animate={{ left: `${r.mid * 66}%` }} transition={{ type: "spring", stiffness: 60, damping: 17 }} />
        </div>
        <div className="grid gap-px border-t border-line-strong bg-line-strong md:grid-cols-[1fr_0.9fr_1fr]">
          <Side title="Car behind" tyre={behind} set={setBehind} />
          <div className="flex flex-col justify-between gap-8 bg-[#1b1e22] px-1 py-7 md:px-8">
            <div aria-live="polite"><div className="figure-xl text-[clamp(6rem,11vw,10rem)] text-sc">{pct(r.mid)}</div><p className="mt-4 text-[18px] font-bold">chance the car behind gets past</p><p className="mt-1 text-[16px] text-soft">Between {pct(r.low)} and {pct(r.high)} fits the evidence.</p></div>
            <Slider label="Laps of racing left" value={laps} min={1} max={5} onChange={setLaps} />
          </div>
          <Side title="Car in front" tyre={ahead} set={setAhead} />
        </div>
      </div>
      <div className="kerb h-3" />
    </figure>
  );
}

function Side({ title, tyre, set }: { title: string; tyre: Tyre; set: (t: Tyre) => void }) {
  const worn = tyre.age < 8 ? 0 : tyre.age < 20 ? 1 : 2;
  return (
    <div className="bg-[#1b1e22] px-1 py-7 md:px-8">
      <div className="flex items-center justify-between gap-4"><p className="display text-[2.4rem]">{title}</p>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/tyres/${tyre.compound.toLowerCase()}-${worn}.webp`} alt="" className="w-[104px] drop-shadow-[0_12px_12px_rgb(0_0_0/0.6)]" /></div>
      <div className="mt-6 grid grid-cols-3 gap-1.5" role="group" aria-label={`${title}: tyre`}>{KIND.map(([k, n, c]) => <button key={k} onClick={() => set({ ...tyre, compound: k })} aria-pressed={tyre.compound === k} className={cn("flex h-12 items-center justify-center gap-2 rounded-[3px] border border-line-strong text-[16px] font-bold text-soft transition-colors hover:text-ink", tyre.compound === k && "border-ink bg-ink text-bg hover:text-bg")}><span className={cn("size-3 rounded-full ring-1 ring-black/30", c)} />{n}</button>)}</div>
      <div className="mt-6"><Slider label="Laps on the tyre" value={tyre.age} min={1} max={45} onChange={(age) => set({ ...tyre, age })} /></div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = useId();
  return <div><div className="flex items-end justify-between text-[16px]"><label htmlFor={id} className="font-semibold text-soft">{label}</label><b className="figure-xl text-[2.2rem]">{value}</b></div><input id={id} type="range" className="scrub mt-2" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ "--p": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} /></div>;
}
