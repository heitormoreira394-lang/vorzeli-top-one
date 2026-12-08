import { z } from "zod";
import { CATEGORIES, MAX_RESULTS, type Company } from "./rules";

const companySchema = z.object({
  sourceId: z.string().regex(/^(node|way|relation)\/[1-9]\d*$/),
  sourceUrl: z.string(),
  name: z.string().trim().min(1).max(300),
  city: z.string().max(150),
  category: z.string().refine(c=>Object.hasOwn(CATEGORIES,c)),
  website: z.string().max(1000), phone: z.string().max(1000),
  whatsapp: z.string().max(1000), hours: z.string().max(1000),
});
export function isPublicInstitution(name: string) {
  return /^(unidade (b[aá]sica|de sa[uú]de)|ubs\b|upa\b|posto de sa[uú]de\b|prefeitura\b|secretaria municipal\b|centro de sa[uú]de municipal\b)/i.test(name.trim());
}
/** Reject malformed stored records; derive source URLs instead of trusting them. */
export function validatedCompanies(payload: unknown): Company[] | null {
  if (!Array.isArray(payload)) return null;
  const result = new Map<string, Company>();
  for (const item of payload.slice(0,MAX_RESULTS)) {
    const checked=companySchema.safeParse(item);
    if (!checked.success || isPublicInstitution(checked.data.name)) continue;
    const company=checked.data;
    result.set(company.sourceId,{...company,sourceUrl:"https://www.openstreetmap.org/"+company.sourceId});
  }
  return result.size || !payload.length ? [...result.values()] : null;
}
export type BatchResult = {companies: Company[]; fetchedAt: string; cached: boolean; source: string; error?: string};
export function mergeResearch(batches: {category:string; result:BatchResult}[], errors: string[] = []) {
  const companies = new Map<string,Company>();
  const dates: string[] = [];
  const warnings = [...errors];
  let successful=0;
  let cached=false;
  for (const {category,result} of batches) {
    if (result.error) warnings.push(category+": "+result.error);
    if (result.error && !result.companies.length) continue;
    successful++;
    cached ||= result.cached;
    if (Number.isFinite(Date.parse(result.fetchedAt))) dates.push(result.fetchedAt);
    for (const company of result.companies) if (!companies.has(company.sourceId)) companies.set(company.sourceId, company);
  }
  const fetchedAt = dates.sort()[0] ?? "";
  return {companies:[...companies.values()],fetchedAt,cached,source:"OpenStreetMap · múltiplos segmentos",successful,warnings};
}
/** Safer spreadsheet export: protect formulas even after leading whitespace. */
export function csvCell(value: string) {
  const safe = /^\s*[=+@\-]|^[\t\r\n]/.test(value) ? "'"+value : value;
  return '"'+safe.replace(/"/g,'""')+'"';
}
