"""The last lap of Abu Dhabi 2021: where was each car, and who was ahead?

Writes public/data/lap58.json.  Run:  python -m dataprix.lap58

Method
  1. Draw one closed track line through the position samples of all clean laps.
  2. Place both cars on that line. s = metres past the start line.
  3. Gap = HAM clock time minus VER clock time at the same s. Positive = VER ahead.

The official times at the start, sector and finish lines are never used to adjust the
cars' positions. They only show where the lines are and how large the error is.
"""
import json
import logging
import sqlite3
import time
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "lap58.json"
DRIVERS = ("VER", "HAM")
LAP = 58
SMOOTH_S = 0.5  # chosen on the other clean laps: lowers their error at the timing lines


# ---------- loading ----------

def load_session(tries=20):
    """Load the race from the FastF1 cache, waiting if another process has it locked."""
    import fastf1

    fastf1.Cache.configure(cache_dir=str(ROOT / "data" / "fastf1"))
    fastf1.set_log_level(logging.CRITICAL)
    for attempt in range(tries):
        try:
            session = fastf1.get_session(2021, "Abu Dhabi", "R")
            session.load(weather=False, messages=False)
            return session, session.get_circuit_info().corners
        except sqlite3.OperationalError:
            if attempt == tries - 1:
                raise
            time.sleep(3)


def read_driver(session, driver):
    """Position samples (t, x, y in metres), car samples and official line times per lap."""
    number = session.get_driver(driver)["DriverNumber"]
    pos, car = session.pos_data[number], session.car_data[number]
    laps = session.laps[session.laps["Driver"] == driver]
    crossings, clean = {}, []
    for _, lap in laps.iterrows():
        times = lap[["LapStartTime", "Sector1SessionTime", "Sector2SessionTime", "Time"]]
        if times.isna().any():
            continue
        n = int(lap["LapNumber"])
        crossings[n] = np.array([t.total_seconds() for t in times])
        if lap["TrackStatus"] == "1" and lap["IsAccurate"] and n != LAP:
            clean.append(n)
    last = laps[laps["LapNumber"] == LAP].iloc[0]
    speed = car["Speed"].to_numpy(float) / 3.6
    car_t = car["SessionTime"].dt.total_seconds().to_numpy()
    rolled = np.r_[0, np.cumsum((speed[1:] + speed[:-1]) / 2 * np.diff(car_t))]
    return {
        "pos": np.c_[pos["SessionTime"].dt.total_seconds(), pos["X"] / 10, pos["Y"] / 10],
        "car_t": car_t,
        "rolled": rolled,  # metres from adding up speed; used for shape only
        "speed": car["Speed"].to_numpy(float),
        "throttle": car["Throttle"].to_numpy(float).clip(0, 100),
        "brake": car["Brake"].to_numpy(int),
        "gear": car["nGear"].to_numpy(int),
        "crossings": crossings,
        "clean": clean,
        "color": "#" + session.get_driver(driver)["TeamColor"].lstrip("#"),
        "tyre": last["Compound"],
        "tyre_age": int(last["TyreLife"]),
    }


# ---------- track line ----------

def closed_line(points):
    """Smooth closed curve through ordered points, resampled about every metre."""
    ring = np.r_[points, points[:1]]
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(ring, axis=0).T))]
    line = CubicSpline(d, ring, bc_type="periodic")(np.linspace(0, d[-1], int(d[-1]) * 2))
    for _ in range(2):  # second pass evens out the spacing
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        even = np.linspace(0, d[-1], int(d[-1]) + 1)
        line = np.c_[np.interp(even, d, line[:, 0]), np.interp(even, d, line[:, 1])]
    return line, float(d[-1])


