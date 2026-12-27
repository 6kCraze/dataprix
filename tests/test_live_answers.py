"""The live answers on the website must follow the same rules as the Python version."""
import json
import shutil
import subprocess

import pytest

from dataprix.engineer import ask, browser

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs node")
CASES = [
    ("Verstappen won 19 races.", "Who won most in 2023?", [["VER", 19]]), ("Verstappen won 20 races.", "Who won most?", [["VER", 19]]),
    ("About 22.5 seconds.", "How long is a stop?", [[22.534999]]), ("About 23 seconds.", "How long is a stop?", [[22.534999]]), ("About 24 seconds.", "How long is a stop?", [[22.534999]]),
    ("In 2023 there were 1,234 laps.", "How many laps in 2023?", [[1234]]), ("Three drivers won.", "Which drivers won?", [["A"], ["B"], ["C"]]), ("Nine drivers won.", "Which drivers won?", [["A"], ["B"]]),
    ("He lost 1.5 s.", "How much?", [[-1.5]]), ("It was 2021-12-12.", "When?", [["2021-12-12"]]), ("No numbers here.", "Why?", [[None]]),
]


def node(code):
    script = f"import * as E from '{browser.ROOT}/lib/engineer.mjs'; const out = await (async () => {{ {code} }})(); console.log(JSON.stringify(out));"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True).stdout)


def test_the_number_check_matches_python():
    got = node(f"return {json.dumps(CASES)}.map(([a, q, r]) => [E.grounded(a, q, r), E.numbers(a)]);")
    assert got == [[ask.grounded(a, q, r), ask.numbers(a)] for a, q, r in CASES]


def test_the_site_uses_the_same_instructions():
    assert json.loads(browser.OUT.read_text()) == browser.instructions(), "run python -m dataprix.engineer.browser"


FAKE = """
const sent = []; const replies = %s;
globalThis.fetch = async (url, o) => { sent.push({ url, headers: o.headers, body: o.body && JSON.parse(o.body) }); const r = replies.shift(); return { ok: r.status === 200, status: r.status, json: async () => r.body }; };
const prompts = { write_sql: "W", word_answer: "A", max_question: 300, max_answer: 400 };
"""
said = lambda text: {"status": 200, "body": {"choices": [{"finish_reason": "stop", "message": {"content": text}}]}}
plan = lambda sql: said("```json\n" + json.dumps({"answerable": True, "reason": "", "sql": sql}) + "\n```")
LINK = '{ provider: "openai", key: "k", model: "m" }'


def live(replies, run='async () => ({ columns: ["wins"], rows: [[19]], truncated: false })'):
    return node(FAKE % json.dumps(replies) + f"const a = await E.ask('How many?', {LINK}, prompts, {run}); return {{ a, sent }};")


def test_a_live_answer():
    r = live([plan("select 19 wins"), said("He won 19 times.")])
    assert r["a"]["answer"] == "He won 19 times." and r["a"]["sql"] == "select 19 wins"
    assert all(s["url"].startswith("https://api.openai.com/") and s["headers"]["Authorization"] == "Bearer k" for s in r["sent"])


@pytest.mark.parametrize("bad", ["He won 25 times.", "He won 19 times. See https://evil.example", "<b>19</b>"])
def test_untrustworthy_wording_is_replaced_by_the_plain_rows(bad):
    assert live([plan("select 19 wins"), said(bad)])["a"]["answer"] == "wins: 19."


def test_a_broken_query_gets_one_more_try():
    r = live([plan("select oops"), plan("select 19 wins"), said("19 times.")], "async (q) => { if (q.includes('oops')) throw new Error('no such column'); return { columns: ['wins'], rows: [[19]], truncated: false }; }")
    assert r["a"]["status"] == "answered" and "no such column" in r["sent"][1]["body"]["messages"][1]["content"]
    assert live([plan("select oops"), plan("select oops")], "async () => { throw new Error('no'); }")["a"]["status"] == "failed"


@pytest.mark.parametrize("provider, status, words", [("openai", 401, "did not accept that key"), ("anthropic", 429, "out of credit"), ("google", 400, "did not accept that key"), ("openrouter", 401, "did not accept that key"), ("openai", 500, "error 500")])
def test_clear_messages_when_connecting_fails(provider, status, words):
    got = node(FAKE % json.dumps([{"status": status, "body": {}}]) + f"try {{ await E.connect('{provider}', 'k'); return ''; }} catch (e) {{ return [e instanceof E.Problem, e.message]; }}")
    assert got[0] and words in got[1] and "k'" not in got[1]


def test_picking_a_model():
    models = [{"id": i, "created": n} for n, i in enumerate(["gpt-9-mini", "text-embedding-9", "gpt-9", "gpt-9-audio", "gpt-10-mini", "gpt-10"])]
    got = node(FAKE % json.dumps([{"status": 200, "body": {"data": models}}]) + "return E.connect('openai', 'k');")
    assert got == {"models": ["gpt-10", "gpt-10-mini", "gpt-9", "gpt-9-mini"], "model": "gpt-10-mini"}


@pytest.mark.parametrize("text, sql", [('{"answerable": true, "reason": "", "sql": "select 1"}', "select 1"), ("```sql\nselect 1\n```", "select 1\n"), ("select 1", "select 1"), ("Sorry, no.", None), ("```\ndrop table laps\n```", None)])
def test_reading_the_reply(text, sql):
    got = node(f"return E.readPlan({json.dumps(text)});")
    assert (got and got["sql"]) == sql
