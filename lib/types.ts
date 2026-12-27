export type Code = "VER" | "HAM";
export interface Car { color: string; tyre: string; tyre_age: number; t: number[]; s: number[]; x: number[]; y: number[]; speed: number[]; throttle: number[]; brake: number[]; gear: number[] }
export interface Lap {
  meta: { event: string; lap: number; total_laps: number; track_length_m: number; position_error_m: { typical: number; worst_lap58: number } };
  track: { x: number[]; y: number[]; s: number[] };
  corners: { n: number; s: number; x: number; y: number }[];
  drivers: Record<Code, Car>;
  traces: { s: number[]; VER: number[]; HAM: number[]; gap: number[] };
  checkpoints: { label: string; s: number; gap: number; source: "official" | "position" }[];
}
export interface Range { estimate: number; low: number; high: number }
export interface Curve { mid: number[]; low: number[]; high: number[]; laps_seen: number; last_age: number }
export interface Model {
  meta: { races: number; laps: number; first_year: number; last_year: number; pit_stops: number; refits: number };
  answer: {
    table: Record<string, Range>; pit_better_share: number;
    by_safety_car_length: { sc_laps: number; racing_laps: number; stay_ver_pits: number; stay_ver_stays: number; pit_ver_pits: number; pit_ver_stays: number }[];
    what_ifs: { label: string; stay: number; pit: number }[];
  };
  setup: { sc_lap: number; last_lap: number; lead: number; ham_age: number; ver_age: number; fresh_age: number };
  tyres: { knots: number[]; cap: number; coef: number[]; curves: Record<"SOFT" | "MEDIUM" | "HARD", Curve>; backtest: Record<string, number>; groups: { predicted: number; actual: number; n: number }[] };
  restarts: { coef: number[]; backtest: Record<string, number>; calibration: { predicted: number; actual: number; n: number }[]; by_freshness: { behind_car: string; n: number; after_1: number; after_3: number; after_5: number; n_5: number }[] };
  safety_cars: { n: number; resumed: number; odds: number[] };
  kept_place: { coef: number[]; n: number; groups: { gap: string; n: number; kept: number }[] };
  boots: { tyre: number[]; restart: number[]; kept: number[]; car: number }[];
}
