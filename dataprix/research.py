"""Write the research story to public/data/research.json.

The SQL shown on the page is the SQL that is run here, and every number in the text is filled
in from a query or a model result, so the words cannot drift away from the data. The decision
figures come from model.json. The only typed results are FIRST_MODEL, from a model that no longer
exists. Text that describes a finding is chosen by the finding, so it stays true after a rebuild.

Run:  python -m dataprix.export, then  python -m dataprix.research        (about half a minute, one core)
"""
import json
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_v, "2")

import datetime as dt

import duckdb
import numpy as np
import pandas as pd

from . import crosscheck, decision, restarts, tyres
from .build import DB, LONGEST_STOP, RAW, load_results
from .explore import OVERTAKES, tidy_name

DATA = DB.parent.parent / "public" / "data"
FIRST_MODEL = {"model": 0.88, "average": 0.63, "races": 43}  # mean error in % of a lap, first fuel-trend model
ROWS = 12  # a table shows at most this many rows

# ---------- the queries shown on the page ----------

SOURCES = """
SELECT year, source AS timing_source, count(*) AS races,
       (SELECT count(*) FROM laps JOIN races USING (race_id) WHERE year = r.year) AS laps,
       (SELECT count(*) FROM pit_stops JOIN races USING (race_id) WHERE year = r.year) AS pit_entries,
       (SELECT count(*) FROM neutral JOIN races USING (race_id) WHERE year = r.year AND kind = 'SC') AS safety_cars
FROM races r
GROUP BY year, source
ORDER BY year"""

WINNERS = """
SELECT year, event, official.driver AS official_winner, ours.driver AS first_at_the_line,
       round(late.gap_to_leader, 3) AS gap_s, theirs.status AS official_status_of_first_car
FROM results official
JOIN races USING (race_id)
JOIN laps ours ON ours.race_id = official.race_id AND ours.lap = total_laps AND ours.position = 1
JOIN laps late ON late.race_id = official.race_id AND late.lap = total_laps AND late.driver = official.driver
JOIN results theirs ON theirs.race_id = official.race_id AND theirs.driver = ours.driver
WHERE official.position = 1 AND ours.driver <> official.driver
ORDER BY year, event"""

SEASONS = f"""
{OVERTAKES}
SELECT year, count(*) AS races,
       (SELECT count(*) FROM overtakes JOIN races USING (race_id) WHERE year = r.year) AS overtakes,
       round((SELECT count(*) FROM overtakes JOIN races USING (race_id) WHERE year = r.year) / count(*), 1) AS overtakes_per_race,
       (SELECT count(DISTINCT race_id) FROM neutral JOIN races USING (race_id) WHERE year = r.year AND kind = 'SC') AS races_with_safety_car
FROM races r
GROUP BY year
ORDER BY year"""

PIT_COST = """
WITH cost AS (
  SELECT circuit, count(*) AS stops,
         round(median(pit_loss), 1) AS typical_cost_s,
         round(quantile_cont(pit_loss, 0.25), 1) AS low_s,
         round(quantile_cont(pit_loss, 0.75), 1) AS high_s
  FROM pit_stops JOIN races USING (race_id)
  WHERE status = 'GREEN' AND pit_loss IS NOT NULL
  GROUP BY circuit
  HAVING count(*) >= 40
)
SELECT * FROM cost
QUALIFY row_number() OVER (ORDER BY typical_cost_s, circuit) <= 5
     OR row_number() OVER (ORDER BY typical_cost_s DESC, circuit) <= 5
     OR circuit = 'Yas Marina Circuit'
ORDER BY typical_cost_s, circuit"""

RAW_WEAR = """
WITH clean AS (
  SELECT compound, tyre_age,
         100 * (lap_time / median(lap_time) OVER (PARTITION BY race_id) - 1) AS pct_slower
  FROM laps WHERE is_clean
)
SELECT CAST(5 * floor((tyre_age - 1) / 5) + 1 AS INTEGER) AS tyre_age_from,
       CAST(5 * floor((tyre_age - 1) / 5) + 5 AS INTEGER) AS tyre_age_to,
       round(avg(pct_slower) FILTER (compound = 'SOFT'), 2) AS soft,
       round(avg(pct_slower) FILTER (compound = 'MEDIUM'), 2) AS medium,
       round(avg(pct_slower) FILTER (compound = 'HARD'), 2) AS hard,
       count(*) AS laps
FROM clean
WHERE pct_slower BETWEEN -6 AND 6 AND tyre_age <= 40
GROUP BY ALL
ORDER BY tyre_age_from"""

SAFETY_CARS = """
WITH sc AS (
  SELECT end_lap - start_lap + 1 AS laps,
         end_lap >= total_laps AS race_ended,
         EXISTS (SELECT 1 FROM neutral r WHERE r.race_id = n.race_id AND r.kind = 'RED'
                 AND r.start_lap BETWEEN n.start_lap AND n.end_lap + 1 AND r.start_s > n.start_s) AS red_flag
  FROM neutral n JOIN races USING (race_id)
  WHERE kind = 'SC' AND NOT wet AND start_lap > 1 AND race_id <> '2021-22'
)
SELECT laps, count(*) AS safety_cars,
       count(*) FILTER (NOT red_flag AND NOT race_ended) AS racing_resumed,
       count(*) FILTER (red_flag) AS stopped_by_red_flag,
       count(*) FILTER (race_ended AND NOT red_flag) AS race_ended_first
FROM sc
GROUP BY laps
ORDER BY laps"""

RESTARTS = """
WITH pairs AS (
  SELECT ahead_age - behind_age AS fresher, passed_1, passed_3, passed_5
  FROM restarts JOIN races USING (race_id)
  WHERE NOT wet AND ahead_compound IN ('SOFT', 'MEDIUM', 'HARD') AND behind_compound IN ('SOFT', 'MEDIUM', 'HARD')
)
SELECT CASE WHEN fresher < -10 THEN '10+ laps older' WHEN fresher < -3 THEN '3 to 10 older'
            WHEN fresher < 3 THEN 'about the same' WHEN fresher < 10 THEN '3 to 10 fresher'
            ELSE '10+ laps fresher' END AS tyres_of_car_behind,
       count(*) AS pairs,
       round(100 * avg(passed_1::INT), 1) AS pct_ahead_after_1_lap,
       round(100 * avg(passed_3::INT), 1) AS pct_ahead_after_3_laps,
       round(100 * avg(passed_5::INT), 1) AS pct_ahead_after_5_laps
FROM pairs
GROUP BY ALL
ORDER BY min(fresher)"""

