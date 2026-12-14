import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Gera narração em áudio a partir de um trecho de texto (voz "Kore").
 * Usa a API do Gemini quando GEMINI_API_KEY existe (Cloudflare) ou o gateway
 * de IA do Lovable quando o site roda no Lovable. Retorna data URL base64 (WAV)
 * para tocar no cliente com um elemento <audio>.
 */
export const gerarNarracao = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ texto: z.string().min(1).max(4000) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { generateSpeech } = await import("@/lib/ai.server");
    const r = await generateSpeech(
      `Leia em português brasileiro, com voz calma e clara, como uma narração de estudo bíblico: ${data.texto}`,
    );
    if (r.ok) return { ok: true as const, audio: r.audio };
    if (r.status === 0) return { ok: false as const, erro: "Narração indisponível no momento." };
    return {
      ok: false as const,
      erro: `Não consegui gerar o áudio agora (erro ${r.status}). Tente novamente.`,
    };
  });
