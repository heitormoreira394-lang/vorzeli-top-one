/** Sales drafts based only on the client's own message; no unsolicited outreach. */
export type SalesIntent = "optout" | "handoff" | "quote" | "question" | "unknown";
export type SalesReply = { intent: SalesIntent; reply: string; next: string; autoReply: boolean };
export function salesReply(message: string): SalesReply {
  const text = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (/\b(parar|sair|cancelar|stop|descadastrar|nao tenho interesse|nao me contate|nao envie|nao quero|sem interesse)\b/.test(text))
    return { intent: "optout", reply: "", next: "Sem interesse", autoReply: false };
  if (/\b(humano|atendente|pessoa|falar com|fechar|contratar|aceito|aprovo|aprovado|pagamento|pix|contrato)\b/.test(text))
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
