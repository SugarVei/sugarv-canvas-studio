-- GoTrue admin updates the password and app metadata in one transaction.
-- Auth never stores the transient seed/proof in the user's JWT-visible metadata.
create table canvas_private.recovery_codes (
  owner_id uuid primary key references auth.users (id) on delete cascade deferrable initially deferred,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$')
);
alter table canvas_private.recovery_codes enable row level security;
alter table canvas_private.recovery_codes force row level security;
revoke all on canvas_private.recovery_codes from public, anon, authenticated, service_role;

create function canvas_private.apply_recovery_marker() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  digest text;
begin
  if new.email !~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
     or new.email is null
     or new.raw_app_meta_data->'canvas_account' is distinct from 'true'::jsonb then
    raise exception 'Invalid Canvas recovery marker' using errcode = '22023';
  end if;
  if new.raw_app_meta_data ? 'canvas_recovery_consume' then
    digest := new.raw_app_meta_data->>'canvas_recovery_consume';
    if new.raw_app_meta_data ? 'canvas_recovery_seed' then
      raise exception 'Conflicting Canvas recovery markers' using errcode = '22023';
    end if;
    delete from canvas_private.recovery_codes c
    where c.owner_id = new.id and c.code_hash = digest;
    if not found then
      raise exception 'Invalid Canvas recovery proof' using errcode = '42501';
    end if;
  else
    digest := new.raw_app_meta_data->>'canvas_recovery_seed';
    if digest is null or digest !~ '^[0-9a-f]{64}$' then
      raise exception 'Invalid Canvas recovery seed' using errcode = '22023';
    end if;
    insert into canvas_private.recovery_codes(owner_id, code_hash) values (new.id, digest);
  end if;
  new.raw_app_meta_data := new.raw_app_meta_data - 'canvas_recovery_seed' - 'canvas_recovery_consume';
  return new;
end;
$$;
revoke all on function canvas_private.apply_recovery_marker() from public, anon, authenticated, service_role;
create trigger canvas_apply_recovery_marker before insert or update of raw_app_meta_data on auth.users
for each row when (new.raw_app_meta_data ?| array['canvas_recovery_seed','canvas_recovery_consume'])
execute function canvas_private.apply_recovery_marker();

create function canvas_private.live_session(owner_id uuid, session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from auth.sessions s where s.user_id = $1 and s.id = $2
      and (s.not_after is null or s.not_after > statement_timestamp())
  );
$$;
revoke all on function canvas_private.live_session(uuid, uuid) from public, anon, authenticated, service_role;

create function canvas_private.current_canvas_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select canvas_private.live_session(auth.uid(), nullif(auth.jwt()->>'session_id', '')::uuid);
$$;
revoke all on function canvas_private.current_canvas_session() from public, anon, authenticated, service_role;
grant execute on function canvas_private.current_canvas_session() to authenticated;

create policy canvas_drafts_require_session on public.canvas_drafts as restrictive
  for all to authenticated
  using ((select canvas_private.current_canvas_session()))
  with check ((select canvas_private.current_canvas_session()));
create policy canvas_components_require_session on public.canvas_components as restrictive
  for all to authenticated
  using ((select canvas_private.current_canvas_session()))
  with check ((select canvas_private.current_canvas_session()));

create function canvas_private.recovery_owner(identity_email text, code_hash text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.owner_id from canvas_private.recovery_codes c join auth.users u on u.id = c.owner_id
  where u.email = $1 and u.email ~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
    and u.raw_app_meta_data->'canvas_account' = 'true'::jsonb and c.code_hash = $2;
$$;
create function canvas_private.recovery_status(owner_id uuid, session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from canvas_private.recovery_codes c where c.owner_id = u.id)
  from auth.users u where u.id = $1 and u.email ~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
    and u.raw_app_meta_data->'canvas_account' = 'true'::jsonb
    and canvas_private.live_session(u.id, $2);
$$;

create function canvas_private.issue_recovery(owner_id uuid, session_id uuid, proof_session_id uuid, code_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  session_count integer;
begin
  if $4 is null or $4 !~ '^[0-9a-f]{64}$' or $2 = $3 then return false; end if;
  -- Use the same lock order as an admin password change: user, sessions, code.
  perform 1 from auth.users u where u.id = $1 and u.email ~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
    and u.raw_app_meta_data->'canvas_account' = 'true'::jsonb for update;
  if not found then return false; end if;
  select count(*) into session_count from (
    select 1 from auth.sessions s where s.user_id = $1 and s.id in ($2, $3)
      and (s.not_after is null or s.not_after > statement_timestamp())
    order by s.id for share
  ) live;
  if session_count <> 2 then return false; end if;
  insert into canvas_private.recovery_codes as c (owner_id,code_hash) values ($1,$4)
  on conflict on constraint recovery_codes_pkey do update set code_hash = excluded.code_hash;
  return true;
end;
$$;

revoke all on function canvas_private.recovery_owner(text,text), canvas_private.recovery_status(uuid,uuid),
  canvas_private.issue_recovery(uuid,uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function canvas_private.recovery_owner(text,text), canvas_private.recovery_status(uuid,uuid),
  canvas_private.issue_recovery(uuid,uuid,uuid,text) to service_role;

create function public.canvas_recovery_owner(identity_email text, code_hash text) returns uuid
language sql stable security invoker set search_path = '' as $$
  select canvas_private.recovery_owner($1,$2);
$$;
create function public.canvas_recovery_status(owner_id uuid, session_id uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select canvas_private.recovery_status($1,$2);
$$;
create function public.canvas_issue_recovery(owner_id uuid, session_id uuid, proof_session_id uuid, code_hash text) returns boolean
language sql volatile security invoker set search_path = '' as $$
  select canvas_private.issue_recovery($1,$2,$3,$4);
$$;

-- Separate recovery capacity from registration in the shared private counter table.
create function public.canvas_allow_recovery(client_key text) returns boolean
language plpgsql volatile security invoker set search_path = '' as $$
declare
  current_hour timestamptz := date_trunc('hour', statement_timestamp(), 'UTC');
  total integer;
begin
  if client_key is null or client_key !~ '^[0-9a-f]{64}$' then return false; end if;
  insert into canvas_private.registration_counts(hour_start,bucket,requests)
  values (current_hour,'recovery-global',0) on conflict (hour_start,bucket) do nothing;
  if found then
    delete from canvas_private.registration_counts where hour_start < current_hour - interval '1 hour';
  end if;
  select requests into strict total from canvas_private.registration_counts
  where hour_start=current_hour and bucket='recovery-global' for update;
  if total>=300 then return false; end if;
  insert into canvas_private.registration_counts as counts(hour_start,bucket,requests)
  values (current_hour,'recovery:' || client_key,1)
  on conflict (hour_start,bucket) do update set requests=counts.requests+1 where counts.requests<12;
  if not found then return false; end if;
  update canvas_private.registration_counts set requests=requests+1
  where hour_start=current_hour and bucket='recovery-global';
  return true;
end;
$$;
revoke all on function public.canvas_recovery_owner(text,text), public.canvas_recovery_status(uuid,uuid),
  public.canvas_issue_recovery(uuid,uuid,uuid,text), public.canvas_allow_recovery(text)
  from public, anon, authenticated, service_role;
grant execute on function public.canvas_recovery_owner(text,text), public.canvas_recovery_status(uuid,uuid),
  public.canvas_issue_recovery(uuid,uuid,uuid,text), public.canvas_allow_recovery(text) to service_role;