# Car a stops once, early in a safety car. Car b is up to 25 s behind it and does not stop.
STOP_PAIRS = """
WITH sc AS (
  SELECT n.race_id, n.start_lap, n.end_lap
  FROM neutral n JOIN races USING (race_id)
  WHERE n.kind = 'SC' AND n.start_lap > 1 AND NOT wet AND n.race_id <> '2021-22'
),
cars AS (
  SELECT sc.*, l.driver, l.position, l.end_s, l.pit_in AS just_stopped,
         (SELECT count(*) FROM laps p WHERE p.race_id = l.race_id AND p.driver = l.driver
            AND p.pit_in AND p.lap BETWEEN sc.start_lap AND sc.end_lap) AS stops,
         (SELECT min(lap) FROM laps p WHERE p.race_id = l.race_id AND p.driver = l.driver
            AND p.pit_in AND p.lap BETWEEN sc.start_lap AND sc.end_lap) AS stop_lap,
         (SELECT end_s FROM laps e WHERE e.race_id = l.race_id AND e.driver = l.driver AND e.lap = sc.end_lap) AS restart_s
  FROM sc JOIN laps l ON l.race_id = sc.race_id AND l.lap = sc.start_lap - 1
),
pairs AS (
  SELECT race_id, start_lap, a.driver AS a, b.driver AS b, a.position, b.just_stopped,
         b.end_s - a.end_s AS gap, a.restart_s < b.restart_s AS kept
  FROM cars a JOIN cars b USING (race_id, start_lap)
  WHERE a.stops = 1 AND a.stop_lap <= start_lap + 1 AND b.stops = 0
    AND b.position > a.position AND b.end_s - a.end_s <= 25
    AND a.restart_s IS NOT NULL AND b.restart_s IS NOT NULL
)""".strip()

KEPT = f"""
{STOP_PAIRS}
SELECT least(4 * floor(gap / 4), 20)::INT AS lead_from_s,
       CASE WHEN gap >= 20 THEN 25 ELSE 4 * floor(gap / 4)::INT + 4 END AS lead_to_s,
       count(*) FILTER (NOT just_stopped) AS pairs,
       round(100 * avg(kept::INT) FILTER (NOT just_stopped), 1) AS pct_still_ahead,
       count(*) FILTER (just_stopped) AS left_out
FROM pairs
GROUP BY ALL
ORDER BY lead_from_s"""

# The pit cost before the cap in build.py, worked out again from the laps table.
UNCAPPED = """
SELECT p.race_id, p.driver, p.lap, p.pit_loss, a.lap_time AS in_lap_s,
       a.lap_time + b.lap_time - 2 * (SELECT median(lap_time) FROM laps n WHERE n.race_id = p.race_id AND n.driver = p.driver
                                      AND n.is_clean AND n.lap BETWEEN p.lap - 6 AND p.lap + 7) AS raw_cost
FROM pit_stops p
JOIN laps a USING (race_id, driver, lap)
JOIN laps b ON b.race_id = p.race_id AND b.driver = p.driver AND b.lap = p.lap + 1
WHERE a.status = 'GREEN' AND b.status = 'GREEN'
  AND (SELECT count(*) FROM laps n WHERE n.race_id = p.race_id AND n.driver = p.driver AND n.is_clean) >= 5
  AND (SELECT count(*) FROM laps n WHERE n.race_id = p.race_id AND n.driver = p.driver AND n.is_clean
         AND n.lap BETWEEN p.lap - 6 AND p.lap + 7) >= 4"""


# ---------- small helpers ----------

def plain(x):
    """Database and numpy values as plain JSON values."""
    if x is None or x is pd.NA or (isinstance(x, float) and np.isnan(x)):
        return None
    if hasattr(x, "item"):
        return plain(x.item())
    return x if isinstance(x, (bool, int, float, str)) else float(x) if hasattr(x, "as_tuple") else str(x)


def run(con, sql):
    """Run a query. Returns the rows as a data frame and as the table shown on the page."""
    cur = con.execute(sql)
    names, rows = [c[0] for c in cur.description], [[plain(v) for v in r] for r in cur.fetchall()]
    return pd.DataFrame(rows, columns=names), as_table(names, rows)


def as_table(columns, rows):
    rows = [[plain(v) for v in r] for r in rows]
    return {"columns": list(columns), "rows": rows[:ROWS], "total_rows": len(rows)}


def chart(kind, x_label, x, series, y_label, note):
    """`series` maps a name to its values, or to (values, low, high)."""
    out = []
    for name, v in series.items():
        parts = dict(zip(("values", "low", "high"), v if isinstance(v, tuple) else (v,)))
        out.append({"name": name, **{k: [None if plain(i) is None else round(float(i), 3) for i in p] for k, p in parts.items()}})
    return {"type": kind, "x": {"label": x_label, "values": [round(v, 3) if isinstance(v := plain(i), float) else v for i in x]}, "series": out, "y_label": y_label, "note": note}


def pct(p, digits=0):
    return f"{100 * p:.{digits}f}%"


def points(p):
    return f"{abs(100 * p):.1f} percentage points"


def short_name(circuit):
    """'Circuit de Spa-Francorchamps' becomes 'Spa-Francorchamps', to fit on a chart."""
    extra = {"Circuit", "International", "Autodrome", "Autodromo", "Nazionale", "Grand", "Prix", "Street", "de", "di"}
    return " ".join(w for w in circuit.split() if w not in extra)


def race_range(df, value, tries=2000, seed=7):
    """90% range for a share, found by resampling whole races: pairs from one race are not independent."""
    g = df.dropna(subset=[value]).groupby("race_id")[value].agg(["sum", "size"]).to_numpy(float)
    pick = np.random.default_rng(seed).integers(0, len(g), (tries, len(g)))
    share = g[pick, 0].sum(1) / g[pick, 1].sum(1)
    return np.quantile(share, [0.05, 0.95])


# ---------- checks on the decision model ----------

# The decision model's first version, before I checked it. Kept here as history; nothing else uses it.
FIRST_ANSWER = [
    ("First version", 73.0, 74.4),
    ("Safety cars that never led to a restart, handled properly", 76.8, 70.9),
    ("Rivals that had just stopped, left out", 72.9, 65.3),
    ("Car pace judged only on laps before the restart", 64.3, 72.4),
]


