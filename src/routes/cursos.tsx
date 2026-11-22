import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, GraduationCap, ListVideo, Plus, Trash2 } from "lucide-react";
import { AppSidebar } from "@/components/app-sidebar";
import { useRequireAccess } from "@/hooks/use-require-access";
import { supabase } from "@/lib/supabase";
import { isMissingDatabaseObject, trackActivity } from "@/lib/activity";
import {
  moveByOne,
  orderedPlaylistVideos,
  youtubeEmbed,
  type CoursePlaylist,
  type CoursePlaylistItem,
  type Curso,
} from "@/lib/courses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/cursos")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Cursos — Bíblia Estúdios" },
      { name: "description", content: "Cursos em vídeo de estudo bíblico do Bíblia Estúdios." },
      { property: "og:title", content: "Cursos — Bíblia Estúdios" },
      { property: "og:description", content: "Cursos em vídeo de estudo bíblico do Bíblia Estúdios." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CursosPage,
});

export { youtubeEmbed } from "@/lib/courses";

function CursosPage() {
  const { ready, profile, user } = useRequireAccess();
  const isAdmin = profile?.nivel_admin === "admin";
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [link, setLink] = useState("");
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [playlistDescription, setPlaylistDescription] = useState("");

  const { data: cursos = [], isLoading, error } = useQuery({
    queryKey: ["cursos"],
    enabled: ready,
    queryFn: async () => {
      const { data, error: queryError } = await supabase.from("cursos").select("*").order("criado_em", { ascending: false });
      if (queryError) throw queryError;
      return data as Curso[];
    },
  });

  const { data: playlists = [], error: playlistsError } = useQuery({
    queryKey: ["course-playlists"],
    enabled: ready,
    retry: false,
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("course_playlists")
        .select("id,title,description,position,created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (queryError) throw queryError;
      return data as CoursePlaylist[];
    },
  });

  const { data: playlistItems = [], error: playlistItemsError } = useQuery({
    queryKey: ["course-playlist-items"],
    enabled: ready && !playlistsError,
    retry: false,
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("course_playlist_items")
        .select("id,playlist_id,curso_id,position,created_at")
        .order("position", { ascending: true });
      if (queryError) throw queryError;
      return data as CoursePlaylistItem[];
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["cursos"] });
    void qc.invalidateQueries({ queryKey: ["course-playlists"] });
    void qc.invalidateQueries({ queryKey: ["course-playlist-items"] });
  };
  const log = (eventType: string, details: Record<string, unknown> = {}) => {
    if (user) void trackActivity(user.id, eventType, "/cursos", details);
  };

  const adicionar = async () => {
    const embed = youtubeEmbed(link);
    if (!titulo.trim() || !embed) {
      toast.error("Informe título e um link válido do YouTube");
      return;
    }
    const { error: insertError } = await supabase.from("cursos").insert({ titulo: titulo.trim(), descricao: descricao || null, youtube_url: embed });
    if (insertError) {
      toast.error(insertError.message);
      return;
    }
    setTitulo(""); setDescricao(""); setLink("");
    toast.success("Curso publicado");
    log("course_publish", { title: titulo.trim() });
    refresh();
  };

  const remover = async (curso: Curso) => {
    if (!confirm(`Excluir o vídeo “${curso.titulo}”? Ele também sairá de todas as playlists.`)) return;
    const { error: deleteError } = await supabase.from("cursos").delete().eq("id", curso.id);
    if (deleteError) {
      toast.error(deleteError.message);
      return;
    }
    toast.success("Vídeo excluído");
    log("course_delete", { title: curso.titulo });
    refresh();
  };

  const criarPlaylist = async () => {
    if (!playlistTitle.trim()) {
      toast.error("Digite o nome da playlist");
      return;
    }
    const position = playlists.length ? Math.max(...playlists.map((playlist) => playlist.position)) + 1 : 0;
    const { error: insertError } = await supabase.from("course_playlists").insert({
      title: playlistTitle.trim(),
      description: playlistDescription.trim() || null,
      position,
    });
    if (insertError) {
      toast.error(insertError.message);
      return;
    }
    toast.success("Playlist criada");
    log("playlist_create", { title: playlistTitle.trim() });
    setPlaylistTitle(""); setPlaylistDescription("");
    refresh();
  };

  const excluirPlaylist = async (playlist: CoursePlaylist) => {
    if (!confirm(`Excluir a playlist “${playlist.title}”? Os vídeos continuarão publicados.`)) return;
    const { error: deleteError } = await supabase.from("course_playlists").delete().eq("id", playlist.id);
    if (deleteError) {
      toast.error(deleteError.message);
      return;
    }
    toast.success("Playlist excluída. Os vídeos continuam publicados.");
    log("playlist_delete", { title: playlist.title });
    refresh();
  };

  const saveOrder = async (table: "course_playlists" | "course_playlist_items", ordered: { id: string }[]) => {
    for (const [index, item] of ordered.entries()) {
      const { error: updateError } = await supabase.from(table).update({ position: index }).eq("id", item.id);
      if (updateError) {
        toast.error("Não foi possível salvar a nova ordem. Tente novamente.");
        return false;
      }
    }
    return true;
  };

  const moverPlaylist = async (id: string, direction: -1 | 1) => {
    const ordered = moveByOne(playlists, id, direction);
    if (ordered === playlists) return;
    if (await saveOrder("course_playlists", ordered)) {
      toast.success("Ordem das playlists atualizada");
      log("playlist_reorder");
      refresh();
    }
  };

  const adicionarVideo = async (playlistId: string, cursoId: string) => {
    const ordered = orderedPlaylistVideos(playlistItems, playlistId);
    const playlist = playlists.find((item) => item.id === playlistId);
    const curso = cursos.find((item) => item.id === cursoId);
    const position = ordered.length ? Math.max(...ordered.map((item) => item.position)) + 1 : 0;
    const { error: insertError } = await supabase.from("course_playlist_items").insert({ playlist_id: playlistId, curso_id: cursoId, position });
    if (insertError) {
      toast.error(insertError.message);
      return;
    }
    toast.success("Vídeo adicionado à playlist");
    log("playlist_add_video", { title: curso?.titulo ?? playlist?.title ?? "" });
    refresh();
  };

  const removerVideo = async (item: CoursePlaylistItem) => {
    const { error: deleteError } = await supabase.from("course_playlist_items").delete().eq("id", item.id);
    if (deleteError) {
      toast.error(deleteError.message);
      return;
    }
    toast.success("Vídeo removido da playlist. Ele continua publicado.");
    log("playlist_remove_video", { title: cursos.find((curso) => curso.id === item.curso_id)?.titulo ?? "" });
    refresh();
  };

  const moverVideo = async (playlistId: string, itemId: string, direction: -1 | 1) => {
    const current = orderedPlaylistVideos(playlistItems, playlistId);
    const ordered = moveByOne(current, itemId, direction);
    if (ordered === current) return;
    if (await saveOrder("course_playlist_items", ordered)) {
      toast.success("Ordem dos vídeos atualizada");
      log("playlist_video_reorder");
      refresh();
    }
  };

  if (!ready) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando...</div>;

  const playlistsUnavailable = !!playlistsError || !!playlistItemsError;
  const showPlaylists = !playlistsUnavailable && playlists.length > 0;
  const assignedCourseIds = new Set(playlistItems.map((item) => item.curso_id));
  const looseCourses = cursos.filter((curso) => !assignedCourseIds.has(curso.id));

  return (
    <div className="min-h-screen md:flex">
      <AppSidebar />
      <main className="w-full flex-1 px-4 py-8 md:px-10">
        <div className="mx-auto max-w-6xl">
          <header className="mb-8">
            <div className="flex items-center gap-3">
              <GraduationCap className="h-8 w-8 text-gold" aria-hidden="true" />
              <h1 className="font-serif text-3xl gold-text-gradient">Cursos</h1>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Assista às aulas avulsas ou siga uma playlist na ordem preparada pelo professor.</p>
          </header>

          {isAdmin && (
            <div className="mb-10 grid gap-5 lg:grid-cols-2">
              <section className="space-y-3 rounded-xl border border-gold/30 bg-card/40 p-5" aria-labelledby="publicar-curso">
                <h2 id="publicar-curso" className="font-serif text-xl text-gold">Publicar novo vídeo</h2>
                <Input placeholder="Título do curso" value={titulo} onChange={(event) => setTitulo(event.target.value)} aria-label="Título do curso" />
                <Textarea rows={2} placeholder="Descrição (opcional)" value={descricao} onChange={(event) => setDescricao(event.target.value)} aria-label="Descrição do curso" />
                <Input placeholder="Link do YouTube ou código de incorporação" value={link} onChange={(event) => setLink(event.target.value)} aria-label="Link do YouTube" />
                <Button onClick={adicionar} className="min-h-11 bg-gold text-primary-foreground hover:opacity-90"><Plus aria-hidden="true" /> Publicar vídeo</Button>
              </section>

              <section className="space-y-3 rounded-xl border border-gold/30 bg-card/40 p-5" aria-labelledby="nova-playlist">
                <h2 id="nova-playlist" className="flex items-center gap-2 font-serif text-xl text-gold"><ListVideo aria-hidden="true" /> Criar playlist</h2>
                {playlistsUnavailable ? (
                  <div className="rounded-lg border border-border/60 bg-background/40 p-4 text-sm text-foreground/85" role="status">
                    {isMissingDatabaseObject(playlistsError) || isMissingDatabaseObject(playlistItemsError)
                      ? "Para ativar as playlists, aplique no banco o roteiro Monitores e Playlists que deixei no projeto. Seus vídeos continuam funcionando normalmente."
                      : "Não foi possível carregar as playlists agora. Seus vídeos continuam disponíveis abaixo."}
                  </div>
                ) : (
                  <>
                    <Input placeholder="Nome da playlist" value={playlistTitle} onChange={(event) => setPlaylistTitle(event.target.value)} aria-label="Nome da playlist" />
                    <Textarea rows={2} placeholder="Descrição da playlist (opcional)" value={playlistDescription} onChange={(event) => setPlaylistDescription(event.target.value)} aria-label="Descrição da playlist" />
                    <Button onClick={criarPlaylist} className="min-h-11 bg-gold text-primary-foreground hover:opacity-90"><Plus aria-hidden="true" /> Criar playlist</Button>
                  </>
                )}
              </section>
            </div>
          )}

          {isLoading && <p className="text-muted-foreground">Carregando cursos...</p>}
          {error && <p className="text-muted-foreground">Os cursos ainda não estão disponíveis.</p>}
          {!isLoading && !error && cursos.length === 0 && <p className="text-muted-foreground">Nenhum curso publicado ainda.</p>}

          {showPlaylists ? (
            <div className="space-y-12">
              {playlists.map((playlist, index) => (
                <PlaylistSection
                  key={playlist.id}
                  playlist={playlist}
                  playlistIndex={index}
                  playlistCount={playlists.length}
                  items={orderedPlaylistVideos(playlistItems, playlist.id)}
                  courses={cursos}
                  isAdmin={isAdmin}
                  onMovePlaylist={moverPlaylist}
                  onDeletePlaylist={excluirPlaylist}
                  onAddVideo={adicionarVideo}
                  onMoveVideo={moverVideo}
                  onRemoveVideo={removerVideo}
                  onDeleteCourse={remover}
                />
              ))}
              {looseCourses.length > 0 && (
                <section aria-labelledby="videos-avulsos">
                  <h2 id="videos-avulsos" className="mb-5 font-serif text-2xl text-gold">Vídeos avulsos</h2>
                  <CourseGrid courses={looseCourses} isAdmin={isAdmin} onDeleteCourse={remover} />
                </section>
              )}
            </div>
          ) : (
            <CourseGrid courses={cursos} isAdmin={isAdmin} onDeleteCourse={remover} />
          )}
        </div>
      </main>
    </div>
  );
}

