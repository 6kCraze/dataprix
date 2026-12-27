"""Turn the raw downloads into one clean DuckDB database.

FastF1 (2021-22) and OpenF1 (2023-26) describe the same things differently, so each
gets a small reader that returns the same two tables: laps and neutral periods
(safety car, virtual safety car, red flag). Everything after that is shared.

Run:  python -m dataprix.build
"""
import json
import sys

import duckdb
import numpy as np
import pandas as pd

from .fetch import RAW

DB = RAW.parent / "dataprix.duckdb"
DRY = ("SOFT", "MEDIUM", "HARD")
FOLLOW_LAPS = 5  # how many laps after a restart we keep watching each pair
LONGEST_STOP = 90  # s: anything longer is a repair or a retirement, not a tyre stop
RACING_GAP = 3.0  # s: further back than this at a restart and a car is not in the queue


# ---------- readers: one per source, same output ----------

def read_fastf1(folder):
    raw = pd.read_parquet(folder / "laps.parquet")
    sec = lambda c: raw[c].dt.total_seconds()
    laps = pd.DataFrame({
        "driver": raw["Driver"], "lap": raw["LapNumber"].astype(int),
        "lap_time": sec("LapTime"), "s1": sec("Sector1Time"), "s2": sec("Sector2Time"), "s3": sec("Sector3Time"),
        "start_s": sec("LapStartTime"), "end_s": sec("Time"),
        "compound": raw["Compound"], "tyre_age": raw["TyreLife"], "stint": raw["Stint"],
        "pit_in": raw["PitInTime"].notna(), "pit_out": raw["PitOutTime"].notna(),
    })
    status = pd.read_parquet(folder / "track_status.parquet")
    t, code = status["Time"].dt.total_seconds().to_numpy(), status["Status"].astype(str).to_numpy()
    periods, open_ = [], None
    for when, c in zip(t, code):
        kind = {"4": "SC", "5": "RED", "6": "VSC", "7": "VSC"}.get(c)
        if open_ and kind != open_[0] and c != "2":
            periods.append((*open_, when))
            open_ = None
        if kind and not open_:
            open_ = (kind, when)
    if open_:
        periods.append((*open_, laps["end_s"].max()))
    d = pd.read_parquet(folder / "drivers.parquet")
    drivers = pd.DataFrame({"driver": d["Abbreviation"], "driver_number": d["DriverNumber"].astype(int),
                            "full_name": d["FullName"], "team": d["TeamName"], "color": "#" + d["TeamColor"]})
    return laps, periods, drivers


