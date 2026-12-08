import { z } from "zod";
export const SERVICES=["Site institucional","Catálogo de produtos","Agendamento","Loja virtual","Melhoria de site"] as const;
export const inquirySchema=z.object({
  company:z.string().trim().min(2).max(100),
  email:z.string().trim().toLowerCase().email().max(254),
  service:z.enum(SERVICES),
  consent:z.literal(true),
}).strict();
export type Inquiry=z.infer<typeof inquirySchema>;
export type InquiryRecord=Inquiry & {receivedAt:string;status:"Novo"|"Em atendimento"|"Concluído"};
export function inquiryReply(service:typeof SERVICES[number]){
  const replies:Record<typeof SERVICES[number],string>={
    "Site institucional":"Um site institucional pode reunir informações sobre serviços, localização e formas de contato.",
    "Catálogo de produtos":"Um catálogo pode organizar produtos e facilitar consultas, sem exigir necessariamente uma loja virtual.",
    "Agendamento":"Uma página de agendamento pode apresentar os serviços e encaminhar pedidos de horários.",
    "Loja virtual":"Uma loja virtual envolve catálogo, pagamentos e entrega; a equipe precisa avaliar os requisitos.",
    "Melhoria de site":"A equipe pode avaliar o site existente e propor melhorias de navegação e conteúdo."
  };
  return replies[service]+" A equipe da Vorzeli confirmará escopo, prazo e preço. Se desejar receber uma proposta, informe um e-mail comercial e autorize o contato.";
}
export function inquiryKeys(workspaceId:string,day:string){return Array.from({length:20},(_,i)=>"inquiry:item:"+workspaceId+":"+day+":"+i);}
