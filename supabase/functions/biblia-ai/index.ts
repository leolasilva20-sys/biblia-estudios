// Supabase Edge Function: biblia-ai
// Toda a IA do site passa por aqui, para que as chaves fiquem só nos
// segredos do Supabase (Edge Functions > Secrets) e nunca no site.
//
// Ações (campo "acao" no corpo):
//   "chat"             -> agente de suporte (usuário logado)
//   "narracao"         -> narração em áudio do botão Ouvir
//   "melhorar-noticia" -> reescreve a notícia do boletim (só admin)
//
// Segredos:
//   GEMINI_API_KEY      -> chave da API do Google Gemini (chat, notícia e narração)
//   OPENROUTER_API_KEY  -> opcional; usado no chat e na notícia se não houver Gemini
// Opcionais: GEMINI_CHAT_MODEL (padrão gemini-3.8-flash),
//            GEMINI_TTS_MODEL  (padrão gemini-3.8-flash-tts)

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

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

type Msg = { role: "system" | "user" | "assistant"; content: string };

type ChatAi = { label: string; url: string; headers: Record<string, string>; model: string };

function getChatAi(): ChatAi | null {
  const gemini = Deno.env.get("GEMINI_API_KEY");
  if (gemini) {
    const model = Deno.env.get("GEMINI_CHAT_MODEL") || "gemini-3.8-flash";
    return {
      label: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      headers: { Authorization: `Bearer ${gemini}` },
      model,
    };
  }
  const openrouter = Deno.env.get("OPENROUTER_API_KEY");
  if (openrouter) {
    return {
      label: "OpenRouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      headers: { Authorization: `Bearer ${openrouter}` },
      model: "meta-llama/llama-3.3-70b-instruct:free",
    };
  }
  return null;
}

async function chatCompletion(ai: ChatAi, messages: Msg[]) {
  const res = await fetch(ai.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ai.headers },
    body: JSON.stringify({ model: ai.model, messages }),
  });
  if (!res.ok) {
    console.error("[biblia-ai] chat error", ai.label, res.status, await res.text());
    return { ok: false as const, status: res.status };
  }
  const j = await res.json();
  return { ok: true as const, text: String(j?.choices?.[0]?.message?.content ?? "").trim() };
}

