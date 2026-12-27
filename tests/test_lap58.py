"""Checks on the last lap. They read public/data/lap58.json, so run dataprix.lap58 first."""
import json

import numpy as np
import pytest

from dataprix.lap58 import OUT, closed_line, project

# How far apart the position gap and the official gap may be, in metres.
# This is the worst single-car error at a timing line over the other 91 clean laps
# of the race (6.35 m; typical 1 m). Lap 58 itself was left out when measuring it.
TOLERANCE_M = 6.4

OFFICIAL = {"Start": -0.456, "Sector 1": -0.270, "Sector 2": 0.000, "Finish": 2.256}


@pytest.fixture(scope="module")
def lap():
    return json.loads(OUT.read_text())


def at(lap, s, trace="gap"):
    return float(np.interp(s, lap["traces"]["s"], lap["traces"][trace]))


def turn(lap, n):
    return next(c["s"] for c in lap["corners"] if c["n"] == n)


def in_metres(lap, s, seconds):
    return seconds * (at(lap, s, "VER") + at(lap, s, "HAM")) / 2 / 3.6


# ---------- the gap ----------

def test_official_gaps_come_from_timing(lap):
    found = {c["label"]: c["gap"] for c in lap["checkpoints"] if c["source"] == "official"}
    assert found == pytest.approx(OFFICIAL, abs=1e-3)


@pytest.mark.parametrize("label", OFFICIAL)
def test_position_gap_agrees_with_official_gap(lap, label):
    s = next(c["s"] for c in lap["checkpoints"] if c["label"] == label)
    miss = in_metres(lap, s, at(lap, s) - OFFICIAL[label])
    assert abs(miss) < TOLERANCE_M


# ---------- the claims the site makes about the lap ----------

def test_verstappen_takes_the_lead_around_turn_5(lap):
    s, gap = np.array(lap["traces"]["s"]), np.array(lap["traces"]["gap"])
    first_ahead = s[gap > 0][0]
    assert abs(first_ahead - turn(lap, 5)) < 60
    assert at(lap, turn(lap, 5) + 100) == pytest.approx(0.4, abs=0.1)


def test_cars_are_level_at_the_end_of_sector_2(lap):
    s = next(c["s"] for c in lap["checkpoints"] if c["label"] == "Sector 2")
    assert abs(in_metres(lap, s, at(lap, s))) < TOLERANCE_M


def test_verstappen_leads_from_turn_9_to_the_finish(lap):
    s, gap = np.array(lap["traces"]["s"]), np.array(lap["traces"]["gap"])
    after = s >= turn(lap, 9)
    lead_m = [in_metres(lap, a, g) for a, g in zip(s[after], gap[after])]
    assert min(lead_m) > TOLERANCE_M


# ---------- the replay ----------

def test_both_cars_share_one_clock(lap):
    ver, ham = lap["drivers"]["VER"], lap["drivers"]["HAM"]
    assert ver["t"] == ham["t"]
    assert np.allclose(np.diff(ham["t"]), 0.1)
    # HAM crosses the start line at t=0 and VER 0.456 s later.
    for car, t in ((ham, 0), (ver, 0.456)):
        assert abs(np.interp(t, car["t"], car["s"])) < TOLERANCE_M


def test_replay_and_gap_trace_tell_the_same_story(lap):
    grid = np.arange(100, 5200, 100)
    when = {d: np.interp(grid, c["s"], c["t"]) for d, c in lap["drivers"].items()}
    trace = np.interp(grid, lap["traces"]["s"], lap["traces"]["gap"])
    assert np.allclose(when["HAM"] - when["VER"], trace, atol=0.03)


def test_cars_only_move_forward_and_at_a_possible_speed(lap):
    for car in lap["drivers"].values():
        step = np.diff(car["s"])
        assert step.min() > 0
        assert step.max() < 11  # metres in 0.1 s, about 400 km/h


def test_projection_does_not_jump_to_a_nearby_stretch():
    # A long thin loop: two straights only 6 m apart.
    a = np.linspace(0, 500, 60)
    line, length = closed_line(np.r_[np.c_[a, 0 * a], np.c_[a[::-1], 0 * a + 6]])
    x = np.arange(10, 400, 15.0)  # stop before the hairpin
    # Every sample is off the line, nearer to the wrong straight.
    samples = np.c_[np.arange(len(x)) * 0.22, x, np.where(np.arange(len(x)) == 0, 0, 3.5)]
    s, _ = project(line, length, samples)
    assert np.allclose(s, x, atol=2)


# ---------- the file ----------

def test_file_matches_the_contract(lap):
    assert set(lap) == {"meta", "track", "corners", "drivers", "traces", "checkpoints"}
    assert set(lap["meta"]) == {"event", "lap", "total_laps", "track_length_m", "position_error_m"}
    assert set(lap["meta"]["position_error_m"]) == {"typical", "worst_lap58"}
    assert (lap["meta"]["lap"], lap["meta"]["total_laps"]) == (58, 58)

    track = lap["track"]
    assert set(track) == {"x", "y", "s"}
    assert len(track["x"]) == len(track["y"]) == len(track["s"]) == 501
    assert (track["x"][0], track["y"][0]) == (track["x"][-1], track["y"][-1])

    assert [c["n"] for c in lap["corners"]] == list(range(1, 17))
    assert all(set(c) == {"n", "s", "x", "y"} for c in lap["corners"])

    channels = {"t", "s", "x", "y", "speed", "throttle", "brake", "gear"}
    assert set(lap["drivers"]) == {"VER", "HAM"}
    for car in lap["drivers"].values():
        assert set(car) == channels | {"color", "tyre", "tyre_age"}
        assert len({len(car[c]) for c in channels}) == 1

    traces = lap["traces"]
    assert set(traces) == {"s", "VER", "HAM", "gap"}
    assert len({len(v) for v in traces.values()}) == 1
    assert np.diff(traces["s"]).max() < 16
    assert all(set(c) == {"label", "s", "gap", "source"} for c in lap["checkpoints"])
    assert {c["source"] for c in lap["checkpoints"]} == {"official", "position"}
