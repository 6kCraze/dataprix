"""The models are checked on made-up data with known answers, then on basic logic."""
import numpy as np
import pandas as pd
import pytest

from dataprix import decision, restarts, tyres


def fake_season(races=12, cars=14, laps=50, seed=0):
    """Races where we choose the true tyre effect, plus fuel, driver pace and noise."""
    rng, rows = np.random.default_rng(seed), []
    for r in range(races):
        for c in range(cars):
            stop, skill = rng.integers(12, 38), rng.normal(0, 0.5)
            first, second = rng.choice(["SOFT", "MEDIUM", "HARD"], 2)
            for lap in range(2, laps + 1):
                comp, age = (first, lap) if lap <= stop else (second, lap - stop)
                wear = {"SOFT": -0.5 + 0.08 * age, "MEDIUM": -0.2 + 0.05 * age, "HARD": 0.03 * age}[comp]
                rows.append((f"r{r}", f"d{c}", lap, comp, float(age), int(lap > stop), skill + wear - 0.06 * lap + rng.normal(0, 0.15)))
    return pd.DataFrame(rows, columns=["race_id", "driver", "lap", "compound", "tyre_age", "stint", "pct"])


def test_tyre_model_recovers_the_truth_despite_fuel():
    coef, _, noise = tyres.fit(fake_season())
    wear = lambda c, a, b: (tyres.pace(coef, c, b) - tyres.pace(coef, c, a))[0]
    assert wear("SOFT", 2, 20) == pytest.approx(0.08 * 18, abs=0.12)
    assert wear("HARD", 2, 30) == pytest.approx(0.03 * 28, abs=0.12)
    assert (tyres.pace(coef, "HARD", 10) - tyres.pace(coef, "SOFT", 10))[0] == pytest.approx(0.3 - 0.8 + 0.5, abs=0.1)
    assert noise == pytest.approx(0.15, abs=0.03)


def test_weights_match_repeating_the_race():
    df = fake_season(races=5)
    twice = pd.concat([df, df[df["race_id"] == "r0"].assign(race_id="copy")], ignore_index=True)
    a = tyres.fit(twice, rounds=1)[0]
    b = tyres.fit(df, rounds=1, weights=np.where(df["race_id"] == "r0", 2.0, 1.0))[0]
    assert a == pytest.approx(b, abs=1e-3)


def test_restart_model_recovers_known_odds():
    rng = np.random.default_rng(1)
    d = pd.DataFrame({"tyre_adv": rng.normal(0, 1, 6000), "car_adv": rng.normal(0, 0.5, 6000), "k": rng.integers(1, 6, 6000)})
    d["log_laps"] = np.log(d["k"])
    truth = np.array([-2.0, 1.5, 2.0, 0.5])
    d["passed"] = (rng.random(6000) < restarts.chance(truth, d["tyre_adv"], d["car_adv"], d["k"])).astype(float)
    assert restarts.fit(d) == pytest.approx(truth, abs=0.25)


@pytest.fixture(scope="module")
def model():
    return decision.Evidence().models()


def test_odds_are_probabilities_and_follow_common_sense(model):
    t, keep = decision.odds(model)
    p = t.iloc[:, 2:].to_numpy()
    assert ((p >= 0) & (p <= 1)).all() and 0 < keep < 1
    assert t["stay_ver_pits"].is_monotonic_increasing  # fewer racing laps, safer leader
    assert t.loc[t["racing_laps"] == 0, "stay_ver_pits"].item() == 1  # no racing, no overtaking
    assert t.loc[t["racing_laps"] == 0, "pit_ver_stays"].item() == pytest.approx(keep)


def test_abu_dhabi_does_not_teach_the_model_its_own_answer():
    ev = decision.Evidence()
    assert decision.RACE not in set(ev.sc["race_id"]) | set(ev.kept["race_id"])
    assert ev.laps.loc[ev.laps["race_id"] == decision.RACE, "lap"].max() < decision.SC_LAP


def test_safety_cars_cut_short_still_count():
    """Two of four resumed after 3 laps, one was red-flagged after 1 and one ran to the finish at 4."""
    sc = pd.DataFrame({"laps": [3, 3, 1, 4], "resumed": [True, True, False, False]})
    odds = decision.length_odds(sc)
    assert odds.sum() == pytest.approx(1)
    assert odds[2] == pytest.approx(2 / 3) and odds[5] == pytest.approx(1 / 3)


def test_no_peeking_after_the_restart():
    """Changing what happens after a restart must not change how fast the cars were judged to be."""
    laps = fake_season(races=1)
    coef, level, _ = tyres.fit(laps)
    r = pd.DataFrame({"race_id": ["r0"], "restart_lap": [25]})
    changed = laps.assign(pct=laps["pct"] + np.where((laps["lap"] >= 25) & (laps["driver"] == "d3"), 3.0, 0.0))
    a, b = (restarts.pace_so_far(x, coef, level, r) for x in (laps, changed))
    assert a == pytest.approx(b)


def test_cars_that_had_just_stopped_are_left_out():
    """A car behind that pitted on the lap before looks close but is really about 20 s further back."""
    import duckdb
    with duckdb.connect(str(decision.DB), read_only=True) as con:
        kept = decision.kept_place(con)
        close = kept[kept["gap"].between(8, 16)]
    assert len(kept) > 300 and close["kept"].mean() < 0.5
