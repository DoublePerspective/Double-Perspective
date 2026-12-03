import test from 'node:test';
import assert from 'node:assert/strict';
let sequence=0;
async function send(body,headers={'Content-Type':'application/json'}) {
 const worker=(await import('./follow/src/index.js?case='+sequence++)).default;
 const env={DB:{prepare(){return {}},async batch(){}}};
 return worker.fetch(new Request('https://follow.doubleperspective.com/api/riders',{method:'POST',headers,body,duplex:'half'}),env,{});
}
test('oversized stream stops before registration',async()=>{let cancelled=false;let sent=0;const stream=new ReadableStream({pull(c){if(sent++>100)throw Error('Read too much');c.enqueue(new Uint8Array(16384));},cancel(){cancelled=true;}});const r=await send(stream);assert.equal(r.status,413);assert.equal(cancelled,true);assert.ok(sent<10);});
test('UTF-8 request cap counts bytes rather than characters',async()=>{const r=await send(JSON.stringify({name:'é'.repeat(40000)}));assert.equal(r.status,413);});
test('invalid JSON and invalid UTF-8 are rejected',async()=>{assert.equal((await send('{oops')).status,400);assert.equal((await send(new Uint8Array([255]))).status,400);});
