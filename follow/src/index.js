// dp-follow: check-ins and follower alerts for Gravel & Pavement Scout.
// Design: FOLLOW_API.md in this folder. No accounts: each phone registers once and
// keeps a random secret token; only its SHA-256 is stored. Followers use either the app
// (an invite link redeemed by another registered phone) or a private web link.

import { PAGE_HTML, PAGE_JS, PAGE_CSS, SW_JS, GONE_HTML, invitePage } from "./page.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const KEEP_AFTER_RIDE = 7 * DAY;     // positions are deleted 7 days after a ride ends
const LINK_AFTER_RIDE = 12 * HOUR;   // a "this ride only" link stops working 12 h after the ride ends
const STALE_RIDE = 48 * HOUR;        // a ride never ended is treated as ended 48 h after its last check-in
const INTERVALS = [15, 30, 60];
const KINDS = ["start", "move", "stop", "fuel", "restaurant", "camp", "pause", "ok", "battery", "no_answer", "help", "end"];
const MAX_POINTS_PER_POST = 200;
const MAX_ACTIVE_LINKS = 20;
const GROUP_LIFE = DAY;              // a group ride and everything in it is gone 24 h after it was made
const GROUP_MAX = 20;
const GROUP_WRONG_CODES = 10;        // wrong join codes a phone may try in an hour
const GROUP_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I/L: codes are read out loud
const GROUP_INVITE = /^\/g\/([A-HJKMNP-Z2-9]{6})$/i; // the letters above, as a link
const JOLT_WAIT = 3 * 60_000; // the app's own countdown is one minute
const CLOCK_SLACK = 30_000; // phone and server clocks
const RODE_ON_METRES = 100; // further than a parked phone's GPS wanders
const ALARMS = ["no_answer", "help", "jolt"];
const metresApart = (a, b) => Math.hypot((b.lat - a.lat) * 111_000, (b.lon - a.lon) * 111_000 * Math.cos(a.lat * Math.PI / 180));
const GROUP_ROUTE_MAX = 60_000;      // characters of a shared route (Google encoded polyline)

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",            // a link token must never leak to Google Maps etc.
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Strict-Transport-Security": "max-age=31536000",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "geolocation=(), camera=(), microphone=()",
};

export default {
  async fetch(request, env, ctx) {
    try {
      await ensureSchema(env);
      return await route(request, env, ctx);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "server error" }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    await ensureSchema(env);
    await checkJolts(env, Date.now());
    // Overdue rides and the clean-up only need a look every five minutes.
    if (event.cron && new Date(event.scheduledTime).getUTCMinutes() % 5 !== 0) return;
    await checkOverdue(env);
    await cleanUp(env);
  },
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------------------------------------------------------------- routing

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/" && method === "GET") return text("Gravel & Pavement Scout check-ins. Nothing to see here.\n");
  if (path === "/robots.txt") return text("User-agent: *\nDisallow: /\n");
  if (path === "/api/vapid" && method === "GET") return json({ publicKey: (await vapidKeys(env)).publicKey });
  // Public: is early access on (everything unlocked for everyone)? Lets the app decide without registering.
  if (path === "/api/plan" && method === "GET") {
    const config = (await setting(env, "free_limits")) || { enforced: false };
    return json({ earlyAccess: !config.enforced });
  }

  // Follower web page (token in the path; the page reads it from location).
  let m = path.match(/^\/f\/([A-Za-z0-9_-]{43})$/);
  if (m && method === "GET") {
    const link = await findLink(env, m[1]);
    if (!link) return html(GONE_HTML, 410);
    return html(PAGE_HTML, 200);
  }
  // A group ride invite. The page only offers to open the app, which asks before joining; it does not
  // check the code, so it can't be used to guess which codes exist.
  m = path.match(GROUP_INVITE);
  if (m && method === "GET") return html(invitePage(m[1].toUpperCase()), 200);
  if (path === "/f/app.js") return asset(PAGE_JS, "text/javascript; charset=utf-8");
  if (path === "/f/style.css") return asset(PAGE_CSS, "text/css; charset=utf-8");
  if (path === "/f/sw.js") return asset(SW_JS, "text/javascript; charset=utf-8", { "Service-Worker-Allowed": "/f/" });

  m = path.match(/^\/api\/f\/([A-Za-z0-9_-]{43})(\/push)?$/);
  if (m) {
    const link = await findLink(env, m[1]);
    if (!link) return json({ error: "expired" }, 410);
    if (!m[2] && method === "GET") return json(await followerView(env, link));
    if (m[2] && method === "POST") return addWebPush(env, link, await body(request));
    if (m[2] && method === "DELETE") return removeWebPush(env, link, await body(request));
    fail(405, "method not allowed");
  }

  // Official closures from the 511 systems that need a developer key (kept here, never in the app).
  if (path === "/api/closures" && method === "GET") return closures(env, ctx, url);

  // Road reports are public to read (no account needed just to see them on the map).
  if (path === "/api/reports" && method === "GET") return listReports(env, url);

  // Everything else is the app, authenticated with the rider token.
  if (path === "/api/riders" && method === "POST") return registerRider(env, await body(request));

  const rider = await authRider(env, request);
  if (path === "/api/riders/me" && method === "PUT") return updateRider(env, rider, await body(request));
  if (path === "/api/riders/me" && method === "DELETE") return deleteRider(env, rider);
  if (path === "/api/pro" && method === "POST") return verifyPro(env, rider, await body(request));

  if (path === "/api/rides" && method === "POST") return startRide(env, rider, await body(request));
  m = path.match(/^\/api\/rides\/(\d+)\/(checkins|pause|alert|end|route|jolt)$/);
  if (m && method === "POST") {
    const ride = await ownRide(env, rider, Number(m[1]));
    const data = await body(request);
    if (m[2] === "checkins") return postCheckins(env, ride, data);
    if (m[2] === "pause") return pauseRide(env, ride, data);
    if (m[2] === "alert") return alertNow(env, ride, data);
    if (m[2] === "route") return setRoute(env, ride, data);
    if (m[2] === "jolt") return joltRide(env, ride, data);
    return endRide(env, ride, data);
  }

  if (path === "/api/links" && method === "GET") return listLinks(env, rider);
  if (path === "/api/links" && method === "POST") return createLink(env, rider, await body(request));
  m = path.match(/^\/api\/links\/(\d+)$/);
  if (m && method === "DELETE") return revokeLink(env, rider, Number(m[1]));

  m = path.match(/^\/api\/follow\/([A-Za-z0-9_-]{43})$/);
  if (m && method === "POST") return followWithLink(env, rider, m[1]);
  if (path === "/api/following" && method === "GET") return listFollowing(env, rider);
  m = path.match(/^\/api\/following\/(\d+)$/);
  if (m && method === "DELETE") return unfollow(env, rider, Number(m[1]));
  if (path === "/api/reports" && method === "POST") return addReport(env, rider, await body(request));
  m = path.match(/^\/api\/reports\/(\d+)\/(still|gone|flag)$/);
  if (m && method === "POST") return voteReport(env, rider, Number(m[1]), m[2]);
  m = path.match(/^\/api\/reports\/(\d+)$/);
  if (m && method === "DELETE") return deleteReport(env, rider, Number(m[1]));
  if (path === "/api/route-reports" && method === "POST") return addRouteReport(env, rider, await body(request));
  if (path === "/api/group" && method === "POST") return createGroup(env, rider);
  if (path === "/api/group" && method === "GET") return json(await groupView(env, rider));
  if (path === "/api/group" && method === "DELETE") return leaveGroup(env, rider);
  if (path === "/api/group/join" && method === "POST") return joinGroup(env, rider, await body(request));
  if (path === "/api/group/position" && method === "POST") return groupPosition(env, rider, await body(request));
  if (path === "/api/group/route" && method === "POST") return setGroupRoute(env, rider, await body(request));
  if (path === "/api/group/route" && method === "GET") return groupRoute(env, rider);
  if (path === "/api/group/alert" && method === "POST") return groupAlert(env, rider, await body(request));
  if (path === "/api/followers" && method === "GET") return listFollowers(env, rider);
  m = path.match(/^\/api\/followers\/(\d+)$/);
  if (m && method === "DELETE") return removeFollower(env, rider, Number(m[1]));

  fail(404, "not found");
}

