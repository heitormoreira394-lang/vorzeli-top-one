/** Sales drafts based only on the client's own message; no unsolicited outreach. */
export type SalesIntent = "optout" | "handoff" | "quote" | "question" | "unknown";
export type SalesReply = { intent: SalesIntent; reply: string; next: string; autoReply: boolean };
export function salesReply(message: string): SalesReply {
  const text = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (/\b(parar|sair|cancelar|stop|descadastrar|nao tenho interesse|nao me contate|nao envie|nao quero|sem interesse|remova meu numero|nao mande|nao me chame|nao preciso|ja temos site)\b/.test(text))
    return { intent: "optout", reply: "", next: "Sem interesse", autoReply: false };
  if (/\b(humano|atendente|falar com|fechar|contratar|aceito|aprovo|aprovado|pagamento|pix|contrato)\b/.test(text))
    return { intent: "handoff", reply: "Aqui é o assistente virtual da Vorzeli Digital. Vou encaminhar sua solicitação à equipe para confirmar escopo, valores e próximos passos. Nenhum pagamento ou contrato é confirmado por aqui.", next: "Proposta", autoReply: false };
  if (/\b(orcamento|cotacao|preco|quanto custa|valor|proposta)\b/.test(text))
    return { intent: "quote", reply: "Olá! Sou o assistente virtual da Vorzeli Digital. Para preparar uma proposta de site, qual é o segmento da sua empresa e o que você precisa: página institucional, catálogo, agendamento ou loja virtual? A equipe confirma o valor e o prazo antes da contratação.", next: "Interessado", autoReply: true };
  if (/\b(site|website|pagina|landing page|catalogo|loja virtual|agendamento)\b/.test(text))
    return { intent: "question", reply: "Olá! Sou o assistente virtual da Vorzeli Digital. Criamos sites para empresas. Você procura um site novo ou uma melhoria de um site existente? Se preferir atendimento humano, basta pedir.", next: "Interessado", autoReply: true };
  return { intent: "unknown", reply: "Obrigado pelo contato! Sou o assistente virtual da Vorzeli Digital. Como podemos ajudar com seu site? Se preferir, nossa equipe pode atender você.", next: "Em contato", autoReply: false };
}

export function proposalDraft(input: {name: string; scope: string; price: string; deadline: string}) {
  const name = input.name.trim(), scope = input.scope.trim(), price = input.price.trim(), deadline = input.deadline.trim();
  if (!name || !scope || !price || !deadline) return "";
  return "Proposta preliminar — Vorzeli Digital\nEmpresa: " + name + "\nEscopo: " + scope + "\nInvestimento: " + price + "\nPrazo estimado: " + deadline + "\nA contratação depende da confirmação da equipe e da aprovação do cliente. Podemos encaminhar para revisão?";
}

export type SalesOutcome = { category: string; stage: string };
export function salesMetrics(leads: SalesOutcome[]) {
  const won = leads.filter(l => l.stage === "Fechado").length;
  const lost = leads.filter(l => l.stage === "Sem interesse").length;
  const pending = leads.length - won - lost;
  return { won, lost, pending, total: leads.length, decided: won + lost, rate: won + lost ? won / (won + lost) : null };
}
export function segmentInsights(leads: SalesOutcome[]) {
  const groups = new Map<string, SalesOutcome[]>();
  for (const lead of leads) groups.set(lead.category, [...(groups.get(lead.category) ?? []), lead]);
  return [...groups].map(([category, items]) => {
    const m = salesMetrics(items);
    // Beta(1,1) smoothing; do not rank tiny samples as proven.
    return { category, ...m, adjusted: (m.won + 1) / (m.decided + 2), enough: m.decided >= 10 };
  }).sort((a,b) => Number(b.enough)-Number(a.enough) || b.adjusted-a.adjusted || b.decided-a.decided);
}
export type ApproachOutcome = "Fechado" | "Sem interesse";
export const APPROACHES = ["Diagnóstico digital", "Benefício para clientes", "Pergunta consultiva"] as const;
export type Approach = typeof APPROACHES[number];
export function approachDraft(name: string, approach: Approach) {
  const opening = "Olá, equipe da " + name + "! Sou da Vorzeli Digital.";
  if (approach === "Diagnóstico digital") return opening + " Podemos revisar a presença digital da sua empresa e mostrar oportunidades de melhoria? Sem compromisso.";
  if (approach === "Benefício para clientes") return opening + " Desenvolvemos sites para facilitar que clientes encontrem serviços, horários e canais de contato. Gostaria de conhecer uma ideia?";
  return opening + " Como seus clientes encontram informações sobre seus serviços hoje? Se fizer sentido, podemos conversar sobre um site.";
}
export function approachInsights(items: { approach: Approach; outcome: ApproachOutcome }[]) {
  return APPROACHES.map(approach => {
    const rows = items.filter(x => x.approach === approach);
    const wins = rows.filter(x => x.outcome === "Fechado").length;
    return { approach, wins, losses: rows.length-wins, total: rows.length, adjusted: (wins+1)/(rows.length+2), enough: rows.length>=10 };
  }).sort((a,b)=>Number(b.enough)-Number(a.enough)||b.adjusted-a.adjusted||b.total-a.total);
}

