"use client";
import { useState } from "react";
import type { Model } from "@/lib/types";
import { AXIS, Figure, GRID, Key, line, pct, scale, Tip, useWidth } from "./base";

/** Both calls against how much racing was left: the lines cross, which is the whole argument. */
export function TheBet({ model, className }: { model: Model; className?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [hot, setHot] = useState<number | null>(null), H = w > 520 ? 470 : 320, t = model.answer.table;
  const reply = (c: "stay" | "pit") => (t[`${c}_ver_pits`].estimate <= t[`${c}_ver_stays`].estimate ? `${c}_ver_pits` : `${c}_ver_stays`) as "stay_ver_pits";
  const rows = [...model.answer.by_safety_car_length].sort((a, b) => a.racing_laps - b.racing_laps).map((r) => ({ laps: r.racing_laps, stay: r[reply("stay")], pit: r[reply("pit")] }));
  const x = scale(0, 5, 52, Math.max(80, w - 74)), y = scale(0.1, 1, H - 48, 14), last = rows[rows.length - 1];
  return (
    <Figure className={className} title="It was a bet on the safety car" note="Hamilton's chance of finishing ahead, by how many laps of racing were left when the safety car went in. Nobody knew that number when he had to choose. It turned out to be one, close to where the lines cross."
      table={{ columns: ["Racing laps left", "Stay out", "Pit"], rows: rows.map((r) => [r.laps, pct(r.stay), pct(r.pit)]) }}>
      <div ref={ref} className="relative touch-pan-y" onPointerMove={(e) => setHot(Math.max(0, Math.min(5, Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))} onPointerLeave={() => setHot(null)}>
        {w > 0 && <svg width={w} height={H} role="img" aria-label="Staying out is best if one lap or none is left, pitting is best if two or more are left">
          {[0.2, 0.4, 0.6, 0.8, 1].map((v) => <g key={v}><line x1={52} x2={w - 74} y1={y(v)} y2={y(v)} stroke={GRID} /><text {...AXIS} x={44} y={y(v) + 4} textAnchor="end">{pct(v)}</text></g>)}
          <rect x={x(1) - 17} y={14} width={34} height={H - 62} rx={6} fill="#fff" fillOpacity={0.055} />
          <text x={x(1)} y={H - 6} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="#eef2f7">What happened</text>
          {rows.map((r) => <text key={r.laps} {...AXIS} x={x(r.laps)} y={H - 26} textAnchor="middle">{r.laps === 0 ? "None" : r.laps === 5 ? "5 laps" : r.laps}</text>)}
          <path d={line(rows.map((r) => [x(r.laps), y(r.stay)]))} fill="none" stroke="var(--color-ham)" strokeWidth={2.5} strokeLinejoin="round" /><path d={line(rows.map((r) => [x(r.laps), y(r.pit)]))} fill="none" stroke="#c3cede" strokeWidth={2.5} strokeLinejoin="round" strokeDasharray="1 0" />
          {rows.map((r) => <g key={r.laps}><circle cx={x(r.laps)} cy={y(r.stay)} r={hot === r.laps ? 6.5 : 5} fill="var(--color-ham)" stroke="#0e1218" strokeWidth={2} /><rect x={x(r.laps) - 5} y={y(r.pit) - 5} width={10} height={10} rx={2} fill="#c3cede" stroke="#0e1218" strokeWidth={2} /></g>)}
          <text x={x(5) + 12} y={y(last.pit) + 4} fontSize={13} fontWeight={700} fill="#eef2f7">Pit</text><text x={x(5) + 12} y={y(last.stay) + 4} fontSize={13} fontWeight={700} fill="#eef2f7">Stay out</text>
        </svg>}
        {hot !== null && <Tip x={x(hot)} y={H * 0.45} width={w}><b>{hot === 0 ? "No racing left" : `${hot} ${hot === 1 ? "lap" : "laps"} left`}</b><div className="text-soft">Stay out: {pct(rows[hot].stay)}</div><div className="text-soft">Pit: {pct(rows[hot].pit)}</div></Tip>}
      </div>
      <Key items={[{ label: "Stay out", color: "var(--color-ham)", shape: "dot" }, { label: "Pit", color: "#c3cede", shape: "square" }]} />
    </Figure>
  );
}

export function WhatIfs({ model, className }: { model: Model; className?: string }) {
  const rows = model.answer.what_ifs, at = (v: number) => `${v * 100}%`;
  return (
    <Figure className={className} title="What would change the answer" note="The same calculation with one thing forced. The answer moves a lot with things nobody could know that night."
      table={{ columns: ["If", "Stay out", "Pit"], rows: rows.map((r) => [r.label, pct(r.stay), pct(r.pit)]) }}>
      <div className="space-y-4">{rows.map((r, i) => (
        <div key={r.label} className="grid items-center gap-x-5 gap-y-1 md:grid-cols-[minmax(0,300px)_1fr]">
          <span className={i ? "text-[14.5px] text-soft" : "text-[14.5px] font-bold"}>{r.label}</span>
          <div className="relative h-7" title={`Stay out ${pct(r.stay)}, pit ${pct(r.pit)}`}>
            <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" /><div className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded bg-white/25" style={{ left: at(Math.min(r.stay, r.pit)), width: at(Math.abs(r.stay - r.pit)) }} />
            <span className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full bg-ham ring-2 ring-panel" style={{ left: at(r.stay) }} /><span className="absolute top-1/2 size-3 -translate-1/2 rounded-[3px] bg-[#c3cede] ring-2 ring-panel" style={{ left: at(r.pit) }} />
          </div>
        </div>))}
        <div className="grid gap-5 md:grid-cols-[minmax(0,300px)_1fr]"><span /><div className="flex justify-between text-xs text-soft"><span>0%</span><span>Hamilton finishes ahead</span><span>100%</span></div></div>
      </div>
      <div className="mt-4"><Key items={[{ label: "Stay out", color: "var(--color-ham)", shape: "dot" }, { label: "Pit", color: "#c3cede", shape: "square" }]} /></div>
    </Figure>
  );
}
