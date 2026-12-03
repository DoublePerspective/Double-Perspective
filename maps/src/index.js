// Serves canada.json and packs/*.pmtiles from the private R2 bucket.
// Cached at Cloudflare's edge so repeat downloads don't touch R2 at all.
let brake = { at: 0, paused: true };
let budgetSchemaReady = false;
// One reservation per R2 read, including HEAD and conditional requests.
// A D1 failure must stop R2 access. Cached files do not spend this budget.
const ROLLING_R2_READ_CAP = 9_000_000;
async function reserveR2Read(env) {
  try {
    if (!budgetSchemaReady) {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS map_read_budget (period TEXT PRIMARY KEY, used INTEGER NOT NULL)").run();
      budgetSchemaReady = true;
    }
    // Any 32-day window covers a full monthly billing cycle, even when it
    // starts mid-month. Keep legacy YYYY-MM rows conservatively during migration.
    const period = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.parse(period + "T00:00:00Z") - 31 * 86400_000).toISOString().slice(0, 10);
    const row = await env.DB.prepare("INSERT INTO map_read_budget (period, used) SELECT ?, 1 WHERE (SELECT COALESCE(SUM(used), 0) FROM map_read_budget WHERE period >= ? AND (period >= ? OR length(period) = 7)) < ? ON CONFLICT(period) DO UPDATE SET used = used + 1 RETURNING used")
      .bind(period, cutoff.slice(0, 7), cutoff, ROLLING_R2_READ_CAP).first();
    return row != null;
  } catch { return false; }
}

function paused() {
  return new Response("Map downloads are paused. Installed maps keep working.", {
    status: 503, headers: { "Retry-After": "3600", "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function downloadsPaused(env) {
  if (Date.now() - brake.at < 60_000) return brake.paused;
  try {
    const month = new Date().toISOString().slice(0, 7);
    const g = await env.DB.prepare("SELECT until FROM guard WHERE name = 'downloads'").first();
    brake = { at: Date.now(), paused: !!(g && g.until > month) };
  } catch {
    brake = { at: Date.now(), paused: true };
  }
  return brake.paused;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    const key = url.pathname.slice(1);
    if (!(key === "canada.json" || /^packs\/[a-z]{2,8}-[0-9a-f]{12}\.pmtiles$/.test(key))) return new Response("Not found", { status: 404 });
    if (await downloadsPaused(env)) {
      return paused();
    }
    const cache = caches.default;
    const cacheKey = new Request(url.origin + "/" + key, { method: "GET" });
    const range = req.headers.get("Range");
    if (range && !/^bytes=\d+-(?:\d+)?$/.test(range)) return new Response("Invalid range", { status: 416 });
    if (!range) {
      const hit = await cache.match(cacheKey);
      if (hit) return req.method === "HEAD" ? new Response(null, hit) : hit;
    }
    if (!await reserveR2Read(env)) return paused();
    const obj = req.method === "HEAD" ? await env.MAPS.head(key) : await env.MAPS.get(key, { range: req.headers, onlyIf: req.headers });
    if (!obj) return new Response("Not found", { status: 404 });
    const h = new Headers();
    obj.writeHttpMetadata(h);
    h.set("ETag", obj.httpEtag);
    h.set("Accept-Ranges", "bytes");
    h.set("Access-Control-Allow-Origin", "*");
    if (!h.has("Cache-Control")) h.set("Cache-Control", key === "canada.json" ? "public, max-age=300" : "public, max-age=31536000, immutable");
    if (req.method === "HEAD") {
      h.set("Content-Length", String(obj.size));
      return new Response(null, { status: 200, headers: h });
    }
    if (!obj.body) return new Response(null, { status: 304, headers: h }); // If-None-Match matched
    if (range && obj.range) {
      const r = obj.range, start = r.offset ?? obj.size - r.suffix, len = r.length ?? obj.size - start;
      h.set("Content-Range", `bytes ${start}-${start + len - 1}/${obj.size}`);
      h.set("Content-Length", String(len));
      return new Response(obj.body, { status: 206, headers: h });
    }
    h.set("Content-Length", String(obj.size));
    const res = new Response(obj.body, { headers: h });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  },
};

