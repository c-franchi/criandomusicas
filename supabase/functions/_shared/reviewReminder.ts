import { resolveGenerationLanguage } from "./generationLanguage.ts";
import { generationNotificationCopy } from "./orderLanguageCopy.ts";
import { escapeHtml } from "./html.ts";

const HOUR = 60 * 60 * 1000;
const MIN_AGE = 24 * HOUR;
const MAX_AGE = 72 * HOUR;
const MAX_ATTEMPTS = 3;
const BATCH = 12;
const PARALLEL = 4;
const MAX_PUSH = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Order = {
  id: string; user_id: string; payment_status: string; status: string;
  is_preview: boolean | null; sandbox_market: string | null; language: string | null;
  currency: string | null; music_ready_at: string; review_notification_sent: boolean | null;
};
type Gift = {
  id: string; owner_id: string; status: string; is_test: boolean | null;
  payment_confirmed_at: string | null; music_source: string | null;
  production_order_id: string | null; details?: { language?: string } | null;
  track_version: number;
};
export type Market = "BR" | "IT";
type Context = {order: Order; gift: Gift | null; market: Market};
type State = "pending" | "email_sending" | "push_sending" | "accepted" | "uncertain" | "failed" | "skipped";
type Outbox = {
  order_id: string; ready_at: string; expires_at: string; next_attempt_at: string;
  state: State; attempt_count: number; channel: "email" | "push" | null;
  provider_id: string | null;
};
export type Delivery = {
  state: "accepted" | "rejected" | "uncertain";
  code?: string;
  providerId?: string;
};
export type PushSubscription = { endpoint: string; p256dh: string; auth: string };
type Config = { resendKey?: string; pushEnabled: boolean };
type Dependencies = {
  sendEmail?: typeof fetch;
  sendPush: (subscription: PushSubscription, title: string, body: string, url: string) => Promise<Delivery>;
  now?: () => Date;
};

export function isReviewReminderEligible(order: Order | null, start: Date, now: Date): order is Order {
  if (!order || !UUID.test(order.id) || !UUID.test(order.user_id) ||
      order.payment_status !== "PAID" || !["MUSIC_READY","COMPLETED"].includes(order.status) ||
      order.is_preview === true || order.sandbox_market !== null || order.review_notification_sent === true) return false;
  const ready = Date.parse(order.music_ready_at);
  const age = now.getTime() - ready;
  return Number.isFinite(ready) && ready >= start.getTime() && age >= MIN_AGE && age < MAX_AGE;
}

export function isReviewGiftEligible(order: Order, gift: Gift | null): boolean {
  return !gift || (UUID.test(gift.id) && gift.owner_id === order.user_id &&
    gift.status === "ACTIVE" && gift.is_test === false && !!gift.payment_confirmed_at &&
    gift.music_source === "new" && gift.production_order_id === order.id);
}

export function reviewReminderPath(orderId: string, giftId?: string): string {
  if (!UUID.test(orderId) || (giftId !== undefined && !UUID.test(giftId))) {
    throw Error("review_reminder_invalid_id");
  }
  // Preserve existing buyer-only review route, never send a public recipient token.
  return giftId ? "/presentes/" + giftId + "#avaliacao" : "/pedido/" + orderId;
}

export function reviewReminderUrl(orderId: string, giftId: string | undefined, market: Market): string {
  if (market !== "BR" && market !== "IT") throw Error("review_reminder_invalid_market");
  const host = market === "IT" ? "https://creandomusica.it" : "https://criandomusicas.com.br";
  return host + "/auth?redirect=" + encodeURIComponent(reviewReminderPath(orderId, giftId));
}

const copies = {
  "pt-BR": {
    subject: "Como foi sua experiência com a sua música?",
    body: "Sua música personalizada está pronta há pelo menos 24 horas. Se você já ouviu, gostaríamos de saber o que achou. A avaliação é opcional e nos ajuda a melhorar. Entre na sua conta para avaliar seu pedido.",
    cta: "Deixar minha avaliação",
  },
  "it": {
    subject: "Com'è stata la tua esperienza con la tua musica?",
    body: "La tua musica personalizzata è pronta da almeno 24 ore. Se l'hai già ascoltata, ci piacerebbe sapere cosa ne pensi. La recensione è facoltativa e ci aiuta a migliorare. Accedi al tuo account per valutare l'ordine.",
    cta: "Lascia la mia recensione",
  },
  "en": {
    subject: "How was your experience with your music?",
    body: "Your personalized music has been ready for at least 24 hours. If you've listened to it, we'd love to hear what you thought. Leaving a review is optional and helps us improve. Sign in to your account to review your order.",
    cta: "Leave my review",
  },
  "es": {
    subject: "¿Cómo fue tu experiencia con tu música?",
    body: "Tu música personalizada está lista desde hace al menos 24 horas. Si ya la escuchaste, nos gustaría saber qué te pareció. La evaluación es opcional y nos ayuda a mejorar. Entra en tu cuenta para evaluar tu pedido.",
    cta: "Dejar mi evaluación",
  },
};

