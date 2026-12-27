import type { Model } from "./types";
export interface Tyre { compound: "SOFT" | "MEDIUM" | "HARD"; age: number }
export interface Ending { call: string; reply: string; scLaps: number; racingLaps: number; chance: number; hamiltonAhead: boolean }
export function tyrePace(coef: number[], tyres: Model["tyres"], compound: string, age: number): number;
export function passChance(b: number[], tyreAdv: number, carAdv: number, laps: number): number;
export function duel(data: Model, ahead: Tyre, behind: Tyre, laps: number, carAdv?: number): { mid: number; low: number; high: number };
export function lapOdds(data: Model, call: string, reply: string, scLaps: number): number;
export function playOnce(data: Model, call: "stay" | "pit", random?: () => number): Ending;
