"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Car, Code, Lap } from "./types";

/** One shared clock for the 3D scene, the readouts and the charts. Time is seconds since Hamilton started the lap. */
export class Clock {
  t = 0;
  playing = false;
  rate = 1;
  jumps = 0; // goes up when the time is moved by hand, so cameras can cut instead of glide
  private subs = new Set<() => void>();
  private raf = 0;
  private last = 0;
  constructor(public end: number) {}
  subscribe = (f: () => void) => (this.subs.add(f), () => void this.subs.delete(f));
  private tell() { this.subs.forEach((f) => f()); }
  private step = (now: number) => {
    if (!this.playing) return;
    this.t = Math.min(this.end, this.t + Math.min(0.1, (now - this.last) / 1000) * this.rate);
    this.last = now;
    if (this.t >= this.end) this.playing = false;
    else this.raf = requestAnimationFrame(this.step);
    this.tell();
  };
  play() {
    if (this.playing) return;
    if (this.t >= this.end) { this.t = 0; this.jumps++; }
    this.playing = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.step);
    this.tell();
  }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.tell(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t: number) { this.t = Math.max(0, Math.min(this.end, t)); this.jumps++; this.tell(); }
  setRate(r: number) { this.rate = r; this.tell(); }
}

/** Re-render about `fps` times a second while the clock runs. */
export function useClock(clock: Clock, fps = 12) {
  const snap = () => `${Math.round(clock.t * fps)}|${clock.playing}|${clock.rate}`;
  useSyncExternalStore(clock.subscribe, snap, () => "0");
  return clock;
}

export function sample(car: Car, key: "s" | "x" | "y" | "speed" | "throttle" | "brake" | "gear", t: number) {
  const i = Math.max(0, Math.min(car.t.length - 1.001, t * 10)), k = Math.floor(i), f = i - k;
  const a = car[key][k], b = car[key][k + 1] ?? a;
  return key === "gear" || key === "brake" ? (f < 0.5 ? a : b) : a + (b - a) * f;
}

export function lookup(xs: number[], ys: number[], x: number) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; xs[m] <= x ? (lo = m) : (hi = m); }
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo] || 1);
}

/** Gap in seconds where the car behind is now. Positive: Verstappen ahead. Official values at both ends of the lap. */
export function gapAt(lap: Lap, t: number) {
  const s = Math.min(sample(lap.drivers.VER, "s", t), sample(lap.drivers.HAM, "s", t));
  if (s <= 20) return lap.checkpoints[0].gap;
  if (s >= lap.meta.track_length_m - 25) return lap.checkpoints[lap.checkpoints.length - 1].gap;
  return lookup(lap.traces.s, lap.traces.gap, s);
}

export const LEVEL = 0.05; // s: closer than this and the data cannot say who is ahead

export function gapText(gap: number) {
  if (Math.abs(gap) < LEVEL) return "Level";
  return `${gap > 0 ? "Verstappen" : "Hamilton"} ahead by ${Math.abs(gap).toFixed(1)} s`;
}

/** When a car reaches a point on the track. */
export function timeAt(lap: Lap, code: Code, s: number) {
  return lookup(lap.drivers[code].s, lap.drivers[code].t, s);
}

export function useJson<T>(url: string) {
  const [data, set] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => live && set(d)).catch(() => {});
    return () => { live = false; };
  }, [url]);
  return data;
}
