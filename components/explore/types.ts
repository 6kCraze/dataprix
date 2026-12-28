export interface RaceRow { race_id: string; year: number; round: number; event: string; circuit: string; country: string; date: string; wet: boolean; laps: number; winner: string; safety_cars: number; stops: number; lead_changes: number }
export interface Season { year: number; races: number; laps: number; overtakes: number; safety_cars: number; median_pit_loss: number; compound_share: Record<string, number> }
export interface Index { races: RaceRow[]; seasons: Season[] }
export interface DriverRow { driver: string; name: string; team: string; color: string; grid: number | null; finish: number | null; status: string; position: (number | null)[]; gap: (number | null)[]; stints: { compound: string | null; from: number; to: number }[]; stops: { lap: number; loss: number | null }[] }
export interface Race { race_id: string; event: string; year: number; total_laps: number; neutral: { kind: string; start_lap: number; end_lap: number }[]; drivers: DriverRow[] }
/** Team colours vary from white to neon, so they are pulled towards ink until they read on a light page. */
export const bright = (c: string) => `color-mix(in oklab, ${c} 74%, #0d1117)`;
export const TYRE: Record<string, string> = { SOFT: "var(--color-tyre-soft)", MEDIUM: "var(--color-tyre-medium)", HARD: "var(--color-tyre-hard)", INTERMEDIATE: "#3fa45b", WET: "#3d7fd6" };