export function buildReviewReminderEmail(order: Order, gift: Gift | null, market: Market, email: string) {
  const lang = resolveGenerationLanguage(gift?.details?.language, order.language);
  const copy = copies[lang];
  const url = reviewReminderUrl(order.id, gift?.id, market);
  return {
    from: "Criando Músicas <noreply@criandomusicas.com.br>",
    reply_to: "contato@criandomusicas.com.br",
    to: [email],
    subject: copy.subject,
    text: copy.body + "\n\n" + copy.cta + ": " + url,
    html: '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family:Arial,sans-serif;color:#202124"><h1>' +
      escapeHtml(copy.subject) + '</h1><p>' + escapeHtml(copy.body) + '</p><p><a href="' +
      escapeHtml(url) + '" style="color:#5b21b6;font-weight:bold">' + escapeHtml(copy.cta) +
      '</a></p><p>Criando Músicas</p></body></html>',
  };
}

// A missing/definitively rejected channel may use the fallback. A request that
// might have reached the provider must NEVER cause a second cross-channel send.
export async function sendReviewReminderEmail(
  order: Order, gift: Gift | null, market: Market, email: string, key: string, send: typeof fetch = fetch,
): Promise<Delivery> {
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key, "Content-Type": "application/json",
        "Idempotency-Key": "review-reminder/" + order.id,
      },
      body: JSON.stringify(buildReviewReminderEmail(order, gift, market, email)),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) {
      const result = await response.json().catch(() => null);
      return typeof result?.id === "string" && result.id.length > 0
        ? {state: "accepted", providerId: result.id}
        : {state: "uncertain", code: "email_acceptance_unverified"};
    }
    // Do not expose provider response bodies, customer addresses or API keys in logs.
    if (response.status >= 400 && response.status < 500 &&
        ![408,409,429].includes(response.status)) {
      return {state: "rejected", code: "email_http_" + response.status};
    }
    return {state: "uncertain", code: "email_ambiguous_http_" + response.status};
  } catch {
    return {state: "uncertain", code: "email_ambiguous_network"};
  }
}

const iso = (d: Date) => d.toISOString();
const safeError = (condition: boolean, code: string) => { if (!condition) throw Error(code); };

async function loadContext(db: any, orderId: string, start: Date, now: Date): Promise<Context | null> {
  const {data: order, error: orderError} = await db.from("orders")
    .select("id,user_id,payment_status,status,is_preview,sandbox_market,language,currency,music_ready_at,review_notification_sent")
    .eq("id",orderId).maybeSingle();
  safeError(!orderError,"review_reminder_order_lookup_failed");
  if (!isReviewReminderEligible(order,start,now)) return null;

  const {data: gift,error: giftError} = await db.from("musical_gifts")
    .select("id,owner_id,status,is_test,payment_confirmed_at,music_source,production_order_id,details,track_version")
    .or("production_order_id.eq." + order.id + ",checkout_order_id.eq." + order.id).maybeSingle();
  safeError(!giftError,"review_reminder_gift_lookup_failed");
  if (!isReviewGiftEligible(order,gift)) return null;

  const {data: review,error: reviewError} = await db.from("reviews").select("id")
    .eq("order_id",order.id).limit(1).maybeSingle();
  safeError(!reviewError,"review_reminder_review_lookup_failed");
  if (review) return null;

  let track = db.from("tracks").select("id").eq("order_id",order.id).eq("status","READY").like("audio_url","https://%");
  if (gift) track = track.eq("version",gift.track_version);
  const {data: readyTrack,error: trackError} = await track.limit(1).maybeSingle();
  safeError(!trackError,"review_reminder_track_lookup_failed");
  if (!readyTrack) return null;
  // Market and copy language are independent: Brazilian customers may order
  // Italian lyrics, and legacy Italy orders may still carry BRL. Only a signed
  // live Italy payment recorded for the exact order and owner proves IT market.
  const {data: paidItaly,error: paidItalyError} = await db.from("it_live_payments")
    .select("order_id,user_id,currency,status,amount_cents,paid_at")
    .eq("order_id",order.id).eq("status","paid").maybeSingle();
  safeError(!paidItalyError,"review_reminder_payment_market_lookup_failed");
  let market: Market = "BR";
  if (paidItaly) {
    if (paidItaly.order_id!==order.id || paidItaly.user_id!==order.user_id ||
        paidItaly.currency!=="eur" || paidItaly.status!=="paid" ||
        typeof paidItaly.amount_cents!=="number" || paidItaly.amount_cents<=0 ||
        !paidItaly.paid_at || !Number.isFinite(Date.parse(paidItaly.paid_at))) return null;
    market = "IT";
  } else if (order.currency?.toUpperCase()==="EUR") {
    // A claimed EUR order without its authoritative paid live reference needs
    // reconciliation, not a reminder from a guessed market.
    return null;
  }
  return {order,gift,market};
}

