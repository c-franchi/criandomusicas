import { authError, getRequestAuth } from "../_shared/requestAuth.ts";
import { hasScheduledJobCredential } from "../_shared/scheduledJobAuth.ts";
import { createReviewReminderHandler, runReviewReminders, type Delivery, type PushSubscription } from "../_shared/reviewReminder.ts";

// Keep the existing push channel as fallback only, so one accepted email does
// not produce a second reminder on another device.
async function sendPush(
  subscription: PushSubscription, title: string, body: string, url: string,
  publicKey: string, privateKey: string,
): Promise<Delivery> {
  try {
    const webPush = await import("https://esm.sh/web-push@3.6.7");
    webPush.setVapidDetails("mailto:contato@criandomusicas.com.br",publicKey,privateKey);
    await webPush.sendNotification(
      {endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},
      JSON.stringify({title,body,icon:"/favicon.png",badge:"/favicon.png",data:{url}}),
      {timeout:6000,TTL:3600},
    );
    return {state:"accepted"};
  } catch (error) {
    // Only an explicit HTTP rejection allows trying a different subscription.
    // Timeout/connection failure may have delivered; don't send again.
    const status=(error as {statusCode?:number})?.statusCode;
    if (typeof status==="number" && status>=400 && status<500 && ![408,409,429].includes(status)) {
      return {state:"rejected",code:"push_http_"+status};
    }
    return {state:"uncertain",code:"push_ambiguous_failure"};
  }
}

Deno.serve(createReviewReminderHandler({
  authenticate:getRequestAuth,
  scheduled:hasScheduledJobCredential,
  authError,
  run:(db)=>{
    const publicKey=Deno.env.get("VAPID_PUBLIC_KEY")??"";
    const privateKey=Deno.env.get("VAPID_PRIVATE_KEY")??"";
    return runReviewReminders(db,{resendKey:Deno.env.get("RESEND_API_KEY"),pushEnabled:!!publicKey&&!!privateKey},{
      sendPush:(sub,title,body,path)=>sendPush(sub,title,body,path,publicKey,privateKey),
    });
  },
}));
