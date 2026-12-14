import process from "node:process";

// Escolhe de onde vem a IA do site, lida a cada requisição (Cloudflare Workers
// só entrega as variáveis dentro do handler).
//
// 1. GEMINI_API_KEY definido  -> usa a API do Google Gemini direto (funciona
//    em qualquer hospedagem, incluindo a Cloudflare).
// 2. Senão, LOVABLE_API_KEY   -> usa o gateway de IA do Lovable (só existe
//    quando o site roda hospedado pelo Lovable).
// 3. Nenhum dos dois           -> null; quem chama mostra "IA indisponível".
//
// Modelos podem ser trocados sem mexer no código:
//   GEMINI_CHAT_MODEL (padrão gemini-3.8-flash)
//   GEMINI_TTS_MODEL  (padrão gemini-3.8-flash-tts)

export type ChatAi = {
  provider: "gemini" | "lovable";
  baseURL: string;
  headers: Record<string, string>;
  model: string;
};

export function getChatAi(): ChatAi | null {
  const gemini = process.env.GEMINI_API_KEY;
  if (gemini) {
    return {
      provider: "gemini",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
      headers: { Authorization: `Bearer ${gemini}` },
      model: process.env.GEMINI_CHAT_MODEL || "gemini-3.8-flash",
    };
  }
  const lovable = process.env.LOVABLE_API_KEY;
  if (lovable) {
    return {
      provider: "lovable",
      baseURL: "https://ai.gateway.lovable.dev/v1",
      headers: { Authorization: `Bearer ${lovable}`, "Lovable-API-Key": lovable },
      model: "google/gemini-3-flash-preview",
    };
  }
  return null;
}

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/** Chamada simples no formato OpenAI (chat/completions). */
export async function chatCompletion(ai: ChatAi, messages: ChatMessage[]) {
  const res = await fetch(`${ai.baseURL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ai.headers },
    body: JSON.stringify({ model: ai.model, messages }),
  });
  if (!res.ok) {
    return { ok: false as const, status: res.status, detail: await res.text() };
  }
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return { ok: true as const, text: j.choices?.[0]?.message?.content?.trim() ?? "" };
}

/** Embrulha PCM 16-bit mono em um arquivo WAV. */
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

/**
 * Gera narração (WAV em data URL) com a voz "Kore".
 * Retorna { ok:false, status } quando não há chave ou a API falha.
 */
export async function generateSpeech(prompt: string, voice = "Kore") {
  const gemini = process.env.GEMINI_API_KEY;
  if (gemini) {
    const model = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": gemini },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
      },
    );
    if (!res.ok) {
      console.error("Gemini TTS error", res.status, await res.text());
      return { ok: false as const, status: res.status };
    }
    const j = (await res.json()) as {
      candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[];
    };
    const inline = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) return { ok: false as const, status: 502 };
    let bytes = fromBase64(inline.data);
    const mime = (inline.mimeType ?? "").toLowerCase();
    const isWav = bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF";
    if (!isWav) {
      const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
      bytes = pcmToWav(bytes, rate);
    }
    return { ok: true as const, audio: `data:audio/wav;base64,${toBase64(bytes)}` };
  }

  const lovable = process.env.LOVABLE_API_KEY;
  if (lovable) {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${lovable}` },
      body: JSON.stringify({
        model: "google/gemini-3.1-flash-tts-preview",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    });
    if (!res.ok) return { ok: false as const, status: res.status };
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { ok: true as const, audio: `data:audio/wav;base64,${toBase64(bytes)}` };
  }

  return { ok: false as const, status: 0 };
}
