import { score, websiteStatus, type Company } from "./rules";

export const AGENT_TARGETS = [
  {city:"Sorocaba",uf:"SP",category:"Clínicas"},
  {city:"Tatuí",uf:"SP",category:"Lojas"},
  {city:"Araçoiaba da Serra",uf:"SP",category:"Restaurantes"},
  {city:"Sorocaba",uf:"SP",category:"Imobiliárias"},
  {city:"Campinas",uf:"SP",category:"Hospedagem"},
  {city:"Tatuí",uf:"SP",category:"Barbearias e salões"},
  {city:"Sorocaba",uf:"SP",category:"Academias"},
] as const;
export function agentTarget(now=new Date()){
  const day=Math.floor(now.getTime()/86400000);
  return AGENT_TARGETS[((day%AGENT_TARGETS.length)+AGENT_TARGETS.length)%AGENT_TARGETS.length]!;
}
export function agentDay(now=new Date()){return now.toISOString().slice(0,10);}
export function shortlist(companies:Company[], existingIds:Iterable<string>, limit=20){
  const seen=new Set(existingIds);
  return companies.filter(c=>{
    if(seen.has(c.sourceId)||c.website.trim())return false;
    seen.add(c.sourceId);return true;
  }).sort((a,b)=>score({...b,websiteStatus:websiteStatus(b.website,false),stage:"Novo"})-score({...a,websiteStatus:websiteStatus(a.website,false),stage:"Novo"})).slice(0,limit);
}
export type AgentReport={day:string;city:string;uf:string;category:string;fetchedAt:string;source:string;found:number;companies:Company[];warning?:string;status:"ok"|"partial"|"failed"};
