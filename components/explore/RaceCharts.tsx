"use client";
import { useMemo, useState } from "react";
import { AXIS, GRID, line, scale, Tip, useWidth } from "@/components/charts/base";
import { cn } from "@/lib/utils";
import { bright, TYRE, type Race } from "./types";

interface Props { race: Race; picked: string[]; toggle: (d: string) => void }
const NEUTRAL: Record<string, [string, string]> = { SC: ["Safety car", "var(--color-sc)"], VSC: ["Virtual safety car", "var(--color-sc)"], RED: ["Red flag", "var(--color-tyre-soft)"] };

/** Every car's place, or gap to the leader, lap by lap. Picked drivers stand out; the rest stay as context. */
export function RaceTrace({ race, picked, toggle, mode }: Props & { mode: "position" | "gap" }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [lap, setLap] = useState<number | null>(null), [over, setOver] = useState<string | null>(null);
  const n = race.total_laps, cars = race.drivers.length, H = mode === "position" ? Math.max(420, cars * 23 + 60) : 460, L = 40, R = 56;
  const cap = useMemo(() => { const g = race.drivers.filter((d) => picked.includes(d.driver)).flatMap((d) => d.gap.filter((v): v is number => v !== null)); return Math.max(10, Math.min(120, Math.max(...g, 0) * 1.12)); }, [race, picked]);
  const step = [2, 5, 10, 20, 30].find((s) => cap / s <= 6) ?? 30;
  const x = scale(1, n, L, Math.max(L + 20, w - R)), y = mode === "position" ? scale(1, cars, 34, H - 40) : scale(0, cap, 34, H - 40);
  const val = (d: Race["drivers"][number], i: number) => (mode === "position" ? d.position : d.gap)[i];
  const segments = (d: Race["drivers"][number]) => { const out: [number, number][][] = [[]]; for (let i = 0; i < n; i++) { const v = val(d, i); if (v == null || (mode === "gap" && v > cap)) { if (out[out.length - 1].length) out.push([]); } else out[out.length - 1].push([x(i + 1), y(v)]); } return out.filter((s) => s.length > 1); };
  const order = [...race.drivers].sort((a, b) => Number(picked.includes(a.driver)) - Number(picked.includes(b.driver)));
  const ends = useMemo(() => { if (!w) return []; const e = race.drivers.map((d) => { let i = n - 1; while (i > 0 && (val(d, i) == null || (mode === "gap" && val(d, i)! > cap))) i--; return { d, i, y: y(val(d, i) ?? 1) }; }).filter((e) => mode === "position" ? e.i >= n - 3 : picked.includes(e.d.driver)).sort((a, b) => a.y - b.y); for (let k = 1; k < e.length; k++) if (e[k].y - e[k - 1].y < 15) e[k].y = e[k - 1].y + 15; return e; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [race, w, mode, cap, picked]);
  const same = (d: Race["drivers"][number]) => race.drivers.find((o) => o.team === d.team)!.driver !== d.driver; // second car of a team is dashed
  return (
    <div ref={ref} className="relative touch-pan-y" onPointerLeave={() => { setLap(null); setOver(null); }} onPointerMove={(e) => setLap(Math.max(1, Math.min(n, Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label={`${mode === "position" ? "Position" : "Gap to the leader"} by lap, ${race.event} ${race.year}`}>
        {race.neutral.map((p, i) => { const [label, c] = NEUTRAL[p.kind] ?? [p.kind, "#888"], a = x(Math.max(1, p.start_lap - 0.5)), b = x(Math.min(n, p.end_lap + 0.5)); return <g key={i}><rect x={a} y={22} width={Math.max(3, b - a)} height={H - 56} fill={c} fillOpacity={p.kind === "VSC" ? 0.35 : 0.75} />{(b - a > 74 || race.neutral.length < 4) && <text x={Math.min((a + b) / 2, w - R - 34)} y={14} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--color-ink)">{label}</text>}</g>; })}
        {(mode === "position" ? Array.from({ length: cars }, (_, i) => i + 1).filter((v) => v === 1 || v % 5 === 0) : Array.from({ length: Math.floor(cap / step) + 1 }, (_, i) => i * step)).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke={GRID} /><text {...AXIS} x={L - 10} y={y(v) + 4} textAnchor="end">{mode === "position" ? v : `${v}s`}</text></g>)}
        {Array.from({ length: n }, (_, i) => i + 1).filter((v) => v === 1 || v % (w < 600 ? 20 : 10) === 0).map((v) => <text key={v} {...AXIS} x={x(v)} y={H - 14} textAnchor="middle">{v === 1 ? "Lap 1" : v}</text>)}
        {order.map((d) => { const on = picked.includes(d.driver), hot = over === d.driver; return <g key={d.driver} onPointerEnter={() => setOver(d.driver)} onClick={() => toggle(d.driver)} className="cursor-pointer">{segments(d).map((s, i) => <g key={i}><path d={line(s)} fill="none" stroke="transparent" strokeWidth={12} /><path d={line(s)} fill="none" stroke={on || hot ? bright(d.color) : "var(--color-line-strong)"} strokeWidth={on || hot ? 4 : 1.6} strokeDasharray={on && same(d) ? "7 4" : undefined} strokeLinejoin="round" /></g>)}</g>; })}
        {lap !== null && <line x1={x(lap)} x2={x(lap)} y1={22} y2={H - 34} stroke="var(--color-ink)" strokeOpacity={0.45} />}
        {lap !== null && race.drivers.filter((d) => picked.includes(d.driver)).map((d) => { const v = val(d, lap - 1); return v == null || (mode === "gap" && v > cap) ? null : <circle key={d.driver} cx={x(lap)} cy={y(v)} r={4.5} fill={bright(d.color)} stroke="var(--color-panel)" strokeWidth={2} />; })}
        {ends.map(({ d, y: ty }) => <text key={d.driver} x={w - R + 10} y={ty + 4} fontSize={14} fontWeight={picked.includes(d.driver) ? 800 : 500} fill={picked.includes(d.driver) ? "var(--color-ink)" : "var(--color-dim)"} className="cursor-pointer" onClick={() => toggle(d.driver)}>{d.driver}</text>)}
      </svg>}
      {lap !== null && picked.length > 0 && <Tip x={x(lap)} y={H * 0.36} width={w}><b>Lap {lap}</b>{race.drivers.filter((d) => picked.includes(d.driver)).map((d) => ({ d, p: d.position[lap - 1], g: d.gap[lap - 1] })).sort((a, b) => (a.p ?? 99) - (b.p ?? 99)).map(({ d, p, g }) => <div key={d.driver} className="flex items-center gap-2 text-soft"><span className="h-[3px] w-3 rounded" style={{ background: bright(d.color) }} /><b className="w-9 text-ink">{d.driver}</b>{p == null ? "out" : `P${p}`}{p != null && g != null && <span className="text-dim">{g === 0 ? "leader" : `+${g.toFixed(1)} s`}</span>}</div>)}</Tip>}
    </div>
  );
}

/** Each driver's tyres over the race, in finishing order. */
export function Strategy({ race, picked, toggle }: Props) {
  const [hot, setHot] = useState<{ d: string; i: number } | null>(null), used = [...new Set(race.drivers.flatMap((d) => d.stints.map((s) => s.compound)))].filter((c): c is string => !!c && c in TYRE), at = (l: number) => `${((l - 1) / race.total_laps) * 100}%`;
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[15px] text-soft">{Object.keys(TYRE).filter((c) => used.includes(c)).map((c) => <span key={c} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px]" style={{ background: TYRE[c] }} />{c.charAt(0) + c.slice(1).toLowerCase()}</span>)}</div>
      <div className="space-y-px">{race.drivers.map((d) => (
        <div key={d.driver} className="flex items-center gap-3"><button onClick={() => toggle(d.driver)} aria-pressed={picked.includes(d.driver)} className={cn("h-6 w-10 text-left text-[15px] font-medium text-dim hover:text-ink", picked.includes(d.driver) && "font-extrabold text-ink")}>{d.driver}</button>
          <div className="relative h-[18px] flex-1">
            {race.neutral.filter((p) => p.kind !== "VSC").map((p, i) => <span key={i} className="absolute -inset-y-[3px] bg-sc/70" style={{ left: at(p.start_lap), width: `${((p.end_lap - p.start_lap + 1) / race.total_laps) * 100}%` }} />)}
            {d.stints.map((s, i) => <span key={i} onPointerEnter={() => setHot({ d: d.driver, i })} onPointerLeave={() => setHot(null)} className="absolute inset-y-0 rounded-[2px] transition-opacity" style={{ left: at(s.from), width: `calc(${((s.to - s.from + 1) / race.total_laps) * 100}% - 2px)`, background: s.compound ? TYRE[s.compound] ?? "#5b6b82" : "#5b6b82", opacity: picked.length && !picked.includes(d.driver) ? 0.42 : 0.95 }}>
              {hot?.d === d.driver && hot.i === i && <span className="absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 rounded-[3px] bg-ink px-3 py-1.5 text-[15px] whitespace-nowrap text-bg"><b>{d.name}</b>, {(s.compound ?? "unknown").toLowerCase()} tyres, laps {s.from} to {s.to}</span>}</span>)}
          </div></div>))}</div>
      <div className="mt-2 ml-[52px] flex justify-between text-[14.5px] font-semibold text-soft"><span>Lap 1</span><span>Lap {race.total_laps}</span></div>
    </div>
  );
}
