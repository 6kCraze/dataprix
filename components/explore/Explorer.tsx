"use client";
import { ChevronLeft, ChevronRight, CloudRain, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { cn } from "@/lib/utils";
import { RaceTrace, Strategy } from "./RaceCharts";
import { bright, TYRE, type Index, type Race } from "./types";

const FIRST = "2021-22";
export function Explorer({ index }: { index: Index }) {
  const [year, setYear] = useState(2021), [id, setId] = useState(FIRST), [race, setRace] = useState<Race | null>(null), [failed, setFailed] = useState(false), [mode, setMode] = useState<"position" | "gap">("position"), [picked, setPicked] = useState<string[]>([]), [find, setFind] = useState("");
  const cache = useRef(new Map<string, Race>());
  const open = useCallback((next: string) => { setId(next); setYear(Number(next.slice(0, 4))); history.replaceState(null, "", `?race=${next}`); }, []);
  useEffect(() => { const q = new URLSearchParams(location.search).get("race"); if (q && index.races.some((r) => r.race_id === q)) { setId(q); setYear(Number(q.slice(0, 4))); } }, [index]);
  useEffect(() => {
    let live = true; setFailed(false);
    const use = (r: Race) => { cache.current.set(id, r); if (live) { setRace(r); setPicked(r.drivers.slice(0, 2).map((d) => d.driver)); } };
    const hit = cache.current.get(id);
    if (hit) use(hit); else fetch(`/data/explore/${id}.json`).then((r) => { if (!r.ok) throw 0; return r.json(); }).then(use).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [id]);
  const row = index.races.find((r) => r.race_id === id)!, at = index.races.indexOf(row), season = index.seasons.find((s) => s.year === year)!;
  const list = useMemo(() => { const q = find.trim().toLowerCase(); return q ? index.races.filter((r) => `${r.event} ${r.circuit} ${r.country} ${r.year} ${r.winner}`.toLowerCase().includes(q)) : index.races.filter((r) => r.year === year); }, [index, year, find]);
  const toggle = (d: string) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].slice(-5)));
  const most = Math.max(...index.seasons.map((s) => s.overtakes / s.races));
  return (
    <main className="wrap pt-32 pb-28 md:pt-36">
      <h1 className="display text-[clamp(4.4rem,12.5vw,12rem)]">Race explorer</h1>
      <p className="mt-7 max-w-[58ch] text-[20px] leading-[1.5] text-soft">Every race behind the research. Pick one to see who ran where, when the safety car came out, and what each team did about tyres.</p>

      <div className="mt-10 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="group" aria-label="Season">{index.seasons.map((s) => (
        <button key={s.year} onClick={() => { setYear(s.year); setFind(""); }} aria-pressed={year === s.year} className={cn("border-t-[3px] border-line-strong bg-panel p-4 text-left transition-colors hover:border-ink", year === s.year && "border-ink bg-ink text-bg [&_.text-soft]:text-bg/75")}>
          <span className="figure-xl block text-[3rem]">{s.year}</span><span className="mt-3 block text-[15px] font-semibold text-soft">{(s.overtakes / s.races).toFixed(0)} overtakes a race</span>
          <span className="mt-2.5 block h-2 overflow-hidden bg-tint"><span className="block h-full bg-ver" style={{ width: `${(s.overtakes / s.races / most) * 100}%` }} /></span></button>))}</div>
      <SeasonStrip s={season} />

      <div className="mt-10 grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        <aside className="panel flex max-h-[420px] flex-col overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:self-start">
          <label className="flex items-center gap-2.5 border-b border-line px-4"><Search className="size-4 text-dim" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a race, circuit or winner" aria-label="Find a race, circuit or winner" className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-dim" /></label>
          <ul className="flex-1 overflow-y-auto p-1.5">{list.map((r) => <li key={r.race_id}><button onClick={() => open(r.race_id)} aria-current={r.race_id === id} className={cn("w-full rounded-[3px] px-3 py-2 text-left transition-colors hover:bg-tint", r.race_id === id && "bg-sc text-[#0d1117] hover:bg-sc [&_.text-soft]:text-[#0d1117]/75")}><span className="flex items-center justify-between gap-2 text-[16px] font-semibold"><span className="truncate">{r.event.replace(" Grand Prix", "")}{find && ` ${r.year}`}</span>{r.wet && <CloudRain className="size-3.5 shrink-0 text-alt" aria-label="Wet race" />}</span><span className="block truncate text-[15px] text-soft">{r.winner}</span></button></li>)}
            {!list.length && <li className="px-3 py-6 text-[16px] text-soft">No race matches &ldquo;{find}&rdquo;. Try a country, like Italy.</li>}</ul>
        </aside>

        <div className="min-w-0 space-y-4">
          <section className="panel p-5 md:p-7">
            <div className="flex items-start justify-between gap-4"><div><h2 className="display text-[clamp(2.8rem,5.4vw,5rem)]">{row.event} {row.year}</h2><p className="mt-3 text-[17px] text-soft">{row.circuit}, {new Date(row.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}{row.wet && ". Wet race."}</p></div>
              <div className="flex gap-1.5"><Step to={index.races[at - 1]?.race_id} open={open} label="Previous race"><ChevronLeft className="size-5" /></Step><Step to={index.races[at + 1]?.race_id} open={open} label="Next race"><ChevronRight className="size-5" /></Step></div></div>
            <dl className="mt-6 grid grid-cols-2 gap-5 border-t border-line pt-5 sm:grid-cols-4">{([["Winner", row.winner], ["Lead changes", row.lead_changes], ["Pit stops", row.stops], ["Safety cars", row.safety_cars]] as const).map(([k, v]) => <div key={k}><dt className="text-[15px] text-soft">{k}</dt><dd className="figure-xl mt-2 text-[2.3rem]">{v}</dd></div>)}</dl>
          </section>
          {failed && <p className="panel p-6 text-soft">This race did not load. Check your connection, then pick it again.</p>}
          {race && !failed && (<>
            <section className={cn("panel p-5 transition-opacity md:p-7", race.race_id !== id && "opacity-40")}>
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="display text-[2.5rem]">{mode === "position" ? "Who ran where" : "Gap to the leader"}</h3><p className="mt-1 text-[16px] text-soft">Click a line or a name to follow up to five drivers.</p></div>
                <div className="flex rounded-[3px] border border-line bg-raised p-1" role="group" aria-label="Chart">{(["position", "gap"] as const).map((m) => <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("h-8 rounded-[3px] px-3.5 text-[15px] font-semibold text-soft", mode === m && "bg-ink text-bg")}>{m === "position" ? "Position" : "Gap"}</button>)}</div></div>
              <div className="mt-4 flex flex-wrap gap-1.5">{race.drivers.map((d) => <button key={d.driver} onClick={() => toggle(d.driver)} aria-pressed={picked.includes(d.driver)} title={`${d.name}, ${d.team}`} className={cn("flex h-8 items-center gap-1.5 rounded-[3px] border border-line px-2 text-[15px] font-semibold text-dim transition-colors hover:text-ink", picked.includes(d.driver) && "border-ink bg-ink text-bg hover:text-bg")}><span className="h-3.5 w-[3px] rounded-full" style={{ background: bright(d.color) }} />{d.driver}</button>)}</div>
              <div className="mt-5"><RaceTrace race={race} picked={picked} toggle={toggle} mode={mode} /></div>
            </section>
            <section className="panel p-5 md:p-7"><h3 className="display text-[2.5rem]">Tyre strategy</h3><p className="mt-1 mb-5 text-[16px] text-soft">Each bar is one set of tyres, in finishing order.</p><Strategy race={race} picked={picked} toggle={toggle} /></section>
            <Results race={race} />
          </>)}
        </div>
      </div>
    </main>
  );
}

