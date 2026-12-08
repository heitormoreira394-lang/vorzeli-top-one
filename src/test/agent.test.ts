import { describe, it, expect } from "vitest";
import { agentDay, agentTarget, agentTargets, shortlist, AGENT_TARGETS } from "@/lib/agent";
import type { Company } from "@/lib/rules";
const company:Company={sourceId:"node/1",sourceUrl:"https://www.openstreetmap.org/node/1",name:"Empresa fictícia para teste",city:"Sorocaba",category:"Clínicas",website:"",phone:"",whatsapp:"",hours:""};
describe("agente diário",()=>{
  it("usa uma janela diária e alterna alvos determinísticos",()=>{
    const t=new Date("2026-12-08T13:00:00Z");
    expect(agentDay(t)).toBe("2026-12-08");
    expect(AGENT_TARGETS).toContain(agentTarget(t));
    expect(agentTarget(t)).not.toEqual(agentTarget(new Date(t.getTime()+86400000)));
  });
  it("exclui empresas que já estão no CRM, sites conhecidos e duplicados",()=>{
    expect(shortlist([company,{...company,sourceId:"node/2",website:"https://example.test"}, {...company,sourceId:"node/3"}, {...company,sourceId:"node/3"}],["node/1"])).toHaveLength(1);
  });
  it("limita fila e prioriza evidências",()=>{
    const rows=Array.from({length:40},(_,i)=>({...company,sourceId:"node/"+(i+1),hours:i===39?"24/7":""}));
    expect(shortlist(rows,[])).toHaveLength(20);
    expect(shortlist(rows,[])[0]?.sourceId).toBe("node/40");
  });
});
describe("regressões do agendamento",()=>{
  it("usa o dia de Brasília mesmo após a meia-noite UTC",()=>{
    expect(agentDay(new Date("2026-12-09T01:00:00Z"))).toBe("2026-12-08");
    expect(agentDay(new Date("2026-12-09T03:00:00Z"))).toBe("2026-12-09");
  });
  it("mantém somente duas opções distintas de pesquisa",()=>{
    for(let i=0;i<7;i++){
      const targets=agentTargets(new Date(Date.UTC(2026,11,8+i,12)));
      expect(targets).toHaveLength(2);
      expect(targets[0]).not.toEqual(targets[1]);
      expect(AGENT_TARGETS).toContain(targets[1]);
    }
  });
});