const AUTO_PREFIX = "VORZELI_ATENDIMENTO_AUTORIZADO: ";
export function autoAuthorization(note: string, number: string, now = Date.now()): number | null {
  const lines = note.split("\n").filter(l=>l.startsWith(AUTO_PREFIX));
  if(lines.length!==1) return null;
  const parts=(lines[0] ?? "").slice(AUTO_PREFIX.length).split("|");
  if(parts.length!==2 || parts[0]!==number || !/^\d{12,15}$/.test(number)) return null;
  const date=Date.parse(parts[1] ?? "");
  return Number.isFinite(date) && date<=now ? date : null;
}
export function setAutoAuthorization(note: string, number: string, enabled: boolean): string {
  const clean=note.split("\n").filter(l=>!l.startsWith(AUTO_PREFIX)).join("\n").trim();
  if(!enabled) return clean;
  if(!/^\d{12,15}$/.test(number)) throw new Error("WhatsApp inválido.");
  const result=[clean,AUTO_PREFIX+number+"|"+new Date().toISOString()].filter(Boolean).join("\n");
  if(result.length>5000)throw new Error("Observações excedem o limite.");
  return result;
}

/** Use only explicitly recorded completed negotiations, never personal chats. */
export function recordedApproach(note: string): Approach | null {
  const lines=note.split("\n").filter(line=>line.startsWith("Abordagem registrada: "));
  if(lines.length!==1)return null;
  return APPROACHES.find(a=>lines[0]==="Abordagem registrada: "+a)??null;
}
export function recommendedApproach(leads: (SalesOutcome & {note:string})[], category?:string): Approach | null {
  const outcomes=leads.flatMap(l=>{
    const approach=recordedApproach(l.note);
    return approach && (l.stage==="Fechado" || l.stage==="Sem interesse") ? [{category:l.category,approach,outcome:l.stage as ApproachOutcome}] : [];
  });
  const compare=(rows:typeof outcomes)=>{
    const ranked=approachInsights(rows).filter(x=>x.enough);
    const [best,second]=ranked;
    return best && second && best.adjusted>second.adjusted ? best.approach : null;
  };
  return (category ? compare(outcomes.filter(x=>x.category===category)) : null) ?? compare(outcomes);
}
export const LOSS_REASONS=["Já possui site","Sem orçamento","Não é prioridade","Não deseja contato","Outro motivo"] as const;
export function recordLossReason(note:string,reason:string){
  const clean=note.split("\n").filter(l=>!l.startsWith("Motivo de perda: ")).join("\n").trim();
  if(!reason)return clean;
  if(!(LOSS_REASONS as readonly string[]).includes(reason))throw new Error("Motivo inválido");
  return [clean,"Motivo de perda: "+reason].filter(Boolean).join("\n");
}
export function lossInsights(leads:(SalesOutcome & {note:string})[]){
  return LOSS_REASONS.map(reason=>({reason,count:leads.filter(l=>l.stage==="Sem interesse" && l.note.split("\n").includes("Motivo de perda: "+reason)).length}));
}
