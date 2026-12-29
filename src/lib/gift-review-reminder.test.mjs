import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  buildReviewReminderEmail, createReviewReminderHandler, isReviewReminderEligible,
  reviewReminderPath, reviewReminderUrl, runReviewReminders,
} from '../../supabase/functions/_shared/reviewReminder.ts';
import {hasScheduledJobCredential} from '../../supabase/functions/_shared/scheduledJobAuth.ts';
import {safeAuthDestination} from './marketing-routes.ts';

const H=3600000;
const orderId='11111111-1111-4111-8111-111111111111';
const ownerId='22222222-2222-4222-8222-222222222222';
const giftId='33333333-3333-4333-8333-333333333333';
const recipient='buyer@example.invalid';
const base=new Date('2030-04-04T12:00:00.000Z');
const readyAt=new Date(base.getTime()-25*H).toISOString();
const cutoff=new Date(base.getTime()-26*H).toISOString();
const order={
  id:orderId,user_id:ownerId,payment_status:'PAID',status:'COMPLETED',
  is_preview:false,sandbox_market:null,language:'pt-BR',currency:'BRL',
  music_ready_at:readyAt,review_notification_sent:false,
};
const activeGift={id:giftId,owner_id:ownerId,status:'ACTIVE',is_test:false,
  payment_confirmed_at:readyAt,music_source:'new',production_order_id:orderId,
  checkout_order_id:orderId,details:{language:'pt-BR'},track_version:2};
const paidItaly={order_id:orderId,user_id:ownerId,status:'paid',currency:'eur',amount_cents:990,paid_at:readyAt};
const validPush={endpoint:'https://push.example.invalid',p256dh:'abc',auth:'def',user_id:ownerId,is_active:true};

