-- Bíblia Estúdios: Monitores + Playlists
-- Rode este roteiro uma vez no SQL Editor do projeto Supabase já usado pelo site.
-- Ele não altera nem apaga profiles, cursos, cadernos ou outros dados existentes.

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and nivel_admin = 'admin'
  );
$$;

revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to authenticated;

-- Registra somente página, tipo de ação, data e pequenos detalhes como títulos.
-- Não registra conteúdo de cadernos, respostas ou mensagens privadas.
create table if not exists public.site_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  path text not null default '/',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists site_activity_created_at_idx
  on public.site_activity (created_at desc);
create index if not exists site_activity_user_created_at_idx
  on public.site_activity (user_id, created_at desc);

grant select, insert on public.site_activity to authenticated;
grant all on public.site_activity to service_role;
alter table public.site_activity enable row level security;

drop policy if exists "Usuarios registram propria atividade" on public.site_activity;
create policy "Usuarios registram propria atividade"
on public.site_activity for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Administrador le atividades" on public.site_activity;
create policy "Administrador le atividades"
on public.site_activity for select
to authenticated
using (public.is_site_admin());

create table if not exists public.course_playlists (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.course_playlists to authenticated;
grant all on public.course_playlists to service_role;
alter table public.course_playlists enable row level security;

drop policy if exists "Usuarios leem playlists" on public.course_playlists;
create policy "Usuarios leem playlists"
on public.course_playlists for select
to authenticated
using (true);

drop policy if exists "Administrador cria playlists" on public.course_playlists;
create policy "Administrador cria playlists"
on public.course_playlists for insert
to authenticated
with check (public.is_site_admin());

drop policy if exists "Administrador atualiza playlists" on public.course_playlists;
create policy "Administrador atualiza playlists"
on public.course_playlists for update
to authenticated
using (public.is_site_admin())
with check (public.is_site_admin());

drop policy if exists "Administrador exclui playlists" on public.course_playlists;
create policy "Administrador exclui playlists"
on public.course_playlists for delete
to authenticated
using (public.is_site_admin());

create table if not exists public.course_playlist_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.course_playlists(id) on delete cascade,
  curso_id uuid not null references public.cursos(id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (playlist_id, curso_id)
);

create index if not exists course_playlist_items_order_idx
  on public.course_playlist_items (playlist_id, position);

grant select, insert, update, delete on public.course_playlist_items to authenticated;
grant all on public.course_playlist_items to service_role;
alter table public.course_playlist_items enable row level security;

drop policy if exists "Usuarios leem videos das playlists" on public.course_playlist_items;
create policy "Usuarios leem videos das playlists"
on public.course_playlist_items for select
to authenticated
using (true);

drop policy if exists "Administrador adiciona videos as playlists" on public.course_playlist_items;
create policy "Administrador adiciona videos as playlists"
on public.course_playlist_items for insert
to authenticated
with check (public.is_site_admin());

drop policy if exists "Administrador ordena videos das playlists" on public.course_playlist_items;
create policy "Administrador ordena videos das playlists"
on public.course_playlist_items for update
to authenticated
using (public.is_site_admin())
with check (public.is_site_admin());

drop policy if exists "Administrador remove videos das playlists" on public.course_playlist_items;
create policy "Administrador remove videos das playlists"
on public.course_playlist_items for delete
to authenticated
using (public.is_site_admin());

-- Se todos os comandos terminaram sem erro, as três linhas abaixo devem aparecer.
select 'site_activity pronta' as status, count(*) as registros from public.site_activity
union all
select 'course_playlists pronta', count(*) from public.course_playlists
union all
select 'course_playlist_items pronta', count(*) from public.course_playlist_items;