function Step({ to, open, label, children }: { to?: string; open: (id: string) => void; label: string; children: React.ReactNode }) {
  return <button disabled={!to} onClick={() => to && open(to)} aria-label={label} title={label} className="grid size-10 place-items-center rounded-[3px] border border-line-strong transition-colors hover:bg-ink hover:text-bg disabled:opacity-30">{children}</button>;
}

function SeasonStrip({ s }: { s: Index["seasons"][number] }) {
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-6 lg:grid-cols-[repeat(4,auto)_minmax(220px,1.4fr)]">
      {([[s.races, "races", 0], [s.laps, "laps", 0], [s.safety_cars, "safety cars", 0], [s.median_pit_loss, "seconds for a typical stop", 1]] as const).map(([v, k, d]) => <div key={k}><dt className="sr-only">{k}</dt><dd><NumberTicker key={`${s.year}${k}`} value={v} decimalPlaces={d} className="figure-xl text-[3.4rem] tracking-normal text-ink dark:text-ink" /><span className="mt-2 block text-[16px] font-semibold text-soft">{k}</span></dd></div>)}
      <div className="col-span-2 lg:col-span-1"><dt className="text-[16px] font-semibold text-soft">Share of dry laps by tyre</dt><dd className="mt-2"><span className="flex h-5 gap-[2px]">{["SOFT", "MEDIUM", "HARD"].map((c) => <span key={c} className="rounded-[2px]" style={{ width: `${s.compound_share[c] * 100}%`, background: TYRE[c] }} />)}</span><span className="mt-2 flex flex-wrap gap-x-4 text-[15px] text-soft">{["SOFT", "MEDIUM", "HARD"].map((c) => <span key={c} className="flex items-center gap-1.5"><span className="size-2 rounded-[2px]" style={{ background: TYRE[c] }} />{c.charAt(0) + c.slice(1).toLowerCase()} {Math.round(s.compound_share[c] * 100)}%</span>)}</span></dd></div>
    </dl>
  );
}

