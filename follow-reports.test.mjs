import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

let sequence = 0;
async function fixture() {
  const worker = (await import('./follow/src/index.js?reports=' + sequence++)).default;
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

test('a report is listed without who sent it, and a second one nearby confirms it', async () => {
  const f = await fixture();
  const a = await f.rider(), b = await f.rider();
  assert.equal((await f.call('POST', '/api/reports', { kind: 'washout', lat: 45.5, lon: -75.5 }, a)).status, 201);
  assert.equal((await f.call('POST', '/api/reports', { kind: 'washout', lat: 45.5005, lon: -75.5005 }, b)).status, 200);
  const reports = await f.list(a);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].kind, 'washout');
  assert.equal('rider_id' in reports[0], false);
});

test('two riders saying gone removes it; free text and odd kinds are refused', async () => {
  const f = await fixture();
  const a = await f.rider(), b = await f.rider(), c = await f.rider();
  const { id } = await (await f.call('POST', '/api/reports', { kind: 'closed', lat: 45.5, lon: -75.5 }, a)).json();
  assert.equal((await f.call('POST', '/api/reports', { kind: 'party', lat: 45.5, lon: -75.5 }, a)).status, 400);
  await f.call('POST', `/api/reports/${id}/gone`, null, b);
  await f.call('POST', `/api/reports/${id}/gone`, null, b); // one vote per rider
  assert.equal((await f.list(a)).length, 1);
  await f.call('POST', `/api/reports/${id}/gone`, null, c);
  assert.equal((await f.list(a)).length, 0);
});

test('deleting the account deletes the rider\'s reports', async () => {
  const f = await fixture();
  const a = await f.rider();
  await f.call('POST', '/api/reports', { kind: 'gate', lat: 45.5, lon: -75.5 }, a);
  assert.equal((await f.call('DELETE', '/api/riders/me', null, a)).status, 200);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM reports').get().n, 0);
});

test('the planned route shows on the follower page and goes with the account', async () => {
  const f = await fixture();
  const a = await f.rider();
  const ride = await (await f.call('POST', '/api/rides', { lat: 45.5, lon: -75.5, t: Date.now(), intervalMin: 30 }, a)).json();
  assert.equal((await f.call('POST', `/api/rides/${ride.rideId}/route`, { poly: '_p~iF~ps|U_ulLnnqC' }, a)).status, 200);
  assert.equal((await f.call('POST', `/api/rides/${ride.rideId}/route`, { poly: 'bad poly!' }, a)).status, 400);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM ride_routes').get().n, 1);
  await f.call('DELETE', '/api/riders/me', null, a);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM ride_routes').get().n, 0);
});
