import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Definir senha | Vorzeli Radar" }, { name: "description", content: "Defina sua senha de acesso ao Vorzeli Radar." }, { property: "og:title", content: "Definir senha | Vorzeli Radar" }, { property: "og:description", content: "Acesso interno Vorzeli Digital." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const {user,loading}=useAuth();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg("A senha precisa ter ao menos 8 caracteres.");
    if (pw !== pw2) return setMsg("As senhas não conferem.");
    if (!user) return setMsg("Sessão de recuperação não disponível. Solicite um novo link.");
    setBusy(true);
    try { const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) {setMsg("Não foi possível salvar a senha. Confira os requisitos ou solicite um novo link.");return;}
      void navigate({ to: "/" });
    } catch {setMsg("Falha de conexão. Tente novamente.");} finally {setBusy(false);}
  }
  return <div className="min-h-screen bg-[#09111f] text-slate-100 flex items-center justify-center p-5">
    <form onSubmit={submit} className="w-full max-w-sm bg-[#101d30] border border-slate-800 rounded-2xl p-6 space-y-4">
      <h1 className="text-xl font-semibold">Definir senha</h1>
      {loading && <p role="status" className="text-sm text-slate-400">Validando link…</p>}
      {!loading && !user && <p className="text-sm text-amber-300">Sessão indisponível. Volte ao login para pedir um novo link.</p>}
      <label className="block text-sm">Nova senha<input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} className="block w-full mt-2 bg-[#09111f] border border-slate-700 rounded-lg p-3" /></label>
      <label className="block text-sm">Confirmar senha<input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} className="block w-full mt-2 bg-[#09111f] border border-slate-700 rounded-lg p-3" /></label>
      <button disabled={busy||loading||!user} className="w-full bg-blue-600 hover:bg-blue-500 rounded-lg p-3 font-medium disabled:opacity-50">Salvar senha</button>
      <button type="button" className="text-sm text-blue-300" onClick={()=>void navigate({to:"/"})}>Voltar ao login</button>
      <p role="status" className="text-sm text-blue-300">{msg}</p>
    </form>
  </div>;
}
