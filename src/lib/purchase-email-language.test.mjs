import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { resolveGenerationLanguage } from '../../supabase/functions/_shared/generationLanguage.ts';
import { purchaseEmailCopy } from '../../supabase/functions/_shared/orderLanguageCopy.ts';
import { escapeHtml } from '../../supabase/functions/_shared/html.ts';

const requests=[];
let orderFixture={language:'it'};
globalThis.Deno={env:{get:()=> 'fixture'},serve:handler=>{globalThis.__purchaseHandler=handler;}};
globalThis.__purchaseLanguage={resolveGenerationLanguage,purchaseEmailCopy};
globalThis.__purchaseSecurity={escapeHtml,getRequestAuth:async()=>({admin:globalThis.__purchaseDb,user:{id:'owner',email:'buyer@example.invalid'},isAdmin:false}),canAccessUser:()=>true,authError:()=>new Response(null,{status:401})};
globalThis.__purchaseDb={auth:{admin:{getUserById:async()=>({data:{user:{email:'buyer@example.invalid'}},error:null})}},from:table=>{const q={select:()=>q,eq:()=>q,or:()=>q,maybeSingle:async()=>({data:table==='orders'?orderFixture:table==='profiles'?{name:'Buyer'}:null,error:null})};return q;}};
globalThis.__PurchaseResend=class{emails={send:async payload=>{requests.push(payload);return{data:{id:'fake-email'},error:null};}}};
const source=readFileSync(new URL('../../supabase/functions/send-purchase-email/index.ts',import.meta.url),'utf8')
 .replace(/^import .*sandboxOrder.*$/m,'const isItalySandboxOrder=async()=>false;')
 .replace(/^import .*http\/server.ts.*$/m,'const serve=handler=>{globalThis.__purchaseHandler=handler;};')
 .replace(/^import .*resend@.*$/m,'const Resend=globalThis.__PurchaseResend;')
 .replace(/^import .*supabase-js.*$/m,'const createClient=()=>globalThis.__purchaseDb;')
 .replace(/^import .*generationLanguage.*$/m,'const {resolveGenerationLanguage}=globalThis.__purchaseLanguage;')
 .replace(/^import .*orderLanguageCopy.*$/m,'const {purchaseEmailCopy}=globalThis.__purchaseLanguage;')
 .replace(/^import .*requestAuth.*$/m,'const {getRequestAuth,canAccessUser,authError}=globalThis.__purchaseSecurity;')
 .replace(/^import .*html.*$/m,'const {escapeHtml}=globalThis.__purchaseSecurity;');
await import('data:text/javascript,'+encodeURIComponent(transformSync(source,{loader:'ts',format:'esm'}).code));

test('purchase confirmation renders in the language stored on the order',async()=>{
 const response=await globalThis.__purchaseHandler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({orderId:'order',email:'buyer@example.invalid',userName:'Buyer',purchaseType:'single',planName:'Singolo',amount:990,currency:'eur',paymentMethod:'card'})}));
 assert.equal(response.status,200);assert.equal(requests.length,1);
 assert.equal(requests[0].subject,'🎵 Conferma di acquisto - Singolo');
 assert.match(requests[0].html,/lang="it"/);assert.match(requests[0].html,/Dettagli dell’acquisto/);assert.match(requests[0].html,/La tua musica sarà consegnata entro 48 ore/);
 assert.doesNotMatch(requests[0].html,/Detalhes da Compra/);
});

test('PIX payment receipt directs pending lyrics to tracking; no false approval claim', async()=>{
 orderFixture={language:'pt-BR',user_id:'owner',status:'LYRICS_PENDING',payment_status:'PAID',is_instrumental:false};
 const resp=await globalThis.__purchaseHandler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({orderId:'11111111-1111-1111-1111-111111111111',email:'buyer@example.invalid',userName:'Buyer',purchaseType:'single',planName:'Single',amount:990,currency:'brl',paymentMethod:'pix'})}));
 assert.equal(resp.status,200);
 const html=requests.at(-1).html;assert.match(html,/receberá um novo e-mail/);assert.match(html,/criandomusicas.com.br\/auth\?redirect=%2Fdashboard/);assert.doesNotMatch(html,/Revisar e aprovar a letra/);
});
test('PIX custom lyric receipt preserves direct sign-in destination', async()=>{
 orderFixture={language:'pt-BR',user_id:'owner',status:'LYRICS_APPROVED',payment_status:'PAID',is_instrumental:false,has_custom_lyric:true};
 const resp=await globalThis.__purchaseHandler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({orderId:'11111111-1111-1111-1111-111111111111',email:'buyer@example.invalid',userName:'Buyer',purchaseType:'single',planName:'Single',amount:990,currency:'brl',paymentMethod:'pix'})}));
 assert.equal(resp.status,200);assert.match(requests.at(-1).html,/Revisar e aprovar a letra/);assert.match(requests.at(-1).html,/%2Fcriar-musica%3ForderId%3D11111111/);
});
test('PIX receipt rejects wrong owner or unpaid order', async()=>{
 orderFixture={language:'pt-BR',user_id:'other',status:'LYRICS_PENDING',payment_status:'PAID'};
 const count=requests.length;
 const body={orderId:'11111111-1111-1111-1111-111111111111',email:'buyer@example.invalid',userName:'Buyer',purchaseType:'single',planName:'Single',amount:990,currency:'brl',paymentMethod:'pix'};
 let resp=await globalThis.__purchaseHandler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(body)}));assert.notEqual(resp.status,200);assert.equal(requests.length,count);
 orderFixture={language:'pt-BR',user_id:'owner',status:'LYRICS_PENDING',payment_status:'PENDING'};
 resp=await globalThis.__purchaseHandler(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(body)}));assert.notEqual(resp.status,200);assert.equal(requests.length,count);
});
