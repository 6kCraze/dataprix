"""Should Hamilton have pitted?

The choice, as it stood on lap 53 of 58: the safety car is out, Hamilton leads
Verstappen by 11.9 s, and he reaches the pit entry first. Whatever he does,
Verstappen can do the opposite. Nobody knows how long the safety car will stay.

Everything is learned from other races. Abu Dhabi 2021 is left out of the restart odds,
the safety car lengths and the pit stop odds, and only its laps before the safety car
are used to judge the two cars' pace.

The question answered is who finishes ahead of whom. That decided the title, because
the two were level on points.
"""
import duckdb
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.special import expit

from . import restarts, tyres
from .build import DB

RACE, SC_LAP, LAST = "2021-22", 53, 58
HAM_AGE, VER_AGE, FRESH_AGE = 40, 17, 3  # laps on each tyre at the end of lap 53 (both on hards; the softs were used)
LEAD = 11.909  # s, at the end of lap 52


def safety_cars(con):
    """Every dry-race safety car except those covering the start: its length in laps, and whether
    racing resumed. Some never got that far: a red flag stopped the race, or it ended first."""
    return con.execute(f"""
        SELECT n.race_id, n.end_lap - n.start_lap + 1 AS laps,
               n.end_lap < total_laps AND NOT EXISTS (
                   SELECT 1 FROM neutral r WHERE r.race_id = n.race_id AND r.kind = 'RED'
                   AND r.start_lap BETWEEN n.start_lap AND n.end_lap + 1 AND r.start_s > n.start_s) AS resumed
        FROM neutral n JOIN races USING (race_id)
        WHERE n.kind = 'SC' AND NOT wet AND n.start_lap > 1 AND n.race_id <> '{RACE}'""").df()


def length_odds(sc):
    """Chance that racing resumes after 1, 2, 3, 4 or 5 laps, and that it takes 6 or more.

    A safety car cut short tells us only that it would have lasted at least that long, so each lap's
    chance is worked out among those still out (the Kaplan-Meier method)."""
    laps, resumed, still_out, odds = sc["laps"].to_numpy(), sc["resumed"].to_numpy(bool), 1.0, []
    for n in range(1, 6):
        h = np.sum((laps == n) & resumed) / max(np.sum(laps >= n), 1)
        odds.append(still_out * h)
        still_out *= 1 - h
    return np.array([*odds, still_out])


def exactly(n):
    """Length odds for a safety car known to last n laps."""
    return np.eye(6)[n - 1]


def kept_place(con):
    """Car A stops under a safety car, car B behind it does not. Is A still ahead at the restart?

    B must not have entered the pits on the lap before either: its stop would not show in the gap yet,
    so it would look about 20 s closer than it really was."""
    laps = con.execute("SELECT * FROM laps JOIN races USING (race_id) WHERE NOT wet").df()
    sc = con.execute(f"SELECT * FROM neutral WHERE kind = 'SC' AND start_lap > 1 AND race_id <> '{RACE}'").df()
    by_race, rows = dict(tuple(laps.groupby("race_id"))), []
    for p in sc.itertuples():
        if p.race_id not in by_race:
            continue
        r = by_race[p.race_id]
        before = r[r["lap"] == p.start_lap - 1].sort_values("position")
        end = r[r["lap"] == p.end_lap].set_index("driver")["end_s"]
        stops = r[r["lap"].between(p.start_lap, p.end_lap) & r["pit_in"]].groupby("driver")["lap"].agg(["min", "count"])
        before = before[~before["pit_in"]]
        for a in before.itertuples():
            if a.driver not in stops.index or a.driver not in end.index or stops.at[a.driver, "count"] > 1 or stops.at[a.driver, "min"] > p.start_lap + 1:
                continue
            for b in before[before["position"] > a.position].itertuples():
                gap = b.end_s - a.end_s
                if gap <= 25 and b.driver not in stops.index and b.driver in end.index:
                    rows.append((p.race_id, gap, float(end[a.driver] < end[b.driver])))
    return pd.DataFrame(rows, columns=["race_id", "gap", "kept"])


def fit_kept(d):
    x, y = d["gap"].to_numpy() - 12, d["kept"].to_numpy()
    f = lambda b: np.sum(np.logaddexp(0, b[0] + b[1] * x) - y * (b[0] + b[1] * x)) + 0.01 * b @ b
    return minimize(f, [0, 0.2]).x


