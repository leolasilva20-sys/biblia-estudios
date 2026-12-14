// Supabase Edge Function: send-support-email
// Recebe o formulário de suporte (nome, email, mensagem) de um usuário logado
// e envia um email ao administrador pelo Resend.
// Segredos necessários (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY  -> chave da API do Resend
//   ADMIN_EMAIL     -> email que recebe as mensagens de suporte
// Opcional:
//   SUPPORT_FROM    -> remetente (padrão: "Bíblia Estúdios <onboarding@resend.dev>")

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    // Só usuários logados podem enviar (evita spam).
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "Não autenticado" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) return json({ error: "Usuário inválido" }, 401);

    const body = await req.json().catch(() => ({}));
    const nome = String(body?.nome ?? "").trim();
    const email = String(body?.email ?? "").trim();
    const mensagem = String(body?.mensagem ?? "").trim();

    if (!nome || nome.length > 200) return json({ error: "Nome inválido" }, 400);
    if (!isEmail(email) || email.length > 320) return json({ error: "Email inválido" }, 400);
    if (!mensagem || mensagem.length > 5000) return json({ error: "Mensagem inválida" }, 400);

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const adminEmail = Deno.env.get("ADMIN_EMAIL");
    if (!apiKey || !adminEmail) {
      console.error("RESEND_API_KEY ou ADMIN_EMAIL não configurados nos secrets do Supabase.");
      return json({ error: "Serviço de email não configurado" }, 500);
    }
    const from = Deno.env.get("SUPPORT_FROM") ?? "Bíblia Estúdios <onboarding@resend.dev>";

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px">
        <h2 style="color:#C9A84C">Nova mensagem de suporte — Bíblia Estúdios</h2>
        <p><strong>Nome:</strong> ${escape(nome)}</p>
        <p><strong>Email:</strong> ${escape(email)}</p>
        <hr style="border:none;border-top:1px solid #ddd;margin:16px 0" />
        <p><strong>Mensagem:</strong></p>
        <p style="white-space:pre-wrap;background:#f8f8f8;padding:12px;border-radius:6px">${escape(mensagem)}</p>
      </div>
    `;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from,
        to: [adminEmail],
        reply_to: email,
        subject: `[Suporte] ${nome}`,
        html,
      }),
    });

    if (!res.ok) {
      console.error("Resend error:", res.status, await res.text());
      return json({ error: "Falha ao enviar email" }, 502);
    }
    return json({ ok: true });
  } catch (err) {
    console.error("[send-support-email]", err);
    return json({ error: "Erro inesperado" }, 500);
  }
});
