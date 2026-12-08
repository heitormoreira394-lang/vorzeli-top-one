import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { searchInput, cacheKey, overpassQuery, parseElements, CACHE_TTL_MS, SEARCH_LIMIT_PER_DAY, SEARCH_LIMIT_PER_MINUTE, AI_LIMIT_PER_MONTH, deterministicAnalysis, type Company, type Analysis, type WebsiteStatus } from "./rules";

import { validatedCompanies } from "./research";

const emailSchema = z.string().trim().toLowerCase().email().max(254);

function origin() {
  const o = getRequestHeader("origin") ?? "";
  return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) ? o : undefined;
}

export const getBootstrapStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await supabaseAdmin.from("workspaces").select("id", { count: "exact", head: true });
  if (error) throw new Error("Falha ao verificar configuração.");
  return { open: process.env["VORZELI_BOOTSTRAP_ENABLED"] === "true" && count === 0 };
});

/** One-time setup: only works while no workspace exists. Sends an invite; the invitee becomes owner. */
export const bootstrapOwner = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: emailSchema, workspace: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error } = await supabaseAdmin.from("workspaces").select("id", { count: "exact", head: true });
    if (error || process.env["VORZELI_BOOTSTRAP_ENABLED"] !== "true" || count !== 0) return { ok: false, message: "A configuração inicial já foi concluída. Peça um convite ao dono do workspace." };
    const redirectTo = origin() ? origin() + "/reset-password" : undefined;
    const inv = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, redirectTo ? { redirectTo } : {});
    if (inv.error || !inv.data.user) { console.error("[bootstrap]", inv.error); return { ok: false, message: "Não foi possível enviar o convite agora." }; }
    const ws = await supabaseAdmin.from("workspaces").insert({ name: data.workspace }).select("id").single();
    if (ws.error) throw new Error("Falha ao criar workspace.");
    const { count: after } = await supabaseAdmin.from("workspaces").select("id", { count: "exact", head: true });
    if ((after ?? 0) > 1) { await supabaseAdmin.from("workspaces").delete().eq("id", ws.data.id); return { ok: false, message: "Outro workspace foi criado ao mesmo tempo." }; }
    await supabaseAdmin.from("workspace_members").insert({ workspace_id: ws.data.id, user_id: inv.data.user.id, role: "owner", email: data.email });
    return { ok: true, message: "Convite enviado. Abra o e-mail para definir sua senha." };
  });

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
async function requireMember(supabase: SupabaseClient<Database>, workspaceId: string, userId: string) {
  const { data } = await supabase.from("workspace_members").select("role").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Acesso negado a este workspace.");
  return data.role as "owner" | "member";
}

export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ workspaceId: z.string().uuid(), email: emailSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await requireMember(context.supabase, data.workspaceId, context.userId);
    if (role !== "owner") throw new Error("Somente o dono pode convidar membros.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const redirectTo = origin() ? origin() + "/reset-password" : undefined;
    const inv = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, redirectTo ? { redirectTo } : {});
    if (inv.error || !inv.data.user) {
      console.error("[invite]", inv.error);
      return { ok: false, message: "Não foi possível convidar (o e-mail pode já ter conta). Nenhum acesso foi concedido." };
    }
    const ins = await supabaseAdmin.from("workspace_members").upsert({ workspace_id: data.workspaceId, user_id: inv.data.user.id, role: "member", email: data.email }, { onConflict: "workspace_id,user_id", ignoreDuplicates: true });
    if (ins.error) throw new Error("Falha ao registrar membro.");
    return { ok: true, message: "Convite enviado para " + data.email + "." };
  });

export type SearchResult = { companies: Company[]; fetchedAt: string; cached: boolean; source: string; error?: string };

