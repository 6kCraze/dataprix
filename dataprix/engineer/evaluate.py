"""Mark the model's exam by comparing answers, not SQL text.

python -m dataprix.engineer.evaluate --check      run only the reference SQL
python -m dataprix.engineer.evaluate              sit the exam with the model in the settings (see models.py)
python -m dataprix.engineer.evaluate --publish    also write public/data/engineer.json (real database only)

A question counts as right if every reference column has a matching column in the model's result and the rows agree in
any order. Extra columns are fine, and so are rounding and a driver's full name in place of the code. For unanswerable questions the model must decline or find
nothing.
"""
import argparse
import json
import time
from pathlib import Path

import duckdb

from . import guard
from .ask import ask, build_prompt, write_sql
from .models import ModelError, from_settings
from .questions import QUESTIONS, SHOWCASE

ROOT = Path(__file__).resolve().parents[2]
REAL_DB = ROOT / "data" / "dataprix.duckdb"
OUT = ROOT / "public" / "data" / "engineer.json"


def same_value(want, got):
    """Equal, or the reference rounded to 1, 2 or 3 decimals (and never more than 5% out)."""
    if isinstance(want, bool) or isinstance(got, bool):
        return want == got
    if isinstance(want, (int, float)) and isinstance(got, (int, float)):
        gap = abs(want - got)
        if gap <= 1e-6 * max(1, abs(want)):
            return True
        return gap <= 0.05 * abs(want) and any(abs(round(want, d) - got) < 1e-9 for d in (1, 2, 3))
    if isinstance(want, str) and isinstance(got, str):
        return want.strip().lower() == got.strip().lower()
    return want == got


def same_rows(want, got):
    """Same rows in any order."""
    left = list(got)
    for row in want:
        hit = next((i for i, g in enumerate(left) if all(map(same_value, row, g))), None)
        if hit is None:
            return False
        left.pop(hit)
    return not left


def same_result(want, got):
    """True if some choice of the model's columns reproduces the reference rows."""
    if len(want) != len(got):
        return False
    if not want:
        return True

    def column(rows, i):
        return [(r[i],) for r in rows]

    width = len(got[0])
    options = [[j for j in range(width) if same_rows(column(want, i), column(got, j))] for i in range(len(want[0]))]

    def search(chosen):
        if len(chosen) == len(options):
            return same_rows(want, [[r[j] for j in chosen] for r in got])
        return any(search(chosen + [j]) for j in options[len(chosen)] if j not in chosen)

    return search([])


def check_references(con):
    """Run every reference query. Returns [(level, question, rows or error text)]."""
    out = []
    for level, question, sql in QUESTIONS:
        if sql:
            try:
                out.append((level, question, guard.run(con, sql)[1]))
            except (guard.Refused, duckdb.Error) as e:
                out.append((level, question, f"ERROR {e}"))
    return out


def evaluate(con, model, log=print):
    prompt, marks = build_prompt(con), []
    codes = dict(con.execute("select distinct full_name, driver from drivers").fetchall())
    for level, question, sql in QUESTIONS:
        start = time.time()
        try:
            r = write_sql(question, con, model, prompt)
        except ModelError as e:
            r = {"status": f"model error: {e}", "sql": None, "rows": [], "cost_usd": 0.0}
        if sql is None:
            right = r["status"] in ("cannot_answer", "no_rows")
        else:
            right = r["status"] in ("answered", "no_rows") and same_result(
                guard.run(con, sql)[1], [[codes.get(v, v) for v in row] for row in r["rows"]])
        marks.append({"level": level, "question": question, "right": right, "status": r["status"], "sql": r["sql"],
                      "cost_usd": r["cost_usd"], "seconds": round(time.time() - start, 1)})
        log(f"{'right' if right else 'WRONG'}  {level:12} {marks[-1]['seconds']:5}s  {question}")
    return marks


def summary(marks):
    levels = {}
    for m in marks:
        s = levels.setdefault(m["level"], {"right": 0, "asked": 0})
        s["asked"] += 1
        s["right"] += m["right"]
    return {"right": sum(m["right"] for m in marks), "asked": len(marks), "by_level": levels}


def publish(con, model, marks):
    """Save real answers for the site: showcase questions this model got right in the exam it just sat."""
    right = {m["question"] for m in marks if m["right"]}
    prompt, examples = build_prompt(con), []
    for question in SHOWCASE:
        if question in right:
            r = ask(question, con, model, prompt)
            if r["status"] != "failed":
                r.pop("cost_usd")
                examples.append(r)
    OUT.write_text(json.dumps({"made_on": time.strftime("%Y-%m-%d"),
                               "evaluation": summary(marks), "examples": examples}, indent=1, ensure_ascii=False) + "\n")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--db", default=str(REAL_DB))
    p.add_argument("--check", action="store_true", help="only run the reference SQL")
    p.add_argument("--publish", action="store_true", help="write public/data/engineer.json")
    a = p.parse_args()
    if a.publish and Path(a.db).resolve() != REAL_DB:
        p.error("--publish only works with the real database")
    con = guard.connect(a.db)
    if a.check:
        for level, question, rows in check_references(con):
            print(f"{level:7} {question}\n        {rows if isinstance(rows, str) else rows[:8]}")
        return
    model = from_settings(180)
    marks = evaluate(con, model)
    print(json.dumps(summary(marks), indent=1), f"\ncost ${sum(m['cost_usd'] for m in marks):.4f}")
    for m in marks:
        if not m["right"]:
            print(f"\n[{m['level']}] {m['question']}\n  {m['status']}: {m['sql']}")
    if a.publish:
        publish(con, model, marks)


if __name__ == "__main__":
    main()
