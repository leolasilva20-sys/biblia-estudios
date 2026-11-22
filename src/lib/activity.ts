import { supabase } from "@/lib/supabase";

export const ACTIVITY_WINDOW_MS = 24 * 60 * 60 * 1000;

export type ActivityEvent = {
  id: string;
  user_id: string;
  event_type: string;
  path: string;
  details: Record<string, unknown> | null;
  created_at: string;
};

export function activityCutoff(now: Date): string {
  return new Date(now.getTime() - ACTIVITY_WINDOW_MS).toISOString();
}

export function isWithinActivityWindow(createdAt: string, now: Date): boolean {
  const timestamp = new Date(createdAt).getTime();
  return Number.isFinite(timestamp) && timestamp >= now.getTime() - ACTIVITY_WINDOW_MS && timestamp <= now.getTime();
}

export function summarizeActivity(events: Pick<ActivityEvent, "user_id" | "event_type">[]) {
  return {
    activeUsers: new Set(events.map((event) => event.user_id)).size,
    pageViews: events.filter((event) => event.event_type === "page_view").length,
    actions: events.filter((event) => event.event_type !== "page_view").length,
  };
}

function detailText(event: ActivityEvent, key: string): string {
  const value = event.details?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function activityDescription(event: Pick<ActivityEvent, "event_type" | "path" | "details">): string {
  const title = detailText(event as ActivityEvent, "title");
  const descriptions: Record<string, string> = {
    login: "Entrou na conta",
    course_publish: `Publicou o vídeo${title ? ` “${title}”` : ""}`,
    course_delete: `Excluiu um vídeo${title ? ` “${title}”` : ""}`,
    playlist_create: `Criou a playlist${title ? ` “${title}”` : ""}`,
    playlist_delete: `Excluiu a playlist${title ? ` “${title}”` : ""}`,
    playlist_reorder: "Mudou a ordem das playlists",
    playlist_add_video: `Adicionou um vídeo à playlist${title ? ` “${title}”` : ""}`,
    playlist_remove_video: `Removeu um vídeo da playlist${title ? ` “${title}”` : ""}`,
    playlist_video_reorder: "Mudou a ordem dos vídeos de uma playlist",
    notebook_save: "Salvou uma página do caderno",
    audio_play: "Iniciou um capítulo de áudio drama",
  };
  if (descriptions[event.event_type]) return descriptions[event.event_type];
  if (event.event_type !== "page_view") return "Realizou uma ação no site";

  const path = event.path;
  if (path === "/dashboard") return "Abriu a página inicial do aluno";
  if (path.startsWith("/apostila/")) return "Abriu a Apostila de Gênesis";
  if (path === "/livros") return "Abriu a estante de Livros";
  if (path.startsWith("/livros/")) return "Abriu um livro para leitura";
  if (path === "/cursos") return "Abriu Cursos";
  if (path === "/cadernos") return "Abriu Meus cadernos";
  if (path.startsWith("/cadernos/")) return "Abriu um caderno";
  if (path === "/audio-dramas") return "Abriu Áudio Dramas";
  if (path.startsWith("/audio-dramas/")) return "Abriu o áudio drama de Gênesis";
  if (path === "/suporte") return "Abriu o Suporte";
  if (path === "/perfil") return "Abriu o próprio perfil";
  if (path === "/admin") return "Abriu o Painel Admin";
  if (path === "/monitores") return "Abriu Monitores";
  return `Visitou ${path}`;
}

/** O monitoramento nunca interrompe o uso do site se a tabela ainda não existir. */
export async function trackActivity(
  userId: string,
  eventType: string,
  path: string,
  details: Record<string, unknown> = {},
): Promise<boolean> {
  try {
    const { error } = await supabase.from("site_activity").insert({
      user_id: userId,
      event_type: eventType,
      path,
      details,
    });
    return !error;
  } catch {
    return false;
  }
}

export function isMissingDatabaseObject(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return code === "42P01" || code === "PGRST205" || message.includes("could not find the table") || message.includes("does not exist");
}
