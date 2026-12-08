import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { salesReply, autoAuthorization, setAutoAuthorization } from "./sales";
import { whatsappLink } from "./rules";

const DAY = 86_400_000;
const VERIFY_PATH = "/api/whatsapp/webhook";
const env = (k: string) => process.env[k] ?? "";
export function whatsappConfiguration() {
  const receiver = Boolean(env("WA_APP_SECRET") && env("WA_VERIFY_TOKEN") && /^\d+$/.test(env("WA_PHONE_NUMBER_ID")) && /^[0-9a-f-]{36}$/i.test(env("WA_WORKSPACE_ID")));
  const sender = receiver && Boolean(env("WA_ACCESS_TOKEN")) && /^v\d+\.\d+$/.test(env("WA_GRAPH_VERSION"));
  const dedicated = env("WA_DEDICATED_BUSINESS_NUMBER") === "true";
  return { receiver, sender, dedicated, automatic: sender && dedicated && env("WA_AUTO_REPLY") === "true", path: VERIFY_PATH };
}
const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
async function digest(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function verified(body: ArrayBuffer, signature: string) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(env("WA_APP_SECRET")), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const actual = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, body)));
  return equal("sha256="+actual,signature);
}
type Incoming = { id: string; from: string; timestamp: string; type: string; text?: {body?: string} };
type Payload = {object?: string; entry?: {changes?: {field?: string; value?: {metadata?: {phone_number_id?: string}; messages?: Incoming[]}}[]}[]};
const respond = (text: string, status=200) => new Response(text,{status,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});

// Reuse the existing server-only cache table for opaque event claims, without
// storing message bodies or phone numbers. Unique keys prevent double sends.
async function claim(key: string) {
  const now = new Date().toISOString();
  const result = await supabaseAdmin.from("search_cache").insert({
    key: "wa:"+await digest(key),
    payload: {kind:"whatsapp_event_claim"},
    fetched_at: now,
    expires_at: new Date(Date.now()+7*DAY).toISOString(),
  });
  if (result.error?.code === "23505") return false;
  if (result.error) throw new Error("WhatsApp event claim failed");
  return true;
}
async function processMessage(m: Incoming) {
  const ws = env("WA_WORKSPACE_ID");
  if (!m || typeof m.id!=="string" || m.id.length>300 || !/^\d{10,15}$/.test(m.from) || m.type!=="text" || typeof m.text?.body!=="string") return;
  const timestamp = Number(m.timestamp)*1000;
  if (!Number.isFinite(timestamp) || timestamp > Date.now()+60_000 || Date.now()-timestamp > DAY) return;
  // Do not persist event metadata or inspect message text before checking the commercial allowlist.
  // Only an explicit, unambiguous WhatsApp number in a saved CRM lead can
  // receive automated replies. Public phone listings alone are not consent.
  const rows = await supabaseAdmin.from("leads").select("id, stage, whatsapp, note").eq("workspace_id",ws).neq("whatsapp","").limit(5000);
  if (rows.error) throw new Error("WhatsApp CRM lookup failed");
  const matches = (rows.data??[]).filter(l=>whatsappLink(l.whatsapp)===m.from);
  if (matches.length!==1) return;
  const lead=matches[0];
  if (!lead) return;
  const authorizedAt=autoAuthorization(lead.note,m.from);
  if(authorizedAt===null || timestamp<authorizedAt || lead.stage==="Sem interesse" || lead.stage==="Fechado") return;
  if (!await claim(ws+"|event|"+m.id)) return;
  const decision=salesReply(m.text.body.slice(0,4000));
  if (decision.intent==="optout") {
    const stopped=await supabaseAdmin.from("leads").update({stage:"Sem interesse",note:setAutoAuthorization(lead.note,m.from,false)}).eq("workspace_id",ws).eq("id",lead.id);
    if(stopped.error) throw new Error("Could not persist opt-out");
    return;
  }
  if (["Sem interesse","Fechado","Proposta"].includes(lead.stage)) return;
  if (decision.intent==="handoff") {
    await supabaseAdmin.from("leads").update({stage:"Proposta"}).eq("workspace_id",ws).eq("id",lead.id);
    return;
  }
  const stage=decision.next==="Interessado"?"Interessado":lead.stage==="Novo"?"Em contato":lead.stage;
  const update=await supabaseAdmin.from("leads").update({stage}).eq("workspace_id",ws).eq("id",lead.id).eq("stage",lead.stage);
  if (update.error) throw new Error("WhatsApp CRM update failed");
  if (!whatsappConfiguration().automatic || !decision.autoReply || !decision.reply) return;
  // One automated qualification response per saved lead. Subsequent messages
  // go to the human team; no marketing template or unsolicited send path.
  if (!await claim(ws+"|qualification|"+lead.id)) return;
  const latest=await supabaseAdmin.from("leads").select("stage, note, whatsapp").eq("workspace_id",ws).eq("id",lead.id).maybeSingle();
  if (latest.error || !latest.data || ["Sem interesse","Fechado","Proposta"].includes(latest.data.stage) || whatsappLink(latest.data.whatsapp)!==m.from || autoAuthorization(latest.data.note,m.from)===null) return;
  const response=await fetch("https://graph.facebook.com/"+env("WA_GRAPH_VERSION")+"/"+env("WA_PHONE_NUMBER_ID")+"/messages",{
    method:"POST",
    headers:{"Authorization":"Bearer "+env("WA_ACCESS_TOKEN"),"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:m.from,type:"text",text:{preview_url:false,body:decision.reply}}),
    signal:AbortSignal.timeout(10_000),
  });
  if (!response.ok) console.error("[whatsapp] Meta send returned",response.status);
}
export async function whatsappWebhook(request: Request): Promise<Response> {
  const configuration=whatsappConfiguration();
  if (!configuration.receiver) return respond("Not configured",503);
  const url=new URL(request.url);
  if(request.method==="GET") {
    const token=url.searchParams.get("hub.verify_token")??"";
    return url.searchParams.get("hub.mode")==="subscribe" && equal(token,env("WA_VERIFY_TOKEN"))
      ? respond(url.searchParams.get("hub.challenge")??"") : respond("Forbidden",403);
  }
  if(request.method!=="POST") return respond("Method not allowed",405);
  const length=Number(request.headers.get("content-length")??0);
  if(length>1_000_000) return respond("Payload too large",413);
  const body=await request.arrayBuffer();
  if(body.byteLength>1_000_000) return respond("Payload too large",413);
  if(!await verified(body,request.headers.get("x-hub-signature-256")??"")) return respond("Forbidden",403);
  let payload: Payload;
  try {payload=JSON.parse(new TextDecoder().decode(body));} catch{return respond("Invalid JSON",400);}
  if(payload?.object!=="whatsapp_business_account" || !configuration.dedicated) return respond("OK");
  for(const entry of payload.entry??[]) for(const change of entry.changes??[]) {
    if(change.field!=="messages" || change.value?.metadata?.phone_number_id!==env("WA_PHONE_NUMBER_ID")) continue;
    for(const m of change.value.messages??[]) {
      try {await processMessage(m);} catch {console.error("[whatsapp] event processing failed"); return respond("Temporary failure",503);}
    }
  }
  return respond("OK");
}