def gather(con, model):
    """Everything that needs Python: used in more than one section."""
    laps = tyres.load_laps()
    stops, _ = tyres.backtest(laps)
    pairs = con.execute(f"{STOP_PAIRS} SELECT * FROM pairs").df()
    pairs["kept"] = pairs["kept"].astype(float)
    return {"stops": stops, "pairs": pairs, "clean_pairs": pairs[~pairs["just_stopped"]]}


def verdict(stay, pit, low, high):
    """The answer in words, picked by the numbers."""
    lead, gap = ("stopping", pit - stay) if pit > stay else ("staying out", stay - pit)
    if low < 0 < high and gap < 0.05:
        return "close to a coin flip"
    if low < 0 < high:
        return f"a lean towards {lead}, though not a certain one"
    return f"a clear edge for {lead}"


# ---------- the sections ----------

def section(id, title, question, body, takeaway, sql=None, table=None, chart=None):
    parts = {"id": id, "title": title, "question": question, "body": body, "sql": sql and sql.strip(), "table": table, "chart": chart, "takeaway": takeaway}
    return {k: v for k, v in parts.items() if v is not None}


def data_section(con, c):
    df, table = run(con, SOURCES)
    n_tables = con.execute("SELECT count(*) FROM information_schema.tables").fetchall()[0][0]
    left = decision.LAST - decision.SC_LAP
    return section(
        "data", "The data", "What data is there, and how do three sources become one?",
        [f"The question is simple. In the last race of 2021, in Abu Dhabi, Lewis Hamilton led with {left} laps to go when an accident brought out the "
         "safety car. That is a road car that leads the field slowly, with no overtaking, while the track is cleared. Hamilton stayed out on old tyres. "
         "Max Verstappen, second, stopped for new ones. They were level on points, so whoever finished ahead of the other won the title. Should Hamilton have stopped?",
         f"One race cannot answer that, so I collected {df.races.sum()} races from {df.year.min()} to {df.year.max()}: {df.laps.sum():,} laps and "
         f"{df.pit_entries.sum():,} pit lane entries. (In a pit stop, a car leaves the track to change tyres.)",
         "No free source has it all. FastF1 has laps and tyres for the first two seasons, OpenF1 has the later ones, and Jolpica has the official results. "
         "They use different names, clocks and layouts. I wrote a small reader for each so that they end up in the same form: times in seconds, and one "
         f"clock shared by every driver in a race. The result is one DuckDB file with {n_tables} tables."],
        f"{df.races.sum()} races now sit in one database, with one row per driver per lap.",
        SOURCES, table, chart("bar", "Season", df.year, {"Laps": df.laps}, "Laps recorded", "The timing source changes after 2022."))


def finish_gaps(con):
    """Our gap to the winner at the finish against the official one, in seconds."""
    rows = []
    for (year, rnd), r in load_results().items():
        ms = {x["Driver"].get("code"): int(x["Time"]["millis"]) for x in r["Results"] if x.get("Time", {}).get("millis")}
        first = r["Results"][0]["Driver"].get("code")
        rows += [(f"{year}-{rnd:02d}", d, first, (v - ms[first]) / 1000) for d, v in ms.items() if d != first and first in ms]
    con.register("official_gaps", pd.DataFrame(rows, columns=["race_id", "driver", "winner", "official"]))
    out = con.execute("""SELECT source, race_id, o.driver, official, l.end_s - w.end_s AS ours FROM official_gaps o JOIN races USING (race_id)
                         JOIN laps l ON l.race_id = o.race_id AND l.driver = o.driver AND l.lap = total_laps
                         JOIN laps w ON w.race_id = o.race_id AND w.driver = o.winner AND w.lap = total_laps""").df()
    con.unregister("official_gaps")
    return out


def lap_comparison(con):
    """Our lap times next to Jolpica's, for the races already downloaded by crosscheck.py."""
    parts = []
    for path in sorted((RAW / "jolpica").glob("laps_*.json")):
        race = path.stem.removeprefix("laps_")
        ours = con.execute("SELECT driver, lap, lap_time FROM laps WHERE race_id = ? AND lap > 1 AND lap_time IS NOT NULL", [race]).df()
        parts.append(crosscheck.official_laps(race).merge(ours, on=["driver", "lap"]).assign(race_id=race))
    df = pd.concat(parts, ignore_index=True)
    df["off"] = (df["lap_time"] - df["official"]).abs()
    return df


def trust_section(con, c):
    df, table = run(con, WINNERS)
    n = con.execute("SELECT count(*) FROM races").fetchall()[0][0]
    gaps, laps = finish_gaps(con), lap_comparison(con)
    typical = (gaps.ours - gaps.official).abs().groupby(gaps.source).median()
    full = con.execute("SELECT DISTINCT ON (driver) driver, full_name FROM drivers ORDER BY driver, race_id DESC").df().set_index("driver")["full_name"].map(tidy_name)
    why = []
    for r in df.itertuples():
        if r.official_status_of_first_car == "Disqualified":
            why.append(f"At the {r.year} {r.event}, {full[r.first_at_the_line]} crossed the line first and was disqualified after the race.")
        else:
            real = gaps[(gaps.driver == r.first_at_the_line) & gaps.race_id.isin(con.execute("SELECT race_id FROM races WHERE year = ? AND event = ?", [r.year, r.event]).df().race_id)]
            why.append(f"At the {r.year} {r.event}, the official winning margin was {real.official.iloc[0]:.3f} s. My clock puts the two cars {r.gap_s:.3f} s apart in the other order.")
    wrong = laps[laps.off > 0.0015]
    w = wrong.loc[wrong.off.idxmax()]
    event = con.execute("SELECT year || ' ' || event FROM races WHERE race_id = ?", [w.race_id]).fetchall()[0][0]
    sample = pd.concat([laps.sort_values(["race_id", "lap", "driver"]).iloc[::45], wrong]).drop_duplicates().sort_values("official")
    return section(
        "trust", "Can the data be trusted?", "Does it agree with the official results and with an independent source?",
        [f"I first checked the winners. I order cars by the moment they cross the line, so the first car on the last lap should be the official winner. "
         f"That is true in {n - len(df)} of {n} races. The table shows the other {len(df)}. " + " ".join(why),
         f"That second kind of miss is about precision. Against official finishing gaps, the typical error is {typical['FastF1']:.3f} s in the FastF1 seasons "
         f"and {typical['OpenF1']:.3f} s in the OpenF1 seasons, where the clock is less exact. So I treat very small gaps as level.",
         f"Then I compared {len(laps):,} laps from {laps.race_id.nunique()} races with lap times from Jolpica. {pct(1 - len(wrong) / len(laps), 2)} match to the "
         f"thousandth of a second. The {'one exception' if len(wrong) == 1 else 'largest exception'} is {full[w.driver]}'s lap {w.lap} at the {event}, "
         f"{w.lap_time:.1f} s instead of {w.official:.1f} s, because the timing feed merged two laps into one. The models skip any lap more than 6% away from the race's typical lap, so it does no harm."],
        f"Winners match in {n - len(df)} of {n} races, the exceptions have clear causes, and {pct(1 - len(wrong) / len(laps), 2)} of the lap times I checked are identical.",
        WINNERS, table, chart("scatter", "Lap time from Jolpica (s)", sample.official, {"Lap time in my database": sample.lap_time}, "My lap time (s)",
                              f"A sample of {len(sample)} laps, with every mismatch included. Identical times fall on the diagonal."))