def read_openf1(folder):
    load = lambda name: pd.DataFrame(json.loads((folder / f"{name}.json").read_text()))
    raw, stints, pits, msgs, d = (load(n) for n in ("laps", "stints", "pit", "race_control", "drivers"))
    if raw.empty or stints.empty:
        return None
    code = d.drop_duplicates("driver_number").set_index("driver_number")["name_acronym"]
    when = lambda s: pd.to_datetime(s, format="ISO8601", utc=True)
    zero = when(raw["date_start"]).min() - pd.Timedelta(hours=1)
    raw = raw.sort_values(["driver_number", "lap_number"]).drop_duplicates(["driver_number", "lap_number"])
    start = (when(raw["date_start"]) - zero).dt.total_seconds()
    following = start.groupby(raw["driver_number"]).shift(-1)
    laps = pd.DataFrame({
        "driver_number": raw["driver_number"], "driver": raw["driver_number"].map(code), "lap": raw["lap_number"],
        "lap_time": raw["lap_duration"].astype(float), "s1": raw["duration_sector_1"].astype(float),
        "s2": raw["duration_sector_2"].astype(float), "s3": raw["duration_sector_3"].astype(float),
        "start_s": start, "end_s": (start + raw["lap_duration"].astype(float)).fillna(following),
        "pit_out": raw["is_pit_out_lap"].fillna(False).astype(bool),
    })
    pit_laps = set() if pits.empty else set(zip(pits["driver_number"], pits["lap_number"]))
    laps["pit_in"] = [k in pit_laps for k in zip(laps["driver_number"], laps["lap"])]
    laps[["compound", "tyre_age", "stint"]] = None, np.nan, np.nan
    for s in stints.dropna(subset=["lap_start", "lap_end"]).itertuples():
        m = (laps["driver_number"] == s.driver_number) & laps["lap"].between(s.lap_start, s.lap_end)
        laps.loc[m, "compound"] = s.compound
        laps.loc[m, "stint"] = s.stint_number
        laps.loc[m, "tyre_age"] = laps.loc[m, "lap"] - s.lap_start + 1 + (s.tyre_age_at_start or 0)

    msgs = msgs.assign(t=(when(msgs["date"]) - zero).dt.total_seconds(), message=msgs["message"].fillna("").str.upper())
    last = laps["end_s"].max()
    periods, open_ = [], None
    for m in msgs.sort_values("t").itertuples():
        text = m.message
        if text.startswith("RED FLAG"):
            if open_:
                periods.append((*open_, m.t))
            open_ = ("RED", m.t)
        elif text.startswith(("SAFETY CAR DEPLOYED", "VIRTUAL SAFETY CAR DEPLOYED", "VSC DEPLOYED")):
            kind = "SC" if text.startswith("SAFETY") else "VSC"
            if open_ and open_[0] != kind:
                periods.append((*open_, m.t))
                open_ = None
            open_ = open_ or (kind, m.t)
        elif open_ and (
            (open_[0] == "SC" and text.startswith("SAFETY CAR IN THIS LAP"))
            or (open_[0] == "VSC" and "ENDING" in text)
            or (open_[0] == "RED" and m.category == "SessionStatus" and ("STARTED" in text or "RESUMED" in text))
        ):
            periods.append((*open_, m.t))
            open_ = None
    if open_:
        periods.append((*open_, last))
    drivers = pd.DataFrame({"driver": d["name_acronym"], "driver_number": d["driver_number"], "full_name": d["full_name"],
                            "team": d["team_name"], "color": "#" + d["team_colour"].fillna("888888")}).drop_duplicates("driver")
    return laps.drop(columns="driver_number"), periods, drivers


# ---------- shared steps ----------

def order_cars(laps):
    """Race order as each lap is completed: whoever finishes lap n first is ahead."""
    laps = laps.dropna(subset=["driver", "end_s"]).copy()
    by_lap = laps.groupby("lap")["end_s"]
    laps["position"] = by_lap.rank(method="first").astype(int)
    laps["gap_to_leader"] = laps["end_s"] - by_lap.transform("min")
    return laps.sort_values(["lap", "position"], ignore_index=True)


def neutral_table(periods, laps):
    """Snap each period to leader laps. A safety car runs until the leader next crosses the line."""
    leader = laps[laps["position"] == 1].sort_values("lap")
    ends, numbers = leader["end_s"].to_numpy(), leader["lap"].to_numpy()
    rows = []
    for kind, a, b in periods:
        if a >= ends[-1]:
            continue
        first = numbers[np.searchsorted(ends, a)]
        i = min(np.searchsorted(ends, b), len(ends) - 1)
        rows.append((kind, int(first), int(numbers[i]), a, ends[i] if kind == "SC" else b))
    return pd.DataFrame(rows, columns=["kind", "start_lap", "end_lap", "start_s", "end_s"])


def mark_status(laps, neutral, wet):
    laps["status"] = "GREEN"
    for kind in ("VSC", "SC", "RED"):  # the most serious wins
        for p in neutral[neutral["kind"] == kind].itertuples():
            overlap = np.minimum(laps["end_s"], p.end_s) - np.maximum(laps["start_s"].fillna(laps["end_s"] - 90), p.start_s)
            laps.loc[overlap > 0.5, "status"] = kind
    laps["is_clean"] = (
        (laps["status"] == "GREEN") & laps["lap_time"].notna() & (laps["lap"] > 1) & ~laps["pit_in"] & ~laps["pit_out"]
        & laps["compound"].isin(DRY) & laps["tyre_age"].notna() & (not wet)
    )
    return laps


