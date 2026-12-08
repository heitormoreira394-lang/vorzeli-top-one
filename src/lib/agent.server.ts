import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { agentDay, agentTargets, shortlist, type AgentReport } from "./agent";
import { cacheKey, overpassQuery, parseElements, CACHE_TTL_MS, type Company } from "./rules";
import { validatedCompanies } from "./research";
import { readQueue, mergeQueue, prepareQueue, commercialReport, type Outcome } from "./commercial-queue";
const configKey=(ws:string)=>"agent:config:"+ws;
const reportKey=(ws:string)=>"agent:report:"+ws;
const queueKey=(ws:string)=>"agent:queue:"+ws;
const DAY=86400000;
const encoder=new TextEncoder();
const hex=(b:Uint8Array)=>Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");
async function hash(s:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(s))));}
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function json(body:unknown,status=200){return Response.json(body,{status,headers:{"cache-control":"no-store"}});}
async function config(ws:string){
  const r=await supabaseAdmin.from("search_cache").select("payload").eq("key",configKey(ws)).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(r.error)throw Error("Falha ao consultar configuração.");
  const v=r.data?.payload;
  if(!v||typeof v!=="object"||Array.isArray(v))return null;
  return typeof v["hash"]==="string"&&/^[a-f0-9]{64}$/.test(v["hash"])?v["hash"]:null;
}
export async function rotateAgentToken(ws:string, enabled:boolean){
  if(!enabled){const r=await supabaseAdmin.from("search_cache").delete().eq("key",configKey(ws));if(r.error)throw Error("Falha ao desativar.");return null;}
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const r=await supabaseAdmin.from("search_cache").upsert({key:configKey(ws),payload:{hash:await hash(token)},fetched_at:new Date().toISOString(),expires_at:new Date(Date.now()+365*DAY).toISOString()});
  if(r.error)throw Error("Falha ao salvar credencial.");
  return token;
}
export async function agentStatus(ws:string){
  const enabled=!!await config(ws);
  const result=await supabaseAdmin.from("search_cache").select("payload").eq("key",reportKey(ws)).maybeSingle();
  if(result.error)throw Error("Falha ao consultar relatório.");
  return {enabled,report:(result.data?.payload as unknown as AgentReport|null)??null};
}
export async function getCommercialQueue(ws:string){
  const q=await supabaseAdmin.from("search_cache").select("payload").eq("key",queueKey(ws)).maybeSingle();
  if(q.error)throw Error("Falha ao carregar fila.");
  const ids=new Set<string>();const outcomes:Outcome[]=[];
  for(let page=0;page<20;page++){
    const r=await supabaseAdmin.from("leads").select("source_id,category,stage,note").eq("workspace_id",ws).order("id").range(page*500,page*500+499);
    if(r.error||!r.data)throw Error("Falha ao conferir CRM.");
    r.data.forEach(l=>{ids.add(l.source_id);outcomes.push({category:l.category,stage:l.stage,note:l.note});});
    if(r.data.length<500)break;
    if(page===19)throw Error("CRM acima do limite de revisão automática.");
  }
  const queue=mergeQueue(readQueue(q.data?.payload),[],ids);
  return {items:prepareQueue(queue,outcomes),summary:commercialReport(outcomes,queue)};
}
export async function runDailyResearch(ws:string):Promise<{state:string;report?:AgentReport}>{
  const now=new Date(), day=agentDay(now), targets=agentTargets(now); let target=targets[0];
  const membership=await supabaseAdmin.from("workspace_members").select("user_id").eq("workspace_id",ws).eq("role","owner").limit(1);
  if(membership.error||!membership.data?.length)throw Error("Workspace não autorizado.");
  const claim=await supabaseAdmin.from("search_cache").insert({key:"agent:daily:"+ws+":"+day,payload:{kind:"daily_research"},fetched_at:now.toISOString(),expires_at:new Date(now.getTime()+2*DAY).toISOString()});
  if(claim.error?.code==="23505"){
    const previous=await agentStatus(ws);
    if(previous.report?.day===day) return {state:previous.report.status==="failed"?"failed":"already_run",report:previous.report};
    return {state:"in_progress_or_incomplete"};
  }
  if(claim.error)throw Error("Falha ao reservar execução.");
  // Exclude CRM leads, including refusals. If pagination cannot establish the set, fail closed.
  const ids=new Set<string>(); const outcomes:Outcome[]=[]; let crmOk=true;
  for(let page=0;page<20;page++){
    const r=await supabaseAdmin.from("leads").select("source_id,category,stage,note").eq("workspace_id",ws).order("id").range(page*500,page*500+499);
    if(r.error||!r.data){crmOk=false;break;}
    r.data.forEach(l=>{ids.add(l.source_id);outcomes.push({category:l.category,stage:l.stage,note:l.note});});
    if(r.data.length<500)break;
    if(page===19)crmOk=false;
  }
  let companies:Company[]=[], fetchedAt="", source="", warning:string|undefined;
  const attempted:string[]=[];
  if(crmOk){
    for(const candidate of targets){
      target=candidate;
      attempted.push(target.city+" · "+target.category);
      companies=[];fetchedAt="";source="";warning=undefined;
      const key=cacheKey(target);
      const cached=await supabaseAdmin.from("search_cache").select("payload,fetched_at,expires_at").eq("key",key).maybeSingle();
      const valid=validatedCompanies(cached.data?.payload);
      if(cached.data&&valid!==null&&Date.parse(cached.data.expires_at)>now.getTime()){
        companies=valid;fetchedAt=cached.data.fetched_at;source="OpenStreetMap (cache)";
      }else{
        try{
          const {fetchOverpass}=await import("./radar.server");
          const res=await fetchOverpass(overpassQuery(target), 40000);
          companies=parseElements(res.elements,target);fetchedAt=new Date().toISOString();source="OpenStreetMap via "+new URL(res.endpoint).host;
          const write=await supabaseAdmin.from("search_cache").upsert({key,payload:companies,fetched_at:fetchedAt,expires_at:new Date(Date.now()+CACHE_TTL_MS).toISOString()});
          if(write.error)warning="Não foi possível atualizar o cache geral.";
        }catch{
          if(cached.data&&valid?.length&&Date.parse(cached.data.fetched_at)>now.getTime()-7*DAY){companies=valid;fetchedAt=cached.data.fetched_at;source="OpenStreetMap (cache histórico)";warning="Fonte indisponível; confira a idade dos dados.";}
          else warning="Fonte indisponível; nenhuma empresa inventada.";
        }
      }
    
      // Try one alternate only after a successful empty or unsuitable result.
      // Do not retry a provider failure or quota rejection through another target.
      if(!source || warning || shortlist(companies,ids).length>0)break;
    }
  }
  if(!crmOk)warning="Não foi possível confirmar os leads existentes; fila bloqueada para evitar duplicatas.";
  if(crmOk&&source&&!shortlist(companies,ids).length&&!warning) warning="Nenhuma oportunidade nova nesta rodada; os dados não provam ausência de empresas na cidade.";
  const report:AgentReport={day,...target,attempted,fetchedAt,source,found:companies.length,companies:crmOk?shortlist(companies,ids):[],status:!source||!crmOk?"failed":warning?"partial":"ok",...(warning?{warning}:{})};
  if(crmOk){
    const old=await supabaseAdmin.from("search_cache").select("payload").eq("key",queueKey(ws)).maybeSingle();
    if(old.error)throw Error("Falha ao recuperar fila.");
    const queue=mergeQueue(readQueue(old.data?.payload),report.companies.map(company=>({company,day,fetchedAt,source})),ids,now.getTime());
    const q=await supabaseAdmin.from("search_cache").upsert({key:queueKey(ws),payload:queue,fetched_at:now.toISOString(),expires_at:new Date(now.getTime()+14*DAY).toISOString()});
    if(q.error)throw Error("Falha ao persistir fila.");
    report.commercial=commercialReport(outcomes,queue);
  }
  const saved=await supabaseAdmin.from("search_cache").upsert({key:reportKey(ws),payload:report,fetched_at:now.toISOString(),expires_at:new Date(now.getTime()+7*DAY).toISOString()});
  if(saved.error)throw Error("Falha ao salvar relatório.");
  return {state:report.status,report};
}
export async function agentEndpoint(request:Request){
  if(request.method!=="POST")return json({error:"Method not allowed"},405);
  const ws=request.headers.get("x-vorzeli-workspace")??"";
  const token=(request.headers.get("authorization")??"").match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(ws))return json({error:"Unauthorized"},401);
  try{
    const expected=await config(ws);
    if(!expected||!equal(await hash(token),expected))return json({error:"Unauthorized"},401);
    const r=await runDailyResearch(ws);
    return json({state:r.state,day:r.report?.day,found:r.report?.found,review:r.report?.companies.length},r.state==="failed"||r.state==="in_progress_or_incomplete"?503:200);
  }catch{return json({error:"Research failed"},503);}
}