// ---------------------------------------------------------------- schema & settings

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS jolts (ride_id INTEGER PRIMARY KEY, t INTEGER NOT NULL, lat REAL, lon REAL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS riders (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'en', fcm_token TEXT, created INTEGER NOT NULL, seen INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS rides (id INTEGER PRIMARY KEY AUTOINCREMENT, rider_id INTEGER NOT NULL, started INTEGER NOT NULL, ended INTEGER, interval_min INTEGER NOT NULL, expected_return INTEGER, last_at INTEGER NOT NULL, last_lat REAL, last_lon REAL, last_kind TEXT, battery INTEGER, pause_until INTEGER, pause_kind TEXT, nonews_sent INTEGER NOT NULL DEFAULT 0, alarm_sent INTEGER NOT NULL DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS rides_rider ON rides (rider_id, started)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS rides_open ON rides (ended)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS points (ride_id INTEGER NOT NULL, t INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, kind TEXT NOT NULL, note TEXT, PRIMARY KEY (ride_id, t, kind))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS links (id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, rider_id INTEGER NOT NULL, ride_id INTEGER, label TEXT, created INTEGER NOT NULL, revoked INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS links_rider ON links (rider_id)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS follows (id INTEGER PRIMARY KEY AUTOINCREMENT, rider_id INTEGER NOT NULL, follower_id INTEGER NOT NULL, link_id INTEGER NOT NULL, created INTEGER NOT NULL, UNIQUE (rider_id, follower_id))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS follows_follower ON follows (follower_id)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS webpush (id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)"),
    // Road-following path between check-ins: one row per check-in, Google encoded polyline (precision 5).
    env.DB.prepare("CREATE TABLE IF NOT EXISTS tracks (ride_id INTEGER NOT NULL, t INTEGER NOT NULL, poly TEXT NOT NULL, PRIMARY KEY (ride_id, t))"),
    // The route the rider is following (Google encoded polyline, simplified), shown dashed on the follower page.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS ride_routes (ride_id INTEGER PRIMARY KEY, poly TEXT NOT NULL, updated INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"),
    // Google Play subscriptions, checked with the Play Developer API. The purchase token itself is not kept, only its hash.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS subscriptions (token_hash TEXT PRIMARY KEY, rider_id INTEGER NOT NULL, product TEXT NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, updated INTEGER NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS subscriptions_rider ON subscriptions (rider_id)"),
    // Each time a purchase moves to another rider (a reinstall restores it under a new rider), for the move limit.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS subscription_moves (token_hash TEXT NOT NULL, from_rider INTEGER NOT NULL, to_rider INTEGER NOT NULL, t INTEGER NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS subscription_moves_token ON subscription_moves (token_hash, t)"),
    // Road reports from riders: fixed kinds only (no free text), shown to everyone without who sent them, gone when they expire.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, rider_id INTEGER NOT NULL, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, created INTEGER NOT NULL, confirmed INTEGER NOT NULL, expires INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, flags INTEGER NOT NULL DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS reports_where ON reports (lat, lon)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS reports_rider ON reports (rider_id, created)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS report_votes (report_id INTEGER NOT NULL, rider_id INTEGER NOT NULL, vote TEXT NOT NULL, PRIMARY KEY (report_id, rider_id))"),
    // "This route was wrong" from the app: what went wrong, and only if the rider agreed, where (start, end, route line).
    // Read by the owner in the admin page to add test trips; deleted after 180 days or with the rider's data.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS route_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, rider_id INTEGER NOT NULL, created INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT, style TEXT, app_version INTEGER, km REAL, start_lat REAL, start_lon REAL, end_lat REAL, end_lon REAL, route TEXT)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS route_reports_rider ON route_reports (rider_id, created)"),
    // Group rides: a short join code, and only the latest position of each member (no history).
    env.DB.prepare("CREATE TABLE IF NOT EXISTS ride_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, expires INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS group_members (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, rider_id INTEGER NOT NULL UNIQUE, t INTEGER, lat REAL, lon REAL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS group_members_group ON group_members (group_id)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS group_tries (rider_id INTEGER NOT NULL, t INTEGER NOT NULL)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS group_tries_rider ON group_tries (rider_id, t)"),
    // One shared route per group (the latest one sent), and riders asking for help. Both go with their sender.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS group_routes (group_id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL, poly TEXT NOT NULL, updated INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS group_alerts (member_id INTEGER PRIMARY KEY, kind TEXT NOT NULL, t INTEGER NOT NULL)"),
  ]);
  schemaReady = true;
}

async function setting(env, key) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}
async function putSetting(env, key, value) {
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(key, JSON.stringify(value)).run();
}

/**
 * Free-plan limits are a server switch so early access can start or end without an app update.
 * settings.free_limits = {"enforced": false} (default) → everyone gets Pro behaviour.
 * Pro status itself will come from Google Play purchase verification (not built yet).
 */
async function limitsFor(env, rider) {
  const config = (await setting(env, "free_limits")) || { enforced: false };
  const sub = await env.DB.prepare("SELECT MAX(expires) AS until FROM subscriptions WHERE rider_id = ?").bind(rider.id).first();
  const proUntil = sub && sub.until > Date.now() ? sub.until : null;
  const pro = !config.enforced || proUntil !== null;
  // joltBackup: the app only reports jolts to a server that says it can act on them.
  const base = { earlyAccess: !config.enforced, proUntil, joltBackup: true };
  return pro
    ? { ...base, pro: true, intervals: INTERVALS, maxFollowers: 999, fullPath: true }
    : { ...base, pro: false, intervals: [30, 60], maxFollowers: 1, fullPath: false };
}

// ---------------------------------------------------------------- Pro (Google Play subscriptions)

const PRO_PRODUCTS = ["pro"];
/**
 * A purchase belongs to one rider at a time. Restoring it after a reinstall (a new rider) moves it and the old
 * rider loses Pro; more than MAX_MOVES moves in MOVE_WINDOW_MS means the token is being shared, so it is refused.
 */
const MAX_MOVES = 3;
const MOVE_WINDOW_MS = 30 * 24 * 3600 * 1000;
const VALID_STATES = ["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED"];

/** The app sends its Play purchase token after buying (and at each launch); the server asks Google whether it is valid. */
async function verifyPro(env, rider, data) {
  const productId = String(data.productId || "");
  const purchaseToken = String(data.purchaseToken || "");
  if (!PRO_PRODUCTS.includes(productId) || !/^[A-Za-z0-9._:-]{20,500}$/.test(purchaseToken)) fail(400, "bad purchase");
  if (!env.PLAY_SERVICE_ACCOUNT) return json({ error: "verification not configured", limits: await limitsFor(env, rider) }, 503);
  const account = JSON.parse(env.PLAY_SERVICE_ACCOUNT);
  const access = await googleAccessToken(account, "https://www.googleapis.com/auth/androidpublisher");
  const response = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${env.PACKAGE_NAME}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    { headers: { Authorization: `Bearer ${access}` } }
  );
  if (response.status === 400 || response.status === 404 || response.status === 410) fail(402, "purchase not found");
  if (!response.ok) fail(502, "Google Play did not answer");
  const purchase = await response.json();
  const tokenHash = await sha256(purchaseToken);
  const owner = await env.DB.prepare("SELECT rider_id FROM subscriptions WHERE token_hash = ?").bind(tokenHash).first();
  if (owner && owner.rider_id !== rider.id) {
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscription_moves WHERE token_hash = ? AND t > ?")
      .bind(tokenHash, Date.now() - MOVE_WINDOW_MS).first();
    if ((recent && recent.n) >= MAX_MOVES) fail(409, "purchase is linked to another rider");
    await env.DB.prepare("INSERT INTO subscription_moves (token_hash, from_rider, to_rider, t) VALUES (?, ?, ?, ?)")
      .bind(tokenHash, owner.rider_id, rider.id, Date.now()).run();
  }
  const item = (purchase.lineItems || []).find((line) => line.productId === productId);
  const expires = item ? Date.parse(item.expiryTime) : 0;
  const state = String(purchase.subscriptionState || "");
  const valid = VALID_STATES.includes(state) && expires > Date.now();
  await env.DB.prepare(
    "INSERT INTO subscriptions (token_hash, rider_id, product, expires, state, updated) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT (token_hash) DO UPDATE SET rider_id = excluded.rider_id, expires = excluded.expires, state = excluded.state, updated = excluded.updated"
  ).bind(tokenHash, rider.id, productId, valid ? expires : 0, state.replace("SUBSCRIPTION_STATE_", "").toLowerCase(), Date.now()).run();
  return json({ valid, expires: valid ? expires : null, limits: await limitsFor(env, rider) });
}

// ---------------------------------------------------------------- riders

