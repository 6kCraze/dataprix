"""Download raw race data once and keep it on disk.

Three free, login-free sources:
  FastF1   2021-2022  laps, tyres, race control (from FastF1's own mirror)
  OpenF1   2023-2026  laps, tyres, pit stops, race control
  Jolpica  2021-2026  official results and grid positions

Every response is saved before use, so re-running only fetches what is missing.
Run one source at a time:  python -m dataprix.fetch openf1
"""
import json
import logging
import sys
import time
from pathlib import Path

import requests

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
CACHE = RAW.parent / "fastf1"
OPENF1 = "https://api.openf1.org/v1"
JOLPICA = "https://api.jolpi.ca/ergast/f1"
OPENF1_TABLES = ("laps", "stints", "pit", "race_control", "drivers", "weather")


def get_json(url, pause, tries=6):
    """GET with a polite pause and back-off. A 404 from OpenF1 means 'no rows'."""
    for attempt in range(tries):
        time.sleep(pause)
        try:
            r = requests.get(url, timeout=60)
        except requests.RequestException:
            time.sleep(5 * (attempt + 1))
            continue
        if r.status_code == 404:
            return []
        if r.ok:
            return r.json()
        time.sleep(float(r.headers.get("Retry-After", 10 * (attempt + 1))))
    raise RuntimeError(f"gave up on {url}")


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(data))
    tmp.rename(path)


def fetch_openf1(years=range(2023, 2027)):
    for year in years:
        index = RAW / "openf1" / f"sessions_{year}.json"
        if not index.exists():
            save(index, get_json(f"{OPENF1}/sessions?year={year}&session_name=Race", 2.1))
        for s in json.loads(index.read_text()):
            for table in OPENF1_TABLES:
                path = RAW / "openf1" / str(s["session_key"]) / f"{table}.json"
                if not path.exists():
                    save(path, get_json(f"{OPENF1}/{table}?session_key={s['session_key']}", 2.1))
            print(year, s["circuit_short_name"], "ok", flush=True)


def fetch_fastf1(years=(2021, 2022)):
    import fastf1

    CACHE.mkdir(parents=True, exist_ok=True)
    fastf1.Cache.configure(cache_dir=str(CACHE))
    fastf1.set_log_level(logging.CRITICAL)
    for year in years:
        for rnd in fastf1.get_event_schedule(year, include_testing=False)["RoundNumber"]:
            out = RAW / "fastf1" / f"{year}-{int(rnd):02d}"
            if (out / "done").exists():
                continue
            s = fastf1.get_session(year, int(rnd), "R")
            s.load(telemetry=False, weather=True, messages=True)
            out.mkdir(parents=True, exist_ok=True)
            s.laps.to_parquet(out / "laps.parquet")
            s.race_control_messages.to_parquet(out / "race_control.parquet")
            s.weather_data.to_parquet(out / "weather.parquet")
            s.results.astype(str).to_parquet(out / "drivers.parquet")
            s.track_status.to_parquet(out / "track_status.parquet")
            (out / "done").touch()
            print(year, s.event.EventName, len(s.laps), flush=True)


def fetch_jolpica(years=range(2021, 2027)):
    for year in years:
        path = RAW / "jolpica" / f"results_{year}.json"
        if path.exists():
            continue
        rows, offset = [], 0
        while True:
            d = get_json(f"{JOLPICA}/{year}/results.json?limit=100&offset={offset}", 1.0)["MRData"]
            rows += d["RaceTable"]["Races"]
            offset += 100
            if offset >= int(d["total"]):
                break
        save(path, rows)
        print(year, "results", len(rows), flush=True)


if __name__ == "__main__":
    job = {"openf1": fetch_openf1, "fastf1": fetch_fastf1, "jolpica": fetch_jolpica}[sys.argv[1]]
    years = [int(y) for y in sys.argv[2:]]
    job(years) if years else job()
