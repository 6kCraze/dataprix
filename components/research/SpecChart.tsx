"use client";
import { useState } from "react";
import { AXIS, GRID, Key, line, scale, Tip, useWidth } from "@/components/charts/base";

export interface Spec { type: "bar" | "line" | "scatter" | "histogram"; x: { label: string; values: (string | number)[] }; series: { name: string; values: (number | null)[]; low?: (number | null)[]; high?: (number | null)[] }[]; y_label: string; note?: string }
const INK = ["var(--color-alt)", "var(--color-ver)", "var(--color-ham)"];
const TYRE: Record<string, string> = { Soft: "var(--color-tyre-soft)", Medium: "var(--color-tyre-medium)", Hard: "var(--color-tyre-hard)" };
const NAMED: Record<string, string> = { "Stay out": "var(--color-ham)", "Stop for tyres": "var(--color-pit)", "Perfect prediction": "var(--color-line-strong)", "What happened": "var(--color-ver)" };
const colour = (name: string, i: number) => TYRE[name] ?? NAMED[name] ?? INK[i % INK.length];
const show = (v: number | null | undefined) => (v === null || v === undefined ? "none" : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : String(Number(v.toFixed(Math.abs(v) < 10 ? 2 : 1))));

function ticks(lo: number, hi: number, n = 5) {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toFixed(10))); return out;
}

