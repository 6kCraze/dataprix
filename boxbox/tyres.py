"""How much is a fresh tyre worth?

Cars are compared with each other on the same lap of the same race. Fuel load, track
grip and weather are then the same for everyone and cancel out. What is left is the
driver and car (one level per driver per race) and the tyre (compound and age).

An earlier version modelled fuel as a trend over the race. It lost to a simple average
on unseen races, because fuel and tyre age both change by one every lap.

Lap times are in percent of the race's median lap, so Monaco and Monza can be compared.
"""
import duckdb
import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix

from .build import DB, DRY

KNOTS = (0, 5, 15, 25)  # tyre-age slope may change at these ages
CAP = 45  # ages beyond this are rare; treat them as this old
WINDOW = 5  # laps before and after a stop used in the back-test


def load_laps(db=DB):
    """Clean laps, minus very slow ones (damage, mistakes, being lapped)."""
    with duckdb.connect(str(db), read_only=True) as con:
        return con.execute("""
            WITH c AS (
              SELECT race_id, driver, lap, compound, tyre_age, stint,
                     100 * (lap_time / median(lap_time) OVER (PARTITION BY race_id) - 1) AS pct
              FROM laps WHERE is_clean)
            SELECT * FROM c WHERE pct BETWEEN -6 AND 6 ORDER BY race_id, driver, lap""").df()


def tyre_columns(compound, age):
    """One column per compound for its base pace (hard = 0) and per compound and knot for wear."""
    compound, age = np.asarray(compound), np.minimum(np.asarray(age, float), CAP)
    cols = [(compound == c).astype(float) for c in ("SOFT", "MEDIUM")]
    for c in DRY:
        cols += [np.where(compound == c, np.maximum(age - k, 0), 0.0) for k in KNOTS]
    return np.column_stack(cols)


def remove_levels(A, groups, w, tol=1e-6, tries=200):
    """Subtract each group's average for several groupings at once, repeating until settled."""
    A = A.copy()
    rows = np.arange(len(A))
    members = [csr_matrix((np.ones(len(A)), (g, rows))) for g in groups]
    counts = [np.maximum(m @ w, 1e-9)[:, None] for m in members]
    for _ in range(tries):
        moved = 0.0
        for g, m, n in zip(groups, members, counts):
            mean = (m @ (A * w[:, None])) / n
            A -= mean[g]
            moved = max(moved, np.abs(mean).max())
        if moved < tol:
            break
    return A


def fit(df, rounds=2, weights=None):
    """`weights` counts a race more than once when resampling. Returns tyre coefficients, each driver's pace in each race, and the leftover noise."""
    X, y = tyre_columns(df["compound"], df["tyre_age"]), df["pct"].to_numpy()
    who = pd.factorize(df["race_id"] + df["driver"])[0]
    lap = pd.factorize(df["race_id"] + "/" + df["lap"].astype(str))[0]
    base = np.ones(len(df)) if weights is None else np.asarray(weights, float)
    w = base
    for _ in range(rounds):
        A = remove_levels(np.column_stack([y, X]), (who, lap), w, tol=1e-4)
        root = np.sqrt(w)[:, None]
        coef = np.linalg.lstsq(A[:, 1:] * root, A[:, 0] * root[:, 0], rcond=None)[0]
        resid = A[:, 0] - A[:, 1:] @ coef
        limit = 4 * 1.4826 * np.median(np.abs(resid[w > 0]))
        used, w = w, base * (np.abs(resid) < limit)
    # driver level: what remains after the tyre and the lap are taken out
    left = (y - X @ coef)[:, None]
    lap_only = left - resid[:, None]
    level = pd.Series(remove_levels(lap_only, (lap,), used)[:, 0]).groupby([df["race_id"].to_numpy(), df["driver"].to_numpy()]).mean()
    return coef, level, float(np.std(resid[used > 0]))


