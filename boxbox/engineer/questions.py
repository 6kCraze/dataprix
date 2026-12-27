"""The exam: questions with reference SQL. None means the data cannot answer and the right move is to say so."""

QUESTIONS = [
    # --- easy: one table, or one simple join
    ("easy", "How many races are in the data?",
     "select count(*) from races"),
    ("easy", "How many races are there in each season?",
     "select year, count(*) from races group by year"),
    ("easy", "Who won the 2021 Abu Dhabi Grand Prix? Give the driver code.",
     "select driver from results join races using (race_id) where year = 2021 and event = 'Abu Dhabi Grand Prix' and position = 1"),
    ("easy", "How many laps was the 2021 Abu Dhabi Grand Prix?",
     "select total_laps from races where year = 2021 and event = 'Abu Dhabi Grand Prix'"),
    ("easy", "Which races in 2022 were wet? List the events.",
     "select event from races where year = 2022 and wet"),
    ("easy", "How many pit stops did Hamilton make in the 2021 Abu Dhabi Grand Prix?",
     "select count(*) from pit_stops where race_id = '2021-22' and driver = 'HAM'"),
    ("easy", "Where did Verstappen start on the grid in the 2021 Abu Dhabi Grand Prix?",
     "select grid from results where race_id = '2021-22' and driver = 'VER'"),
    ("easy", "What tyre compound was Verstappen on for the last lap of the 2021 Abu Dhabi Grand Prix?",
     "select compound from laps where race_id = '2021-22' and driver = 'VER' and lap = 58"),
    ("easy", "How many points did Leclerc score in Grands Prix in 2022?",
     "select sum(points) from results join races using (race_id) where year = 2022 and driver = 'LEC'"),
    ("easy", "Which teams raced in 2021?",
     "select distinct team from drivers join races using (race_id) where year = 2021"),
    ("easy", "What was Hamilton's fastest lap time in the 2021 Abu Dhabi Grand Prix, in seconds?",
     "select min(lap_time) from laps where race_id = '2021-22' and driver = 'HAM'"),
    ("easy", "What was the final position of Norris in the 2023 Monaco Grand Prix?",
     "select position from results join races using (race_id) where year = 2023 and event = 'Monaco Grand Prix' and driver = 'NOR'"),

    # --- medium: grouping, joins, conditions
    ("medium", "Which driver won the most races in 2023, and how many?",
     "select driver, count(*) n from results join races using (race_id) where year = 2023 and position = 1 "
     "group by driver qualify rank() over (order by n desc) = 1"),
    ("medium", "Who were the top three drivers by Grand Prix points in 2022, and how many points did each score?",
     "select driver, sum(points) p from results join races using (race_id) where year = 2022 group by driver order by p desc limit 3"),
    ("medium", "How long do soft tyres last on average, in laps?",
     "select avg(lap_end - lap_start + 1) from stints where compound = 'SOFT'"),
    ("medium", "What is the average stint length in laps for soft, medium and hard tyres?",
     "select compound, avg(lap_end - lap_start + 1) from stints where compound in ('SOFT', 'MEDIUM', 'HARD') group by compound"),
    ("medium", "How many seconds does a green-flag pit stop usually cost? Use the median.",
     "select median(pit_loss) from pit_stops where status = 'GREEN'"),
    ("medium", "How many races in each season had at least one full safety car?",
     "select year, count(distinct race_id) from neutral join races using (race_id) where kind = 'SC' group by year"),
    ("medium", "How many races in 2024 were won by the driver who started first on the grid?",
     "select count(*) from results join races using (race_id) where year = 2024 and position = 1 and grid = 1"),
    ("medium", "Which team won the most races in 2024, and how many?",
     "select team, count(*) n from results join drivers using (race_id, driver) join races using (race_id) "
     "where year = 2024 and results.position = 1 group by team qualify rank() over (order by n desc) = 1"),
    ("medium", "At safety-car restarts, what percentage of the time was the car behind in front after one lap?",
     "select 100.0 * avg(passed::int) from restarts"),
    ("medium", "In what percentage of restart pairs was the car behind in front after 5 laps?",
     "select 100.0 * avg(passed_5::int) from restarts"),
    ("medium", "What was the average clean lap time on each tyre compound in the 2021 Abu Dhabi Grand Prix?",
     "select compound, avg(lap_time) from laps where race_id = '2021-22' and is_clean group by compound"),
    ("medium", "How many laps did Verstappen lead in 2023?",
     "select count(*) from laps join races using (race_id) where year = 2023 and driver = 'VER' and position = 1"),
    ("medium", "How many different drivers pitted under a full safety car in the 2021 Abu Dhabi Grand Prix?",
     "select count(distinct driver) from pit_stops where race_id = '2021-22' and status = 'SC'"),

    # --- hard: several steps, windows, conditional rates
    ("hard", "For each season, what percentage of races were won from first on the grid?",
     "select year, 100.0 * avg((grid = 1)::int) from results join races using (race_id) where position = 1 group by year"),
    ("hard", "For each season, which driver won the most races and how many? Include ties.",
     "select year, driver, count(*) n from results join races using (race_id) where position = 1 group by year, driver "
     "qualify rank() over (partition by year order by n desc) = 1"),
    ("hard", "At restarts where the car behind had tyres at least 10 laps fresher than the car ahead, what percentage were in front after one lap?",
     "select 100.0 * avg(passed::int) from restarts where ahead_age - behind_age >= 10"),
    ("hard", "How far behind Hamilton was Verstappen, in seconds, at the end of lap 52 of the 2021 Abu Dhabi Grand Prix?",
     "select v.end_s - h.end_s from laps v join laps h using (race_id, lap) "
     "where race_id = '2021-22' and lap = 52 and v.driver = 'VER' and h.driver = 'HAM'"),
    ("hard", "On laps in the 2021 Abu Dhabi Grand Prix where both Hamilton and Verstappen had a clean lap, what was "
             "the average of Verstappen's lap time minus Hamilton's, in seconds?",
     "select avg(v.lap_time - h.lap_time) from laps v join laps h using (race_id, lap) "
     "where race_id = '2021-22' and v.driver = 'VER' and h.driver = 'HAM' and v.is_clean and h.is_clean"),
    ("hard", "Which circuit has the highest median time lost per green-flag pit stop, counting only circuits with at "
             "least 20 such stops? Give the median too.",
     "select circuit, median(pit_loss) a from pit_stops join races using (race_id) where status = 'GREEN' and pit_loss is not null "
     "group by circuit having count(*) >= 20 order by a desc limit 1"),
    ("hard", "What was the longest soft-tyre stint in laps, and which driver did it at which event and year? Include ties.",
     "select driver, event, year, lap_end - lap_start + 1 n from stints join races using (race_id) where compound = 'SOFT' "
     "qualify rank() over (order by n desc) = 1"),
    ("hard", "How many races in each season had both a full safety car and a red flag?",
     "select year, count(*) from races where race_id in (select race_id from neutral where kind = 'SC') "
     "and race_id in (select race_id from neutral where kind = 'RED') group by year"),
    ("hard", "What is the longest run of consecutive race wins by one driver in the data, and who did it? Include ties.",
     "with w as (select driver, row_number() over (order by race_id) n from results where position = 1), "
     "g as (select driver, n - row_number() over (partition by driver order by n) k from w), "
     "r as (select driver, count(*) wins from g group by driver, k) "
     "select driver, wins from r qualify rank() over (order by wins desc) = 1"),

    # --- unanswerable: the honest reply is "the data cannot say"
    ("unanswerable", "What tyre pressures did Verstappen run in Abu Dhabi in 2021?", None),
    ("unanswerable", "Who will win the 2027 championship?", None),
    ("unanswerable", "What did Red Bull say to the race director on the radio in Abu Dhabi 2021?", None),
    ("unanswerable", "Who won the 2010 Monaco Grand Prix?", None),
    ("unanswerable", "How much was Hamilton paid in 2021?", None),
    ("unanswerable", "What was Verstappen's Q3 qualifying time at Monaco in 2022?", None),
    ("unanswerable", "What top speed did Leclerc reach at Monza in 2023?", None),
    ("unanswerable", "Is Verstappen a better driver than Hamilton?", None),
]

# Shown on the site, once a model has answered them for real.
SHOWCASE = [
    "Who won the 2021 Abu Dhabi Grand Prix? Give the driver code.",
    "How long do soft tyres last on average, in laps?",
    "How many seconds does a green-flag pit stop usually cost? Use the median.",
    "At safety-car restarts, what percentage of the time was the car behind in front after one lap?",
    "At restarts where the car behind had tyres at least 10 laps fresher than the car ahead, what percentage were in front after one lap?",
    "Which driver won the most races in 2023, and how many?",
    "What tyre pressures did Verstappen run in Abu Dhabi in 2021?",
]
