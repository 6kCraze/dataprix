"use client";
import { motion } from "motion/react";
import { useState } from "react";
import type { Model } from "@/lib/types";
import { AXIS, Figure, GRID, Key, line, pct, scale, Tip, useWidth } from "./base";

const TYRES = [["SOFT", "Soft", "var(--color-tyre-soft)"], ["MEDIUM", "Medium", "var(--color-tyre-medium)"], ["HARD", "Hard", "var(--color-tyre-hard)"]] as const;
const LAP = 0.9; // percent of a lap time, as seconds on a 90-second lap

export function TyreWear({ model, className }: { model: Model; className?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [age, setAge] = useState<number | null>(null), H = w > 620 ? 440 : 320;
  const curves = model.tyres.curves, best = Math.min(...TYRES.map(([k]) => curves[k].mid[0])), v = (p: number) => (p - best) * LAP;
  const upTo = (k: keyof typeof curves, a: number[]) => a.slice(0, curves[k].last_age);
  const x = scale(1, 40, 40, Math.max(60, w - 62)), y = scale(0, 2.1, H - 34, 10), i = age === null ? null : age - 1;
  return (
    <Figure wide className={className} title="Old tyres cost nearly two seconds a lap" extra={<Wear model={model} age={age ?? 40} />} note={`Time lost per lap as tyres age, on a 90-second lap. Learned by comparing cars on the same lap of the same race, so fuel and weather cancel out. Each line stops where the data runs thin.`}
      table={{ columns: ["Laps on the tyre", "Soft", "Medium", "Hard"], rows: [1, 5, 10, 15, 20, 30, 40].map((a) => [a, ...TYRES.map(([k]) => (a <= curves[k].last_age ? `${v(curves[k].mid[a - 1]).toFixed(2)} s` : "too few laps"))]) }}>
      <div ref={ref} className="relative touch-pan-y" onPointerMove={(e) => setAge(Math.max(1, Math.min(40, Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))} onPointerLeave={() => setAge(null)}>
        {w > 0 && <svg width={w} height={H} role="img" aria-label="Time lost per lap against tyre age for soft, medium and hard tyres">
          {[0, 0.5, 1, 1.5, 2].map((t) => <g key={t}><line x1={40} x2={w - 62} y1={y(t)} y2={y(t)} stroke={GRID} /><text {...AXIS} x={32} y={y(t) + 4} textAnchor="end">{t}s</text></g>)}
          {[1, 10, 20, 30, 40].map((t) => <text key={t} {...AXIS} x={x(t)} y={H - 10} textAnchor="middle">{t === 40 ? "40 laps" : t}</text>)}
          {TYRES.map(([k, , c]) => <path key={k} d={line(upTo(k, curves[k].high).map((p, j) => [x(j + 1), y(v(p))])) + "L" + line(upTo(k, curves[k].low).map((p, j) => [x(j + 1), y(v(p))] as [number, number]).reverse()).slice(1) + "Z"} fill={c} fillOpacity={0.16} />)}
          {TYRES.map(([k, , c]) => <path key={k} d={line(upTo(k, curves[k].mid).map((p, j) => [x(j + 1), y(v(p))]))} fill="none" stroke={c} strokeWidth={4} strokeLinejoin="round" />)}
          {i !== null && <><line x1={x(age!)} x2={x(age!)} y1={8} y2={H - 30} stroke="var(--color-ink)" strokeWidth={2} />{TYRES.filter(([k]) => age! <= curves[k].last_age).map(([k, , c]) => <circle key={k} cx={x(age!)} cy={y(v(curves[k].mid[i]))} r={8} fill={c} stroke="var(--color-bg)" strokeWidth={3} />)}</>}
        </svg>}
        {i !== null && <Tip x={x(age!)} y={90} width={w}><b>{age} laps old</b>{TYRES.map(([k, n]) => <div key={k} className="text-soft">{n}: {age! <= curves[k].last_age ? `${v(curves[k].mid[i]).toFixed(2)} s lost` : "too few laps"}</div>)}</Tip>}
      </div>
      <div className="mt-3"><Key items={TYRES.map(([, label, color]) => ({ label, color }))} /></div>
    </Figure>
  );
}

/** The three tyres themselves, worn to the age under the pointer. */
function Wear({ model, age }: { model: Model; age: number }) {
  const curves = model.tyres.curves, best = Math.min(...TYRES.map(([k]) => curves[k].mid[0]));
  return <div className="mt-8 flex gap-3" aria-hidden>{TYRES.map(([k, n]) => { const a = Math.min(age, curves[k].last_age), worn = a < 8 ? 0 : a < 20 ? 1 : 2; return (
    <div key={k} className="min-w-0 flex-1">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/tyres/${k.toLowerCase()}-${worn}.webp`} alt="" className="w-full max-w-[150px] drop-shadow-[0_14px_12px_rgb(0_0_0/0.28)]" /><p className="figure-xl mt-4 text-[2.4rem]">+{((curves[k].mid[a - 1] - best) * LAP).toFixed(1)}s</p><p className="mt-1.5 text-[15px] font-semibold text-soft">{n}, {a} laps</p></div>); })}</div>;
}

interface Bar { label: string; value: number; n: number; mark?: boolean }
export function Bars({ rows, unit }: { rows: Bar[]; unit: string }) {
  const [hot, setHot] = useState<number | null>(null);
  return <div className="border-t-[3px] border-ink">{rows.map((r, i) => (
    <div key={r.label} className="relative grid grid-cols-[1fr_auto] items-end gap-x-4 border-b border-line-strong py-3.5 md:grid-cols-[minmax(0,210px)_1fr_auto] md:items-center" onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}>
      <span className={r.mark ? "text-[17px] font-extrabold" : "text-[17px] text-soft"}>{r.label}</span>
      <span className="figure-xl order-2 text-[2.5rem] md:order-3">{pct(r.value)}</span>
      <div className="order-3 col-span-2 mt-2 h-7 bg-tint md:order-2 md:col-span-1 md:mt-0"><motion.div className="h-full origin-left" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, amount: 0.8 }} transition={{ duration: 1, delay: i * 0.07, ease: [0.16, 1, 0.3, 1] }} style={{ width: `${Math.max(0.6, r.value * 100)}%`, background: r.mark ? "var(--color-ver)" : "var(--color-ink)" }} /></div>
      {hot === i && <div className="pointer-events-none absolute right-0 bottom-full z-10 mb-1 rounded-[3px] bg-ink px-3 py-1.5 text-[15px] text-bg">{r.n} {unit}</div>}
    </div>))}</div>;
}

export function FreshTyres({ model, className }: { model: Model; className?: string }) {
  const rows = model.restarts.by_freshness.map((r) => ({ label: `Tyres ${r.behind_car}`, value: r.after_5, n: r.n_5, mark: r.behind_car === "10+ laps fresher" }));
  return <Figure wide className={className} title="Much fresher tyres usually get past" note={`How often the car behind was in front five laps after a safety car, by how its tyres compared. Verstappen's were 37 laps fresher.`}
    table={{ columns: ["Car behind", "After 1 lap", "After 5 laps", "Cases (5 laps)"], rows: model.restarts.by_freshness.map((r) => [r.behind_car, pct(r.after_1), pct(r.after_5), r.n_5]) }}>
    <Bars rows={rows} unit="pairs of cars" /><p className="mt-4 text-[15px] text-soft">Only {rows[rows.length - 1].n} cases in the top group, so treat that bar as rough.</p></Figure>;
}

export function KeptPlace({ model, className }: { model: Model; className?: string }) {
  const rows = model.kept_place.groups.map((g) => ({ label: `${g.gap.replace(" s", "")} seconds ahead`, value: g.kept, n: g.n, mark: g.gap === "8 to 12 s" }));
  return <Figure wide className={className} title="Stopping would very likely have cost him the lead" note={`A car stops under the safety car, the one behind doesn't. How often is the first still ahead at the restart? Hamilton led by ${model.setup.lead.toFixed(1)} s, right at the edge of two groups. A curve fitted through all of them gives him ${pct(model.answer.table.keep.estimate)}.`}
    table={{ columns: ["Lead before stopping", "Kept the place", "Cases"], rows: model.kept_place.groups.map((g) => [g.gap, pct(g.kept), g.n]) }}><Bars rows={rows} unit="cases" /></Figure>;
}

export function Calibration({ model, className }: { model: Model; className?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [hot, setHot] = useState<number | null>(null), c = model.restarts.calibration, H = w > 620 ? 460 : 320, max = 0.6;
  const x = scale(0, max, 44, Math.max(60, w - 16)), y = scale(0, max, H - 40, 12);
  return <Figure wide className={className} title="The overtaking odds roughly hold up" note={`What the model said against what really happened, scored only on races it had never seen. On the dashed line is perfect. One group in five is about five points off.`}
    table={{ columns: ["Model said", "Really happened", "Cases"], rows: c.map((r) => [pct(r.predicted), pct(r.actual), r.n]) }}>
    <div ref={ref} className="relative">{w > 0 && <svg width={w} height={H} role="img" aria-label="Predicted against actual overtaking rates, close to the diagonal">
      {[0, 0.2, 0.4, 0.6].map((t) => <g key={t}><line x1={44} x2={w - 16} y1={y(t)} y2={y(t)} stroke={GRID} /><text {...AXIS} x={36} y={y(t) + 4} textAnchor="end">{pct(t)}</text><text {...AXIS} x={x(t)} y={H - 22} textAnchor="middle">{pct(t)}</text></g>)}
      <text {...AXIS} x={(44 + w - 16) / 2} y={H - 4} textAnchor="middle">What the model said</text>
      <line x1={x(0)} y1={y(0)} x2={x(max)} y2={y(max)} stroke="var(--color-line-strong)" strokeWidth={2} strokeDasharray="8 6" />
      {c.map((r, i) => <g key={i} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}><circle cx={x(r.predicted)} cy={y(r.actual)} r={18} fill="transparent" /><circle cx={x(r.predicted)} cy={y(r.actual)} r={hot === i ? 13 : 10.5} fill="var(--color-ver)" stroke="var(--color-bg)" strokeWidth={3} /></g>)}
    </svg>}{hot !== null && <Tip x={x(c[hot].predicted)} y={y(c[hot].actual)} width={w}><b>Said {pct(c[hot].predicted)}, happened {pct(c[hot].actual)}</b><div className="text-soft">{c[hot].n} cases</div></Tip>}</div></Figure>;
}