function pcmToWav(pcm: Uint8Array, sampleRate = 24000) {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const SUPPORT_PROMPT = `Você é o agente interno de suporte do Bíblia Estúdios.

Sobre a plataforma:
- A plataforma gratuita oferece a apostila de Gênesis, cursos, cadernos de anotações e áudio dramas bíblicos.
- Os Áudio Dramas ficam em /audio-dramas e apresentam histórias bíblicas com narração, dublagem, vozes e música originais.
- O cadastro é gratuito e aberto, e o login é feito com email/senha ou Google.
- O usuário pode acessar perfil, continuar estudos e pedir ajuda pelo suporte.

Como responder:
- Responda sempre em português do Brasil, com clareza, acolhimento e objetividade.
- Ajude o usuário a navegar e resolver dúvidas comuns da plataforma.
- Se o usuário relatar um bug técnico ou algo que precisa de revisão humana, diga que a equipe técnica vai revisar e finalize com [ESCALATE].
- Não invente dados, links, preços, políticas ou prazos.`;

const NEWS_PROMPT =
  "Você é redator do boletim 'Bíblia Estúdios Notícias', uma plataforma cristã de estudos bíblicos. Reescreva a notícia em português brasileiro, tom acolhedor, profissional e inspirador. Integre os links naturalmente no texto no formato markdown [texto](url). Responda SOMENTE com o corpo do e-mail, sem assunto, parágrafos curtos, finalize com uma saudação da equipe Bíblia Estúdios.";

function userClient(token: string) {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function getUser(sb: SupabaseClient, token: string) {
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

async function acaoChat(body: any, token: string) {
  const conversationId = Number(body?.conversationId);
  const message = String(body?.message ?? "").trim();
  if (!Number.isFinite(conversationId) || !message || message.length > 4000) {
    return json({ error: "Mensagem inválida" });
  }
  const sb = userClient(token);
  const user = await getUser(sb, token);
  if (!user) return json({ error: "Faça login para usar o suporte." });

  const ai = getChatAi();
  if (!ai) return json({ error: "IA interna não configurada" });

  const { data: conversation } = await sb
    .from("support_conversations")
    .select("id, user_id")
    .eq("id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!conversation) return json({ error: "Conversa não encontrada" });

  await sb.from("support_chat_messages").insert({
    conversation_id: conversationId,
    role: "user",
    content: message,
  });

  const { data: history } = await sb
    .from("support_chat_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  const { data: profile } = await sb
    .from("profiles")
    .select("full_name, nivel_admin, acesso_liberado")
    .eq("id", user.id)
    .maybeSingle();

  const system =
    SUPPORT_PROMPT +
    `\n\nContexto do usuário: nome=${profile?.full_name ?? "não informado"}; perfil=${profile?.nivel_admin ?? "aluno"}; acesso_liberado=${profile?.acesso_liberado ? "sim" : "não"}.`;

  const r = await chatCompletion(ai, [
    { role: "system", content: system },
    ...(history ?? []).map((h: { role: string; content: string }) => ({
      role: (h.role === "assistant" ? "assistant" : "user") as Msg["role"],
      content: h.content,
    })),
  ]);
  if (!r.ok) return json({ error: "Não consegui responder agora. Tente de novo em instantes." });

  let reply = r.text || "Desculpe, não consegui gerar uma resposta agora.";
  const escalated = reply.includes("[ESCALATE]");
  reply = reply.replace("[ESCALATE]", "").trim();

  await sb.from("support_chat_messages").insert({
    conversation_id: conversationId,
    role: "assistant",
    content: reply,
    model_used: `${ai.label}/${ai.model}`,
  });

  if (escalated) {
    await sb
      .from("support_conversations")
      .update({ status: "escalated", updated_at: new Date().toISOString() })
      .eq("id", conversationId)
      .eq("user_id", user.id);
  }

  return json({ reply, escalated, model: ai.label });
}

async function acaoNarracao(body: any) {
  const texto = String(body?.texto ?? "").trim();
  if (!texto || texto.length > 4000) return json({ ok: false, erro: "Texto inválido" });

  const gemini = Deno.env.get("GEMINI_API_KEY");
  if (!gemini) return json({ ok: false, erro: "Narração indisponível no momento." });

  const model = Deno.env.get("GEMINI_TTS_MODEL") || "gemini-3.8-flash-tts";
  const prompt = `Leia em português brasileiro, com voz calma e clara, como uma narração de estudo bíblico: ${texto}`;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": gemini },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
        },
      }),
    },
  );
  if (!res.ok) {
    console.error("[biblia-ai] tts error", res.status, await res.text());
    return json({ ok: false, erro: `Não consegui gerar o áudio agora (erro ${res.status}). Tente novamente.` });
  }
  const j = await res.json();
  const parts = j?.candidates?.[0]?.content?.parts ?? [];
  const inline = parts.find((p: any) => p?.inlineData?.data)?.inlineData;
  if (!inline?.data) return json({ ok: false, erro: "Não consegui gerar o áudio agora. Tente novamente." });

  let bytes = fromBase64(inline.data);
  const mime = String(inline.mimeType ?? "").toLowerCase();
  const isWav = bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF";
  if (!isWav) {
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
    bytes = pcmToWav(bytes, rate);
  }
  return json({ ok: true, audio: `data:audio/wav;base64,${toBase64(bytes)}` });
}

async function acaoMelhorarNoticia(body: any, token: string) {
  const sb = userClient(token);
  const user = await getUser(sb, token);
  if (!user) return json({ ok: false, erro: "Não autenticado" });
  const { data: p } = await sb.from("profiles").select("nivel_admin").eq("id", user.id).maybeSingle();
  if (p?.nivel_admin !== "admin") return json({ ok: false, erro: "Apenas o administrador pode usar isso" });

  const assunto = String(body?.assunto ?? "").slice(0, 300);
  const texto = String(body?.texto ?? "").trim();
  if (!texto || texto.length > 10000) return json({ ok: false, erro: "Texto inválido" });
  const links: { titulo?: string; url?: string }[] = Array.isArray(body?.links) ? body.links.slice(0, 20) : [];
  const linksTxt = links
    .filter((l) => typeof l?.url === "string" && /^https?:\/\//.test(l.url))
    .map((l) => `- ${String(l.titulo || l.url).slice(0, 200)}: ${l.url}`)
    .join("\n");

  const ai = getChatAi();
  if (!ai) return json({ ok: false, erro: "IA indisponível" });
  const r = await chatCompletion(ai, [
    { role: "system", content: NEWS_PROMPT },
    { role: "user", content: `Assunto: ${assunto}\n\nNotícia:\n${texto}\n\nLinks para incluir:\n${linksTxt || "(nenhum)"}` },
  ]);
  if (!r.ok) {
    return json({
      ok: false,
      erro: r.status === 429 ? "Muitas solicitações, tente em instantes." : "Falha na IA",
    });
  }
  return json({ ok: true, texto: r.text || texto });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const body = await req.json().catch(() => ({}));
    switch (body?.acao) {
      case "chat":
        return await acaoChat(body, token);
      case "narracao":
        return await acaoNarracao(body);
      case "melhorar-noticia":
        return await acaoMelhorarNoticia(body, token);
      default:
        return json({ error: "Ação desconhecida" }, 400);
    }
  } catch (err) {
    console.error("[biblia-ai]", err);
    return json({ error: "Erro inesperado", ok: false, erro: "Erro inesperado" }, 500);
  }
});
