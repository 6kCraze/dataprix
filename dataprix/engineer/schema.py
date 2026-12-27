"""What the model is told about the database, and the only tables it may read."""

TABLES = {
    "races": "race_id, year, round, event, circuit, country, date, source, total_laps, wet",
    "drivers": "race_id, driver, driver_number, full_name, team, color",
    "laps": "race_id, driver, lap, lap_time, s1, s2, s3, start_s, end_s, compound, tyre_age, stint, "
            "position, gap_to_leader, pit_in, pit_out, status, is_clean",
    "stints": "race_id, driver, stint, compound, lap_start, lap_end, age_start",
    "pit_stops": "race_id, driver, lap, pit_loss, status",
    "neutral": "race_id, kind, start_lap, end_lap, start_s, end_s",
    "results": "race_id, driver, grid, position, points, status, laps",
    "restarts": "race_id, restart_lap, laps_left, position, ahead, behind, ahead_compound, ahead_age, "
                "behind_compound, behind_age, gap, passed, passed_1, passed_2, passed_3, passed_4, passed_5",
}

NOTES = """\
- Grands Prix only. No qualifying, practice, sprint, speed, telemetry, weather detail, radio, fuel, money or
  biography data, and nothing about the future.
- race_id is 'YYYY-RR' (year, round), e.g. '2021-22'. Join tables on race_id, plus driver where both have it.
- driver, ahead and behind are three-letter codes such as 'VER'. Always filter, group and report drivers by code:
  full_name is spelled differently from year to year. Use the drivers table only for teams. It has one row per
  driver per race.
- All times and gaps are in seconds.
- races.wet: true for a wet race, meaning intermediate or wet tyres were used for more than a few laps.
- laps: one row per driver per lap. position is the running order at the end of the lap, 1 = leading.
  tyre_age is laps on that tyre at the end of the lap. gap_to_leader is seconds behind the leader.
  is_clean is true for normal racing laps. Use it when averaging lap times, but not when counting laps.
- laps.status and pit_stops.status are the track state: GREEN, SC (safety car), VSC (virtual safety car), RED.
- stints: one set of tyres. Its length in laps is lap_end - lap_start + 1. That is what "how long do tyres last"
  means here.
- pit_stops: one row per stop. pit_loss is the time the stop cost compared with the driver's normal laps. It is
  only measured for stops under GREEN and is empty for SC, VSC and RED, so the cost of those stops is unknown.
  A few stops include long repairs, so use the median for what a stop usually costs.
- neutral: periods when racing was slowed or stopped. kind uses the same codes as status.
- results: the official result. The winner has position = 1. grid is the starting place: 1 is first, 0 is the pit lane. points are for that Grand Prix only.
  results.status is text such as 'Finished' or 'Retired', not a track state.
- restarts: one row per pair of cars running nose to tail when a safety car ended. passed (same as passed_1) is true
  if the car behind was in front after 1 lap of racing, passed_2 after 2 laps, up to passed_5. Empty once either car
  pits or racing stops. laps_left is how many laps remained."""


def table_list():
    return "\n".join(f"{name}({cols})" for name, cols in TABLES.items())


def live_facts(con):
    """Real names and codes read from the database, so the model does not have to guess spellings."""
    def values(sql):
        return ", ".join(str(r[0]) for r in con.execute(sql).fetchall())

    first, last = con.execute("select min(year), max(year) from races").fetchone()
    return "\n".join([
        f"Years covered: {first} to {last}",
        "Races held per year: " + values("select year || ': ' || count(*) from races group by year order by year"),
        "Tyre compounds: " + values("select distinct compound from laps where compound is not null order by 1"),
        "Kinds of neutral period: " + values("select distinct kind from neutral where kind is not null order by 1"),
        "Every value of races.event: " + values("select distinct event from races order by 1"),
        "Every value of drivers.team: " + values("select distinct team from drivers where team is not null order by 1"),
        "Driver codes: " + values("select driver || ' = ' || min(full_name) from drivers group by driver order by driver"),
    ])
