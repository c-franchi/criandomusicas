
import assert from "node:assert/strict";
import { approvalUrl, notifyLyricsReady } from "./lyricsReadyEmail.ts";
const id="11111111-1111-1111-1111-111111111111";
const order={id,user_id:"owner",payment_status:"PAID",status:"LYRICS_GENERATED",language:"pt-BR"};
const lyrics=[{body:"first",is_approved:false},{body:"second",is_approved:false}];
const fixture=(opts:any={})=>{
 let state:any=null;let attempts=0;
 const db:any={
 auth:{admin:{getUserById:async(id:any)=>({data:{user:{email:"fixture@example.invalid"}},error:null})}},
 from(table:string) {
  let update:any=null;let conditions:any={};
  return {select(){return this},eq(k:string,v:any){conditions[k]=v;return this},or(){return this},update(x:any){update=x;return this},
   upsert:async(x:any)=>{if(!state) state={...x,state:"pending"};return {error:null}},
   then(resolve:any){if(table==="lyrics_ready_email_outbox"&&update&&state?.state===conditions.state){state={...state,...update};return Promise.resolve({data:null,error:null}).then(resolve)} return Promise.resolve({data:opts.lyrics??lyrics,error:null}).then(resolve)},
   single:async()=>({data:state,error:null}),
   maybeSingle: async()=> {
    if(table==="orders")return {data:opts.order??order,error:null};
    if(table==="musical_gifts")return {data:opts.gift??null,error:null};
    if(table==="lyrics_ready_email_outbox"&&update&&state?.state===conditions.state){state={...state,...update};return {data:{order_id:id},error:null}}
    return {data:null,error:null};
   }
  }
 }};
 const sender=async(_url:any,options:any)=> {attempts++;assert.equal(options.headers["Idempotency-Key"],"lyrics-ready/"+id);assert.equal(JSON.parse(options.body).to[0],"fixture@example.invalid");return opts.response??new Response('{"id":"fixture-provider-id"}',{status:200})};
 return {db,sender,get attempts(){return attempts},get current(){return state}};
};
let f=fixture();
const result=await notifyLyricsReady(f.db,id,"dummy",f.sender as any);
assert.equal(result.state,"accepted"); assert.equal(f.attempts,1); 
assert.equal((await notifyLyricsReady(f.db,id,"dummy",f.sender as any)).state,"accepted");assert.equal(f.attempts,1);
for(const opts of [{order:{...order,payment_status:"PENDING"}},{order:{...order,is_preview:true}},{order:{...order,sandbox_market:"IT_TEST"}},{order:{...order,approved_lyric_id:"x"}},{lyrics:[]},{lyrics:[lyrics[0]]},{gift:{is_test:true,owner_id:"owner",payment_confirmed_at:"now",music_source:"new"}},{gift:{is_test:false,owner_id:"owner",payment_confirmed_at:"now",music_source:"existing"}}]){
 f=fixture(opts);assert.equal((await notifyLyricsReady(f.db,id,"dummy",f.sender as any)).state,"skipped");assert.equal(f.attempts,0);
}
f=fixture({response:new Response('{"message":"bad"}',{status:403})});assert.equal((await notifyLyricsReady(f.db,id,"dummy",f.sender as any)).state,"failed");
f=fixture({response:new Response('{"message":"bad"}',{status:503})});assert.equal((await notifyLyricsReady(f.db,id,"dummy",f.sender as any)).state,"uncertain");
assert.equal((await notifyLyricsReady(f.db,id,"dummy",f.sender as any)).state,"uncertain");
assert.equal(f.attempts,1);
f=fixture();await assert.rejects(()=>notifyLyricsReady(f.db,id,undefined,f.sender as any),/unconfigured/);assert.equal(f.current.state,"pending");assert.equal(f.attempts,0);
assert.match(approvalUrl(id),/auth\?redirect=%2Fcriar-musica%3ForderId%3D/);
assert.throws(()=>approvalUrl("//evil"),/invalid/);
console.log("passed all backend fixture checks");

