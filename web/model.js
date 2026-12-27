// The decision model in the browser. Same formulas as boxbox/tyres.py, restarts.py and decision.py;
// tests/test_browser_model.py checks that both give the same numbers.
(function (root) {
  const DRY = ["SOFT", "MEDIUM", "HARD"];
  const expit = (z) => 1 / (1 + Math.exp(-z));

  function tyrePace(coef, tyres, compound, age) {
    const a = Math.min(age, tyres.cap);
    let sum = compound === "SOFT" ? coef[0] : compound === "MEDIUM" ? coef[1] : 0;
    const start = 2 + DRY.indexOf(compound) * tyres.knots.length;
    tyres.knots.forEach((k, i) => (sum += coef[start + i] * Math.max(a - k, 0)));
    return sum;
  }

  const passChance = (b, tyreAdv, carAdv, laps) =>
    laps < 1 ? 0 : expit(b[0] + b[1] * tyreAdv + b[2] * carAdv + b[3] * Math.log(laps));

  // Chance that the car behind is in front after `laps` laps, with a 90% range from the refits.
  function duel(data, ahead, behind, laps, carAdv = 0) {
    const one = (m) => passChance(m.restart,
      tyrePace(m.tyre, data.tyres, ahead.compound, ahead.age) - tyrePace(m.tyre, data.tyres, behind.compound, behind.age), carAdv, laps);
    const all = data.boots.map(one).sort((x, y) => x - y);
    const at = (q) => all[Math.round(q * (all.length - 1))];
    return { mid: one({ tyre: data.tyres.coef, restart: data.restarts.coef }), low: at(0.05), high: at(0.95) };
  }

  // Hamilton's chance of finishing ahead once the safety car length is known.
  function lapOdds(data, call, reply, scLaps) {
    const row = data.answer.by_safety_car_length[Math.min(scLaps, 6) - 1];
    return row[`${call}_ver_${reply}`];
  }

  // One possible ending: draw a real safety car length, then the result.
  function playOnce(data, call, random = Math.random) {
    const t = data.answer.table;
    const reply = t[`${call}_ver_pits`].estimate <= t[`${call}_ver_stays`].estimate ? "pits" : "stays";
    let pick = random() * data.safety_cars.n, scLaps = 6;
    for (const [n, count] of Object.entries(data.safety_cars.lengths)) {
      pick -= count;
      if (pick < 0) { scLaps = Math.min(Number(n), 6); break; }
    }
    const chance = lapOdds(data, call, reply, scLaps);
    return { call, reply, scLaps, racingLaps: 6 - scLaps, chance, hamiltonAhead: random() < chance };
  }

  const api = { tyrePace, passChance, duel, lapOdds, playOnce };
  if (typeof module !== "undefined") module.exports = api; else root.BoxBoxModel = api;
})(typeof window === "undefined" ? globalThis : window);
