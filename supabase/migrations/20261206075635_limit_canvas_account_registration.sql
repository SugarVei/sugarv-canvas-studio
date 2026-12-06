create schema canvas_private;
revoke all on schema canvas_private from public, anon, authenticated, service_role;
grant usage on schema canvas_private to service_role;

create table canvas_private.registration_counts (
  hour_start timestamptz not null,
  bucket text not null,
  requests integer not null check (requests between 0 and 300),
  primary key (hour_start, bucket)
);
alter table canvas_private.registration_counts enable row level security;
alter table canvas_private.registration_counts force row level security;
revoke all on table canvas_private.registration_counts from public, anon, authenticated, service_role;
grant select, insert, delete, update (requests) on table canvas_private.registration_counts to service_role;

create function public.canvas_allow_registration(client_key text) returns boolean
language plpgsql volatile security invoker set search_path = '' as $$
declare
  current_hour timestamptz := date_trunc('hour', statement_timestamp(), 'UTC');
  global_requests integer;
begin
  if client_key is null or client_key !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  insert into canvas_private.registration_counts (hour_start, bucket, requests)
  values (current_hour, 'global', 0)
  on conflict (hour_start, bucket) do nothing;
  if found then
    -- Only the first request in each hour prunes expired client hashes.
    delete from canvas_private.registration_counts
    where hour_start < current_hour - interval '1 hour';
  end if;

  -- All reservations for this hour take the same lock before checking either limit.
  select requests into strict global_requests from canvas_private.registration_counts
  where hour_start = current_hour and bucket = 'global' for update;
  if global_requests >= 300 then
    return false;
  end if;

  insert into canvas_private.registration_counts as counts (hour_start, bucket, requests)
  values (current_hour, client_key, 1)
  on conflict (hour_start, bucket) do update
    set requests = counts.requests + 1
    where counts.requests < 12;
  if not found then
    return false;
  end if;

  update canvas_private.registration_counts set requests = requests + 1
  where hour_start = current_hour and bucket = 'global';
  return true;
end;
$$;
revoke all on function public.canvas_allow_registration(text) from public, anon, authenticated, service_role;
grant execute on function public.canvas_allow_registration(text) to service_role;