def odds(m):
    """Hamilton's chance of finishing ahead for each call, reply and safety car length."""
    rows = []
    tyre = lambda c, a: tyres.pace(m["tyre"], c, a)[0]
    beat = lambda adv, car, laps: float(restarts.chance(m["restart"], adv, car, laps)) if laps else 0.0
    keep = float(expit(m["kept"][0] + m["kept"][1] * (LEAD - 12)))
    for n in range(1, 7):
        left = max(LAST - (SC_LAP + n - 1), 0)
        # tyre ages on the first racing lap
        ham, ver, soft = tyre("HARD", HAM_AGE + n), tyre("HARD", VER_AGE + n), tyre("SOFT", FRESH_AGE + n)
        car = m["car"]  # Verstappen's pace advantage over Hamilton, percent
        stay_ver_pits = 1 - beat(ham - soft, car, left)
        stay_ver_stays = 1 - beat(ham - ver, car, left)
        both_pit = 1 - beat(0.0, car, left)
        pit_ver_stays = keep * (1 - beat(soft - ver, car, left)) + (1 - keep) * beat(ver - soft, -car, left)
        rows.append((n, left, stay_ver_pits, stay_ver_stays, both_pit, pit_ver_stays))
    return pd.DataFrame(rows, columns=["sc_laps", "racing_laps", "stay_ver_pits", "stay_ver_stays", "pit_ver_pits", "pit_ver_stays"]), keep


def headline(m):
    """Average over how long the safety car might stay, then let Verstappen pick his better reply."""
    t, keep = odds(m)
    avg = {c: float(m["sc"] @ t[c]) for c in t.columns[2:]}
    stay, pit = min(avg["stay_ver_pits"], avg["stay_ver_stays"]), min(avg["pit_ver_pits"], avg["pit_ver_stays"])
    return {**avg, "stay": stay, "pit": pit, "pit_minus_stay": pit - stay, "keep": keep,
            "one_lap_left": float(t.loc[t["racing_laps"] == 1, "stay_ver_pits"].iloc[0])}


class Evidence:
    """All the inputs, held so they can be refitted on resampled races."""

    def __init__(self, db=DB):
        self.laps = tyres.load_laps(db)
        # judge Abu Dhabi pace only on laps before the safety car
        self.laps = self.laps[~((self.laps["race_id"] == RACE) & (self.laps["lap"] >= SC_LAP))].reset_index(drop=True)
        with duckdb.connect(str(db), read_only=True) as con:
            self.sc, self.kept = safety_cars(con), kept_place(con)
        self.db = db

    def models(self, rng=None):
        races = self.laps["race_id"].unique()
        if rng is None:
            laps, count = self.laps, pd.Series(1, index=races)
        else:
            others = races[races != RACE]
            count = pd.Series(rng.choice(others, len(others))).value_counts()
            count[RACE] = 1
            parts = dict(tuple(self.laps.groupby("race_id")))
            laps = pd.concat([parts[r] for r in count.index], ignore_index=True)
        weights = laps["race_id"].map(count).to_numpy(float)
        coef, level, _ = tyres.fit(laps, weights=weights)
        _, d = restarts.load_pairs(laps, coef, level, self.db)
        rep = lambda x: x.loc[x.index.repeat(x["race_id"].map(count).fillna(0).astype(int))]
        d = rep(d[d["race_id"] != RACE])
        return {"tyre": coef, "restart": restarts.fit(d), "kept": fit_kept(rep(self.kept)), "sc": length_odds(rep(self.sc)),
                "car": float(level[(RACE, "HAM")] - level[(RACE, "VER")])}


def run(n=200, seed=3):
    ev = Evidence()
    m = ev.models()
    rng = np.random.default_rng(seed)
    boots = [ev.models(rng) for _ in range(n)]
    return ev, m, boots


def summarise(m, boots):
    h, b = headline(m), pd.DataFrame([headline(x) for x in boots])
    out = pd.DataFrame({"estimate": h, "low": b.quantile(0.05), "high": b.quantile(0.95)})
    return out, float((b["pit_minus_stay"] > 0).mean())


if __name__ == "__main__":
    ev, m, boots = run()
    table, better = summarise(m, boots)
    print("Verstappen pace edge %.2f%% | safety cars %d | pit cases %d" % (m["car"], len(ev.sc), len(ev.kept)))
    print(odds(m)[0].round(3).to_string(index=False))
    print(table.round(3))
    print("share of refits where pitting is better:", better)
