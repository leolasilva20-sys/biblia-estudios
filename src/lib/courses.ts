export type Curso = {
  id: string;
  titulo: string;
  descricao: string | null;
  youtube_url: string;
  criado_em: string;
};

export type CoursePlaylist = {
  id: string;
  title: string;
  description: string | null;
  position: number;
  created_at: string;
};

export type CoursePlaylistItem = {
  id: string;
  playlist_id: string;
  curso_id: string;
  position: number;
  created_at: string;
};

/** Aceita link normal, youtu.be, shorts, embed ou o código iframe inteiro. */
export function youtubeEmbed(input: string): string | null {
  const src = input.match(/src="([^"]+)"/)?.[1] ?? input.trim();
  const id =
    src.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/)?.[1] ??
    src.match(/youtu\.be\/([\w-]{11})/)?.[1] ??
    src.match(/[?&]v=([\w-]{11})/)?.[1] ??
    src.match(/shorts\/([\w-]{11})/)?.[1];
  return id ? `https://www.youtube.com/embed/${id}` : null;
}

export function moveByOne<T extends { id: string }>(items: T[], id: string, direction: -1 | 1): T[] {
  const index = items.findIndex((item) => item.id === id);
  const destination = index + direction;
  if (index < 0 || destination < 0 || destination >= items.length) return items;
  const result = [...items];
  const [moved] = result.splice(index, 1);
  if (!moved) return items;
  result.splice(destination, 0, moved);
  return result;
}

export function orderedPlaylistVideos(items: CoursePlaylistItem[], playlistId: string): CoursePlaylistItem[] {
  return items.filter((item) => item.playlist_id === playlistId).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}
