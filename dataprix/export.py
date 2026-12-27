"""Run every model, test it, and write public/data/model.json for the website.

Run:  python -m dataprix.export        (about a minute or two; uses several cores)
"""
import json
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_v, "1")  # each worker process gets one core

from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

from . import decision, restarts, tyres
from .build import DB, DRY

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "model.json"
REFITS = 200
_ev = None


def _start():
    global _ev
    _ev = decision.Evidence()


def _refit(seed):
    return _ev.models(np.random.default_rng(seed))


def refits(n=REFITS):
    with ProcessPoolExecutor(max(1, min(4, (os.cpu_count() or 2) - 2)), initializer=_start) as pool:
        return list(pool.map(_refit, range(1000, 1000 + n), chunksize=5))


def what_ifs(m):
    """How the answer moves if one input is wrong."""
    def show(label, **change):
        h = decision.headline({**m, **change})
        return {"label": label, "stay": h["stay"], "pit": h["pit"]}
    return [
        show("Our best estimate"),
        show("If the two cars were equally fast", car=0.0),
        show("If Hamilton surely kept the lead after stopping", kept=np.array([50.0, 0.0])),
        show("If Hamilton surely lost the lead by stopping", kept=np.array([-50.0, 0.0])),
        show("If racing was sure to resume with 3 laps left", sc=decision.exactly(3)),
        show("If racing was sure to resume with 1 lap left", sc=decision.exactly(5)),
        show("If the race was sure to end behind the safety car", sc=decision.exactly(6)),
    ]


def by_freshness():
    """How often the car behind gets past, by how its tyres compare."""
    p = restarts.dry_pairs()
    cut = pd.cut(p["ahead_age"] - p["behind_age"], [-99, -10, -3, 3, 10, 99],
                 labels=["10+ laps older", "3 to 10 older", "about the same", "3 to 10 fresher", "10+ laps fresher"], right=False)
    t = p.groupby(cut, observed=True).agg(n=("passed_1", "size"), after_1=("passed_1", "mean"), after_3=("passed_3", "mean"),
                                          after_5=("passed_5", "mean"), n_5=("passed_5", "count"))
    return t.reset_index(names="behind_car").to_dict("records")


def main():
    ev = decision.Evidence()
    m, boots = ev.models(), refits()
    table, better = decision.summarise(m, boots)
    by_length, _ = decision.odds(m)

    laps = tyres.load_laps()
    coef, level, noise = tyres.fit(laps)
    s, tyre_score = tyres.backtest(laps)
    s["bin"] = pd.qcut(s["model"].astype(float), 5)
    tyre_bins = s.groupby("bin", observed=True).agg(predicted=("model", "mean"), actual=("gain", "mean"), n=("gain", "size"))

    _, d = restarts.load_pairs(laps, coef, level)
    restart_score, calib = restarts.backtest(d)
    ages = np.arange(1, 41)
    curves = {}
    for c in DRY:
        b = np.array([tyres.pace(x["tyre"], [c] * 40, ages) for x in boots])
        curves[c] = {"mid": tyres.pace(m["tyre"], [c] * 40, ages), "low": np.quantile(b, 0.05, 0), "high": np.quantile(b, 0.95, 0),
                     "laps_seen": int((laps["compound"] == c).sum()),
                     "last_age": int(min(40, laps.loc[laps["compound"] == c, "tyre_age"].quantile(0.99)))}  # beyond this there is little data
    with duckdb.connect(str(DB), read_only=True) as con:
        count = con.execute("SELECT (SELECT count(*) FROM races), (SELECT count(*) FROM laps), (SELECT min(year) FROM races), (SELECT max(year) FROM races), (SELECT count(*) FROM pit_stops)").fetchone()
    gaps = pd.cut(ev.kept["gap"], [0, 4, 8, 12, 16, 20, 25])
    kept = ev.kept.groupby(gaps, observed=True).agg(n=("kept", "size"), kept=("kept", "mean"))

    data = {
        "meta": dict(zip(("races", "laps", "first_year", "last_year", "pit_stops"), count), refits=len(boots), interval="90%"),
        "answer": {"table": table.to_dict("index"), "pit_better_share": better, "by_safety_car_length": by_length.to_dict("records"),
                   "what_ifs": what_ifs(m)},
        "setup": {"sc_lap": decision.SC_LAP, "last_lap": decision.LAST, "lead": decision.LEAD, "ham_age": decision.HAM_AGE,
                  "ver_age": decision.VER_AGE, "fresh_age": decision.FRESH_AGE},
        "tyres": {"knots": tyres.KNOTS, "cap": tyres.CAP, "coef": m["tyre"], "curves": curves, "backtest": tyre_score,
                  "groups": tyre_bins.to_dict("records"), "noise_pct": noise},
        "restarts": {"coef": m["restart"], "backtest": restart_score, "calibration": calib.to_dict("records"),
                     "by_freshness": by_freshness()},
        "safety_cars": {"n": len(ev.sc), "resumed": int(ev.sc["resumed"].sum()), "odds": m["sc"]},
        "kept_place": {"coef": m["kept"], "n": len(ev.kept), "groups": [{"gap": f"{k.left:g} to {k.right:g} s", **v} for k, v in kept.to_dict("index").items()]},
        "car": m["car"],
        "boots": [{"tyre": b["tyre"], "restart": b["restart"], "kept": b["kept"], "car": b["car"]} for b in boots[:100]],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, default=plain, separators=(",", ":"), allow_nan=False))
    return data, table


def plain(x):
    if isinstance(x, np.ndarray):
        return [round(float(v), 5) for v in x]
    if isinstance(x, np.generic):
        return x.item()
    if x is pd.NA:
        return None
    raise TypeError(type(x))


if __name__ == "__main__":
    data, table = main()
    print(data["meta"]); print(table.round(3)); print("pitting better in", data["answer"]["pit_better_share"])
    for k in ("tyres", "restarts"):
        print(k, data[k]["backtest"])
    print(pd.DataFrame(data["answer"]["what_ifs"]).round(3).to_string(index=False))
    print(pd.DataFrame(data["restarts"]["by_freshness"]).round(3).to_string(index=False))
    print(OUT, f"{OUT.stat().st_size / 1000:.0f} kB")
