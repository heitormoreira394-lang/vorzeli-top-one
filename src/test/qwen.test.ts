import { describe,it,expect } from "vitest";
import { qwenCategory,validateQwenDraft } from "@/lib/qwen";
describe("Qwen local",()=>{
 it("aceita somente categorias existentes",()=>{
   expect(qwenCategory("Clínicas")).toBe("Clínicas");
   expect(qwenCategory("constructor")).toBeNull();
   expect(qwenCategory("mensagem particular")).toBeNull();
 });
 it("aceita rascunho comercial curto para revisão",()=>{
   expect(validateQwenDraft("Olá! A Vorzeli Digital desenvolve sites. Podemos conversar sobre suas necessidades?")).not.toBeNull();
 });
 it("recusa preços, promessas, links e afirmações sobre site ausente",()=>{
   for(const draft of ["A Vorzeli cria sites por R$ 500. Quer conversar?","Vorzeli: resultado garantido com nosso site. Quer contratar?","Vorzeli: você não possui site. Podemos ajudar?","Vorzeli: veja nosso site https://example.test. Vamos conversar?"]){
     expect(validateQwenDraft(draft)).toBeNull();
   }
 });
 it("rejeita formato inválido ou texto sem pergunta",()=>{
   expect(validateQwenDraft(null)).toBeNull();
   expect(validateQwenDraft("A Vorzeli Digital desenvolve sites para empresas.")).toBeNull();
 });
});