function Results({ race }: { race: Race }) {
  return (
    <section className="panel overflow-hidden"><h3 className="p-5 pb-3 display text-[2.5rem] md:px-7 md:pt-7">Result</h3><div className="overflow-x-auto px-5 pb-5 md:px-7 md:pb-7"><table className="w-full min-w-[620px] text-left text-[16px]">
      <thead><tr className="text-[15px] text-soft">{["", "Driver", "Team", "Started", "Gained", "Stops", "Status"].map((h) => <th key={h} className="border-b border-line-strong py-2 pr-4 font-semibold">{h || <span className="sr-only">Finish</span>}</th>)}</tr></thead>
      <tbody>{race.drivers.map((d) => { const up = d.grid && d.finish ? d.grid - d.finish : null; return <tr key={d.driver} className="hover:bg-tint"><td className="border-b border-line/60 py-2 pr-4 font-extrabold">{d.finish ?? ""}</td><td className="border-b border-line/60 py-2 pr-4 font-semibold whitespace-nowrap"><span className="mr-2.5 inline-block h-3.5 w-[3px] translate-y-0.5 rounded-full" style={{ background: bright(d.color) }} />{d.name}</td><td className="border-b border-line/60 py-2 pr-4 text-soft">{d.team}</td><td className="border-b border-line/60 py-2 pr-4 text-soft">{d.grid || "Pit lane"}</td><td className="border-b border-line/60 py-2 pr-4 text-soft">{up === null ? "" : up > 0 ? `+${up}` : up === 0 ? "0" : `−${-up}`}</td><td className="border-b border-line/60 py-2 pr-4 text-soft">{d.stops.length}</td><td className="border-b border-line/60 py-2 pr-4 text-soft">{d.status}</td></tr>; })}</tbody></table></div></section>
  );
}
