"""Give the website the same instructions this package uses, so live answers there behave the same way.

Run:  python -m dataprix.engineer.browser        after rebuilding the database
"""
import json
from pathlib import Path

from . import guard
from .ask import ANSWER_PROMPT, MAX_ANSWER, MAX_QUESTION, build_prompt

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "data" / "engineer-prompt.json"


def instructions():
    con = guard.connect(ROOT / "data" / "dataprix.duckdb")
    return {"write_sql": build_prompt(con), "word_answer": ANSWER_PROMPT, "max_question": MAX_QUESTION, "max_answer": MAX_ANSWER}


if __name__ == "__main__":
    OUT.write_text(json.dumps(instructions(), indent=1, ensure_ascii=False) + "\n")
    print(OUT, OUT.stat().st_size, "bytes")
