// Live answers with the visitor's own key. Requests go straight from the browser to the provider they pick,
// and the query runs on a copy of the database in the browser. The key never reaches this site.
// The checks on the answer match dataprix/engineer/ask.py; tests/test_live_answers.py compares the two.

const MAX_TOKENS = 4000;
const chat = (base, extra = {}) => ({
  models: `${base}/models`, send: `${base}/chat/completions`,
  headers: (key) => ({ Authorization: `Bearer ${key}` }),
  body: (model, system, user) => ({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], ...extra }),
  read: (d) => ({ text: d.choices?.[0]?.message?.content, done: [undefined, null, "stop"].includes(d.choices?.[0]?.finish_reason) }),
});

export const PROVIDERS = {
  openai: { name: "OpenAI", keys: "https://platform.openai.com/api-keys", ...chat("https://api.openai.com/v1", { max_completion_tokens: MAX_TOKENS }),
    keep: (id) => /^(gpt|o\d)/.test(id) && !/audio|realtime|transcribe|tts|image|search|instruct|codex|embedding/.test(id), prefer: /mini/ },
  google: { name: "Google Gemini", keys: "https://aistudio.google.com/apikey", ...chat("https://generativelanguage.googleapis.com/v1beta/openai", { max_tokens: MAX_TOKENS }),
    keep: (id) => /gemini/.test(id) && !/embedding|image|tts|live|audio|vision|computer/.test(id), prefer: /flash(?!.*lite)/ },
  anthropic: { name: "Anthropic", keys: "https://platform.claude.com/settings/keys", models: "https://api.anthropic.com/v1/models?limit=100", send: "https://api.anthropic.com/v1/messages",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }),
    body: (model, system, user) => ({ model, max_tokens: MAX_TOKENS, system, messages: [{ role: "user", content: user }] }),
    read: (d) => ({ text: d.content?.filter((b) => b.type === "text").map((b) => b.text).join(""), done: d.stop_reason === "end_turn" }),
    keep: () => true, prefer: /haiku/ },
  openrouter: { name: "OpenRouter", keys: "https://openrouter.ai/settings/keys", ...chat("https://openrouter.ai/api/v1", { max_tokens: MAX_TOKENS }), check: "https://openrouter.ai/api/v1/key",
    keep: () => true, prefer: /^openrouter\/auto$/ },
};

/** An error whose message can be shown to the visitor as it is. */
export class Problem extends Error {}

