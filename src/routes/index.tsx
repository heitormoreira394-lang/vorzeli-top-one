import { createFileRoute } from "@tanstack/react-router";
import { mergeResearch, csvCell } from "@/lib/research";
import { catalogSchema, formatPrice, packageQuote, pendingAlerts, type Catalog } from "@/lib/catalog";
import { salesMetrics, segmentInsights, salesReply, proposalDraft, APPROACHES, approachDraft, approachInsights, recordedApproach, recommendedApproach, LOSS_REASONS, recordLossReason, lossInsights, autoAuthorization, setAutoAuthorization, type Approach } from "@/lib/sales";
import { useEffect, useMemo, useRef, useState } from "react";
import { qwenCategory, validateQwenDraft } from "@/lib/qwen";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Radar, Search, LayoutDashboard, Users, Download, ExternalLink, Sparkles, Globe, Plus, Target, CheckCircle2, LogOut, HardDrive, UserPlus, Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { analyzeLead, bootstrapOwner, getBootstrapStatus, inviteMember, searchCompanies, getWhatsAppStatus, getAgentStatus, configureAgent, runAgentNow, getCatalog, saveCatalog, getPreparedQueue, getInquiries, configureInquiry, changeInquiry, type SearchResult } from "@/lib/radar.functions";
import { CATEGORIES, STAGES, UFS, WEBSITE_LABEL, canContact, deterministicAnalysis, score, scoreBreakdown, websiteStatus, whatsappLink, type Analysis, type Company, type WebsiteStatus } from "@/lib/rules";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Vorzeli Radar | Prospecção inteligente" }, { name: "description", content: "Central interna de oportunidades da Vorzeli Digital" }, { property: "og:title", content: "Vorzeli Radar" }, { property: "og:description", content: "Central interna de oportunidades da Vorzeli Digital" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Index,
});

type Lead = { id: string; sourceId: string; sourceUrl: string; name: string; city: string; category: string; website: string; websiteStatus: WebsiteStatus; phone: string; whatsapp: string; hours: string; stage: string; note: string; assignedTo: string | null; reminderAt: string | null; analysis: Analysis | null; fetchedAt: string | null; updatedAt: string };
type Member = { user_id: string; email: string; role: string };
const LOCAL_KEY = "vorzeli-radar-v1";
const input = "block w-full mt-2 bg-[#09111f] border border-slate-700 rounded-lg p-3 text-white";
const small = "bg-[#09111f] border border-slate-700 rounded-lg px-3 py-2 text-sm";

function fromRow(r: Record<string, unknown>): Lead {
  return { id: String(r["id"]), sourceId: String(r["source_id"]), sourceUrl: String(r["source_url"]), name: String(r["name"]), city: String(r["city"]), category: String(r["category"]), website: String(r["website"]), websiteStatus: r["website_status"] as WebsiteStatus, phone: String(r["phone"]), whatsapp: String(r["whatsapp"]), hours: String(r["hours"]), stage: String(r["stage"]), note: String(r["note"]), assignedTo: (r["assigned_to"] as string | null) ?? null, reminderAt: (r["reminder_at"] as string | null) ?? null, analysis: (r["ai_analysis"] as Analysis | null) ?? null, fetchedAt: (r["fetched_at"] as string | null) ?? null, updatedAt: String(r["updated_at"]) };
}
type LocalLead = { id: string; name: string; city: string; category: string; website: string; phone: string; whatsapp: string; hours: string; source: string; stage: string; note: string; verified: boolean };
function fromLocal(l: LocalLead): Lead {
  return { id: "local:" + l.id, sourceId: l.id, sourceUrl: l.source, name: l.name, city: l.city, category: l.category, website: l.website, websiteStatus: websiteStatus(l.website, l.verified), phone: l.phone, whatsapp: l.whatsapp, hours: l.hours, stage: l.stage, note: l.note, assignedTo: null, reminderAt: null, analysis: null, fetchedAt: null, updatedAt: "" };
}
function readLocal(userId: string): LocalLead[] {
  try { const raw = localStorage.getItem(LOCAL_KEY + ":" + userId); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v.filter((l: LocalLead) => l && typeof l.id === "string" && /^(node|way|relation)\/\d+$/.test(l.id) && typeof l.name === "string") : []; } catch { return []; }
}
const companyToLead = (c: Company): Lead => ({ id: "new:" + c.sourceId, ...c, websiteStatus: websiteStatus(c.website, false), stage: "Novo", note: "", assignedTo: null, reminderAt: null, analysis: null, fetchedAt: null, updatedAt: "" });
const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString("pt-BR") : "—";

function Index() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-[#09111f] text-slate-400 flex items-center justify-center">Carregando…</div>;
  if (!user) return <Login />;
  return <App key={user.id} userId={user.id} email={user.email ?? ""} />;
}

function Login() {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "forgot" | "setup">("login"); const [wsName, setWsName] = useState("Vorzeli Digital");
  const status = useServerFn(getBootstrapStatus); const boot = useServerFn(bootstrapOwner);
  const bq = useQuery({ queryKey: ["bootstrap"], queryFn: () => status() });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      if (mode === "login") { const { error } = await supabase.auth.signInWithPassword({ email, password: pw }); if (error) setMsg("E-mail ou senha incorretos, ou acesso não convidado."); }
      else if (mode === "forgot") { const {error}=await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/reset-password" }); setMsg(error?"Não foi possível solicitar a redefinição agora. Tente novamente.":"Se o e-mail tiver acesso, enviaremos um link de redefinição."); }
      else { const r = await boot({ data: { email, workspace: wsName } }); setMsg(r.message); void bq.refetch(); }
    } catch { setMsg("Falha de conexão. Tente novamente."); } finally { setBusy(false); }
  }
  return <div className="min-h-screen bg-[#09111f] text-slate-100 flex items-center justify-center p-5">
    <form onSubmit={submit} className="w-full max-w-sm bg-[#101d30] border border-slate-800 rounded-2xl p-6 space-y-4">
      <div className="flex items-center gap-3 mb-2"><div className="rounded-xl bg-blue-600 p-2"><Radar size={25} /></div><div className="text-xl font-bold">vorzeli<span className="text-blue-400">.</span><div className="text-[10px] uppercase tracking-[.3em] text-slate-400">Radar · acesso interno</div></div></div>
      <h1 className="text-lg font-semibold">{mode === "login" ? "Entrar" : mode === "forgot" ? "Recuperar senha" : "Primeiro acesso"}</h1>
      {mode === "setup" && <><p className="text-xs text-slate-400">Disponível só enquanto nenhum workspace existe. Você receberá um convite por e-mail e será o dono.</p><label className="block text-sm">Nome do workspace<input value={wsName} onChange={e => setWsName(e.target.value)} className={input} required maxLength={80} /></label></>}
      <label className="block text-sm">E-mail<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={input} required /></label>
      {mode === "login" && <label className="block text-sm">Senha<input type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} className={input} required /></label>}
      <button disabled={busy} className="w-full bg-blue-600 hover:bg-blue-500 rounded-lg p-3 font-medium disabled:opacity-50">{mode === "login" ? "Entrar" : mode === "forgot" ? "Enviar link" : "Enviar convite de dono"}</button>
      <div className="flex justify-between text-xs text-blue-300">
        <button type="button" onClick={() => setMode(mode === "login" ? "forgot" : "login")}>{mode === "login" ? "Esqueci a senha" : "Voltar ao login"}</button>
        {bq.data?.open && mode !== "setup" && <button type="button" onClick={() => setMode("setup")}>Primeiro acesso</button>}
      </div>
      <p className="text-xs text-slate-500">Cadastro público desativado. Novos membros entram por convite do dono.</p>
      <p role="status" className="text-sm text-blue-300">{msg}</p>
    </form>
  </div>;
}

