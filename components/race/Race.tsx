"use client";
import { ArrowDown, Play } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gapAt, LEVEL, sample, type Clock } from "@/lib/replay";
import type { Code, Lap } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WATCH } from "@/lib/watch";
import { CHAPTERS, LAST, Story } from "./chapters";
import { Player, VIEWS } from "./Player";
import type { View } from "./Scene";
import { TrackMap } from "./TrackMap";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

const COPY: Record<string, { title: string; body: string }> = {
  stay: { title: "Hamilton stays out", body: "Five laps from an eighth title, someone crashes and the safety car comes out. He leads by 11.9 seconds on hard tyres that have already done 40 laps. If he stops for new ones, he could lose first place." },
  stop: { title: "Verstappen stops", body: "He has nothing to lose, so he takes fresh soft tyres. Then everyone queues behind the safety car, and Hamilton’s lead disappears." },
  restart: { title: "One lap left", body: "The safety car goes in. From here this is the real last lap, built from both cars’ position data. Hamilton starts it 0.456 seconds ahead." },
  pass: { title: "Turn 5", body: "Verstappen goes down the inside and takes the lead." },
  fight: { title: "Hamilton comes back", body: "Two long straights, and he closes right up again on tyres 37 laps older." },
  level: { title: "0.000", body: "At the end of the second sector, official timing can’t split them. The famous pass hasn’t settled anything." },
  away: { title: "Turn 9", body: "This is where it’s decided. The gap opens here and never closes." },
  finish: { title: "2.256 seconds", body: "Verstappen wins the race and the championship. So, should Hamilton have pitted?" },
};
const START = CHAPTERS.map((_, i) => CHAPTERS.slice(0, i).reduce((s, c) => s + c.weight, 0)), TOTAL = START[LAST] + CHAPTERS[LAST].weight;
const WIPE = 0.55; // how far into the last chapter the chequered flag starts to fall

