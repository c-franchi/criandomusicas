import { emailFetch } from "./emailRetry.ts";
import { resolveGenerationLanguage } from "./generationLanguage.ts";
import { escapeHtml } from "./html.ts";

type Order = { id: string; user_id: string; payment_status: string; status: string; approved_lyric_id?: string|null; is_preview?: boolean|null; sandbox_market?: string|null; is_instrumental?: boolean|null; has_custom_lyric?: boolean|null; language?: string|null };
type Gift = { owner_id: string; music_source: string; is_test: boolean; payment_confirmed_at: string|null };
type Lyric = { body: string; is_approved?: boolean|null };
type NoticeState = "skipped"|"pending"|"accepted"|"failed"|"uncertain"|"sending";
export const approvalUrl = (orderId: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) throw Error("invalid_order_id");
  return "https://criandomusicas.com.br/auth?redirect="+encodeURIComponent("/criar-musica?orderId="+orderId);
};
export const canNotifyLyrics = (order: Order|null, gift: Gift|null, lyrics: Lyric[]) => !!order && order.payment_status==="PAID" && order.status==="LYRICS_GENERATED" && !order.approved_lyric_id && !order.is_preview && order.sandbox_market!=="IT_TEST" && !order.is_instrumental && !order.has_custom_lyric && (!gift || (!gift.is_test && !!gift.payment_confirmed_at && gift.music_source==="new" && gift.owner_id===order.user_id)) && lyrics.length>=2 && lyrics.every(l=>typeof l.body==="string"&&l.body.trim().length>0&&!l.is_approved);

const copies = {
 "pt-BR": ["Suas letras estão prontas! Escolha sua favorita","Seu pagamento foi confirmado e suas letras estão prontas. Abra seu pedido, entre na sua conta, escolha e aprove a letra para continuarmos a produção da música.","Escolher e aprovar a letra"],
 en: ["Your lyrics are ready! Choose your favorite","Your payment is confirmed and your lyrics are ready. Open your order, sign in, choose and approve your favorite lyrics so we can continue producing your song.","Choose and approve your lyrics"],
 es: ["¡Tus letras están listas! Elige tu favorita","Tu pago está confirmado y tus letras están listas. Abre tu pedido, inicia sesión, elige y aprueba tu letra favorita para que podamos seguir produciendo tu canción.","Elegir y aprobar la letra"],
 it: ["I tuoi testi sono pronti! Scegli il tuo preferito","Il tuo pagamento è confermato e i tuoi testi sono pronti. Apri l’ordine, accedi, scegli e approva il testo preferito per consentirci di continuare la produzione della canzone.","Scegli e approva il testo"],
};
export async function notifyLyricsReady(
  db: any, orderId: string, apiKey: string|undefined, send: typeof emailFetch = emailFetch
): Promise<{state: NoticeState; messageId?:string}> {
  const url=approvalUrl(orderId);
  const {data:order,error:orderError}=await db.from("orders").select("id,user_id,payment_status,status,approved_lyric_id,is_preview,sandbox_market,is_instrumental,has_custom_lyric,language").eq("id",orderId).maybeSingle();
  if(orderError) throw Error("notice_order_lookup_failed");
  if(!order) return {state:"skipped"};
  const {data:gift,error:giftError}=await db.from("musical_gifts").select("owner_id,music_source,is_test,payment_confirmed_at").or("production_order_id.eq."+orderId+",checkout_order_id.eq."+orderId).maybeSingle();
  if(giftError) throw Error("notice_gift_lookup_failed");
  const {data:lyrics,error:lyricError}=await db.from("lyrics").select("body,is_approved").eq("order_id",orderId);
  if(lyricError) throw Error("notice_lyrics_lookup_failed");
  if(!canNotifyLyrics(order,gift,lyrics??[])) return {state:"skipped"};

  // Persist the event before any provider operation so unresolved recipient/config remains visible.
  const {error:upsertError}=await db.from("lyrics_ready_email_outbox").upsert({order_id:orderId},{onConflict:"order_id",ignoreDuplicates:true});
  if(upsertError) throw Error("notice_queue_failed");
  // Resolve only owner from DB, never an address supplied by caller.
  const {data:user,error:userError}=await db.auth.admin.getUserById(order.user_id);
  if(userError || !user?.user?.email) throw Error("notice_recipient_unavailable");
  if(!apiKey) throw Error("notice_provider_unconfigured");

  // One durable record/order, race-safe compare-and-set. No duplicate sends
  // even after Resend's provider idempotency window has passed.
  const {data:claim,error:claimError}=await db.from("lyrics_ready_email_outbox").update({state:"sending",claimed_at:new Date().toISOString()}).eq("order_id",orderId).eq("state","pending").select("order_id").maybeSingle();
  if(claimError) throw Error("notice_claim_failed");
  if(!claim) {
    const {data:existing,error:lookupError}=await db.from("lyrics_ready_email_outbox").select("state,provider_id").eq("order_id",orderId).single();
    if(lookupError) throw Error("notice_state_lookup_failed");
    return {state:existing.state,messageId:existing.provider_id??undefined};
  }

  const language=resolveGenerationLanguage(order.language);
  const [subject,body,cta]=copies[language];
  const payload={
    from:"Criando Músicas <noreply@criandomusicas.com.br>",
    reply_to:"contato@criandomusicas.com.br",to:[user.user.email],subject,
    text:body+"\n\n"+cta+": "+url,
    html:'<!doctype html><html lang="'+language+'"><body style="font-family:Arial,sans-serif"><h1>'+escapeHtml(subject)+'</h1><p>'+escapeHtml(body)+'</p><p><a href="'+escapeHtml(url)+'">'+escapeHtml(cta)+'</a></p></body></html>',
  };
  let state:NoticeState="uncertain";
  let messageId:string|undefined;
  let errorCode:string|null=null;
  try {
    const response=await send("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":"lyrics-ready/"+orderId},body:JSON.stringify(payload)});
    const result=await response.json().catch(()=>null);
    if(response.ok&&typeof result?.id==="string") {state="accepted";messageId=result.id;}
    else if(response.status>=400 && response.status<500 && response.status!==408 && response.status!==409 && response.status!==429) {state="failed";errorCode="http_"+response.status;}
    else {errorCode="ambiguous_http_"+response.status;}
  } catch {errorCode="ambiguous_network";}
  // If persistence fails after provider accepted, state remains sending;
  // never retry without checking the provider trace (prevents duplicates).
  const {error:saveError}=await db.from("lyrics_ready_email_outbox").update({state,provider_id:messageId??null,last_error_code:errorCode,updated_at:new Date().toISOString()}).eq("order_id",orderId).eq("state","sending");
  if(saveError) throw Error("notice_result_persist_failed");
  return {state,messageId};
}

