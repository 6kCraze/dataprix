# BoxBox: should Hamilton have pitted?

Abu Dhabi, December 2021. Two drivers level on points, five laps left, and a safety car. Lewis Hamilton kept his old tyres. Max Verstappen stopped for new ones and won the title on the last lap.

This project uses 137 Formula 1 races to work out whether Hamilton made the wrong call.

![The last lap, replayed in 3D from real telemetry](docs/replay.png)

## The answer

**Probably not, but nobody could be sure.** Staying out gave him about a 69% chance of finishing ahead (90% range 46% to 88%). Stopping would have given him about 59% (48% to 69%). Staying out came out better in 71% of 200 refits on resampled races.

It was really a bet on the safety car. Stopping was right if several laps of racing were left. Staying out was right if one or none were. One was left.

## What's inside

| Part | What it does | Code |
|---|---|---|
| Data | Three sources, 151,307 laps, one DuckDB database, checked against official results | `boxbox/fetch.py`, `build.py`, `crosscheck.py` |
| Last lap | Puts both cars on the track from position data, to about 1 m | `boxbox/lap58.py` |
| Tyre model | Regression that compares cars on the same lap of the same race, so fuel cancels out | `boxbox/tyres.py` |
| Restart model | Logistic regression for who gets past when a safety car ends | `boxbox/restarts.py` |
| Decision | Safety car lengths (Kaplan-Meier), best replies, uncertainty from refits | `boxbox/decision.py` |
| Race engineer | Plain English to SQL, with a read-only guard and a 42-question test set | `boxbox/engineer/`, `api/ask.py` |
| Research | The write-up, with every number filled in from a query | `boxbox/research.py`, `notebooks/boxbox.ipynb` |
| Website | Next.js, three.js and hand-drawn SVG charts | `app/`, `components/` |

![A page of the research write-up](docs/research.png)

## How good are the models?

- **Restart model:** 13% less error (log loss) than using the average pass rate, on races it had never seen. Four of five groups are within 4 points of what really happened, and one is 5 points off.
- **Tyre model:** only about 3% better than a simple average on single pit stops, which are very noisy. I trust it for averages, not for one car.
- **Race engineer:** the offline version got 28 of 42 test questions right. The version meant for the live site has not been scored yet.

Two things went wrong on the way, and both are in the write-up. The first tyre model did worse than guessing, because fuel and tyre age change together every lap. The first decision model had three mistakes, and fixing them moved the answer from a coin flip to a lean towards staying out.

## Run it

```bash
npm install && npm run dev                      # the website, at http://localhost:4310

uv venv --python 3.12 && uv pip install -r requirements-dev.txt
.venv/bin/python -m pytest                      # all the tests
```

To rebuild everything from the original sources (the first download takes about half an hour, because the free services limit requests):

```bash
.venv/bin/python -m boxbox.fetch jolpica && .venv/bin/python -m boxbox.fetch fastf1 && .venv/bin/python -m boxbox.fetch openf1
.venv/bin/python -m boxbox.build && .venv/bin/python -m boxbox.lap58 && .venv/bin/python -m boxbox.export
.venv/bin/python -m boxbox.research && .venv/bin/python -m boxbox.explore
```

Live questions need the settings listed in `boxbox/engineer/models.py`. Without them, the site shows saved answers.

## Limits

Late safety cars are rare, so the ranges are wide. The model leaves out traffic, team tactics and what the teams knew at the time. In the replay the cars are drawn side by side for clarity, because the position data puts both on one line.

## Credits

Data: [FastF1](https://docs.fastf1.dev/), [OpenF1](https://openf1.org/), [Jolpica](https://github.com/jolpica/jolpica-f1). Car models: "Red Bull Racing" by Jan Esch and "F1 2021 McLaren MCL35M" by Excalibur (repainted as Hamilton's car, logos removed), both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Interface parts: [Magic UI](https://magicui.design/) (MIT). Idea: [DylanTombs/data-science-projects](https://github.com/DylanTombs/data-science-projects).

An independent student project. Not affiliated with Formula 1, any team or any driver.