async function registerRider(env, data) {
  const name = cleanText(data.name, 40) || "Rider";
  const lang = ["en", "fr", "es"].includes(data.lang) ? data.lang : "en";
  const token = randomToken();
  const now = Date.now();
  const row = await env.DB.prepare("INSERT INTO riders (token_hash, name, lang, created, seen) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(await sha256(token), name, lang, now, now).first();
  return json({ riderId: row.id, token }, 201);
}

async function authRider(env, request) {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) fail(401, "missing or invalid token");
  const rider = await env.DB.prepare("SELECT * FROM riders WHERE token_hash = ?").bind(await sha256(token)).first();
  if (!rider) fail(401, "unknown rider");
  const now = Date.now();
  if (now - rider.seen > HOUR) await env.DB.prepare("UPDATE riders SET seen = ? WHERE id = ?").bind(now, rider.id).run();
  return rider;
}

async function updateRider(env, rider, data) {
  const name = data.name !== undefined ? cleanText(data.name, 40) || rider.name : rider.name;
  const lang = ["en", "fr", "es"].includes(data.lang) ? data.lang : rider.lang;
  const fcm = data.fcmToken !== undefined ? cleanText(data.fcmToken, 4096) || null : rider.fcm_token;
  await env.DB.prepare("UPDATE riders SET name = ?, lang = ?, fcm_token = ? WHERE id = ?").bind(name, lang, fcm, rider.id).run();
  return json({ ok: true, limits: await limitsFor(env, rider) });
}

