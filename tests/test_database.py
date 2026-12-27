"""Facts about the database that must hold, including well-known ones about Abu Dhabi 2021."""
import duckdb
import pytest

from dataprix.build import DB


@pytest.fixture(scope="module")
def q():
    con = duckdb.connect(str(DB), read_only=True)
    yield lambda sql: con.execute(sql).fetchall()
    con.close()


def test_one_row_per_driver_and_lap(q):
    assert q("SELECT count(*) FROM (SELECT 1 FROM laps GROUP BY race_id, driver, lap HAVING count(*) > 1)") == [(0,)]


def test_abu_dhabi_story(q):
    lap = lambda n: q(f"SELECT driver, round(gap_to_leader, 3) FROM laps WHERE race_id='2021-22' AND lap={n} AND position<=2 ORDER BY position")
    assert lap(52) == [("HAM", 0.0), ("VER", 11.909)]
    assert lap(57) == [("HAM", 0.0), ("VER", 0.456)]
    assert lap(58) == [("VER", 0.0), ("HAM", 2.256)]
    assert q("SELECT start_lap, end_lap FROM neutral WHERE race_id='2021-22' AND kind='SC'") == [(53, 57)]
    assert q("SELECT compound, tyre_age FROM laps WHERE race_id='2021-22' AND lap=58 AND driver IN ('HAM','VER') ORDER BY driver") == [("HARD", 45.0), ("SOFT", 8.0)]


def test_line_order_matches_official_winners(q):
    """Our order at the line should give the official winner, except where a penalty changed it."""
    rows = q("""SELECT r.race_id, r.driver, l.driver FROM results r JOIN races USING (race_id)
                JOIN laps l ON l.race_id = r.race_id AND l.lap = races.total_laps AND l.position = 1 WHERE r.position = 1""")
    wrong = [r for r in rows if r[1] != r[2]]
    assert len(wrong) <= 0.05 * len(rows), wrong


def test_times_add_up(q):
    bad, n = q("SELECT count(*) FILTER (abs(s1 + s2 + s3 - lap_time) > 0.01), count(*) FROM laps WHERE is_clean AND s1 IS NOT NULL AND s2 IS NOT NULL AND s3 IS NOT NULL")[0]
    assert bad / n < 0.005


def test_pit_stops_cost_a_believable_amount(q):
    for source, median in q("SELECT source, median(pit_loss) FROM pit_stops JOIN races USING (race_id) GROUP BY 1"):
        assert 18 < median < 27, source