export const searchCompanies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => searchInput.parse(d))
  .handler(async ({ data, context }): Promise<SearchResult> => {
    await requireMember(context.supabase, data.workspaceId, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = cacheKey(data);
    const cached = await supabaseAdmin.from("search_cache").select("payload, fetched_at").eq("key", key).gt("expires_at", new Date().toISOString()).maybeSingle();
    const cachedCompanies = validatedCompanies(cached.data?.payload);
    if (cached.data && cachedCompanies !== null) return { companies: cachedCompanies, fetchedAt: cached.data.fetched_at, cached: true, source: "OpenStreetMap (cache)" };

    // Reuse historical results only when fresh search is unavailable. Mark age explicitly.
    const historical = await supabaseAdmin.from("search_cache").select("payload, fetched_at").eq("key", key).gt("fetched_at", new Date(Date.now() - 7 * 86400000).toISOString()).maybeSingle();
    const fallback = (reason: string): SearchResult => {
      const previous = validatedCompanies(historical.data?.payload);
      if (historical.data && previous?.length) {
        return { companies: previous, fetchedAt: historical.data.fetched_at, cached: true, source: "OpenStreetMap (cache histórico, até 7 dias)", error: reason + " Exibindo resultados históricos da mesma pesquisa; confira a data e confirme os dados." };
      }
      return { companies: [], fetchedAt: "", cached: false, source: "", error: reason + " Nenhum resultado histórico disponível. Use a pesquisa externa para conferência manual." };
    };

    const minuteAgo = new Date(Date.now() - 60_000).toISOString();
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const [m, d] = await Promise.all([
      context.supabase.from("usage_log").select("id", { count: "exact", head: true }).eq("workspace_id", data.workspaceId).eq("user_id", context.userId).eq("kind", "search").gt("created_at", minuteAgo),
      context.supabase.from("usage_log").select("id", { count: "exact", head: true }).eq("workspace_id", data.workspaceId).eq("kind", "search").gt("created_at", dayAgo),
    ]);
    if ((m.count ?? 0) >= SEARCH_LIMIT_PER_MINUTE) return fallback(`Limite de ${SEARCH_LIMIT_PER_MINUTE} buscas novas por minuto. Aguarde um pouco.`);
    if ((d.count ?? 0) >= SEARCH_LIMIT_PER_DAY) return fallback(`Limite diário de ${SEARCH_LIMIT_PER_DAY} buscas novas do workspace atingido.`);
    if (m.error || d.error) return fallback("Não foi possível verificar o limite de pesquisas.");
    const reservation = await context.supabase.from("usage_log").insert({ workspace_id: data.workspaceId, user_id: context.userId, kind: "search" });
    if (reservation.error) return fallback("Não foi possível registrar a pesquisa.");

    const { fetchOverpass } = await import("./radar.server");
    try {
      const { elements, endpoint } = await fetchOverpass(overpassQuery(data));
      const companies = parseElements(elements, data);
      const fetchedAt = new Date().toISOString();
      const write = await supabaseAdmin.from("search_cache").upsert({ key, payload: companies, fetched_at: fetchedAt, expires_at: new Date(Date.now() + CACHE_TTL_MS).toISOString() });
      return { companies, fetchedAt, cached: false, source: "OpenStreetMap via " + new URL(endpoint).host, ...(write.error ? {error:"Pesquisa concluída, mas não foi possível guardar o cache."} : {}) };
    } catch (e) {
      return fallback(e instanceof Error ? e.message : "Falha na consulta.");
    }
  });

export const analyzeLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<Analysis> => {
    const { data: lead } = await context.supabase.from("leads").select("*").eq("id", data.leadId).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado ou sem acesso.");
    const evidence = { name: lead.name, city: lead.city, category: lead.category, website: lead.website, websiteStatus: lead.website_status as WebsiteStatus, phone: lead.phone, whatsapp: lead.whatsapp, hours: lead.hours, sourceUrl: lead.source_url };
    const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
    const { count, error: usageError } = await context.supabase.from("usage_log").select("id", { count: "exact", head: true }).eq("workspace_id", lead.workspace_id).eq("kind", "ai").gt("created_at", monthStart.toISOString());
    let analysis: Analysis;
    if (process.env["VORZELI_PAID_AI_ALLOWED"] !== "true") {
      analysis = deterministicAnalysis(evidence, "Modo sem cobrança: análise por regras. Gemini requer liberação explícita de uso da API.");
    } else if (usageError) {
      analysis = deterministicAnalysis(evidence, "Não foi possível confirmar a cota de IA; usada análise por regras.");
    } else if ((count ?? 0) >= AI_LIMIT_PER_MONTH) {
      analysis = deterministicAnalysis(evidence, `Limite interno de ${AI_LIMIT_PER_MONTH} análises de IA por mês atingido; usada análise por regras.`);
    } else {
      const reservation = await context.supabase.from("usage_log").insert({ workspace_id: lead.workspace_id, user_id: context.userId, kind: "ai" });
      if (reservation.error) analysis = deterministicAnalysis(evidence, "Não foi possível registrar uso de IA; usada análise por regras.");
      else { const { aiAnalysis } = await import("./radar.server"); analysis = await aiAnalysis(evidence); }
    }
    const saved = await context.supabase.from("leads").update({ ai_analysis: analysis as never }).eq("id", lead.id);
    if (saved.error) throw new Error("Não foi possível salvar a análise.");
    await context.supabase.from("lead_events").insert({ workspace_id: lead.workspace_id, lead_id: lead.id, user_id: context.userId, detail: analysis.origem === "ia" ? "Análise gerada por IA (" + (analysis.modelo ?? "") + ")" : "Análise por regras" });
    return analysis;
  });

