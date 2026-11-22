import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { AdminMonitors } from "@/components/admin-monitors";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/monitores")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Monitores — Bíblia Estúdios" },
      { name: "description", content: "Métricas gerais e histórico individual de atividades dos alunos nas últimas 24 horas." },
      { property: "og:title", content: "Monitores — Bíblia Estúdios" },
      { property: "og:description", content: "Acompanhe as atividades recentes dos alunos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MonitoresPage,
});

function MonitoresPage() {
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();
  const isAdmin = profile?.nivel_admin === "admin";

  useEffect(() => {
    if (loading) return;
    if (!user) navigate({ to: "/login" });
    else if (profile && !isAdmin) navigate({ to: "/dashboard" });
  }, [isAdmin, loading, navigate, profile, user]);

  if (loading || !isAdmin) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Verificando acesso...</div>;
  }

  return (
    <div className="min-h-screen md:flex">
      <AppSidebar />
      <main className="w-full flex-1 px-4 py-8 md:px-10">
        <div className="mx-auto max-w-6xl"><AdminMonitors /></div>
      </main>
    </div>
  );
}