function fixture(opts={}){
  let currentTime=new Date(base);
  const calls={email:[],push:[],log:[],auth:[],rpc:0};
  const rows={
    orders:[{...order,...opts.order}],
    reviews:opts.review?[{id:'review',order_id:orderId}]:[],
    musical_gifts:opts.gift?[opts.gift]:[],
    it_live_payments:opts.italy?[opts.italy]:[],
    tracks:opts.noTrack?[]:[{id:'track',order_id:orderId,status:'READY',audio_url:'https://example.invalid/song.mp3',version:2}],
    push_subscriptions:opts.push===false?[]:(opts.subscriptions??[validPush]),
    review_reminder_settings:[{singleton:true,eligible_ready_from:opts.cutoff??cutoff,dispatch_enabled:opts.disabled!==true}],
    review_reminder_outbox:opts.outbox?[{...opts.outbox}]:[],
    notification_logs:[],
    scheduled_job_credentials:[{job_name:'send-review-reminder',is_active:true,credential:'fixture-key'}],
  };
  let failOrderFlag=!!opts.failOrderFlagOnce;
  const db={
    auth:{admin:{getUserById:async id=>{
      calls.auth.push(id);
      if(opts.disableAfterOwner)rows.review_reminder_settings[0].dispatch_enabled=false;
      if(opts.authError)return {error:{message:'fixture auth failure'}};
      return {data:{user:{id,email:recipient,email_confirmed_at:readyAt,...opts.user}},error:null};
    }}},
    rpc:async name=>{
      assert.equal(name,'list_review_reminder_candidates');
      calls.rpc++;
      // Deliberately return even ineligible rows to prove defensive revalidation.
      return {data:opts.candidates??[{order_id:orderId}],error:null};
    },
    from(table){
      if(!rows[table])throw Error('unexpected table '+table);
      const conditions=[];
      let changed=null,operation='select',cap=Infinity;
      const q={
        select(){return q},
        eq(k,v){conditions.push(row=>row[k]===v);return q},
        lte(k,v){conditions.push(row=>row[k]<=v);return q},
        like(k,v){conditions.push(row=>typeof row[k]==='string'&&row[k].startsWith(v.replace(/%$/,'')));return q},
        or(str){const parts=str.split(',').map(item=>item.split('.eq.'));conditions.push(row=>parts.some(([k,v])=>row[k]===v));return q},
        limit(n){cap=n;return q},
        update(patch){operation='update';changed=patch;return q},
        upsert(patch){operation='upsert';changed=patch;return q},
        insert(patch){operation='insert';changed=patch;return q},
        async maybeSingle(){const res=execute();if(res.error)return res;return {data:res.data?.[0]??null,error:res.data?.length>1?{message:'nonunique'}:null}},
        async single(){const res=execute();if(res.error)return res;return {data:res.data?.[0]??null,error:res.data?.length!==1?{message:'not single'}:null}},
        then(resolve,reject){return Promise.resolve().then(execute).then(resolve,reject)},
      };
      function execute(){
        const matched=rows[table].filter(row=>conditions.every(fn=>fn(row))).slice(0,cap);
        if(operation==='upsert'){
          if(!rows[table].some(row=>row.order_id===changed.order_id))rows[table].push({
            ...changed,state:'pending',channel:null,provider_id:null,attempt_count:0,next_attempt_at:currentTime.toISOString(),
          });
          return {data:null,error:null};
        }
        if(operation==='insert'){
          rows[table].push(changed);
          if(table==='notification_logs')calls.log.push(changed);
          return {data:null,error:null};
        }
        if(operation==='update'){
          if(table==='review_reminder_outbox'&&changed.state==='accepted'&&opts.failAcceptedPersist)return {data:null,error:{message:'fixture durability failure'}};
          if(table==='orders'&&changed.review_notification_sent===true&&failOrderFlag){failOrderFlag=false;return {data:null,error:{message:'fixture flag update failure'}}}
          for(const row of matched)Object.assign(row,changed);
        }
        return {data:structuredClone(matched),error:null};
      }
      return q;
    },
  };
  const deps={
    now:()=>new Date(currentTime),
    sendEmail:async(url,request)=>{
      const payload=JSON.parse(request.body);
      calls.email.push({url,payload,idempotency:request.headers['Idempotency-Key']});
      if(opts.disableAfterEmail)rows.review_reminder_settings[0].dispatch_enabled=false;
      assert.equal(url,'https://api.resend.com/emails');
      assert.equal(request.headers['Idempotency-Key'],'review-reminder/'+orderId);
      assert.deepEqual(payload.to,[recipient]);
      if(opts.networkFail)throw Error('fixture network failure');
      if(opts.emailStatus)return new Response('{"message":"synthetic"}',{status:opts.emailStatus});
      return Response.json({id:'fixture-provider-id'});
    },
    sendPush:async(sub,title,body,path)=>{
      calls.push.push({title,body,path});
      return opts.pushDelivery??{state:'accepted'};
    },
  };
  return {db,rows,calls,deps,config:{resendKey:opts.noEmailKey?undefined:'fixture-api-key',pushEnabled:opts.pushConfigured!==false},
    advance(hours){currentTime=new Date(currentTime.getTime()+hours*H)},
    get outbox(){return rows.review_reminder_outbox[0]},
    run(){return runReviewReminders(db,this.config,deps)},
  };
}

test('future-only, paid, completed and bounded 24–72h eligibility',()=>{
  assert.equal(isReviewReminderEligible(order,new Date(cutoff),base),true);
  assert.equal(isReviewReminderEligible({...order,music_ready_at:new Date(base-24*H).toISOString()},new Date(cutoff),base),true);
  for(const patch of [
    {payment_status:'PENDING'},{status:'LYRICS_GENERATED'},{is_preview:true},{sandbox_market:'IT_TEST'},
    {review_notification_sent:true},{music_ready_at:new Date(base-23*H).toISOString()},
    {music_ready_at:new Date(base-72*H).toISOString()},{music_ready_at:'invalid'},{id:'//evil'},
  ]) assert.equal(isReviewReminderEligible({...order,...patch},new Date(base-100*H),base),false);
  assert.equal(isReviewReminderEligible(order,new Date(base),base),false);
});

test('disabled rollout does not query candidates or attempt any channel',async()=>{
  const f=fixture({disabled:true});
  assert.deepEqual(await f.run(),{disabled:1,orders_processed:0});
  assert.equal(f.calls.rpc,0);assert.equal(f.calls.email.length,0);assert.equal(f.calls.push.length,0);
});

