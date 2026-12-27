"use client";
import { useMemo, useState } from "react";
import { LEVEL, lookup, sample, useClock, type Clock } from "@/lib/replay";
import type { Lap } from "@/lib/types";
import { AXIS, GRID, Key, line, scale, Tip, useWidth } from "./base";

/** Gap and speed over the lap, sharing one distance axis, one crosshair and the replay's position. */
export function LapCharts({ lap, clock }: { lap: Lap; clock: Clock }) {
  useClock(clock, 12);
  const [ref, w] = useWidth<HTMLDivElement>(), [hover, setHover] = useState<number | null>(null);
  const small = w < 640, L = lap.meta.track_length_m, m = { l: 44, r: 16 }, H1 = 250, H2 = 210, top = 26, gapY = scale(-0.8, 2.6, H1 - 18, top), speedY = scale(40, 330, H2 - 30, 12);
  const x = scale(0, L, m.l, Math.max(m.l + 10, w - m.r));
  const paths = useMemo(() => {
    if (!w) return null;
    const s = lap.traces.s, g = lap.traces.gap.map((v, i) => (i === 0 ? lap.checkpoints[0].gap : v)), pts = s.map((v, i) => [x(v), gapY(g[i])] as [number, number]);
    const area = (keep: (v: number) => boolean) => "M" + s.map((v, i) => `${x(v).toFixed(1)} ${gapY(keep(g[i]) ? g[i] : 0).toFixed(1)}`).join("L") + `L${x(s[s.length - 1])} ${gapY(0)}L${x(0)} ${gapY(0)}Z`;
    return { gap: line(pts), ver: area((v) => v > 0), ham: area((v) => v < 0), VER: line(s.map((v, i) => [x(v), speedY(lap.traces.VER[i])])), HAM: line(s.map((v, i) => [x(v), speedY(lap.traces.HAM[i])])) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, lap]);
  const head = Math.max(0, Math.min(L, Math.min(sample(lap.drivers.VER, "s", clock.t), sample(lap.drivers.HAM, "s", clock.t))));
  const at = hover ?? null, gap = at === null ? 0 : lookup(lap.traces.s, lap.traces.gap, at);
  const official = lap.checkpoints.filter((c) => c.source === "official"), corners = lap.corners.filter((c) => (small ? [1, 5, 9, 13] : [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 15, 16]).includes(c.n));
  const move = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(L, x.invert(e.clientX - r.left)))); };
  const go = () => { if (at !== null) { clock.seek(lookup(lap.drivers.HAM.s, lap.drivers.HAM.t, at)); } };
  const cross = (h: number, y0: number) => (<>
    {clock.t > 0 && <line x1={x(head)} x2={x(head)} y1={y0} y2={h} stroke="#eef2f7" strokeOpacity={0.35} strokeWidth={1.5} strokeDasharray="6 4" />}
    {at !== null && <line x1={x(at)} x2={x(at)} y1={y0} y2={h} stroke="#eef2f7" strokeOpacity={0.7} />}
  </>);
  return (
    <div className="panel p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-[19px] font-bold">Who was ahead, and by how much</h3>
        <Key items={[{ label: "Verstappen", color: "var(--color-ver)" }, { label: "Hamilton", color: "var(--color-ham)" }]} /></div>
      <div ref={ref} className="relative mt-4 cursor-crosshair touch-pan-y" onPointerMove={move} onPointerLeave={() => setHover(null)} onClick={go}>
        {paths && (<>
          <svg width={w} height={H1} role="img" aria-label="Gap between the cars over the lap. Hamilton starts 0.456 seconds ahead, Verstappen leads after Turn 5, they are level at the end of sector 2, and Verstappen finishes 2.256 seconds ahead.">
            {[-0.5, 0, 0.5, 1, 1.5, 2, 2.5].map((v) => <g key={v}><line x1={m.l} x2={w - m.r} y1={gapY(v)} y2={gapY(v)} stroke={v ? GRID : "#4a5668"} /><text {...AXIS} x={m.l - 8} y={gapY(v) + 4} textAnchor="end">{v ? `${Math.abs(v)} s` : "Level"}</text></g>)}
            <path d={paths.ver} fill="var(--color-ver)" fillOpacity={0.16} /><path d={paths.ham} fill="var(--color-ham)" fillOpacity={0.2} />
            <path d={paths.gap} fill="none" stroke="#eef2f7" strokeWidth={2} strokeLinejoin="round" />
            {official.map((c) => { const last = c.label === "Finish", first = c.label === "Start"; return (
              <g key={c.label}><circle cx={x(c.s)} cy={gapY(c.gap)} r={5.5} fill={Math.abs(c.gap) < LEVEL ? "#eef2f7" : c.gap > 0 ? "var(--color-ver)" : "var(--color-ham)"} stroke="#0e1218" strokeWidth={2} />
                {!(small && c.label === "Sector 1") && <text x={x(c.s) + (last ? -10 : first ? 8 : 0)} y={gapY(c.gap) + (c.gap < LEVEL ? 22 : -12)} textAnchor={last ? "end" : first ? "start" : "middle"} fontSize={13} fontWeight={700} fill="#eef2f7">{Math.abs(c.gap) < LEVEL ? "Level, 0.000 s" : `${Math.abs(c.gap).toFixed(3)} s`}</text>}</g>); })}
            {cross(H1 - 12, top)}
          </svg>
          <p className="mt-3 mb-1 text-[15px] font-bold">Speed</p>
          <svg width={w} height={H2} role="img" aria-label="Speed of both cars over the lap">
            {[100, 200, 300].map((v) => <g key={v}><line x1={m.l} x2={w - m.r} y1={speedY(v)} y2={speedY(v)} stroke={GRID} /><text {...AXIS} x={m.l - 8} y={speedY(v) + 4} textAnchor="end">{v}</text></g>)}
            <path d={paths.HAM} fill="none" stroke="var(--color-ham)" strokeWidth={2} strokeLinejoin="round" /><path d={paths.VER} fill="none" stroke="var(--color-ver)" strokeWidth={2} strokeLinejoin="round" />
            {corners.map((c) => <text key={c.n} {...AXIS} x={x(c.s)} y={H2 - 8} textAnchor="middle">{small ? `T${c.n}` : `Turn ${c.n}`.replace("Turn ", c.n === 1 ? "Turn " : "")}</text>)}
            {cross(H2 - 26, 0)}
            {at !== null && (["VER", "HAM"] as const).map((k) => <circle key={k} cx={x(at)} cy={speedY(lookup(lap.traces.s, lap.traces[k], at))} r={4.5} fill={`var(--color-${k.toLowerCase()})`} stroke="#0e1218" strokeWidth={2} />)}
          </svg>
          {at !== null && <Tip x={x(at)} y={H1 * 0.42} width={w}>
            <div className="font-bold">{Math.abs(gap) < LEVEL ? "Level" : `${gap > 0 ? "Verstappen" : "Hamilton"} ahead by ${Math.abs(gap).toFixed(2)} s`}</div>
            <div className="mt-1 text-soft">Verstappen {Math.round(lookup(lap.traces.s, lap.traces.VER, at))} km/h</div><div className="text-soft">Hamilton {Math.round(lookup(lap.traces.s, lap.traces.HAM, at))} km/h</div>
            <div className="mt-1 text-xs text-dim">{Math.round(at)} m into the lap. Click to jump the replay here.</div></Tip>}
        </>)}
      </div>
      <p className="mt-4 text-[13.5px] leading-relaxed text-dim">Dots are official timing. The line between them comes from car positions sampled about four times a second, accurate to about {lap.meta.position_error_m.typical.toFixed(0)} m at the timing lines. Closer than {LEVEL} s is shown as level.</p>
    </div>
  );
}
