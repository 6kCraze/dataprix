"use client";
import { Camera, Clapperboard, Map as MapIcon, MoveHorizontal, Pause, Play, RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import { gapAt, LEVEL, sample, timeAt, useClock, type Clock } from "@/lib/replay";
import type { Code, Lap } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { View } from "./Scene";
import { TrackMap } from "./TrackMap";

const NAME: Record<Code, string> = { VER: "Verstappen", HAM: "Hamilton" };
export const VIEWS: { id: View; label: string; icon: typeof Camera }[] = [
  { id: "director", label: "Broadcast", icon: Clapperboard }, { id: "follow", label: "Follow", icon: Camera },
  { id: "side", label: "Side", icon: MoveHorizontal }, { id: "map", label: "Full track", icon: MapIcon },
];

/** The full player: every control over the real lap, on top of the same 3D scene. */
export function Player({ lap, clock, view, setView, close }: { lap: Lap; clock: Clock; view: View; setView: (v: View) => void; close: () => void }) {
  useClock(clock, 12);
  const moments = useMemo(() => [
    { label: "Restart", t: 0 }, { label: "The pass", t: timeAt(lap, "HAM", 1290) }, { label: "Hamilton fights back", t: timeAt(lap, "HAM", 2480) },
    { label: "Level", t: timeAt(lap, "HAM", 3330) }, { label: "Turn 9", t: timeAt(lap, "HAM", 3600) }, { label: "Finish", t: timeAt(lap, "VER", 5060) },
  ], [lap]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement) return;
      if (e.key === " ") { e.preventDefault(); clock.toggle(); }
      if (e.key === "ArrowRight") clock.seek(clock.t + 1);
      if (e.key === "ArrowLeft") clock.seek(clock.t - 1);
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [clock, close]);
  const now = moments.reduce((a, m, i) => (clock.t >= m.t - 0.05 ? i : a), 0);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25, duration: 0.5 }} className="night absolute inset-0 z-20 text-ink" role="dialog" aria-modal="true" aria-label="Replay of the last lap">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(5_8_12/0.7),transparent_20%,transparent_60%,rgb(5_8_12/0.88))]" />
      <button onClick={close} className="hud absolute top-4 right-4 z-10 flex h-11 items-center gap-2 px-4 text-[15px] font-semibold hover:bg-white/10 md:right-8"><X className="size-4" />Back to the story</button>
      <Tower lap={lap} clock={clock} />
      <div className="absolute top-20 right-5 hidden w-[250px] lg:right-8 lg:block"><div className="hud p-3"><TrackMap lap={lap} clock={clock} className="w-full" /></div></div>
      <div className="absolute inset-x-0 bottom-0 pb-4 md:pb-6">
        <div className="wrap">
          <div className="mb-3 hidden justify-between gap-4 md:flex"><Telemetry lap={lap} clock={clock} code="VER" /><Telemetry lap={lap} clock={clock} code="HAM" /></div>
          <div className="hud relative p-3 md:px-4">
            <div className="flex items-center gap-3 md:gap-4">
              <button onClick={() => clock.toggle()} aria-label={clock.playing ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center rounded-lg bg-ink text-[#0a0d12] transition-transform active:scale-95">
                {clock.playing ? <Pause className="size-5 fill-current" /> : clock.t >= clock.end ? <RotateCcw className="size-5" /> : <Play className="ml-0.5 size-5 fill-current" />}
              </button>
              <span className="w-[4.6ch] text-lg font-bold">{clock.t.toFixed(1)}<span className="text-xs font-medium text-dim">s</span></span>
              <input type="range" className="scrub" min={0} max={clock.end} step={0.1} value={clock.t} onChange={(e) => clock.seek(Number(e.target.value))} aria-label="Time in the lap" aria-valuetext={`${clock.t.toFixed(1)} seconds`} style={{ "--p": `${(clock.t / clock.end) * 100}%` } as React.CSSProperties} />
              <div className="hidden rounded-lg bg-white/5 p-1 sm:flex" role="group" aria-label="Playback speed">
                {[1, 2, 4].map((r) => <button key={r} onClick={() => clock.setRate(r)} aria-pressed={clock.rate === r} className={cn("h-8 rounded-md px-2.5 text-sm font-semibold text-soft", clock.rate === r && "bg-white/15 text-ink")}>{r}×</button>)}
              </div>
            </div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
                {moments.map((m, i) => <button key={m.label} onClick={() => { clock.seek(m.t); clock.play(); }} className={cn("h-8 shrink-0 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-soft transition-colors hover:bg-white/10 hover:text-ink", i === now && "bg-white/10 text-ink")}>{m.label}</button>)}
              </div>
              <div className="flex shrink-0 gap-1" role="group" aria-label="Camera">
                {VIEWS.map((v) => <button key={v.id} onClick={() => setView(v.id)} aria-pressed={view === v.id} aria-label={v.label} title={v.label} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-soft transition-colors hover:bg-white/10 hover:text-ink", view === v.id && "bg-white/15 text-ink")}><v.icon className="size-4" /><span className="hidden xl:inline">{v.label}</span></button>)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function Tower({ lap, clock }: { lap: Lap; clock: Clock }) {
  const gap = gapAt(lap, clock.t), level = Math.abs(gap) < LEVEL;
  const held = useRef<Code>("HAM");
  if (!level) held.current = gap > 0 ? "VER" : "HAM";
  const order: Code[] = held.current === "VER" ? ["VER", "HAM"] : ["HAM", "VER"];
  return (
    <div className="absolute top-20 left-5 w-[230px] lg:left-8">
      <div className="hud overflow-hidden">
        <div className="flex items-baseline justify-between border-b border-white/10 px-3 py-2 text-sm"><span className="font-bold">Lap 58 of 58</span><span className="text-xs text-soft">Final lap</span></div>
        {order.map((code, i) => (
          <motion.div layout key={code} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="flex items-center gap-2.5 px-3 py-2.5">
            <span className="w-3 text-lg font-extrabold">{level ? "=" : i + 1}</span>
            <span className="h-7 w-1 rounded-full" style={{ background: `var(--color-${code.toLowerCase()}-hi)` }} />
            <span className="flex-1 text-[15px] font-bold">{NAME[code]}<span className="block text-xs font-medium text-soft">{code === "VER" ? "Soft tyres, 8 laps old" : "Hard tyres, 45 laps old"}</span></span>
            <span className="text-sm font-semibold text-soft">{level ? "Level" : i ? `+${Math.abs(gap).toFixed(1)}` : ""}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function Telemetry({ lap, clock, code }: { lap: Lap; clock: Clock; code: Code }) {
  const c = lap.drivers[code], v = (k: "speed" | "throttle" | "brake" | "gear") => sample(c, k, clock.t), color = `var(--color-${code.toLowerCase()}-hi)`, braking = v("brake") > 0;
  return (
    <div className="hud flex items-center gap-5 px-4 py-3">
      <div className="flex items-center gap-2"><span className="h-9 w-1 rounded-full" style={{ background: color }} /><span className="text-sm font-bold">{NAME[code]}</span></div>
      <div className="w-[104px] text-right"><span className="text-[34px] leading-none font-extrabold">{Math.round(v("speed"))}</span><span className="ml-1 text-xs text-soft">km/h</span></div>
      <div className="text-center"><div className="text-2xl leading-none font-extrabold">{v("gear")}</div><div className="mt-1 text-[11px] text-soft">Gear</div></div>
      <div className="w-32 space-y-2 text-[11px] text-soft">
        <div className="flex items-center gap-2"><span className="w-12">Throttle</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12"><span className="block h-full rounded-full" style={{ width: `${v("throttle")}%`, background: color }} /></span></div>
        <div className="flex items-center gap-2"><span className="w-12">Brake</span><span className={cn("h-1.5 flex-1 rounded-full bg-white/12", braking && "bg-tyre-soft shadow-[0_0_10px_var(--color-tyre-soft)]")} /></div>
      </div>
    </div>
  );
}
