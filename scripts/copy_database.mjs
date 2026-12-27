// Puts the race database, and DuckDB for the browser, where the site can serve them.
import { copyFileSync, mkdirSync } from "node:fs";

const from = "node_modules/@duckdb/duckdb-wasm/dist", to = "public/duckdb";
mkdirSync(to, { recursive: true });
for (const f of ["duckdb-eh.wasm", "duckdb-browser-eh.worker.js"]) copyFileSync(`${from}/${f}`, `${to}/${f}`);
copyFileSync("data/dataprix.duckdb", `${to}/dataprix.duckdb`);