/** The race as a place you scroll through, with a full player on the same scene. */
export function Race({ lap, clock }: { lap: Lap | null; clock: Clock | null }) {
  const [view, setView] = useState<View>("director"), [open, setOpen] = useState(false), [visible, setVisible] = useState(true), [webgl, setWebgl] = useState(true), [ready, setReady] = useState(false), [still, setStill] = useState(false);
  const story = useMemo(() => new Story(), []), box = useRef<HTMLElement>(null), caps = useRef<(HTMLElement | null)[]>([]), flag = useRef<HTMLCanvasElement>(null), tags = { VER: useRef<HTMLDivElement>(null), HAM: useRef<HTMLDivElement>(null) };
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const c = document.createElement("canvas"); setWebgl(!!(c.getContext("webgl2") || c.getContext("webgl")));
    const q = matchMedia("(prefers-reduced-motion: reduce)"), f = () => setStill(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f);
  }, []);

  useEffect(() => { // scroll is the only thing that moves the story
    const place = () => {
      const el = box.current; if (!el) return; const r = el.getBoundingClientRect(), done = -r.top / innerHeight; setVisible(r.bottom > innerHeight * 0.02);
      let i = 0; while (i < LAST && done >= START[i + 1]) i++;
      story.at = Math.max(0, Math.min(LAST + 1, i + (done - START[i]) / CHAPTERS[i].weight));
      caps.current.forEach((c, n) => {
        if (!c) return; const d = story.at - n - (n ? 0.0 : 0.02), live = n === 0 ? 1 - Math.max(0, (d - 0.12) / 0.2) : Math.min(1 - Math.max(0, (-0.22 - d) / 0.16), 1 - Math.max(0, (d - 0.42) / 0.16)), v = Math.max(0, Math.min(1, live));
        c.style.opacity = String(v); c.style.visibility = v > 0.01 ? "visible" : "hidden"; c.style.transform = `translateY(${(n ? -d : -Math.max(0, d)) * 90}px)`;
      });
      const k = (story.at - LAST - WIPE) / (1 - WIPE); if (flag.current) wipe(flag.current, Math.max(0, Math.min(1, k))); el.toggleAttribute("data-day", k > 0.72);
    };
    place(); addEventListener("scroll", place, { passive: true }); addEventListener("resize", place); return () => { removeEventListener("scroll", place); removeEventListener("resize", place); };
  }, [story, ready]);

  const watch = useCallback((t = 0, play = true) => {
    if (!clock || !box.current) return;
    if (box.current.getBoundingClientRect().top < -4 * innerHeight || box.current.getBoundingClientRect().top > 0) scrollTo({ top: box.current.offsetTop, behavior: "instant" });
    story.on = false; setOpen(true); document.documentElement.style.overflow = "hidden"; document.documentElement.dataset.player = ""; clock.setRate(1); clock.seek(t); if (play) clock.play();
  }, [clock, story]);
  const close = useCallback(() => { clock?.pause(); story.on = true; setOpen(false); document.documentElement.style.overflow = ""; delete document.documentElement.dataset.player; if (clock) { const c = CHAPTERS[Math.min(LAST, Math.round(story.at))]; clock.t = c.t[0]; clock.jumps++; } }, [clock, story]);
  useEffect(() => {
    if (!clock) return; const q = new URLSearchParams(location.search), t = q.get("t"), v = q.get("view") as View | null; // ?t=26&view=follow opens the player paused at a moment
    if (v && VIEWS.some((x) => x.id === v)) setView(v); if (t) watch(Number(t), false);
    const f = (e: Event) => watch((e as CustomEvent<number>).detail); addEventListener(WATCH, f); return () => { removeEventListener(WATCH, f); document.documentElement.style.overflow = ""; delete document.documentElement.dataset.player; };
  }, [clock, watch]);

  return (
    <section ref={box} id="replay" className="night relative bg-[#07090d] text-ink" style={{ height: `${(TOTAL + 1) * 100}svh` }} aria-label="The last lap">
      <div className="sticky top-0 isolate h-[100svh] min-h-[560px] overflow-hidden">
        {/* the first frame, shown until the 3D scene is ready and kept if it can't run */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <picture><source media="(max-aspect-ratio: 68/100)" srcSet="/hero-tall.jpg" /><source media="(max-aspect-ratio: 1/1)" srcSet="/hero-mid.jpg" /><img src="/hero.jpg" alt="" fetchPriority="high" className={cn("absolute inset-0 -z-20 size-full object-cover transition-opacity duration-700", ready && "opacity-0")} /></picture>
        <div className="absolute inset-0 -z-10">{lap && clock && webgl && <Scene lap={lap} clock={clock} view={view} story={story} active={visible} tags={tags} still={still} onReady={onReady} />}{lap && clock && !webgl && open && <div className="absolute inset-0 bg-bg"><TrackMap lap={lap} clock={clock} className="absolute inset-0 m-auto w-4/5 max-w-4xl" /></div>}</div>

        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {(["VER", "HAM"] as Code[]).map((code) => (
            <div key={code} ref={tags[code]} className="absolute top-0 left-0 flex items-stretch overflow-hidden rounded-[3px] text-[14px] font-extrabold opacity-0 shadow-lg will-change-transform">
              <span className={cn("px-1.5 py-0.5 text-[#0a0d12]", code === "VER" ? "bg-ver-hi" : "bg-ham-hi")}>{code}</span><span className="bg-[#0b0f15]/90 px-1.5 py-0.5 whitespace-nowrap"><span data-speed>0</span> <span className="text-[11px] font-semibold text-soft">km/h</span></span>
            </div>))}
        </div>

        <div className={cn("transition-opacity duration-300", open && "pointer-events-none opacity-0")} inert={open}>
          <article ref={(e) => { caps.current[0] = e; }} className="absolute inset-x-0 bottom-0 pb-7 md:pb-12">
            <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[150%] bg-[linear-gradient(0deg,rgb(6_8_12/0.86),rgb(6_8_12/0.45)_45%,transparent)]" />
            <h1 className="sr-only">Should Hamilton have pitted?</h1>
            <div className="wrap grid items-end gap-x-10 gap-y-5 md:grid-cols-[minmax(0,46ch)_auto] md:justify-between">
              <p className="text-[17px] leading-[1.5] text-[#e6ebf1] md:text-[19px]">Abu Dhabi, December 2021. Two drivers level on points, five laps left, and a safety car. One kept his old tyres and lost the title on the last lap. I used 137 races to find out if that was the wrong call.</p>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => watch()} disabled={!lap} className="btn-sc"><Play className="size-4 fill-current" />Watch the last lap</button>
                <a href="#answer" className="btn-ghost">Skip to the answer</a>
              </div>
              <p className="hidden items-center gap-2 text-[15px] font-semibold text-soft md:col-span-2 md:flex"><ArrowDown className="size-4 nudge" />Scroll to drive the lap</p>
            </div>
          </article>
          {CHAPTERS.slice(1).map((c, i) => { const x = COPY[c.id], figure = /^\d/.test(x.title); return (
            <article key={c.id} ref={(e) => { caps.current[i + 1] = e; }} className={cn("invisible absolute inset-x-0 opacity-0", i < 2 ? "bottom-[7svh]" : "bottom-[15svh]", c.side === "right" && "md:text-right")}>
              <div className={cn("pointer-events-none absolute -inset-x-0 -top-[26svh] -bottom-[17svh] -z-10 bg-[linear-gradient(0deg,rgb(4_6_10/0.9)_20%,rgb(4_6_10/0.62)_62%,transparent)] md:-inset-y-[22svh] md:w-3/5", c.side === "right" ? "md:right-0 md:left-auto md:bg-[radial-gradient(90%_70%_at_100%_60%,rgb(4_6_10/0.82),transparent)]" : "md:bg-[radial-gradient(90%_70%_at_0%_60%,rgb(4_6_10/0.82),transparent)]")} />
              <div className="wrap"><h2 className={cn("display text-[clamp(3.6rem,9vw,8.75rem)]", figure && "tabular-nums")}>{x.title}</h2><p className={cn("mt-4 max-w-[40ch] text-[18px] leading-[1.45] text-[#dfe5ec] md:text-[21px]", c.side === "right" && "md:ml-auto")}>{x.body}</p></div>
            </article>); })}
          {lap && clock && <Rail lap={lap} clock={clock} story={story} />}
        </div>
        <canvas ref={flag} className="pointer-events-none absolute inset-0 z-10 size-full" aria-hidden />
        {open && lap && clock && <Player lap={lap} clock={clock} view={view} setView={setView} close={close} />}
      </div>
    </section>
  );
}

