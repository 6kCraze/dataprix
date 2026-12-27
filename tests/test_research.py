"""The research story and the race explorer must match the contract, the database and the model."""
import json
import re

import duckdb
import pandas as pd
import numpy as np
import pytest

from dataprix import explore, research
from dataprix.build import DB, LONGEST_STOP

STORY = json.loads((research.DATA / "research.json").read_text())
MODEL = json.loads((research.DATA / "model.json").read_text())
INDEX = json.loads((explore.OUT / "index.json").read_text())
SECTIONS = {s["id"]: s for s in STORY["sections"]}
RACES = [r["race_id"] for r in INDEX["races"]]


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect(str(DB), read_only=True)
    c.execute("SET threads = 2")
    yield c
    c.close()


def race_file(race_id):
    return json.loads((explore.OUT / f"{race_id}.json").read_text())


# ---------- research.json ----------

def test_story_has_the_agreed_shape():
    assert {"title", "summary", "updated", "sections"} == set(STORY)
    assert 12 <= len(SECTIONS) == len(STORY["sections"]) <= 15
    for s in STORY["sections"]:
        assert {"id", "title", "question", "body", "takeaway"} <= set(s) <= {"id", "title", "question", "body", "sql", "table", "chart", "takeaway"}
        assert 1 <= len(s["body"]) <= 4 and all(isinstance(p, str) and p for p in s["body"])
        assert s["question"].endswith("?")


@pytest.mark.parametrize("s", [s for s in STORY["sections"] if "table" in s], ids=lambda s: s["id"])
def test_tables_are_complete(s):
    t = s["table"]
    assert set(t) == {"columns", "rows", "total_rows"}
    assert len(t["rows"]) == min(t["total_rows"], 12) > 0
    assert all(len(r) == len(t["columns"]) for r in t["rows"])


@pytest.mark.parametrize("s", [s for s in STORY["sections"] if "chart" in s], ids=lambda s: s["id"])
def test_charts_are_complete(s):
    c = s["chart"]
    assert set(c) == {"type", "x", "series", "y_label", "note"} and c["type"] in {"bar", "line", "scatter", "histogram"}
    n = len(c["x"]["values"])
    for line in c["series"]:
        assert all(len(line[k]) == n for k in ("values", "low", "high") if k in line)
        if "low" in line:
            assert all(a <= v <= b for a, v, b in zip(line["low"], line["values"], line["high"]))


@pytest.mark.parametrize("s", [s for s in STORY["sections"] if "sql" in s], ids=lambda s: s["id"])
def test_the_sql_shown_gives_the_table_shown(s, con):
    assert research.run(con, s["sql"])[1] == s["table"]


def test_no_unfilled_or_broken_text():
    texts = [STORY["title"], STORY["summary"]]
    for s in STORY["sections"]:
        texts += [s["title"], s["question"], s["takeaway"], *s["body"]] + ([s["chart"]["note"], s["chart"]["y_label"]] if "chart" in s else [])
    for t in texts:
        assert not re.search(r"[{}]|\b(nan|None|NaN|inf|TODO|TBD|XX+)\b|-0\.0+\b(?!\d)|  |\.\.|<NA>", t), t


def test_the_decision_agrees_with_the_model():
    t = MODEL["answer"]["table"]
    text = " ".join(SECTIONS["decision"]["body"])
    for key in ("stay", "pit", "one_lap_left"):
        assert research.pct(t[key]["estimate"]) in text
    shown = {r[0]: r[1:] for r in SECTIONS["decision"]["table"]["rows"]}
    assert shown["Stay out"] == [round(100 * t["stay"][k], 1) for k in ("estimate", "low", "high")]
    assert shown["Stop for tyres"] == [round(100 * t["pit"][k], 1) for k in ("estimate", "low", "high")]


