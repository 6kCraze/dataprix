// The page may only talk to this site and to the four services a visitor's own key can be used with.
// So even if something hostile got into the page, it could not send a key anywhere else.
const connect = ["'self'", "blob:", "data:", "https://api.openai.com", "https://generativelanguage.googleapis.com", "https://api.anthropic.com", "https://openrouter.ai"];
const dev = process.env.NODE_ENV === "development" ? ["ws:"] : [];

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true, devIndicators: false,
  async headers() {
    return [
      { source: "/:path*", headers: [
        { key: "Content-Security-Policy", value: `connect-src ${[...connect, ...dev].join(" ")}; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'` },
        { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
      { source: "/duckdb/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  },
};
