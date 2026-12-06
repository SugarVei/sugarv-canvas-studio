create table public.canvas_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  avatar text not null check (
    case when avatar like 'preset:%' then avatar ~ '^preset:(0[1-9]|[12][0-9]|3[0-5])$'
    when octet_length(avatar) between 51 and 174787
      and avatar ~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$'
      and (length(avatar)-23)%4=0 then
      octet_length(decode(substr(avatar,24),'base64')) between 20 and 131072
      and substr(decode(substr(avatar,24,16),'base64'),1,4) = '\x52494646'::bytea
      and substr(decode(substr(avatar,24,16),'base64'),9,4) = '\x57454250'::bytea
    else false end
  )
);
alter table public.canvas_profiles enable row level security;
alter table public.canvas_profiles force row level security;
revoke all on public.canvas_profiles from public, anon, authenticated, service_role;
grant select, insert, update on public.canvas_profiles to authenticated;

create policy canvas_profiles_read_own on public.canvas_profiles for select to authenticated
  using (owner_id=(select auth.uid()));
create policy canvas_profiles_insert_own on public.canvas_profiles for insert to authenticated
  with check (owner_id=(select auth.uid()));
create policy canvas_profiles_update_own on public.canvas_profiles for update to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy canvas_profiles_require_session on public.canvas_profiles as restrictive for all to authenticated
  using ((select canvas_private.current_canvas_session()))
  with check ((select canvas_private.current_canvas_session()));

create function canvas_private.workspace_session() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',u.id,'email',u.raw_app_meta_data->>'canvas_email',
                            'handle',u.raw_app_meta_data->>'canvas_handle')
  from auth.users u
  where u.id=(select auth.uid()) and (select canvas_private.current_canvas_session());
$$;
revoke all on function canvas_private.workspace_session() from public, anon, authenticated, service_role;
grant execute on function canvas_private.workspace_session() to authenticated;

-- A parsed SQL body binds the private implementation at migration time. The caller
-- needs EXECUTE on that function, without gaining USAGE on the private schema.
create function public.canvas_workspace_session() returns jsonb
language sql stable security invoker set search_path=''
return canvas_private.workspace_session();
revoke all on function public.canvas_workspace_session() from public, anon, authenticated, service_role;
grant execute on function public.canvas_workspace_session() to authenticated;
