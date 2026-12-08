import { describe, it, expect } from "vitest";
import { catalogSchema, packageQuote, pendingAlerts } from "@/lib/catalog";
const p={name:"Pacote teste",scope:"Site institucional",priceCents:100000,minimumCents:80000,days:10};
describe("catálogo comercial",()=>{
  it("aceita catálogo vazio até que o proprietário defina preços",()=>expect(catalogSchema.parse([])).toEqual([]));
  it("valida valores e limites de negociação",()=>{
    expect(catalogSchema.safeParse([p]).success).toBe(true);
    expect(catalogSchema.safeParse([{...p,minimumCents:120000}]).success).toBe(false);
    expect(catalogSchema.safeParse([{...p,priceCents:0}]).success).toBe(false);
  });
  it("preenche propostas com escopo e prazo aprovados",()=>{
    expect(packageQuote(p)).toMatchObject({scope:p.scope,deadline:"10 dias (estimativa, após alinhamento)"});
    expect(packageQuote(p).price).toContain("1.000,00");
  });
  it("exclui negócios encerrados dos alertas de acompanhamento",()=>{
    const now=Date.parse("2026-12-08T13:00:00Z");
    const base={reminderAt:"2026-12-07T12:00:00Z",updatedAt:"2026-12-01T00:00:00Z"};
    const a=pendingAlerts([{...base,stage:"Fechado"},{...base,stage:"Sem interesse"},{...base,stage:"Proposta"},{...base,stage:"Novo"}],now);
    expect(a.due).toHaveLength(2);expect(a.proposals).toHaveLength(1);
  });
});