/** Authenticated diagnostics; never returns credentials or personal messages. */
export const getWhatsAppStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ workspaceId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireMember(context.supabase, data.workspaceId, context.userId);
    const { whatsappConfiguration } = await import("./whatsapp.server");
    const c = whatsappConfiguration();
    const configuredForWorkspace = process.env["WA_WORKSPACE_ID"] === data.workspaceId;
    if (!configuredForWorkspace) return { receiver: false, sender: false, dedicated: false, automatic: false, path: c.path };
    return c;
  });

export const getAgentStatus = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid()}).parse(d))
  .handler(async ({data,context})=>{
    await requireMember(context.supabase,data.workspaceId,context.userId);
    const {agentStatus}=await import("./agent.server");
    return agentStatus(data.workspaceId);
  });
export const configureAgent = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid(),enabled:z.boolean()}).parse(d))
  .handler(async ({data,context})=>{
    if(await requireMember(context.supabase,data.workspaceId,context.userId)!=="owner")throw Error("Somente o proprietário.");
    const {rotateAgentToken}=await import("./agent.server");
    return {token:await rotateAgentToken(data.workspaceId,data.enabled)};
  });
export const runAgentNow = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid()}).parse(d))
  .handler(async ({data,context})=>{
    if(await requireMember(context.supabase,data.workspaceId,context.userId)!=="owner")throw Error("Somente o proprietário.");
    const {runDailyResearch}=await import("./agent.server");
    return runDailyResearch(data.workspaceId);
  });

export const getCatalog=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid()}).parse(d))
  .handler(async({data,context})=>{
    await requireMember(context.supabase,data.workspaceId,context.userId);
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {catalogSchema}=await import("./catalog");
    const r=await supabaseAdmin.from("search_cache").select("payload").eq("key","catalog:"+data.workspaceId).maybeSingle();
    if(r.error)throw Error("Falha ao consultar catálogo.");
    return catalogSchema.parse(r.data?.payload??[]);
  });
export const saveCatalog=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid(),packages:z.unknown()}).parse(d))
  .handler(async({data,context})=>{
    if(await requireMember(context.supabase,data.workspaceId,context.userId)!=="owner")throw Error("Somente o proprietário.");
    const {catalogSchema}=await import("./catalog");
    const packages=catalogSchema.parse(data.packages);
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const r=await supabaseAdmin.from("search_cache").upsert({key:"catalog:"+data.workspaceId,payload:packages,fetched_at:new Date().toISOString(),expires_at:new Date(Date.now()+365*86400000).toISOString()});
    if(r.error)throw Error("Falha ao salvar catálogo.");
    return packages;
  });

export const getPreparedQueue=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(d=>z.object({workspaceId:z.string().uuid()}).parse(d))
  .handler(async({data,context})=>{
    await requireMember(context.supabase,data.workspaceId,context.userId);
    const {getCommercialQueue}=await import("./agent.server");
    return getCommercialQueue(data.workspaceId);
  });

export const getInquiries=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({workspaceId:z.string().uuid()}).parse(d))
 .handler(async({data,context})=>{
  await requireMember(context.supabase,data.workspaceId,context.userId);
  const {listInquiries}=await import("./inquiry.server");return listInquiries(data.workspaceId);
 });
export const configureInquiry=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({workspaceId:z.string().uuid(),enabled:z.boolean()}).parse(d))
 .handler(async({data,context})=>{
  if(await requireMember(context.supabase,data.workspaceId,context.userId)!=="owner")throw Error("Somente o proprietário.");
  const {setInquiryEnabled}=await import("./inquiry.server");return setInquiryEnabled(data.workspaceId,data.enabled);
 });
export const changeInquiry=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator(d=>z.object({workspaceId:z.string().uuid(),key:z.string().max(150),status:z.enum(["Em atendimento","Concluído","Excluir"])}).parse(d))
 .handler(async({data,context})=>{
  await requireMember(context.supabase,data.workspaceId,context.userId);
  const {updateInquiry}=await import("./inquiry.server");await updateInquiry(data.workspaceId,data.key,data.status);return {ok:true};
 });
