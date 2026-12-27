"""Try it: python -m dataprix.engineer "How long do soft tyres last?"   (settings: see models.py)"""
import argparse
import json

from . import guard
from .ask import ask
from .models import from_settings

p = argparse.ArgumentParser()
p.add_argument("question")
p.add_argument("--db", default="data/dataprix.duckdb")
a = p.parse_args()
print(json.dumps(ask(a.question, guard.connect(a.db), from_settings(180)), indent=2, ensure_ascii=False))
