"""Write one small file per race, plus an index, for the race explorer.

Run:  python -m dataprix.explore        (a few seconds)
"""
import json

import duckdb
import pandas as pd

from .build import DB, DRY

OUT = DB.parent.parent / "public" / "data" / "explore"

# What counts as an overtake.
# The passer starts the lap behind and finishes it ahead, measured at the start/finish line. Also:
#   - both cars are racing: the lap is green (no safety car or red flag);
#   - neither car enters or leaves the pits on the lap before, the lap itself or the lap after;
#   - neither car is more than 10% slower than the field on that lap, which drops spins and broken cars;
#   - each car's lap time agrees with its line crossings, which drops timing glitches.
# Places gained on lap 1 are left out: there is no line crossing to compare with. A pass that is
# undone before the line is not seen, so this counts fewer passes than you would see on television.
OVERTAKES = """
WITH timed AS (
  SELECT race_id, driver, lap, end_s, lap_time, status, position,
         lag(lap) OVER car AS last_lap,
         lag(end_s) OVER car AS last_end,
         pit_in OR pit_out
           OR coalesce(lag(pit_in OR pit_out) OVER car, false)
           OR coalesce(lead(pit_in OR pit_out) OVER car, false) AS near_stop,
         median(lap_time) OVER (PARTITION BY race_id, lap) AS field_pace
  FROM laps
  WINDOW car AS (PARTITION BY race_id, driver ORDER BY lap)
),
racing AS (
  SELECT * FROM timed
  WHERE status = 'GREEN' AND NOT near_stop AND last_lap = lap - 1
    AND lap_time < 1.1 * field_pace
    AND abs(end_s - last_end - lap_time) < 1
),
overtakes AS (
  SELECT b.race_id, b.lap, b.driver AS passer, a.driver AS passed, b.position
  FROM racing a JOIN racing b USING (race_id, lap)
  WHERE b.last_end > a.last_end AND b.end_s < a.end_s
)""".strip()

# A stop: the car enters the pits, the next lap is its out-lap, and it comes out on another set of
# tyres (a new compound, or tyres no older than before). This leaves out cars parked in the garage
# for good, free tyre changes under a red flag, drive-through penalties, a few false entries, and
# races where a safety car led the whole field through the pit lane.
STOPS = """
WITH l AS (
  SELECT race_id, driver, lap, pit_out, compound, tyre_age,
         lag(compound, 2) OVER car AS old_compound, lag(tyre_age, 2) OVER car AS old_age
  FROM laps WINDOW car AS (PARTITION BY race_id, driver ORDER BY lap)
)
SELECT p.race_id, p.driver, p.lap, p.pit_loss
FROM pit_stops p JOIN l ON l.race_id = p.race_id AND l.driver = p.driver AND l.lap = p.lap + 1
WHERE p.status <> 'RED' AND l.pit_out
  AND coalesce(l.compound <> l.old_compound OR l.tyre_age <= l.old_age + 1, true)
ORDER BY ALL"""


def tidy_name(name):
    """OpenF1 writes surnames in capitals: 'Lando NORRIS' becomes 'Lando Norris'."""
    return " ".join(w.title() if w.isupper() else w for w in name.split())


def clean(x, digits=None):
    """A plain number or text for JSON; missing values become null."""
    if x is None or pd.isna(x):
        return None
    if digits is not None:
        return round(float(x), digits)
    return x.item() if hasattr(x, "item") else x


def tyre_sets(stints):
    """Join stints that are really one set of tyres. OpenF1 starts a new stint when a car only
    drives through the pits; the tyre's age then carries on, so the set has not changed."""
    out = []
    for s in stints.itertuples():
        same = out and out[-1]["compound"] == clean(s.compound) and s.age_start > 1 and s.age_start == age + s.lap_start - out[-1]["from"]
        if same:
            out[-1]["to"] = int(s.lap_end)
        else:
            out.append({"compound": clean(s.compound), "from": int(s.lap_start), "to": int(s.lap_end)})
            age = s.age_start
    return out


