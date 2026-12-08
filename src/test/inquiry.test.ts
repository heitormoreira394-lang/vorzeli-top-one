import {describe,it,expect} from "vitest";
import {inquirySchema,inquiryKeys,inquiryReply,SERVICES} from "@/lib/inquiry";
describe("atendimento por iniciativa do cliente",()=>{
 const input={company:"Empresa teste",email:"COMERCIAL@example.test",service:"Site institucional",consent:true};
 it("exige autorização explícita e e-mail válido",()=>{
  expect(inquirySchema.safeParse(input).success).toBe(true);
  expect(inquirySchema.safeParse({...input,consent:false}).success).toBe(false);
  expect(inquirySchema.safeParse({...input,email:"invalido"}).success).toBe(false);
  expect(inquirySchema.safeParse({...input,service:"Outro"}).success).toBe(false);
 });
 it("limita as vagas e separa workspaces e dias",()=>{
  const a=inquiryKeys("workspace-a","2026-12-08");
  expect(new Set(a).size).toBe(20);
  expect(inquiryKeys("workspace-b","2026-12-08").some(k=>a.includes(k))).toBe(false);
  expect(inquiryKeys("workspace-a","2026-12-09").some(k=>a.includes(k))).toBe(false);
 });
 it("orienta sem inventar preços ou prazos",()=>{
  for(const service of SERVICES){expect(inquiryReply(service)).toContain("confirmará escopo, prazo e preço");expect(inquiryReply(service)).toContain("autorize o contato");}
 });
});