function App({ userId, email }: { userId: string; email: string }) {
  const qc = useQueryClient();
  const search = useServerFn(searchCompanies); const analyze = useServerFn(analyzeLead); const invite = useServerFn(inviteMember);
  const [tab, setTab] = useState("Radar");
  const [localMode, setLocalMode] = useState(false);
  const [localLeads, setLocalLeads] = useState<LocalLead[]>([]);
  useEffect(() => { setLocalLeads(readLocal(userId)); }, [userId]);
  const saveLocal = (next: LocalLead[]) => { setLocalLeads(next); try { localStorage.setItem(LOCAL_KEY + ":" + userId, JSON.stringify(next)); } catch { setStatus("Falha ao salvar no navegador."); } };

  const mq = useQuery({ queryKey: ["membership", userId], queryFn: async () => { const { data, error } = await supabase.from("workspace_members").select("workspace_id, role, workspaces(name)").eq("user_id", userId).limit(1).maybeSingle(); if (error) throw error; return data; } });
  const ws = mq.data?.workspace_id ?? null; const isOwner = mq.data?.role === "owner";
  const catalogFn=useServerFn(getCatalog);
  const catalogQ=useQuery({queryKey:["catalog",ws,userId],enabled:!!ws,queryFn:()=>catalogFn({data:{workspaceId:ws!}})});
  const membersQ = useQuery({ enabled: !!ws, queryKey: ["members", ws], queryFn: async () => { const { data, error } = await supabase.from("workspace_members").select("user_id, email, role").eq("workspace_id", ws!); if (error) throw error; return data as Member[]; } });
  const leadsQ = useQuery({ enabled: !!ws, queryKey: ["leads", ws], queryFn: async () => { const { data, error } = await supabase.from("leads").select("*").eq("workspace_id", ws!).order("updated_at", { ascending: false }).limit(5000); if (error) throw error; return (data as Record<string, unknown>[]).map(fromRow); } });
  const usageQ = useQuery({ enabled: !!ws, queryKey: ["usage", ws], queryFn: async () => { const m = new Date(); m.setUTCDate(1); m.setUTCHours(0, 0, 0, 0); const { count } = await supabase.from("usage_log").select("id", { count: "exact", head: true }).eq("workspace_id", ws!).eq("kind", "ai").gt("created_at", m.toISOString()); return count ?? 0; } });
  const cloudOff = !mq.isLoading && !ws;
  const useLocal = localMode && !!ws;
  const crm: Lead[] = useLocal ? localLeads.map(fromLocal) : leadsQ.data ?? [];
  const bySource = useMemo(() => new Map(crm.map(l => [l.sourceId, l])), [crm]);
  const members = membersQ.data ?? [];
  const memberName = (id: string | null) => id ? (members.find(m => m.user_id === id)?.email ?? "membro") : "—";

  const [city, setCity] = useState("Sorocaba"); const [uf, setUf] = useState("SP"); const [category, setCategory] = useState("Clínicas");
  const [result, setResult] = useState<SearchResult | null>(null); const [busy, setBusy] = useState(false); const [status, setStatus] = useState("");
  const [f, setF] = useState({ noSite: true, whatsapp: false, hours: false, onlyNew: true, name: "", stage: "Todos", owner: "Todos", due: false, sort: "score" });
  const [selected, setSelected] = useState<Lead | null>(null);
  const [multi, setMulti] = useState(false);
  const metrics = salesMetrics(crm);
  const insights = segmentInsights(crm);

  async function discover(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    if (!ws) { setStatus("A busca exige login em um workspace (servidor autenticado)."); return; }
    setBusy(true); setStatus("Consultando OpenStreetMap…"); setResult(null);
    try {
      if (!multi) {
        const r=await search({data:{workspaceId:ws,city:city.trim(),uf,category}});
        setResult(r);
        setStatus(r.error ?? `${r.companies.length} empresas na fonte (${r.source}, consultado em ${fmt(r.fetchedAt)}). Ausência de site na fonte exige conferência.`);
      } else {
        const targets=[category,...Object.keys(CATEGORIES).filter(c=>c!==category)].slice(0,3);
        const batches: {category:string;result:SearchResult}[]=[];
        const failures:string[]=[];
        for (const [i,target] of targets.entries()) {
          setStatus(`Consultando segmento ${i+1}/${targets.length}: ${target}…`);
          try { const result=await search({data:{workspaceId:ws,city:city.trim(),uf,category:target}}); batches.push({category:target,result}); }
          catch { failures.push(target+": falha na consulta"); }
        }
        const merged=mergeResearch(batches,failures);
        setResult(merged);
        setStatus(`${merged.companies.length} empresas únicas em ${merged.successful}/${targets.length} segmentos.${merged.cached?" Inclui dados em cache; data mais antiga: "+fmt(merged.fetchedAt)+".":""} ${merged.warnings.join(" | ")}`);
      }
    }
    catch (err) { setStatus(err instanceof Error && /inválid/i.test(err.message) ? "Parâmetros inválidos." : "Falha na consulta. Tente novamente."); } finally { setBusy(false); }
  }

  const saveMut = useMutation({
    mutationFn: async (l: Lead) => {
      if (!ws) throw new Error("Workspace não autorizado.");
      if (useLocal) { if (!localLeads.some(x => x.id === l.sourceId)) saveLocal([...localLeads, { id: l.sourceId, name: l.name, city: l.city, category: l.category, website: l.website, phone: l.phone, whatsapp: l.whatsapp, hours: l.hours, source: l.sourceUrl, stage: l.stage, note: l.note, verified: l.websiteStatus === "revisado" }]); return null; }
      const { data, error } = await supabase.from("leads").upsert({ workspace_id: ws!, source_id: l.sourceId, source_url: l.sourceUrl, name: l.name, city: l.city, category: l.category, website: l.website, website_status: l.websiteStatus, phone: l.phone, whatsapp: l.whatsapp, hours: l.hours, fetched_at: result?.fetchedAt || null, created_by: userId }, { onConflict: "workspace_id,source_id", ignoreDuplicates: true }).select("*").maybeSingle();
      if (error) throw error;
      if (data) await supabase.from("lead_events").insert({ workspace_id: ws!, lead_id: data.id, user_id: userId, detail: "Lead salvo a partir do radar" });
      return data ? fromRow(data as Record<string, unknown>) : null;
    },
    onSuccess: (saved) => { void qc.invalidateQueries({ queryKey: ["leads", ws] }); if (saved && selected?.sourceId === saved.sourceId) setSelected(saved); },
    onError: () => setStatus("Não foi possível salvar o lead."),
  });

  async function updateLead(l: Lead, patch: Partial<Lead>, detail?: string) {
    const next = { ...l, ...patch };
    if (useLocal) { setSelected(next); saveLocal(localLeads.map(x => x.id === l.sourceId ? { ...x, stage: next.stage, note: next.note, website: next.website, verified: next.websiteStatus === "revisado" } : x)); return; }
    if (!ws || l.id.startsWith("new:")) throw new Error("Lead não salvo ou workspace não autorizado.");
    const changes = { ...(patch.stage !== undefined ? {stage:patch.stage} : {}), ...(patch.note !== undefined ? {note:patch.note} : {}), ...(patch.website !== undefined ? {website:patch.website} : {}), ...(patch.websiteStatus !== undefined ? {website_status:patch.websiteStatus} : {}), ...(patch.assignedTo !== undefined ? {assigned_to:patch.assignedTo} : {}), ...(patch.reminderAt !== undefined ? {reminder_at:patch.reminderAt} : {}) };
    const { data: updated, error } = await supabase.from("leads").update(changes).eq("id", l.id).select("*").single();
    if (error || !updated) { setStatus("Falha ao salvar alteração."); throw new Error("Falha ao salvar alteração."); }
    setSelected(current=>current?.id===l.id?fromRow(updated as Record<string, unknown>):current);
    if (detail) { const event=await supabase.from("lead_events").insert({ workspace_id: ws!, lead_id: l.id, user_id: userId, detail }); if(event.error)setStatus("Alteração salva, mas o histórico não foi registrado."); }
    void qc.invalidateQueries({ queryKey: ["leads", ws] }); void qc.invalidateQueries({ queryKey: ["events", l.id] });
  }

  async function migrate() {
    if (!ws || !localLeads.length) return;
    const rows = localLeads.map(l => ({ workspace_id: ws, source_id: l.id, source_url: l.source, name: l.name.slice(0, 300), city: l.city, category: l.category, website: l.website, website_status: websiteStatus(l.website, l.verified), phone: l.phone, whatsapp: l.whatsapp, hours: l.hours, stage: (STAGES as readonly string[]).includes(l.stage) ? l.stage : "Novo", note: (l.note ?? "").slice(0, 5000), created_by: userId }));
    const { data, error } = await supabase.from("leads").upsert(rows, { onConflict: "workspace_id,source_id", ignoreDuplicates: true }).select("id");
    if (error) { setStatus("Migração falhou; nada foi apagado do navegador."); return; }
    setStatus(`Migração concluída: ${data?.length ?? 0} novos, ${rows.length - (data?.length ?? 0)} já existiam (deduplicados pela fonte). Cópia local preservada.`);
    void qc.invalidateQueries({ queryKey: ["leads", ws] });
  }

  const base: Lead[] = tab === "Radar" ? (result?.companies ?? []).map(c => bySource.get(c.sourceId) ?? companyToLead(c)) : crm;
  const now = Date.now();
  const shown = base.filter(l =>
    (tab !== "Radar" || ((!f.noSite || !l.website) && (!f.whatsapp || l.whatsapp) && (!f.hours || l.hours) && (!f.onlyNew || !bySource.has(l.sourceId)))) &&
    (tab !== "CRM" || ((f.stage === "Todos" || l.stage === f.stage) && (f.owner === "Todos" || l.assignedTo === f.owner) && (!f.due || (l.reminderAt && new Date(l.reminderAt).getTime() <= now)))) &&
    l.name.toLowerCase().includes(f.name.toLowerCase()))
    .sort((a, b) => f.sort === "nome" ? a.name.localeCompare(b.name) : f.sort === "lembrete" ? (a.reminderAt ?? "9").localeCompare(b.reminderAt ?? "9") : f.sort === "atualizado" ? b.updatedAt.localeCompare(a.updatedAt) : score(b) - score(a));

  function exportCsv() {
    const q = csvCell;
    const rows = [["Empresa", "Cidade", "Segmento", "Site", "Status do site", "Telefone", "WhatsApp publicado", "Horário", "Etapa", "Responsável", "Lembrete", "Score (heurístico)", "Fonte", "Observação"], ...shown.map(l => [l.name, l.city, l.category, l.website, WEBSITE_LABEL[l.websiteStatus], l.phone, l.whatsapp, l.hours, l.stage, memberName(l.assignedTo), l.reminderAt ?? "", String(score(l)), l.sourceUrl, l.note])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map(r => r.map(q).join(";")).join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "vorzeli-leads.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const due = crm.filter(l => l.reminderAt && new Date(l.reminderAt).getTime() <= now && canContact(l.stage)).length;
  const [inviteEmail, setInviteEmail] = useState(""); const [inviteMsg, setInviteMsg] = useState("");

  return <div className="min-h-screen bg-[#09111f] text-slate-100 font-sans">
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-slate-800 bg-[#0d1727] p-5">
        <div className="flex items-center gap-3 mb-6 md:mb-10"><div className="rounded-xl bg-blue-600 p-2"><Radar size={25} /></div><div className="text-xl font-bold tracking-tight">vorzeli<span className="text-blue-400">.</span><div className="text-[10px] uppercase tracking-[.3em] text-slate-400">Digital / Radar</div></div></div>
        <nav className="flex md:flex-col gap-2 overflow-x-auto">{([["Radar", Search], ["CRM", Users], ["Visão geral", LayoutDashboard], ["Equipe", UserPlus], ["Comercial", Sparkles], ["Agente", Radar]] as const).map(([label, I]) => <button key={label} onClick={() => {setTab(label);setSelected(null);}} className={"flex shrink-0 items-center gap-3 rounded-lg px-3 py-3 text-sm text-left " + (tab === label ? "bg-blue-600/20 text-blue-300" : "text-slate-400 hover:bg-slate-800")}><I size={18} />{label}</button>)}</nav>
        <div className="mt-8 space-y-3 text-xs text-slate-400">
          <div className="truncate">{email}</div>
          <div>{useLocal ? "● CRM local (somente este navegador)" : "● CRM sincronizado: " + (mq.data?.workspaces?.name ?? "")}</div>
          {ws && <label className="flex gap-2 items-center"><input type="checkbox" checked={localMode} onChange={e => setLocalMode(e.target.checked)} /><HardDrive size={14} /> Usar CRM local (fallback)</label>}
          <button onClick={async () => { const {error}=await supabase.auth.signOut(); if(!error) qc.clear(); else setStatus("Falha ao sair."); }} className="flex gap-2 items-center text-slate-300"><LogOut size={14} /> Sair</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 md:p-10 max-w-[1500px]">
        <header className="mb-8"><div className="text-xs text-blue-400 uppercase tracking-[.2em]">Inteligência comercial</div><h1 className="text-3xl font-semibold mt-2">{tab === "Radar" ? "Encontre sua próxima venda" : tab === "CRM" ? "Pipeline comercial" : tab === "Equipe" ? "Equipe do workspace" : tab === "Comercial" ? "Inteligência de vendas" : tab === "Agente" ? "Agente de pesquisa" : "Visão geral"}</h1></header>
        {(mq.isError || leadsQ.isError || membersQ.isError) && <p role="alert" className="mb-4 text-sm text-amber-300">Falha ao sincronizar dados. Recarregue a página antes de editar ou interpretar os indicadores.</p>}
        {cloudOff && <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">Sem workspace autorizado ou falha de conexão. A busca e o CRM exigem um convite válido.</div>}
        {ws && !useLocal && localLeads.length > 0 && <div className="mb-5 rounded-xl border border-blue-500/40 bg-blue-500/10 p-4 text-sm flex flex-wrap gap-3 items-center"><span>Há {localLeads.length} leads no CRM local deste navegador.</span><button onClick={() => void migrate()} className="bg-blue-600 rounded-lg px-3 py-1.5">Migrar para o CRM sincronizado</button><span className="text-xs text-slate-400">Opcional; duplicados pela mesma fonte são ignorados.</span></div>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-7">{([["Empresas na última busca", result?.companies.length ?? 0], ["Leads no CRM", crm.length], ["Interessados", crm.filter(l => l.stage === "Interessado").length], ["Lembretes vencidos", due]] as const).map(([label, n]) => <div key={label} className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><div className="text-xs text-slate-400">{label}</div><div className="text-3xl font-semibold mt-3">{n}</div></div>)}</div>

        {tab === "Radar" && <section className="bg-[#101d30] border border-slate-800 rounded-2xl p-5 mb-6"><h2 className="font-semibold flex gap-2 items-center"><Target size={19} className="text-blue-400" /> Nova prospecção</h2>
          <form onSubmit={discover} className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-5">
            <label className="text-xs text-slate-400">Cidade<input value={city} onChange={e => setCity(e.target.value)} className={input} required maxLength={80} /></label>
            <label className="text-xs text-slate-400">UF<select value={uf} onChange={e => setUf(e.target.value)} className={input}>{UFS.map(u => <option key={u}>{u}</option>)}</select></label>
            <label className="text-xs text-slate-400">Segmento<select value={category} onChange={e => setCategory(e.target.value)} className={input}>{Object.keys(CATEGORIES).map(c => <option key={c}>{c}</option>)}</select></label>
            <button disabled={busy} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg self-end p-3 font-medium flex justify-center gap-2"><Search size={19} />{busy ? "Buscando…" : "Buscar empresas"}</button>
          </form>
          <div className="flex flex-wrap gap-5 mt-5 text-sm text-slate-300">
            <label><input type="checkbox" checked={f.noSite} onChange={e => setF({ ...f, noSite: e.target.checked })} /> Site ausente na fonte</label>
            <label><input type="checkbox" checked={f.whatsapp} onChange={e => setF({ ...f, whatsapp: e.target.checked })} /> WhatsApp comercial publicado</label>
            <label><input type="checkbox" checked={f.hours} onChange={e => setF({ ...f, hours: e.target.checked })} /> Horário publicado</label>
            <label><input type="checkbox" checked={multi} onChange={e => setMulti(e.target.checked)} disabled={busy} /> Buscar 3 segmentos na mesma cidade</label>
            <label><input type="checkbox" checked={f.onlyNew} onChange={e => setF({ ...f, onlyNew: e.target.checked })} /> Apenas leads novos</label>
          </div>
          <div className="flex flex-wrap gap-3 mt-4"><a className="inline-flex gap-2 items-center border border-slate-700 rounded-lg px-3 py-2 text-sm text-blue-300" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(category+" "+city+" "+uf+" Brasil")} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Conferir no Google Maps</a></div><p className="text-xs text-slate-400 mt-2">Pesquisa externa manual, sem chave de API, sem importação de dados do Google. Se a fonte principal falhar, o Radar tenta reaproveitar resultados históricos de até 7 dias da mesma consulta.</p>
          <p role="status" className="text-sm text-blue-300 mt-4">{status}</p>
        </section>}

        {tab === "Equipe" && <section className="bg-[#101d30] border border-slate-800 rounded-xl p-6 space-y-4">
          {!ws ? <p className="text-slate-400">Sem workspace.</p> : <>
            <ul className="space-y-2">{members.map(m => <li key={m.user_id} className="flex justify-between border-b border-slate-800 pb-2 text-sm"><span>{m.email || m.user_id}</span><span className="text-slate-400">{m.role === "owner" ? "Dono" : "Membro"}</span></li>)}</ul>
            {isOwner ? <form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); try { const r = await invite({ data: { workspaceId: ws, email: inviteEmail } }); setInviteMsg(r.message); if (r.ok) { setInviteEmail(""); void qc.invalidateQueries({ queryKey: ["members", ws] }); } } catch { setInviteMsg("Falha ao convidar."); } }}>
              <input type="email" required placeholder="email@socio.com" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} className={small + " flex-1 min-w-0"} aria-label="E-mail do convidado" />
              <button className="bg-blue-600 rounded-lg px-4 py-2 text-sm">Convidar</button>
            </form> : <p className="text-sm text-slate-400">Somente o dono convida membros.</p>}
            <p role="status" className="text-sm text-blue-300">{inviteMsg}</p>
          </>}
        </section>}

        {tab === "Agente" && <AgentPanel workspaceId={ws} isOwner={isOwner} existing={new Set(crm.map(l=>l.sourceId))} onReview={c=>setSelected(bySource.get(c.sourceId)??companyToLead(c))}/>}
        {tab === "Comercial" && <><CatalogPanel workspaceId={ws} isOwner={isOwner} catalog={catalogQ.data} onSaved={()=>void catalogQ.refetch()}/><AlertsPanel crm={crm} onReview={setSelected}/><InquiryPanel workspaceId={ws} isOwner={isOwner}/><SalesPanel crm={crm} metrics={metrics} insights={insights} workspaceId={ws} /></>}
        {tab === "Visão geral" && <section className="grid lg:grid-cols-2 gap-5">
          <div className="bg-[#101d30] border border-slate-800 rounded-xl p-6"><h2 className="font-semibold mb-5">Funil de vendas</h2>{STAGES.map(s => { const n = crm.filter(l => l.stage === s).length; return <div key={s} className="mb-4"><div className="flex justify-between text-sm mb-2"><span>{s}</span><span>{n}</span></div><div className="bg-slate-800 rounded h-2"><div className="h-2 bg-blue-500 rounded" style={{ width: (100 * n / Math.max(1, crm.length)) + "%" }} /></div></div>; })}</div>
          <div className="bg-[#101d30] border border-slate-800 rounded-xl p-6 text-sm space-y-3"><h2 className="font-semibold mb-2">Resumo</h2>
            {Object.entries(crm.reduce<Record<string, number>>((a, l) => { a[l.category] = (a[l.category] ?? 0) + 1; return a; }, {})).map(([c, n]) => <div key={c} className="flex justify-between"><span>{c}</span><span>{n}</span></div>)}
            {!useLocal && members.map(m => <div key={m.user_id} className="flex justify-between text-slate-300"><span>Responsável: {m.email}</span><span>{crm.filter(l => l.assignedTo === m.user_id).length}</span></div>)}
            <div className="flex justify-between text-slate-300"><span>Sem site revisado manualmente</span><span>{crm.filter(l => l.websiteStatus === "revisado" && !l.website).length}</span></div>
            {!useLocal && <div className="flex justify-between text-slate-300"><span>Análises de IA neste mês</span><span>{usageQ.data ?? 0} / 60 (limite interno, IA externa exige liberação)</span></div>}
            {!crm.length && <p className="text-slate-400">Sem leads ainda. Nenhum dado de exemplo é exibido.</p>}
          </div>
        </section>}

        {(tab === "Radar" || tab === "CRM") && <section className="bg-[#101d30] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 flex flex-wrap gap-3 items-center"><h2 className="font-semibold mr-auto">{shown.length} oportunidades</h2>
            <input aria-label="Filtrar nome" placeholder="Filtrar nome" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} className={small} />
            {tab === "CRM" && <><select aria-label="Etapa" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value })} className={small}>{["Todos", ...STAGES].map(s => <option key={s}>{s}</option>)}</select>
              {!useLocal && <select aria-label="Responsável" value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} className={small}><option value="Todos">Todos responsáveis</option>{members.map(m => <option key={m.user_id} value={m.user_id}>{m.email}</option>)}</select>}
              {!useLocal && <label className="text-sm"><input type="checkbox" checked={f.due} onChange={e => setF({ ...f, due: e.target.checked })} /> Lembrete vencido</label>}</>}
            <select aria-label="Ordenar" value={f.sort} onChange={e => setF({ ...f, sort: e.target.value })} className={small}><option value="score">Maior score</option><option value="nome">Nome</option>{tab === "CRM" && !useLocal && <><option value="atualizado">Atualização</option><option value="lembrete">Lembrete</option></>}</select>
            <button onClick={exportCsv} className="border border-slate-700 rounded-lg p-2 flex gap-2 text-sm"><Download size={16} /> CSV</button>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[#0d1727] text-slate-400 text-xs"><tr>{["Empresa", "Site", "Contato publicado", "Score", "Etapa", "Ação"].map(t => <th key={t} className="p-4 font-medium">{t}</th>)}</tr></thead>
            <tbody>{shown.map(l => { const saved = bySource.has(l.sourceId); return <tr key={l.sourceId} className="border-t border-slate-800 hover:bg-slate-800/40">
              <td className="p-4"><div className="font-medium">{l.name}</div><div className="text-xs text-slate-500">{l.city} · {l.category}{l.reminderAt && <> · <Bell size={11} className="inline" /> {fmt(l.reminderAt)}</>}</div></td>
              <td className="p-4"><span className={l.website ? "text-slate-400" : "text-amber-300"}>{WEBSITE_LABEL[l.websiteStatus]}</span></td>
              <td className="p-4 text-slate-400">{l.whatsapp ? "WhatsApp: " + l.whatsapp : l.phone || "—"}</td>
              <td className="p-4 text-blue-300 font-semibold">{score(l)}</td>
              <td className="p-4 text-slate-400">{saved ? l.stage : "Não salvo"}</td>
              <td className="p-4 whitespace-nowrap space-x-3"><button className="text-blue-300 hover:underline" onClick={() => setSelected(bySource.get(l.sourceId) ?? l)}>Analisar</button>{!saved && <button className="text-emerald-300 hover:underline" onClick={() => saveMut.mutate(l)}>Salvar</button>}</td>
            </tr>; })}</tbody></table></div>
          {!shown.length && <div className="text-center py-16 text-slate-400"><Radar className="mx-auto mb-3 text-slate-600" size={40} />{busy ? "Consultando empresas…" : "Nenhuma oportunidade nesta seleção."}<p className="text-xs mt-2">Use a busca ou altere os filtros. Não usamos dados fictícios.</p></div>}
        </section>}
        <footer className="mt-6 text-xs text-slate-500">Dados: <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> (ODbL). Cobertura variável. Score heurístico de oportunidade, não probabilidade de compra. Contato apenas individual, após revisão humana; respeite “Sem interesse”.</footer>
      </main>
    </div>
    {selected && <Drawer key={selected.sourceId} lead={bySource.get(selected.sourceId) ?? selected} saved={bySource.has(selected.sourceId)} local={useLocal} members={members} catalog={catalogQ.data??[]} recommended={recommendedApproach(crm, selected.category)} onClose={() => setSelected(null)} onSave={l => saveMut.mutate(l)} onUpdate={updateLead} analyze={async id => { const a = await analyze({ data: { leadId: id } }); void qc.invalidateQueries({ queryKey: ["leads", ws] }); void qc.invalidateQueries({ queryKey: ["usage", ws] }); void qc.invalidateQueries({ queryKey: ["events", id] }); return a; }} />}
  </div>;
}