def seasons_section(con, c):
    df, table = run(con, SEASONS)
    per = df.set_index("year")["overtakes_per_race"]
    low = per.idxmin()
    tiny = con.execute(OVERTAKES.replace("b.driver AS passer", "a.end_s - b.end_s AS after, b.last_end - a.last_end AS before, b.driver AS passer")
                       + " SELECT source, avg((least(before, after) < 0.1)::INT) AS share FROM overtakes JOIN races USING (race_id) GROUP BY source").df().set_index("source")["share"]
    up = [y for y in (2022, 2026) if per[y] > per[y - 1]]
    rules = (f"New car rules arrived in 2022 and 2026, and overtaking rose in both years: from {per[2021]:.0f} to {per[2022]:.0f} a race, and from {per[2025]:.0f} to {per[2026]:.0f}. "
             "The timing fits, but it does not prove the rules were the cause." if len(up) == 2 else "New car rules arrived in 2022 and 2026.")
    return section(
        "seasons", "How racing has changed", "Is overtaking equally likely in every season?",
        ["First I needed a fixed meaning for overtaking. I count one when a car starts a lap behind another and finishes it ahead. Both must be racing at normal speed, "
         "with no safety car, and neither may be in the pits on that lap or the laps either side. Places gained on the first lap are left out. "
         "So are passes that were undone before the end of the lap.",
         rules + f" The data source changes in 2023, so I checked for a side effect: passes decided by less than 0.1 s are {pct(tiny['FastF1'])} of the total before and {pct(tiny['OpenF1'])} after.",
         f"This matters for the question. Abu Dhabi 2021 comes from the season with the {'fewest' if low == 2021 else 'one of the lower counts of'} overtakes, and most of my evidence comes from later years."],
        f"Overtakes per race range from {per.min():.0f} in {low} to {per.max():.0f} in {per.idxmax()}, so the season matters.",
        SEASONS, table, chart("bar", "Season", df.year, {"Overtakes per race": df.overtakes_per_race}, "Overtakes per race", "Counted at the start/finish line, lap 1 excluded."))


def pit_section(con, c):
    df, table = run(con, PIT_COST)
    raw = con.execute(UNCAPPED).df()
    over = raw[raw.raw_cost > LONGEST_STOP]
    top = over.loc[over.raw_cost.idxmax()]
    where = con.execute("SELECT year, circuit FROM races WHERE race_id = ?", [top.race_id]).fetchall()[0]
    name = tidy_name(con.execute("SELECT full_name FROM drivers WHERE driver = ? LIMIT 1", [top.driver]).fetchall()[0][0])
    same = raw[raw.race_id.isin(con.execute("SELECT race_id FROM races WHERE circuit = ?", [where[1]]).df().race_id)].raw_cost
    middle, n = con.execute("SELECT median(pit_loss), count(pit_loss) FROM pit_stops").fetchall()[0]
    yas = df[df.circuit == "Yas Marina Circuit"].iloc[0]
    first, last = df.iloc[0], df.iloc[-1]
    return section(
        "pit-cost", "What a pit stop costs", "How much time does a driver lose by stopping?",
        [f"I add up the lap into the pits and the lap out of them, then take away two of that driver's normal laps. Across {n:,} stops made at full racing speed, the typical "
         f"cost is {middle:.1f} s. The circuit matters: {first.typical_cost_s:.1f} s at {first.circuit}, {last.typical_cost_s:.1f} s at {last.circuit}. "
         f"Yas Marina, the Abu Dhabi track, is at {yas.typical_cost_s:.1f} s.",
         f"One value was impossible: a stop of {top.raw_cost:,.0f} seconds, or {top.raw_cost / 60:.0f} minutes. It is {name} at {where[1]} in {where[0]}. The car was parked in the garage and later sent "
         f"out again, so one lap took {top.in_lap_s:,.0f} s. That is a repair, not a tyre change. I now ignore anything above {LONGEST_STOP} s, which removes {len(over)} values. "
         f"Left in, that one value would have moved the average stop at that circuit from {same[same <= LONGEST_STOP].mean():.0f} s to {same[(same <= LONGEST_STOP) | (same == top.raw_cost)].mean():.0f} s.",
         "Behind a safety car everyone else is slow too, so a stop costs less. That is why teams rush to the pits when one appears."],
        f"A stop at full racing speed costs about {middle:.1f} seconds, and {yas.typical_cost_s:.1f} at Yas Marina.",
        PIT_COST, table, chart("bar", "Circuit", df.circuit.map(short_name), {"Typical cost": (df.typical_cost_s, df.low_s, df.high_s)}, "Seconds lost",
                               "The five cheapest and five dearest circuits with at least 40 measured stops, plus Yas Marina. The ranges hold the middle half of all stops."))


def raw_wear_section(con, c):
    df, table = run(con, RAW_WEAR)
    a, b = df.iloc[0], df.iloc[-1]
    return section(
        "raw-wear", "A misleading average", "Do cars get slower as their tyres get older?",
        ["Drivers choose between three dry tyres. Soft is quickest and wears fastest, hard is slowest and lasts longest, medium sits in between. Every tyre should get slower with age. "
         "So I averaged lap times by tyre age, as a percentage of each race's typical lap.",
         f"The averages say the opposite. On hard tyres, laps go from {a.hard:+.2f}% when the tyre is new to {b.hard:+.2f}% after {b.tyre_age_from:.0f} laps, which is faster. "
         "The tyres did not improve. Cars burn fuel during a race, get lighter and speed up, and that hides the wear. Only cars that are kind to their tyres reach a high tyre age, which adds to the illusion."],
        "Plain averages point the wrong way, because fuel hides tyre wear.",
        RAW_WEAR, table, chart("line", "Tyre age (laps, start of each group of five)", df.tyre_age_from, {"Soft": df.soft, "Medium": df.medium, "Hard": df.hard},
                               "Lap time against race median (%)", "Lower is faster. Clean dry laps only: no pit stops, no safety car, no first lap."))