async function dispatchStillEnabled(db: any, start: Date): Promise<boolean> {
  try {
    const {data,error} = await db.from("review_reminder_settings")
      .select("eligible_ready_from,dispatch_enabled").eq("singleton",true).single();
    return !error && data?.dispatch_enabled===true &&
      Date.parse(data.eligible_ready_from)===start.getTime();
  } catch {return false;}
}

async function readOutbox(db: any, orderId: string): Promise<Outbox | null> {
  const {data,error} = await db.from("review_reminder_outbox").select("order_id,ready_at,expires_at,next_attempt_at,state,attempt_count,channel,provider_id")
    .eq("order_id",orderId).maybeSingle();
  safeError(!error,"review_reminder_outbox_lookup_failed");
  return data;
}

async function moveState(db: any, orderId: string, expected: State, state: State, now: Date, fields: Record<string,unknown> = {}) {
  const {data,error} = await db.from("review_reminder_outbox")
    .update({...fields,state,updated_at:iso(now)})
    .eq("order_id",orderId).eq("state",expected).select("order_id").maybeSingle();
  safeError(!error && !!data,"review_reminder_state_persist_failed");
}

async function markOrderNotified(db: any, orderId: string) {
  // Only invoked after the outbox has persisted a provider-accepted channel.
  const {error} = await db.from("orders").update({review_notification_sent:true}).eq("id",orderId);
  safeError(!error,"review_reminder_order_flag_failed");
}

async function logAccepted(db: any, order: Order, gift: Gift | null) {
  try {
    const copy = generationNotificationCopy(resolveGenerationLanguage(gift?.details?.language,order.language));
    // "sent" is the existing notification log vocabulary, not proof of human
    // delivery/open; outbox is authoritative for channel/provider acceptance.
    const {error} = await db.from("notification_logs").insert({
      user_id:order.user_id,order_id:order.id,title:copy.reviewTitle,body:copy.reviewBody,status:"sent",
    });
    if (error) console.error("review_reminder_log_failed");
  } catch { console.error("review_reminder_log_failed"); }
}

async function accept(db: any, context: Context, expected: State, channel: "email" | "push", now: Date, delivery: Delivery) {
  await moveState(db,context.order.id,expected,"accepted",now,{
    channel,provider_id:delivery.providerId??null,last_error_code:null,
  });
  // Once accepted is durable, failures updating the legacy flag/log must not
  // cause another send. A subsequent run can reconcile only the flag.
  await markOrderNotified(db,context.order.id);
  await logAccepted(db,context.order,context.gift);
}

async function deferNoDelivery(db: any, claim: Outbox, expected: State, now: Date, code: string) {
  const retryAt = new Date(now.getTime()+HOUR);
  const retry = claim.attempt_count < MAX_ATTEMPTS && retryAt.getTime() < Date.parse(claim.expires_at);
  await moveState(db,claim.order_id,expected,retry?"pending":"failed",now,{
    channel:null,last_error_code:code,next_attempt_at:iso(retryAt),
  });
  return retry ? "deferred" : "failed";
}

