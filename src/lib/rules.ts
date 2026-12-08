import { z } from "zod";

export const STAGES = ["Novo", "Em contato", "Interessado", "Proposta", "Fechado", "Sem interesse"] as const;
export type Stage = (typeof STAGES)[number];
export type WebsiteStatus = "informado" | "nao_informado" | "revisado";

export const CATEGORIES: Record<string, string> = {
  Restaurantes: '["amenity"~"^(restaurant|fast_food|cafe)$"]',
  "Clínicas": '["amenity"~"^(clinic|dentist|doctors|veterinary)$"]',
  Lojas: '["shop"~"^(clothes|shoes|beauty|furniture|jewelry|florist)$"]',
  "Barbearias e salões": '["shop"~"^(hairdresser|beauty)$"]',
  Academias: '["leisure"="fitness_centre"]',
  "Imobiliárias": '["office"="estate_agent"]',
  Hospedagem: '["tourism"~"^(hotel|guest_house|chalet)$"]',
};
export const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

export const searchInput = z.object({
  workspaceId: z.string().uuid(),
  city: z.string().trim().regex(/^[\p{L}\p{M} .'-]{2,80}$/u, "Cidade inválida"),
  uf: z.string().refine((u) => UFS.includes(u), "UF inválida"),
  category: z.string().refine((c) => Object.hasOwn(CATEGORIES, c), "Segmento inválido"),
});
export type SearchInput = z.infer<typeof searchInput>;

export type Company = {
  sourceId: string; sourceUrl: string; name: string; city: string; category: string;
  website: string; phone: string; whatsapp: string; hours: string;
};

export const MAX_RESULTS = 200;
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const SEARCH_LIMIT_PER_MINUTE = 5;
export const SEARCH_LIMIT_PER_DAY = 150;
export const AI_LIMIT_PER_MONTH = 60;

export function cacheKey(i: Pick<SearchInput, "city" | "uf" | "category">) {
  return [i.uf, i.city.trim().toLocaleLowerCase("pt-BR"), i.category].join("|");
}

export function overpassQuery(i: Pick<SearchInput, "city" | "uf" | "category">) {
  const filter = CATEGORIES[i.category];
  if (!Object.hasOwn(CATEGORIES, i.category) || !filter) throw new Error("Segmento inválido");
  return `[out:json][timeout:20];area["ISO3166-2"="BR-${i.uf}"]->.state;rel(area.state)["boundary"="administrative"]["admin_level"="8"]["name"=${JSON.stringify(i.city.trim())}];map_to_area->.city;nwr${filter}["name"](area.city);out tags ${MAX_RESULTS};`;
}

type OsmElement = { type: string; id: number; tags?: Record<string, string> };
/** Maps OSM elements to companies. WhatsApp only from explicit whatsapp tags; never inferred from phone. */
export function parseElements(elements: OsmElement[], i: Pick<SearchInput, "city" | "uf" | "category">): Company[] {
  const out = new Map<string, Company>();
  for (const e of elements.slice(0, MAX_RESULTS)) {
    if (!["node", "way", "relation"].includes(e.type) || !Number.isInteger(e.id)) continue;
    const t = e.tags ?? {};
    const tag = (k: string) => typeof t[k] === "string" ? t[k].trim().slice(0, 1000) : "";
    const name = tag("name").slice(0, 300);
    if (!name || /^(government|public)$/i.test(tag("operator:type")) || /^(unidade (b[aá]sica|de sa[uú]de)|ubs\b|upa\b|posto de sa[uú]de\b)/i.test(name)) continue;
    const sourceId = `${e.type}/${e.id}`;
    out.set(sourceId, {
      sourceId, sourceUrl: `https://www.openstreetmap.org/${sourceId}`, name,
      city: `${i.city.trim()} – ${i.uf}`, category: i.category,
      website: tag("website") || tag("contact:website") || tag("url"),
      phone: tag("contact:phone") || tag("phone"),
      whatsapp: tag("contact:whatsapp") || tag("whatsapp"),
      hours: tag("opening_hours"),
    });
  }
  return [...out.values()];
}

export function websiteStatus(website: string, reviewed: boolean): WebsiteStatus {
  if (reviewed) return "revisado";
  return website.trim() ? "informado" : "nao_informado";
}
export const WEBSITE_LABEL: Record<WebsiteStatus, string> = {
  informado: "Site informado",
  nao_informado: "Não informado na fonte",
  revisado: "Revisado manualmente",
};

type Scorable = { website: string; websiteStatus: WebsiteStatus; phone: string; whatsapp: string; hours: string; category: string; stage: string };
export type ScorePart = { label: string; points: number };
/** Transparent heuristic opportunity score (0–100). Not a probability. */
export function scoreBreakdown(l: Scorable): ScorePart[] {
  if (l.stage === "Sem interesse" || l.stage === "Fechado") return [{ label: `Etapa "${l.stage}"`, points: 0 }];
  const parts: ScorePart[] = [];
  if (!l.website.trim()) parts.push(l.websiteStatus === "revisado" ? { label: "Sem site (revisado manualmente)", points: 55 } : { label: "Site não informado na fonte", points: 30 });
  if (l.phone || l.whatsapp) parts.push({ label: "Contato publicado", points: 20 });
  if (l.hours) parts.push({ label: "Horário publicado (empresa ativa)", points: 10 });
  parts.push(["Clínicas", "Imobiliárias", "Hospedagem"].includes(l.category) ? { label: "Segmento com alto valor de site", points: 15 } : { label: "Segmento", points: 5 });
  return parts;
}
export const score = (l: Scorable) => Math.min(100, scoreBreakdown(l).reduce((s, p) => s + p.points, 0));

/** Returns wa.me digits only for an explicitly published WhatsApp number. */
export function whatsappLink(whatsapp: string): string | null {
  const raw = whatsapp.trim();
  const candidate = raw.replace(/^https:\/\/wa\.me\//i, "");
  if (!/^\+?[\d ()-]+$/.test(candidate)) return null;
  const d = candidate.replace(/\D/g, "");
  const full = d.length === 10 || d.length === 11 ? "55" + d : d;
  return /^\d{12,15}$/.test(full) ? full : null;
}
export const canContact = (stage: string) => stage !== "Sem interesse" && stage !== "Fechado";

export const analysisSchema = z.object({
  motivos: z.array(z.string().max(300)).max(6),
  oportunidades: z.array(z.string().max(300)).max(6),
  faltantes: z.array(z.string().max(300)).max(8),
  mensagem: z.string().min(20).max(1200),
});
export type Analysis = z.infer<typeof analysisSchema> & { origem: "ia" | "regra"; modelo?: string; geradoEm: string; aviso?: string };

export type Evidence = { name: string; city: string; category: string; website: string; websiteStatus: WebsiteStatus; phone: string; whatsapp: string; hours: string; sourceUrl: string };

export function deterministicAnalysis(e: Evidence, aviso?: string): Analysis {
  const faltantes: string[] = [];
  if (!e.website) faltantes.push("Site (não informado na fonte; confirmar manualmente)");
  if (!e.phone) faltantes.push("Telefone comercial");
  if (!e.whatsapp) faltantes.push("WhatsApp comercial explicitamente publicado");
  if (!e.hours) faltantes.push("Horário de funcionamento");
  const semSite = !e.website && e.websiteStatus === "revisado";
  return {
    origem: "regra", geradoEm: new Date().toISOString(), ...(aviso ? { aviso } : {}),
    motivos: [e.website ? "A fonte informa um site; avaliar qualidade antes de oferecer." : semSite ? "Revisão manual não encontrou site próprio." : "A fonte não informa site (pode existir; conferir).", ...(e.phone || e.whatsapp ? ["Há contato público para abordagem individual."] : [])],
    oportunidades: e.website ? ["Modernização ou otimização do site existente"] : ["Site institucional com contato e localização", "Página com horários e serviços"],
    faltantes,
    mensagem: `Olá, equipe da ${e.name}! Sou da Vorzeli Digital. ${semSite ? "Vi que vocês ainda não possuem um site próprio. " : "Estou conhecendo empresas de " + e.category.toLowerCase() + " em " + e.city + " e gostaria de entender como vocês divulgam seus serviços online. "}Criamos sites profissionais para facilitar o contato dos clientes. Posso apresentar uma ideia sem compromisso?`,
  };
}