def index(con):
    races = con.execute(f"""
        WITH leader AS (SELECT race_id, lap, driver, lag(driver) OVER (PARTITION BY race_id ORDER BY lap) AS before FROM laps WHERE position = 1),
             s AS ({STOPS})
        SELECT race_id, year, round, event, circuit, country, strftime(date, '%Y-%m-%d') AS date, wet, total_laps AS laps,
               (SELECT full_name FROM results w JOIN drivers d USING (race_id, driver) WHERE w.race_id = r.race_id AND w.position = 1) AS winner,
               (SELECT count(*) FROM neutral n WHERE n.race_id = r.race_id AND kind = 'SC') AS safety_cars,
               (SELECT count(*) FROM s WHERE s.race_id = r.race_id) AS stops,
               (SELECT count(*) FROM leader l WHERE l.race_id = r.race_id AND driver <> before) AS lead_changes
        FROM races r ORDER BY race_id""").df()
    races["winner"] = races["winner"].map(tidy_name)
    seasons = con.execute(f"""
        {OVERTAKES}
        SELECT year, count(*) AS races,
               (SELECT count(*) FROM laps JOIN races USING (race_id) WHERE year = r.year) AS laps,
               (SELECT count(*) FROM overtakes JOIN races USING (race_id) WHERE year = r.year) AS overtakes,
               (SELECT count(*) FROM neutral JOIN races USING (race_id) WHERE year = r.year AND kind = 'SC') AS safety_cars,
               (SELECT round(median(pit_loss), 2) FROM pit_stops JOIN races USING (race_id) WHERE year = r.year) AS median_pit_loss
        FROM races r GROUP BY year ORDER BY year""").df()
    share = con.execute("""SELECT year, avg((compound = 'SOFT')::INT) AS SOFT, avg((compound = 'MEDIUM')::INT) AS MEDIUM, avg((compound = 'HARD')::INT) AS HARD
                           FROM laps JOIN races USING (race_id) WHERE compound IN ('SOFT', 'MEDIUM', 'HARD') GROUP BY year""").df().set_index("year")
    rows = [{k: clean(v) for k, v in s.items()} for s in seasons.to_dict("records")]
    for s in rows:
        s["compound_share"] = {c: round(float(share.at[s["year"], c]), 3) for c in DRY}
    return {"races": [{k: clean(v) for k, v in r.items()} for r in races.to_dict("records")], "seasons": rows}


def race_file(race, t):
    laps, n = t["laps"], int(race.total_laps)
    drivers = []
    for d in t["entries"].sort_values("finish").itertuples():
        mine = laps[laps["driver"] == d.driver].set_index("lap").reindex(range(1, n + 1))
        drivers.append({
            "driver": d.driver, "name": tidy_name(d.full_name), "team": d.team, "color": clean(d.color) or "#888888",
            "grid": int(d.grid), "finish": int(d.finish), "status": d.status,
            "position": [None if pd.isna(p) else int(p) for p in mine["position"]],
            "gap": [clean(g, 2) for g in mine["gap_to_leader"]],
            "stints": tyre_sets(t["stints"][t["stints"]["driver"] == d.driver]),
            "stops": [{"lap": int(s.lap), "loss": clean(s.pit_loss, 1)} for s in t["stops"][t["stops"]["driver"] == d.driver].itertuples()]})
    neutral = [{"kind": p.kind, "start_lap": int(p.start_lap), "end_lap": int(p.end_lap)} for p in t["neutral"].itertuples()]
    return {"race_id": race.race_id, "event": race.event, "year": int(race.year), "total_laps": n, "neutral": neutral, "drivers": drivers}


def main():
    with duckdb.connect(str(DB), read_only=True) as con:
        races = con.execute("SELECT * FROM races ORDER BY race_id").df()
        tables = {
            "laps": con.execute("SELECT race_id, driver, lap, position, gap_to_leader FROM laps").df(),
            "stints": con.execute("SELECT * FROM stints ORDER BY race_id, driver, stint").df(),
            "stops": con.execute(STOPS).df(),
            "neutral": con.execute("SELECT * FROM neutral ORDER BY race_id, start_s").df(),
            # A driver who withdrew before the start has a result but no entry in `drivers`: borrow the latest one.
            "entries": con.execute("""WITH latest AS (SELECT driver, arg_max(full_name, race_id) AS full_name, arg_max(team, race_id) AS team FROM drivers GROUP BY driver)
                                      SELECT r.race_id, r.driver, coalesce(d.full_name, l.full_name) AS full_name, coalesce(d.team, l.team) AS team,
                                             d.color, r.grid, r.position AS finish, r.status
                                      FROM results r LEFT JOIN drivers d USING (race_id, driver) LEFT JOIN latest l USING (driver)""").df()}
        idx = index(con)
    split = {k: dict(tuple(v.groupby("race_id"))) for k, v in tables.items()}
    OUT.mkdir(parents=True, exist_ok=True)
    save = lambda name, data: (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
    for race in races.itertuples():
        save(race.race_id, race_file(race, {k: v.get(race.race_id, tables[k].iloc[:0]) for k, v in split.items()}))
    save("index", idx)
    return idx


if __name__ == "__main__":
    idx = main()
    print(pd.DataFrame(idx["seasons"]).to_string(index=False))
    sizes = [p.stat().st_size / 1000 for p in OUT.glob("*.json")]
    print(len(sizes), f"files, largest {max(sizes):.0f} kB, together {sum(sizes) / 1000:.1f} MB")
