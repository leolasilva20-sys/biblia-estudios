import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowLeft, Clock3, Eye, MousePointerClick, RefreshCw, UserRound, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  activityCutoff,
  activityDescription,
  isMissingDatabaseObject,
  summarizeActivity,
  type ActivityEvent,
} from "@/lib/activity";
import { Button } from "@/components/ui/button";

type ActivityProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

type MonitorEvent = ActivityEvent & { profile: ActivityProfile | null };

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function profileName(profile: ActivityProfile | null): string {
  return profile?.full_name?.trim() || profile?.email || "Aluno sem nome cadastrado";
}

export function AdminMonitors() {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const {
    data: events = [],
    error,
    isLoading,
    isFetching,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ["admin", "monitores"],
    retry: false,
    refetchInterval: 60_000,
    queryFn: async (): Promise<MonitorEvent[]> => {
      const { data: activity, error: activityError } = await supabase
        .from("site_activity")
        .select("id,user_id,event_type,path,details,created_at")
        .gte("created_at", activityCutoff(new Date()))
        .order("created_at", { ascending: false })
        .limit(1000);
      if (activityError) throw activityError;

      const rows = (activity ?? []) as ActivityEvent[];
      const userIds = [...new Set(rows.map((event) => event.user_id))];
      if (!userIds.length) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id,full_name,email,avatar_url")
        .in("id", userIds);
      const profileMap = new Map(((profiles ?? []) as ActivityProfile[]).map((profile) => [profile.id, profile]));
      return rows.map((event) => ({ ...event, profile: profileMap.get(event.user_id) ?? null }));
    },
  });

  const summary = useMemo(() => summarizeActivity(events), [events]);
  const users = useMemo(() => {
    const grouped = new Map<string, { profile: ActivityProfile | null; events: MonitorEvent[] }>();
    for (const event of events) {
      const current = grouped.get(event.user_id) ?? { profile: event.profile, events: [] };
      current.events.push(event);
      grouped.set(event.user_id, current);
    }
    return [...grouped.entries()].map(([userId, value]) => ({ userId, ...value }));
  }, [events]);
  const selected = users.find((user) => user.userId === selectedUserId);
  const latest = events[0];

  return (
    <div className="space-y-6" aria-labelledby="monitores-title">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <Activity className="h-8 w-8 text-gold" aria-hidden="true" />
            <h1 id="monitores-title" className="font-serif text-3xl gold-text-gradient">Monitores</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">Quem entrou e o que cada aluno abriu nas últimas 24 horas.</p>
        </div>
        <Button onClick={() => void refetch()} disabled={isFetching} className="min-h-11 bg-gold text-primary-foreground hover:opacity-90">
          <RefreshCw className={isFetching ? "animate-spin" : ""} aria-hidden="true" />
          {isFetching ? "Atualizando histórico..." : "Solicitar último histórico"}
        </Button>
      </header>

      <p className="sr-only" aria-live="polite">
        {isFetching ? "Buscando o histórico mais recente." : dataUpdatedAt ? `Histórico atualizado às ${new Date(dataUpdatedAt).toLocaleTimeString("pt-BR")}.` : ""}
      </p>

      {isLoading && <p className="rounded-xl border border-border/60 bg-card/40 p-6 text-muted-foreground">Carregando atividades...</p>}

      {error && (
        <section role="alert" className="rounded-xl border border-gold/40 bg-card/50 p-6">
          <h2 className="font-serif text-xl text-gold">O monitoramento ainda não está ligado</h2>
          <p className="mt-2 text-sm text-foreground/85">
            {isMissingDatabaseObject(error)
              ? "Falta aplicar o roteiro Monitores e Playlists no banco. Depois disso, as novas visitas aparecerão aqui."
              : "Não foi possível ler o histórico agora. Confira sua conexão e tente novamente."}
          </p>
          <Button variant="outline" onClick={() => void refetch()} className="mt-4 min-h-11">Tentar novamente</Button>
        </section>
      )}

      {!isLoading && !error && (
        <>
          <section aria-label="Métricas gerais das últimas 24 horas" className="grid gap-4 sm:grid-cols-3">
            <Metric icon={Users} label="Alunos ativos" value={summary.activeUsers} />
            <Metric icon={Eye} label="Páginas abertas" value={summary.pageViews} />
            <Metric icon={MousePointerClick} label="Outras ações" value={summary.actions} />
          </section>

          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock3 className="h-4 w-4 text-gold" aria-hidden="true" />
            {latest ? `Última atividade: ${formatDateTime(latest.created_at)}` : "Nenhuma atividade registrada neste período."}
          </div>

          {selected ? (
            <section aria-labelledby="historico-individual" className="space-y-5">
              <Button variant="outline" onClick={() => setSelectedUserId(null)} className="min-h-11">
                <ArrowLeft aria-hidden="true" /> Ver todos os alunos
              </Button>
              <div className="rounded-xl border border-gold/30 bg-card/40 p-5">
                <h2 id="historico-individual" className="font-serif text-2xl text-gold">{profileName(selected.profile)}</h2>
                <p className="text-sm text-muted-foreground">{selected.profile?.email ?? "E-mail não disponível"}</p>
                <dl className="mt-5 grid gap-4 sm:grid-cols-3">
                  <IndividualMetric label="Atividades" value={selected.events.length} />
                  <IndividualMetric label="Páginas diferentes" value={new Set(selected.events.map((event) => event.path)).size} />
                  <IndividualMetric label="Primeira atividade no período" value={formatDateTime(selected.events.at(-1)?.created_at ?? selected.events[0]?.created_at ?? "")} />
                </dl>
              </div>
              <section aria-label={`Histórico de ${profileName(selected.profile)}`}>
                <h3 className="mb-3 font-serif text-xl text-gold">Histórico, um evento por vez</h3>
                <ol className="space-y-3">
                  {selected.events.map((event) => (
                    <li key={event.id} className="rounded-xl border border-border/60 bg-card/40 p-4">
                      <p className="font-medium text-foreground">{activityDescription(event)}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(event.created_at)} · {event.path}</p>
                    </li>
                  ))}
                </ol>
              </section>
            </section>
          ) : (
            <section aria-labelledby="alunos-monitorados">
              <h2 id="alunos-monitorados" className="mb-3 font-serif text-2xl text-gold">Atividade por aluno</h2>
              {users.length ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {users.map((user) => {
                    const lastEvent = user.events[0];
                    return (
                      <button
                        key={user.userId}
                        type="button"
                        onClick={() => setSelectedUserId(user.userId)}
                        aria-label={`Ver métricas e histórico de ${profileName(user.profile)}`}
                        className="min-h-36 rounded-xl border border-border/60 bg-card/40 p-5 text-left transition-colors hover:border-gold/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        <span className="flex items-center gap-3">
                          <span className="rounded-full border border-gold/30 bg-gold/10 p-2"><UserRound className="h-5 w-5 text-gold" aria-hidden="true" /></span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-foreground">{profileName(user.profile)}</span>
                            <span className="block truncate text-xs text-muted-foreground">{user.profile?.email}</span>
                          </span>
                        </span>
                        <span className="mt-4 block text-sm text-foreground/85">{lastEvent ? activityDescription(lastEvent) : "Sem atividade"}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{user.events.length} atividades · última às {lastEvent ? new Date(lastEvent.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-border/60 bg-card/40 p-6 text-muted-foreground">Nenhum aluno apareceu nas últimas 24 horas. As próximas visitas serão listadas aqui.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gold/30 bg-card/40 p-5">
      <Icon className="mb-3 h-6 w-6 text-gold" aria-hidden="true" />
      <p className="font-serif text-3xl text-gold">{value}</p>
      <p className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
    </div>
  );
}

function IndividualMetric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg bg-background/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium text-foreground">{value}</dd>
    </div>
  );
}
