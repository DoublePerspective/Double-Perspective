import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
const source = pathToFileURL(new URL('./maps/src/index.js', import.meta.url).pathname);
let sequence = 0;
async function fixture({fault=false,cached=false}={}) {
 const worker = (await import('./maps/src/index.js?case='+sequence++)).default;
 const db = new DatabaseSync(':memory:');
 db.exec('CREATE TABLE guard(name TEXT PRIMARY KEY, until TEXT)');
 let calls=0;
 const env={ DB: {prepare(sql) {
   if(fault) throw Error('D1 unavailable');
   let args=[];
   return {bind(...values){args=values;return this;},async run(){return db.prepare(sql).run(...args);},async first(){return db.prepare(sql).get(...args)||null;}};
 }}, MAPS:{ async head(){calls++;return object();},async get(){calls++;return object();}}};
 function object(){return {size:4,httpEtag:'"data"',body:new Uint8Array([1,2,3,4]),writeHttpMetadata(h){h.set('Content-Type','application/octet-stream');}};}
 globalThis.caches={default:{async match(){return cached?new Response('cached'):undefined;},async put(){}}};
 const request=(method='GET',headers={})=>worker.fetch(new Request('https://maps.doubleperspective.com/packs/qc-0123456789ab.pmtiles',{method,headers}),env,{waitUntil(){}});
 return {db,request,calls:()=>calls};
}
test('database failure stops uncached object reads',async()=>{const f=await fixture({fault:true});assert.equal((await f.request()).status,503);assert.equal(f.calls(),0);});
test('rolling reservation is atomic and stops HEAD as well as GET',async()=>{const f=await fixture();await f.request();f.db.prepare('UPDATE map_read_budget SET used=?').run(8999999);const responses=await Promise.all([f.request(),f.request('HEAD'),f.request()]);assert.equal(responses.filter(x=>x.status===200).length,1);assert.equal(responses.filter(x=>x.status===503).length,2);assert.equal(f.db.prepare('SELECT used FROM map_read_budget').get().used,9000000);assert.equal(f.calls(),2);});

test('calendar rollover cannot reset the billing-cycle budget',async()=>{
 const f=await fixture();await f.request();
 const today=new Date().toISOString().slice(0,10);
 const previousMonthEnd=new Date(Date.parse(today.slice(0,7)+'-01T00:00:00Z')-86400000).toISOString().slice(0,10);
 f.db.prepare('UPDATE map_read_budget SET period=?, used=?').run(previousMonthEnd,8999999);
 assert.equal((await f.request()).status,200);assert.equal((await f.request('HEAD')).status,503);
 assert.equal(f.db.prepare('SELECT SUM(used) AS n FROM map_read_budget').get().n,9000000);
});

test('expired daily rows release budget but legacy month rows remain conservative',async()=>{
 const f=await fixture();await f.request();
 const old=new Date(Date.now()-33*86400000).toISOString().slice(0,10);
 f.db.prepare('INSERT INTO map_read_budget VALUES (?,?)').run(old,9000000);
 assert.equal((await f.request()).status,200);
 f.db.prepare('INSERT INTO map_read_budget VALUES (?,?)').run(new Date().toISOString().slice(0,7),9000000);
 assert.equal((await f.request()).status,503);
});
test('cached files do not spend the object-read budget',async()=>{const f=await fixture({cached:true});assert.equal((await f.request()).status,200);assert.equal(f.calls(),0);assert.equal(f.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='map_read_budget'").get().n,0);});
test('malformed ranges are refused before object access',async()=>{const f=await fixture();assert.equal((await f.request('GET',{Range:'bytes=0-1,3-4'})).status,416);assert.equal(f.calls(),0);});