def test_the_published_model_can_be_rebuilt_from_its_file():
    """The site's simulator runs on the saved coefficients, so they must give the saved answer."""
    m = {"tyre": np.array(MODEL["tyres"]["coef"]), "restart": np.array(MODEL["restarts"]["coef"]), "kept": np.array(MODEL["kept_place"]["coef"]),
         "sc": np.array(MODEL["safety_cars"]["odds"]), "car": MODEL["car"]}
    h = research.decision.headline(m)
    for key in ("stay", "pit"):
        assert h[key] == pytest.approx(MODEL["answer"]["table"][key]["estimate"], abs=0.001)


def test_statements_written_as_fixed_text_are_still_true():
    """If one of these fails after a rebuild, the wording in research.py needs a new look."""
    col = lambda id, name: [r[SECTIONS[id]["table"]["columns"].index(name)] for r in SECTIONS[id]["table"]["rows"]]
    hard = col("raw-wear", "hard")
    assert hard[-1] < hard[0]  # averages make old tyres look faster
    b = MODEL["tyres"]["backtest"]
    assert b["mae_model"] < b["mae_average"] < b["mae_no_gain"]
    off = sorted(abs(g["predicted"] - g["actual"]) for g in MODEL["restarts"]["calibration"])
    assert off[3] < 0.04 and off[4] < 0.08  # "roughly": four groups close, one further out
    passes = col("restarts", "pct_ahead_after_1_lap")
    assert passes == sorted(passes)
    kept = col("leader-stops", "pct_still_ahead")
    assert kept[3] < 50 < kept[4]
    by = MODEL["answer"]["by_safety_car_length"]
    best = lambda r, who: min(r[f"{who}_ver_pits"], r[f"{who}_ver_stays"])
    assert best(by[0], "pit") > best(by[0], "stay") and best(by[-1], "stay") > best(by[-1], "pit")
    assert MODEL["car"] < 0  # Hamilton was the faster of the two


def test_verdict_words_follow_the_numbers():
    assert research.verdict(0.73, 0.74, -0.2, 0.2) == "close to a coin flip"
    assert "lean towards staying out" in research.verdict(0.77, 0.60, -0.3, 0.1)
    assert "clear edge for stopping" in research.verdict(0.5, 0.8, 0.1, 0.4)


def test_uncapped_pit_cost_matches_the_database_below_the_cap(con):
    raw = con.execute(research.UNCAPPED).df()
    kept = raw.dropna(subset=["pit_loss"])
    assert len(kept) == con.execute("SELECT count(pit_loss) FROM pit_stops").fetchall()[0][0]
    assert (kept["pit_loss"] - kept["raw_cost"]).abs().max() < 1e-6
    assert (raw.loc[raw["pit_loss"].isna(), "raw_cost"].dropna() > LONGEST_STOP).all()


def test_stop_pairs_match_the_decision_model(con):
    """The query on the page and the Python in decision.py must describe the same cases, apart from the ones left out on purpose."""
    ours = con.execute(f"{research.STOP_PAIRS} SELECT * FROM pairs").df()
    theirs = len(research.decision.kept_place(con))
    assert theirs in (len(ours), int((~ours["just_stopped"]).sum()))


# ---------- the race explorer ----------

def test_index_covers_every_race(con):
    assert RACES == [r for (r,) in con.execute("SELECT race_id FROM races ORDER BY race_id").fetchall()]
    keys = {"race_id", "year", "round", "event", "circuit", "country", "date", "wet", "laps", "winner", "safety_cars", "stops", "lead_changes"}
    assert all(set(r) == keys and None not in r.values() for r in INDEX["races"])
    for s in INDEX["seasons"]:
        assert set(s) == {"year", "races", "laps", "overtakes", "safety_cars", "median_pit_loss", "compound_share"}
        assert sum(s["compound_share"].values()) == pytest.approx(1, abs=0.005)
        mine = [r for r in INDEX["races"] if r["year"] == s["year"]]
        assert s["races"] == len(mine) and s["safety_cars"] == sum(r["safety_cars"] for r in mine)