function Drawer({ lead, saved, local, members, catalog, recommended, onClose, onSave, onUpdate, analyze }: { lead: Lead; saved: boolean; local: boolean; members: Member[]; catalog:Catalog; recommended: Approach | null; onClose: () => void; onSave: (l: Lead) => void; onUpdate: (l: Lead, p: Partial<Lead>, detail?: string) => Promise<void>; analyze: (id: string) => Promise<Analysis> }) {
  const [note, setNote] = useState(lead.note); const [site, setSite] = useState(lead.website);
  const [analysis, setAnalysis] = useState<Analysis>(lead.analysis ?? deterministicAnalysis(lead));
  const [draft, setDraft] = useState(analysis.mensagem);
  const [approachModel, setApproachModel] = useState<Approach>(recordedApproach(lead.note) ?? recommended ?? APPROACHES[0]);
  const [commercialMessage,setCommercialMessage] = useState("");
  const [scope,setScope] = useState(""); const [price,setPrice] = useState(""); const [deadline,setDeadline] = useState("");
  const suggestion=commercialMessage.trim()?salesReply(commercialMessage):null;
  const proposal=proposalDraft({name:lead.name,scope,price,deadline}); const [msg, setMsg] = useState(""); const [aiBusy, setAiBusy] = useState(false);
  const cloudLead = saved && !local && !lead.id.startsWith("local:") && !lead.id.startsWith("new:");
  const events = useQuery({ enabled: cloudLead, queryKey: ["events", lead.id], queryFn: async () => { const { data } = await supabase.from("lead_events").select("id, detail, created_at, user_id").eq("lead_id", lead.id).order("created_at", { ascending: false }).limit(50); return data ?? []; } });
  const wa = whatsappLink(lead.whatsapp);
  const autoAllowed = Boolean(wa && autoAuthorization(lead.note,wa)!==null && !["Fechado","Sem interesse"].includes(lead.stage));
  return <div className="fixed inset-0 bg-black/60 z-50 flex justify-end" onClick={onClose}><section role="dialog" aria-modal="true" aria-label="Análise de oportunidade" onClick={e => e.stopPropagation()} className="bg-[#101d30] w-full max-w-lg h-full overflow-y-auto p-6 border-l border-slate-700">
    <button onClick={onClose} className="float-right text-slate-300">Fechar ×</button>
    <div className="text-xs text-blue-400 uppercase tracking-widest mt-8">Análise de oportunidade</div>
    <h2 className="text-2xl font-semibold mt-2">{lead.name}</h2><p className="text-sm text-slate-400 mt-2">{lead.city} · {lead.category}</p>
    <div className="bg-[#09111f] rounded-xl p-5 my-5"><div className="flex justify-between"><span>Score de oportunidade (regra)</span><strong className="text-blue-300 text-2xl">{score(lead)}/100</strong></div>
      <ul className="text-xs text-slate-400 mt-3 space-y-1">{scoreBreakdown(lead).map(p => <li key={p.label} className="flex justify-between"><span>{p.label}</span><span>+{p.points}</span></li>)}</ul>
      <p className="text-xs text-slate-500 mt-3">Heurística fixa e transparente. Não é IA nem probabilidade estatística.</p></div>
    <div className="flex gap-4 text-sm mb-4"><a href={lead.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-300 flex gap-1"><Globe size={16} /> Fonte OSM</a><a href={"https://www.google.com/search?q=" + encodeURIComponent(lead.name + " " + lead.city + " site oficial")} target="_blank" rel="noreferrer" className="text-blue-300 flex gap-1"><ExternalLink size={16} /> Conferir site</a></div>
    <a className="inline-flex gap-1 items-center text-sm text-blue-300 mb-4" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(lead.name+" "+lead.city+" Brasil")} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Conferir empresa no Google Maps</a>
    <div className="text-sm text-slate-400 space-y-1 mb-4"><p>Site: {WEBSITE_LABEL[lead.websiteStatus]}{lead.website && <> — {lead.website}</>}</p><p>Telefone publicado: {lead.phone || "Não informado"}</p><p>WhatsApp publicado: {lead.whatsapp || "Não informado (não presumimos que telefone seja WhatsApp)"}</p><p>Horário publicado: {lead.hours || "Não informado"}</p>{lead.fetchedAt && <p>Consultado em: {fmt(lead.fetchedAt)}</p>}</div>
    {!saved ? <button onClick={() => onSave(lead)} className="bg-blue-600 rounded-lg px-4 py-2 flex gap-2 items-center mb-4"><Plus size={17} /> Salvar lead no CRM</button> : <>
      <p className="text-sm text-emerald-300 flex gap-2 items-center mb-3"><CheckCircle2 size={16} /> Salvo no CRM {local ? "local" : "sincronizado"}</p>
      <label className="text-sm block mb-3">Site encontrado na revisão<input className="w-full bg-[#09111f] border border-slate-700 rounded p-2 mt-2" value={site} onChange={e => setSite(e.target.value)} onBlur={() => site !== lead.website && void onUpdate(lead, { website: site, websiteStatus: websiteStatus(site, false) }, "Site alterado")} /></label>
      <label className="text-sm block mb-3"><input type="checkbox" checked={lead.websiteStatus === "revisado"} onChange={e => void onUpdate(lead, { websiteStatus: e.target.checked ? "revisado" : websiteStatus(lead.website, false) }, e.target.checked ? "Presença digital revisada manualmente" : "Revisão manual desfeita")} /> Revisei manualmente a presença digital</label>
      <label className="text-sm block">Etapa<select className="w-full bg-[#09111f] border border-slate-700 rounded p-2 mt-2" value={lead.stage} onChange={e => void onUpdate(lead, { stage: e.target.value }, "Etapa: " + lead.stage + " → " + e.target.value)}>{STAGES.map(s => <option key={s}>{s}</option>)}</select></label>
      {!local && <div className="grid grid-cols-2 gap-3 mt-3">
        <label className="text-sm">Responsável<select className="w-full bg-[#09111f] border border-slate-700 rounded p-2 mt-2" value={lead.assignedTo ?? ""} onChange={e => void onUpdate(lead, { assignedTo: e.target.value || null }, "Responsável alterado")}><option value="">—</option>{members.map(m => <option key={m.user_id} value={m.user_id}>{m.email}</option>)}</select></label>
        <label className="text-sm">Lembrete<input type="datetime-local" className="w-full bg-[#09111f] border border-slate-700 rounded p-2 mt-2" value={lead.reminderAt ? new Date(new Date(lead.reminderAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""} onChange={e => void onUpdate(lead, { reminderAt: e.target.value ? new Date(e.target.value).toISOString() : null }, "Lembrete definido")} /></label>
      </div>}
      <label className="text-sm block mt-4">Observações<textarea maxLength={5000} className="w-full bg-[#09111f] border border-slate-700 rounded p-2 mt-2" value={note} onChange={e => setNote(e.target.value)} onBlur={() => note !== lead.note && void onUpdate(lead, { note }, "Observação atualizada")} /></label>
    </>}
    {cloudLead && wa && <div className="mt-5 rounded-xl border border-slate-700 p-4 text-sm"><div className="font-semibold">Privacidade do WhatsApp</div><p className="text-xs text-slate-400 mt-2">Conversas pessoais ficam bloqueadas por padrão. Autorize somente uma empresa que concordou com atendimento comercial automatizado. A API não garante identificação de chats arquivados; por isso números compartilhados com conversas pessoais têm automação bloqueada. Revogue também a autorização antes de arquivar um cliente.</p><label className="flex gap-2 items-start mt-3"><input type="checkbox" checked={autoAllowed} disabled={["Fechado","Sem interesse"].includes(lead.stage)} onChange={async e=>{try{const next=setAutoAuthorization(note,wa,e.target.checked);setNote(next);await onUpdate(lead,{note:next},e.target.checked?"Atendimento comercial autorizado individualmente":"Atendimento automático desativado");}catch{setMsg("Não foi possível atualizar a autorização.");}}}/> Este contato comercial autorizou atendimento automático</label></div>}
    <div className="mt-6 bg-[#09111f] rounded-xl p-4 text-sm">
      <div className="flex justify-between items-center"><span className="flex gap-2 items-center"><Sparkles size={16} /> Análise · <span className={analysis.origem === "ia" ? "text-violet-300" : "text-slate-300"}>{analysis.origem === "ia" ? "IA (" + (analysis.modelo ?? "") + ")" : "Regras (determinística)"}</span></span>
        {cloudLead && <button disabled={aiBusy} className="text-xs text-blue-300 disabled:opacity-50" onClick={async () => { setAiBusy(true); setMsg(""); try { const a = await analyze(lead.id); setAnalysis(a); setDraft(a.mensagem); } catch { setMsg("Falha na análise."); } finally { setAiBusy(false); } }}>{aiBusy ? "Analisando…" : "Gerar análise"}</button>}</div>
      {analysis.aviso && <p className="text-xs text-amber-300 mt-2">{analysis.aviso}</p>}
      <p className="text-xs text-slate-500 mt-1">Baseada só nas evidências públicas acima. Gerada em {fmt(analysis.geradoEm)}.</p>
      {([["Motivos", analysis.motivos], ["Oportunidades", analysis.oportunidades], ["Informações faltantes", analysis.faltantes]] as const).map(([t, items]) => <div key={t} className="mt-3"><div className="text-xs text-slate-400">{t}</div><ul className="list-disc pl-5">{items.map(i => <li key={i}>{i}</li>)}</ul></div>)}
      {!cloudLead && <p className="text-xs text-slate-500 mt-3">Salve no CRM sincronizado para gerar e guardar a análise.</p>}
    </div>
    {saved && <div className="mt-5 rounded-xl border border-slate-700 p-4 text-sm space-y-3"><h3 className="font-semibold">Atendimento comercial assistido</h3><p className="text-xs text-slate-400">Cole somente a mensagem comercial que você escolheu. O texto fica nesta tela, não é enviado à IA externa nem salvo automaticamente. Não cole conversas pessoais.</p><textarea aria-label="Mensagem comercial recebida" maxLength={4000} rows={3} className={input} value={commercialMessage} onChange={e=>setCommercialMessage(e.target.value)} placeholder="Mensagem recebida do cliente"/>
    {suggestion && <div className="space-y-2"><p className="text-blue-300">Etapa sugerida: {suggestion.next}</p><p>{suggestion.intent==="optout"?"Não responda; registre a recusa.":suggestion.reply}</p>{suggestion.intent!=="optout"&&canContact(lead.stage)&&<button className="text-blue-300" onClick={()=>setDraft(suggestion.reply)}>Usar resposta no rascunho</button>}{(suggestion.intent==="optout"||canContact(lead.stage))&&<button className="block text-blue-300" onClick={async()=>{try{const patch:Partial<Lead>={stage:suggestion.next};if(suggestion.intent==="optout"){patch.note=setAutoAuthorization(note,wa??"",false);setNote(patch.note);setDraft("");}await onUpdate(lead,patch,"Etapa confirmada pela equipe após resposta comercial");setCommercialMessage("");setMsg("Etapa registrada.");}catch{setMsg("Não foi possível registrar a etapa.");}}}>Confirmar etapa sugerida</button>}</div>}
    {lead.stage==="Sem interesse"&&<label className="block">Motivo de perda<select className={input} value={LOSS_REASONS.find(x=>note.split("\n").includes("Motivo de perda: "+x))??""} onChange={async e=>{try{const n=recordLossReason(note,e.target.value);if(n.length>5000)throw Error();setNote(n);await onUpdate(lead,{note:n},"Motivo de perda registrado");}catch{setMsg("Falha ao salvar motivo.");}}}><option value="">Não informado</option>{LOSS_REASONS.map(x=><option key={x}>{x}</option>)}</select></label>}
    {canContact(lead.stage)&&<details><summary className="cursor-pointer text-blue-300">Preparar proposta comercial</summary>{catalog.length>0&&<label className="block mt-3">Pacote aprovado pela equipe<select className={input} defaultValue="" onChange={e=>{if(!e.target.value)return;const p=catalog[Number(e.target.value)];if(p){const q=packageQuote(p);setScope(q.scope);setPrice(q.price);setDeadline(q.deadline);}}}><option value="">Selecionar pacote</option>{catalog.map((p,i)=><option key={i} value={i}>{p.name} · {formatPrice(p.priceCents)}</option>)}</select></label>}{([["Escopo",scope,setScope],["Investimento",price,setPrice],["Prazo",deadline,setDeadline]] as const).map(([label,value,set])=><label className="block mt-2" key={label}>{label}<input className={input} value={value} onChange={e=>set(e.target.value)}/></label>)}<button disabled={!proposal} className="mt-3 text-blue-300 disabled:opacity-50" onClick={()=>setDraft(proposal)}>Usar proposta no rascunho</button></details>}
    </div>}
    <div className="mt-4 text-sm">Rascunho de mensagem (revise antes de enviar)</div>{recommended&&<p className="text-xs text-blue-300 mt-2">Modelo sugerido pelo histórico: {recommended}. Resultados passados não garantem novas vendas.</p>}
    <div className="flex flex-wrap gap-2 mt-2"><select aria-label="Modelo de abordagem" value={approachModel} onChange={e=>setApproachModel(e.target.value as Approach)} className={small}>{APPROACHES.map(a=><option key={a}>{a}</option>)}</select><button className="text-xs text-blue-300" onClick={()=>setDraft(approachDraft(lead.name,approachModel))}>Usar modelo</button>{saved&&canContact(lead.stage)&&<button className="text-xs text-blue-300" onClick={async()=>{const n=[...note.split("\n").filter(line=>!line.startsWith("Abordagem registrada: ")), "Abordagem registrada: "+approachModel].join("\n").trim();if(n.length>5000){setMsg("Observações excedem o limite de 5000 caracteres.");return;}setNote(n);await onUpdate(lead,{note:n},"Modelo de abordagem registrado: "+approachModel);}}>Registrar modelo utilizado</button>}</div>
    <textarea className="w-full bg-[#09111f] border border-slate-700 rounded p-3 mt-2 text-sm min-h-32" value={draft} onChange={e => setDraft(e.target.value)} />
    {canContact(lead.stage) ? <div className="flex flex-wrap gap-2 mt-3">
      <button className="border border-slate-700 rounded-lg px-3 py-2" onClick={async () => { try { await navigator.clipboard.writeText(draft); setMsg("Mensagem copiada."); } catch { setMsg("Não foi possível copiar."); } }}>Copiar mensagem</button>
      {wa && <a className="border border-emerald-500 text-emerald-300 rounded-lg px-4 py-2" href={"https://wa.me/" + wa + "?text=" + encodeURIComponent(draft)} target="_blank" rel="noreferrer">Abrir WhatsApp publicado</a>}
    </div> : <p className="text-xs text-amber-300 mt-3">Negociação encerrada: contato desativado.</p>}
    <p role="status" className="text-xs text-blue-300 mt-2">{msg}</p>
    {cloudLead && <div className="mt-6"><div className="text-sm mb-2">Histórico</div><ul className="text-xs text-slate-400 space-y-1">{(events.data ?? []).map(ev => <li key={ev.id}>{fmt(ev.created_at)} · {members.find(m => m.user_id === ev.user_id)?.email ?? "membro"} · {ev.detail}</li>)}</ul></div>}
  </section></div>;
}

function SalesPanel({crm, metrics, insights, workspaceId}: {crm: Lead[]; metrics: ReturnType<typeof salesMetrics>; insights: ReturnType<typeof segmentInsights>; workspaceId: string | null}) {
  const checkStatus = useServerFn(getWhatsAppStatus);
  const waStatus = useQuery({queryKey:["wa-status",workspaceId],enabled:!!workspaceId,queryFn:()=>checkStatus({data:{workspaceId:workspaceId!}})});
  const [incoming,setIncoming] = useState("");
  const [company,setCompany] = useState("");
  const [scope,setScope] = useState("");
  const [price,setPrice] = useState("");
  const [deadline,setDeadline] = useState("");
  const [approach,setApproach] = useState<Approach>(APPROACHES[0]);
  const reply = incoming.trim() ? salesReply(incoming) : null;
  const proposal = proposalDraft({name: company,scope,price,deadline});
  const comparisons = approachInsights(crm.flatMap(l => {
    const match = recordedApproach(l.note);
    return match && (l.stage === "Fechado" || l.stage === "Sem interesse") ? [{approach:match,outcome:l.stage as "Fechado"|"Sem interesse"}] : [];
  }));
  return <section className="space-y-5">
    <LocalQwenPanel />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[["Vendas fechadas",metrics.won],["Sem interesse",metrics.lost],["Em aberto",metrics.pending],["Conversão concluída",metrics.rate===null?"—":(metrics.rate*100).toFixed(1)+"%"]].map(([label,value])=><div key={label} className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><p className="text-xs text-slate-400">{label}</p><p className="text-3xl font-semibold mt-3">{value}</p></div>)}</div>
    <p className="text-xs text-slate-400">Resultados calculados a partir das etapas registradas no CRM; conversão = fechados / (fechados + sem interesse). Leads sem resposta continuam em aberto.</p>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold mb-4">Aprendizado por segmento</h2><p className="text-xs text-slate-400 mb-4">Ranking baseado em desfechos registrados, com suavização estatística e mínimo de 10 desfechos para recomendar um segmento. Não representa probabilidade de venda individual.</p>{insights.map(i=><div key={i.category} className="flex flex-wrap justify-between gap-2 border-t border-slate-800 py-3 text-sm"><span>{i.category}</span><span>{i.won} ganhos · {i.lost} perdidos · {i.pending} em aberto</span><span className="text-slate-400">{i.enough?"Conversão observada: "+((i.rate??0)*100).toFixed(1)+"%":"Amostra insuficiente"}</span></div>)}{!insights.length&&<p className="text-sm text-slate-400">Registre vendas e recusas no CRM para comparar nichos.</p>}</div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold mb-3">Aprendizado de abordagens</h2><p className="text-xs text-slate-400 mb-3">Registre nas observações do lead uma linha exata com “Abordagem registrada: ” seguida do nome do modelo usado. A comparação usa somente negociações concluídas, não retreina a IA.</p>{comparisons.map(i=><div key={i.approach} className="flex flex-wrap justify-between gap-2 border-t border-slate-800 py-3 text-sm"><span>{i.approach}</span><span>{i.wins} ganhos · {i.losses} perdidos</span><span className="text-slate-400">{i.enough?"Conversão observada: "+(100*i.wins/i.total).toFixed(1)+"%":"Amostra insuficiente"}</span></div>)}<label className="block text-sm mt-3">Empresa<input className={input} value={company} onChange={e=>setCompany(e.target.value)}/></label><label className="block text-sm mt-3">Modelo<select className={input} value={approach} onChange={e=>setApproach(e.target.value as Approach)}>{APPROACHES.map(a=><option key={a}>{a}</option>)}</select></label>{company.trim()&&<p className="bg-[#09111f] rounded-lg p-3 mt-3 text-sm">{approachDraft(company,approach)}</p>}</div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold mb-3">Por que perdemos negócios?</h2>{lossInsights(crm).map(x=><div className="flex justify-between border-t border-slate-800 py-2 text-sm" key={x.reason}><span>{x.reason}</span><span>{x.count}</span></div>)}<p className="text-xs text-slate-400 mt-3">Somente motivos confirmados e registrados pela equipe. Ausência de resposta não é perda.</p></div><div className="grid lg:grid-cols-2 gap-5"><div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold mb-3">Assistente de atendimento</h2><p className="text-xs text-slate-400">Simulador por regras, para respostas a clientes que iniciaram ou autorizaram contato. WhatsApp ainda não conectado.</p><textarea className={input} rows={4} placeholder="Cole a mensagem recebida do cliente" value={incoming} onChange={e=>setIncoming(e.target.value)}/>{reply&&<div className="mt-3 space-y-2 text-sm"><p className="text-blue-300">Etapa sugerida: {reply.next}</p><p>{reply.intent==="optout"?"Não enviar mensagens. Registrar recusa no CRM.":reply.reply}</p></div>}</div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold mb-3">Proposta para revisão</h2><p className="text-xs text-slate-400">Valores e prazos são definidos pela equipe. Nenhum contrato é aprovado automaticamente.</p>{([[ "Escopo",scope,setScope],["Investimento",price,setPrice],["Prazo",deadline,setDeadline]] as const).map(([label,value,set])=><label key={label} className="text-sm block mt-3">{label}<input value={value} onChange={e=>set(e.target.value)} className={input}/></label>)}{proposal&&<textarea readOnly rows={7} className={input} value={proposal}/>}</div></div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5"><h2 className="font-semibold">WhatsApp Business · diagnóstico</h2><p className="text-sm text-slate-400 mt-2">{waStatus.isLoading?"Consultando configuração…":waStatus.isError?"Não foi possível conferir a configuração.":waStatus.data?.automatic?"Envio habilitado na configuração; entrega ainda exige teste.":"Envio automático bloqueado."}</p><div className="mt-4 space-y-2 text-sm">{([["Webhook configurado",waStatus.data?.receiver],["Credenciais de envio configuradas",waStatus.data?.sender],["Número exclusivamente comercial",waStatus.data?.dedicated],["Respostas automáticas habilitadas",waStatus.data?.automatic]] as const).map(([label,value])=><div key={label} className="flex justify-between gap-3"><span>{label}</span><span className={value?"text-emerald-300":"text-slate-400"}>{value?"Sim":"Não confirmado"}</span></div>)}</div><p className="text-xs text-amber-200 mt-4">Número compartilhado com conversas pessoais: processamento automático bloqueado. A API não garante identificação de conversas arquivadas. Para ativar, use número exclusivamente comercial e autorização individual de clientes.</p><button disabled={!workspaceId||waStatus.isFetching} onClick={()=>void waStatus.refetch()} className="mt-3 border border-slate-700 rounded-lg px-3 py-2 text-sm">Verificar configuração</button></div>
  </section>;
}

function AgentPanel({workspaceId,isOwner,existing,onReview}:{workspaceId:string|null;isOwner:boolean;existing:Set<string>;onReview:(company:Company)=>void}){
  const statusFn=useServerFn(getAgentStatus), configure=useServerFn(configureAgent), run=useServerFn(runAgentNow);
  const q=useQuery({queryKey:["agent",workspaceId],enabled:!!workspaceId,queryFn:()=>statusFn({data:{workspaceId:workspaceId!}}),refetchOnWindowFocus:true});
  const queueFn=useServerFn(getPreparedQueue);
  const queue=useQuery({queryKey:["prepared-queue",workspaceId],enabled:!!workspaceId,queryFn:()=>queueFn({data:{workspaceId:workspaceId!}}),refetchOnWindowFocus:true});
  const [token,setToken]=useState(""); const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
  const report=q.data?.report;
  const pending=report?.companies.filter(c=>!existing.has(c.sourceId))??[];
  async function command(action:"enable"|"disable"|"run"){
    if(!workspaceId||busy||!isOwner)return;
    setBusy(true);setMessage("");setToken("");
    try{
      if(action==="run"){const result=await run({data:{workspaceId}});setMessage(result.state==="already_run"?"A pesquisa de hoje já foi reservada. Confira o relatório.":result.state==="failed"?"A fonte falhou; confira o relatório.":"Pesquisa registrada.");}
      else{const result=await configure({data:{workspaceId,enabled:action==="enable"}});setToken(result.token??"");setMessage(action==="enable"?"Credencial criada. O agendamento ainda depende da configuração do GitHub.":"Credencial revogada; chamadas externas bloqueadas.");}
      await q.refetch(); await queue.refetch();
    }catch{setMessage("Não foi possível concluir. Confira a conexão e permissões.");}finally{setBusy(false);}
  }
  return <section className="space-y-5">
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5 space-y-3">
      <h2 className="font-semibold">Pesquisa automática em nuvem</h2>
      <p className="text-sm text-slate-400">Uma consulta diária em rotação de cidades e segmentos, até 20 oportunidades sem site informado na fonte, para revisão humana. Não envia mensagens nem contrata serviços. O agendamento externo exige configuração e uma URL estável.</p>
      <p className="text-sm">Credencial: {q.isLoading?"Consultando…":q.isError?"Não foi possível verificar":q.data?.enabled?"Criada (agendamento não confirmado)":"Desativada"}</p>
      {isOwner&&<div className="flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void command("run")} className="bg-blue-600 rounded-lg px-3 py-2 text-sm disabled:opacity-50">Pesquisar hoje</button><button disabled={busy} onClick={()=>void command("enable")} className="border border-slate-700 rounded-lg px-3 py-2 text-sm disabled:opacity-50">{q.data?.enabled?"Gerar nova credencial (revoga anterior)":"Gerar credencial de agendamento"}</button><button disabled={busy||!q.data?.enabled} onClick={()=>void command("disable")} className="border border-slate-700 rounded-lg px-3 py-2 text-sm disabled:opacity-50">Desativar agendamento</button></div>}
      {token&&<div className="border border-amber-500/50 p-3 rounded-lg space-y-2"><p className="text-sm text-amber-200">Copie a credencial uma única vez para o segredo VORZELI_AGENT_TOKEN em GitHub Actions. Não compartilhe no chat nem registre no código.</p><input readOnly aria-label="Credencial de agendamento" className={input} value={token}/><button className="text-blue-300 text-sm" onClick={async()=>{try{await navigator.clipboard.writeText(token);setToken("");setMessage("Credencial copiada. Configure o segredo no GitHub.");}catch{setMessage("Copie manualmente.");}}}>Copiar e ocultar</button></div>}
      {isOwner&&workspaceId&&<details className="text-sm"><summary className="cursor-pointer text-blue-300">Configurar GitHub Actions</summary><p className="mt-2 text-slate-400">Em Settings → Secrets and variables → Actions, crie o segredo indicado acima e as variáveis VORZELI_AGENT_WORKSPACE (valor abaixo), VORZELI_AGENT_URL (URL HTTPS estável do site seguida de /api/agent/research) e VORZELI_AGENT_ENABLED = true. Só habilite se a conta estiver dentro da cota gratuita; configure limite de gastos no GitHub. Depois execute o workflow Pesquisa diária manualmente para validar.</p><input readOnly aria-label="ID do workspace" className={input} value={workspaceId}/><a className="text-blue-300 inline-block mt-2" target="_blank" rel="noreferrer" href="https://github.com/heitormoreira394-lang/vorzeli-top-one/settings/secrets/actions">Abrir configurações do GitHub</a></details>}
      <p role="status" className="text-sm text-blue-300">{message}</p>
    </div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5">
      <h2 className="font-semibold mb-3">Último relatório</h2>
      {report?.attempted?.length ? <p className="text-xs text-slate-400 mb-2">Consultas: {report.attempted.join(" / ")}</p>:null}
      {report?.commercial&&<p className="text-sm text-slate-300 mb-3">Resumo na execução: {report.commercial.won} vendas · {report.commercial.lost} recusas · {report.commercial.pending} em aberto · {report.commercial.queue} na fila.</p>}
      {!report?<p className="text-sm text-slate-400">Nenhum relatório registrado.</p>:<><p className="text-sm">{report.day} · {report.city} – {report.uf} · {report.category} · {report.status==="ok"?"Concluído":report.status==="partial"?"Parcial":"Falhou"}</p><p className="text-xs text-slate-400 mt-2">{report.found} na fonte · {pending.length} para revisar · {report.source||"Sem fonte"} · {fmt(report.fetchedAt)}</p>{report.warning&&<p className="text-sm text-amber-300 mt-2">{report.warning}</p>}
      {pending.map(c=><div key={c.sourceId} className="border-t border-slate-800 py-3 mt-2 flex gap-3 justify-between"><div><p className="font-medium text-sm">{c.name}</p><p className="text-xs text-slate-400">Site não informado na fonte · conferir manualmente</p></div><button onClick={()=>onReview(c)} className="text-blue-300 text-sm">Revisar</button></div>)}</>}
    </div>
    <div className="bg-[#101d30] border border-slate-800 rounded-xl p-5 space-y-3">
      <h2 className="font-semibold">Fila comercial acumulada</h2>
      <p className="text-xs text-slate-400">Até 120 oportunidades dos últimos 14 dias. Rascunhos por regras, atualizados com resultados do CRM. Não significa que uma empresa não tenha site nem que autorizou contato.</p>
      <button className="text-blue-300 text-sm" disabled={queue.isFetching} onClick={()=>void queue.refetch()}>Atualizar fila</button>
      {queue.isError?<p role="alert" className="text-amber-300 text-sm">Não foi possível consultar a fila.</p>:queue.isLoading?<p className="text-sm">Carregando…</p>:<><p className="text-sm">{queue.data?.summary.queue??0} oportunidades a revisar · {queue.data?.summary.won??0} vendas · {queue.data?.summary.lost??0} recusas registradas.</p>
      {queue.data?.items.filter(x=>!existing.has(x.company.sourceId)).map(x=><details key={x.company.sourceId} className="border-t border-slate-800 pt-3"><summary className="cursor-pointer text-sm">{x.company.name} · {x.score} pontos · {x.day}</summary><p className="text-xs text-slate-400 mt-2">{x.company.city} · {x.company.category} · {x.approach} · origem: regras. Dados de {fmt(x.fetchedAt)}.</p><textarea className={input} rows={4} readOnly value={x.draft}/><button className="text-sm text-blue-300 mr-4" onClick={()=>onReview(x.company)}>Revisar empresa</button><button className="text-sm text-blue-300" onClick={async()=>{try{await navigator.clipboard.writeText(x.draft);setMessage("Rascunho copiado para revisão.");}catch{setMessage("Copie o texto manualmente.");}}}>Copiar rascunho</button></details>)}</>}
    </div>
  </section>;
}

function CatalogPanel({workspaceId,isOwner,catalog,onSaved}:{workspaceId:string|null;isOwner:boolean;catalog:Catalog|undefined;onSaved:()=>void}){
  const save=useServerFn(saveCatalog);
  const [rows,setRows]=useState<Catalog>([]);
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function commit(){
    if(!workspaceId||!isOwner||busy)return;
    const v=catalogSchema.safeParse(rows);
    if(!v.success){setMessage("Preencha nome, escopo, valores positivos, preço mínimo não superior ao anunciado e prazo válido em todos os pacotes.");return;}
    setBusy(true);setMessage("");
    try{await save({data:{workspaceId,packages:v.data}});setEditing(false);setMessage("Catálogo salvo.");onSaved();}catch{setMessage("Não foi possível salvar o catálogo.");}finally{setBusy(false);}
  }
  return <section className="bg-[#101d30] border border-slate-800 rounded-xl p-5 mb-5 space-y-3">
    <h2 className="font-semibold">Pacotes e preços da Vorzeli</h2>
    <p className="text-sm text-slate-400">Valores são definidos pela equipe; propostas continuam exigindo aprovação humana. Nenhuma cobrança ou contratação automática.</p>
    {!editing&&<>{catalog===undefined?<p className="text-sm text-slate-400">Catálogo ainda não carregado.</p>:catalog.length===0?<p className="text-sm text-slate-400">Nenhum pacote aprovado. Cadastre seus preços reais.</p>:catalog.map((p,i)=><div className="border-t border-slate-700 pt-3" key={i}><p className="font-medium">{p.name} · {formatPrice(p.priceCents)}</p><p className="text-xs text-slate-400">{p.scope} · {p.days} dias · mínimo interno: {formatPrice(p.minimumCents)}</p></div>)}{isOwner&&catalog!==undefined&&<button className="text-blue-300 text-sm" onClick={()=>{setRows(catalog.map(p=>({...p})));setEditing(true);setMessage("");}}>Editar catálogo</button>}</>}
    {editing&&<><fieldset disabled={busy} className="space-y-3">{rows.map((p,i)=><div key={i} className="border border-slate-700 rounded-lg p-3"><label className="block text-sm">Pacote<input className={input} value={p.name} maxLength={80} onChange={e=>setRows(old=>old.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/></label><label className="block text-sm mt-2">Escopo<textarea className={input} maxLength={500} value={p.scope} onChange={e=>setRows(old=>old.map((x,j)=>j===i?{...x,scope:e.target.value}:x))}/></label>{([["Preço (R$)","priceCents",100],["Preço mínimo interno (R$)","minimumCents",100],["Prazo (dias)","days",1]] as const).map(([label,key,factor])=><label key={key} className="block text-sm mt-2">{label}<input className={input} type="number" min="0" step={factor===100?"0.01":"1"} value={p[key]/factor} onChange={e=>setRows(old=>old.map((x,j)=>j===i?{...x,[key]:Math.round(Number(e.target.value)*factor)}:x))}/></label>)}<button className="text-red-300 text-sm mt-3" onClick={()=>setRows(old=>old.filter((_,j)=>j!==i))}>Remover pacote</button></div>)}<button disabled={rows.length>=12} className="text-blue-300 text-sm" onClick={()=>setRows(old=>[...old,{name:"",scope:"",priceCents:0,minimumCents:0,days:7}])}>+ Adicionar pacote</button></fieldset><div className="flex gap-3"><button disabled={busy} className="bg-blue-600 rounded px-3 py-2 text-sm" onClick={()=>void commit()}>Salvar catálogo</button><button disabled={busy} className="text-sm" onClick={()=>setEditing(false)}>Cancelar</button></div></>}
    <p role="status" className="text-sm text-blue-300">{message}</p>
  </section>;
}
function AlertsPanel({crm,onReview}:{crm:Lead[];onReview:(l:Lead)=>void}){
  const {due,proposals}=pendingAlerts(crm);
  const unique=[...new Map([...due,...proposals].map(l=>[l.id,l])).values()];
  return <section className="bg-[#101d30] border border-slate-800 rounded-xl p-5 mb-5"><h2 className="font-semibold">Alertas da equipe</h2><p className="text-sm text-slate-400 mt-2">{due.length} lembretes vencidos · {proposals.length} propostas para acompanhar.</p>{unique.slice(0,20).map(l=><div key={l.id} className="flex justify-between border-t border-slate-800 py-2 mt-2 text-sm"><span>{l.name} · {l.stage}</span><button className="text-blue-300" onClick={()=>onReview(l)}>Revisar</button></div>)}{!unique.length&&<p className="text-xs text-slate-400 mt-2">Nenhuma ação pendente registrada. Alertas internos, sem notificações externas.</p>}</section>;
}

function LocalQwenPanel(){
  const [category,setCategory]=useState("Clínicas");
  const [status,setStatus]=useState("");
  const [draft,setDraft]=useState("");
  const [origin,setOrigin]=useState<"qwen"|"regra"|null>(null);
  const [busy,setBusy]=useState(false);
  const worker=useRef<Worker|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const selected=useRef(category);
  function stop(){
    worker.current?.terminate();worker.current=null;
    if(timer.current!==null)clearTimeout(timer.current);timer.current=null;
  }
  useEffect(()=>()=>{worker.current?.terminate();if(timer.current!==null)clearTimeout(timer.current);},[]);
  function fallback(reason:string){
    stop();setBusy(false);setOrigin("regra");
    setDraft("Olá! Somos da Vorzeli Digital e desenvolvemos sites para empresas de "+selected.current.toLowerCase()+". Podemos entender quais informações você gostaria de apresentar aos seus clientes no site?");
    setStatus(reason+" Foi usado o assistente por regras.");
  }
  function generate(){
    const safe=qwenCategory(category);
    if(!safe||busy)return;
    selected.current=safe;setBusy(true);setDraft("");setOrigin(null);
    setStatus("Preparando modelo local…");
    try{
      if(!worker.current){
        worker.current=new Worker("/qwen-worker.js",{type:"module"});
        worker.current.onmessage=({data})=>{
          if(data?.type==="progress"&&typeof data.percent==="number")setStatus("Baixando arquivos do modelo: "+Math.max(0,Math.min(100,data.percent))+"% do arquivo atual.");
          else if(data?.type==="generating")setStatus("Gerando rascunho no navegador…");
          else if(data?.type==="error")fallback("Modelo local indisponível.");
          else if(data?.type==="result"){
            const checked=validateQwenDraft(data.text);
            if(!checked){fallback("O rascunho da IA não passou nas verificações básicas.");return;}
            if(timer.current!==null)clearTimeout(timer.current);timer.current=null;
            setDraft(checked);setOrigin("qwen");setBusy(false);setStatus("Rascunho gerado localmente. Revise antes de usar.");
          }
        };
        worker.current.onerror=()=>fallback("Não foi possível iniciar o modelo.");
      }
      timer.current=setTimeout(()=>fallback("Tempo máximo do modelo atingido."),180000);
      worker.current.postMessage({category:safe});
    }catch{fallback("Seu navegador não conseguiu iniciar o modelo.");}
  }
  return <section className="bg-[#101d30] border border-slate-800 rounded-xl p-5 space-y-3">
    <h2 className="font-semibold">IA local · Qwen experimental</h2>
    <p className="text-sm text-slate-400">Gera rascunhos comerciais para clientes que solicitaram informações, sem chave de API. O primeiro uso baixa cerca de 512 MB de pesos, além do motor de execução. Pode ser lento em computadores modestos. A execução é local, exige a página aberta e não recebe nomes, contatos, mensagens pessoais ou dados do CRM. Os downloads usam servidores externos; não enviamos prompts de clientes a uma API.</p>
    <label className="block text-sm">Segmento<select className={input} value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>{Object.keys(CATEGORIES).map(c=><option key={c}>{c}</option>)}</select></label>
    <div className="flex flex-wrap gap-2"><button disabled={busy} className="bg-blue-600 rounded-lg px-3 py-2 text-sm disabled:opacity-50" onClick={generate}>Carregar Qwen e gerar rascunho</button>{busy&&<button className="border border-slate-700 rounded-lg px-3 py-2 text-sm" onClick={()=>fallback("Geração cancelada.")}>Cancelar</button>}</div>
    <p role="status" className="text-sm text-slate-400">{status}</p>
    {draft&&<><p className="text-xs text-blue-300">Origem: {origin==="qwen"?"Qwen2.5-0.5B local":"Regras comerciais"}. Verifique conteúdo e consentimento antes de enviar.</p><textarea className={input} rows={4} readOnly value={draft}/><button className="text-sm text-blue-300" onClick={async()=>{try{await navigator.clipboard.writeText(draft);setStatus("Rascunho copiado para revisão.");}catch{setStatus("Selecione e copie o texto manualmente.");}}}>Copiar rascunho</button></>}
  </section>;
}

function InquiryPanel({workspaceId,isOwner}:{workspaceId:string|null;isOwner:boolean}){
  const read=useServerFn(getInquiries),config=useServerFn(configureInquiry),change=useServerFn(changeInquiry);
  const q=useQuery({queryKey:["inquiries",workspaceId],enabled:!!workspaceId,queryFn:()=>read({data:{workspaceId:workspaceId!}}),refetchOnWindowFocus:true});
  const [busy,setBusy]=useState(false),[msg,setMsg]=useState("");
  const url=workspaceId?"https://vorzeli-website-prospect-finder.lovable.app/atendimento/"+workspaceId:"";
  async function toggle(enabled:boolean){
    if(!workspaceId||!isOwner||busy)return;setBusy(true);setMsg("");
    try{await config({data:{workspaceId,enabled}});await q.refetch();setMsg(enabled?"Canal habilitado na configuração. Teste o link publicado antes de divulgar.":"Canal desativado.");}catch{setMsg("Falha ao alterar configuração.");}finally{setBusy(false);}
  }
  async function update(key:string,status:"Em atendimento"|"Concluído"|"Excluir"){
    if(!workspaceId||busy)return;
    if(status==="Excluir"&&!window.confirm("Excluir definitivamente esta solicitação?"))return;
    setBusy(true);setMsg("");try{await change({data:{workspaceId,key,status}});await q.refetch();}catch{setMsg("Falha ao atualizar solicitação.");}finally{setBusy(false);}
  }
  return <section className="bg-[#101d30] border border-slate-800 rounded-xl p-5 mb-5 space-y-3">
    <h2 className="font-semibold">Atendimento pelo site · caixa de solicitações</h2>
    <p className="text-sm text-slate-400">O assistente por regras responde sobre serviços e recebe pedidos voluntários de proposta, mesmo com o computador desligado. A equipe confirma preços e contratos. Não acessa WhatsApp, não envia e-mails automaticamente.</p>
    {q.isError?<p role="alert" className="text-amber-300 text-sm">Falha ao consultar atendimento.</p>:q.isLoading?<p className="text-sm">Consultando…</p>:<><p className="text-sm">Canal: {q.data?.enabled?"Habilitado na configuração":"Desativado"}</p>{isOwner&&workspaceId&&q.data&&<button disabled={busy} className="border border-slate-700 rounded-lg px-3 py-2 text-sm" onClick={()=>void toggle(!q.data.enabled)}>{q.data.enabled?"Desativar canal":"Habilitar atendimento público"}</button>}
    {q.data?.enabled&&<a href={url} target="_blank" rel="noreferrer" className="block text-blue-300 text-sm break-all">{url}</a>}
    <p className="text-sm">{q.data?.items.filter(i=>i.status==="Novo").length??0} solicitações novas · últimos 14 dias.</p>
    <button disabled={q.isFetching} className="text-blue-300 text-sm" onClick={()=>void q.refetch()}>Atualizar caixa</button>
    {q.data?.items.map(i=><div key={i.key} className="border-t border-slate-800 pt-3 text-sm space-y-1"><p className="font-medium">{i.company} · {i.service}</p><p className="text-slate-300 break-all">{i.email}</p><p className="text-xs text-slate-400">{i.status} · {fmt(i.receivedAt)} · contato autorizado pelo formulário (e-mail não verificado)</p><div className="flex gap-3 flex-wrap"><button disabled={busy} className="text-blue-300" onClick={()=>void update(i.key,"Em atendimento")}>Em atendimento</button><button disabled={busy} className="text-blue-300" onClick={()=>void update(i.key,"Concluído")}>Concluir</button><button disabled={busy} className="text-red-300" onClick={()=>void update(i.key,"Excluir")}>Excluir</button></div></div>)}</>}
    <p role="status" className="text-sm text-blue-300">{msg}</p>
  </section>;
}
