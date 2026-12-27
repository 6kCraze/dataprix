// Films the running site for a short vertical video (1080 x 1350, 30 frames a second, no sound).
// Time in the page is driven by hand, one frame at a time, so motion is smooth however slow the capture is.
//
//   npm run build && npm start            in one terminal
//   node scripts/record_video.mjs         in another; writes out/dataprix.mp4 (needs Chrome and ffmpeg)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const FPS = 30, W = 720, H = 900, OUT = "out/video", FADE = 0.35, SITE = "http://localhost:4310";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** Runs in the page before anything else: a clock that only moves when told to. */
function manualClock() {
  const now = performance.now.bind(performance), date = Date.now.bind(Date), raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window), ct = clearTimeout.bind(window), caf = cancelAnimationFrame.bind(window);
  delete Element.prototype.animate; // so every animation follows this clock and not the browser's own
  let on = false, t = 0, d0 = 0, id = 1; const frames = new Map(), timers = new Map();
  performance.now = () => (on ? t : now()); Date.now = () => (on ? d0 + t : date());
  window.requestAnimationFrame = (f) => (on ? (frames.set(++id, f), 1e9 + id) : raf(f)); window.cancelAnimationFrame = (i) => (i > 1e9 ? frames.delete(i - 1e9) : caf(i));
  window.setTimeout = (f, ms = 0, ...a) => (on ? (timers.set(++id, { at: t + ms, f: () => f(...a) }), 2e9 + id) : st(f, ms, ...a)); window.clearTimeout = (i) => (i > 2e9 ? timers.delete(i - 2e9) : ct(i));
  window.__clock = {
    start() { t = now(); d0 = date() - t; on = true; },
    step(ms) {
      t += ms;
      for (const [k, v] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (v.at <= t) { timers.delete(k); v.f(); }
      const due = [...frames.values()]; frames.clear(); due.forEach((f) => f(t));
    },
  };
}

const STYLE = `header, #replay .bottom-0, #replay h1, #replay h1 ~ * { display: none !important }
  html { scroll-behavior: auto !important } ::-webkit-scrollbar { display: none }
  #replay .top-20.left-5 { top: 34px !important; left: 34px !important; transform: scale(1.32); transform-origin: 0 0 } #replay .will-change-transform { font-size: 19px !important } #replay .will-change-transform span span { font-size: 14px !important }
  #cap { box-sizing: border-box; display: flex; flex-direction: column; justify-content: flex-end; position: fixed; inset: auto 0 0 0; z-index: 99; padding: 130px 44px 58px; background: linear-gradient(0deg, #07090d 52%, rgb(7 9 13 / .82) 72%, transparent); pointer-events: none }
  #cap p { margin: 0; font: 800 47px/1.08 var(--font-archivo); font-stretch: 112%; letter-spacing: -.02em; color: #eef2f7; text-wrap: balance } #cap small { display: block; margin-top: 16px; font: 500 25px/1.35 var(--font-archivo); letter-spacing: 0; color: #a7b3c4 }
  #end { position: fixed; inset: 0; z-index: 98; background: rgb(7 9 13 / .86); display: flex; flex-direction: column; justify-content: center; padding: 0 44px; font-family: var(--font-archivo) }`;