test('paid customer without push gets one email from verified owner and exact authenticated route',async()=>{
  const f=fixture({push:false});
  const result=await f.run();
  assert.equal(result.accepted_email,1);assert.equal(f.calls.email.length,1);assert.equal(f.calls.push.length,0);
  assert.deepEqual(f.calls.auth,[ownerId]);
  const {payload}=f.calls.email[0];assert.equal(payload.subject,'Como foi sua experiência com a sua música?');
  assert.match(payload.text,/opcional/);assert.match(payload.html,/lang="pt-BR"/);
  assert.match(payload.text,/https:\/\/criandomusicas\.com\.br\/auth\?redirect=%2Fpedido%2F11111111/);
  assert.equal(f.outbox.state,'accepted');assert.equal(f.outbox.channel,'email');assert.equal(f.outbox.provider_id,'fixture-provider-id');
  assert.equal(f.rows.orders[0].review_notification_sent,true);assert.equal(f.calls.log.length,1);
  await f.run();assert.equal(f.calls.email.length,1);assert.equal(f.calls.log.length,1);
});

test('email primary prevents duplicate push, including overlapping runs',async()=>{
  const f=fixture({subscriptions:[validPush,{...validPush,endpoint:'https://fixture.invalid/second'}]});
  await Promise.all([f.run(),f.run()]);
  assert.equal(f.calls.email.length,1);assert.equal(f.calls.push.length,0);
  assert.equal(f.outbox.state,'accepted');assert.equal(f.calls.log.length,1);
});

test('definite email rejection keeps existing valid push fallback',async()=>{
  const f=fixture({emailStatus:403,subscriptions:[validPush,{...validPush,endpoint:'https://fixture.invalid/second'}]});
  const result=await f.run();
  assert.equal(result.accepted_push,1);assert.equal(f.calls.email.length,1);assert.equal(f.calls.push.length,1);
  assert.equal(f.calls.push[0].path,'/pedido/'+orderId);assert.equal(f.outbox.channel,'push');
  assert.equal(f.rows.orders[0].review_notification_sent,true);
});

test('unconfigured email or unconfirmed email can use valid push; never send email to an unconfirmed address',async()=>{
  for(const f of [fixture({noEmailKey:true}),fixture({user:{email_confirmed_at:null}})]){
    assert.equal((await f.run()).accepted_push,1);assert.equal(f.calls.email.length,0);assert.equal(f.calls.push.length,1);
  }
});

test('no working channel never marks sent, retries only bounded known-no-delivery failures',async()=>{
  const f=fixture({noEmailKey:true,push:false});
  assert.equal((await f.run()).deferred,1);assert.equal(f.outbox.attempt_count,1);
  assert.equal(f.rows.orders[0].review_notification_sent,false);assert.equal(f.calls.log.length,0);
  await f.run();assert.equal(f.outbox.attempt_count,1);
  f.advance(1);assert.equal((await f.run()).deferred,1);assert.equal(f.outbox.attempt_count,2);
  f.advance(1);assert.equal((await f.run()).failed,1);assert.equal(f.outbox.state,'failed');
  assert.equal(f.outbox.attempt_count,3);assert.equal(f.rows.orders[0].review_notification_sent,false);
  f.advance(1);await f.run();assert.equal(f.outbox.attempt_count,3);
  assert.equal(f.calls.email.length,0);assert.equal(f.calls.push.length,0);
});

test('ambiguous Resend outcomes are never followed by a push or a retry',async()=>{
  for(const opts of [{networkFail:true},{emailStatus:503},{emailStatus:429},{emailStatus:409},{emailStatus:408}]){
    const f=fixture(opts);assert.equal((await f.run()).uncertain,1);assert.equal(f.outbox.state,'uncertain');
    assert.equal(f.rows.orders[0].review_notification_sent,false);assert.equal(f.calls.push.length,0);
    f.advance(1);await f.run();assert.equal(f.calls.email.length,1);assert.equal(f.calls.push.length,0);
  }
});

test('ambiguous push also stops, including another device and retry',async()=>{
  const f=fixture({noEmailKey:true,pushDelivery:{state:'uncertain'},subscriptions:[validPush,validPush]});
  assert.equal((await f.run()).uncertain,1);assert.equal(f.calls.push.length,1);
  assert.equal(f.rows.orders[0].review_notification_sent,false);
  f.advance(1);await f.run();assert.equal(f.calls.push.length,1);
});

test('persistence failure after acceptance is safe: no repeat from sending state',async()=>{
  const f=fixture({failAcceptedPersist:true});
  assert.equal((await f.run()).error,1);assert.equal(f.outbox.state,'email_sending');
  assert.equal(f.rows.orders[0].review_notification_sent,false);
  f.advance(1);await f.run();assert.equal(f.calls.email.length,1);
});