def find_restarts(laps, neutral):
    """Every pair of cars running nose to tail when a safety car ends, and who got past."""
    rows, total = [], laps["lap"].max()
    grid = laps.set_index(["lap", "driver"])
    for p in neutral[neutral["kind"] == "SC"].itertuples():
        lap = p.end_lap + 1
        red_after = ((neutral["kind"] == "RED") & (neutral["start_lap"].between(p.end_lap, lap))).any()
        if lap > total or red_after:
            continue
        queue = laps[laps["lap"] == p.end_lap].sort_values("position")
        for a, b in zip(queue.itertuples(), queue.iloc[1:].itertuples()):
            gap = b.end_s - a.end_s
            keys = [(lap, a.driver), (lap, b.driver)]
            if gap > RACING_GAP or not all(k in grid.index for k in keys):
                continue
            na, nb = grid.loc[keys[0]], grid.loc[keys[1]]
            if na["pit_in"] or nb["pit_in"] or na["status"] != "GREEN" or nb["status"] != "GREEN":
                continue
            rows.append((lap, int(total - lap + 1), int(a.position), a.driver, b.driver, na["compound"], na["tyre_age"],
                         nb["compound"], nb["tyre_age"], gap, *who_leads(grid, a.driver, b.driver, lap)))
    after = [f"passed_{k}" for k in range(1, FOLLOW_LAPS + 1)]
    df = pd.DataFrame(rows, columns=["restart_lap", "laps_left", "position", "ahead", "behind", "ahead_compound", "ahead_age",
                                     "behind_compound", "behind_age", "gap", *after])
    df[after] = df[after].astype("boolean")
    df.insert(10, "passed", df["passed_1"])
    return df


def who_leads(grid, ahead, behind, lap):
    """Was the car behind in front after 1, 2, ... laps? Stops counting once either car pits or racing stops."""
    out = []
    for n in range(lap, lap + FOLLOW_LAPS):
        if (n, ahead) not in grid.index or (n, behind) not in grid.index:
            break
        a, b = grid.loc[(n, ahead)], grid.loc[(n, behind)]
        if a["pit_in"] or b["pit_in"] or a["status"] != "GREEN" or b["status"] != "GREEN":
            break
        out.append(bool(b["end_s"] < a["end_s"]))
    return out + [None] * (FOLLOW_LAPS - len(out))


def pit_loss(laps):
    """Time a stop costs: the in and out laps against two of the driver's normal laps."""
    rows = []
    for driver, g in laps.groupby("driver"):
        g = g.set_index("lap")
        normal = g.loc[g["is_clean"], "lap_time"]
        for n in g.index[g["pit_in"]]:
            loss = np.nan
            if n + 1 in g.index and len(normal) >= 5 and g.at[n, "status"] == g.at[n + 1, "status"] == "GREEN":
                near = normal[(normal.index >= n - 6) & (normal.index <= n + 7)]
                if len(near) >= 4:
                    loss = g.at[n, "lap_time"] + g.at[n + 1, "lap_time"] - 2 * near.median()
                    if loss > LONGEST_STOP:
                        loss = np.nan
            rows.append((driver, int(n), loss, g.at[n, "status"]))
    return pd.DataFrame(rows, columns=["driver", "lap", "pit_loss", "status"])


# ---------- assemble ----------

def load_results():
    races = {}
    for path in sorted((RAW / "jolpica").glob("results_*.json")):
        for r in json.loads(path.read_text()):  # a race can be split over two pages
            races.setdefault((int(r["season"]), int(r["round"])), dict(r, Results=[]))["Results"] += r["Results"]
    return races


