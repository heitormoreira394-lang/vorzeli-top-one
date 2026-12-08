// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
const { database } = vi.hoisted(()=>({database:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:database}}));
import { whatsappConfiguration, whatsappWebhook } from "@/lib/whatsapp.server";

afterEach(()=>{vi.unstubAllEnvs();database.mockReset();});
function configured(){
  vi.stubEnv("WA_APP_SECRET","test-secret-only");
  vi.stubEnv("WA_VERIFY_TOKEN","test-token-only");
  vi.stubEnv("WA_PHONE_NUMBER_ID","123456789");
  vi.stubEnv("WA_WORKSPACE_ID","00000000-0000-4000-8000-000000000000");
  vi.stubEnv("WA_ACCESS_TOKEN","not-a-real-token");
  vi.stubEnv("WA_GRAPH_VERSION","v99.0");
  vi.stubEnv("WA_AUTO_REPLY","true");
  vi.stubEnv("WA_DEDICATED_BUSINESS_NUMBER","false");
}
const url="https://example.test/api/whatsapp/webhook";
describe("webhook: isolamento de número compartilhado",()=>{
  it("bloqueia automaticamente número pessoal mesmo com credenciais",()=>{
    configured();
    expect(whatsappConfiguration()).toMatchObject({receiver:true,sender:true,dedicated:false,automatic:false});
  });
  it("rejeita assinatura incorreta sem acessar banco",async()=>{
    configured();
    const r=await whatsappWebhook(new Request(url,{method:"POST",body:"{}",headers:{"x-hub-signature-256":"sha256="+"0".repeat(64)}}));
    expect(r.status).toBe(403);
    expect(database).not.toHaveBeenCalled();
  });
  it("ignora evento autenticado em número compartilhado sem acessar banco",async()=>{
    configured();
    const body=JSON.stringify({object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{metadata:{phone_number_id:"123456789"},messages:[{id:"test-event",type:"text",from:"5515999990000",timestamp:String(Math.floor(Date.now()/1000)),text:{body:"mensagem de teste"}}]}}]}]});
    const signature="sha256="+createHmac("sha256","test-secret-only").update(body).digest("hex");
    const r=await whatsappWebhook(new Request(url,{method:"POST",body,headers:{"x-hub-signature-256":signature}}));
    expect(r.status).toBe(200);
    expect(database).not.toHaveBeenCalled();
  });
});