/** The lap as a line, with both cars on it. Click a corner to go there. */
function Rail({ lap, clock, story }: { lap: Lap; clock: Clock; story: Story }) {
  const box = useRef<HTMLDivElement>(null), ver = useRef<HTMLImageElement>(null), ham = useRef<HTMLImageElement>(null), says = useRef<HTMLSpanElement>(null), done = useRef<HTMLSpanElement>(null), L = lap.meta.track_length_m;
  const stops = CHAPTERS.map((c, i) => ({ c, i })).filter(({ c }) => c.t[1] > 0), name: Record<string, string> = { restart: "Restart", pass: "Turn 5", fight: "The straights", level: "Sector 2", away: "Turn 9", finish: "Finish" };
  useEffect(() => {
    let id = 0; const tick = () => {
      id = requestAnimationFrame(tick); const el = box.current; if (!el || !story.on) return; const show = Math.max(0, Math.min(1, (story.smooth - 2.6) * 4)) * Math.max(0, Math.min(1, (LAST + WIPE - story.smooth) * 6));
      el.style.opacity = String(show); el.style.pointerEvents = show > 0.5 ? "auto" : "none"; el.inert = show < 0.5; if (!show) return;
      const v = sample(lap.drivers.VER, "s", clock.t), h = sample(lap.drivers.HAM, "s", clock.t), gap = gapAt(lap, clock.t);
      ver.current!.style.left = `${(v / L) * 100}%`; ham.current!.style.left = `${(h / L) * 100}%`; done.current!.style.transform = `scaleX(${Math.min(1, Math.max(v, h) / L)})`;
      const text = Math.abs(gap) < LEVEL ? "Level" : `${gap > 0 ? "Verstappen" : "Hamilton"} by ${Math.abs(gap).toFixed(1)} s`; if (says.current!.textContent !== text) says.current!.textContent = text;
    }; tick(); return () => cancelAnimationFrame(id);
  }, [lap, clock, story, L]);
  const go = (i: number) => { const el = document.getElementById("replay")!; scrollTo({ top: el.offsetTop + START[i] * innerHeight + 2, behavior: "smooth" }); };
  return (
    <div ref={box} className="absolute inset-x-0 bottom-6 opacity-0 md:bottom-9"><div className="wrap">
      <div className="mb-5 flex justify-between text-[15px] font-bold"><span>Lap 58 of 58</span><span ref={says} aria-live="off" /></div>
      <div className="relative h-px bg-white/35"><span ref={done} className="absolute inset-x-0 -top-px h-[3px] origin-left bg-sc" />
        {stops.map(({ c, i }) => { const s = c.id === "restart" ? 0 : c.id === "pass" ? 1419 : c.id === "fight" ? 2200 : c.id === "level" ? 3512 : c.id === "away" ? 3691 : L; return <button key={c.id} onClick={() => go(i)} aria-label={`Go to ${name[c.id]}`} className="group absolute top-1/2 -translate-1/2 p-3" style={{ left: `${(s / L) * 100}%` }}><span className="block h-3 w-[3px] bg-white transition-transform group-hover:scale-y-175" /><span className={cn("absolute top-full left-1/2 hidden -translate-x-1/2 text-[13px] font-semibold whitespace-nowrap text-soft group-hover:text-ink md:block", c.id === "restart" && "left-3 translate-x-0", c.id === "finish" && "right-3 left-auto translate-x-0", c.id === "away" && "left-3 translate-x-0", c.id === "level" && "right-3 left-auto translate-x-0")}>{name[c.id]}</span></button>; })}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={ham} src="/cars/ham-top.webp" alt="" className="absolute -top-[17px] w-[46px] -translate-x-full" />{/* eslint-disable-next-line @next/next/no-img-element */}<img ref={ver} src="/cars/ver-top.webp" alt="" className="absolute top-[1px] w-[46px] -translate-x-full" />
      </div></div></div>
  );
}

/** The chequered flag: squares grow in a wave until the next page has covered the race. */
function wipe(c: HTMLCanvasElement, k: number) {
  const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio); if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = c.getContext("2d")!; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); if (k <= 0) return; if (k > 0.985) { g.fillStyle = "#ffd60a"; g.fillRect(0, 0, w, h); return; }
  const cols = Math.max(8, Math.round(w / 110)), z = w / cols, rows = Math.ceil(h / z), y0 = h - rows * z;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const wave = ((rows - y) / rows) * 0.3 + (Math.sin(x * 1.7) * 0.5 + 0.5) * 0.08, a = Math.max(0, Math.min(1, (k - wave * 0.9) / 0.26)), b = Math.max(0, Math.min(1, (k - 0.36 - wave) / 0.26)); if (!a) continue;
    const box = (s: number, fill: string) => { const e = 1 - (1 - s) ** 3, q = z * e + (e === 1 ? 0.7 : 0); g.fillStyle = fill; g.fillRect(x * z + (z - q) / 2, y0 + y * z + (z - q) / 2, q, q); };
    box(a, (x + y) % 2 ? "#0b0e13" : "#f4f6f8"); if (b) box(b, "#ffd60a");
  }
}
