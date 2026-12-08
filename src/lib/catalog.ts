import { z } from "zod";
import { canContact } from "./rules";
export const catalogSchema=z.array(z.object({name:z.string().trim().min(1).max(80),scope:z.string().trim().min(1).max(500),priceCents:z.number().int().positive().max(100000000),minimumCents:z.number().int().positive().max(100000000),days:z.number().int().min(1).max(365)}).refine(p=>p.minimumCents<=p.priceCents,{message:"O preço mínimo deve ser menor ou igual ao preço anunciado."})).max(12);
export type Catalog=z.infer<typeof catalogSchema>;
export function formatPrice(cents:number){return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);}
export function packageQuote(p:Catalog[number]){return {scope:p.scope,price:formatPrice(p.priceCents),deadline:p.days+" dias (estimativa, após alinhamento)"};}
export function pendingAlerts<T extends {stage:string;reminderAt:string|null;updatedAt:string}>(leads:T[],now=Date.now()){
  const due=leads.filter(l=>canContact(l.stage)&&l.reminderAt&&Date.parse(l.reminderAt)<=now);
  const proposals=leads.filter(l=>l.stage==="Proposta");
  return {due,proposals};
}
