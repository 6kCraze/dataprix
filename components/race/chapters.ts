/**
 * The story, as data. Each chapter owns a stretch of scroll and a stretch of the real lap.
 * `t` is seconds into lap 58; before the restart the cars wait on the straight, so it stays at 0.
 * `rate` is how fast the lap plays while a chapter is on screen (1 is real time).
 */
export interface Chapter { id: string; weight: number; t: [number, number]; rate: number; night: number; side: "left" | "right" }
export const CHAPTERS: Chapter[] = [
  { id: "grid", weight: 1, t: [0, 0], rate: 0, night: 0, side: "left" },
  { id: "stay", weight: 1.15, t: [0, 0], rate: 0, night: 0.3, side: "right" },
  { id: "stop", weight: 1.05, t: [0, 0], rate: 0, night: 0.6, side: "left" },
  { id: "restart", weight: 1.25, t: [0, 13], rate: 1, night: 0.9, side: "left" },
  { id: "pass", weight: 1.4, t: [19.4, 25.6], rate: 0.42, night: 0.9, side: "right" },
  { id: "fight", weight: 1.15, t: [29, 43], rate: 1, night: 0.9, side: "left" },
  { id: "level", weight: 1.05, t: [47.5, 56.2], rate: 0.9, night: 0.9, side: "right" },
  { id: "away", weight: 1.1, t: [59.2, 71], rate: 0.9, night: 0.9, side: "left" },
  { id: "finish", weight: 1.5, t: [73.6, 88.6], rate: 1.1, night: 0.9, side: "right" },
];
export const LAST = CHAPTERS.length - 1;

/** Shared between the page and the 3D scene without re-rendering React. */
export class Story {
  at = 0; // exact position from scroll: 3.5 is halfway from chapter 3 to chapter 4
  smooth = 0;
  on = true; // false while the player has the clock
}
