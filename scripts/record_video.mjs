// Films the running site for a short vertical video (1080 x 1350, 30 frames a second, no sound).
// Time in the page is driven by hand, one frame at a time, so motion is smooth however slow the capture is.
//
//   npm run build && npm start            in one terminal
//   node scripts/record_video.mjs         in another; writes out/dataprix.mp4, a tour of the site (needs Chrome and ffmpeg)
//   node scripts/record_video.mjs race    films one scene; `join` puts the filmed scenes together
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const FPS = 30, OUT = "out/video", FADE = 0.3, SITE = process.env.SITE ?? "http://localhost:4310";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** Runs in the page before anything else: a clock that only moves when told to, for scripts and for CSS. */
function manualClock() {
  const now = performance.now.bind(performance), date = Date.now.bind(Date), raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window), ct = clearTimeout.bind(window), caf = cancelAnimationFrame.bind(window);
  delete Element.prototype.animate; // so every scripted animation follows this clock and not the browser's own
  let on = false, t = 0, d0 = 0, id = 1; const frames = new Map(), timers = new Map(), css = new WeakMap();
  performance.now = () => (on ? t : now()); Date.now = () => (on ? d0 + t : date());
  window.requestAnimationFrame = (f) => (on ? (frames.set(++id, f), 1e9 + id) : raf(f)); window.cancelAnimationFrame = (i) => (i > 1e9 ? frames.delete(i - 1e9) : caf(i));
  window.setTimeout = (f, ms = 0, ...a) => (on ? (timers.set(++id, { at: t + ms, f: () => f(...a) }), 2e9 + id) : st(f, ms, ...a)); window.clearTimeout = (i) => (i > 2e9 ? timers.delete(i - 2e9) : ct(i));
  window.__clock = {
    start() { t = now(); d0 = date() - t; on = true; },
    step(ms) {
      t += ms;
      for (const [k, v] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (v.at <= t) { timers.delete(k); v.f(); }
      const due = [...frames.values()]; frames.clear(); due.forEach((f) => f(t));
      for (const a of document.getAnimations()) { if (!css.has(a)) { css.set(a, t - (Number(a.currentTime) || 0)); a.pause(); } const end = a.effect?.getComputedTiming().endTime ?? Infinity, at = t - css.get(a); if (at >= end) a.finish(); else a.currentTime = at; }
    },
  };
}

// The race is one long shot. Each stop: seconds into the shot, position in the story (3.1 is just after chapter 3 begins).
const RACE = [[0, 0], [2.7, 0.02], [4.1, 0.96], [6.0, 1.12], [7.2, 1.98], [9.0, 2.12], [10.4, 2.98], [12.8, 3.2], [14.0, 4.0], [17.0, 4.32], [18.2, 5.0], [20.4, 5.25], [21.6, 6.0], [23.8, 6.3], [24.9, 6.98], [26.9, 7.25], [28.1, 7.85], [30.6, 8.45], [32.0, 9.0]];
const SHORT = { "Hamilton stays out": "Old hard tyres. First place to lose.", "Verstappen stops": "Fresh soft tyres. Nothing to lose.", "One lap left": "The real last lap, from both cars’ position data.", "Hamilton comes back": "Two straights later, he’s right there.", "0.000": "Dead level at the end of sector two.", "Turn 9": "Now it’s decided.", "2.256 seconds": "Verstappen wins the title. Was Hamilton’s call wrong?" };
const TALL = { w: 800, h: 1000, dpr: 1.35 };
const CLEAN = `header { display: none !important } html { scroll-behavior: auto !important } ::-webkit-scrollbar { display: none }`;

const SCENES = [
  { name: "race", secs: 32, view: TALL, style: `${CLEAN} #replay article:first-of-type .wrap > :not(p:first-child) { display: none } #replay article:first-of-type p { font-size: 27px; font-weight: 700; line-height: 1.3 } #replay article p { font-size: 29px !important; max-width: 24ch !important } #replay article h2 { font-size: 118px !important }`,
    setup: `document.querySelector('#replay article p').textContent = 'Abu Dhabi 2021. The championship, decided on the last lap.'; for (const a of document.querySelectorAll('#replay article')) { const s = (${JSON.stringify(SHORT)})[a.querySelector('h2')?.textContent]; if (s) a.querySelector('p').textContent = s; }`,
    frame: `story(along(${JSON.stringify(RACE)}, s))` },
  { name: "answer", secs: 4.4, view: TALL, style: `${CLEAN} #answer > .wrap { padding-top: 90px !important } #answer .wrap .grid { font-size: 27px !important; grid-template-columns: 1fr !important } #answer .wrap .grid p + p { display: none }`, frame: `at('#answer', 0)` },
  { name: "call", secs: 4.6, view: TALL, style: CLEAN, frame: `at('#decision', ${40}); if (s > 0.1) at('#decision', along([[0, 70], [1.1, 330]], s)); once('stay', s > 1.5, () => document.querySelectorAll('#decision button[aria-pressed]')[1].click())` },
  { name: "endings", secs: 3.6, view: TALL, style: `${CLEAN} #decision > .wrap.mt-16.grid { grid-template-columns: 1fr !important }`, before: `document.querySelectorAll('#decision button[aria-pressed]')[1].click()`, settle: 1800, frame: `once('again', s > 0.35, () => [...document.querySelectorAll('#decision button')].find((b) => b.textContent.trim() === 'Again').click()); at('#decision figure', along([[0, -60], [2.0, -60], [3.4, 560]], s))` },
  { name: "restart", secs: 4.4, view: TALL, style: `${CLEAN} #duel .wrap { padding-top: 60px !important }`, frame: `at('#duel', 0); const e = document.querySelectorAll('#duel input[type=range]')[2]; set(e, Math.round(along([[0, 45], [0.9, 45], [2.2, 4], [2.6, 4], [3.8, 45]], s)))` },
  { name: "end", secs: 3.4, view: TALL, style: CLEAN, end: true, frame: "" },
  { name: "pass", secs: 7, view: { w: 960, h: 540, dpr: 1 }, only: true, style: `${CLEAN} #replay article, #replay [class*="bottom-6"] { visibility: hidden !important }`, frame: `story(along([[0, 3.86], [5.6, 4.42], [7, 4.46]], s))` },
];

