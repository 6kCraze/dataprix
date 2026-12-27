"use client";
import { useMemo } from "react";
import { sample, useClock, type Clock } from "@/lib/replay";
import type { Code, Lap } from "@/lib/types";

/** Small circuit map with both cars. The track is turned on its side to fit a wide panel. */
export function TrackMap({ lap, clock, className }: { lap: Lap; clock: Clock; className?: string }) {
  useClock(clock, 20);
  const { d, at, corners } = useMemo(() => {
    const at = (x: number, y: number) => [y + 560, x + 240] as const;
    return { at, d: "M" + lap.track.x.map((x, i) => at(x, lap.track.y[i]).map((v) => v.toFixed(1)).join(" ")).join("L") + "Z", corners: [1, 5, 6, 9].map((n) => lap.corners.find((c) => c.n === n)!) };
  }, [lap]);
  const start = at(lap.track.x[0], lap.track.y[0]);
  return (
    <svg viewBox="-70 -110 1900 1090" className={className} role="img" aria-label="Circuit map with both cars">
      <path d={d} fill="none" stroke="#0a0d12" strokeWidth={62} strokeLinejoin="round" /><path d={d} fill="none" stroke="#58677c" strokeWidth={24} strokeLinejoin="round" />
      <rect x={start[0] - 5} y={start[1] - 26} width={10} height={52} fill="#eef2f7" />
      {corners.map((c) => { const [x, y] = at(c.x, c.y); return <text key={c.n} x={x} y={y + (c.n === 6 ? -52 : c.n === 9 ? 118 : 116)} textAnchor="middle" fontSize={82} fontWeight={600} fill="#a7b3c4">T{c.n}</text>; })}
      {(["HAM", "VER"] as Code[]).map((k) => { const c = lap.drivers[k], [x, y] = at(sample(c, "x", clock.t), sample(c, "y", clock.t)); return k === "VER"
        ? <circle key={k} cx={x} cy={y} r={46} fill="var(--color-ver-hi)" stroke="#07090d" strokeWidth={14} />
        : <rect key={k} x={x - 42} y={y - 42} width={84} height={84} rx={12} fill="var(--color-ham-hi)" stroke="#07090d" strokeWidth={14} />; })}
    </svg>
  );
}
