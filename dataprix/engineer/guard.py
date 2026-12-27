"""Run SQL that nobody has vetted, without letting it do harm.

The SQL is written by a model that has just read a stranger's text, so it is treated as hostile. Two separate walls:

1. check() reads DuckDB's own parse tree and allows one SELECT over our tables and a short list of functions.
2. connect() opens the file read-only with file, network and extension access off, and locks those settings.

Either one alone stops the attacks in tests/test_engineer.py. run() then limits time, memory and rows.
"""
import json
import math
import re
import threading
from datetime import date, datetime
from decimal import Decimal

import duckdb

from .schema import TABLES

MAX_SQL = 4000
MAX_ROWS = 200
MAX_CELL = 200
MAX_SECONDS = 5

FUNCTIONS = set("""
    count count_star sum avg mean median min max mode stddev stddev_samp stddev_pop variance var_samp var_pop
    quantile quantile_cont quantile_disc arg_min arg_max min_by max_by any_value first last
    bool_and bool_or count_if countif corr covar_samp covar_pop regr_slope regr_intercept regr_r2 regr_count
    row_number rank dense_rank percent_rank cume_dist ntile lag lead first_value last_value nth_value
    abs round floor ceil ceiling sqrt power pow ln log exp sign greatest least mod isnan
    lower upper length trim concat substr substring left right replace contains starts_with ends_with
    strip_accents split_part coalesce ifnull nullif if
    year month day date_part date_trunc strftime unnest range generate_series
""".split())


class Refused(Exception):
    """The SQL is not something we are willing to run."""


def connect(path):
    """Open the database read-only and locked down."""
    return duckdb.connect(str(path), read_only=True, config={
        "enable_external_access": False,
        "autoinstall_known_extensions": False,
        "autoload_known_extensions": False,
        "allow_community_extensions": False,
        "python_enable_replacements": False,
        "temp_directory": "",
        "memory_limit": "512MB",
        "threads": 2,
        "lock_configuration": True,
    })


def check(con, sql):
    """Raise Refused unless sql is a single SELECT that only touches what we allow."""
    if len(sql) > MAX_SQL:
        raise Refused("The query is too long.")
    try:
        statements = duckdb.extract_statements(sql)
    except duckdb.Error as e:
        raise Refused(f"Syntax error: {e}") from None
    if len(statements) != 1:
        raise Refused("Exactly one statement is allowed.")
    if statements[0].type != duckdb.StatementType.SELECT:
        raise Refused("Only SELECT is allowed.")

    # The ? keeps the SQL as plain data here: it is parsed, not run.
    tree = json.loads(con.execute("select json_serialize_sql(?::varchar)", [sql]).fetchone()[0])
    if tree.get("error"):
        raise Refused(f"Only a plain SELECT is allowed: {tree.get('error_message')}")

    ctes, tables = set(), set()
    todo = [tree["statements"]]
    while todo:
        node = todo.pop()
        if isinstance(node, list):
            todo.extend(node)
            continue
        if not isinstance(node, dict):
            continue
        todo.extend(node.values())
        if node.get("type") == "SHOW_REF":
            raise Refused("SHOW, DESCRIBE and SUMMARIZE are not allowed.")
        if "cte_map" in node:
            ctes.update(c["key"].lower() for c in node["cte_map"]["map"])
        if node.get("schema_name") not in (None, "", "main") or node.get("catalog_name"):
            raise Refused("Use plain table names without a schema or database.")
        if node.get("table_name"):
            tables.add(node["table_name"].lower())
        if "function_name" in node and not node.get("is_operator"):
            name = node["function_name"].lower()
            if name not in FUNCTIONS or node.get("schema") not in (None, "", "main") or node.get("catalog"):
                raise Refused(f"The function {name[:40]} is not allowed.")

    for name in ctes:
        if not re.fullmatch(r"[a-z_][a-z0-9_]*", name):
            raise Refused("WITH names must be plain words.")
    unknown = tables - ctes - set(TABLES)
    if unknown:
        raise Refused(f"Unknown table: {sorted(unknown)[0][:60]}")
    if not (tables - ctes) & set(TABLES):
        raise Refused("The query must read at least one of our tables.")


def run(con, sql, max_rows=MAX_ROWS, seconds=MAX_SECONDS):
    """Check and run sql. Returns (columns, rows, truncated)."""
    check(con, sql)
    cur = con.cursor()
    timer = threading.Timer(seconds, cur.interrupt)
    timer.start()
    try:
        cur.execute(sql)
        columns = [d[0] for d in cur.description]
        rows = cur.fetchmany(max_rows + 1)
    except duckdb.InterruptException:
        raise Refused(f"The query took longer than {seconds} seconds.") from None
    except duckdb.OutOfMemoryException:
        raise Refused("The query needed too much memory.") from None
    finally:
        timer.cancel()
        cur.close()
    return columns, [[plain(v) for v in row] for row in rows[:max_rows]], len(rows) > max_rows


def plain(v):
    """Turn a DuckDB value into something JSON can hold."""
    if isinstance(v, Decimal):
        v = float(v)
    if v is None or isinstance(v, (bool, int)):
        return v
    if isinstance(v, float):
        return v if math.isfinite(v) else None
    if isinstance(v, (date, datetime)):
        return v.isoformat()
    return str(v)[:MAX_CELL]
