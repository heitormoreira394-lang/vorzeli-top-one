import { z } from "zod";
import { validatedCompanies } from "./research";
import { deterministicAnalysis, score, websiteStatus, type Company } from "./rules";
import { approachDraft, recommendedApproach, salesMetrics, type SalesOutcome } from "./sales";
export const QUEUE_LIMIT=120;
export const QUEUE_DAYS=14;
export const queueSchema=z.array(z.object({company:z.unknown(),day:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),fetchedAt:z.string().datetime(),source:z.string().max(200)})).max(QUEUE_LIMIT);
export type QueueEntry={company:Company;day:string;fetchedAt:string;source:string};
export type Outcome=SalesOutcome & {note:string};
export function readQueue(value:unknown):QueueEntry[]{
  const r=queueSchema.safeParse(value);
  if(!r.success)return [];
  return r.data.flatMap(row=>{
    const c=validatedCompanies([row.company])?.[0];
    return c?[{...row,company:c}]:[];
  });
}
export function mergeQueue(previous:QueueEntry[],fresh:QueueEntry[],existing:Iterable<string>,now=Date.now()){
  const seen=new Set(existing);
  const result:QueueEntry[]=[];
  for(const row of [...fresh,...previous]){
    if(seen.has(row.company.sourceId)||row.company.website.trim()||Date.parse(row.fetchedAt)<now-QUEUE_DAYS*86400000||Date.parse(row.fetchedAt)>now+60000)continue;
    seen.add(row.company.sourceId);
    result.push(row);
  }
  return result.slice(0,QUEUE_LIMIT);
}
export function prepareQueue(queue:QueueEntry[],outcomes:Outcome[]){
  return queue.map(row=>{
    const c=row.company, evidence={...c,websiteStatus:websiteStatus(c.website,false)};
    const model=recommendedApproach(outcomes,c.category);
    const analysis=deterministicAnalysis(evidence);
    return {...row,score:score({...evidence,stage:"Novo"}),draft:model?approachDraft(c.name,model):analysis.mensagem,approach:model??"Diagnóstico por regras",origin:"regra" as const};
  });
}
export function commercialReport(outcomes:Outcome[],queue:QueueEntry[]){
  return {...salesMetrics(outcomes),queue:queue.length,origin:"regra" as const};
}
