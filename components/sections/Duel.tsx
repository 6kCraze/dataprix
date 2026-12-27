"use client";
import { useId, useState } from "react";
import { pct } from "@/components/charts/base";
import { duel, type Tyre } from "@/lib/model.mjs";
import type { Model } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND = [["SOFT", "Soft", "bg-tyre-soft"], ["MEDIUM", "Medium", "bg-tyre-medium"], ["HARD", "Hard", "bg-tyre-hard"]] as const;

/** Pick any two tyres and see the odds of a pass after a restart. */
export function Duel({ model, className }: { model: Model; className?: string }) {
  const [ahead, setAhead] = useState<Tyre>({ compound: "HARD", age: 45 }), [behind, setBehind] = useState<Tyre>({ compound: "SOFT", age: 8 }), [laps, setLaps] = useState(1);
  const r = duel(model, ahead, behind, laps);
  return (
    <figure className={cn("panel p-5 md:p-7", className)}>
      <h3 className="text-[19px] font-bold">Try any restart</h3><p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-soft">Two equally fast cars, nose to tail, when the safety car goes in. It opens on the real tyres from Abu Dhabi.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr_1.1fr]">
        <Side title="Car in front" tyre={ahead} set={setAhead} /><Side title="Car behind" tyre={behind} set={setBehind} />
        <div className="flex flex-col justify-between rounded-xl border border-line bg-raised/60 p-5">
          <div><Slider label="Laps of racing left" value={laps} min={1} max={5} onChange={setLaps} /></div>
          <div className="mt-6" aria-live="polite"><div className="text-[52px] leading-none font-extrabold">{pct(r.mid)}</div><p className="mt-2 text-[15px]">chance the car behind gets past</p><p className="mt-1 text-[13.5px] text-dim">Between {pct(r.low)} and {pct(r.high)} fits the evidence.</p></div>
        </div>
      </div>
    </figure>
  );
}

function Side({ title, tyre, set }: { title: string; tyre: Tyre; set: (t: Tyre) => void }) {
  return (
    <div className="rounded-xl border border-line bg-raised/60 p-5">
      <div className="flex items-center justify-between"><p className="font-bold">{title}</p><TyreIcon kind={tyre.compound} /></div>
      <div className="mt-4 grid grid-cols-3 gap-1.5" role="group" aria-label={`${title}: tyre`}>{KIND.map(([k, n, c]) => <button key={k} onClick={() => set({ ...tyre, compound: k })} aria-pressed={tyre.compound === k} className={cn("flex h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold text-soft transition-colors hover:text-ink", tyre.compound === k && "border-ink bg-white/8 text-ink")}><span className={cn("size-2.5 rounded-full", c)} />{n}</button>)}</div>
      <div className="mt-5"><Slider label="Laps on the tyre" value={tyre.age} min={1} max={45} onChange={(age) => set({ ...tyre, age })} /></div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const id = useId();
  return <div><div className="flex justify-between text-sm"><label htmlFor={id} className="text-soft">{label}</label><b>{value}</b></div><input id={id} type="range" className="scrub mt-1" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ "--p": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} /></div>;
}

function TyreIcon({ kind }: { kind: string }) {
  const c = `var(--color-tyre-${kind.toLowerCase()})`;
  return <svg viewBox="0 0 48 48" className="size-11" aria-hidden><circle cx="24" cy="24" r="22" fill="#15181d" stroke="#2b333f" strokeWidth="2" /><circle cx="24" cy="24" r="16.5" fill="none" stroke={c} strokeWidth="3" strokeDasharray="40 11.8" strokeDashoffset="20" /><circle cx="24" cy="24" r="10.5" fill="#2a313c" stroke="#465163" /><circle cx="24" cy="24" r="3" fill="#0b0e13" />{[0, 72, 144, 216, 288].map((a) => <rect key={a} x="23" y="14.5" width="2" height="7" fill="#5b687c" transform={`rotate(${a} 24 24)`} />)}</svg>;
}