/** Deletes everything about this phone: rider, rides, positions, links, follows. */
async function deleteRider(env, rider) {
  const rides = "SELECT id FROM rides WHERE rider_id = ?1";
  const links = "SELECT id FROM links WHERE rider_id = ?1";
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM points WHERE ride_id IN (${rides})`).bind(rider.id),
    env.DB.prepare(`DELETE FROM tracks WHERE ride_id IN (${rides})`).bind(rider.id),
    env.DB.prepare(`DELETE FROM ride_routes WHERE ride_id IN (${rides})`).bind(rider.id),
    env.DB.prepare("DELETE FROM rides WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare(`DELETE FROM webpush WHERE link_id IN (${links})`).bind(rider.id),
    env.DB.prepare("DELETE FROM links WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM follows WHERE rider_id = ?1 OR follower_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM subscriptions WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM report_votes WHERE rider_id = ?1 OR report_id IN (SELECT id FROM reports WHERE rider_id = ?1)").bind(rider.id),
    env.DB.prepare("DELETE FROM reports WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM route_reports WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM group_members WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM group_tries WHERE rider_id = ?1").bind(rider.id),
    env.DB.prepare("DELETE FROM riders WHERE id = ?1").bind(rider.id),
    ...sweepGroupExtras(env),
  ]);
  return json({ ok: true });
}

// ---------------------------------------------------------------- "this route was wrong"

const ROUTE_REPORT_KINDS = ["wrong_turn", "closed", "private", "too_long", "surface", "guidance", "other"];
const ROUTE_REPORTS_PER_DAY = 10;

async function addRouteReport(env, rider, data) {
  const kind = ROUTE_REPORT_KINDS.includes(data.kind) ? data.kind : fail(400, "kind");
  const now = Date.now();
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM route_reports WHERE rider_id = ? AND created > ?").bind(rider.id, now - DAY).first();
  if (today.n >= ROUTE_REPORTS_PER_DAY) fail(429, "too many route reports today");
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
  const note = typeof data.note === "string" ? data.note.trim().slice(0, 300) : null;
  const style = ["PAVEMENT", "TWISTY", "BALANCED", "UNPAVED", "TRACK"].includes(data.style) ? data.style : null;
  // Places only when the rider ticked "include where" in the app.
  const where = data.where && typeof data.where === "object" ? data.where : null;
  const p = (v, lo, hi) => (where ? num(v, lo, hi) : null);
  const route = where && typeof where.route === "string" && /^[\x3f-\x7e]{2,20000}$/.test(where.route) ? where.route : null;
  await env.DB.prepare("INSERT INTO route_reports (rider_id, created, kind, note, style, app_version, km, start_lat, start_lon, end_lat, end_lon, route) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(rider.id, now, kind, note || null, style, num(data.appVersion, 1, 100000), num(data.km, 0, 20000),
      p(where?.startLat, 40, 84), p(where?.startLon, -142, -50), p(where?.endLat, 40, 84), p(where?.endLon, -142, -50), route).run();
  return json({ ok: true }, 201);
}

// ---------------------------------------------------------------- road reports

/** How long each kind of report stays up unless riders confirm it (each confirmation restarts the clock). */
const REPORT_DAYS = { closed: 14, washout: 10, flooded: 7, gate: 30, hazard: 3 };
const REPORTS_PER_DAY = 20;

async function addReport(env, rider, data) {
  const kind = Object.hasOwn(REPORT_DAYS, data.kind) ? data.kind : fail(400, "kind");
  const lat = Number(data.lat), lon = Number(data.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 40 || lat > 84 || lon < -142 || lon > -50) fail(400, "position");
  const now = Date.now();
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE rider_id = ? AND created > ?").bind(rider.id, now - DAY).first();
  if (today.n >= REPORTS_PER_DAY) fail(429, "too many reports today");
  // The same kind within 150 m is the same report: confirm it instead of adding another.
  const d = 0.0015;
  const near = await env.DB.prepare("SELECT id FROM reports WHERE kind = ? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND expires > ? LIMIT 1")
    .bind(kind, lat - d, lat + d, lon - d * 1.5, lon + d * 1.5, now).first();
  if (near) return voteReport(env, rider, near.id, "still");
  const row = await env.DB.prepare("INSERT INTO reports (rider_id, kind, lat, lon, created, confirmed, expires) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(rider.id, kind, Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, now, now, now + REPORT_DAYS[kind] * DAY).first();
  return json({ id: row.id }, 201);
}

/** Reports inside ?bbox=south,west,north,east (at most 3° across), newest first. No rider ids leave the server. */
async function listReports(env, url) {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((v) => !Number.isFinite(v)) || b[2] - b[0] > 3 || b[3] - b[1] > 4 || b[2] < b[0] || b[3] < b[1]) fail(400, "bbox");
  const { results } = await env.DB.prepare(
    "SELECT id, kind, lat, lon, created, confirmed FROM reports WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND expires > ? AND flags < 3 ORDER BY confirmed DESC LIMIT 300"
  ).bind(b[0], b[2], b[1], b[3], Date.now()).all();
  return json({ reports: results });
}

/** still = confirms it (restarts its clock); gone = two riders saying so removes it; flag = three flags hide it. One vote per rider. */
async function voteReport(env, rider, id, vote) {
  const report = await env.DB.prepare("SELECT * FROM reports WHERE id = ?").bind(id).first();
  if (!report) fail(404, "report not found");
  const now = Date.now();
  if (report.rider_id === rider.id) {
    if (vote === "still") await env.DB.prepare("UPDATE reports SET confirmed = ?, expires = ? WHERE id = ?").bind(now, now + REPORT_DAYS[report.kind] * DAY, id).run();
    if (vote === "gone") await env.DB.prepare("UPDATE reports SET expires = ? WHERE id = ?").bind(now, id).run();
    return json({ ok: true, id });
  }
  const done = await env.DB.prepare("INSERT OR IGNORE INTO report_votes (report_id, rider_id, vote) VALUES (?, ?, ?) RETURNING report_id").bind(id, rider.id, vote).first();
  if (!done) return json({ ok: true, id, already: true });
  if (vote === "still") await env.DB.prepare("UPDATE reports SET confirmed = ?, expires = MAX(expires, ?) WHERE id = ?").bind(now, now + REPORT_DAYS[report.kind] * DAY, id).run();
  if (vote === "gone") await env.DB.prepare("UPDATE reports SET gone = gone + 1, expires = CASE WHEN gone + 1 >= 2 THEN ? ELSE expires END WHERE id = ?").bind(now, id).run();
  if (vote === "flag") await env.DB.prepare("UPDATE reports SET flags = flags + 1 WHERE id = ?").bind(id).run();
  return json({ ok: true, id });
}

async function deleteReport(env, rider, id) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM report_votes WHERE report_id IN (SELECT id FROM reports WHERE id = ? AND rider_id = ?)").bind(id, rider.id),
    env.DB.prepare("DELETE FROM reports WHERE id = ? AND rider_id = ?").bind(id, rider.id),
  ]);
  return json({ ok: true });
}

// ---------------------------------------------------------------- rides & check-ins

async function startRide(env, rider, data) {
  const limits = await limitsFor(env, rider);
  const interval = limits.intervals.includes(Number(data.intervalMin)) ? Number(data.intervalMin) : limits.intervals.includes(30) ? 30 : limits.intervals[0];
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM rides WHERE rider_id = ? AND started > ?").bind(rider.id, now - DAY).first();
  if (recent.n >= 20) fail(429, "too many rides today");
  // Starting a new ride ends any ride still open on this phone.
  await env.DB.prepare("UPDATE rides SET ended = ? WHERE rider_id = ? AND ended IS NULL").bind(now, rider.id).run();
  const expected = validTime(data.expectedReturn, now, now + 7 * DAY);
  const point = validPoint({ ...data, kind: "start", t: now });
  const ride = await env.DB.prepare(
    "INSERT INTO rides (rider_id, started, interval_min, expected_return, last_at, last_lat, last_lon, last_kind, battery) VALUES (?, ?, ?, ?, ?, ?, ?, 'start', ?) RETURNING id"
  ).bind(rider.id, now, interval, expected, now, point?.lat ?? null, point?.lon ?? null, battery(data.battery)).first();
  if (point) await insertPoints(env, ride.id, [point]);
  await notifyFollowers(env, rider, { type: "start", rideId: ride.id });
  return json({ rideId: ride.id, intervalMin: interval, limits }, 201);
}

async function postCheckins(env, ride, data) {
  if (ride.ended) fail(409, "ride already ended");
  const now = Date.now();
  const list = Array.isArray(data.points) ? data.points.slice(0, MAX_POINTS_PER_POST) : [];
  // Queued positions from a dead zone are accepted back to the ride start, never from the future.
  const points = list.map((p) => validPoint(p, ride.started - MIN, now + 2 * MIN)).filter(Boolean);
  if (!points.length) fail(400, "no valid points");
  await insertPoints(env, ride.id, points);
  const tracks = (Array.isArray(data.tracks) ? data.tracks : []).filter(validPolyline).slice(0, 50);
  if (tracks.length) {
    const stmt = env.DB.prepare("INSERT OR REPLACE INTO tracks (ride_id, t, poly) VALUES (?, ?, ?)");
    await env.DB.batch(tracks.map((poly, i) => stmt.bind(ride.id, now * 100 + i, poly)));
  }
  const last = points.reduce((a, b) => (b.t > a.t ? b : a));
  // A phone lying still keeps checking in: only "I'm OK", or positions from further on, settle a jolt or an alarm.
  const rodeOn = (spot, after) => spot.lat !== null && points.some((p) => p.kind === "move" && p.t > after && metresApart(spot, p) > RODE_ON_METRES);
  const jolt = await env.DB.prepare("SELECT t, lat, lon FROM jolts WHERE ride_id = ?").bind(ride.id).first();
  if (jolt && (points.some((p) => p.kind === "ok" && p.t > jolt.t - CLOCK_SLACK) || rodeOn(jolt, jolt.t))) await clearJolt(env, ride.id);
  if (ALARMS.includes(ride.last_kind)) {
    const raised = await env.DB.prepare("SELECT MAX(t) AS t FROM points WHERE ride_id = ? AND kind IN ('no_answer', 'help', 'jolt')").bind(ride.id).first();
    // "I'm OK" carries the time of the last GPS fix, which on a parked bike can be older than the alarm itself.
    const ok = points.some((p) => p.kind === "ok" && p.t >= ride.last_at - CLOCK_SLACK);
    if (!ok && !rodeOn({ lat: ride.last_lat, lon: ride.last_lon }, raised?.t ?? ride.last_at)) {
      await env.DB.prepare("UPDATE rides SET battery = COALESCE(?, battery) WHERE id = ?").bind(battery(data.battery), ride.id).run();
      return json({ ok: true, accepted: points.length });
    }
  }
  const wasOverdue = ride.nonews_sent || ride.alarm_sent;
  await env.DB.prepare(
    "UPDATE rides SET last_at = MAX(last_at, ?), last_lat = ?, last_lon = ?, last_kind = ?, battery = COALESCE(?, battery), nonews_sent = 0, alarm_sent = 0" +
    (last.kind === "move" ? ", pause_until = NULL, pause_kind = NULL" : "") + " WHERE id = ?"
  ).bind(last.t, last.lat, last.lon, last.kind, battery(data.battery), ride.id).run();
  if (wasOverdue) {
    const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(ride.rider_id).first();
    await notifyFollowers(env, rider, { type: "back", rideId: ride.id });
  }
  return json({ ok: true, accepted: points.length });
}

/** Fuel / restaurant / camp / other: pushes the follower alerts back until `until`. */
async function pauseRide(env, ride, data) {
  if (ride.ended) fail(409, "ride already ended");
  const now = Date.now();
  const kind = ["fuel", "restaurant", "camp", "pause"].includes(data.kind) ? data.kind : "pause";
  const until = validTime(data.until, now + 5 * MIN, now + 24 * HOUR);
  if (!until) fail(400, "until must be between 5 minutes and 24 hours from now");
  const point = validPoint({ ...data, kind, t: now, note: undefined });
  if (point) await insertPoints(env, ride.id, [point]);
  await clearJolt(env, ride.id);
  await env.DB.prepare(
    "UPDATE rides SET pause_until = ?, pause_kind = ?, last_at = ?, last_kind = ?, last_lat = COALESCE(?, last_lat), last_lon = COALESCE(?, last_lon), nonews_sent = 0, alarm_sent = 0 WHERE id = ?"
  ).bind(until, kind, now, kind, point?.lat ?? null, point?.lon ?? null, ride.id).run();
  return json({ ok: true, until });
}

/** "Everything OK?" got no answer, or the rider tapped "Alert them now" (help): alert followers right away, with the position. */
async function alertNow(env, ride, data) {
  if (ride.ended) fail(409, "ride already ended");
  const now = Date.now();
  const kind = data && data.help === true ? "help" : "no_answer";
  const point = validPoint({ ...data, kind, t: now });
  if (point) await insertPoints(env, ride.id, [point]);
  await clearJolt(env, ride.id);
  await env.DB.prepare("UPDATE rides SET last_kind = ?, last_lat = COALESCE(?, last_lat), last_lon = COALESCE(?, last_lon), alarm_sent = 1, nonews_sent = 1, pause_until = NULL WHERE id = ?")
    .bind(kind, point?.lat ?? null, point?.lon ?? null, ride.id).run();
  const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(ride.rider_id).first();
  await notifyFollowers(env, rider, { type: kind, rideId: ride.id });
  return json({ ok: true });
}

/**
 * The phone felt a crash-like jolt and is asking "Did you fall?". If nothing more is heard (the phone broke, died or
 * lost signal), checkOverdue tells followers. `{clear: true}`: the rider answered or rode off.
 */
async function joltRide(env, ride, data) {
  if (ride.ended) fail(409, "ride already ended");
  const now = Date.now();
  if (data.clear === true) {
    await clearJolt(env, ride.id);
    if (ride.last_kind === "jolt") {
      // Followers were already told: give them the all-clear.
      await env.DB.prepare("UPDATE rides SET last_kind = 'ok', last_at = ?, nonews_sent = 0, alarm_sent = 0 WHERE id = ?").bind(now, ride.id).run();
      const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(ride.rider_id).first();
      await notifyFollowers(env, rider, { type: "back", rideId: ride.id });
    }
    return json({ ok: true });
  }
  // Followers already have an alarm from the rider or from a missed answer: don't replace it.
  if (ride.last_kind === "no_answer" || ride.last_kind === "help") return json({ ok: true });
  const point = validPoint({ lat: data.lat, lon: data.lon, t: now });
  await env.DB.prepare("INSERT INTO jolts (ride_id, t, lat, lon) VALUES (?, ?, ?, ?) ON CONFLICT(ride_id) DO UPDATE SET t = excluded.t, lat = excluded.lat, lon = excluded.lon")
    .bind(ride.id, now, point?.lat ?? null, point?.lon ?? null).run();
  return json({ ok: true });
}

async function clearJolt(env, rideId) {
  await env.DB.prepare("DELETE FROM jolts WHERE ride_id = ?").bind(rideId).run();
}

/** Jolts nothing was heard after: the rider may be hurt and the phone unable to say so. */
async function checkJolts(env, now) {
  const { results } = await env.DB.prepare(
    "SELECT j.ride_id, j.t, j.lat, j.lon, r.rider_id FROM jolts j JOIN rides r ON r.id = j.ride_id WHERE r.ended IS NULL AND j.t <= ?"
  ).bind(now - JOLT_WAIT).all();
  for (const jolt of results) {
    // Claimed before anyone is told, so two runs at once can't send it twice.
    if (!(await env.DB.prepare("DELETE FROM jolts WHERE ride_id = ? AND t = ? RETURNING ride_id").bind(jolt.ride_id, jolt.t).first())) continue;
    if (jolt.lat !== null) await insertPoints(env, jolt.ride_id, [{ t: jolt.t, lat: jolt.lat, lon: jolt.lon, kind: "jolt" }]);
    await env.DB.prepare(
      "UPDATE rides SET last_kind = 'jolt', last_at = MAX(last_at, ?), last_lat = COALESCE(?, last_lat), last_lon = COALESCE(?, last_lon), pause_until = NULL, nonews_sent = 1, alarm_sent = 1 WHERE id = ?"
    ).bind(jolt.t, jolt.lat, jolt.lon, jolt.ride_id).run();
    const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(jolt.rider_id).first();
    // Sent as an alarm so that older copies of the app still ring; newer ones read the jolt flag.
    await notifyFollowers(env, rider, { type: "alarm", jolt: true, rideId: jolt.ride_id });
  }
}

/** The planned route (replaces the previous one; an empty poly removes it). */
async function setRoute(env, ride, data) {
  if (ride.ended) fail(409, "ride already ended");
  if (data.poly === "" || data.poly === null) {
    await env.DB.prepare("DELETE FROM ride_routes WHERE ride_id = ?").bind(ride.id).run();
    return json({ ok: true });
  }
  if (typeof data.poly !== "string" || data.poly.length < 4 || data.poly.length > 65_536 || !/^[\x3f-\x7e]+$/.test(data.poly)) fail(400, "poly");
  await env.DB.prepare("INSERT INTO ride_routes (ride_id, poly, updated) VALUES (?, ?, ?) ON CONFLICT(ride_id) DO UPDATE SET poly = excluded.poly, updated = excluded.updated")
    .bind(ride.id, data.poly, Date.now()).run();
  return json({ ok: true });
}

async function endRide(env, ride, data) {
  if (ride.ended) return json({ ok: true });
  const now = Date.now();
  const point = validPoint({ ...data, kind: "end", t: now });
  if (point) await insertPoints(env, ride.id, [point]);
  await clearJolt(env, ride.id);
  await env.DB.prepare("UPDATE rides SET ended = ?, last_at = ?, last_kind = 'end', last_lat = COALESCE(?, last_lat), last_lon = COALESCE(?, last_lon) WHERE id = ?")
    .bind(now, now, point?.lat ?? null, point?.lon ?? null, ride.id).run();
  const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(ride.rider_id).first();
  await notifyFollowers(env, rider, { type: "end", rideId: ride.id });
  return json({ ok: true });
}

async function ownRide(env, rider, id) {
  const ride = await env.DB.prepare("SELECT * FROM rides WHERE id = ? AND rider_id = ?").bind(id, rider.id).first();
  if (!ride) fail(404, "ride not found");
  return ride;
}

async function insertPoints(env, rideId, points) {
  const stmt = env.DB.prepare("INSERT OR IGNORE INTO points (ride_id, t, lat, lon, kind, note) VALUES (?, ?, ?, ?, ?, ?)");
  await env.DB.batch(points.map((p) => stmt.bind(rideId, p.t, p.lat, p.lon, p.kind, p.note ?? null)));
}

// ---------------------------------------------------------------- links & followers

async function createLink(env, rider, data) {
  const limits = await limitsFor(env, rider);
  const now = Date.now();
  const active = await activeFollowerCount(env, rider, now);
  if (active >= Math.min(limits.maxFollowers, MAX_ACTIVE_LINKS)) fail(403, limits.pro ? "too many active links" : "free plan: 1 follower");
  let rideId = null;
  if (!data.permanent) {
    const open = await env.DB.prepare("SELECT id FROM rides WHERE rider_id = ? AND ended IS NULL ORDER BY started DESC LIMIT 1").bind(rider.id).first();
    if (!open) fail(409, "start a ride first, or create a permanent link");
    rideId = open.id;
  }
  const token = randomToken();
  const row = await env.DB.prepare("INSERT INTO links (token_hash, rider_id, ride_id, label, created) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(await sha256(token), rider.id, rideId, cleanText(data.label, 40) || null, now).first();
  return json({ linkId: row.id, url: `${env.PUBLIC_URL}/f/${token}`, permanent: !rideId }, 201);
}

async function activeFollowerCount(env, rider, now) {
  const links = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM links l LEFT JOIN rides r ON r.id = l.ride_id WHERE l.rider_id = ? AND l.revoked IS NULL AND (l.ride_id IS NULL OR r.ended IS NULL OR r.ended > ?)"
  ).bind(rider.id, now - LINK_AFTER_RIDE).first();
  return links.n;
}

async function listLinks(env, rider) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT l.id, l.label, l.created, l.ride_id, r.ended, (SELECT COUNT(*) FROM follows f WHERE f.link_id = l.id) AS app_followers, (SELECT COUNT(*) FROM webpush w WHERE w.link_id = l.id) AS web_alerts " +
    "FROM links l LEFT JOIN rides r ON r.id = l.ride_id WHERE l.rider_id = ? AND l.revoked IS NULL ORDER BY l.created DESC"
  ).bind(rider.id).all();
  return json({
    links: results.map((l) => ({
      linkId: l.id, label: l.label, created: l.created, permanent: l.ride_id === null,
      expires: l.ride_id === null ? null : l.ended ? l.ended + LINK_AFTER_RIDE : null,
      active: l.ride_id === null || !l.ended || l.ended + LINK_AFTER_RIDE > now,
      appFollowers: l.app_followers, webAlerts: l.web_alerts,
    })),
  });
}

/** Cancelling a link also stops every follower who joined through it, in the app and in browsers. */
async function revokeLink(env, rider, id) {
  const link = await env.DB.prepare("SELECT id FROM links WHERE id = ? AND rider_id = ?").bind(id, rider.id).first();
  if (!link) fail(404, "link not found");
  await env.DB.batch([
    env.DB.prepare("UPDATE links SET revoked = ? WHERE id = ?").bind(Date.now(), id),
    env.DB.prepare("DELETE FROM webpush WHERE link_id = ?").bind(id),
    env.DB.prepare("DELETE FROM follows WHERE link_id = ?").bind(id),
  ]);
  return json({ ok: true });
}

async function findLink(env, token) {
  const link = await env.DB.prepare("SELECT l.*, r.ended AS ride_ended FROM links l LEFT JOIN rides r ON r.id = l.ride_id WHERE l.token_hash = ?")
    .bind(await sha256(token)).first();
  if (!link || link.revoked) return null;
  if (link.ride_id !== null && link.ride_ended && link.ride_ended + LINK_AFTER_RIDE < Date.now()) return null;
  return link;
}

/** In-app follower: another registered phone opens the invite link in the app. */
async function followWithLink(env, follower, token) {
  const link = await findLink(env, token);
  if (!link) fail(410, "expired");
  if (link.rider_id === follower.id) fail(400, "you can't follow yourself");
  const row = await env.DB.prepare("INSERT INTO follows (rider_id, follower_id, link_id, created) VALUES (?, ?, ?, ?) ON CONFLICT(rider_id, follower_id) DO UPDATE SET link_id = excluded.link_id RETURNING id")
    .bind(link.rider_id, follower.id, link.id, Date.now()).first();
  const rider = await env.DB.prepare("SELECT name FROM riders WHERE id = ?").bind(link.rider_id).first();
  return json({ ok: true, followId: row.id, riderName: rider?.name });
}

async function listFollowing(env, follower) {
  const { results } = await env.DB.prepare(
    "SELECT f.id, f.link_id, r.id AS rider_id, r.name FROM follows f JOIN riders r ON r.id = f.rider_id WHERE f.follower_id = ?"
  ).bind(follower.id).all();
  const out = [];
  for (const row of results) {
    const link = await env.DB.prepare("SELECT l.*, rd.ended AS ride_ended FROM links l LEFT JOIN rides rd ON rd.id = l.ride_id WHERE l.id = ?").bind(row.link_id).first();
    if (!link || link.revoked) continue;
    out.push({ followId: row.id, ...(await followerView(env, link)) });
  }
  return json({ following: out });
}

async function unfollow(env, follower, id) {
  await env.DB.prepare("DELETE FROM follows WHERE id = ? AND follower_id = ?").bind(id, follower.id).run();
  return json({ ok: true });
}

async function listFollowers(env, rider) {
  const { results } = await env.DB.prepare(
    "SELECT f.id, f.created, r.name FROM follows f JOIN riders r ON r.id = f.follower_id WHERE f.rider_id = ?"
  ).bind(rider.id).all();
  return json({ followers: results.map((f) => ({ followerId: f.id, name: f.name, since: f.created })) });
}

async function removeFollower(env, rider, id) {
  await env.DB.prepare("DELETE FROM follows WHERE id = ? AND rider_id = ?").bind(id, rider.id).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- group rides

/** The group this phone is in, or null. An expired group counts as none. */
async function myGroup(env, rider) {
  return env.DB.prepare("SELECT g.id, g.code, g.expires, m.id AS member_id FROM group_members m JOIN ride_groups g ON g.id = m.group_id WHERE m.rider_id = ? AND g.expires > ?")
    .bind(rider.id, Date.now()).first();
}

/** Everyone in the group, with their latest position. Rider ids never leave the server. */
async function groupView(env, rider) {
  const group = await myGroup(env, rider);
  if (!group) fail(404, "not in a group");
  const { results } = await env.DB.prepare(
    "SELECT m.id, m.t, m.lat, m.lon, r.name, a.kind AS alert, a.t AS alert_t FROM group_members m JOIN riders r ON r.id = m.rider_id LEFT JOIN group_alerts a ON a.member_id = m.id WHERE m.group_id = ? ORDER BY m.id"
  ).bind(group.id).all();
  const shared = await env.DB.prepare(
    "SELECT g.updated, g.member_id, r.name FROM group_routes g JOIN group_members m ON m.id = g.member_id JOIN riders r ON r.id = m.rider_id WHERE g.group_id = ?"
  ).bind(group.id).first();
  return {
    code: group.code, expires: group.expires, now: Date.now(), link: `${env.PUBLIC_URL}/g/${group.code}`,
    members: results.map((m) => ({ id: m.id, name: m.name, me: m.id === group.member_id, t: m.t, lat: m.lat, lon: m.lon, alert: m.alert ?? null, alertT: m.alert_t ?? null })),
    route: shared ? { updated: shared.updated, from: shared.name, mine: shared.member_id === group.member_id } : null,
  };
}

/** Shared routes and help calls whose sender is no longer in a group. */
function sweepGroupExtras(env) {
  return [
    env.DB.prepare("DELETE FROM group_routes WHERE member_id NOT IN (SELECT id FROM group_members)"),
    env.DB.prepare("DELETE FROM group_alerts WHERE member_id NOT IN (SELECT id FROM group_members)"),
  ];
}

/** A rider's route for everyone else; the latest one sent wins, an empty one takes mine back. */
async function setGroupRoute(env, rider, data) {
  const group = await myGroup(env, rider);
  if (!group) fail(404, "not in a group");
  if (data.poly === "") {
    await env.DB.prepare("DELETE FROM group_routes WHERE group_id = ? AND member_id = ?").bind(group.id, group.member_id).run();
    return json(await groupView(env, rider));
  }
  if (typeof data.poly !== "string" || data.poly.length < 4 || data.poly.length > GROUP_ROUTE_MAX || !/^[\x3f-\x7e]+$/.test(data.poly)) fail(400, "poly");
  await env.DB.prepare("INSERT INTO group_routes (group_id, member_id, poly, updated) VALUES (?, ?, ?, ?) ON CONFLICT(group_id) DO UPDATE SET member_id = excluded.member_id, poly = excluded.poly, updated = excluded.updated")
    .bind(group.id, group.member_id, data.poly, Date.now()).run();
  return json(await groupView(env, rider));
}

async function groupRoute(env, rider) {
  const group = await myGroup(env, rider);
  if (!group) fail(404, "not in a group");
  const shared = await env.DB.prepare(
    "SELECT g.poly, g.updated, g.member_id, r.name FROM group_routes g JOIN group_members m ON m.id = g.member_id JOIN riders r ON r.id = m.rider_id WHERE g.group_id = ?"
  ).bind(group.id).first();
  if (!shared) fail(404, "no shared route");
  return json({ poly: shared.poly, updated: shared.updated, from: shared.name, mine: shared.member_id === group.member_id });
}

/** "help": the rider may have fallen or asked for help. "ok": they are fine again. */
async function groupAlert(env, rider, data) {
  const group = await myGroup(env, rider);
  if (!group) fail(404, "not in a group");
  if (data.kind !== "help" && data.kind !== "ok") fail(400, "kind");
  const now = Date.now();
  if (data.lat !== undefined) {
    const point = validPoint({ lat: data.lat, lon: data.lon, t: now });
    if (point) await env.DB.prepare("UPDATE group_members SET t = ?, lat = ?, lon = ? WHERE id = ?").bind(now, point.lat, point.lon, group.member_id).run();
  }
  if (data.kind === "help") {
    await env.DB.prepare("INSERT INTO group_alerts (member_id, kind, t) VALUES (?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET kind = excluded.kind, t = excluded.t")
      .bind(group.member_id, "help", now).run();
  } else {
    await env.DB.prepare("DELETE FROM group_alerts WHERE member_id = ?").bind(group.member_id).run();
  }
  return json(await groupView(env, rider));
}

async function removeFromGroup(env, rider) {
  await env.DB.prepare("DELETE FROM group_members WHERE rider_id = ?").bind(rider.id).run();
  // A group nobody is in goes at once.
  await env.DB.prepare("DELETE FROM ride_groups WHERE NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = ride_groups.id)").run();
  await env.DB.batch(sweepGroupExtras(env));
}

async function createGroup(env, rider) {
  await removeFromGroup(env, rider);
  const now = Date.now();
  let group = null;
  for (let attempt = 0; attempt < 5 && !group; attempt++) {
    group = await env.DB.prepare("INSERT OR IGNORE INTO ride_groups (code, created, expires) VALUES (?, ?, ?) RETURNING id")
      .bind(groupCode(), now, now + GROUP_LIFE).first();
  }
  if (!group) fail(503, "try again");
  await env.DB.prepare("INSERT INTO group_members (group_id, rider_id) VALUES (?, ?)").bind(group.id, rider.id).run();
  return json(await groupView(env, rider), 201);
}

async function joinGroup(env, rider, data) {
  const now = Date.now();
  const wrong = await env.DB.prepare("SELECT COUNT(*) AS n FROM group_tries WHERE rider_id = ? AND t > ?").bind(rider.id, now - HOUR).first();
  if (wrong.n >= GROUP_WRONG_CODES) fail(429, "too many wrong codes; try again in an hour");
  const code = String(data.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const group = await env.DB.prepare("SELECT id FROM ride_groups WHERE code = ? AND expires > ?").bind(code, now).first();
  if (!group) {
    await env.DB.prepare("INSERT INTO group_tries (rider_id, t) VALUES (?, ?)").bind(rider.id, now).run();
    fail(404, "no group with that code");
  }
  const current = await myGroup(env, rider);
  if (!current || current.id !== group.id) {
    const members = await env.DB.prepare("SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?").bind(group.id).first();
    if (members.n >= GROUP_MAX) fail(403, "group is full");
    await removeFromGroup(env, rider);
    await env.DB.prepare("INSERT INTO group_members (group_id, rider_id) VALUES (?, ?)").bind(group.id, rider.id).run();
  }
  return json(await groupView(env, rider));
}

/** One call a minute from a riding phone: here I am, where is everyone. */
async function groupPosition(env, rider, data) {
  const now = Date.now();
  const group = await myGroup(env, rider);
  if (!group) fail(404, "not in a group");
  const point = validPoint({ lat: data.lat, lon: data.lon, t: now });
  if (!point) fail(400, "position");
  await env.DB.prepare("UPDATE group_members SET t = ?, lat = ?, lon = ? WHERE id = ?").bind(now, point.lat, point.lon, group.member_id).run();
  return json(await groupView(env, rider));
}

async function leaveGroup(env, rider) {
  await removeFromGroup(env, rider);
  return json({ ok: true });
}

function groupCode() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((n) => GROUP_LETTERS[n % GROUP_LETTERS.length]).join("");
}

// ---------------------------------------------------------------- what followers see

function rideState(ride, now = Date.now()) {
  if (!ride) return { state: "idle" };
  if (ride.ended) return { state: "ended" };
  const t = timings(ride);
  if (ride.last_kind === "no_answer" || ride.last_kind === "help") return { state: ride.last_kind, since: ride.last_at };
  if (ride.last_kind === "jolt") return { state: "alarm", jolt: true, since: ride.last_at };
  if (ride.pause_until && ride.pause_until > now) return { state: "paused", until: ride.pause_until, kind: ride.pause_kind };
  if (now >= t.alarmAt) return { state: "alarm", since: ride.last_at };
  if (now >= t.noNewsAt) return { state: "no_news", since: ride.last_at };
  return { state: "riding", nextExpected: ride.last_at + ride.interval_min * MIN };
}

/** "No news" after 2 intervals + 15 min; alarm 30 min after the expected return, else 2 h (15/30 min) or 3 h (60 min). */
function timings(ride) {
  const interval = ride.interval_min * MIN;
  const base = Math.max(ride.last_at, ride.pause_until || 0);
  const noNewsAt = base + 2 * interval + 15 * MIN;
  const silence = ride.interval_min >= 60 ? 3 * HOUR : 2 * HOUR;
  const alarmAt = ride.expected_return ? Math.max(ride.expected_return + 30 * MIN, noNewsAt) : base + silence;
  return { noNewsAt, alarmAt: Math.max(alarmAt, noNewsAt) };
}

async function followerView(env, link) {
  const rider = await env.DB.prepare("SELECT id, name, lang FROM riders WHERE id = ?").bind(link.rider_id).first();
  const ride = link.ride_id !== null
    ? await env.DB.prepare("SELECT * FROM rides WHERE id = ?").bind(link.ride_id).first()
    : await env.DB.prepare("SELECT * FROM rides WHERE rider_id = ? ORDER BY started DESC LIMIT 1").bind(link.rider_id).first();
  const limits = await limitsFor(env, rider);
  let points = [];
  if (ride) {
    const query = limits.fullPath
      ? "SELECT t, lat, lon, kind FROM points WHERE ride_id = ? ORDER BY t"
      : "SELECT t, lat, lon, kind FROM points WHERE ride_id = ? AND kind <> 'move' ORDER BY t";
    points = (await env.DB.prepare(query).bind(ride.id).all()).results;
  }
  let tracks = [];
  if (ride && limits.fullPath) {
    tracks = (await env.DB.prepare("SELECT poly FROM tracks WHERE ride_id = ? ORDER BY t").bind(ride.id).all()).results.map((r) => r.poly);
  }
  const plan = ride && !ride.ended ? (await env.DB.prepare("SELECT poly FROM ride_routes WHERE ride_id = ?").bind(ride.id).first())?.poly || null : null;
  return {
    riderName: rider?.name || "Rider",
    lang: rider?.lang || "en",
    now: Date.now(),
    ride: ride && {
      started: ride.started, ended: ride.ended, intervalMin: ride.interval_min, expectedReturn: ride.expected_return,
      last: ride.last_lat === null ? null : { t: ride.last_at, lat: ride.last_lat, lon: ride.last_lon, kind: ride.last_kind },
      battery: ride.battery, pauseUntil: ride.pause_until, pauseKind: ride.pause_kind,
      ...rideState(ride),
    },
    points,
    tracks,
    plan,
    fullPath: limits.fullPath,
  };
}

// ---------------------------------------------------------------- overdue checks (cron)

async function checkOverdue(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT * FROM rides WHERE ended IS NULL AND (nonews_sent = 0 OR alarm_sent = 0)").all();
  for (const ride of results) {
    if (ride.pause_until && ride.pause_until > now) continue;
    const t = timings(ride);
    const rider = await env.DB.prepare("SELECT * FROM riders WHERE id = ?").bind(ride.rider_id).first();
    if (!rider) continue;
    if (now >= t.alarmAt && !ride.alarm_sent) {
      await env.DB.prepare("UPDATE rides SET alarm_sent = 1, nonews_sent = 1 WHERE id = ?").bind(ride.id).run();
      await notifyFollowers(env, rider, { type: "alarm", rideId: ride.id });
    } else if (now >= t.noNewsAt && !ride.nonews_sent) {
      await env.DB.prepare("UPDATE rides SET nonews_sent = 1 WHERE id = ?").bind(ride.id).run();
      await notifyFollowers(env, rider, { type: "no_news", rideId: ride.id });
    }
  }
}

async function cleanUp(env) {
  const now = Date.now();
  // Expired road reports and their votes.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM report_votes WHERE report_id IN (SELECT id FROM reports WHERE expires < ?)").bind(now - DAY),
    env.DB.prepare("DELETE FROM reports WHERE expires < ?").bind(now - DAY),
    env.DB.prepare("DELETE FROM route_reports WHERE created < ?").bind(now - 180 * DAY),
    env.DB.prepare("DELETE FROM jolts WHERE t < ?").bind(now - DAY),
    // Group rides end after a day.
    env.DB.prepare("DELETE FROM group_members WHERE group_id IN (SELECT id FROM ride_groups WHERE expires < ?)").bind(now),
    env.DB.prepare("DELETE FROM ride_groups WHERE expires < ?").bind(now),
    env.DB.prepare("DELETE FROM group_tries WHERE t < ?").bind(now - HOUR),
    ...sweepGroupExtras(env),
  ]);
  // Rides never ended are closed 48 h after their last check-in.
  await env.DB.prepare("UPDATE rides SET ended = last_at + ? WHERE ended IS NULL AND last_at < ?").bind(STALE_RIDE, now - STALE_RIDE).run();
  const old = "SELECT id FROM rides WHERE ended IS NOT NULL AND ended < ?1";
  const deadLinks = "SELECT l.id FROM links l JOIN rides r ON r.id = l.ride_id WHERE r.ended < ?1";
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM webpush WHERE link_id IN (${deadLinks})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare(`DELETE FROM follows WHERE link_id IN (${deadLinks})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare(`DELETE FROM links WHERE id IN (${deadLinks})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare(`DELETE FROM points WHERE ride_id IN (${old})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare(`DELETE FROM tracks WHERE ride_id IN (${old})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare(`DELETE FROM ride_routes WHERE ride_id IN (${old})`).bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare("DELETE FROM rides WHERE ended IS NOT NULL AND ended < ?1").bind(now - KEEP_AFTER_RIDE),
    env.DB.prepare("DELETE FROM links WHERE revoked IS NOT NULL AND revoked < ?1").bind(now - DAY),
    // Phones not seen for a year (app uninstalled) are forgotten.
    env.DB.prepare("DELETE FROM riders WHERE seen < ?1 AND id NOT IN (SELECT rider_id FROM rides)").bind(now - 365 * DAY),
  ]);
}

// ---------------------------------------------------------------- notifications

/** Sends `event` to everyone following `rider`: app followers (FCM) and browser followers (Web Push). */
async function notifyFollowers(env, rider, event) {
  if (!rider) return;
  const now = Date.now();
  const { results: links } = await env.DB.prepare(
    "SELECT l.id FROM links l LEFT JOIN rides r ON r.id = l.ride_id WHERE l.rider_id = ? AND l.revoked IS NULL AND (l.ride_id IS NULL OR l.ride_id = ?)"
  ).bind(rider.id, event.rideId ?? -1).all();
  if (!links.length) return;
  const ids = links.map((l) => l.id);
  const marks = ids.map(() => "?").join(",");

  const { results: subs } = await env.DB.prepare(`SELECT id, endpoint FROM webpush WHERE link_id IN (${marks})`).bind(...ids).all();
  for (const sub of subs) {
    const urgent = event.type === "alarm" || event.type === "no_answer" || event.type === "help";
    const status = await sendWebPush(env, sub.endpoint, urgent ? "high" : "normal").catch(() => 0);
    if (status === 404 || status === 410) await env.DB.prepare("DELETE FROM webpush WHERE id = ?").bind(sub.id).run();
  }

  const { results: apps } = await env.DB.prepare(
    `SELECT f.id AS follow_id, r.fcm_token FROM follows f JOIN riders r ON r.id = f.follower_id WHERE f.link_id IN (${marks}) AND r.fcm_token IS NOT NULL`
  ).bind(...ids).all();
  for (const app of apps) {
    await sendFcm(env, app.fcm_token, { type: event.type, followId: String(app.follow_id), riderId: String(rider.id), riderName: rider.name, rideId: String(event.rideId ?? ""), at: String(now), ...(event.jolt ? { jolt: "1" } : {}) })
      .catch((e) => console.warn("fcm", e.message));
  }
}

async function addWebPush(env, link, data) {
  const endpoint = typeof data.endpoint === "string" ? data.endpoint : "";
  let host;
  try { host = new URL(endpoint).hostname; } catch { fail(400, "bad endpoint"); }
  // Only the browsers' own push services, so the server can't be used to call arbitrary URLs.
  const allowed = [/\.googleapis\.com$/, /\.mozilla\.com$/, /\.mozaws\.net$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
  if (!endpoint.startsWith("https://") || !allowed.some((r) => r.test(host))) fail(400, "unsupported push service");
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM webpush WHERE link_id = ?").bind(link.id).first();
  if (count.n >= 10) fail(429, "too many browsers on this link");
  await env.DB.prepare("INSERT INTO webpush (link_id, endpoint, created) VALUES (?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET link_id = excluded.link_id")
    .bind(link.id, endpoint, Date.now()).run();
  return json({ ok: true }, 201);
}

async function removeWebPush(env, link, data) {
  await env.DB.prepare("DELETE FROM webpush WHERE link_id = ? AND endpoint = ?").bind(link.id, String(data.endpoint || "")).run();
  return json({ ok: true });
}

/**
 * Web Push without a payload (no message encryption needed): the browser wakes the service
 * worker, which fetches the current status from /api/f/<token> and shows the notification.
 * VAPID keys are generated on first use and kept in D1, so no secret has to be pasted anywhere.
 */
async function sendWebPush(env, endpoint, urgency) {
  const keys = await vapidKeys(env);
  const audience = new URL(endpoint).origin;
  const jwt = await signJwt(
    { typ: "JWT", alg: "ES256" },
    { aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.CONTACT },
    keys.privateKey, { name: "ECDSA", hash: "SHA-256" }
  );
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { TTL: "86400", Urgency: urgency, Authorization: `vapid t=${jwt}, k=${keys.publicKey}`, "Content-Length": "0" },
  });
  return response.status;
}

let vapidCache = null;
async function vapidKeys(env) {
  if (vapidCache) return vapidCache;
  let stored = await setting(env, "vapid");
  if (!stored) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    stored = {
      privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
      publicKey: b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    };
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid', ?)").bind(JSON.stringify(stored)).run();
    stored = await setting(env, "vapid"); // another request may have won the race
  }
  vapidCache = {
    publicKey: stored.publicKey,
    privateKey: await crypto.subtle.importKey("jwk", stored.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]),
  };
  return vapidCache;
}

/** Firebase Cloud Messaging HTTP v1, with a data-only message so the app shows a notification in the rider's language. */
const googleTokenCache = {};
async function sendFcm(env, token, data) {
  if (!env.FCM_SERVICE_ACCOUNT) return; // not configured yet
  const account = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const access = await fcmAccessToken(account);
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, data, android: { priority: data.type === "alarm" || data.type === "no_answer" || data.type === "help" ? "HIGH" : "NORMAL", ttl: "86400s" } } }),
  });
  if (response.status === 404 || response.status === 400) {
    const detail = await response.text();
    if (/UNREGISTERED|INVALID_ARGUMENT/.test(detail)) await env.DB.prepare("UPDATE riders SET fcm_token = NULL WHERE fcm_token = ?").bind(token).run();
  }
}

function fcmAccessToken(account) {
  return googleAccessToken(account, "https://www.googleapis.com/auth/firebase.messaging");
}

/** OAuth access token for a Google service account (FCM, Play Developer API), cached per scope. */
async function googleAccessToken(account, scope) {
  const now = Math.floor(Date.now() / 1000);
  const cached = googleTokenCache[scope];
  if (cached && cached.exp > now + 60) return cached.token;
  const pem = account.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const assertion = await signJwt(
    { alg: "RS256", typ: "JWT" },
    { iss: account.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
    key, { name: "RSASSA-PKCS1-v1_5" }
  );
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const result = await response.json();
  if (!result.access_token) throw new Error("Google auth failed");
  googleTokenCache[scope] = { token: result.access_token, exp: now + (result.expires_in || 3600) };
  return result.access_token;
}

// ---------------------------------------------------------------- helpers

async function signJwt(header, claims, key, algorithm) {
  const enc = new TextEncoder();
  const input = `${b64url(enc.encode(JSON.stringify(header)))}.${b64url(enc.encode(JSON.stringify(claims)))}`;
  const signature = new Uint8Array(await crypto.subtle.sign(algorithm, key, enc.encode(input)));
  return `${input}.${b64url(signature)}`;
}

function validPoint(p, earliest = 0, latest = Date.now() + 2 * MIN) {
  const lat = Number(p?.lat), lon = Number(p?.lon), t = Number(p?.t);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (!Number.isFinite(t) || t < earliest || t > latest) return null;
  const kind = KINDS.includes(p.kind) ? p.kind : "move";
  return { t: Math.round(t), lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, kind, note: cleanText(p.note, 80) || null };
}

/** Google encoded polyline: printable ASCII 63–126, at most 16 KB per segment. */
function validPolyline(value) {
  return typeof value === "string" && value.length >= 4 && value.length <= 16_384 && /^[\x3f-\x7e]+$/.test(value);
}

function validTime(value, min, max) {
  const t = Number(value);
  return Number.isFinite(t) && t >= min && t <= max ? Math.round(t) : null;
}

function battery(value) {
  const b = Number(value);
  return Number.isFinite(b) && b >= 0 && b <= 100 ? Math.round(b) : null;
}

function cleanText(value, max) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
}

function randomToken() {
  return b64url(crypto.getRandomValues(new Uint8Array(32))); // 43 characters
}

async function sha256(textValue) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(textValue));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function body(request) {
  const type = request.headers.get("Content-Type") || "";
  if (!type.includes("application/json")) fail(415, "JSON expected");
  const limit = 64 * 1024;
  if (Number(request.headers.get("Content-Length")) > limit) fail(413, "too large");
  const reader = request.body?.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "", bytes = 0;
  if (reader) try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel().catch(() => {}); fail(413, "too large"); }
      try { raw += decoder.decode(value, { stream: true }); } catch { fail(400, "invalid UTF-8"); }
    }
    try { raw += decoder.decode(); } catch { fail(400, "invalid UTF-8"); }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(raw || "{}"); } catch { fail(400, "invalid JSON"); }
}

// ---------------------------------------------------------------- official closures (511)

// Same 511 platform in each province; a province is served once its key is set as a Worker secret.
const FIVE11 = [
  { prov: "on", name: "Ontario 511", base: "https://511on.ca", secret: "ON511_KEY", licence: "Contains information licensed under the Open Government Licence – Ontario" },
  { prov: "nb", name: "New Brunswick 511", base: "https://511.gnb.ca", secret: "NB511_KEY", licence: "511 New Brunswick" },
  { prov: "nl", name: "511 NL", base: "https://511nl.ca", secret: "NL511_KEY", licence: "511 Newfoundland and Labrador" },
  { prov: "yt", name: "511 Yukon", base: "https://511yukon.ca", secret: "YT511_KEY", licence: "511 Yukon" },
];

/** Closures and roadwork with full closures, from every configured 511 province; cached 5 minutes. */
async function closures(env, ctx, url) {
  const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
  const cacheKey = new Request(`https://follow.doubleperspective.com/api/closures?lang=${lang}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const out = [];
  const sources = [];
  for (const s of FIVE11) {
    const key = env[s.secret];
    if (!key) continue;
    try {
      const r = await fetch(`${s.base}/api/v2/get/event?key=${encodeURIComponent(key)}&format=json&lang=${lang}`,
        { headers: { "User-Agent": "GravelPavementScout/1.0 (doubleperspective.contact@gmail.com)" } });
      if (!r.ok) continue;
      const events = await r.json();
      sources.push({ prov: s.prov, name: s.name, licence: s.licence });
      for (const e of events) {
        const closed = e.IsFullClosure === true || e.EventType === "closures";
        if (!closed) continue;
        out.push({ prov: s.prov, source: s.name, lat: e.Latitude, lon: e.Longitude, poly: e.EncodedPolyline || null,
          road: e.RoadwayName || "", title: (e.EventSubType || e.EventType || "Closure").toString(),
          detail: e.Description || "", until: e.PlannedEndDate || null,
          // For routing around it, the app needs to know it is the whole road and already in force.
          full: e.IsFullClosure === true, from: e.StartDate || null, way: e.DirectionOfTravel || "",
          recurs: e.RecurrenceText || "" });
      }
    } catch (error) { console.error(s.prov, error); }
  }
  const response = new Response(JSON.stringify({ sources, closures: out }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" },
  });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
function text(value, status = 200) {
  return new Response(value, { status, headers: { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}
function html(value, status) {
  return new Response(value, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
function asset(value, type, extra = {}) {
  return new Response(value, { headers: { ...SECURITY_HEADERS, "Content-Type": type, "Cache-Control": "public, max-age=300", ...extra } });
}

export { timings, rideState, validPoint }; // for tests

