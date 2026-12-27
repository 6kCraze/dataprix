"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Sql } from "@/components/sections/Engineer";
import { cn } from "@/lib/utils";
import { SpecChart, type Spec } from "./SpecChart";

export interface Part { id: string; title: string; question: string; body: string[]; sql?: string; table?: { columns: string[]; rows: unknown[][]; total_rows: number }; chart?: Spec; takeaway: string }
const HEAD: Record<string, string> = { pct: "%", s: "(s)" };
const heading = (c: string) => { const w = c.split("_"); const last = HEAD[w[w.length - 1]]; const t = (last ? w.slice(0, -1) : w).join(" ").replace(/\bpct\b/g, "%"); return t.charAt(0).toUpperCase() + t.slice(1) + (last ? ` ${last}` : ""); };
const cell = (v: unknown, c: string) => (typeof v === "number" ? (/year|lap_from|age_from|age_to/.test(c) ? String(v) : v.toLocaleString("en-US", { maximumFractionDigits: 3 })) : v === null ? "none" : String(v));

/** One step of the research: question, explanation, chart, and the query and rows behind it. */
export function Section({ part }: { part: Part }) {
  const tabs = [part.chart && "Chart", part.table && "Table", part.sql && "Query"].filter(Boolean) as string[];
  const [tab, setTab] = useState(tabs[0]), [copied, setCopied] = useState(false);
  return (
    <section id={part.id} className="scroll-mt-24 border-t border-line pt-12 pb-14 first:border-t-0 first:pt-0">
      <h2 className="max-w-[26ch] text-[clamp(1.6rem,2.8vw,2.2rem)] leading-[1.12] font-extrabold">{part.question}</h2>
      <div className="mt-5 max-w-[68ch] space-y-4 text-[16.5px] leading-[1.7] text-soft">{part.body.map((p) => <p key={p}>{p}</p>)}</div>
      {tabs.length > 0 && (
        <div className="panel mt-8 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
            <div className="flex gap-1" role="tablist" aria-label={part.title}>{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("h-9 rounded-md px-3.5 text-[14px] font-semibold text-soft transition-colors hover:text-ink", tab === t && "bg-white/10 text-ink")}>{t}</button>)}</div>
            {tab === "Query" && <button onClick={() => { navigator.clipboard.writeText(part.sql!); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex h-9 items-center gap-2 rounded-md px-3 text-[13px] font-medium text-soft hover:text-ink">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy"}</button>}
            {tab === "Chart" && part.chart && <span className="hidden pr-3 text-[13px] text-dim sm:block">{part.chart.y_label}</span>}
          </div>
          <div className="p-5 md:p-6" role="tabpanel">
            {tab === "Chart" && part.chart && <SpecChart spec={part.chart} title={part.question} />}
            {tab === "Table" && part.table && <div className="overflow-x-auto"><table className="w-full text-left text-[13.5px]"><thead><tr>{part.table.columns.map((c) => <th key={c} className="border-b border-line-strong py-2 pr-5 font-semibold whitespace-nowrap">{heading(c)}</th>)}</tr></thead><tbody>{part.table.rows.map((r, i) => <tr key={i} className="hover:bg-white/[0.025]">{r.map((v, j) => <td key={j} className="border-b border-line/60 py-2 pr-5 text-soft">{cell(v, part.table!.columns[j])}</td>)}</tr>)}</tbody></table>{part.table.total_rows > part.table.rows.length && <p className="mt-3 text-[13px] text-dim">First {part.table.rows.length} of {part.table.total_rows} rows.</p>}</div>}
            {tab === "Query" && part.sql && <pre className="max-h-[460px] overflow-auto font-code text-[12.5px] leading-relaxed"><Sql text={part.sql} /></pre>}
          </div>
        </div>
      )}
      <p className="mt-6 max-w-[62ch] text-[18px] leading-snug font-bold">{part.takeaway}</p>
    </section>
  );
}