def tyre_section(con, c):
    t = c["model"]["tyres"]
    ages = [1, 5, 10, 15, 20, 30, 40]
    at = lambda comp, age, k="mid": t["curves"][comp][k][age - 1]
    pace = lambda comp, age: float(tyres.pace(np.array(t["coef"]), comp, age)[0])
    old, new = decision.HAM_AGE + 5, decision.FRESH_AGE + 5
    lap = con.execute("SELECT median(lap_time) FROM laps WHERE race_id = ? AND is_clean", [decision.RACE]).fetchall()[0][0]
    edge = pace("HARD", old) - pace("SOFT", new)
    spread = [float((tyres.pace(np.array(b["tyre"]), "HARD", old) - tyres.pace(np.array(b["tyre"]), "SOFT", new))[0]) for b in c["model"]["boots"]]
    low, high = np.quantile(spread, [0.05, 0.95]) * lap / 100
    rare = con.execute("SELECT avg((tyre_age > 25)::INT) FROM laps WHERE is_clean AND compound = 'SOFT'").fetchall()[0][0]
    columns = ["tyre_age"] + [f"{n}_{k}" for n in ("soft", "medium", "hard") for k in ("pct", "low", "high")]
    rows = [[a] + [round(at(comp, a, k), 2) for comp in ("SOFT", "MEDIUM", "HARD") for k in ("mid", "low", "high")] for a in ages]
    x = list(range(1, 41))
    return section(
        "tyre-model", "Separating tyres from fuel", "How much is a fresh tyre really worth?",
        [f"My first model gave fuel its own trend over the race and gave tyres what was left. It failed. On {FIRST_MODEL['races']} races, all I had loaded at the time, its error on races it "
         f"had not seen was {FIRST_MODEL['model']} (in % of a lap). Simply guessing the average gain from a stop gave {FIRST_MODEL['average']}. The cause is that fuel load and tyre age both change by exactly one step every lap, so "
         "the model could not tell which one was slowing the car.",
         "The fix was to stop modelling fuel. I compare cars with each other on the same lap of the same race. Fuel, weather and track are then nearly the same for everyone and cancel out. "
         "What is left is the car and driver, and the tyre. The code is in dataprix/tyres.py.",
         f"Now the wear is visible. At the end in Abu Dhabi, Hamilton's hard tyres were {old} laps old and Verstappen's softs {new}. The model puts that difference at {edge:.1f}% of a lap, about {edge * lap / 100:.1f} s (90% range {low:.1f} to {high:.1f}). "
         f"One caution: only {pct(rare)} of soft-tyre laps are on tyres older than 25 laps, so the right end of the soft line is weak."],
        f"Compared fairly, the tyres in Abu Dhabi were worth about {edge * lap / 100:.1f} s a lap to Verstappen.",
        table=as_table(columns, rows),
        chart=chart("line", "Tyre age (laps)", x, {n: tuple(t["curves"][comp][k] for k in ("mid", "low", "high")) for n, comp in (("Soft", "SOFT"), ("Medium", "MEDIUM"), ("Hard", "HARD"))},
                    "Slower than a new hard tyre (%)", f"Shaded ranges are 90%, from {c['model']['meta']['refits']} refits on resampled races."))


def backtest_section(con, c):
    b, groups, s = c["model"]["tyres"]["backtest"], c["model"]["tyres"]["groups"], c["stops"]
    better = (s["gain"] - s["average"].astype(float)).abs() - (s["gain"] - s["model"].astype(float)).abs()
    by = better.groupby(s["race_id"]).agg(["sum", "size"]).to_numpy(float)
    pick = np.random.default_rng(5).integers(0, len(by), (2000, len(by)))
    low, high = np.quantile(by[pick, 0].sum(1) / by[pick, 1].sum(1), [0.05, 0.95])
    low, high = round(low, 2) + 0.0, round(high, 2)  # adding 0.0 avoids printing "-0.00"
    drop = 1 - b["mae_model"] / b["mae_average"]
    rows = [["Assume stopping gains nothing", b["mae_no_gain"]], ["Use the average gain of other races", b["mae_average"]], ["Tyre model", b["mae_model"]]]
    return section(
        "tyre-test", "Testing the tyre model", "Does it work on races it has not seen?",
        [f"Every pit stop is a small experiment: one car gets new tyres and the others do not. I took {b['stops']:,} stops in {b['races']} races. For each, I measured how much faster the car became over the next "
         f"{tyres.WINDOW} laps, compared with cars that stayed out. The typical gain was {b['mean_gain']:.1f}% of a lap. The model then had to predict each gain with that race hidden from it.",
         f"It beats guessing the average, but only just: the error falls from {b['mae_average']:.3f} to {b['mae_model']:.3f}, or {pct(drop)}. Resampling the races puts the improvement between {low:.2f} and {high:.2f}{', so it may be close to nothing' if low <= 0.005 else ''}. "
         f"It also predicts gains that are {abs(b['bias']):.2f} points too {'low' if b['bias'] < 0 else 'high'} on average. Single stops are noisy, because traffic, mistakes and team orders all count, "
         "so I trust the model for averages and not for any one car."],
        f"On races it has not seen, the tyre model is about {pct(drop)} better than a simple average. That is a small edge.",
        table=as_table(["method", "average_error_pct_of_lap"], rows),
        chart=chart("line", "Predicted gain (% of a lap)", [round(g["predicted"], 2) for g in groups],
                    {"What happened": [g["actual"] for g in groups], "Perfect prediction": [g["predicted"] for g in groups]}, "Actual gain (% of a lap)",
                    f"Stops sorted into five equal groups by predicted gain, about {groups[0]['n']} in each."))


