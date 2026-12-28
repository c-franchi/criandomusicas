import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
let permitted=false, signedIn=true, notifyCalls=0, statusRow=null, providerCalls=0, providerDenied=false, handler;
globalThis.Deno={env:{get:()=> 'fixture'}};
globalThis.__noticeFixture={
  serve: h=>{handler=h},
  getRequestAuth: async()=>({user:signedIn?{id:'fixture'}:null,isAdmin:permitted,isServiceRole:false,admin:{from(){let o={select:()=>o,eq:()=>o,maybeSingle:async()=>({data:statusRow,error:null})};return o;}}}),
  authError:(_cors,status=401)=>new Response(null,{status}),
  notifyLyricsReady:async()=>{notifyCalls++;return{state:'accepted',messageId:'fixture-provider'}} ,
  approvalUrl:id=>{if(!/^[0-9a-f-]{36}$/.test(id))throw Error('invalid');return 'https://fixture.invalid'},
  fetch:async()=>{providerCalls++;if(providerDenied)return new Response(JSON.stringify({name:'restricted_api_key',message:'fixture'}),{status:401});return new Response(JSON.stringify({last_event:'delivered',to:['private@example.invalid'],html:'never expose'}),{status:200})},
};
const code=readFileSync(new URL('../../supabase/functions/notify-lyrics-ready/index.ts',import.meta.url),'utf8')
 .replace(/^import .*http\/server.ts.*$/m,'const {serve}=globalThis.__noticeFixture;')
 .replace(/^import .*requestAuth.*$/m,'const {getRequestAuth,authError}=globalThis.__noticeFixture;')
 .replace(/^import .*lyricsReadyEmail.*$/m,'const {notifyLyricsReady,approvalUrl,fetch}=globalThis.__noticeFixture;');
await import('data:text/javascript,'+encodeURIComponent(transformSync(code,{loader:'ts',format:'esm'}).code));
const orderId='11111111-1111-1111-1111-111111111111';
const call=(action,id=orderId)=>handler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({orderId:id,action})}));
test('unauthenticated and non-admin cannot send or inspect',async()=>{
 signedIn=false;assert.equal((await call('send')).status,401);signedIn=true;
 assert.equal((await call('send')).status,403);assert.equal((await call('status')).status,403);assert.equal(notifyCalls,0);
});
test('authorized admin can request notice only once the helper validates the order; no recipient returned',async()=>{
 permitted=true;let response=await call('send');
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{state:'accepted'});assert.equal(notifyCalls,1);
 assert.equal((await call('send','not-order')).status,400);
});
test('status query does not send; exact prior provider record returns only allowed status',async()=>{
 statusRow=null;assert.deepEqual(await (await call('status')).json(),{state:'not_requested'});
 statusRow={state:'accepted',provider_id:'fixture-provider'};
 assert.deepEqual(await (await call('status')).json(),{state:'accepted',providerStatus:'delivered'});
 assert.equal(providerCalls,1);assert.equal(notifyCalls,1);
});

test('sending-only key GET restriction preserves accepted state and never sends again',async()=>{
 providerDenied=true;
 try {
  statusRow={state:'accepted',provider_id:'fixture-provider'};
  const before=notifyCalls;
  assert.deepEqual(await (await call('status')).json(),{state:'accepted',providerStatus:'unavailable'});
  assert.equal(notifyCalls,before);
 } finally {providerDenied=false;}
});