function helpers(style, scene) {
  document.head.insertAdjacentHTML("beforeend", `<style>${style}</style>`);
  const W = [1, 1.15, 1.05, 1.25, 1.4, 1.15, 1.05, 1.1, 1.5], done = new Set(), ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
  window.along = (stops, s) => { let i = 0; while (i + 1 < stops.length && s >= stops[i + 1][0]) i++; const [a, x] = stops[i], [b, y] = stops[i + 1] ?? [a + 1, x]; return x + (y - x) * ease(Math.max(0, Math.min(1, (s - a) / (b - a)))); };
  window.story = (p) => { const i = Math.min(8, Math.floor(p)); scrollTo({ top: document.getElementById("replay").offsetTop + (W.slice(0, i).reduce((x, y) => x + y, 0) + (p - i) * W[i]) * innerHeight, behavior: "instant" }); };
  window.at = (sel, down) => scrollTo({ top: document.querySelector(sel).getBoundingClientRect().top + scrollY + down, behavior: "instant" });
  window.once = (k, when, f) => { if (when && !done.has(k)) { done.add(k); f(); } };
  window.set = (e, v) => { if (e.value === String(v)) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, String(v)); e.dispatchEvent(new Event("input", { bubbles: true })); };
  if (scene.setup) eval(scene.setup);
  if (scene.end) {
    const mark = document.querySelector("header svg").outerHTML;
    document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;inset:0;z-index:200;background:#ffd60a;color:#0d1117;display:flex;flex-direction:column;justify-content:space-between;padding:70px 56px 0"><div><p class="display" style="font-size:86px;margin:0">Should Hamilton<br>have pitted?</p><p class="display" id="no" style="font-size:206px;line-height:.78;margin:44px 0 0 -6px">Probably<br>not.</p></div><div style="margin:0 -56px"><div style="padding:0 56px 34px;display:flex;align-items:flex-end;justify-content:space-between"><div style="display:flex;align-items:center;gap:16px;font-size:44px;font-weight:800">${mark}DataPrix</div><p style="font-size:30px;font-weight:800;margin:0">dataprix.vercel.app</p></div><div class="kerb" style="height:16px"></div><div class="asphalt" style="height:190px;position:relative;overflow:hidden"><img id="h" src="/cars/ham-top.webp" style="position:absolute;top:26px;width:330px"><img id="v" src="/cars/ver-top.webp" style="position:absolute;top:58px;width:330px"></div></div></div>`);
    document.querySelector("body > div:last-child svg").style.cssText = "width:54px;height:54px"; const h = document.querySelector("#h"), v = document.querySelector("#v"); h.style.top = "10px"; h.style.width = v.style.width = "230px"; v.style.top = "98px";
    window.__end = (s) => { h.style.left = `${-240 + 330 * s}px`; v.style.left = `${-330 + 395 * s}px`; };
  }
}

async function film(scene) {
  const dir = `${OUT}/${scene.name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const b = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars"] });
  const p = await b.newPage(), { w, h, dpr } = scene.view; await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr }); await p.evaluateOnNewDocument(manualClock);
  await p.goto(SITE + "/", { waitUntil: "networkidle0" }); await p.evaluate(() => document.fonts.ready); await new Promise((r) => setTimeout(r, 4000));
  if (scene.before) { await p.evaluate(scene.before); await new Promise((r) => setTimeout(r, scene.settle ?? 1500)); }
  await p.evaluate(helpers, scene.style, { ...scene, frame: undefined }); await p.evaluate(() => window.__clock.start());
  const n = Math.round(scene.secs * FPS), warm = scene.name === "race" ? 20 : scene.name === "pass" ? 150 : 0; // let the camera settle into the first frame
  for (let i = -warm; i < n; i++) {
    await p.evaluate(`(() => { const s = ${Math.max(0, i) / FPS}; ${scene.frame}; window.__end?.(s); __clock.step(${500 / FPS}); __clock.step(${500 / FPS}); })()`); // two half steps: the site sees 60 frames a second
    if (i >= 0) await p.screenshot({ path: `${dir}/${String(i).padStart(4, "0")}.jpg`, type: "jpeg", quality: 94 });
  }
  await b.close(); console.log(scene.name, n, "frames");
}

const only = process.argv[2], reel = SCENES.filter((s) => !s.only);
if (only !== "join") for (const s of SCENES.filter((s) => !only || only.split(",").includes(s.name))) await film(s);
if (!only || only === "join") {
  const inputs = reel.flatMap((s) => ["-framerate", String(FPS), "-i", `${OUT}/${s.name}/%04d.jpg`]);
  let at = 0, chain = "", last = "0:v"; reel.forEach((s, i) => { if (!i) { at = s.secs; return; } chain += `[${last}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${(at - FADE).toFixed(3)}[v${i}];`; last = `v${i}`; at += s.secs - FADE; });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", chain + `[${last}]scale=1080:1350:in_range=full:out_range=tv,format=yuv420p[v]`, "-map", "[v]", "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "out/dataprix.mp4"], { stdio: "inherit" });
  console.log("out/dataprix.mp4", at.toFixed(1), "s", (fs.statSync("out/dataprix.mp4").size / 1e6).toFixed(1), "MB");
}