def safety_section(con, c):
    df, table = run(con, SAFETY_CARS)
    total, races, with_sc = con.execute("SELECT (SELECT count(*) FROM neutral WHERE kind = 'SC'), (SELECT count(*) FROM races), (SELECT count(DISTINCT race_id) FROM neutral WHERE kind = 'SC')").fetchall()[0]
    n, need = int(df.safety_cars.sum()), decision.LAST - decision.SC_LAP + 1
    lasted = np.repeat(df.laps, df.safety_cars)
    to_end = int(df[df.laps >= need].safety_cars.sum())
    red, short = int(df.stopped_by_red_flag.sum()), df[df.laps <= 2]
    to_finish = c["model"]["safety_cars"]["odds"][need - 1]
    return section(
        "safety-cars", "Safety cars", "How often do they appear, and how long do they stay?",
        [f"There were {total} safety cars, and {with_sc} of {races} races ({pct(with_sc / races)}) had at least one. For Abu Dhabi, the useful ones are those in dry races that did not cover the start. "
         f"That leaves {n}, with Abu Dhabi 2021 itself left out. The typical one lasted {np.median(lasted):.0f} laps.",
         f"The safety car in Abu Dhabi came out on lap {decision.SC_LAP} of {decision.LAST}. If it stayed {need} laps, the race would finish behind it and nobody could pass. In the sample, {to_end} of {n} ({pct(to_end / n)}) "
         f"lasted that long. This is a small sample, so that share could easily be anywhere from {pct(wilson(to_end, n)[0])} to {pct(wilson(to_end, n)[1])}.",
         f"Some never led back to racing. A red flag, which stops the race completely, cut {red} short. Of the {int(short.safety_cars.sum())} that lasted one or two laps, {int(short.racing_resumed.sum()) or 'none'} led back to racing. "
         f"One cut short only tells me it would have lasted at least that long, so I work out each lap's chance among the safety cars still out (the Kaplan-Meier method, from medical studies). That puts the chance of the race ending behind it at {pct(to_finish)}."],
        f"A typical safety car lasts {np.median(lasted):.0f} laps, and roughly one in {round(1 / to_finish)} would have lasted to the end in Abu Dhabi.",
        SAFETY_CARS, table, chart("bar", "Laps behind the safety car", df.laps, {"Racing resumed": df.racing_resumed, "Stopped by a red flag": df.stopped_by_red_flag, "Race ended first": df.race_ended_first},
                                  "Number of safety cars", f"{n} safety cars in dry races, not counting those at the start."))


def wilson(k, n, z=1.645):
    """90% range for a share k/n that behaves in small samples."""
    p, a = k / n, z * z / n
    half = z * np.sqrt(p * (1 - p) / n + a / (4 * n))
    return (p + a / 2 - half) / (1 + a), (p + a / 2 + half) / (1 + a)


def restart_section(con, c):
    df, table = run(con, RESTARTS)
    raw = con.execute("""SELECT race_id, ahead_age - behind_age AS fresher, passed_1::INT AS p1, passed_5::INT AS p5 FROM restarts JOIN races USING (race_id)
                         WHERE NOT wet AND ahead_compound IN ('SOFT', 'MEDIUM', 'HARD') AND behind_compound IN ('SOFT', 'MEDIUM', 'HARD')""").df()
    raw["group"] = pd.cut(raw["fresher"], [-99, -10, -3, 3, 10, 99], right=False, labels=df.tyres_of_car_behind)
    spans = {k: np.array([100 * race_range(raw[raw["group"] == g], k) for g in df.tyres_of_car_behind]).T for k in ("p1", "p5")}
    same, fresh = (df[df.tyres_of_car_behind == g].iloc[0] for g in ("about the same", "10+ laps fresher"))
    lo, hi = spans["p1"][:, -1]
    return section(
        "restarts", "Restarts", "When racing resumes, how often does the car behind get past?",
        [f"When the safety car leaves, the cars are nose to tail and racing starts again. That is a restart. I took every pair of neighbours from the {raw.race_id.nunique()} dry races that had one, {len(raw)} pairs, and checked who was "
         "in front after one to five laps. Then I grouped them by how much fresher the tyres of the car behind were.",
         f"With tyres of about the same age, the car behind is ahead after one lap {same.pct_ahead_after_1_lap:.0f}% of the time. With tyres at least 10 laps fresher it is {fresh.pct_ahead_after_1_lap:.0f}%, and "
         f"{fresh.pct_ahead_after_5_laps:.0f}% after five laps. Verstappen's tyres were {decision.HAM_AGE - decision.FRESH_AGE} laps fresher.",
         f"There are only {fresh.pairs:.0f} pairs in that last group. The range around the one-lap figure runs from {lo:.0f}% to {hi:.0f}%."],
        f"Much fresher tyres raise the chance of a pass on the first lap from about {same.pct_ahead_after_1_lap:.0f}% to about {fresh.pct_ahead_after_1_lap:.0f}%, but few cases exist.",
        RESTARTS, table, chart("bar", "Tyres of the car behind", df.tyres_of_car_behind,
                               {"After 1 lap": (df.pct_ahead_after_1_lap, *spans["p1"]), "After 5 laps": (df.pct_ahead_after_5_laps, *spans["p5"])},
                               "Car behind now ahead (%)", "Ranges are 90%, from resampling whole races."))


def calibration_section(con, c):
    r = c["model"]["restarts"]
    b, cal = r["backtest"], r["calibration"]
    order = sorted(cal, key=lambda g: abs(g["predicted"] - g["actual"]))
    worst, rest = order[-1], max(abs(g["predicted"] - g["actual"]) for g in order[:-1])
    rows = [[f"{100 * g['predicted']:.1f}", f"{100 * g['actual']:.1f}", g["n"]] for g in cal]
    body = [f"I turned the restart data into a model of three things: the tyre advantage, how fast the two cars were in that race, and the number of laps since the restart. Then I tested it on races it had not seen. "
            "The key check is calibration: when it says 20%, does it happen about 20% of the time?",
            f"Roughly. In four of five groups, prediction and reality are within {points(rest)} of each other. In the other it said {pct(worst['predicted'])} and it happened {pct(worst['actual'])} of the time. Its error score (log loss, lower is better) is {b['log_loss_model']:.3f}, against {b['log_loss_base']:.3f} for simply using the average pass rate."]
    body.append(f"Each car is judged only on the laps it drove before that restart, so the model cannot peek at what it is predicting. That needs at least {restarts.MIN_LAPS} earlier laps from both cars, which leaves {b['pairs']} pairs.")
    return section(
        "calibration", "Testing the restart model", "When the model says 20%, does it happen 20% of the time?", body,
        f"The restart odds beat a plain average on unseen races, but they are rough: one group in five is off by {points(worst['predicted'] - worst['actual'])}.",
        table=as_table(["predicted_pct", "actual_pct", "cases"], [[float(a), float(x), n] for a, x, n in rows]),
        chart=chart("line", "Predicted chance (%)", [round(100 * g["predicted"], 1) for g in cal],
                    {"What happened": [100 * g["actual"] for g in cal], "Perfect prediction": [100 * g["predicted"] for g in cal]}, "Actual share (%)",
                    f"{b['pairs']} pairs from {b['races']} races. Each pair counts once per lap, up to five times, so the cases are not independent."))


