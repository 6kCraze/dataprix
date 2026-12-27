"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null), [w, set] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => set(Math.round(e.contentRect.width)));
    ro.observe(ref.current); return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export const scale = (d0: number, d1: number, r0: number, r1: number) => {
  const f = (v: number) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
  f.invert = (p: number) => d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
  return f;
};
export const line = (pts: [number, number][]) => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
export const pct = (v: number) => `${Math.round(v * 100)}%`;

export const AXIS = { fill: "#93a0b3", fontSize: 12 };
export const GRID = "#1e2631";

/** A titled chart card. The title says what the chart shows, the note says how to read it. */
export function Figure({ title, note, children, table, className }: { title: string; note?: ReactNode; children: ReactNode; table?: { columns: string[]; rows: (string | number)[][] }; className?: string }) {
  return (
    <figure className={cn("panel flex flex-col p-5 md:p-6", className)}>
      <figcaption>
        <h3 className="text-[19px] leading-snug font-bold">{title}</h3>
        {note && <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-soft">{note}</p>}
      </figcaption>
      <div className="mt-5 flex-1">{children}</div>
      {table && (
        <details className="group mt-4 text-sm text-soft">
          <summary className="cursor-pointer font-medium select-none hover:text-ink">Show the numbers</summary>
          <div className="mt-3 overflow-x-auto"><table className="w-full text-left"><thead><tr>{table.columns.map((c) => <th key={c} className="border-b border-line py-1.5 pr-4 font-semibold text-ink">{c}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border-b border-line/60 py-1.5 pr-4">{v}</td>)}</tr>)}</tbody></table></div>
        </details>
      )}
    </figure>
  );
}

export function Key({ items }: { items: { label: string; color: string; shape?: "line" | "dot" | "square" }[] }) {
  return <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-soft">{items.map((i) => (
    <span key={i.label} className="flex items-center gap-2"><span className={cn(i.shape === "dot" ? "size-2.5 rounded-full" : i.shape === "square" ? "size-2.5 rounded-[3px]" : "h-[3px] w-4 rounded-full")} style={{ background: i.color }} />{i.label}</span>
  ))}</div>;
}

export function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const right = x > width * 0.62;
  return <div className="pointer-events-none absolute z-20 rounded-lg border border-line-strong bg-[#0b0f15] px-3 py-2 text-[13px] whitespace-nowrap shadow-xl" style={{ left: x, top: y, transform: `translate(${right ? "calc(-100% - 12px)" : "12px"}, -50%)` }}>{children}</div>;
}
