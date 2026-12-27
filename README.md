# BoxBox: should Hamilton have pitted?

[![tests](https://github.com/6kCraze/boxbox/actions/workflows/tests.yml/badge.svg)](https://github.com/6kCraze/boxbox/actions/workflows/tests.yml)

**[Open the live site](https://boxbox-iota.vercel.app)** or **[watch the 42-second video](https://boxbox-iota.vercel.app/boxbox.mp4)** or **[read the research](https://boxbox-iota.vercel.app/research)**

[![Watch the video: Verstappen and Hamilton side by side at Turn 5](docs/video.jpg)](https://boxbox-iota.vercel.app/boxbox.mp4)

Abu Dhabi, December 2021. The last race of the season. Lewis Hamilton and Max Verstappen are level on points, so whoever finishes ahead wins the championship. With five laps left there is a crash, and the safety car comes out. Hamilton, in the lead, keeps his old tyres. Verstappen stops for new ones, passes him on the last lap, and wins the title.

**Did Hamilton make the wrong call?** Nobody can rerun a race. So I used what happened in 137 others.

## The answer

**Probably not, but nobody could be sure.**

| Hamilton's choice | Chance he finishes ahead | 90% range |
|---|---|---|
| Stay out (what he did) | **69%** | 46% to 88% |
| Stop for new tyres | **59%** | 48% to 69% |

I refitted everything 200 times on resampled races, and staying out came out better in 71% of them.

It was really a bet on the safety car. If several laps of racing were left, stopping was right. If one or none were left, staying out was right. One was left.

![Both choices with their odds, and 100 simulated endings](docs/decision.jpg)

## New to Formula 1? Four things to know

- **Tyres wear out.** Old ones are slower. A stop for new ones costs about 22 seconds.
- **There are three dry tyres.** Soft is quick but wears fast, hard is slow but lasts, and medium is in between.
- **The safety car** leads everyone round slowly after a crash. No overtaking is allowed, and the gaps between cars disappear.
- **"Box, box"** is what a team says on the radio to call a driver in for a stop.

## A tour of the site

### The last lap, in 3D

![The opening screen: two cars on the start line at night](docs/hero.jpg)

Both cars are placed on the track from the real position data, to about 1 metre, with their real speed, gear, throttle and brakes.

![Verstappen passing Hamilton at Turn 5, moving](docs/pass.gif)

In the full-track view, the colour shows who is ahead and the width shows by how much. Teal is Hamilton, white is level and orange is Verstappen. The famous pass at Turn 5 did not settle it: they were level again before Turn 9.

![The whole lap coloured by who was ahead](docs/full-track.jpg)

### The evidence

How fast tyres fade, who gets past at a restart, and who keeps their place after stopping.

![Charts of tyre wear and overtaking at restarts](docs/evidence.jpg)

### The research

Fifteen questions that build up to the answer, each with a chart or table and the SQL where there is a query. There is a [notebook version](notebooks/boxbox.ipynb) too.

![A section of the research write-up](docs/research.jpg)

### The race explorer

Positions, gaps, safety cars and tyre choices for all 137 races.

![Every car's position through the Abu Dhabi race](docs/explorer.jpg)

### Ask the race engineer

Ask in plain English. Your question becomes a database query, the query runs, and you see both the answer and the query. Saved answers work for everyone, and you can add your own key for live ones.

![A question, its answer and the SQL behind it](docs/engineer.jpg)

## How it works

```mermaid
flowchart LR
  A[FastF1<br/>2021 to 2022] --> D[(One database<br/>151,307 laps)]
  B[OpenF1<br/>2023 to 2026] --> D
  C[Jolpica<br/>official results] --> D
  D --> T[Tyre model]
  D --> R[Restart model]
  D --> S[Safety car lengths]
  T --> R
  T --> X{Decision}
  R --> X
  S --> X
  X --> W[Website]
  D --> E[Race engineer] --> W
```

1. **Collect.** Three free sources use different names, clocks and layouts. A small reader for each turns them into one DuckDB database. The winner matches the official result in 135 of 137 races, and the other two have clear explanations.
2. **Measure tyre wear.** You can't just average lap times by tyre age: cars burn fuel and get faster, which hides the wear. So a regression compares cars on the same lap of the same race. Fuel and weather are then the same for both, and cancel out.
3. **Predict overtakes.** A logistic regression gives the odds that the car behind gets past at a restart, from the tyres, the pace of the two cars and the laps run.
4. **Work out how long safety cars last.** Some were cut short by a red flag or the end of the race. The Kaplan-Meier method, from medical studies, uses those without guessing how they would have ended.
5. **Simulate the decision.** For each choice and each safety car length, Verstappen picks his best reply. Abu Dhabi's own ending is kept out of the evidence.

## How good are the models?

Both are scored only on races they had never seen.

| Model | Result |
|---|---|
| Restart odds | 13% less error (log loss) than the average pass rate. Four of five groups are within 4 points of what really happened, and one is 5 points off. |
| Tyre wear | About 3% better than a simple average on single stops, which are very noisy. Good for averages, not for one car. |
| Race engineer | The offline version got 26 of 42 test questions right, including all 8 that the data cannot answer. The live version has not been scored yet. |

## What went wrong

**The first tyre model failed.** It did worse than guessing the average, because fuel and tyre age both change by one every lap and it could not tell them apart. Comparing cars on the same lap fixed it.

**The first decision model had three mistakes.** It said 73% against 74%, a coin flip. Checking it turned up safety cars counted as restarts when a red flag had ended them, rivals who looked close only because they had just pitted, and pace judged partly on laps after the restart being predicted. Fixing them changed the answer, and tests now guard each fix.

## Limits

- Late safety cars are rare, so the ranges are wide.
- The model leaves out traffic, team tactics, and what the teams knew at the time.
- It uses one pit stop cost for every circuit.
- In the replay the cars are drawn side by side for clarity. The position data puts both on one line.

## Run it yourself

```bash
npm install && npm run build && npm start       # the website, at http://localhost:4310

uv venv --python 3.12 && uv pip install -r requirements.txt
.venv/bin/python -m pytest                      # 228 tests
```

<details>
<summary>Rebuild everything from the original sources</summary>

The first download takes about half an hour, because the free services limit requests.

```bash
.venv/bin/python -m boxbox.fetch jolpica && .venv/bin/python -m boxbox.fetch fastf1 && .venv/bin/python -m boxbox.fetch openf1
.venv/bin/python -m boxbox.build && .venv/bin/python -m boxbox.lap58 && .venv/bin/python -m boxbox.export
.venv/bin/python -m boxbox.research && .venv/bin/python -m boxbox.explore
```

</details>

The site shows saved answers to everyone. For live ones, a visitor adds their own AI key (OpenAI, Google Gemini, Anthropic or OpenRouter). The key stays in their browser tab and goes straight to that provider, and the query runs on a copy of the database inside their browser, so there is no server to run or pay for.

To make the short video, with the site running and Chrome and ffmpeg installed: `node scripts/record_video.mjs`.

## Where things are

| Folder | What's in it |
|---|---|
| `boxbox/` | The Python: data, models, research and the race engineer |
| `app/`, `components/`, `lib/` | The website: Next.js, three.js and hand-drawn SVG charts |
| `notebooks/` | The research as a notebook |
| `tests/` | Checks on the data, the models, the SQL guard and the numbers on the site |
| `data/boxbox.duckdb` | The finished database |

## Credits

**Data:** [FastF1](https://docs.fastf1.dev/), [OpenF1](https://openf1.org/) and [Jolpica](https://github.com/jolpica/jolpica-f1).
**Car models:** "[Red Bull Racing](https://sketchfab.com/3d-models/c2703044775148ba8f1b5bbfbfcd7938)" by Jan Esch, and "[F1 2021 McLaren MCL35M](https://sketchfab.com/3d-models/967ecec37468412083c40c62b3d7234d)" by Excalibur (repainted as Hamilton's car, logos removed), both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
**Interface parts:** [Magic UI](https://magicui.design/) (MIT). **Idea:** [DylanTombs/data-science-projects](https://github.com/DylanTombs/data-science-projects).

An independent student project. Not affiliated with Formula 1, any team or any driver.
