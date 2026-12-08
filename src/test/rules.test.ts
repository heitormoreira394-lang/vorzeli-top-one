import { describe, expect, it } from "vitest";
import { parseElements, score, websiteStatus, whatsappLink, canContact, searchInput, cacheKey, analysisSchema, deterministicAnalysis } from "@/lib/rules";

const ctx = { city: "Sorocaba", uf: "SP", category: "Clínicas" };
const base = { website: "", websiteStatus: "nao_informado" as const, phone: "", whatsapp: "", hours: "", category: "Lojas", stage: "Novo" };

describe("regras", () => {
  it("não presume WhatsApp a partir do telefone", () => {
    const [c] = parseElements([{ type: "node", id: 1, tags: { name: "X", phone: "+55 15 99999-0000" } }], ctx);
    expect(c?.whatsapp).toBe("");
    expect(c?.phone).toBe("+55 15 99999-0000");
  });
  it("ignora itens sem nome e deduplica por fonte", () => {
    const r = parseElements([{ type: "node", id: 1, tags: { name: "A" } }, { type: "node", id: 1, tags: { name: "A" } }, { type: "way", id: 2, tags: {} }], ctx);
    expect(r).toHaveLength(1);
    expect(r[0]?.sourceUrl).toBe("https://www.openstreetmap.org/node/1");
  });
  it("status de site", () => {
    expect(websiteStatus("", false)).toBe("nao_informado");
    expect(websiteStatus("https://a.com", false)).toBe("informado");
    expect(websiteStatus("", true)).toBe("revisado");
  });
  it("score: sem interesse e fechado valem 0", () => {
    expect(score({ ...base, stage: "Sem interesse" })).toBe(0);
    expect(score({ ...base, stage: "Fechado" })).toBe(0);
  });
  it("score: revisado sem site pontua mais que não informado", () => {
    expect(score({ ...base, websiteStatus: "revisado" })).toBe(60);
    expect(score(base)).toBe(35);
  });
  it("whatsapp link só com número válido", () => {
    expect(whatsappLink("(15) 99999-0000")).toBe("5515999990000");
    expect(whatsappLink("123")).toBeNull();
    expect(whatsappLink("")).toBeNull();
  });
  it("respeita opt-out", () => {
    expect(canContact("Sem interesse")).toBe(false);
    expect(canContact("Novo")).toBe(true);
  });
  it("valida parâmetros de busca", () => {
    const ws = "00000000-0000-4000-8000-000000000000";
    expect(searchInput.safeParse({ workspaceId: ws, ...ctx }).success).toBe(true);
    expect(searchInput.safeParse({ workspaceId: ws, ...ctx, uf: "XX" }).success).toBe(false);
    expect(searchInput.safeParse({ workspaceId: ws, ...ctx, city: 'a"];out;' }).success).toBe(false);
    expect(searchInput.safeParse({ workspaceId: ws, ...ctx, category: "Bancos" }).success).toBe(false);
    expect(cacheKey({ ...ctx, city: " SOROCABA " })).toBe(cacheKey(ctx));
  });
  it("análise determinística é válida e identificada", () => {
    const a = deterministicAnalysis({ name: "A", city: "S", category: "Lojas", website: "", websiteStatus: "nao_informado", phone: "", whatsapp: "", hours: "", sourceUrl: "" });
    expect(a.origem).toBe("regra");
    expect(analysisSchema.safeParse(a).success).toBe(true);
    expect(a.mensagem).not.toContain("não possuem um site");
  });
});

describe("regressões da revisão final", () => {
  it("descarta unidades públicas e mantém empresas privadas", () => {
    const r=parseElements([
      {type:"node",id:1,tags:{name:"Unidade Básica de Saúde"}},
      {type:"node",id:2,tags:{name:"Hospital público", "operator:type":"government"}},
      {type:"node",id:3,tags:{name:"Consultório particular"}},
    ],ctx);
    expect(r.map(x=>x.name)).toEqual(["Consultório particular"]);
  });
  it("recusa propriedades herdadas como segmento",()=>{
    expect(searchInput.safeParse({workspaceId:"00000000-0000-4000-8000-000000000000",...ctx,category:"constructor"}).success).toBe(false);
  });
  it("bloqueia números ambíguos e aceita link oficial simples",()=>{
    expect(whatsappLink("5515999990000; 5515888880000")).toBeNull();
    expect(whatsappLink("https://wa.me/5515999990000")).toBe("5515999990000");
    expect(whatsappLink("5515999990000 ramal 1")).toBeNull();
  });
  it("não sugere contato em negociação encerrada",()=>{
    expect(canContact("Fechado")).toBe(false);
  });
});
