"use client";
import { CornerDownLeft, Database, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ShineBorder } from "@/components/ui/shine-border";
import { cn } from "@/lib/utils";

export interface Reply { question: string; answer: string; status?: string; sql?: string | null; columns?: string[]; rows?: unknown[][] }

/** Ask in plain English; the model writes SQL, the database answers, and both are shown. */
export function Engineer({ examples, score }: { examples: Reply[]; score: { right: number; asked: number } }) {
  const [now, setNow] = useState<Reply>(examples[0]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const ask = async (e: React.FormEvent) => {
    e.preventDefault(); const question = text.trim(); if (!question || busy) return;
    setBusy(true); setNote("");
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      const d = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
      if (r.ok && d) { setNow({ ...d, question }); setText(""); } else setNote(d?.error ?? "Live questions are not switched on yet. The saved questions below were really run.");
    } catch { setNote("Could not reach the server. Check your connection and try again."); } finally { setBusy(false); }
  };
  return (
    <section id="engineer" className="wrap pt-28">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 className="text-[clamp(2.1rem,4.6vw,3.6rem)] leading-[1.02] font-extrabold">Ask the race engineer</h2>
          <p className="mt-5 text-[17px] leading-relaxed text-soft">Type a question in plain English. It becomes a database query, the query runs on the race data, and the answer comes back with the query shown, so you can check it.</p>
          <p className="mt-5 text-[15px] leading-relaxed text-soft">It can only read, only from this database, and it says so when the data can&rsquo;t answer. I wrote {score.asked} test questions with known answers. It got {score.right} of them right.</p>
          <div className="mt-7"><p className="text-sm font-bold">Saved questions</p><div className="mt-3 flex flex-col items-start gap-2">{examples.map((x) => <button key={x.question} onClick={() => { setNow(x); setNote(""); }} className={cn("rounded-lg border border-line px-3.5 py-2.5 text-left text-[14.5px] leading-snug text-soft transition-colors hover:border-line-strong hover:text-ink", now.question === x.question && "border-ink/60 bg-white/6 text-ink")}>{x.question}</button>)}</div></div>
        </div>
        <div className="panel relative self-start overflow-hidden">
          <ShineBorder shineColor={["#14a89a", "#eef2f7", "#e07b16"]} duration={12} />
          <form onSubmit={ask} className="flex items-center gap-2 border-b border-line p-3"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="Your question" placeholder="Which circuit has the slowest pit stops?" className="h-12 min-w-0 flex-1 rounded-lg bg-transparent px-3 text-[16px] outline-none placeholder:text-dim" />
            <button disabled={busy || !text.trim()} className="flex h-12 items-center gap-2 rounded-lg bg-ink px-5 text-[15px] font-bold text-[#0a0d12] transition-opacity disabled:opacity-40">{busy ? <LoaderCircle className="size-4 animate-spin" /> : <CornerDownLeft className="size-4" />}Ask</button></form>
          {note && <p role="status" className="border-b border-line bg-sc/10 px-6 py-3 text-[14.5px]">{note}</p>}
          <AnimatePresence mode="wait"><motion.div key={now.question + now.answer} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="p-6" aria-live="polite">
            <p className="text-[15px] text-soft">{now.question}</p><p className="mt-2 text-[23px] leading-snug font-bold">{now.answer}</p>
            {now.sql && <div className="mt-6 overflow-hidden rounded-xl border border-line bg-[#080b10]"><p className="flex items-center gap-2 border-b border-line px-4 py-2 text-[13px] text-soft"><Database className="size-3.5" />The query it wrote</p><pre className="max-h-72 overflow-auto p-4 font-code text-[12.5px] leading-relaxed"><Sql text={now.sql} /></pre></div>}
            {!!now.rows?.length && <div className="mt-4 overflow-x-auto rounded-xl border border-line"><table className="w-full text-left text-[13.5px]"><thead><tr>{now.columns?.map((c) => <th key={c} className="border-b border-line px-4 py-2 font-semibold text-soft">{c.replaceAll("_", " ")}</th>)}</tr></thead><tbody>{now.rows.slice(0, 6).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border-b border-line/50 px-4 py-2 last:border-b-0">{typeof v === "number" ? Number(v.toFixed(3)).toLocaleString("en-US") : String(v ?? "")}</td>)}</tr>)}</tbody></table></div>}
          </motion.div></AnimatePresence>
        </div>
      </div>
    </section>
  );
}

const WORDS = /\b(SELECT|FROM|WHERE|JOIN|LEFT|INNER|ON|USING|GROUP BY|ORDER BY|HAVING|LIMIT|AS|AND|OR|NOT|NULL|IS|IN|BETWEEN|CASE|WHEN|THEN|ELSE|END|WITH|DISTINCT|DESC|ASC|OVER|PARTITION BY|FILTER|UNION|TRUE|FALSE)\b|('[^']*')|\b(\d+(?:\.\d+)?)\b|(--[^\n]*)/gi;
export function Sql({ text }: { text: string }) {
  const out: React.ReactNode[] = []; let last = 0;
  for (const m of text.matchAll(WORDS)) { out.push(text.slice(last, m.index)); out.push(<span key={m.index} className={m[1] ? "text-ham-hi" : m[2] ? "text-ver-hi" : m[3] ? "text-sc" : "text-dim"}>{m[0]}</span>); last = m.index! + m[0].length; }
  return <code>{out}{text.slice(last)}</code>;
}
