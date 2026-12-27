"use client";
import type { AsyncDuckDB, AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import type { Result } from "./engineer.mjs";

const ROWS = 200, SECONDS = 20;
let opening: Promise<{ db: AsyncDuckDB; con: AsyncDuckDBConnection; worker: Worker }> | null = null;

/** The race database, running in this browser. It is downloaded once, on the first live question. */
export function openDatabase() {
  return (opening ??= (async () => {
    const duckdb = await import("@duckdb/duckdb-wasm"), worker = new Worker("/duckdb/duckdb-browser-eh.worker.js");
    const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
    const [file] = await Promise.all([fetch("/duckdb/dataprix.duckdb").then((r) => { if (!r.ok) throw new Error("download failed"); return r.arrayBuffer(); }), db.instantiate(`${location.origin}/duckdb/duckdb-eh.wasm`)]);
    await db.registerFileBuffer("dataprix.duckdb", new Uint8Array(file));
    await db.open({ path: "dataprix.duckdb", accessMode: duckdb.DuckDBAccessMode.READ_ONLY, query: { castBigIntToDouble: true, castDecimalToDouble: true, castTimestampToDate: true } });
    const con = await db.connect();
    await con.query("SET enable_external_access = false"); // queries can see these tables and nothing else
    await con.query("SET lock_configuration = true");
    return { db, con, worker };
  })().catch((e) => { opening = null; throw e; }));
}

export async function run(sql: string): Promise<Result> {
  const text = sql.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(text) || text.includes(";")) throw new Error("Only a single SELECT is allowed.");
  const { con, worker } = await openDatabase(); let timer = 0;
  const late = new Promise<never>((_, no) => { timer = window.setTimeout(() => { worker.terminate(); opening = null; no(new Error("The query took too long.")); }, SECONDS * 1000); });
  try {
    const t = await Promise.race([con.query(text), late]), columns = t.schema.fields.map((f) => f.name);
    const cols = columns.map((_, i) => ({ data: t.getChildAt(i), date: /^(Date|Timestamp)/.test(String(t.schema.fields[i].type)) }));
    const rows = Array.from({ length: Math.min(ROWS, t.numRows) }, (_, k) => cols.map(({ data, date }) => { const v = data?.get(k); return tidy(date && v != null ? new Date(Number(v)) : v); }));
    return { columns, rows, truncated: t.numRows > ROWS };
  } finally { clearTimeout(timer); }
}

function tidy(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return typeof v === "string" || typeof v === "boolean" ? v : String(v);
}
