import { describe, expect, it } from "vitest";
import { autoAuthorization, setAutoAuthorization, salesReply, salesMetrics, approachInsights, APPROACHES, proposalDraft, recommendedApproach, recordedApproach, recordLossReason, lossInsights } from "@/lib/sales";

describe("privacidade e atendimento comercial", () => {
  const number = "5515999990000";
  it("bloqueia contatos sem autorização", () => expect(autoAuthorization("Observação",number)).toBeNull());
  it("vincula autorização ao número e permite revogação", () => {
    const note=setAutoAuthorization("Cliente autorizou",number,true);
    expect(autoAuthorization(note,number)).not.toBeNull();
    expect(autoAuthorization(note,"5515988880000")).toBeNull();
    expect(autoAuthorization(setAutoAuthorization(note,number,false),number)).toBeNull();
  });
  it("rejeita marca duplicada ou data futura", () => {
    const note=setAutoAuthorization("",number,true);
    expect(autoAuthorization(note+"\n"+note,number)).toBeNull();
    expect(autoAuthorization(note,number,0)).toBeNull();
  });
  it("recusa prevalece sobre intenção de compra", () => {
    expect(salesReply("Não tenho interesse nesse site")).toMatchObject({intent:"optout",autoReply:false,next:"Sem interesse"});
  });
  it("pedido de humano ou fechamento não envia resposta automática", () => {
    expect(salesReply("Quero contratar")).toMatchObject({intent:"handoff",autoReply:false});
    expect(salesReply("Quero falar com atendente").autoReply).toBe(false);
  });
  it("não marca ausência de resposta como perda", () => {
    expect(salesMetrics([{category:"Lojas",stage:"Novo"},{category:"Lojas",stage:"Fechado"}])).toMatchObject({won:1,lost:0,pending:1,rate:1});
    expect(salesMetrics([]).rate).toBeNull();
  });
  it("não recomenda abordagens com amostra pequena", () => {
    expect(approachInsights([{approach:APPROACHES[0],outcome:"Fechado"}]).every(x=>!x.enough)).toBe(true);
  });
  it("não inventa valores ou prazos", () => {
    expect(proposalDraft({name:"Empresa",scope:"Site",price:"",deadline:""})).toBe("");
  });
});

describe("aprendizado com desfechos confirmados", () => {
  it("não recomenda modelo sem duas amostras suficientes",()=>{
    const rows=Array.from({length:12},()=>({category:"Lojas",stage:"Fechado",note:"Abordagem registrada: "+APPROACHES[0]}));
    expect(recommendedApproach(rows,"Lojas")).toBeNull();
  });
  it("recomenda abordagem com maior desempenho registrado",()=>{
    const rows=[...Array.from({length:10},()=>({category:"Lojas",stage:"Fechado",note:"Abordagem registrada: "+APPROACHES[0]})),...Array.from({length:10},()=>({category:"Lojas",stage:"Sem interesse",note:"Abordagem registrada: "+APPROACHES[1]}))];
    expect(recommendedApproach(rows,"Lojas")).toBe(APPROACHES[0]);
  });
  it("rejeita múltiplas marcas de abordagem",()=>{
    expect(recordedApproach("Abordagem registrada: "+APPROACHES[0]+"\nAbordagem registrada: "+APPROACHES[1])).toBeNull();
  });
  it("contabiliza apenas perdas confirmadas",()=>{
    const note=recordLossReason("","Sem orçamento");
    expect(lossInsights([{category:"Lojas",stage:"Novo",note},{category:"Lojas",stage:"Sem interesse",note}]).find(x=>x.reason==="Sem orçamento")?.count).toBe(1);
  });
});
