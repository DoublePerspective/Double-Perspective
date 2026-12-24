import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

let sequence = 0;
async function fixture() {
  const worker = (await import('./follow/src/index.js?jolt=' + sequence++)).default;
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
  const call = async (method, path, body, token) => {
    const response = await worker.fetch(new Request('https://follow.doubleperspective.com' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
    return response.json();
  };
  const token = (await call('POST', '/api/riders', { name: 'Ann' })).token;
  const ride = (await call('POST', '/api/rides', { lat: 45.5, lon: -75.7, t: Date.now(), intervalMin: 30 }, token)).rideId;
  const link = (await call('POST', '/api/links', {}, token)).url.split('/f/')[1];
  const view = async () => (await call('GET', '/api/f/' + link)).ride;
  const jolts = () => db.prepare('SELECT COUNT(*) AS n FROM jolts').get().n;
  const age = (minutes) => db.prepare('UPDATE jolts SET t = t - ?').run(minutes * 60_000);
  const cron = () => worker.scheduled({}, env, { waitUntil() {} });
  const say = (what, body) => call('POST', `/api/rides/${ride}/${what}`, body, token);
  return { view, jolts, age, cron, say };
}

test('a jolt nothing is heard after raises an alarm with the jolt position', async () => {
  const f = await fixture();
  await f.say('jolt', { lat: 45.6, lon: -75.8 });
  await f.cron();
  assert.equal((await f.view()).state, 'riding', 'the phone still has time to answer');
  f.age(4);
  await f.cron();
  const ride = await f.view();
  assert.equal(ride.state, 'alarm');
  assert.equal(ride.jolt, true);
  assert.equal(ride.last.lat, 45.6);
  assert.equal(f.jolts(), 0);
});

test('an answer, riding on, a break, a call for help or the end of the ride settle it', async () => {
  for (const [what, body] of [
    ['jolt', { clear: true }],
    ['checkins', { points: [{ t: Date.now() + 1000, lat: 45.6, lon: -75.8, kind: 'ok' }] }],
    ['checkins', { points: [{ t: Date.now() + 1000, lat: 45.62, lon: -75.8, kind: 'move' }] }],
    ['pause', { kind: 'fuel', until: Date.now() + 3600_000 }],
    ['alert', { help: true }],
    ['end', {}],
  ]) {
    const f = await fixture();
    await f.say('jolt', { lat: 45.6, lon: -75.8 });
    await f.say(what, body);
    assert.equal(f.jolts(), 0, what + ' ' + JSON.stringify(body));
    f.age(10);
    await f.cron();
    assert.notEqual((await f.view()).jolt, true, what);
  }
});

test('a queued position from before the jolt, or a stop, does not settle it', async () => {
  const f = await fixture();
  await f.say('jolt', { lat: 45.6, lon: -75.8 });
  await f.say('checkins', { points: [{ t: Date.now() - 60_000, lat: 45.6, lon: -75.8, kind: 'move' }, { t: Date.now() + 1000, lat: 45.6, lon: -75.8, kind: 'stop' }] });
  assert.equal(f.jolts(), 1);
});

test('an all-clear that arrives late takes the alarm back', async () => {
  const f = await fixture();
  await f.say('jolt', { lat: 45.6, lon: -75.8 });
  f.age(4);
  await f.cron();
  await f.say('jolt', { clear: true });
  assert.equal((await f.view()).state, 'riding');
});

const spot = { lat: 45.6, lon: -75.8 };
const far = { lat: 45.62, lon: -75.8 };

test('a parked phone that keeps checking in does not end an alarm; "I\'m OK" or riding away does', async () => {
  for (const [kind, where, ends] of [['stop', spot, false], ['move', spot, false], ['battery', spot, false], ['ok', spot, true], ['move', far, true]]) {
    const f = await fixture();
    await f.say('alert', { ...spot, help: true });
    // "I'm OK" from a parked phone carries the time of its last GPS fix, a little before the alarm.
    await f.say('checkins', { points: [{ t: Date.now() + (kind === 'ok' ? -500 : 1000), ...where, kind }] });
    assert.equal((await f.view()).state, ends ? 'riding' : 'help', kind + ' ' + where.lat);
  }
});

test('a jolt stays pending through routine check-ins from the same spot', async () => {
  const f = await fixture();
  await f.say('jolt', spot);
  await f.say('checkins', { points: [{ t: Date.now() + 1000, ...spot, kind: 'move' }] });
  assert.equal(f.jolts(), 1);
  f.age(4);
  await f.cron();
  await f.say('checkins', { points: [{ t: Date.now() + 1000, ...spot, kind: 'stop' }] });
  assert.equal((await f.view()).jolt, true);
  await f.say('checkins', { points: [{ t: Date.now() + 2000, ...far, kind: 'move' }] });
  assert.equal((await f.view()).state, 'riding');
});

test('a late jolt report does not replace a call for help', async () => {
  const f = await fixture();
  await f.say('alert', { ...spot, help: true });
  await f.say('jolt', spot);
  assert.equal(f.jolts(), 0);
  assert.equal((await f.view()).state, 'help');
});
