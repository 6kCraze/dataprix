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

export const AXIS = { fill: "var(--color-dim)", fontSize: 14, fontWeight: 600 };
export const GRID = "var(--color-line)";

/** A titled chart. The title says what it shows, the note says how to read it. `wide` puts the words beside the chart. */
export function Figure({ title, note, children, table, className, wide, extra }: { title: string; note?: ReactNode; children: ReactNode; wide?: boolean; extra?: ReactNode; table?: { columns: string[]; rows: (string | number)[][] }; className?: string }) {
  return (
    <figure className={cn("flex min-w-0 flex-col", wide && "gap-x-14 lg:grid lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.5fr)] lg:grid-rows-[auto_1fr]", className)}>
      <figcaption>
        <h3 className={cn("display", wide ? "text-[clamp(2.6rem,4.7vw,4.3rem)]" : "text-[clamp(2.2rem,3.6vw,3.2rem)]")}>{title}</h3>
        {note && <p className={cn("max-w-[52ch] text-[17px] leading-[1.5] text-soft", wide ? "mt-5" : "mt-3")}>{note}</p>}
        {extra}
      </figcaption>
      <div className={cn("mt-7 min-w-0 flex-1", wide && "lg:row-span-2 lg:mt-0")}>{children}</div>
      {table && (
        <details className="group mt-5 self-start text-[15px] text-soft">
          <summary className="font-bold text-ink underline decoration-line-strong decoration-2 underline-offset-4 select-none hover:decoration-ver">Show the numbers</summary>
          <div className="mt-3 overflow-x-auto"><table className="w-full text-left"><thead><tr>{table.columns.map((c) => <th key={c} className="border-b border-line py-1.5 pr-4 font-semibold text-ink">{c}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border-b border-line/60 py-1.5 pr-4">{v}</td>)}</tr>)}</tbody></table></div>
        </details>
      )}
    </figure>
  );
}

export function Key({ items }: { items: { label: string; color: string; shape?: "line" | "dot" | "square" }[] }) {
  return <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[15px] font-semibold text-soft">{items.map((i) => (
    <span key={i.label} className="flex items-center gap-2"><span className={cn(i.shape === "dot" ? "size-2.5 rounded-full" : i.shape === "square" ? "size-2.5 rounded-[3px]" : "h-[3px] w-4 rounded-full")} style={{ background: i.color }} />{i.label}</span>
  ))}</div>;
}

export function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const right = x > width * 0.62;
  return <div className="pointer-events-none absolute z-20 rounded-[3px] bg-ink px-3.5 py-2.5 text-[15px] whitespace-nowrap text-bg shadow-[0_10px_24px_-8px_rgb(0_0_0/0.45)] [&_.text-soft]:text-bg/75 [&_.text-ink]:text-bg [&_.text-dim]:text-bg/60" style={{ left: x, top: y, transform: `translate(${right ? "calc(-100% - 12px)" : "12px"}, -50%)` }}>{children}</div>;
}
