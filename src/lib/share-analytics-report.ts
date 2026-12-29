import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../integrations/supabase/types';

export type Market = 'BR' | 'IT' | 'OTHER';
export type MarketFilter = Market | 'all';
export type EventType = 'share' | 'view' | 'play' | 'cta_click' | 'download_click';
export type OrderInfo = Pick<Database['public']['Tables']['orders']['Row'], 'id' | 'user_id' | 'currency' | 'payment_status' | 'status' | 'is_preview' | 'sandbox_market' | 'song_title' | 'music_style'>;
export type ItalyPayment = Pick<Database['public']['Tables']['it_live_payments']['Row'], 'order_id' | 'user_id' | 'currency' | 'status'>;
export type TestGift = Pick<Database['public']['Tables']['musical_gifts']['Row'], 'checkout_order_id' | 'production_order_id' | 'is_test'>;
export type ShareEvent = Pick<Database['public']['Tables']['share_analytics']['Row'], 'order_id' | 'event_type' | 'platform' | 'created_at'>;
export type DownloadClick = Pick<Database['public']['Tables']['download_click_analytics']['Row'], 'order_id' | 'created_at'>;
export interface AnalyticsSource {
  orders: OrderInfo[];
  italyPayments: ItalyPayment[];
  testGifts: TestGift[];
  shares: ShareEvent[];
  downloads: DownloadClick[];
  downloadAvailable: boolean;
}

export const MARKET_NAMES: Record<Market, string> = { BR: 'Brasil · BRL', IT: 'Itália · EUR', OTHER: 'Origem não confirmada' };
const LEGACY_EVENTS = ['share', 'view', 'play', 'cta_click'] as const;

/** Only completed/ready, paid, non-test orders belong in the commercial report. */
export function eligibleMarketOrders(orders: OrderInfo[], payments: ItalyPayment[], gifts: TestGift[]) {
  const testIds = new Set(gifts.filter(g => g.is_test).flatMap(g => [g.checkout_order_id, g.production_order_id]).filter(Boolean));
  const italianPayments = new Set(payments.filter(p => p.status === 'paid' && p.currency.toLowerCase() === 'eur').map(p => `${p.order_id}:${p.user_id}`));
  return orders.filter(o => o.payment_status === 'PAID' && ['MUSIC_READY', 'COMPLETED'].includes(o.status)
    && o.sandbox_market == null && o.is_preview !== true && !testIds.has(o.id))
    .map(o => ({ ...o, market: (italianPayments.has(`${o.id}:${o.user_id}`) ? 'IT' : o.currency.toUpperCase() === 'BRL' ? 'BR' : 'OTHER') as Market }));
}