/** Draws any chart in research.json. */
export function SpecChart({ spec, title }: { spec: Spec; title: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [hot, setHot] = useState<number | null>(null);
  const numbers = spec.series.flatMap((s) => [...s.values, ...(s.low ?? []), ...(s.high ?? [])]).filter((v): v is number => v !== null);
  const bars = spec.type === "bar" || spec.type === "histogram", longest = Math.max(...spec.x.values.map((v) => String(v).length));
  const lie = bars && (longest > 9 || (w > 0 && w < 520 && spec.x.values.length * spec.series.length > 8));
  let lo = Math.min(...numbers), hi = Math.max(...numbers); if (bars || lo >= 0 && lo < hi * 0.5) lo = Math.min(0, lo); const pad = (hi - lo) * 0.06; hi += pad; if (lo < 0 || !bars && lo > 0) lo -= pad;
  const legend = spec.series.length > 1 && <div className="mb-4"><Key items={spec.series.map((s, i) => ({ label: s.name, color: colour(s.name, i), shape: bars ? "square" : "line" }))} /></div>;
  const tip = (i: number, x: number, y: number) => <Tip x={x} y={y} width={w}><b>{spec.type === "line" || spec.type === "scatter" ? `${spec.x.label.replace(/\s*\(.*\)/, "")}: ${show(Number(spec.x.values[i])) === "NaN" ? spec.x.values[i] : show(Number(spec.x.values[i]))}` : spec.x.values[i]}</b>{spec.series.map((s) => <div key={s.name} className="text-soft">{s.name}: <span className="font-semibold text-ink">{show(s.values[i])}</span>{s.low?.[i] != null && s.high?.[i] != null && ` (${show(s.low[i])} to ${show(s.high[i])})`}</div>)}</Tip>;
  return (
    <div>
      {legend}
      <div ref={ref} className="relative" style={{ minHeight: lie ? spec.x.values.length * (spec.series.length * (spec.series.length > 2 ? 11 : 15) + 34) + 42 : bars ? 300 : 320 }} onPointerLeave={() => setHot(null)}>
        {w > 0 && (lie ? <Lying /> : bars ? <Standing /> : <Plot />)}
      </div>
      {spec.note && <p className="mt-3 text-[15px] leading-[1.5] text-soft">{spec.note}</p>}
    </div>
  );

  function Lying() {
    const k = spec.series.length, bh = k > 2 ? 9 : 13, row = k * (bh + 2) + 34, H = spec.x.values.length * row + 26, x = scale(lo, hi, lo < 0 ? 30 : 0, w - 52);
    return (<>
      <svg width={w} height={H} role="img" aria-label={title}>
        {ticks(lo, hi, w < 520 ? 3 : 5).map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={18} y2={H - 24} stroke={GRID} /><text {...AXIS} x={x(t)} y={H - 8} textAnchor={t === 0 && lo === 0 ? "start" : "middle"}>{show(t)}</text></g>)}
        {spec.x.values.map((label, i) => <g key={i} onPointerEnter={() => setHot(i)}>
          <rect x={0} y={i * row} width={w} height={row} fill="var(--color-ink)" fillOpacity={hot === i ? 0.05 : 0} />
          <text x={0} y={i * row + 14} fontSize={15.5} fontWeight={i === 0 && /best estimate/i.test(String(label)) ? 700 : 500} fill="var(--color-ink)">{label}</text>
          {spec.series.map((s, j) => { const v = s.values[i]; if (v === null) return null; const y = i * row + 21 + j * (bh + 2), a = Math.min(x(0), x(v)), len = Math.max(1.5, Math.abs(x(v) - x(0))), l = s.low?.[i], h = s.high?.[i]; return <g key={s.name}>
            <path d={bar(a, y, len, bh, v >= 0)} fill={colour(s.name, j)} />{l != null && h != null && <line x1={x(l)} x2={x(h)} y1={y + bh / 2} y2={y + bh / 2} stroke="var(--color-ink)" strokeWidth={1.5} strokeOpacity={0.75} />}
            <text x={Math.max(x(v), h != null ? x(h) : 0) + 7} y={y + bh / 2 + 4} fontSize={14} fontWeight={600} fill="var(--color-ink)">{show(Number(v.toFixed(v < 10 ? 1 : 0)))}</text></g>; })}</g>)}
      </svg>{hot !== null && tip(hot, w * 0.6, hot * row + 26)}<p className="text-center text-[14.5px] font-semibold text-soft">{spec.y_label}</p></>);
  }
  function Standing() {
    const H = 300, n = spec.x.values.length, L = 48, band = (w - L - 8) / n, bw = Math.min(24, (band * 0.72) / spec.series.length), y = scale(lo, hi, H - 46, 12);
    return (<>
      <svg width={w} height={H} role="img" aria-label={title}>
        {ticks(lo, hi).map((t) => <g key={t}><line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} /><text {...AXIS} x={L - 8} y={y(t) + 4} textAnchor="end">{Math.abs(t) >= 10000 ? `${t / 1000}K` : show(t)}</text></g>)}
        {spec.x.values.map((label, i) => { const c = L + band * (i + 0.5), full = spec.series.length * (bw + 2) - 2; return <g key={i} onPointerEnter={() => setHot(i)}><rect x={L + band * i} y={0} width={band} height={H - 20} fill="var(--color-ink)" fillOpacity={hot === i ? 0.03 : 0} />
          {spec.series.map((s, j) => { const v = s.values[i]; if (v === null || v === 0) return null; const bx = c - full / 2 + j * (bw + 2), top = Math.min(y(v), y(0)); return <g key={s.name}><path d={col(bx, top, bw, Math.max(1.5, Math.abs(y(v) - y(0))))} fill={colour(s.name, j)} />{s.low?.[i] != null && s.high?.[i] != null && <line x1={bx + bw / 2} x2={bx + bw / 2} y1={y(s.low[i]!)} y2={y(s.high[i]!)} stroke="var(--color-ink)" strokeOpacity={0.75} strokeWidth={1.5} />}</g>; })}
          <text {...AXIS} x={c} y={H - 27} textAnchor="middle">{label}</text></g>; })}
        <text {...AXIS} x={(L + w) / 2} y={H - 6} textAnchor="middle">{spec.x.label}</text>
      </svg>{hot !== null && tip(hot, L + band * (hot + 0.5), 60)}</>);
  }
  function Plot() {
    const H = 320, L = 52, xs = spec.x.values.map(Number), y = scale(lo, hi, H - 50, 12), x0 = Math.min(...xs), x1 = Math.max(...xs), gap = spec.type === "scatter" ? (x1 - x0) * 0.04 : 0, x = scale(x0 - gap, x1 + gap, L + 6, w - 14), dots = spec.type === "scatter" || xs.length <= 10;
    const near = (px: number) => { const v = x.invert(px); return xs.reduce((b, q, i) => (Math.abs(q - v) < Math.abs(xs[b] - v) ? i : b), 0); };
    return (<>
      <svg width={w} height={H} role="img" aria-label={title} className="touch-pan-y" onPointerMove={(e) => setHot(near(e.clientX - e.currentTarget.getBoundingClientRect().left))}>
        {ticks(lo, hi).map((t) => <g key={t}><line x1={L} x2={w - 8} y1={y(t)} y2={y(t)} stroke={GRID} /><text {...AXIS} x={L - 8} y={y(t) + 4} textAnchor="end">{show(t)}</text></g>)}
        {ticks(x0, x1, w < 520 ? 4 : 7).map((t) => <text key={t} {...AXIS} x={x(t)} y={H - 30} textAnchor="middle">{show(t)}</text>)}
        <text {...AXIS} x={(L + w) / 2} y={H - 8} textAnchor="middle">{spec.x.label}</text>
        {spec.type === "scatter" && <line x1={x(x0)} y1={y(x0)} x2={x(x1)} y2={y(x1)} stroke="var(--color-line-strong)" strokeDasharray="6 4" strokeWidth={1.5} />}
        {spec.series.map((s, j) => { const c = colour(s.name, j), ok = xs.map((v, i) => [v, s.values[i], i] as const).filter((p) => p[1] !== null); return <g key={s.name}>
          {s.low && s.high && <path d={line(ok.map(([v, , i]) => [x(v), y(s.high![i] ?? 0)])) + "L" + line(ok.map(([v, , i]) => [x(v), y(s.low![i] ?? 0)] as [number, number]).reverse()).slice(1) + "Z"} fill={c} fillOpacity={0.11} />}
          {spec.type !== "scatter" && <path d={line(ok.map(([v, q]) => [x(v), y(q!)]))} fill="none" stroke={c} strokeWidth={s.name === "Perfect prediction" ? 1.5 : 2} strokeDasharray={s.name === "Perfect prediction" ? "6 4" : undefined} strokeLinejoin="round" />}
          {dots && s.name !== "Perfect prediction" && ok.map(([v, q, i]) => <circle key={i} cx={x(v)} cy={y(q!)} r={hot === i ? 6.5 : spec.type === "scatter" ? 4 : 5} fill={c} stroke="var(--color-panel)" strokeWidth={2} />)}</g>; })}
        {hot !== null && <line x1={x(xs[hot])} x2={x(xs[hot])} y1={8} y2={H - 46} stroke="var(--color-ink)" strokeOpacity={0.4} />}
      </svg>{hot !== null && tip(hot, x(xs[hot]), 80)}<p className="sr-only">{spec.y_label}</p></>);
  }
}
const bar = (x: number, y: number, w: number, h: number, right: boolean) => { const r = Math.min(4, w); return right ? `M${x} ${y}h${w - r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${-(w - r)}z` : `M${x + w} ${y}h${-(w - r)}q${-r} 0 ${-r} ${r}v${h - 2 * r}q0 ${r} ${r} ${r}h${w - r}z`; };
const col = (x: number, y: number, w: number, h: number) => { const r = Math.min(4, h, w / 2); return `M${x} ${y + h}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`; };
