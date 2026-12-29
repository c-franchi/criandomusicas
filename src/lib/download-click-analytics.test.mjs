import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recordTrackDownloadClick } from './download-click-analytics.ts';
import { buildAnalyticsReport, eligibleMarketOrders, loadAnalyticsSource } from './share-analytics-report.ts';

const real = (id = 'o1', overrides = {}) => ({ id, user_id: 'u1', status: 'COMPLETED', payment_status: 'PAID', is_preview: false, sandbox_market: null, song_title: 'Música '+id, music_style: null, currency: 'BRL', ...overrides });
const track = { id: 't1', status: 'READY', audio_url: 'https://invalid.test/audio.mp3' };
const event = (order_id, event_type, created_at = '2026-12-29T16:00:00Z') => ({ order_id, event_type, platform: 'web', created_at });
const mockRecord = (error = null, throws = false) => {
  const calls=[];
  return { calls, client: { from(table) { assert.equal(table,'download_click_analytics'); return { async insert(value) { calls.push(value); if (throws) throw new Error('offline'); return { error }; } }; } } };
};

test('customer click records only the order and ready track IDs', async () => {
  const f=mockRecord(); await recordTrackDownloadClick(f.client, real(), track, 'u1', false);
  assert.deepEqual(f.calls, [{order_id:'o1',track_id:'t1'}]);
});
test('guard skips unauthenticated, admin, other owner, tests, previews, unpaid, not ready and audio absent', async () => {
  const f=mockRecord();
  for (const [o,t,actor,admin] of [
    [real(),track,undefined,false], [real(),track,'u1',true], [real(),track,'someone',false], [null,track,'u1',false],
    [real('o1',{sandbox_market:'IT_TEST'}),track,'u1',false], [real('o1',{is_preview:true}),track,'u1',false],
    [real('o1',{payment_status:'PENDING'}),track,'u1',false], [real('o1',{payment_status:'REFUNDED'}),track,'u1',false],
    [real('o1',{status:'MUSIC_GENERATING'}),track,'u1',false], [real(),{...track,status:'FAILED'},'u1',false], [real(),{...track,audio_url:null},'u1',false],
  ]) await recordTrackDownloadClick(f.client,o,t,actor,admin);
  assert.deepEqual(f.calls,[]);
});
test('telemetry errors are non-blocking; native anchor action occurs before recording', async () => {
  for (const f of [mockRecord(new Error('denied')),mockRecord(null,true)]) await assert.doesNotReject(() => recordTrackDownloadClick(f.client,real(),track,'u1',false));
  const orderDetails = readFileSync(new URL('../pages/OrderDetails.tsx', import.meta.url),'utf8');
  const body=orderDetails.slice(orderDetails.indexOf('const downloadTrack ='),orderDetails.indexOf('// Get the actual song title'));
  assert(body.indexOf('link.click();') >= 0); assert(body.indexOf('link.click();') < body.indexOf('void recordTrackDownloadClick'));
  assert(!body.includes('await recordTrackDownloadClick'));
});

function reportSource() {
  return {
    orders:[real('br'),real('it'),real('other',{currency:'EUR'}),real('test',{sandbox_market:'IT_TEST'}),real('preview',{is_preview:true}),real('unpaid',{payment_status:'PENDING'}),real('refunded',{payment_status:'REFUNDED'}),real('pending',{status:'MUSIC_GENERATING'}),real('gift-test')],
    italyPayments:[{order_id:'it',user_id:'u1',currency:'eur',status:'paid'},{order_id:'br',user_id:'another',currency:'eur',status:'paid'},{order_id:'br',user_id:'u1',currency:'eur',status:'open'}],
    testGifts:[{checkout_order_id:null,production_order_id:'gift-test',is_test:true}],
    shares:[event('br','share'),event('br','view','2026-12-29T01:59:00Z'),event('br','view'),event('br','play'),event('br','cta_click'),event('br','download_click'),event('it','view'),event('other','view'),event('test','view'),event('preview','view'),event('unpaid','view'),event('refunded','view'),event('pending','view'),event('gift-test','view')],
    downloads:[{order_id:'br',created_at:'2026-12-29T16:00:00Z'},{order_id:'br',created_at:'2026-12-29T16:00:01Z'},{order_id:'it',created_at:'2026-12-29T16:00:00Z'},{order_id:'test',created_at:'2026-12-29T16:00:00Z'}],
    downloadAvailable:true,
  };
}
test('real markets are separate (verified EUR payment overrides stale BRL); excludes test, preview, refund, unpaid and test gift', () => {
  const f=reportSource(); assert.deepEqual(eligibleMarketOrders(f.orders,f.italyPayments,f.testGifts).map(o=>[o.id,o.market]),[['br','BR'],['it','IT'],['other','OTHER']]);
  const br=buildAnalyticsReport(f,'BR',30,new Date('2026-12-29T17:00:00Z'));
  assert.deepEqual(br.totals,{share:1,view:2,play:1,cta_click:1,download_click:2});
  assert.equal(br.activity.length,1); assert.equal(br.activity[0].counts.download_click,2);
  const it=buildAnalyticsReport(f,'IT',30,new Date('2026-12-29T17:00:00Z')); assert.equal(it.totals.download_click,1); assert.equal(it.totals.view,1);
  const all=buildAnalyticsReport(f,'all',30,new Date('2026-12-29T17:00:00Z')); assert.equal(all.totals.view,4); assert.equal(all.totals.download_click,3);
});
test('calendar boundaries are Brasília and public fake download events ignored', () => {
  const f=reportSource(); const br=buildAnalyticsReport(f,'BR',1,new Date('2026-12-29T17:00:00Z'));
  assert.equal(br.daily.find(d=>d.date==='28/12').view,1);
  assert.equal(br.daily.find(d=>d.date==='29/12').view,1);
  assert.equal(br.topSongs[0].views,1); assert.equal(br.totals.download_click,2);
  f.downloadAvailable=false; const degraded=buildAnalyticsReport(f,'all',30,new Date('2026-12-29T17:00:00Z')); assert.equal(degraded.totals.download_click,0); assert.equal(degraded.totals.view,4);
});

test('analytics source reads only narrow fields, paginates past PostgREST default and tolerates unavailable new table', async () => {
  const f=reportSource(); const rows={orders:f.orders,it_live_payments:f.italyPayments,musical_gifts:f.testGifts,share_analytics:Array.from({length:1003},()=>event('br','view')),download_click_analytics:[]}; const calls=[];
  const client={from(table){const q={select(fields){assert.notEqual(fields,'*'); calls.push([table,'select',fields]);return q},eq(){return q},in(){return q},is(){return q},or(){return q},order(){return q},range(start,end){calls.push([table,'range',start,end]);return Promise.resolve(table==='download_click_analytics'?{data:null,error:Error('not deployed')}:{data:rows[table].slice(start,end+1),error:null})}};return q}};
  const result=await loadAnalyticsSource(client); assert.equal(result.shares.length,1003);assert.equal(result.downloadAvailable,false); assert.equal(result.downloads.length,0);
  assert.deepEqual(calls.filter(c=>c[0]==='share_analytics'&&c[1]==='range').map(c=>c.slice(2)),[[0,499],[500,999],[1000,1499]]);
  assert(calls.filter(c=>c[1]==='select').every(c=>!/(?:referrer|audio_url|user_agent|ip_hash|metadata|recipient_name)/.test(c[2])));
});