function PlaylistSection({
  playlist,
  playlistIndex,
  playlistCount,
  items,
  courses,
  isAdmin,
  onMovePlaylist,
  onDeletePlaylist,
  onAddVideo,
  onMoveVideo,
  onRemoveVideo,
  onDeleteCourse,
}: {
  playlist: CoursePlaylist;
  playlistIndex: number;
  playlistCount: number;
  items: CoursePlaylistItem[];
  courses: Curso[];
  isAdmin: boolean;
  onMovePlaylist: (id: string, direction: -1 | 1) => Promise<void>;
  onDeletePlaylist: (playlist: CoursePlaylist) => Promise<void>;
  onAddVideo: (playlistId: string, cursoId: string) => Promise<void>;
  onMoveVideo: (playlistId: string, itemId: string, direction: -1 | 1) => Promise<void>;
  onRemoveVideo: (item: CoursePlaylistItem) => Promise<void>;
  onDeleteCourse: (curso: Curso) => Promise<void>;
}) {
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const availableCourses = courses.filter((curso) => !items.some((item) => item.curso_id === curso.id));
  const videos = items.flatMap((item) => {
    const course = courses.find((curso) => curso.id === item.curso_id);
    return course ? [{ item, course }] : [];
  });

  return (
    <section className="rounded-2xl border border-gold/25 bg-card/20 p-4 sm:p-6" aria-labelledby={`playlist-${playlist.id}`}>
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Playlist {playlistIndex + 1}</p>
          <h2 id={`playlist-${playlist.id}`} className="font-serif text-2xl text-gold">{playlist.title}</h2>
          {playlist.description && <p className="mt-1 text-sm text-muted-foreground">{playlist.description}</p>}
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2" aria-label={`Organizar playlist ${playlist.title}`}>
            <Button variant="outline" className="min-h-11" disabled={playlistIndex === 0} onClick={() => void onMovePlaylist(playlist.id, -1)}><ArrowUp aria-hidden="true" /> Subir playlist</Button>
            <Button variant="outline" className="min-h-11" disabled={playlistIndex === playlistCount - 1} onClick={() => void onMovePlaylist(playlist.id, 1)}><ArrowDown aria-hidden="true" /> Descer playlist</Button>
            <Button variant="outline" className="min-h-11" onClick={() => void onDeletePlaylist(playlist)}><Trash2 aria-hidden="true" /> Excluir playlist</Button>
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="mb-6 rounded-xl border border-border/60 bg-background/40 p-4">
          <label className="mb-2 block text-sm font-medium" htmlFor={`select-video-${playlist.id}`}>Adicionar vídeo publicado</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
              <SelectTrigger id={`select-video-${playlist.id}`} className="h-11 flex-1" aria-label={`Escolher vídeo para ${playlist.title}`}>
                <SelectValue placeholder="Escolha um vídeo" />
              </SelectTrigger>
              <SelectContent>
                {availableCourses.map((curso) => <SelectItem key={curso.id} value={curso.id}>{curso.titulo}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button
              className="min-h-11 bg-gold text-primary-foreground"
              disabled={!selectedCourseId}
              onClick={() => {
                if (!selectedCourseId) return;
                void onAddVideo(playlist.id, selectedCourseId);
                setSelectedCourseId("");
              }}
            >
              <Plus aria-hidden="true" /> Adicionar à playlist
            </Button>
          </div>
          {!availableCourses.length && <p className="mt-2 text-sm text-muted-foreground">Todos os vídeos publicados já estão nesta playlist.</p>}
        </div>
      )}

      {videos.length ? (
        <ol className="grid gap-6 lg:grid-cols-2">
          {videos.map(({ item, course }, index) => (
            <li key={item.id} className="space-y-2">
              <CourseCard course={course} isAdmin={isAdmin} onDeleteCourse={onDeleteCourse} />
              {isAdmin && (
                <div className="flex flex-wrap gap-2" aria-label={`Ordenar ${course.titulo} na playlist`}>
                  <Button variant="outline" className="min-h-11" disabled={index === 0} onClick={() => void onMoveVideo(playlist.id, item.id, -1)}><ArrowUp aria-hidden="true" /> Subir vídeo</Button>
                  <Button variant="outline" className="min-h-11" disabled={index === videos.length - 1} onClick={() => void onMoveVideo(playlist.id, item.id, 1)}><ArrowDown aria-hidden="true" /> Descer vídeo</Button>
                  <Button variant="ghost" className="min-h-11" onClick={() => void onRemoveVideo(item)}>Remover da playlist</Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl border border-border/60 bg-background/30 p-5 text-muted-foreground">Esta playlist ainda não tem vídeos.</p>
      )}
    </section>
  );
}

function CourseGrid({ courses, isAdmin, onDeleteCourse }: { courses: Curso[]; isAdmin: boolean; onDeleteCourse: (curso: Curso) => Promise<void> }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {courses.map((curso) => <CourseCard key={curso.id} course={curso} isAdmin={isAdmin} onDeleteCourse={onDeleteCourse} />)}
    </div>
  );
}

function CourseCard({ course, isAdmin, onDeleteCourse }: { course: Curso; isAdmin: boolean; onDeleteCourse: (curso: Curso) => Promise<void> }) {
  return (
    <article className="overflow-hidden rounded-xl border border-border/60 bg-card/40">
      <div className="aspect-video bg-muted">
        <iframe className="h-full w-full" src={course.youtube_url} title={course.titulo} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
      </div>
      <div className="p-4">
        <h3 className="font-serif text-lg text-gold">{course.titulo}</h3>
        {course.descricao && <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/80">{course.descricao}</p>}
        {isAdmin && <Button variant="ghost" className="mt-3 min-h-11 px-0 text-muted-foreground hover:text-destructive" onClick={() => void onDeleteCourse(course)}><Trash2 aria-hidden="true" /> Excluir vídeo publicado</Button>}
      </div>
    </article>
  );
}
