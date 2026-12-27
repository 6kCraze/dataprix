"""Compare our lap times with an independent source (Jolpica) for a few races.

Run:  python -m dataprix.crosscheck 2021-22 2024-16
"""
import json
import sys

import duckdb
import pandas as pd

from .build import DB, RAW
from .fetch import JOLPICA, get_json, save


def official_laps(race_id):
    year, rnd = race_id.split("-")
    path = RAW / "jolpica" / f"laps_{race_id}.json"
    if not path.exists():
        rows, offset = [], 0
        while True:
            d = get_json(f"{JOLPICA}/{year}/{int(rnd)}/laps.json?limit=100&offset={offset}", 1.0)["MRData"]
            for race in d["RaceTable"]["Races"]:
                for lap in race["Laps"]:
                    rows += [(t["driverId"], int(lap["number"]), t["time"], int(t["position"])) for t in lap["Timings"]]
            offset += 100
            if offset >= int(d["total"]):
                break
        save(path, rows)
    ids = {x["Driver"]["driverId"]: x["Driver"].get("code")
           for r in json.loads((RAW / "jolpica" / f"results_{year}.json").read_text())
           if int(r["round"]) == int(rnd) for x in r["Results"]}
    df = pd.DataFrame(json.loads(path.read_text()), columns=["id", "lap", "time", "position"])
    df["driver"] = df["id"].map(ids)
    df["official"] = [sum(float(p) * 60**i for i, p in enumerate(reversed(t.split(":")))) for t in df["time"]]
    return df


def compare(race_id):
    with duckdb.connect(str(DB), read_only=True) as con:
        ours = con.execute("SELECT driver, lap, lap_time, position AS our_position FROM laps WHERE race_id = ?", [race_id]).df()
    m = official_laps(race_id).merge(ours, on=["driver", "lap"], how="outer", indicator=True)
    both = m[(m["_merge"] == "both") & m["lap_time"].notna() & (m["lap"] > 1)]
    err = (both["lap_time"] - both["official"]).abs()
    return {"race": race_id, "laps": len(both), "only_official": int((m["_merge"] == "left_only").sum()),
            "only_ours": int((m["_merge"] == "right_only").sum()), "identical": float((err < 0.0015).mean()),
            "worst_s": float(err.max()), "same_position": float((both["position"] == both["our_position"]).mean())}


if __name__ == "__main__":
    print(pd.DataFrame([compare(r) for r in sys.argv[1:]]).round(4).to_string(index=False))
