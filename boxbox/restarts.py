"""When a safety car ends, how often does the car behind get past?

Each row is two cars nose to tail at a restart. We ask whether the one behind is in
front after 1 to 5 laps of racing. The model sees only three things: the tyre pace
advantage (from tyres.py), the car and driver pace advantage in that race, and how
many laps have been run.

Car pace is judged only on laps driven before the restart. An earlier version used the
whole race, which let the model peek at the laps it was trying to predict.
"""
from functools import lru_cache

import duckdb
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.special import expit

from . import tyres
from .build import DB, DRY, FOLLOW_LAPS

FEATURES = ("tyre_adv", "car_adv", "log_laps")
MIN_LAPS = 10  # clean laps a car needs before a restart for its pace to be judged


@lru_cache
def _read(db):
    with duckdb.connect(str(db), read_only=True) as con:
        return con.execute("SELECT s.* FROM restarts s JOIN races USING (race_id) WHERE NOT wet").df()


def pace_so_far(laps, coef, level, restarts):
    """Each car's pace before each restart: its laps against the field's, with tyres taken out."""
    d = laps[["race_id", "driver", "lap"]].copy()
    d["left"] = laps["pct"].to_numpy() - tyres.tyre_columns(laps["compound"], laps["tyre_age"]) @ coef
    own = level.rename("own").rename_axis(["race_id", "driver"]).reset_index()
    d = d.merge(own, on=["race_id", "driver"])
    d["left"] -= (d["left"] - d["own"]).groupby([d["race_id"], d["lap"]]).transform("mean")  # fuel, track and weather on that lap
    by_race, out = dict(tuple(d.groupby("race_id"))), {}
    for race, lap in restarts[["race_id", "restart_lap"]].drop_duplicates().itertuples(index=False):
        if race in by_race:
            g = by_race[race]
            g = g[g["lap"] < lap].groupby("driver")["left"].agg(["mean", "size"])
            out.update({(race, lap, k): v["mean"] for k, v in g.iterrows() if v["size"] >= MIN_LAPS})
    return out


def dry_pairs(db=DB):
    """Every pair on known dry tyres, whether or not the cars' pace can be judged."""
    r = _read(db)
    return r[r["ahead_compound"].isin(DRY) & r["behind_compound"].isin(DRY)].dropna(subset=["ahead_age", "behind_age"])


def load_pairs(laps, coef, level, db=DB):
    """Restart pairs in long form: one row per pair and lap after the restart."""
    r = dry_pairs(db)
    r["tyre_adv"] = tyres.pace(coef, r["ahead_compound"], r["ahead_age"]) - tyres.pace(coef, r["behind_compound"], r["behind_age"])
    so_far = pace_so_far(laps, coef, level, r)
    r["car_adv"] = [so_far.get((a, n, b), np.nan) - so_far.get((a, n, c), np.nan) for a, n, b, c in zip(r["race_id"], r["restart_lap"], r["ahead"], r["behind"])]
    r = r.dropna(subset=["car_adv"]).drop(columns="passed").reset_index(drop=True)
    r["pair"] = r.index
    long = r.melt(id_vars=["pair", "race_id", "restart_lap", "position", "ahead", "behind", "tyre_adv", "car_adv", "ahead_age", "behind_age"],
                  value_vars=[f"passed_{k}" for k in range(1, FOLLOW_LAPS + 1)], var_name="k", value_name="passed").dropna(subset=["passed"])
    long["k"] = long["k"].str[-1].astype(int)
    long["log_laps"] = np.log(long["k"])
    long["passed"] = long["passed"].astype(float)
    return r, long


def fit(d, ridge=1.0):
    X, y = np.column_stack([np.ones(len(d)), d[list(FEATURES)]]), d["passed"].to_numpy()

    def loss(b):
        z = X @ b
        p = expit(z)
        return np.sum(np.logaddexp(0, z) - y * z) + ridge / 2 * b[1:] @ b[1:], X.T @ (p - y) + ridge * np.r_[0, b[1:]]
    return minimize(loss, np.zeros(X.shape[1]), jac=True, method="BFGS").x


def chance(b, tyre_adv, car_adv, laps):
    return expit(b[0] + b[1] * np.asarray(tyre_adv) + b[2] * np.asarray(car_adv) + b[3] * np.log(np.asarray(laps)))


def backtest(d, folds=8, seed=1):
    """Score on races the model never saw, against the plain pass rate for that lap count."""
    races = d["race_id"].unique()
    fold = d["race_id"].map(pd.Series(np.random.default_rng(seed).permutation(len(races)) % folds, index=races))
    model, base = np.zeros(len(d)), np.zeros(len(d))
    for k in range(folds):
        tr, te = d[fold != k], (fold == k).to_numpy()
        model[te] = chance(fit(tr), d.loc[te, "tyre_adv"], d.loc[te, "car_adv"], d.loc[te, "k"])
        base[te] = d.loc[te, "k"].map(tr.groupby("k")["passed"].mean())
    y = d["passed"].to_numpy()
    ll = lambda p: round(float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))), 4)
    bins = pd.qcut(model, 5, duplicates="drop")
    calib = pd.DataFrame({"p": model, "y": y}).groupby(bins, observed=True).agg(predicted=("p", "mean"), actual=("y", "mean"), n=("y", "size"))
    return {"pairs": int(d["pair"].nunique()), "races": len(races), "log_loss_base": ll(base), "log_loss_model": ll(model),
            "brier_base": round(float(np.mean((base - y) ** 2)), 4), "brier_model": round(float(np.mean((model - y) ** 2)), 4)}, calib


if __name__ == "__main__":
    laps = tyres.load_laps()
    coef, level, _ = tyres.fit(laps)
    r, d = load_pairs(laps, coef, level)
    print(len(r), "pairs,", r["race_id"].nunique(), "races")
    r["age_gap"] = pd.cut(r["ahead_age"] - r["behind_age"], [-99, -10, -3, 3, 10, 20, 99])
    print(r.groupby("age_gap", observed=True).agg(n=("passed_1", "size"), lap1=("passed_1", "mean"), lap3=("passed_3", "mean"), lap5=("passed_5", "mean")).round(3))
    print("coefficients", dict(zip(("base",) + FEATURES, fit(d).round(3))))
    score, calib = backtest(d)
    print(score); print(calib.round(3))