const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
function dateKey(date: Date): string {
  const parts = dateFormat.formatToParts(date);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function eventDateKey(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? dateKey(parsed) : null;
}
/** Calendar arithmetic on the Brasília day, independent of browser timezone. */
function dayBefore(today: string, days: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

interface Event { order_id: string; event_type: EventType; platform: string | null; created_at: string | null }
const zeroCounts = (): Record<EventType, number> => ({ share: 0, view: 0, play: 0, cta_click: 0, download_click: 0 });

export function buildAnalyticsReport(source: AnalyticsSource, market: MarketFilter, topDays: number, now = new Date()) {
  const orders = eligibleMarketOrders(source.orders, source.italyPayments, source.testGifts).filter(o => market === 'all' || o.market === market);
  const byOrder = new Map(orders.map(o => [o.id, { order: o, counts: zeroCounts(), latest: null as string | null }]));
  const allEvents: Event[] = [
    ...source.shares.flatMap(e => e.order_id && LEGACY_EVENTS.includes(e.event_type as typeof LEGACY_EVENTS[number])
      ? [{ ...e, order_id: e.order_id, event_type: e.event_type as EventType }] : []),
    // Never trust a download event inserted into the public share table.
    ...(source.downloadAvailable ? source.downloads.map(e => ({ ...e, event_type: 'download_click' as const, platform: null })) : []),
  ];
  const today = dateKey(now);
  const cutoff = topDays > 0 ? dayBefore(today, topDays - 1) : null;
  const days = Array.from({ length: 30 }, (_, index) => dayBefore(today, 29 - index));
  const daily = new Map(days.map(day => [day, zeroCounts()]));
  const totals = zeroCounts();
  const top = new Map<string, number>();
  const platforms = new Map<string, number>();
  for (const e of allEvents) {
    const row = byOrder.get(e.order_id);
    if (!row) continue;
    totals[e.event_type]++;
    row.counts[e.event_type]++;
    if (e.created_at && Number.isFinite(Date.parse(e.created_at)) && (!row.latest || Date.parse(e.created_at) > Date.parse(row.latest))) row.latest = e.created_at;
    const key = eventDateKey(e.created_at);
    if (key && daily.has(key)) daily.get(key)![e.event_type]++;
    if (e.event_type === 'view' && (!cutoff || (key && key >= cutoff && key <= today))) top.set(e.order_id, (top.get(e.order_id) || 0) + 1);
    if (e.event_type === 'share' && e.platform) platforms.set(e.platform, (platforms.get(e.platform) || 0) + 1);
  }
  const title = (o: OrderInfo) => o.song_title || o.music_style || `Música ${o.id.slice(0, 6)}`;
  return {
    totals,
    daily: days.map(day => ({ date: `${day.slice(8, 10)}/${day.slice(5, 7)}`, ...daily.get(day)! })),
    topSongs: [...top].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, views]) => ({ id, title: title(byOrder.get(id)!.order), views })),
    platforms: [...platforms].sort((a, b) => b[1] - a[1]),
    activity: [...byOrder.values()].map(r => ({ id: r.order.id, title: title(r.order), market: r.order.market, counts: r.counts, latest: r.latest }))
      .sort((a, b) => (b.latest ? Date.parse(b.latest) : 0) - (a.latest ? Date.parse(a.latest) : 0)),
  };
}

/** PostgREST caps each response; range ensures totals are not silently capped. */
async function pageAll<T>(getPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const result: T[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await getPage(start, start + pageSize - 1);
    if (error) throw error;
    result.push(...(data || []));
    if ((data?.length || 0) < pageSize) return result;
  }
}

export async function loadAnalyticsSource(client: SupabaseClient<Database>): Promise<AnalyticsSource> {
  const [orders, italyPayments, testGifts, shares, downloadResult] = await Promise.all([
    pageAll<OrderInfo>((start, end) => client.from('orders').select('id,user_id,currency,payment_status,status,is_preview,sandbox_market,song_title,music_style').eq('payment_status', 'PAID').in('status', ['MUSIC_READY', 'COMPLETED']).is('sandbox_market', null).or('is_preview.is.null,is_preview.eq.false').order('id').range(start, end)),
    pageAll<ItalyPayment>((start, end) => client.from('it_live_payments').select('order_id,user_id,currency,status').eq('status', 'paid').order('id').range(start, end)),
    pageAll<TestGift>((start, end) => client.from('musical_gifts').select('checkout_order_id,production_order_id,is_test').eq('is_test', true).order('id').range(start, end)),
    pageAll<ShareEvent>((start, end) => client.from('share_analytics').select('order_id,event_type,platform,created_at').in('event_type', [...LEGACY_EVENTS]).order('id').range(start, end)),
    pageAll<DownloadClick>((start, end) => client.from('download_click_analytics').select('order_id,created_at').order('id').range(start, end))
      .then(downloads => ({ downloads, downloadAvailable: true }), () => ({ downloads: [] as DownloadClick[], downloadAvailable: false })),
  ]);
  return { orders, italyPayments, testGifts, shares, ...downloadResult };
}
