import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

let sequence = 0;
async function fixture() {
  const worker = (await import('./follow/src/index.js?routereports=' + sequence++)).default;
  const db = new DatabaseSync(':memory:');
  const statement = (sql) => {
    let args = [];
    return {
      sql, bind(...values) { args = values; return this; },
      async run() { return db.prepare(sql).run(...args); },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      _exec() { return db.prepare(sql).run(...args); },
    };
  };
  const env = { DB: { prepare: statement, async batch(list) { return list.map((s) => s._exec()); } } };
  const call = (method, path, body, token) => worker.fetch(new Request('https://follow.doubleperspective.com' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
  const rider = async () => (await (await call('POST', '/api/riders', { name: 'R' })).json()).token;
  const list = async () => (await (await call('GET', '/api/reports?bbox=45,-76,46,-75')).json()).reports;
  return { db, call, rider, list };
}

test('a route report is kept with places only when the rider agreed, and goes with the rider', async () => {
  const f = await fixture();
  const a = await f.rider();
  let r = await f.call('POST', '/api/route-reports', { kind: 'wrong_turn', note: 'Gate closed at km 12', style: 'UNPAVED', appVersion: 96, km: 84.2 }, a);
  assert.equal(r.status, 201);
  r = await f.call('POST', '/api/route-reports', { kind: 'closed', where: { startLat: 45.5, startLon: -75.9, endLat: 46.1, endLon: -75.2, route: '_p~iF~ps|U_ulLnnqC' } }, a);
  assert.equal(r.status, 201);
  const rows = f.db.prepare('SELECT * FROM route_reports ORDER BY id').all();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].start_lat, null);
  assert.equal(rows[0].note, 'Gate closed at km 12');
  assert.equal(rows[1].start_lat, 45.5);
  assert.equal(rows[1].route, '_p~iF~ps|U_ulLnnqC');
  assert.equal((await f.call('POST', '/api/route-reports', { kind: 'nonsense' }, a)).status, 400);
  assert.equal((await f.call('POST', '/api/route-reports', { kind: 'other' })).status, 401);
  for (let i = 0; i < 8; i++) await f.call('POST', '/api/route-reports', { kind: 'other' }, a);
  assert.equal((await f.call('POST', '/api/route-reports', { kind: 'other' }, a)).status, 429);
  assert.equal((await f.call('DELETE', '/api/riders/me', null, a)).status, 200);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM route_reports').get().n, 0);
});