async function runOrder(
  db: any, orderId: string, start: Date, cfg: Config, deps: Dependencies, now: () => Date,
): Promise<string> {
  if (!UUID.test(orderId)) return "skipped";
  let context = await loadContext(db,orderId,start,now());
  if (!context) return "skipped";
  const {order} = context;

  // No duplicate regardless of provider idempotency expiry or overlapping
  // cron/admin invocations. No sensitive message content or recipient stored.
  const ready = Date.parse(order.music_ready_at);
  const {error: enqueueError} = await db.from("review_reminder_outbox").upsert({
    order_id:orderId,ready_at:new Date(ready).toISOString(),expires_at:new Date(ready+MAX_AGE).toISOString(),
  },{onConflict:"order_id",ignoreDuplicates:true});
  safeError(!enqueueError,"review_reminder_enqueue_failed");
  const current = await readOutbox(db,orderId);
  safeError(!!current,"review_reminder_outbox_missing");
  if (!current) return "error";
  if (current.state === "accepted") {
    // A previous run may have persisted provider acceptance but been interrupted
    // before setting the old flag. Never re-send to repair bookkeeping.
    await markOrderNotified(db,orderId);
    return "reconciled";
  }
  if (current.state !== "pending" || current.attempt_count >= MAX_ATTEMPTS ||
      Date.parse(current.next_attempt_at)>now().getTime() ||
      Date.parse(current.expires_at)<=now().getTime() ||
      Date.parse(current.ready_at)!==ready) return "skipped";

  // Claim before any provider call. A crash after claim leaves an ambiguous
  // sending state for operator review, never an automatic lease re-send.
  const {data: claimed,error: claimError} = await db.from("review_reminder_outbox")
    .update({state:"email_sending",channel:"email",attempt_count:current.attempt_count+1,claimed_at:iso(now()),updated_at:iso(now())})
    .eq("order_id",orderId).eq("state","pending").eq("attempt_count",current.attempt_count)
    .lte("next_attempt_at",iso(now())).select("order_id").maybeSingle();
  safeError(!claimError,"review_reminder_claim_failed");
  if (!claimed) return "skipped";
  const claim = {...current,attempt_count:current.attempt_count+1};

  let owner: any;
  try {
    // Recheck after CAS, immediately before attempting either channel.
    context = await loadContext(db,orderId,start,now());
    if (!context || context.order.user_id !== order.user_id ||
        Date.parse(context.order.music_ready_at)!==ready) {
      await moveState(db,orderId,"email_sending","skipped",now(),{channel:null,last_error_code:"eligibility_changed"});
      return "skipped";
    }
    const {data,error} = await db.auth.admin.getUserById(context.order.user_id);
    if (error || data?.user?.id !== context.order.user_id) return await deferNoDelivery(db,claim,"email_sending",now(),"owner_auth_unavailable");
    owner = data.user;
  } catch {
    return await deferNoDelivery(db,claim,"email_sending",now(),"pre_delivery_lookup_failed");
  }

  let rejectedCode = "email_channel_unavailable";
  // Address only comes from the verified order owner's authenticated account.
  // Unconfirmed/absent email is not safe to send to; valid push can still work.
  if (cfg.resendKey && typeof owner.email === "string" && owner.email.trim() && owner.email_confirmed_at) {
    // Recheck operator rollback/activation after owner lookup, immediately before network I/O.
    if (!await dispatchStillEnabled(db,start)) return await deferNoDelivery(db,claim,"email_sending",now(),"dispatch_disabled_before_email");
    const email = await sendReviewReminderEmail(context.order,context.gift,context.market,owner.email,cfg.resendKey,deps.sendEmail);
    if (email.state === "accepted") {
      await accept(db,context,"email_sending","email",now(),email);
      return "accepted_email";
    }
    if (email.state === "uncertain") {
      await moveState(db,orderId,"email_sending","uncertain",now(),{channel:"email",last_error_code:email.code});
      return "uncertain";
    }
    rejectedCode = email.code??"email_rejected";
  }

  // It is known that no email was accepted. Try a valid push subscription.
  if (!cfg.pushEnabled) return await deferNoDelivery(db,claim,"email_sending",now(),rejectedCode+"_push_unavailable");
  let subscriptions: PushSubscription[] = [];
  try {
    const {data,error} = await db.from("push_subscriptions").select("endpoint,p256dh,auth")
      .eq("user_id",context.order.user_id).eq("is_active",true).limit(MAX_PUSH);
    if (error) return await deferNoDelivery(db,claim,"email_sending",now(),"push_lookup_failed");
    subscriptions = data??[];
    // A customer who just submitted a review or order which became invalid must
    // not get a fallback reminder because the first channel failed.
    const refreshed = await loadContext(db,orderId,start,now());
    if (!refreshed || refreshed.order.user_id!==order.user_id || Date.parse(refreshed.order.music_ready_at)!==ready) {
      await moveState(db,orderId,"email_sending","skipped",now(),{channel:null,last_error_code:"eligibility_changed"});
      return "skipped";
    }
    context = refreshed;
  } catch {
    return await deferNoDelivery(db,claim,"email_sending",now(),"pre_push_lookup_failed");
  }
  if (!subscriptions.length) return await deferNoDelivery(db,claim,"email_sending",now(),rejectedCode+"_no_push");
  await moveState(db,orderId,"email_sending","push_sending",now(),{channel:"push",last_error_code:rejectedCode});
  const copy = generationNotificationCopy(resolveGenerationLanguage(context.gift?.details?.language,context.order.language));
  const path = reviewReminderPath(context.order.id,context.gift?.id);
  // Preserve push fallback but send a single accepted reminder, not duplicates
  // across multiple devices. Try a second subscription only after rejection.
  for (const subscription of subscriptions) {
    if (!await dispatchStillEnabled(db,start)) return await deferNoDelivery(db,claim,"push_sending",now(),"dispatch_disabled_before_push");
    let delivery: Delivery;
    try {delivery = await deps.sendPush(subscription,copy.reviewTitle,copy.reviewBody,path)}
    catch {delivery = {state:"uncertain",code:"push_ambiguous_network"}}
    if (delivery.state === "accepted") {
      await accept(db,context,"push_sending","push",now(),delivery);
      return "accepted_push";
    }
    if (delivery.state === "uncertain") {
      await moveState(db,orderId,"push_sending","uncertain",now(),{channel:"push",last_error_code:delivery.code});
      return "uncertain";
    }
  }
  return await deferNoDelivery(db,claim,"push_sending",now(),"all_push_rejected");
}

