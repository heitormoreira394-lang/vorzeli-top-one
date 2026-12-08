import { describe, expect, it } from "vitest";
import { csvCell, mergeResearch, validatedCompanies } from "@/lib/research";
import type { Company } from "@/lib/rules";
const company: Company={sourceId:"node/1",sourceUrl:"https://www.openstreetmap.org/node/1",name:"Empresa privada",city:"Sorocaba – SP",category:"Clínicas",website:"",phone:"",whatsapp:"",hours:""};
describe("pesquisas e exportação",()=>{
  it("descarta dados inválidos e instituições públicas inclusive do cache",()=>{
    expect(validatedCompanies([company,{...company,sourceId:"node/2",name:"Unidade Básica de Saúde"},{...company,sourceId:"node/3",sourceUrl:"javascript:alert(1)"},null])).toEqual([company,{...company,sourceId:"node/3",sourceUrl:"https://www.openstreetmap.org/node/3"}]);
    expect(validatedCompanies({})).toBeNull();
    expect(validatedCompanies([])).toEqual([]);
  });
  it("não inventa resultados diante de cache inválido",()=>{
    expect(validatedCompanies([{name:"sem dados de origem"}])).toBeNull();
  });
  it("deduplica resultados, preserva avisos e não confunde data mais recente com idade de todos os dados",()=>{
    const merged=mergeResearch([
      {category:"Clínicas",result:{companies:[company],fetchedAt:"2026-12-08T13:00:00Z",cached:false,source:"OpenStreetMap"}},
      {category:"Lojas",result:{companies:[company],fetchedAt:"2026-12-07T13:00:00Z",cached:true,source:"cache",error:"limite atingido"}},
      {category:"Academias",result:{companies:[],fetchedAt:"",cached:false,source:"",error:"indisponível"}}
    ]);
    expect(merged).toMatchObject({companies:[company],successful:2,cached:true,fetchedAt:"2026-12-07T13:00:00Z"});
    expect(merged.warnings).toHaveLength(2);
  });
  it("neutraliza fórmulas em CSV, inclusive após espaços",()=>{
    expect(csvCell("  =1+1")).toBe('"\'  =1+1"');
    expect(csvCell("+5515999990000")).toBe('"\'+5515999990000"');
    expect(csvCell('A "B"')).toBe('"A ""B"""');
  });
});