// Each caption: from, to (seconds within the scene), main line, optional second line.
const SCENES = [
  { name: "a", url: "/", secs: 3.6, caps: [[0, 9, "Should Hamilton have pitted?", "Abu Dhabi 2021. The championship, decided on the last lap."]], big: true,
    frame: `document.querySelector('#replay > div').style.transform = 'scale(' + (1 + 0.035 * s) + ')'` },
  { name: "b", url: "/?t=16.6", secs: 8.6, caps: [[0, 3.9, "Hamilton stayed out on old tyres. Verstappen has new ones."], [4.1, 9, "Turn 5. Verstappen takes the lead."]], frame: `seek(16.6 + s)`, style: `#cap { min-height: 342px }` },
  { name: "c", url: "/?t=0.1&view=map", secs: 6, caps: [[0, 2.5, "But that pass didn't settle it."], [2.7, 9, "They were level again before Turn 9.", "Teal: Hamilton ahead. White: level.<br>Orange: Verstappen ahead."]], frame: `seek(Math.min(89.4, 89.4 * Math.min(1, s / 5.3)))`,
    style: `#replay .top-20 { display: none !important } #replay > div:first-of-type, #replay > div[aria-hidden] { transform: translateY(-11%) scale(.8) }
      #replay > div:first-of-type { mask-image: linear-gradient(90deg, transparent, #000 16% 84%, transparent) }` },
  { name: "d", url: "/research", secs: 7.4, caps: [[0, 2.3, "So I collected 137 races.", "151,307 laps, from three sources."], [2.6, 4.8, "Measured how fast tyres fade."], [5.1, 9, "And how often fresh tyres get past."]],
    frame: `goTo([[0, '#data'], [2.4, '#tyre-model'], [4.9, '#restarts']], s)` },
  { name: "e", url: "/", secs: 9, caps: [[0, 4.6, "Then I simulated both choices."], [4.9, 10, "And played out 100 endings.", "Teal: Hamilton finishes ahead."]],
    frame: `goTo([[0, '#decision > div'], [4.5, '#decision figure']], s); once('stay', s > 0.9, () => document.querySelectorAll('#decision button[aria-pressed]')[1].click()); once('again', s > 5.1, () => [...document.querySelectorAll('#decision button')].find((b) => b.textContent.trim() === 'Again').click())`,
    style: `#decision > .panel { visibility: hidden }` },
  { name: "f", url: "/", secs: 4.6, before: `document.querySelectorAll('#decision button[aria-pressed]')[1].click()`, caps: [[0, 9, "One lap of racing was left. Right where the two lines cross."]], frame: `goTo([[0, '#decision figure:nth-of-type(2)']], s); const svg = document.querySelector('#decision figure:nth-of-type(2) svg'), k = Math.min(1, s / 2.2); svg.style.clipPath = 'inset(0 ' + (100 - 100 * (1 - (1 - k) ** 2)) + '% 0 0)'; svg.style.transformOrigin = '16% 40%'; svg.style.transform = 'scale(' + (1 + 0.022 * Math.max(0, s - 1.6)) + ')'`,
    style: `#decision figure figcaption p, #decision figure details { display: none } #decision figure:nth-of-type(2) { zoom: .92 } #decision figure:nth-of-type(2) .flex-wrap { visibility: hidden } #decision > .panel { visibility: hidden }` },
  { name: "g", url: "/", secs: 5.2, end: true, caps: [] },
];

