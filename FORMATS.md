# Data formats

Main question: **Should Hamilton have pitted?** (Abu Dhabi 2021, safety car on lap 53 of 58.)

## Database: `data/dataprix.duckdb`
Times are seconds. `race_id` is `YYYY-RR`, e.g. `2021-22`. `driver` is the three-letter code.

| Table | Columns |
|---|---|
| races | race_id, year, round, event, circuit, country, date, source, total_laps, wet |
| drivers | race_id, driver, driver_number, full_name, team, color |
| laps | race_id, driver, lap, lap_time, s1, s2, s3, start_s, end_s, compound, tyre_age, stint, position, gap_to_leader, pit_in, pit_out, status, is_clean |
| stints | race_id, driver, stint, compound, lap_start, lap_end, age_start |
| pit_stops | race_id, driver, lap, pit_loss, status |
| neutral | race_id, kind, start_lap, end_lap, start_s, end_s |
| results | race_id, driver, grid, position, points, status, laps |
| restarts | race_id, restart_lap, laps_left, position, ahead, behind, ahead_compound, ahead_age, behind_compound, behind_age, gap, passed, passed_1 ... passed_5 |

- `tyre_age`: laps on that tyre at the end of the lap.
- `passed_k`: the car behind was in front after k laps of racing (`passed` is k=1). Empty once either car pits or racing stops.
- `status`: GREEN, SC, VSC or RED. `is_clean`: green, dry, timed, not lap 1, no pit in or out.
- `start_s` and `end_s` count from the same zero for every driver in a race.

## Files the website reads: `public/data/`
| File | Made by | Holds |
|---|---|---|
| lap58.json | dataprix/lap58.py | replay, speed traces, gap, checkpoints, corners, position error |
| model.json | dataprix/export.py | tyre curves, restart odds, simulator grid, headline answer |
| engineer.json | dataprix/engineer | saved example questions and answers |
| research.json | dataprix/research.py | the research write-up: sections with text, SQL, results and charts |
| explore/index.json, explore/<race_id>.json | dataprix/explore.py | the race explorer |

### lap58.json
```
{ "meta": {"event","lap","total_laps","track_length_m","position_error_m":{"typical","worst_lap58"}},
  "track": {"x":[...], "y":[...], "s":[...]},          metres, closed line, about 500 points
  "corners": [{"n":1,"s":...,"x":...,"y":...}],
  "drivers": {"VER":{"color","tyre","tyre_age","t":[],"s":[],"x":[],"y":[],"speed":[],"throttle":[],"brake":[],"gear":[]}, "HAM":{...}},
  "traces": {"s":[...], "VER":[speed], "HAM":[speed], "gap":[...]},
  "checkpoints": [{"label","s","gap","source":"official"|"position"}] }
```
- `drivers.*` are sampled every 0.1 s on one shared clock: t=0 is when HAM starts lap 58.
- `gap` = HAM time minus VER time at the same point. Positive means VER is ahead.
- Official gaps: start -0.456, sector 1 -0.270, sector 2 0.000, finish +2.256.

### research.json
```
{ "title", "summary", "updated",
  "sections": [{ "id", "title", "question",
    "body": ["paragraph", ...],                      plain text, no markup
    "sql": "SELECT ...",                             the exact query that was run (optional)
    "table": {"columns": [...], "rows": [[...]], "total_rows": n},   first 12 rows at most (optional)
    "chart": {"type": "bar"|"line"|"scatter"|"histogram", "x": {"label","values"}, "series": [{"name","values","low"?,"high"?}], "y_label", "note"},  (optional)
    "takeaway": "one sentence" }] }
```
### explore/index.json
```
{ "races": [{"race_id","year","round","event","circuit","country","date","wet","laps","winner","safety_cars","stops","lead_changes"}],
  "seasons": [{"year","races","laps","overtakes","safety_cars","median_pit_loss","compound_share":{"SOFT","MEDIUM","HARD"}}] }
```
### explore/<race_id>.json   (about 40 kB or less each)
```
{ "race_id","event","year","total_laps","neutral":[{"kind","start_lap","end_lap"}],
  "drivers": [{"driver","name","team","color","grid","finish","status",
     "position":[per lap, null if missing], "gap":[seconds to leader per lap, 2 dp],
     "stints":[{"compound","from","to"}], "stops":[{"lap","loss"|null}] }] }      sorted by finish
```
