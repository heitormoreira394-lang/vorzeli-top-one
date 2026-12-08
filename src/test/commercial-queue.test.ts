import { describe,it,expect } from "vitest";
import { mergeQueue,prepareQueue,readQueue,commercialReport,QUEUE_LIMIT } from "@/lib/commercial-queue";
import type { Company } from "@/lib/rules";
const now=Date.parse("2026-12-08T12:00:00Z");
const company:Company={sourceId:"node/1",sourceUrl:"https://www.openstreetmap.org/node/1",name:"Empresa teste",city:"Sorocaba",category:"Clínicas",website:"",phone:"",whatsapp:"",hours:""};
const row={company,day:"2026-12-08",fetchedAt:new Date(now).toISOString(),source:"OpenStreetMap"};
describe("fila comercial persistente",()=>{
  it("acumula oportunidades sem repetir ou reintroduzir leads do CRM",()=>{
    expect(mergeQueue([row],[row],[],now)).toHaveLength(1);
    expect(mergeQueue([row],[],["node/1"],now)).toHaveLength(0);
  });
  it("remove dados antigos e sites conhecidos",()=>{
    expect(mergeQueue([{...row,fetchedAt:"2026-11-01T00:00:00Z"}],[],[],now)).toHaveLength(0);
    expect(mergeQueue([],[{...row,company:{...company,website:"https://example.test"}}],[],now)).toHaveLength(0);
  });
  it("limita armazenamento",()=>{
    const many=Array.from({length:160},(_,i)=>({...row,company:{...company,sourceId:"node/"+(i+1)}}));
    expect(mergeQueue([],many,[],now)).toHaveLength(QUEUE_LIMIT);
  });
  it("gera rascunhos por regras sem afirmar ausência de site",()=>{
    const item=prepareQueue([row],[])[0];
    expect(item?.origin).toBe("regra");
    expect(item?.draft).toContain("Vorzeli");
    expect(item?.draft).not.toContain("não possuem");
    expect(readQueue([row])).toEqual([row]);
    expect(readQueue([{company:null}])).toEqual([]);
  });
  it("separa resultados e negócios em aberto",()=>{
    expect(commercialReport([{stage:"Fechado",category:"Clínicas",note:""},{stage:"Novo",category:"Lojas",note:""}],[row])).toMatchObject({won:1,lost:0,pending:1,queue:1});
  });
});