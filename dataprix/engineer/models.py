"""The text model that turns a question into SQL and words the result. Any service that speaks the common
chat-completions format will do, on this machine or hosted. It is chosen by settings, not by code:

  MODEL_URL      where to send requests, ending in /chat/completions
  MODEL_NAME     which model to ask for
  MODEL_KEY      the key, if the service needs one
  MODEL_PRICES   dollars per million tokens in and out, such as "0.10,0.50"; needed for the daily spending cap
  MODEL_OPTIONS  extra request fields as JSON, if the model needs any
"""
import json
import os
import urllib.request
from dataclasses import dataclass

MAX_TOKENS = 3000


class ModelError(Exception):
    """The model gave no usable reply."""


@dataclass
class Reply:
    text: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0


class Model:
    def __init__(self, url, name, key="", prices=(0.0, 0.0), options=None, timeout=25):
        if key and not url.startswith("https://"):
            raise ModelError("a key is only sent over https")
        self.url, self.name, self.key, self.prices, self.options, self.timeout = url, name, key, prices, options or {}, timeout

    def complete(self, system, user, schema=None):
        body = {"model": self.name, "max_tokens": MAX_TOKENS, **self.options,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        if schema:
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "reply", "strict": True, "schema": schema}}
        headers = {"Content-Type": "application/json"} | ({"Authorization": f"Bearer {self.key}"} if self.key else {})
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url, json.dumps(body).encode(), headers), timeout=self.timeout) as r:
                d = json.load(r)
            choice, used = d["choices"][0], d.get("usage") or {}
            text = choice["message"]["content"]
        except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
            raise ModelError(type(e).__name__) from e  # never the message: it can hold request details
        if choice.get("finish_reason") not in ("stop", None) or not text:
            raise ModelError(f"stopped early: {choice.get('finish_reason')}")
        sent, got = used.get("prompt_tokens", 0), used.get("completion_tokens", 0)
        return Reply(text, sent, got, (sent * self.prices[0] + got * self.prices[1]) / 1e6)


def from_settings(timeout=25):
    """The model named in the environment. A paid one must come with prices, or the spending cap could not work."""
    get = os.environ.get
    if not (get("MODEL_URL") and get("MODEL_NAME")):
        raise ModelError("MODEL_URL and MODEL_NAME are not set")
    prices = tuple(float(p) for p in get("MODEL_PRICES", "0,0").split(","))
    if get("MODEL_KEY") and sum(prices) <= 0:
        raise ModelError("MODEL_PRICES is needed when MODEL_KEY is set")
    return Model(get("MODEL_URL"), get("MODEL_NAME"), get("MODEL_KEY", ""), prices, json.loads(get("MODEL_OPTIONS", "{}")), timeout)
