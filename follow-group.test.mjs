import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

let sequence = 0;
async function fixture() {
  const worker = (await import('./follow/src/index.js?group=' + sequence++)).default;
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
  const rider = async (name) => (await (await call('POST', '/api/riders', { name })).json()).token;
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return { worker, env, db, call, rider, count };
}

test('one code, everyone sees everyone, and no rider ids leave the server', async () => {
  const f = await fixture();
  const a = await f.rider('Ann'), b = await f.rider('Bob'), c = await f.rider('Cal');
  const made = await f.call('POST', '/api/group', {}, a);
  assert.equal(made.status, 201);
  const { code } = await made.json();
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  // Typed in lower case with a space, as people do.
  assert.equal((await f.call('POST', '/api/group/join', { code: ` ${code.slice(0, 3).toLowerCase()} ${code.slice(3)}` }, b)).status, 200);
  assert.equal((await f.call('POST', '/api/group/join', { code }, c)).status, 200);
  await f.call('POST', '/api/group/position', { lat: 45.5, lon: -75.5 }, a);
  const view = await (await f.call('POST', '/api/group/position', { lat: 45.6, lon: -75.6 }, b)).json();
  assert.deepEqual(view.members.map((m) => [m.name, m.me, m.lat]), [['Ann', false, 45.5], ['Bob', true, 45.6], ['Cal', false, null]]);
  assert.equal(view.members.some((m) => 'rider_id' in m), false);
});

test('leaving removes you and your position; an empty group is gone', async () => {
  const f = await fixture();
  const a = await f.rider('Ann'), b = await f.rider('Bob');
  const { code } = await (await f.call('POST', '/api/group', {}, a)).json();
  await f.call('POST', '/api/group/join', { code }, b);
  assert.equal((await f.call('DELETE', '/api/group', null, a)).status, 200);
  assert.equal((await f.call('GET', '/api/group', null, a)).status, 404);
  assert.equal((await f.call('POST', '/api/group/position', { lat: 45, lon: -75 }, a)).status, 404);
  assert.equal((await (await f.call('GET', '/api/group', null, b)).json()).members.length, 1);
  await f.call('DELETE', '/api/group', null, b);
  assert.equal(f.count('ride_groups'), 0);
  assert.equal(f.count('group_members'), 0);
});

test('wrong codes are limited, and a group is one day only', async () => {
  const f = await fixture();
  const a = await f.rider('Ann'), b = await f.rider('Bob');
  const { code } = await (await f.call('POST', '/api/group', {}, a)).json();
  for (let i = 0; i < 10; i++) assert.equal((await f.call('POST', '/api/group/join', { code: 'ZZZZ' + i }, b)).status, 404);
  assert.equal((await f.call('POST', '/api/group/join', { code }, b)).status, 429);
  f.db.prepare('UPDATE ride_groups SET expires = ?').run(Date.now() - 1);
  assert.equal((await f.call('GET', '/api/group', null, a)).status, 404);
  await f.worker.scheduled({}, f.env, {});
  assert.equal(f.count('ride_groups'), 0);
  assert.equal(f.count('group_members'), 0);
});

test('a group holds twenty, and deleting your data takes you out', async () => {
  const f = await fixture();
  const first = await f.rider('R0');
  const { code } = await (await f.call('POST', '/api/group', {}, first)).json();
  for (let i = 1; i < 20; i++) assert.equal((await f.call('POST', '/api/group/join', { code }, await f.rider('R' + i))).status, 200);
  assert.equal((await f.call('POST', '/api/group/join', { code }, await f.rider('late'))).status, 403);
  assert.equal((await f.call('DELETE', '/api/riders/me', null, first)).status, 200);
  assert.equal(f.count('group_members'), 19);
});