def leader_section(con, c):
    df, table = run(con, KEPT)
    pairs, clean = c["pairs"], c["clean_pairs"]
    edges = [*df.lead_from_s, 26]
    spans = np.array([100 * race_range(clean[pd.cut(clean.gap, edges, right=False, labels=False) == i], "kept") for i in range(len(df))]).T
    near = clean[(clean.position == 1) & clean.gap.between(8, 16)]
    at = clean[clean.gap.between(8, 16)]
    left_out = int(pairs.just_stopped.sum())
    b0, b1 = decision.fit_kept(clean)
    even = 12 - b0 / b1  # the lead at which the fitted chance is 50%
    return section(
        "leader-stops", "Giving up the lead", "What happens to a car that stops under a safety car when the car behind stays out?",
        [f"Hamilton led by {decision.LEAD:.1f} s. If he stopped and Verstappen did not, would he still be ahead at the restart? I looked at every car in a dry race that stopped as a safety car came out, and paired it with each car up to 25 s behind that stayed out.",
         f"The size of the lead decides it. With a lead of 8 to 16 s, the car that stopped was still ahead in {pct(at.kept.mean())} of {len(at)} pairs. The break-even lead is about {even:.0f} s. "
         f"These pairs come from only {at.race_id.nunique()} races, so the ranges on the chart are wide.",
         f"I left out {left_out} pairs in which the car behind had pitted on the lap before the safety car. Its own stop had not yet shown up in the gap, so it looked closer than it was. That made stopping look safer.",
         f"Most of these cars were not leading. For real leaders with a lead of 8 to 16 s, I found {len(near)} pairs and the leader stayed ahead in {int(near.kept.sum())}. That is far too few to rely on."],
        f"A car needed a lead of about {even:.0f} s to stop and stay ahead. Hamilton had {decision.LEAD:.1f} s.",
        KEPT, table, chart("bar", "Lead before the stop (s)", [f"{a} to {b}" for a, b in zip(df.lead_from_s, df.lead_to_s)], {"Still ahead at the restart": (df.pct_still_ahead, *spans)},
                           "Still ahead (%)", "Ranges are 90%, from resampling whole races."))


def decision_section(con, c):
    a, meta = c["model"]["answer"], c["model"]["meta"]
    t = a["table"]
    stay, pit, diff = t["stay"], t["pit"], t["pit_minus_stay"]
    by = [(r["sc_laps"], r["racing_laps"], min(r["stay_ver_pits"], r["stay_ver_stays"]), min(r["pit_ver_pits"], r["pit_ver_stays"])) for r in a["by_safety_car_length"]]
    pit_wins, stay_wins = [r for r in by if r[3] > r[2]], [r for r in by if r[2] >= r[3]]
    actual = next(r for r in by if r[1] == 1)
    words = verdict(stay["estimate"], pit["estimate"], diff["low"], diff["high"])
    ahead = "stopping" if diff["estimate"] > 0 else "staying out"
    span = lambda x: f"{pct(x['low'])} to {pct(x['high'])}"
    rows = [["Stay out", *(round(100 * stay[k], 1) for k in ("estimate", "low", "high"))], ["Stop for tyres", *(round(100 * pit[k], 1) for k in ("estimate", "low", "high"))],
            ["Stop minus stay (points)", *(round(100 * diff[k], 1) for k in ("estimate", "low", "high"))]]
    best_pit, best_stay = max(pit_wins, key=lambda r: r[3] - r[2]), max(stay_wins, key=lambda r: r[2] - r[3])
    return section(
        "decision", "The decision", "Should Hamilton have pitted?",
        [f"Now the pieces come together: tyre wear, restart odds, safety car lengths and the risk of losing the lead. Hamilton had to choose first, so for each choice I assume Verstappen then picks the reply that suits him best. "
         "The code is in dataprix/decision.py, and Abu Dhabi's own ending is kept out of the evidence.",
         f"If Hamilton stays out, the model gives him a {pct(stay['estimate'])} chance of finishing ahead (90% range {span(stay)}). If he stops, {pct(pit['estimate'])} ({span(pit)}). The gap is {points(diff['estimate'])} in favour of {ahead}. "
         f"I refitted everything {meta['refits']} times on resampled races, and stopping came out ahead in {pct(a['pit_better_share'])} of them. In short: {words}.",
         f"The two choices are bets on different safety car lengths. If it leaves after {best_pit[0]} {'lap' if best_pit[0] == 1 else 'laps'}, stopping gives {pct(best_pit[3])} and staying out {pct(best_pit[2])}. If the race ends behind it, "
         f"staying out gives {pct(best_stay[2])} and stopping {pct(best_stay[3])}. Nobody on the pit wall knew which it would be.",
         f"In the real race the safety car stayed {actual[0]} laps and left one lap of racing. Hamilton had stayed out and Verstappen had stopped. For that exact case the model gives Hamilton {pct(t['one_lap_left']['estimate'])} "
         f"({span(t['one_lap_left'])}). He was passed. An outcome with a chance of about {pct(1 - t['one_lap_left']['estimate'])} is not rare, so one result cannot show whether the choice was right."],
        f"The model gives Hamilton {pct(stay['estimate'])} if he stays out and {pct(pit['estimate'])} if he stops: {words}.",
        table=as_table(["choice", "chance_of_finishing_ahead_pct", "low", "high"], rows),
        chart=chart("line", "Laps behind the safety car", [r[0] for r in by], {"Stay out": [100 * r[2] for r in by], "Stop for tyres": [100 * r[3] for r in by]}, "Hamilton finishes ahead (%)",
                    f"Verstappen always picks his better reply. At {by[-1][0]} laps the race ends behind the safety car. The real one lasted {actual[0]}."))


