import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync } from 'node:crypto';

let sequence = 0;
async function fixture() {
  const worker = (await import('./follow/src/index.js?pro=' + sequence++)).default;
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
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    PACKAGE_NAME: 'com.doubleperspective.gravelpavementscout',
    PLAY_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'test@example.iam', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
    DB: { prepare: statement, async batch(list) { return list.map((s) => s._exec()); } },
  };
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/')) return Response.json({ access_token: 'x', expires_in: 3600 });
    return Response.json({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      lineItems: [{ productId: 'pro', expiryTime: new Date(Date.now() + 86400000).toISOString() }] });
  };
  const call = (path, body, token) => worker.fetch(new Request('https://follow.doubleperspective.com' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body) }), env, { waitUntil() {} });
  const rider = async () => (await (await call('/api/riders', { name: 'R' })).json()).token;
  const pro = (token) => call('/api/pro', { productId: 'pro', purchaseToken: 'purchase-token-abcdefghijklmnop' }, token);
  return { db, rider, pro };
}

test('a restored purchase moves to the new rider and the old rider loses Pro', async () => {
  const f = await fixture();
  const first = await f.rider(), second = await f.rider();
  assert.equal((await f.pro(first)).status, 200);
  assert.equal((await f.pro(second)).status, 200);
  const owners = f.db.prepare('SELECT rider_id FROM subscriptions').all();
  assert.equal(owners.length, 1);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM subscription_moves').get().n, 1);
});

test('a purchase shared between riders is refused after three moves in 30 days', async () => {
  const f = await fixture();
  const riders = [];
  for (let i = 0; i < 5; i++) riders.push(await f.rider());
  assert.equal((await f.pro(riders[0])).status, 200);
  for (const r of riders.slice(1, 4)) assert.equal((await f.pro(r)).status, 200);
  assert.equal((await f.pro(riders[4])).status, 409);
  assert.equal((await f.pro(riders[3])).status, 200); // the current owner keeps refreshing normally
});