def test_race_files_match_the_database(con):
    laps = dict(tuple(con.execute("SELECT race_id, driver, lap, position, gap_to_leader, compound, pit_in FROM laps").df().groupby("race_id")))
    for race_id in RACES:
        path = explore.OUT / f"{race_id}.json"
        assert path.stat().st_size <= 40_000, race_id
        d, truth = race_file(race_id), laps[race_id]
        n = d["total_laps"]
        assert [x["finish"] for x in d["drivers"]] == sorted(x["finish"] for x in d["drivers"])
        rows, tyres, stops = [], {}, set()
        for x in d["drivers"]:
            assert len(x["position"]) == len(x["gap"]) == n
            rows += [(x["driver"], i + 1, p, g) for i, (p, g) in enumerate(zip(x["position"], x["gap"])) if p is not None]
            last = 0
            for s in x["stints"]:
                assert last < s["from"] <= s["to"] <= n, (race_id, x["driver"])
                last = s["to"]
                tyres.update({(x["driver"], lap): s["compound"] for lap in range(s["from"], s["to"] + 1)})
            stops |= {(x["driver"], s["lap"]) for s in x["stops"]}
        shown = pd.DataFrame(rows, columns=["driver", "lap", "position", "gap"]).set_index(["driver", "lap"]).sort_index()
        real = truth.set_index(["driver", "lap"]).sort_index()
        assert shown.index.equals(real.index), race_id
        assert (shown["position"] == real["position"]).all() and ((shown["gap"].astype(float) - real["gap_to_leader"]).abs() < 0.006).all(), race_id
        known = real["compound"].dropna()
        assert known.empty or (known == pd.Series(tyres).reindex(known.index)).mean() > 0.995, race_id
        assert stops <= set(real.index[real["pit_in"]]), race_id


def test_stops_agree_between_index_and_race_files():
    for r in INDEX["races"][::10]:
        assert r["stops"] == sum(len(x["stops"]) for x in race_file(r["race_id"])["drivers"])


def test_overtakes_are_real_passes(con):
    q = lambda where: con.execute(f"{explore.OVERTAKES} SELECT lap, passer, passed FROM overtakes WHERE {where}").fetchall()
    # Abu Dhabi 2021 had three changes of leader at the line. Two came from pit stops; only the last-lap pass counts.
    assert q("race_id = '2021-22' AND position = 1") == [(58, "VER", "HAM")]
    assert con.execute(f"{explore.OVERTAKES} SELECT count(*) FROM overtakes o JOIN pit_stops p ON p.race_id = o.race_id "
                       "AND p.driver IN (passer, passed) AND abs(p.lap - o.lap) <= 1").fetchall() == [(0,)]


def test_names_and_colours_are_tidy():
    assert explore.tidy_name("Lando NORRIS") == "Lando Norris" and explore.tidy_name("ZHOU Guanyu") == "Zhou Guanyu"
    for race_id in RACES[::15]:
        for x in race_file(race_id)["drivers"]:
            assert re.fullmatch(r"#[0-9a-fA-F]{6}", x["color"]) and not any(w.isupper() and len(w) > 1 for w in x["name"].split())


# ---------- the notebook ----------

def test_notebook_is_executed_and_up_to_date():
    path = research.DATA.parent.parent / "notebooks" / "dataprix.ipynb"
    assert path.stat().st_size < 3_000_000
    raw = path.read_text()
    assert "/Users/" not in raw and "Traceback" not in raw
    cells = json.loads(raw)["cells"]
    code = [c for c in cells if c["cell_type"] == "code"]
    assert [c["execution_count"] for c in code] == list(range(1, len(code) + 1))
    assert not any(o["output_type"] == "error" or o.get("name") == "stderr" for c in code for o in c["outputs"])
    shown = "\n".join("".join(o["data"].get("text/markdown", "")) for c in code for o in c["outputs"] if "data" in o)
    source = "\n".join("".join(c["source"]) for c in code)
    for s in STORY["sections"]:
        assert all(p in shown for p in [*s["body"], s["takeaway"]]), f"run the notebook again: {s['id']}"
        assert s.get("sql", "") in source, f"the notebook shows an older query: {s['id']}"