function helpers(style, scene) {
  const add = (html) => document.body.insertAdjacentHTML("beforeend", html);
  add(`<style>${style}${scene.style ?? ""}</style><div id="cap"><p></p></div>`);
  if (scene.big) document.querySelector("#cap p").style.fontSize = "78px";
  if (scene.end) add(`<div id="end"><p style="font:500 27px/1.3 inherit;font-size:27px;color:#a7b3c4;margin:0">Should Hamilton have pitted?</p><p style="font-size:98px;line-height:1;font-weight:800;font-stretch:115%;letter-spacing:-.03em;margin:14px 0 40px">Probably not.</p>
    ${[["Stay out", 69, "#14a89a"], ["Stop for tyres", 59, "#c3cede"]].map(([n, v, c]) => `<div style="margin-bottom:26px"><div style="display:flex;justify-content:space-between;font-size:27px;font-weight:700"><span>${n}</span><span data-n="${v}">0%</span></div><div style="height:16px;margin-top:10px;border-radius:4px;background:rgb(255 255 255/.08)"><div data-w="${v}" style="height:100%;width:0;border-radius:4px;background:${c}"></div></div></div>`).join("")}
    <p style="font-size:27px;line-height:1.4;color:#a7b3c4;margin:8px 0 60px">Hamilton's chance of finishing ahead. The ranges are wide, so nobody could be sure.</p>
    <div style="display:flex;align-items:center;gap:16px;font-size:36px;font-weight:800;font-stretch:115%"><svg viewBox="0 0 28 28" width="46"><path d="M3 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M12.1 10.3h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 1.2h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z" fill="#35d6c6" /><path d="M12.1 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 10.3h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z" fill="#ff9a3d" /></svg>DataPrix</div></div>`);
  if (scene.end) document.querySelector("#cap").remove();
  const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2), clamp = (x) => Math.max(0, Math.min(1, x)), done = new Set();
  window.once = (k, when, f) => { if (when && !done.has(k)) { done.add(k); f(); } };
  const slider = () => document.querySelector("input[aria-label='Time in the lap']");
  window.seek = (t) => { const e = slider(); e.step = "0.001"; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, String(t)); e.dispatchEvent(new Event("input", { bubbles: true })); };
  const top = (sel) => { const e = document.querySelector(sel), p = e.matches("section") ? e.querySelector(".panel") : e; return p.getBoundingClientRect().top + scrollY - (e.matches("section") ? 70 : 60); };
  window.goTo = (stops, s) => { let i = 0; while (i + 1 < stops.length && s >= stops[i + 1][0]) i++; const to = top(stops[i][1]); const from = i ? top(stops[i - 1][1]) : to; scrollTo({ top: from + (to - from) * ease(clamp((s - stops[i][0]) / 0.7)), behavior: "instant" }); };
  window.__draw = (s) => {
    const c = scene.caps.find(([a, b]) => s >= a && s < b), cap = document.querySelector("#cap");
    if (cap) { const p = cap.firstElementChild; if (c && p.dataset.k !== String(c[0])) { p.dataset.k = String(c[0]); p.innerHTML = c[2] + (c[3] ? `<small>${c[3]}</small>` : ""); } const k = c ? clamp((s - c[0]) / 0.35) : 0, e = 1 - (1 - k) ** 3; p.style.opacity = !c ? 0 : Math.min(e, scene.caps.at(-1)[0] <= s ? clamp((scene.secs - 0.32 - s) / 0.25) : clamp((c[1] - s) / 0.2)); p.style.transform = `translateY(${(1 - e) * 22}px)`; }
    if (scene.end) { const k = ease(clamp((s - 0.7) / 1.1)); document.querySelectorAll("[data-n]").forEach((e) => (e.textContent = Math.round(e.dataset.n * k) + "%")); document.querySelectorAll("[data-w]").forEach((e) => (e.style.width = e.dataset.w * k + "%")); }
  };
}

async function film(scene) {
  const dir = `${OUT}/${scene.name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const b = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars"] });
  const p = await b.newPage(); await p.setViewport({ width: W, height: H, deviceScaleFactor: 1.5 }); await p.evaluateOnNewDocument(manualClock);
  await p.goto(SITE + scene.url, { waitUntil: "networkidle0" }); await p.evaluate(() => document.fonts.ready); await new Promise((r) => setTimeout(r, 2500));
  if (scene.before) { await p.evaluate(scene.before); await new Promise((r) => setTimeout(r, 1500)); }
  await p.evaluate(helpers, STYLE, { ...scene, frame: undefined }); await p.evaluate(() => window.__clock.start());
  const n = Math.round(scene.secs * FPS);
  for (let i = 0; i < n; i++) {
    await p.evaluate(`(() => { const s = ${i / FPS}; ${scene.frame ?? ""}; __draw(s); __clock.step(${1000 / FPS}); })()`);
    await p.screenshot({ path: `${dir}/${String(i).padStart(4, "0")}.jpg`, type: "jpeg", quality: 94 });
  }
  await b.close(); console.log(scene.name, n, "frames");
}

const only = process.argv[2];
if (only !== "join") { const list = SCENES.filter((s) => !only || only.includes(s.name)); for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(film)); }
if (!only || only === "join") {
  const inputs = SCENES.flatMap((s) => ["-framerate", String(FPS), "-i", `${OUT}/${s.name}/%04d.jpg`]);
  let at = 0, chain = "", last = "0:v"; SCENES.forEach((s, i) => { if (!i) { at = s.secs; return; } chain += `[${last}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${(at - FADE).toFixed(3)}[v${i}];`; last = `v${i}`; at += s.secs - FADE; });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", chain + `[${last}]scale=in_range=full:out_range=tv,format=yuv420p[v]`, "-map", "[v]", "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "out/dataprix.mp4"], { stdio: "inherit" });
  console.log("out/dataprix.mp4", at.toFixed(1), "s", (fs.statSync("out/dataprix.mp4").size / 1e6).toFixed(1), "MB");
}
