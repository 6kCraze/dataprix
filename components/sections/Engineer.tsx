"use client";
import { CornerDownLeft, Database, KeyRound, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { openDatabase, run } from "@/lib/database";
import { ask, connect, Problem, PROVIDERS, type Link, type Prompts } from "@/lib/engineer.mjs";
import { cn } from "@/lib/utils";

export interface Reply { question: string; answer: string; status?: string; sql?: string | null; columns?: string[]; rows?: unknown[][]; live?: boolean }
type Connected = Link & { models: string[] };
const STORE = "dataprix-key"; // kept for this tab only: gone when the tab closes

/** Saved answers for everyone, and live answers for visitors who bring their own key. */
export function Engineer({ examples, score }: { examples: Reply[]; score: { right: number; asked: number } }) {
  const [now, setNow] = useState<Reply>(examples[0]), [text, setText] = useState(""), [step, setStep] = useState(""), [note, setNote] = useState(""), [link, setLink] = useState<Connected | null>(null), [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { try { const s = sessionStorage.getItem(STORE); if (s) setLink(JSON.parse(s)); } catch { /* storage is off: the key lasts until the page reloads */ } }, []);
  const keep = (l: Connected | null) => { setLink(l); try { l ? sessionStorage.setItem(STORE, JSON.stringify(l)) : sessionStorage.removeItem(STORE); } catch { /* as above */ } };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); const question = text.split(/\s+/).join(" ").trim(); if (question.length < 3 || step) return;
    if (!link) { setOpen(true); setNote("Live answers use your own AI key. Add one below, then press Ask again."); return; }
    setNote(""); setStep("Loading the race data (about 11 MB, once)");
    try {
      const [prompts] = await Promise.all([fetch("/data/engineer-prompt.json").then((r) => r.json() as Promise<Prompts>), openDatabase()]);
      setNow({ ...(await ask(question, link, prompts, run, setStep)), live: true }); setText("");
    } catch (err) { setNote(err instanceof Problem ? err.message : "The race data could not load in this browser. Reload the page and try again."); } finally { setStep(""); }
  };

  return (
    <section id="engineer" className="night bg-bg py-24 text-ink md:py-32">
      <div className="wrap grid gap-x-16 gap-y-12 lg:grid-cols-[0.85fr_1.15fr]">
        <div>
          <h2 className="display text-[clamp(3.4rem,8vw,7.25rem)]">Ask the race engineer</h2>
          <p className="mt-7 max-w-[52ch] text-[18px] leading-[1.5] text-soft">Type a question in plain English. It becomes a database query, the query runs on the race data, and the answer comes back with the query shown, so you can check it.</p>
          <p className="mt-4 max-w-[52ch] text-[18px] leading-[1.5] text-soft">It can only read, only from this database, and it says so when the data can&rsquo;t answer. I wrote {score.asked} test questions with known answers. The version behind the saved answers got {score.right} of them right.</p>
          <div className="mt-7"><p className="text-[17px] font-extrabold">Saved questions</p><div className="mt-3 border-t border-line-strong">{examples.map((x) => <button key={x.question} onClick={() => { setNow(x); setNote(""); }} className={cn("block w-full border-b border-line px-0 py-3 text-left text-[17px] leading-snug text-soft transition-[padding,color,background-color] duration-300 hover:bg-tint hover:pl-3 hover:text-ink", now.question === x.question && "bg-sc pl-3 font-bold text-[#0d1117] hover:bg-sc hover:text-[#0d1117]")}>{x.question}</button>)}</div></div>
        </div>
        <div className="panel relative min-w-0 self-start overflow-hidden lg:sticky lg:top-24">
          <form onSubmit={submit} className="flex items-stretch border-b border-line"><input ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="Your question" placeholder="Which circuit has the slowest pit stops?" className="h-[72px] min-w-0 flex-1 bg-transparent px-5 text-[19px] font-semibold outline-none placeholder:font-normal placeholder:text-dim focus-visible:shadow-[inset_0_-3px_0_var(--color-sc)]" />
            <button disabled={!!step || text.trim().length < 3} className="flex items-center gap-2.5 bg-sc px-7 text-[18px] font-extrabold text-[#0d1117] transition-colors hover:bg-[#ffe662] disabled:bg-raised disabled:text-dim">{step ? <LoaderCircle className="size-4 animate-spin" /> : <CornerDownLeft className="size-4" />}Ask</button></form>
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-2 text-[15.5px]">
            <span className="flex items-center gap-2 text-soft"><span className={cn("size-2 rounded-full", link ? "bg-ham-hi" : "bg-dim")} />{link ? <>Live answers on, with {PROVIDERS[link.provider].name}</> : "Live answers are off"}</span>
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-8 items-center gap-2 rounded-[3px] px-2 font-semibold hover:bg-tint"><KeyRound className="size-4" />{link ? "Change" : "Use your own AI key"}</button>
          </div>
          <AnimatePresence initial={false}>{open && <motion.div key="keys" initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden border-b border-line"><Keys link={link} keep={keep} done={() => { setNote(""); field.current?.focus(); }} close={() => setOpen(false)} /></motion.div>}</AnimatePresence>
          {(note || step) && <p role="status" className={cn("border-b border-line px-5 py-3 text-[16px]", note ? "bg-sc font-semibold text-[#0d1117]" : "text-soft")}>{note || `${step}...`}</p>}
          <AnimatePresence mode="wait"><motion.div key={now.question + now.answer} initial={{ opacity: 0, y: 8 }} animate={{ opacity: step ? 0.4 : 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="p-6" aria-live="polite">
            <p className="text-[17px] text-soft">{now.question}</p><p className="mt-2.5 text-[clamp(1.6rem,2.4vw,2.1rem)] leading-[1.15] font-extrabold">{now.answer}</p>
            {now.live && now.sql && <p className="mt-2 text-[16px] text-soft">Written live, so it can be wrong. Check that the query asks what you meant.</p>}
            {now.sql && <div className="mt-6 overflow-hidden rounded-[3px] border border-line bg-bg"><p className="flex items-center gap-2 border-b border-line px-4 py-2 text-[15px] font-semibold text-soft"><Database className="size-3.5" />The query it wrote</p><pre className="max-h-72 overflow-auto p-4 font-code text-[13px] leading-relaxed"><Sql text={now.sql} /></pre></div>}
            {!!now.rows?.length && <div className="mt-4 overflow-x-auto rounded-[3px] border border-line"><table className="w-full text-left text-[15.5px]"><thead><tr>{now.columns?.map((c, i) => <th key={i} className="border-b border-line px-4 py-2 font-semibold text-soft">{c.replaceAll("_", " ")}</th>)}</tr></thead><tbody>{now.rows.slice(0, 6).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border-b border-line/50 px-4 py-2 last:border-b-0">{typeof v === "number" ? (/year|season/i.test(now.columns?.[j] ?? "") ? v : Number(v.toFixed(3)).toLocaleString("en-US")) : String(v ?? "")}</td>)}</tr>)}</tbody></table>{now.rows.length > 6 && <p className="border-t border-line px-4 py-2 text-[13px] text-dim">First 6 of {now.rows.length} rows.</p>}</div>}
          </motion.div></AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function Keys({ link, keep, done, close }: { link: Connected | null; keep: (l: Connected | null) => void; done: () => void; close: () => void }) {
  const [provider, setProvider] = useState(link?.provider ?? "openai"), [key, setKey] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), id = useId(), p = PROVIDERS[provider];
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); const k = key.trim(); if (!k || busy) return; setBusy(true); setProblem("");
    try { keep({ provider, key: k, ...(await connect(provider, k)) }); setKey(""); done(); } catch (err) { setProblem(err instanceof Problem ? err.message : "Something went wrong. Try again."); } finally { setBusy(false); }
  };
  return (
    <div className="bg-raised/50 p-6">
      <div className="flex items-start justify-between gap-4"><p className="text-[16px] font-bold">{link ? "Live answers are on" : "Get live answers with your own AI key"}</p><button onClick={close} aria-label="Close" className="-mt-1 -mr-2 grid size-8 place-items-center rounded-[3px] text-soft hover:bg-tint hover:text-ink"><X className="size-4" /></button></div>
      {link ? (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-[13.5px] text-soft">Model<select value={link.model} onChange={(e) => keep({ ...link, model: e.target.value })} className="mt-1.5 block h-11 w-full min-w-44 rounded-[3px] border border-line-strong bg-bg px-3 text-[15px] text-ink">{link.models.map((m) => <option key={m}>{m}</option>)}</select></label>
          <button onClick={() => keep(null)} className="h-11 rounded-[3px] border border-line-strong px-4 text-[14.5px] font-semibold hover:bg-tint">Remove key</button>
        </div>
      ) : (
        <form onSubmit={go}>
          <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Who your key is from">{Object.entries(PROVIDERS).map(([k, v]) => <button type="button" key={k} onClick={() => { setProvider(k); setProblem(""); }} aria-pressed={provider === k} className={cn("h-11 rounded-[3px] border border-line px-2 text-[14px] font-semibold text-soft transition-colors hover:text-ink", provider === k && "border-ink bg-tint text-ink")}>{v.name}</button>)}</div>
          <label htmlFor={id} className="mt-4 block text-[13.5px] text-soft">Your {p.name} key</label>
          <div className="mt-1.5 flex gap-2"><input id={id} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" className="h-11 min-w-0 flex-1 rounded-[3px] border border-line-strong bg-bg px-3 text-[15px] outline-none focus:border-ink" />
            <button disabled={busy || !key.trim()} className="flex h-11 items-center gap-2 rounded-[3px] bg-ink px-4 text-[14.5px] font-bold text-bg disabled:opacity-40">{busy && <LoaderCircle className="size-4 animate-spin" />}Connect</button></div>
          {problem && <p role="alert" className="mt-2.5 text-[14px] text-tyre-soft">{problem}</p>}
          <p className="mt-2.5 text-[13.5px] text-soft"><a href={p.keys} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">Get a key from {p.name}</a></p>
        </form>
      )}
      <p className="mt-5 flex gap-2.5 border-t border-line pt-4 text-[13.5px] leading-relaxed text-soft"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-ham-hi" /><span>Your key stays in this browser tab and is forgotten when you close it. It goes straight to {p.name}, never to this site. {p.name} charges you for each question, so use a key with a spending limit.</span></p>
    </div>
  );
}

const WORDS = /\b(SELECT|FROM|WHERE|JOIN|LEFT|INNER|ON|USING|GROUP BY|ORDER BY|HAVING|LIMIT|AS|AND|OR|NOT|NULL|IS|IN|BETWEEN|CASE|WHEN|THEN|ELSE|END|WITH|DISTINCT|DESC|ASC|OVER|PARTITION BY|FILTER|UNION|TRUE|FALSE)\b|('[^']*')|\b(\d+(?:\.\d+)?)\b|(--[^\n]*)/gi;
export function Sql({ text }: { text: string }) {
  const out: React.ReactNode[] = []; let last = 0;
  for (const m of text.matchAll(WORDS)) { out.push(text.slice(last, m.index)); out.push(<span key={m.index} className={m[1] ? "text-ham-hi" : m[2] ? "text-ver-hi" : m[3] ? "text-sc" : "text-dim"}>{m[0]}</span>); last = m.index! + m[0].length; }
  return <code>{out}{text.slice(last)}</code>;
}
