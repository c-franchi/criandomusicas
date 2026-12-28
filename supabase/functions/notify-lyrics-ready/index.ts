import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { getRequestAuth, authError } from "../_shared/requestAuth.ts";
import { notifyLyricsReady, approvalUrl } from "../_shared/lyricsReadyEmail.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response(null,{headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  try{
    const auth=await getRequestAuth(req);
    if(!auth.user&&!auth.isServiceRole)return authError(cors);
    if(!auth.isAdmin)return authError(cors,403);
    const {orderId,action}=await req.json();
    if(typeof orderId!=="string" || !["send","status"].includes(action))return json({error:"Invalid request"},400);
    try{approvalUrl(orderId);}catch{return json({error:"Invalid order"},400);}
    const key=Deno.env.get("RESEND_API_KEY");
    const db=auth.admin;
    if(action==="send"){
      // A historical order is notified only by an explicit admin click.
      // On later clicks the durable outbox prevents a duplicate dispatch.
      const result=await notifyLyricsReady(db,orderId,key);
      return json({state:result.state});
    }
    const {data:row,error}=await db.from("lyrics_ready_email_outbox").select("state,provider_id").eq("order_id",orderId).maybeSingle();
    if(error)throw Error("notice_lookup_failed");
    if(!row)return json({state:"not_requested"});
    if(!key||row.state!=="accepted"||!row.provider_id)return json({state:row.state});
    // Only the exact previously recorded email ID; no recipient/content returned to frontend.
    try{
      const resp=await fetch("https://api.resend.com/emails/"+encodeURIComponent(row.provider_id),{
        headers:{Authorization:"Bearer "+key},signal:AbortSignal.timeout(8000)
      });
      if(!resp.ok)return json({state:row.state,providerStatus:"unavailable"});
      const body=await resp.json();
      const allowed=new Set(["sent","delivered","delivery_delayed","bounced","complained","opened","clicked","suppressed","failed","scheduled"]);
      const event=allowed.has(body?.last_event)?body.last_event:"unknown";
      return json({state:row.state,providerStatus:event});
    }catch{return json({state:row.state,providerStatus:"unavailable"});}
  }catch{
    console.error("lyrics_notice_admin_action_failed");
    return json({error:"Não foi possível conferir o envio; confira o provedor antes de repetir."},500);
  }
});
