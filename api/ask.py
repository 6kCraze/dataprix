"""POST /api/ask {"question": "..."} -> the race engineer's answer, as JSON. A Vercel Python function.

What the limits here can and cannot do
--------------------------------------
The per-visitor limit and the daily spend cap live in this process's memory. Vercel may run several copies of this
function at once, each with its own counters, and a new copy or a restart begins again at zero. So:
- they do stop one visitor hammering one warm copy, and a runaway loop inside it;
- they do NOT guarantee a maximum for the whole site. The true daily ceiling is DAILY_USD times the number of copies
  started that day. People sharing one address (an office, a phone network) also share one allowance.
The real ceiling must be set outside this code: a monthly spend limit on the key with whoever provides the model,
with a small prepaid balance and automatic top-up off. Vercel's firewall can add a site-wide rate limit. For exact
counts, move `visits` and `spend` to a shared store such as Redis.

Visitor addresses are hashed with a random salt that is never saved. Questions are not logged.
"""
import hashlib
import json
import os
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from boxbox.engineer import guard  # noqa: E402
from boxbox.engineer.ask import ask, build_prompt, clean  # noqa: E402
from boxbox.engineer.models import ModelError, from_settings  # noqa: E402

PER_MINUTE = 5
PER_DAY = 40
DAILY_USD = float(os.environ.get("BOXBOX_DAILY_USD", "0.50"))
RESERVE_USD = 0.01  # held while a question runs: more than its worst case of three full-length replies
MAX_BODY = 4096
MAX_VISITORS = 10_000

lock = threading.Lock()
salt = secrets.token_bytes(16)
visits = {}  # hashed address -> times of recent questions
spend = {"day": None, "usd": 0.0}
ready = {}  # database, prompt and model, opened once per copy


def allow_visitor(address, now):
    """Count this question against the visitor. False if they are over a limit."""
    who = hashlib.sha256(salt + address.encode()).digest()
    with lock:
        if who not in visits and len(visits) >= MAX_VISITORS:
            for key in [k for k, times in visits.items() if times[-1] < now - 86400]:
                del visits[key]
            if len(visits) >= MAX_VISITORS:
                return False
        recent = [t for t in visits.get(who, []) if t > now - 86400]
        if len(recent) >= PER_DAY or sum(t > now - 60 for t in recent) >= PER_MINUTE:
            return False
        visits[who] = recent + [now]
        return True


def reserve(now):
    """Set money aside before asking, so questions running together cannot overshoot the cap."""
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    with lock:
        if spend["day"] != day:
            spend.update(day=day, usd=0.0)
        if spend["usd"] + RESERVE_USD > DAILY_USD:
            return False
        spend["usd"] += RESERVE_USD
        return True


def settle(cost):
    """Swap the reservation for the real cost."""
    with lock:
        spend["usd"] = max(0.0, spend["usd"] + cost - RESERVE_USD)


def setup():
    with lock:
        if not ready:
            con = guard.connect(os.environ.get("BOXBOX_DB", ROOT / "data" / "boxbox.duckdb"))
            ready.update(model=from_settings(), prompt=build_prompt(con), con=con)
    return ready


def respond(content_type, body, address, now=None):
    """The whole request, without the web server. Returns (status code, reply)."""
    now = now or time.time()
    if content_type.split(";")[0].strip().lower() != "application/json":
        return 415, {"error": "Send JSON."}  # also stops other sites posting here from a visitor's browser
    if len(body) > MAX_BODY:
        return 413, {"error": "That is too long."}
    try:
        question = clean(json.loads(body)["question"])
    except (KeyError, TypeError, json.JSONDecodeError, UnicodeDecodeError, RecursionError):
        return 400, {"error": "Please send a question."}
    except ValueError as e:
        return 400, {"error": str(e)}
    if not allow_visitor(address, now):
        return 429, {"error": "That is a lot of questions. Please try again later."}
    try:
        s = setup()
    except Exception:
        return 503, {"error": "The race engineer is not available right now."}
    if not reserve(now):
        return 503, {"error": "The race engineer has reached today's budget. Please come back tomorrow."}
    try:
        result = ask(question, s["con"].cursor(), s["model"], s["prompt"])
    except ModelError:  # the reservation stays spent, because a failed call may still be billed
        return 502, {"error": "The race engineer did not reply. Please try again."}
    except Exception:
        return 500, {"error": "Something went wrong."}
    settle(result.pop("cost_usd"))
    return 200, result


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
        except ValueError:
            size = 0
        body = self.rfile.read(min(max(size, 0), MAX_BODY + 1))
        # Vercel sets this header itself and overwrites anything the visitor sends.
        address = self.headers.get("x-vercel-forwarded-for") or self.client_address[0]
        self.reply(*respond(self.headers.get("Content-Type", ""), body, address))

    def do_GET(self):
        self.reply(405, {"error": "Use POST."})

    def reply(self, code, data):
        out = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *args):
        """Keep visitor addresses out of the logs."""
