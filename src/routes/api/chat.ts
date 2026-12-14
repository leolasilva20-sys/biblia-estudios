import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { generateText } from "ai";
import { z } from "zod";

const chatInputSchema = z.object({
  conversationId: z.number(),
  message: z.string().trim().min(1),
});

const SYSTEM_PROMPT = `Você é o agente interno de suporte do Bíblia Estúdios.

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

export const Route = createFileRoute("/api/chat")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = chatInputSchema.parse(await request.json());
          const authHeader = request.headers.get("Authorization") ?? "";
          const token = authHeader.replace(/^Bearer\s+/i, "").trim();

          if (!token) {
            return Response.json({ error: "Não autenticado" }, { status: 401 });
          }

          const { getChatAi } = await import("@/lib/ai.server");
          const ai = getChatAi();
          if (!ai) {
            return Response.json({ error: "IA interna não configurada" }, { status: 500 });
          }

          const supabaseUrl = process.env.SUPABASE_URL ?? "https://phguxgdqwrysvjdkzzxn.supabase.co";
          const supabaseKey =
            process.env.SUPABASE_PUBLISHABLE_KEY ??
            process.env.SUPABASE_ANON_KEY ??
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBoZ3V4Z2Rxd3J5c3ZqZGt6enhuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAwOTY4MDAsImV4cCI6MjA5NTY3MjgwMH0.J2fZuaSbsX_0McUmNJXNxpyD71lUdV4aGkmV5z_VfqQ";

          const supabase = createClient(supabaseUrl, supabaseKey, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          });

          const { data: userData, error: userError } = await supabase.auth.getUser(token);
          if (userError || !userData.user) {
            return Response.json({ error: "Usuário inválido" }, { status: 401 });
          }

          const { data: conversation, error: convError } = await supabase
            .from("support_conversations")
            .select("id, user_id")
            .eq("id", body.conversationId)
            .eq("user_id", userData.user.id)
            .maybeSingle();

          if (convError || !conversation) {
            return Response.json({ error: "Conversa não encontrada" }, { status: 404 });
          }

          await supabase.from("support_chat_messages").insert({
            conversation_id: body.conversationId,
            role: "user",
            content: body.message,
          });

          const { data: history } = await supabase
            .from("support_chat_messages")
            .select("role, content")
            .eq("conversation_id", body.conversationId)
            .order("created_at", { ascending: true });

          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name, nivel_admin, acesso_liberado")
            .eq("id", userData.user.id)
            .maybeSingle();

          const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
          const provider = createOpenAICompatible({
            name: ai.provider === "gemini" ? "gemini" : "lovable-ai-gateway",
            baseURL: ai.baseURL,
            headers: ai.headers,
          });
          const { text } = await generateText({
            model: provider(ai.model),
            system:
              SYSTEM_PROMPT +
              `\n\nContexto do usuário: nome=${profile?.full_name ?? "não informado"}; perfil=${profile?.nivel_admin ?? "aluno"}; acesso_liberado=${profile?.acesso_liberado ? "sim" : "não"}.`,
            messages: (history ?? []).map((item) => ({
              role: item.role === "assistant" ? "assistant" : "user",
              content: item.content,
            })),
          });

          let reply = text || "Desculpe, não consegui gerar uma resposta agora.";
          const escalated = reply.includes("[ESCALATE]");
          reply = reply.replace("[ESCALATE]", "").trim();

          await supabase.from("support_chat_messages").insert({
            conversation_id: body.conversationId,
            role: "assistant",
            content: reply,
            model_used: `${ai.provider}/${ai.model}`,
          });

          if (escalated) {
            await supabase
              .from("support_conversations")
              .update({ status: "escalated", updated_at: new Date().toISOString() })
              .eq("id", body.conversationId)
              .eq("user_id", userData.user.id);
          }

          return Response.json({ reply, escalated, model: ai.provider === "gemini" ? "Gemini" : "Lovable AI" });
        } catch (error) {
          console.error("[support-chat] error", error);
          const message = error instanceof Error ? error.message : "Erro inesperado";
          return Response.json({ error: message }, { status: 500 });
        }
      },
    },
  },
});