def mistakes_section(con, c):
    t = c["model"]["answer"]["table"]
    now = ("All three fixed: the model on this site", round(100 * t["stay"]["estimate"], 1), round(100 * t["pit"]["estimate"], 1))
    rows = [[a, s, p, round(p - s, 1)] for a, s, p in (*FIRST_ANSWER, now)]
    first = FIRST_ANSWER[0]
    return section(
        "mistakes", "Three mistakes I fixed", "How did checking my own work change the answer?",
        [f"The first version of this model gave Hamilton {first[1]:.0f}% if he stayed out and {first[2]:.0f}% if he stopped, which looked like a coin flip. Then I went through it looking for errors and found three.",
         f"First, it miscounted safety cars. It treated those cut short by a red flag as if racing had resumed, and dropped those still out at the finish. Second, it measured some leads at the wrong moment. If the car behind had just entered the pits, "
         f"it looked about 12 s back when it was really about 31 s back, so stopping looked safer than it was. Third, the overtaking model peeked. It judged each car's speed partly on laps driven after the restart it was trying to predict.",
         f"Fixing one at a time moves the answer in different directions. With all three fixed it is {pct(t['stay']['estimate'])} against {pct(t['pit']['estimate'])}. Tests now guard each fix."],
        "Checking my own work turned a coin flip into a lean towards staying out." if t["stay"]["estimate"] > t["pit"]["estimate"] else "Checking my own work moved the answer.",
        table=as_table(["version", "stay_out_pct", "stop_pct", "stop_minus_stay"], rows),
        chart=chart("bar", "Version", [r[0] for r in rows], {"Stay out": [r[1] for r in rows], "Stop for tyres": [r[2] for r in rows]}, "Hamilton finishes ahead (%)", "The middle rows each fix one mistake in the first version."))


def changes_section(con, c):
    what = c["model"]["answer"]["what_ifs"]
    rows = [[w["label"], round(100 * w["stay"], 1), round(100 * w["pit"], 1), round(100 * (w["pit"] - w["stay"]), 1)] for w in what]
    find = lambda text: next(w for w in what if text in w["label"])
    even, kept, lost, three = find("equally fast"), find("surely kept"), find("surely lost"), find("3 laps left")
    body = [f"I changed one input at a time. If the two cars had been equally fast, Hamilton's chance falls to {pct(even['stay'])} if he stays out and {pct(even['pit'])} if he stops. He was faster that day before the safety car, by {abs(c['model']['car']):.2f}% a lap, and staying out "
            f"depends on it. Stopping depends on the lead: {pct(kept['pit'])} if he was sure to keep it, {pct(lost['pit'])} if he was sure to lose it.",
            f"Timing matters just as much. If racing had been sure to resume with 3 laps left, stopping would have been the better call, {pct(three['pit'])} against {pct(three['stay'])}. Nobody in the race knew that number."]
    return section(
        "what-if", "What would change the answer", "Which inputs matter most?", body,
        "The answer depends most on how long the safety car stays, whether the lead survives a stop, and how much faster Hamilton's car was.",
        table=as_table(["change", "stay_out_pct", "stop_pct", "stop_minus_stay"], rows),
        chart=chart("bar", "Change", [r[0] for r in rows], {"Stay out": [r[1] for r in rows], "Stop for tyres": [r[2] for r in rows]}, "Hamilton finishes ahead (%)", "Each row changes only the input named."))


def limits_section(con, c):
    lead = con.execute("""SELECT position = 1 AS leading, count(*) AS n, avg(passed_1::INT) AS p FROM restarts JOIN races USING (race_id)
                          WHERE NOT wet AND ahead_compound IN ('SOFT', 'MEDIUM', 'HARD') AND behind_compound IN ('SOFT', 'MEDIUM', 'HARD') GROUP BY 1""").df().set_index("leading")
    cost = con.execute("SELECT circuit, median(pit_loss) AS cost FROM pit_stops JOIN races USING (race_id) GROUP BY circuit").df()
    clean = c["clean_pairs"].merge(con.execute("SELECT race_id, circuit FROM races").df(), on="race_id").merge(cost, on="circuit")
    mid = con.execute("SELECT median(pit_loss) FROM pit_stops").fetchall()[0][0]
    near = clean[clean.gap.between(6, 18)]
    dear, cheap = near[near.cost > mid], near[near.cost <= mid]
    years = con.execute("SELECT min(year) FROM races").fetchall()[0][0]
    todo = ["give each circuit its own pit cost", f"add the seasons before {years} to get more late safety cars",
             "run the model on every other late safety car and see how often its choice would have paid off"]
    return section(
        "limits", "Limits and next steps", "What does this leave out, and what would I do next?",
        [f"The model treats every place alike, but leaders are harder to pass: the car behind got by on the first lap in {pct(lead.at[True, 'p'])} of {lead.at[True, 'n']} restarts at the front and {pct(lead.at[False, 'p'])} further back. "
         f"It uses one pit cost for all tracks. With a lead of 6 to 18 s, cars kept their place in {pct(cheap.kept.mean())} of pairs at cheap circuits and {pct(dear.kept.mean())} at expensive ones, and Yas Marina is "
         f"{'on the expensive side' if cost.set_index('circuit').cost['Yas Marina Circuit'] > mid else 'on the cheap side'}.",
         "It does not know about traffic, team-mates, radio calls or the state of a car. It also ignores the order in which slower, lapped cars were let through before the restart in Abu Dhabi, which is still argued about. "
         "Timing data shows what happened, not what the teams knew or intended.",
         f"Next, I would {'; '.join(todo[:-1])}; and {todo[-1]}."],
        "The model covers tyres, pace and timing, and leaves out traffic, team tactics and what the teams knew at the time.")


SECTIONS = (data_section, trust_section, seasons_section, pit_section, raw_wear_section, tyre_section, backtest_section, safety_section,
            restart_section, calibration_section, leader_section, decision_section, mistakes_section, changes_section, limits_section)


def main():
    model = json.loads((DATA / "model.json").read_text())
    with duckdb.connect(str(DB), read_only=True) as con:
        con.execute("SET threads = 2")
        c = {**gather(con, model), "model": model}
        sections = [make(con, c) for make in SECTIONS]
        races, first, last = con.execute("SELECT count(*), min(year), max(year) FROM races").fetchall()[0]
    t = model["answer"]["table"]
    words = verdict(t["stay"]["estimate"], t["pit"]["estimate"], t["pit_minus_stay"]["low"], t["pit_minus_stay"]["high"])
    summary = (f"In the last race of 2021, Lewis Hamilton stayed out on old tyres behind a safety car and lost the title on the final lap. I used {races} races from {first} to {last} to test whether he should have stopped. "
               f"The model gives him {pct(t['stay']['estimate'])} if he stays out and {pct(t['pit']['estimate'])} if he stops: {words}. The two choices were bets on different safety car lengths.")
    data = {"title": "Should Hamilton have pitted?", "summary": summary, "updated": dt.date.today().isoformat(), "sections": sections}
    (DATA / "research.json").write_text(json.dumps(data, ensure_ascii=False, indent=1, allow_nan=False))
    return data


if __name__ == "__main__":
    out = main()
    print(out["summary"], "\n")
    for s in out["sections"]:
        print(f"{s['id']:14} {s['takeaway']}")