async function call(url, key, provider, body) {
  let r;
  try {
    r = await fetch(url, { method: body ? "POST" : "GET", headers: { ...provider.headers(key), ...(body && { "Content-Type": "application/json" }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(90_000), referrerPolicy: "no-referrer", credentials: "omit" });
  } catch (e) {
    throw new Problem(e?.name === "TimeoutError" ? `${provider.name} took too long. Try again, or pick a faster model.` : `Could not reach ${provider.name}. Check your connection, and any ad blocker.`);
  }
  if (r.ok) return r.json();
  if (r.status === 401 || r.status === 403 || (r.status === 400 && provider === PROVIDERS.google && !body)) throw new Problem(`${provider.name} did not accept that key. Check that you copied all of it.`);
  if (r.status === 402 || r.status === 429) throw new Problem(`${provider.name} says this key is out of credit or over its limit.`);
  if (r.status === 404) throw new Problem("This key cannot use that model. Pick another one.");
  throw new Problem(`${provider.name} could not answer (error ${r.status}). Try again, or pick another model.`);
}

/** Check the key and list the models it can use, best cheap choice first. */
export async function connect(id, key) {
  const p = PROVIDERS[id];
  if (p.check) await call(p.check, key, p); // its model list is public, so the key needs its own check
  const list = (await call(p.models, key, p)).data ?? [];
  const ids = [...list].sort((a, b) => String(b.created ?? b.created_at ?? "").localeCompare(String(a.created ?? a.created_at ?? ""), undefined, { numeric: true })).map((m) => m.id.replace(/^models\//, "")).filter(p.keep);
  if (!ids.length) throw new Problem("This key cannot use any suitable models.");
  return { models: ids, model: ids.find((x) => p.prefer.test(x)) ?? ids[0] };
}

async function complete(link, system, user) {
  const p = PROVIDERS[link.provider], out = p.read(await call(p.send, link.key, p, p.body(link.model, system, user)));
  if (!out.text || !out.done) throw new Problem("The reply was cut short. Try again, or pick another model.");
  return out.text;
}

const WORDS = "two three four five six seven eight nine ten eleven twelve".split(" ");
const UNWANTED = /https?:|www\.|@|[a-z0-9]\.[a-z]{2,}|[<>`[\]]/i;

export function numbers(text) {
  const t = text.replace(new RegExp(`\\b(${WORDS.join("|")})\\b`, "gi"), (w) => String(WORDS.indexOf(w.toLowerCase()) + 2));
  return [...t.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)].map((m) => m[0].replaceAll(",", ""));
}

/** True if every number in the answer is in the rows (allowing rounding) or in the question. */
export function grounded(answer, question, rows) {
  const known = [rows.length];
  for (const v of [question, ...rows.flat()]) typeof v === "number" ? known.push(Math.abs(v)) : v != null && typeof v !== "boolean" && known.push(...numbers(String(v)).map(Number));
  return numbers(answer).every((n) => known.some((k) => Math.abs(k - Number(n)) <= 0.5 * 10 ** -(n.split(".")[1]?.length ?? 0) + 1e-9));
}

export function plainAnswer(columns, rows) {
  return rows.length === 1 ? columns.map((c, i) => `${c.replaceAll("_", " ")}: ${rows[0][i]}`).join("; ") + "." : `The database returned ${rows.length} rows, shown below.`;
}

/** The model's plan as { answerable, sql }. Some models send bare SQL instead of the JSON they were asked for. */
export function readPlan(text) {
  try { const p = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); return typeof p.answerable === "boolean" ? p : null; } catch { /* not JSON */ }
  const sql = text.match(/```(?:sql)?\s*([\s\S]+?)```/i)?.[1] ?? text;
  return /^\s*(select|with)\b/i.test(sql) ? { answerable: true, sql } : null;
}

/** Question in, checked answer out. `run` runs one query and returns { columns, rows, truncated }. */
export async function ask(question, link, prompts, run, tell = () => {}) {
  const base = `Question from a visitor: ${JSON.stringify(question)}`; let user = base, sql = null, result = null;
  for (let i = 0; i < 2 && !result; i++) {
    tell("Writing the query");
    const plan = readPlan(await complete(link, prompts.write_sql, user));
    if (!plan) continue;
    if (!plan.answerable) return { question, status: "cannot_answer", answer: "The race data here cannot answer that. It covers laps, tyres, pit stops, safety cars and results.", sql: null, columns: [], rows: [] };
    sql = String(plan.sql ?? "").trim();
    tell("Running it on the race data");
    try { result = await run(sql); } catch (e) { user = `${base}\n\nYour last query was:\n${sql}\n\nIt failed: ${String(e?.message ?? e).slice(0, 300)}\nFix it, and reply with the same JSON as before.`; }
  }
  if (!result) return { question, status: "failed", answer: "That did not turn into a working query. Try wording it another way.", sql, columns: [], rows: [] };
  if (!result.rows.some((r) => r.some((v) => v !== null))) return { question, status: "no_rows", answer: "Nothing in the race data matches that question.", sql, ...result };
  tell("Wording the answer");
  let answer = "";
  try { answer = (await complete(link, prompts.word_answer, JSON.stringify({ question, columns: result.columns, rows: result.rows.slice(0, 30), total_rows: result.rows.length, more_rows_exist: result.truncated }))).split(/\s+/).join(" ").trim(); } catch (e) { if (!(e instanceof Problem)) throw e; }
  const ok = answer && answer.length <= prompts.max_answer && !UNWANTED.test(answer) && grounded(answer, question, result.rows);
  return { question, status: "answered", answer: ok ? answer : plainAnswer(result.columns, result.rows), sql, ...result };
}
