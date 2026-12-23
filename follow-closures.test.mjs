import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

async function call(env, fetches) {
  const worker = (await import('./follow/src/index.js?closures=' + Math.random())).default;
  const db = new DatabaseSync(':memory:');
  const statement = (sql) => { let args = []; return { sql, bind(...v) { args = v; return this; },
    async run() { return db.prepare(sql).run(...args); }, async first() { return db.prepare(sql).get(...args) || null; },
    async all() { return { results: db.prepare(sql).all(...args) }; }, _exec() { return db.prepare(sql).run(...args); } }; };
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { fetches.push(String(url)); return new Response(JSON.stringify([
    { RoadwayName: 'Hwy 41', EventType: 'closures', IsFullClosure: true, Latitude: 45.5, Longitude: -76, EncodedPolyline: null, Description: 'Closed' },
    { RoadwayName: 'Hwy 7', EventType: 'roadwork', IsFullClosure: false, Latitude: 44, Longitude: -77, Description: 'Lane' }]), { status: 200 }); };
  try {
    const r = await worker.fetch(new Request('https://follow.doubleperspective.com/api/closures?lang=en'),
      { DB: { prepare: statement, async batch(l) { return l.map((s) => s._exec()); } }, ...env }, { waitUntil() {} });
    return await r.json();
  } finally { globalThis.fetch = realFetch; }
}

test('without keys the closures list is empty and nothing is fetched', async () => {
  const fetches = [];
  const body = await call({}, fetches);
  assert.deepEqual(body, { sources: [], closures: [] });
  assert.equal(fetches.length, 0);
});

test('with the Ontario key only full closures come back, and the key never leaves the server', async () => {
  const fetches = [];
  const body = await call({ ON511_KEY: 'secret-key' }, fetches);
  assert.equal(fetches.length, 1);
  assert.ok(fetches[0].startsWith('https://511on.ca/api/v2/get/event?key=secret-key'));
  assert.equal(body.closures.length, 1);
  assert.equal(body.closures[0].road, 'Hwy 41');
  assert.equal(body.closures[0].full, true);
  assert.ok(!JSON.stringify(body).includes('secret-key'));
});