test('durable provider acceptance reconciles a failed legacy flag without sending again',async()=>{
  const f=fixture({failOrderFlagOnce:true});
  assert.equal((await f.run()).error,1);assert.equal(f.outbox.state,'accepted');
  assert.equal(f.rows.orders[0].review_notification_sent,false);
  assert.equal((await f.run()).reconciled,1);assert.equal(f.calls.email.length,1);
  assert.equal(f.rows.orders[0].review_notification_sent,true);
});

test('reviewed, old, unready, nonpaid, preview/sandbox and invalid gifts never dispatch',async()=>{
  for(const opts of [
    {review:true},{cutoff:base.toISOString()},{noTrack:true},
    {order:{payment_status:'PENDING'}},{order:{status:'LYRICS_GENERATED'}},{order:{is_preview:true}},
    {order:{sandbox_market:'IT_TEST'}},{order:{music_ready_at:new Date(base-73*H).toISOString()}},
    {gift:{...activeGift,status:'PRODUCTION'}},{gift:{...activeGift,is_test:true}},
    {gift:{...activeGift,payment_confirmed_at:null}},
    {gift:{...activeGift,owner_id:giftId}},
    {gift:{...activeGift,production_order_id:null}},
    {gift:{...activeGift,music_source:'existing'}},
  ]) {
    const f=fixture(opts);await f.run();assert.equal(f.calls.email.length,0);assert.equal(f.calls.push.length,0);
    assert.equal(f.rows.orders[0].review_notification_sent,false);assert.equal(f.outbox,undefined);
  }
});

test('released paid gift points to owner-only review; language and link survive login',async()=>{
  const f=fixture({gift:{...activeGift,details:{language:'it'}},order:{currency:'EUR'},italy:paidItaly});
  assert.equal((await f.run()).accepted_email,1);
  const {payload}=f.calls.email[0];
  assert.match(payload.subject,/esperienza/);assert.match(payload.html,/lang="it"/);
  const url=new URL(reviewReminderUrl(orderId,giftId,'IT'));
  assert.equal(url.origin,'https://creandomusica.it');assert.equal(url.pathname,'/auth');
  assert.equal(safeAuthDestination(url.searchParams.get('redirect')),'/presentes/'+giftId+'#avaliacao');
  assert.match(payload.text,/creandomusica\.it\/auth\?redirect=%2Fpresentes%2F33333333/);
});
test('normal Italian push fallback is localized, and all links reject traversal',async()=>{
  const f=fixture({noEmailKey:true,order:{language:'it',currency:'EUR'},italy:paidItaly});
  assert.equal((await f.run()).accepted_push,1);
  assert.equal(f.calls.push[0].title,'⭐ Cosa ne pensi della tua musica?');
  assert.match(f.calls.push[0].body,/Valuta la tua canzone personalizzata/);
  const url=new URL(reviewReminderUrl(orderId,undefined,'IT'));
  assert.equal(safeAuthDestination(url.searchParams.get('redirect')),'/pedido/'+orderId);
  assert.throws(()=>reviewReminderPath('//evil'),/review_reminder_invalid_id/);
  assert.throws(()=>reviewReminderUrl(orderId,'//evil','IT'),/review_reminder_invalid_id/);
  for(const locale of ['en','es']){
    const p=buildReviewReminderEmail({...order,language:locale},null,'BR',recipient);
    assert.match(p.html,new RegExp('lang="'+locale+'"'));
  }
});

