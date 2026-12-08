import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { inquirySchema, inquiryKeys, SERVICES, inquiryReply, type InquiryRecord } from "./inquiry";
import { agentDay } from "./agent";
const DAY=86400000;
const configKey=(ws:string)=>"inquiry:config:"+ws;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]??c));
const headers={"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'","referrer-policy":"no-referrer"};
function page(body:string,status=200){return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vorzeli Digital | Atendimento</title><style>body{font:16px system-ui;background:#0b1423;color:#e2e8f0;max-width:640px;margin:40px auto;padding:20px}label{display:block;margin:16px 0}input:not([type=checkbox]),select{display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #64748b;border-radius:8px;background:#17263d;color:white}button{padding:12px 18px;background:#2563eb;color:white;border:0;border-radius:8px}a{color:#93c5fd}small{color:#cbd5e1}</style><main><p>VORZELI DIGITAL</p>'+body+'</main></html>',{status,headers});}
async function enabled(ws:string){
 const r=await supabaseAdmin.from("search_cache").select("key").eq("key",configKey(ws)).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(r.error)throw Error("Falha de configuração");
 return !!r.data;
}
export async function setInquiryEnabled(ws:string,on:boolean){
 const r=on?await supabaseAdmin.from("search_cache").upsert({key:configKey(ws),payload:{enabled:true},fetched_at:new Date().toISOString(),expires_at:new Date(Date.now()+365*DAY).toISOString()}):await supabaseAdmin.from("search_cache").delete().eq("key",configKey(ws));
 if(r.error)throw Error("Falha de configuração.");
 return on;
}
export async function listInquiries(ws:string){
 const now=Date.now();
 const keys=Array.from({length:14},(_,i)=>inquiryKeys(ws,agentDay(new Date(now-i*DAY)))).flat();
 const r=await supabaseAdmin.from("search_cache").select("key,payload").in("key",keys).gt("expires_at",new Date().toISOString()).limit(280);
 if(r.error)throw Error("Falha na consulta de solicitações.");
 const items=(r.data??[]).flatMap(row=>{
  const p=row.payload as unknown as InquiryRecord;
  if(!p||!["Novo","Em atendimento","Concluído"].includes(p.status)||!Number.isFinite(Date.parse(p.receivedAt)))return [];
  const v=inquirySchema.safeParse({company:p.company,email:p.email,service:p.service,consent:p.consent});
  return v.success?[{key:row.key,...v.data,receivedAt:p.receivedAt,status:p.status}]:[];
 });
 return {enabled:await enabled(ws),items:items.sort((a,b)=>b.receivedAt.localeCompare(a.receivedAt))};
}
export async function updateInquiry(ws:string,key:string,status:"Em atendimento"|"Concluído"|"Excluir"){
 if(!key.startsWith("inquiry:item:"+ws+":")||!/^\d{4}-\d{2}-\d{2}:\d{1,2}$/.test(key.slice(("inquiry:item:"+ws+":").length)))throw Error("Solicitação inválida.");
 if(status==="Excluir"){const r=await supabaseAdmin.from("search_cache").delete().eq("key",key);if(r.error)throw Error("Falha ao excluir.");return;}
 const old=await supabaseAdmin.from("search_cache").select("payload").eq("key",key).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(old.error||!old.data?.payload||typeof old.data.payload!=="object"||Array.isArray(old.data.payload))throw Error("Solicitação não encontrada.");
 const r=await supabaseAdmin.from("search_cache").update({payload:{...old.data.payload,status}}).eq("key",key);
 if(r.error)throw Error("Falha ao atualizar.");
}
export async function inquiryEndpoint(request:Request){
 const url=new URL(request.url),ws=url.pathname.split("/")[2]??"";
 if(!uuid.test(ws)||url.pathname!=="/atendimento/"+ws)return page("<h1>Não encontrado</h1>",404);
 try{
  if(!await enabled(ws))return page("<h1>Atendimento indisponível</h1>",404);
  if(request.method==="GET"){
   const service=SERVICES.find(s=>s===url.searchParams.get("servico"));
   return page('<h1>Como podemos ajudar sua empresa?</h1><p>Assistente virtual por regras. Selecione um serviço para receber orientações, sem informar dados pessoais.</p><form method="get"><label>Serviço<select name="servico">'+SERVICES.map(s=>'<option'+(s===service?' selected':'')+'>'+esc(s)+'</option>').join("")+'</select></label><button>Ver informações</button></form>'+(service?'<p>'+esc(inquiryReply(service))+'</p><form method="post"><input type="hidden" name="service" value="'+esc(service)+'"><label>Nome da empresa<input required name="company" maxlength="100"></label><label>E-mail comercial<input required type="email" name="email" maxlength="254"></label><label><input required type="checkbox" name="consent" value="yes"> Autorizo a Vorzeli Digital a entrar em contato por e-mail sobre este pedido.</label><small>Usamos estes dados apenas para responder sua solicitação. A equipe pode excluir o registro; ele fica disponível no painel por até 14 dias. Não envie dados sensíveis. Nenhum pagamento ou contrato é realizado aqui.</small><p><button>Solicitar proposta</button></p></form>':''));
  }
  if(request.method!=="POST")return page("<h1>Método indisponível</h1>",405);
  if(request.headers.get("origin")!==url.origin)return page("<h1>Solicitação inválida</h1>",403);
  if(!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))return page("<h1>Formato inválido</h1>",415);
  if(Number(request.headers.get("content-length")??0)>4096)return page("<h1>Solicitação muito grande</h1>",413);
  const reader=request.body?.getReader();
  if(!reader)return page("<h1>Solicitação inválida</h1>",400);
  let length=0, body="";const decoder=new TextDecoder();
  for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>4096){await reader.cancel();return page("<h1>Solicitação muito grande</h1>",413);}body+=decoder.decode(part.value,{stream:true});}body+=decoder.decode();
  const params=new URLSearchParams(body);
  const v=inquirySchema.safeParse({company:params.get("company"),email:params.get("email"),service:params.get("service"),consent:params.get("consent")==="yes"});
  if(!v.success)return page('<h1>Confira os campos e a autorização</h1><a href="'+esc(url.pathname)+'">Voltar</a>',400);
  const now=new Date(),keys=inquiryKeys(ws,agentDay(now));
  const used=await supabaseAdmin.from("search_cache").select("key,payload").in("key",keys);
  if(used.error)throw Error("Falha ao registrar");
  if((used.data??[]).some(x=>{const p=x.payload as unknown as InquiryRecord;return p?.email===v.data.email&&p?.service===v.data.service;}))return page("<h1>Solicitação já recebida hoje</h1><p>A equipe poderá entrar em contato.</p>");
  const occupied=new Set((used.data??[]).map(x=>x.key));
  const key=keys.find(k=>!occupied.has(k));
  if(!key)return page("<h1>Limite diário de solicitações atingido</h1><p>Tente em outro dia.</p>",429);
  const record:InquiryRecord={...v.data,receivedAt:now.toISOString(),status:"Novo"};
  const r=await supabaseAdmin.from("search_cache").insert({key,payload:record,fetched_at:now.toISOString(),expires_at:new Date(now.getTime()+14*DAY).toISOString()});
  if(r.error)return page("<h1>Não foi possível registrar agora</h1><p>Tente novamente mais tarde.</p>",503);
  return page("<h1>Solicitação recebida</h1><p>A equipe da Vorzeli poderá responder ao e-mail informado. Nenhuma contratação foi confirmada.</p>");
 }catch{return page("<h1>Atendimento temporariamente indisponível</h1>",503);}
}
