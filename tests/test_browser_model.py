"""The website's JavaScript must give the same numbers as the Python models."""
import json
import shutil
import subprocess

import pytest

from dataprix import restarts, tyres
from dataprix.export import OUT

ROOT = OUT.parent.parent.parent
pytestmark = pytest.mark.skipif(not OUT.exists() or not shutil.which("node"), reason="needs model.json and node")


def node(code):
    script = (f"import * as M from '{ROOT}/lib/model.mjs';import {{readFileSync}} from 'node:fs';"
              f"const d=JSON.parse(readFileSync('{OUT}'));console.log(JSON.stringify({code}))")
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True).stdout)


@pytest.mark.parametrize("ahead,behind,laps", [(("HARD", 45), ("SOFT", 8), 1), (("MEDIUM", 12), ("HARD", 3), 4), (("SOFT", 50), ("SOFT", 1), 5)])
def test_same_odds_as_python(ahead, behind, laps):
    d = json.loads(OUT.read_text())
    adv = tyres.pace(d["tyres"]["coef"], *ahead)[0] - tyres.pace(d["tyres"]["coef"], *behind)[0]
    expected = float(restarts.chance(d["restarts"]["coef"], adv, 0.2, laps))
    obj = lambda t: json.dumps({"compound": t[0], "age": t[1]})
    got = node(f"M.duel(d,{obj(ahead)},{obj(behind)},{laps},0.2)")
    assert got["mid"] == pytest.approx(expected, abs=1e-6)
    assert got["low"] <= got["mid"] <= got["high"]


@pytest.mark.parametrize("call", ["stay", "pit"])
def test_many_played_endings_match_the_published_odds(call):
    d = json.loads(OUT.read_text())
    share = node(f"(()=>{{let s=7,r=()=>(s=(s*16807)%2147483647)/2147483647,n=0;for(let i=0;i<60000;i++)n+=M.playOnce(d,'{call}',r).hamiltonAhead;return n/60000}})()")
    assert share == pytest.approx(d["answer"]["table"][call]["estimate"], abs=0.01)