def pace(coef, compound, age):
    """Predicted lap time effect in percent, relative to a brand new hard tyre. Lower is faster."""
    return tyre_columns(np.atleast_1d(compound), np.atleast_1d(age)) @ coef


def stops(df):
    """Real pit stops as small experiments: how much did the car that stopped gain on
    the cars that did not, comparing the laps just before with the laps just after?"""
    rows = []
    for race, r in df.groupby("race_id"):
        cars = {d: g.set_index("lap") for d, g in r.groupby("driver")}
        for driver, g in cars.items():
            change = g["stint"].to_numpy()[1:] != g["stint"].to_numpy()[:-1]
            for i in np.flatnonzero(change):
                a_end, b_start = g.index[i], g.index[i + 1]
                if b_start - a_end > 5:
                    continue
                before, after = range(a_end - WINDOW + 1, a_end + 1), range(b_start, b_start + WINDOW)
                me = [g[g.index.isin(x)] for x in (before, after)]
                if min(map(len, me)) < 4:
                    continue
                others = []
                for d, o in cars.items():
                    oo = [o[o.index.isin(x)] for x in (before, after)]
                    if d != driver and min(map(len, oo)) >= 4 and oo[0]["stint"].iloc[0] == oo[1]["stint"].iloc[-1]:
                        others.append(oo)
                if len(others) < 2:
                    continue
                rows.append({"race_id": race, "driver": driver, "lap": int(a_end), "me": me, "others": others,
                             "old": me[0]["compound"].iloc[0], "new": me[1]["compound"].iloc[0],
                             "gain": did(me, others, lambda x: x["pct"].median())})
    return pd.DataFrame(rows)


def did(me, others, value):
    """Difference in differences: my improvement minus the others' typical improvement."""
    return (value(me[0]) - value(me[1])) - np.median([value(a) - value(b) for a, b in others])


def backtest(df, folds=8, seed=1):
    """Predict what each stop gained, in races the model never saw.

    Baselines: no gain at all, and the average gain in the training races."""
    races = df["race_id"].unique()
    fold = pd.Series(np.random.default_rng(seed).permutation(len(races)) % folds, index=races)
    s = stops(df)
    s["fold"] = s["race_id"].map(fold)
    for k in range(folds):
        coef = fit(df[df["race_id"].map(fold) != k])[0]
        m = s["fold"] == k
        s.loc[m, "model"] = [did(a, b, lambda x: pace(coef, x["compound"], x["tyre_age"]).mean())
                             for a, b in zip(s.loc[m, "me"], s.loc[m, "others"])]
        s.loc[m, "average"] = s.loc[~m, "gain"].mean()
    s = s.drop(columns=["me", "others"])
    err = lambda c: round(float((s["gain"] - c).abs().mean()), 3)
    slope, base = np.polyfit(s["model"].astype(float), s["gain"], 1)
    return s, {"stops": len(s), "races": int(s["race_id"].nunique()), "mean_gain": round(float(s["gain"].mean()), 3),
               "mae_no_gain": err(0), "mae_average": err(s["average"]), "mae_model": err(s["model"]),
               "corr": round(float(s[["gain", "model"]].astype(float).corr().iloc[0, 1]), 3),
               "bias": round(float((s["model"] - s["gain"]).mean()), 3), "calibration_slope": round(float(slope), 3)}


if __name__ == "__main__":
    df = load_laps()
    coef, level, noise = fit(df)
    print(len(df), "laps", df["race_id"].nunique(), "races; noise %.2f%%" % noise)
    ages = [1, 5, 10, 15, 20, 30, 40]
    print(pd.DataFrame({c: pace(coef, [c] * 7, ages) for c in DRY}, index=ages).round(2).T)
    print("old hards (45) minus used softs (8): %.2f%%" % (pace(coef, "HARD", 45) - pace(coef, "SOFT", 8))[0])
    print(backtest(df)[1])
