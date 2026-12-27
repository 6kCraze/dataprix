# Where did Verstappen win the last lap?

Abu Dhabi 2021, lap 58 of 58. One question, one page, one answer.

## The finding (already checked)
The Turn 5 pass is what people remember, but it did not settle the race.

| Point on the lap | Gap | Source |
|---|---|---|
| Start line | HAM ahead by 0.456 s | official timing |
| After sector 1 | HAM ahead by 0.270 s | official timing |
| After Turn 5 | VER ahead by about 0.4 s | car positions |
| End of sector 2 | 0.000 s | official timing |
| Finish | VER ahead by 2.256 s | official timing |

Working answer: he took the lead at Turn 5, Hamilton got level again, and it was decided from Turn 9 on.

Sector 3 compared with lap 52, before the safety car: VER 1.492 s faster, HAM 1.125 s slower.

## Data quality
Car positions compared with official timing-line crossings over the race's clean laps:
typical spread 0.8 to 1.5 m. The worst crossing checked on lap 58 was about 5 m out.
Near-zero gaps must be shown as "level", never as a lead.

## Method
1. Load the race with FastF1 and cache it.
2. Build the track line from position data, then place both cars on it.
3. Gap = difference in clock time at the same point on track. Keep the 0.456 s head start:
   starting both laps at zero loses it.
4. Check the result against official sector times in automated tests.

## Phases
1. **The lap**: tested analysis, plus a page with the replay (cars, live speed tags), speed traces and gap.
2. **The why**: tyre pace model from race laps, with uncertainty; pit stops and the gap over the race.
3. **The test**: safety-car restarts 2018-2022. How unusual was this lap?
4. **Publish**: README, GitHub, live page, short write-up.

## Not doing
A general dashboard, a black-box predictor, or live timing in version 1.

## Limits to state on the page
Speed is sampled about 4 times a second. Telemetry shows what happened, not driver intent.
Tyre effect and driver effect cannot be fully separated from one lap.

Data: FastF1. Starting point: DylanTombs/data-science-projects (MIT). Not affiliated with Formula 1.
