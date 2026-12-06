create table public.canvas_drafts (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  project jsonb not null check (jsonb_typeof(project) = 'object'),
  revision bigint not null default 1 check (revision > 0)
);

create table public.canvas_components (
  owner_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (length(btrim(id)) > 0),
  component jsonb not null check (jsonb_typeof(component) = 'object'),
  primary key (owner_id, id)
);

alter table public.canvas_drafts enable row level security;
alter table public.canvas_drafts force row level security;
alter table public.canvas_components enable row level security;
alter table public.canvas_components force row level security;

revoke all on table public.canvas_drafts, public.canvas_components
  from public, anon, authenticated, service_role;
grant select, insert, update on table public.canvas_drafts, public.canvas_components
  to authenticated;

create policy canvas_drafts_select_own on public.canvas_drafts
  for select to authenticated using (owner_id = (select auth.uid()));
create policy canvas_drafts_insert_own on public.canvas_drafts
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy canvas_drafts_update_own on public.canvas_drafts
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy canvas_components_select_own on public.canvas_components
  for select to authenticated using (owner_id = (select auth.uid()));
create policy canvas_components_insert_own on public.canvas_components
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy canvas_components_update_own on public.canvas_components
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