def project(line, length, samples):
    """Distance along the line for each (t, x, y) sample, plus the miss distance.

    Each search only looks near the previous answer, so a car cannot jump to another
    part of the track that runs close by. s below 0 means before the start line.
    """
    n = len(line) - 1
    ds = length / n
    seg = np.diff(line, axis=0)
    first = np.hypot(*(line[:-1] - samples[0, 1:]).T).argmin() * ds
    prev, prev_t = first - length if first > length / 2 else first, samples[0, 0]
    s, miss = [], []
    for t, x, y in samples:
        k = np.arange(int((prev - 15) // ds), int((prev + 100 * (t - prev_t) + 50) // ds) + 1)
        j = k % n
        dx, dy = x - line[j, 0], y - line[j, 1]
        u = np.clip((dx * seg[j, 0] + dy * seg[j, 1]) / ds**2, 0, 1)
        off = np.hypot(dx - u * seg[j, 0], dy - u * seg[j, 1])
        i = off.argmin()
        prev, prev_t = (k[i] + u[i]) * ds, t
        s.append(prev)
        miss.append(off[i])
    return np.array(s), np.array(miss)


def lap_samples(car, lap, pad=3.0):
    start, *_, end = car["crossings"][lap]
    p = car["pos"]
    return p[(p[:, 0] >= start - pad) & (p[:, 0] <= end + pad)]


def first_guess(car, lap):
    """One lap's samples in order, skipping any that step backwards."""
    keep = list(lap_samples(car, lap, pad=0)[:2, 1:])
    for q in lap_samples(car, lap, pad=0)[2:, 1:]:
        step = q - keep[-1]
        if step @ (keep[-1] - keep[-2]) > 0:
            keep.append(q)
    return np.array(keep)


def build_line(cars):
    """Average line through every clean lap of both cars, with s=0 at the start line."""
    line, length = closed_line(first_guess(cars["VER"], cars["VER"]["clean"][-1]))
    for _ in range(2):
        s, xy = [], []
        for car in cars.values():
            for lap in car["clean"]:
                w = lap_samples(car, lap)
                along, miss = project(line, length, w)
                s.append(along[miss < 1] % length)
                xy.append(w[miss < 1, 1:])
        s, xy = np.concatenate(s), np.concatenate(xy)
        bins = int(length // 5)
        b = np.minimum((s / length * bins).astype(int), bins - 1)
        count = np.bincount(b, minlength=bins)
        mean = np.c_[np.bincount(b, xy[:, 0], bins), np.bincount(b, xy[:, 1], bins)]
        line, length = closed_line(mean[count > 0] / count[count > 0, None])
    origin = np.median([
        np.interp(car["crossings"][lap][0], *progress(car, lap, line, length))
        for car in cars.values() for lap in car["clean"]])
    d = np.linspace(0, length, len(line))
    at = (d + origin) % length
    line = np.c_[np.interp(at, d, line[:, 0]), np.interp(at, d, line[:, 1])]
    line[-1] = line[0]
    return line, length


# ---------- where each car was ----------

def progress(car, lap, line, length):
    """Clock time and distance along the lap, every 0.02 s.

    Raw positions sometimes jump by several metres, even backwards, when the tracking
    system corrects itself. Speed gives the shape of the motion between samples and
    positions fix where the car is: the difference between the two is averaged over
    about a second and added back, so speed error never builds up.
    """
    w = lap_samples(car, lap)
    s, _ = project(line, length, w)
    t = w[:, 0]
    offset = s - np.interp(t, car["car_t"], car["rolled"])
    weight = np.exp(-0.5 * ((t[:, None] - t[None]) / SMOOTH_S) ** 2)
    offset = weight @ offset / weight.sum(1)
    clock = np.arange(t[0], t[-1], 0.02)
    return clock, np.interp(clock, car["car_t"], car["rolled"]) + np.interp(clock, t, offset)


def line_errors(cars, line, length):
    """Metres between each car's position and the usual spot at every official line.

    Returns the four line positions and {(driver, lap): four errors}.
    """
    at = {(d, lap): np.interp(car["crossings"][lap], *progress(car, lap, line, length))
          for d, car in cars.items() for lap in car["clean"] + [LAP]}
    usual = np.median([v for (_, lap), v in at.items() if lap != LAP], axis=0)
    return usual, {key: v - usual for key, v in at.items()}


def nearest(t, sample_t, values):
    """Value of the sample closest in time (for on/off and gear channels)."""
    i = np.searchsorted(sample_t, t).clip(1, len(sample_t) - 1)
    return values[np.where(t - sample_t[i - 1] <= sample_t[i] - t, i - 1, i)]


# ---------- output ----------

def rounded(values, digits):
    return [round(float(v), digits) for v in values]


def build(session, corners):
    cars = {d: read_driver(session, d) for d in DRIVERS}
    line, length = build_line(cars)
    d = np.linspace(0, length, len(line))
    xy = lambda s: (np.interp(s % length, d, line[:, 0]), np.interp(s % length, d, line[:, 1]))
    usual, errors = line_errors(cars, line, length)
    others = np.array([e for (_, lap), e in errors.items() if lap != LAP])
    last = np.array([errors[name, LAP] for name in DRIVERS])
    zero = cars["HAM"]["crossings"][LAP][0]
    paths = {name: progress(car, LAP, line, length) for name, car in cars.items()}

    grid = np.r_[np.arange(0, length - 5, 10), length]
    when = {name: np.interp(grid, s, t) for name, (t, s) in paths.items()}
    gap = when["HAM"] - when["VER"]

    clock = np.arange(0, cars["HAM"]["crossings"][LAP][3] - zero + 0.1, 0.1)
    drivers = {}
    for name, car in cars.items():
        t, s = clock + zero, np.interp(clock + zero, *paths[name])
        x, y = xy(s)
        drivers[name] = {
            "color": car["color"], "tyre": car["tyre"], "tyre_age": car["tyre_age"],
            "t": rounded(clock, 1), "s": rounded(s, 2), "x": rounded(x, 2), "y": rounded(y, 2),
            "speed": rounded(np.interp(t, car["car_t"], car["speed"]), 1),
            "throttle": rounded(np.interp(t, car["car_t"], car["throttle"]), 0),
            "brake": nearest(t, car["car_t"], car["brake"]).tolist(),
            "gear": nearest(t, car["car_t"], car["gear"]).tolist(),
        }

    turns = []
    for _, c in corners.iterrows():
        i = np.hypot(line[:-1, 0] - c["X"] / 10, line[:-1, 1] - c["Y"] / 10).argmin()
        turns.append({"n": int(c["Number"]), "s": round(float(d[i]), 1),
                      "x": round(float(line[i, 0]), 1), "y": round(float(line[i, 1]), 1)})

    official = cars["HAM"]["crossings"][LAP] - cars["VER"]["crossings"][LAP]
    places = [0.0, usual[1], usual[2], length]
    checkpoints = [
        {"label": label, "s": round(float(s), 1), "gap": round(float(g), 3), "source": "official"}
        for label, s, g in zip(("Start", "Sector 1", "Sector 2", "Finish"), places, official)]
    checkpoints += [
        {"label": f"Turn {c['n']}", "s": c["s"], "gap": round(float(np.interp(c["s"], grid, gap)), 2),
         "source": "position"} for c in turns]
    checkpoints.sort(key=lambda c: c["s"])

    track_s = np.linspace(0, length, 501)
    track_x, track_y = xy(track_s)
    data = {
        "meta": {
            "event": f"{session.event['EventName']} {session.event.year}",
            "lap": LAP, "total_laps": int(session.total_laps),
            "track_length_m": round(length, 1),
            "position_error_m": {"typical": round(float(np.sqrt((others**2).mean())), 1),
                                 "worst_lap58": round(float(np.abs(last).max()), 1)}},
        "track": {"x": rounded(track_x, 1), "y": rounded(track_y, 1), "s": rounded(track_s, 1)},
        "corners": turns,
        "drivers": drivers,
        "traces": {"s": rounded(grid, 1),
                   **{n: rounded(np.interp(when[n], cars[n]["car_t"], cars[n]["speed"]), 1)
                      for n in DRIVERS},
                   "gap": rounded(gap, 3)},
        "checkpoints": checkpoints,
    }
    return data, others, last


def main():
    data, others, last = build(*load_session())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    size = np.abs(others)
    print(f"{OUT}  ({OUT.stat().st_size / 1e3:.0f} kB)")
    print(f"Error at timing lines, {len(others)} other clean laps (m): median {np.median(size):.2f}, "
          f"rms {np.sqrt((others**2).mean()):.2f}, 95% {np.percentile(size, 95):.2f}, max {size.max():.2f}")
    for name, e in zip(DRIVERS, last):
        print(f"Lap {LAP} {name} error at start, S1, S2, finish (m):", e.round(2))
    s, gap = data["traces"]["s"], data["traces"]["gap"]
    for c in data["checkpoints"]:
        print(f"{c['label']:9} s={c['s']:6.0f}  {c['source']:8} {c['gap']:+.3f}  "
              f"positions {np.interp(c['s'], s, gap):+.3f}")


if __name__ == "__main__":
    main()