test('a shared route reaches the group, is replaced by the newest, and goes with its sender', async () => {
  const f = await fixture();
  const a = await f.rider('Ann'), b = await f.rider('Bob');
  const { code } = await (await f.call('POST', '/api/group', {}, a)).json();
  await f.call('POST', '/api/group/join', { code }, b);
  assert.equal((await f.call('GET', '/api/group/route', null, b)).status, 404);
  assert.equal((await f.call('POST', '/api/group/route', { poly: 'bad poly!' }, a)).status, 400);
  assert.equal((await f.call('POST', '/api/group/route', { poly: '?'.repeat(60001) }, a)).status, 400);
  assert.equal((await f.call('POST', '/api/group/route', { poly: '_p~iF~ps|U_ulLnnqC' }, a)).status, 200);
  const view = await (await f.call('GET', '/api/group', null, b)).json();
  assert.equal(view.route.from, 'Ann');
  assert.equal(view.route.mine, false);
  assert.equal('poly' in view.route, false);
  assert.equal((await (await f.call('GET', '/api/group/route', null, b)).json()).poly, '_p~iF~ps|U_ulLnnqC');
  await f.call('POST', '/api/group/route', { poly: '_mqNvxq`@????' }, b);
  assert.equal((await (await f.call('GET', '/api/group/route', null, a)).json()).from, 'Bob');
  assert.equal(f.count('group_routes'), 1);
  await f.call('DELETE', '/api/group', null, b);
  assert.equal(f.count('group_routes'), 0);
  assert.equal((await (await f.call('GET', '/api/group', null, a)).json()).route, null);
});

test('a rider asking for help shows to the group until they are OK again', async () => {
  const f = await fixture();
  const a = await f.rider('Ann'), b = await f.rider('Bob'), c = await f.rider('Cal');
  const { code } = await (await f.call('POST', '/api/group', {}, a)).json();
  await f.call('POST', '/api/group/join', { code }, b);
  assert.equal((await f.call('POST', '/api/group/alert', { kind: 'help' }, c)).status, 404);
  assert.equal((await f.call('POST', '/api/group/alert', { kind: 'fire' }, a)).status, 400);
  await f.call('POST', '/api/group/alert', { kind: 'help', lat: 45.7, lon: -75.9 }, a);
  let ann = (await (await f.call('GET', '/api/group', null, b)).json()).members[0];
  assert.deepEqual([ann.alert, ann.lat, ann.lon], ['help', 45.7, -75.9]);
  assert.ok(ann.alertT > 0);
  await f.call('POST', '/api/group/alert', { kind: 'ok' }, a);
  ann = (await (await f.call('GET', '/api/group', null, b)).json()).members[0];
  assert.equal(ann.alert, null);
  await f.call('POST', '/api/group/alert', { kind: 'help' }, a);
  assert.equal((await f.call('DELETE', '/api/riders/me', null, a)).status, 200);
  assert.equal(f.count('group_alerts'), 0);
});

test('the day-old clean-up removes shared routes and help calls too', async () => {
  const f = await fixture();
  const a = await f.rider('Ann');
  await f.call('POST', '/api/group', {}, a);
  await f.call('POST', '/api/group/route', { poly: '_p~iF~ps|U_ulLnnqC' }, a);
  await f.call('POST', '/api/group/alert', { kind: 'help' }, a);
  f.db.prepare('UPDATE ride_groups SET expires = ?').run(Date.now() - 1);
  await f.worker.scheduled({}, f.env, {});
  assert.deepEqual([f.count('group_members'), f.count('group_routes'), f.count('group_alerts')], [0, 0, 0]);
});

test('an invite link comes with the group, and its page never joins or checks a code', async () => {
  const f = await fixture();
  f.env.PUBLIC_URL = 'https://follow.doubleperspective.com';
  const a = await f.rider('Ann');
  const group = await (await f.call('POST', '/api/group', {}, a)).json();
  assert.equal(group.link, 'https://follow.doubleperspective.com/g/' + group.code);
  const page = await f.call('GET', '/g/' + group.code.toLowerCase());
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes(`intent://follow.doubleperspective.com/g/${group.code}#Intent`));
  assert.ok(!html.includes('Ann'));
  assert.equal((await f.call('GET', '/g/ZZZZZZ')).status, 200);
  assert.equal(f.count('group_members'), 1);
  for (const bad of ['/g/', '/g/ABC', '/g/ABCDE0', '/g/"><script>', `/g/${group.code}/x`]) assert.notEqual((await f.call('GET', bad)).status, 200, bad);
});
