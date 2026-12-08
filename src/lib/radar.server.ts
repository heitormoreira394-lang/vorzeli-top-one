import { GatewayError, PaymentRequiredError, RateLimitError, PermissionDeniedError, streamChatCompletion } from "@lovable.dev/ai-gateway";
import { analysisSchema, deterministicAnalysis, type Analysis, type Evidence } from "./rules";

const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

export async function fetchOverpass(query: string): Promise<{ elements: { type: string; id: number; tags?: Record<string, string> }[]; endpoint: string }> {
  let last = "";
  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "VorzeliRadar/1.0 (ferramenta interna)" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const payload = (await res.json()) as { elements?: unknown; remark?: string };
      if (!Array.isArray(payload.elements) || payload.remark) throw new Error("resposta incompleta " + (payload.remark ?? ""));
      return { elements: payload.elements as never, endpoint };
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
      console.error("[overpass]", endpoint, last);
    }
  }
  throw new Error("As fontes públicas do OpenStreetMap estão indisponíveis agora. Tente novamente em alguns minutos; nenhum dado foi inventado.");
}

export const AI_MODEL = "google/gemini-3.1-flash-lite";

export async function aiAnalysis(e: Evidence): Promise<Analysis> {
  const system = "Você é analista comercial da Vorzeli Digital, que vende sites. Analise SOMENTE as evidências públicas fornecidas. Não invente fatos, avaliações, redes sociais, faturamento ou nomes de pessoas. Ausência de site na fonte NÃO prova que a empresa não tem site: diga que precisa ser conferido, salvo se o status for 'revisado'. Não trate telefone como WhatsApp. Não fale em probabilidade. Responda apenas JSON: {\"motivos\":string[],\"oportunidades\":string[],\"faltantes\":string[],\"mensagem\":string}. 'mensagem' é um rascunho curto, cordial e personalizado em português do Brasil, para revisão humana antes de envio individual, sem promessas exageradas.";
  try {
    const stream = await streamChatCompletion({
      model: AI_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: "Evidências (fonte OpenStreetMap):\n" + JSON.stringify(e) },
      ],
      response_format: { type: "json_object" },
    });
    let text = "";
    for await (const ev of stream) {
      for (const c of ev.choices ?? []) text += c.delta?.content ?? "";
    }
    const parsed = analysisSchema.safeParse(JSON.parse(text.replace(/^```(json)?|```$/g, "").trim()));
    if (!parsed.success) return deterministicAnalysis(e, "A IA retornou um formato inválido; usada análise por regras.");
    return { ...parsed.data, origem: "ia", modelo: AI_MODEL, geradoEm: new Date().toISOString() };
  } catch (err) {
    if (err instanceof GatewayError) console.error("[ai]", err.code, err.httpStatus, err.ids);
    else console.error("[ai]", err);
    const aviso = err instanceof PaymentRequiredError ? "Cota de IA esgotada; usada análise por regras (sem cobrança automática)."
      : err instanceof RateLimitError ? "IA com limite temporário de uso; usada análise por regras."
      : err instanceof PermissionDeniedError ? "IA não autorizada neste workspace; usada análise por regras."
      : "IA indisponível no momento; usada análise por regras.";
    return deterministicAnalysis(e, aviso);
  }
}