test('paid market is independent of lyric language and stale order currency',async()=>{
  const brazil=fixture({order:{language:'it',currency:'BRL'}});
  assert.equal((await brazil.run()).accepted_email,1);
  assert.match(brazil.calls.email[0].payload.subject,/esperienza/);
  assert.match(brazil.calls.email[0].payload.text,/https:\/\/criandomusicas\.com\.br\/auth/);
  const italy=fixture({order:{language:'pt-BR',currency:'BRL'},italy:paidItaly});
  assert.equal((await italy.run()).accepted_email,1);
  assert.match(italy.calls.email[0].payload.subject,/experiência/);
  assert.match(italy.calls.email[0].payload.text,/https:\/\/creandomusica\.it\/auth/);
  for(const opts of [
    {order:{currency:'EUR'}},
    {italy:{...paidItaly,user_id:giftId}},
    {italy:{...paidItaly,paid_at:null}},
    {italy:{...paidItaly,currency:'brl'}},
    {italy:{...paidItaly,amount_cents:0}},
  ]){
    const f=fixture(opts);
    await f.run();assert.equal(f.calls.email.length,0);assert.equal(f.calls.push.length,0);
    assert.equal(f.rows.orders[0].review_notification_sent,false);
  }
});
test('dispatch disable rechecked immediately before each provider',async()=>{
  const stopped=fixture({disableAfterOwner:true});
  assert.equal((await stopped.run()).deferred,1);
  assert.equal(stopped.calls.email.length,0);assert.equal(stopped.calls.push.length,0);
  assert.equal(stopped.outbox.state,'pending');assert.equal(stopped.rows.orders[0].review_notification_sent,false);
  const rejected=fixture({emailStatus:403,disableAfterEmail:true});
  assert.equal((await rejected.run()).deferred,1);
  assert.equal(rejected.calls.email.length,1);assert.equal(rejected.calls.push.length,0);
  assert.equal(rejected.rows.orders[0].review_notification_sent,false);
});

test('HTTP entry rejects missing/invalid job credentials and nonadmin customer before any work',async()=>{
  const f=fixture();let runs=0;
  const make=auth=>createReviewReminderHandler({
    authenticate:async()=>({admin:f.db,...auth}),scheduled:hasScheduledJobCredential,
    authError:(headers,status)=>new Response(null,{status,headers}),run:async()=>{runs++;return{orders_processed:0}},
  });
  const req=(headers={},method='POST')=>new Request('https://fixture.invalid',{method,headers});
  let handler=make({isAdmin:false,user:null});
  const noKey=await handler(req());assert.equal(noKey.status,401);assert.equal(noKey.headers.get('X-Review-Reminder-Version'),'2026-12-29-v1');
  assert.equal((await handler(req({'x-scheduled-job-key':'wrong'}))).status,401);
  const getRejected=await handler(req({},'GET'));
  assert.equal(getRejected.status,405);assert.equal(getRejected.headers.get('X-Review-Reminder-Version'),'2026-12-29-v1');
  assert.equal((await handler(req({},'OPTIONS'))).status,200);
  assert.equal(runs,0);
  handler=make({isAdmin:false,user:{id:ownerId}});
  assert.equal((await handler(req())).status,403);assert.equal(runs,0);
  handler=make({isAdmin:false,user:null});
  const scheduledResponse=await handler(req({'x-scheduled-job-key':'fixture-key'}));
  assert.equal(scheduledResponse.status,200);assert.equal(scheduledResponse.headers.get('X-Review-Reminder-Version'),'2026-12-29-v1');assert.equal(runs,1);
  handler=make({isAdmin:true,user:{id:ownerId}});
  assert.equal((await handler(req())).status,200);assert.equal(runs,2);
});

test('migration is rollout-guarded, service-only and repairs only the existing job',()=>{
  const sql=readFileSync(new URL('../../drizzle/migrations/0015_review_reminder_outbox.sql',import.meta.url),'utf8');
  assert.match(sql,/dispatch_enabled boolean NOT NULL DEFAULT false/);
  assert.match(sql,/s.singleton AND s.dispatch_enabled/);
  assert.match(sql,/o.music_ready_at >= s.eligible_ready_from/);
  assert.match(sql,/p.user_id = o.user_id AND p.status = 'paid'/);
  assert.match(sql,/p.currency = 'eur' AND p.amount_cents > 0 AND p.paid_at IS NOT NULL/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public.list_review_reminder_candidates\(\) FROM PUBLIC, anon, authenticated/);
  for(const table of ['review_reminder_outbox','review_reminder_settings']){
    assert.match(sql,new RegExp('ALTER TABLE public\\.'+table+' ENABLE ROW LEVEL SECURITY'));
    assert.match(sql,new RegExp('REVOKE ALL ON public\\.'+table+' FROM PUBLIC, anon, authenticated'));
  }
  assert.match(sql,/cron.alter_job\(/);assert.match(sql,/jobname = 'send-review-reminders'/);
  assert.match(sql,/'x-scheduled-job-key',credential::text/);assert.match(sql,/timeout_milliseconds := 120000/);
  assert.match(sql,/WHERE singleton AND dispatch_enabled/);assert.doesNotMatch(sql,/cron.unschedule|cron.schedule\(/);
});