export async function runReviewReminders(db: any, config: Config, deps: Dependencies): Promise<Record<string,number>> {
  const now = deps.now??(()=>new Date());
  const {data: settings,error: settingsError} = await db.from("review_reminder_settings")
    .select("eligible_ready_from,dispatch_enabled").eq("singleton",true).single();
  safeError(!settingsError && typeof settings?.eligible_ready_from==="string","review_reminder_settings_unavailable");
  // Migration initially disables dispatch to prevent old code from receiving a repaired cron call before deployment.
  if (settings.dispatch_enabled!==true) return {disabled:1,orders_processed:0};
  const start = new Date(settings.eligible_ready_from);
  safeError(Number.isFinite(start.getTime()),"review_reminder_settings_invalid");
  // No automatic recovery of sending/uncertain rows; only never-accepted,
  // prior definitive/no-channel pending rows can expire.
  const {error: expireError} = await db.from("review_reminder_outbox")
    .update({state:"failed",last_error_code:"expired",updated_at:iso(now())})
    .eq("state","pending").lte("expires_at",iso(now()));
  safeError(!expireError,"review_reminder_expire_failed");
  const {data: candidates,error: candidateError} = await db.rpc("list_review_reminder_candidates");
  safeError(!candidateError && Array.isArray(candidates),"review_reminder_candidates_failed");
  const ids = [...new Set<string>(candidates.map((row:any)=>row.order_id).filter((id:unknown)=>typeof id==="string" && UUID.test(id)))].slice(0,BATCH);
  const totals:Record<string,number> = {orders_processed:ids.length,accepted_email:0,accepted_push:0,reconciled:0,deferred:0,uncertain:0,failed:0,skipped:0,error:0};
  for (let offset=0;offset<ids.length;offset+=PARALLEL) {
    const results = await Promise.allSettled(ids.slice(offset,offset+PARALLEL).map(id=>runOrder(db,id,start,config,deps,now)));
    for (const result of results) {
      if (result.status==="fulfilled") totals[result.value]=(totals[result.value]??0)+1;
      else {
        // Never log arbitrary provider/body/DB error objects.
        totals.error++;
        console.error("review_reminder_order_processing_failed");
      }
    }
  }
  return totals;
}

// Testable request entry point; the actual scheduler credential remains owned
// by the existing requestAuth/scheduledJobAuth helpers.
export function createReviewReminderHandler(deps:{
  authenticate:(req:Request)=>Promise<{admin:any;isAdmin:boolean;user:unknown}>;
  scheduled:(req:Request,admin:any,jobName:string)=>Promise<boolean>;
  authError:(headers:Record<string,string>,status:number)=>Response;
  run:(db:any)=>Promise<Record<string,number>>;
}) {
  const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","X-Review-Reminder-Version":"2026-12-29-v1"};
  return async(req:Request):Promise<Response>=>{
    if (req.method==="OPTIONS") return new Response(null,{headers});
    if (req.method!=="POST") return Response.json({error:"Method not allowed"},{status:405,headers});
    try {
      const auth=await deps.authenticate(req);
      const isScheduled=await deps.scheduled(req,auth.admin,"send-review-reminder");
      if (!auth.isAdmin&&!isScheduled) return deps.authError(headers,auth.user?403:401);
      const totals=await deps.run(auth.admin);
      return Response.json(totals,{headers});
    } catch {
      console.error("review_reminder_job_failed");
      return Response.json({error:"review_reminder_job_failed"},{status:500,headers});
    }
  };
}