def sources(races):
    """Match each official race to its raw folder: by round for FastF1, by date for OpenF1."""
    sessions = []
    for path in sorted((RAW / "openf1").glob("sessions_*.json")):
        sessions += [(pd.Timestamp(s["date_start"]).tz_convert(None), s["session_key"]) for s in json.loads(path.read_text())]
    for (year, rnd), r in sorted(races.items()):
        ff = RAW / "fastf1" / f"{year}-{rnd:02d}"
        if (ff / "done").exists():
            yield year, rnd, r, "FastF1", ff
            continue
        day = pd.Timestamp(r["date"])
        hits = [k for t, k in sessions if abs((t.normalize() - day).days) <= 1]
        folder = RAW / "openf1" / str(hits[0]) if hits else None
        if folder and all((folder / f"{n}.json").exists() for n in ("laps", "stints", "pit", "race_control", "drivers")):
            yield year, rnd, r, "OpenF1", folder


def build():
    races = load_results()
    out = {k: [] for k in ("races", "drivers", "laps", "stints", "pit_stops", "neutral", "results", "restarts")}
    skipped = []
    for year, rnd, r, source, folder in sources(races):
        race_id = f"{year}-{rnd:02d}"
        read = (read_fastf1 if source == "FastF1" else read_openf1)(folder)
        if read is None:
            skipped.append(race_id)
            continue
        laps, periods, drivers = read
        laps["compound"] = laps["compound"].where(laps["compound"].isin([*DRY, "INTERMEDIATE", "WET"]))
        laps = order_cars(laps)
        wet = bool(laps["compound"].isin(["INTERMEDIATE", "WET"]).mean() > 0.05)
        neutral = neutral_table(periods, laps)
        laps = mark_status(laps, neutral, wet)
        stints = (laps.dropna(subset=["stint"]).groupby(["driver", "stint"], as_index=False)
                  .agg(compound=("compound", "first"), lap_start=("lap", "min"), lap_end=("lap", "max"), age_start=("tyre_age", "min")))
        results = pd.DataFrame([{
            "driver": x["Driver"].get("code"), "grid": int(x["grid"]), "position": int(x["position"]),
            "points": float(x["points"]), "status": x["status"], "laps": int(x["laps"])} for x in r["Results"]])
        parts = {
            "races": pd.DataFrame([{
                "year": year, "round": rnd, "event": r["raceName"], "circuit": r["Circuit"]["circuitName"],
                "country": r["Circuit"]["Location"]["country"], "date": pd.Timestamp(r["date"]).date(), "source": source,
                "total_laps": int(laps["lap"].max()), "wet": wet}]),
            "drivers": drivers, "laps": laps, "stints": stints, "pit_stops": pit_loss(laps), "neutral": neutral,
            "results": results, "restarts": find_restarts(laps, neutral),
        }
        for name, df in parts.items():
            df.insert(0, "race_id", race_id)
            out[name].append(df)

    tables = {name: pd.concat([d for d in dfs if len(d)], ignore_index=True) for name, dfs in out.items()}
    order = ["race_id", "driver", "lap", "lap_time", "s1", "s2", "s3", "start_s", "end_s", "compound", "tyre_age", "stint",
             "position", "gap_to_leader", "pit_in", "pit_out", "status", "is_clean"]
    tables["laps"] = tables["laps"][order].astype({"tyre_age": float, "stint": float})
    tmp = DB.with_suffix(".building")
    tmp.unlink(missing_ok=True)
    with duckdb.connect() as con:  # the older file format can also be opened by DuckDB in a web browser
        con.execute(f"ATTACH '{tmp}' AS out (STORAGE_VERSION 'v1.0.0')")
        for name, df in tables.items():
            con.register("df", df)
            con.execute(f"CREATE TABLE out.{name} AS SELECT * FROM df")
            con.unregister("df")
    tmp.replace(DB)  # readers never see a half-built file
    return {k: len(v) for k, v in tables.items()}, skipped


if __name__ == "__main__":
    counts, skipped = build()
    print(counts)
    if skipped:
        print("no lap data for", skipped, file=sys.stderr)
