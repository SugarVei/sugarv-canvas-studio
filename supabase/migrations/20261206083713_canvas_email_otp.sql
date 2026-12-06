create table canvas_private.email_challenges (
  purpose text not null check (purpose in ('signup','reset','bind')),
  mailbox text not null,
  ticket uuid not null unique default gen_random_uuid(),
  code_hash text check (code_hash ~ '^[0-9a-f]{64}$'),
  owner_id uuid references auth.users(id) on delete cascade,
  session_id uuid,
  created_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  verified boolean not null default false,
  primary key (purpose, mailbox)
);
create index email_challenges_owner on canvas_private.email_challenges(owner_id) where owner_id is not null;
create index email_challenges_created on canvas_private.email_challenges(created_at);
alter table canvas_private.email_challenges enable row level security;
alter table canvas_private.email_challenges force row level security;
revoke all on canvas_private.email_challenges from public, anon, authenticated, service_role;

create function canvas_private.email_alias(mailbox text) returns text
language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to($1,'UTF8')),'hex') || '@canvas-email.sugarv.invalid';
$$;
revoke all on function canvas_private.email_alias(text) from public, anon, authenticated, service_role;

-- The JWT must still refer to a live session and its user must belong to Canvas.
create or replace function canvas_private.current_canvas_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u where u.id=auth.uid()
      and u.raw_app_meta_data->'canvas_account'='true'::jsonb
      and (u.email ~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
           or u.email=canvas_private.email_alias(u.raw_app_meta_data->>'canvas_email'))
      and canvas_private.live_session(u.id,nullif(auth.jwt()->>'session_id','')::uuid)
  );
$$;

create function canvas_private.email_begin(purpose text, mailbox text, code_hash text, owner_id uuid, session_id uuid, proof_session_id uuid, client_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  hour_start_at timestamptz := date_trunc('hour',statement_timestamp(),'UTC');
  at_time timestamptz := statement_timestamp();
  count_global integer;
  recipient_owner uuid;
  eligible boolean;
  destination text;
  new_ticket uuid;
begin
  if $1 is null or $1 not in ('signup','reset','bind') or $2 is null or $2<>lower(btrim($2))
     or octet_length($2)>254 or $2 !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or $2 ~ '[[:cntrl:]]|[.]invalid$' or $3 is null or $3 !~ '^[0-9a-f]{64}$'
     or $7 is null or $7 !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state','skip');
  end if;
  if $1='bind' then
    perform 1 from auth.users u where u.id=$4 and u.raw_app_meta_data->'canvas_account'='true'::jsonb
      and u.email ~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$' for share;
    if not found or $5=$6 or not canvas_private.live_session($4,$5) or not canvas_private.live_session($4,$6) then
      return jsonb_build_object('state','auth');
    end if;
  elsif $4 is not null or $5 is not null or $6 is not null then
    return jsonb_build_object('state','auth');
  end if;
  -- One hourly lock serializes rate and cooldown checks, including concurrent resends.
  insert into canvas_private.registration_counts(hour_start,bucket,requests)
    values(hour_start_at,'email-global',0) on conflict (hour_start,bucket) do nothing;
  if found then
    delete from canvas_private.email_challenges c where c.created_at < at_time - interval '10 minutes';
    delete from canvas_private.registration_counts c where c.hour_start < hour_start_at - interval '1 hour';
  end if;
  select c.requests into strict count_global from canvas_private.registration_counts c
    where c.hour_start=hour_start_at and c.bucket='email-global' for update;
  if exists(select 1 from canvas_private.email_challenges c where c.mailbox=$2 and c.purpose=$1
            and c.created_at > at_time-interval '60 seconds') then
    return jsonb_build_object('state','cooldown');
  end if;
  if count_global>=300 then return jsonb_build_object('state','limit'); end if;
  insert into canvas_private.registration_counts as counts(hour_start,bucket,requests)
    values(hour_start_at,'email-client:' || $7,1)
    on conflict (hour_start,bucket) do update set requests=counts.requests+1 where counts.requests<12;
  if not found then return jsonb_build_object('state','limit'); end if;
  update canvas_private.registration_counts c set requests=c.requests+1 where c.hour_start=hour_start_at and c.bucket='email-global';

  destination:=canvas_private.email_alias($2);
  select u.id into recipient_owner from auth.users u where u.email=destination
    and u.raw_app_meta_data->'canvas_account'='true'::jsonb and u.raw_app_meta_data->>'canvas_email'=$2;
  eligible:=case when $1='reset' then recipient_owner is not null
                 else not exists(select 1 from auth.users u where u.email=destination) end;

  insert into canvas_private.email_challenges(purpose,mailbox,code_hash,owner_id,session_id,ticket,created_at)
  values($1,$2,case when eligible then $3 end,case when $1='bind' then $4 when $1='reset' then recipient_owner end,
         case when $1='bind' then $5 end,gen_random_uuid(),at_time)
  on conflict on constraint email_challenges_pkey do update set
    code_hash=excluded.code_hash, owner_id=excluded.owner_id, session_id=excluded.session_id, ticket=excluded.ticket,
    created_at=excluded.created_at, attempts=0, verified=false
  returning ticket into new_ticket;
  if not eligible then return jsonb_build_object('state','skip'); end if;
  return jsonb_build_object('state','send','ticket',new_ticket);
end;
$$;

create function canvas_private.email_prepare(purpose text, mailbox text, code_hash text, owner_id uuid, session_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  challenge canvas_private.email_challenges%rowtype;
begin
  select c.* into challenge from canvas_private.email_challenges c
    where c.purpose=$1 and c.mailbox=$2 for update;
  if not found or challenge.code_hash is null or challenge.attempts>=5
     or challenge.created_at <= statement_timestamp() - interval '10 minutes' then return null; end if;
  if $1='bind' then
    if $4 is distinct from challenge.owner_id or $5 is distinct from challenge.session_id
       or not canvas_private.live_session($4,$5) then return null; end if;
  elsif $4 is not null or $5 is not null then return null; end if;
  if $3 is distinct from challenge.code_hash then
    update canvas_private.email_challenges c set attempts=c.attempts+1 where c.ticket=challenge.ticket;
    return null;
  end if;
  update canvas_private.email_challenges c set verified=true where c.ticket=challenge.ticket;
  return jsonb_build_object('ticket',challenge.ticket,'owner_id',challenge.owner_id);
end;
$$;

create function canvas_private.apply_email_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  challenge canvas_private.email_challenges%rowtype;
  proof uuid := (new.raw_app_meta_data->>'canvas_email_proof')::uuid;
begin
  update canvas_private.email_challenges c set code_hash=null, verified=false
  where c.ticket=proof and c.verified and c.code_hash is not null and c.attempts<5
    and c.created_at>statement_timestamp()-interval '10 minutes' returning c.* into challenge;
  if not found or new.raw_app_meta_data->'canvas_account' is distinct from 'true'::jsonb
     or new.raw_app_meta_data->>'canvas_email' is distinct from challenge.mailbox
     or new.email is distinct from canvas_private.email_alias(challenge.mailbox)
     or (challenge.purpose in ('reset','bind') and new.id is distinct from challenge.owner_id)
     or (challenge.purpose='bind' and not canvas_private.live_session(new.id,challenge.session_id)) then
    raise exception 'Invalid Canvas email verification' using errcode='42501';
  end if;
  if (challenge.purpose='signup' and tg_op='UPDATE' and old.raw_app_meta_data->'canvas_account'='true'::jsonb)
     or (challenge.purpose='reset' and (tg_op<>'UPDATE' or old.raw_app_meta_data->>'canvas_email' is distinct from challenge.mailbox))
     or (challenge.purpose='bind' and (tg_op<>'UPDATE' or old.raw_app_meta_data ? 'canvas_email'
         or old.raw_app_meta_data->'canvas_account' is distinct from 'true'::jsonb)) then
    raise exception 'Canvas email verification purpose mismatch' using errcode='42501';
  end if;
  if challenge.purpose='bind' then delete from canvas_private.recovery_codes c where c.owner_id=new.id; end if;
  new.raw_app_meta_data:=new.raw_app_meta_data - 'canvas_email_proof';
  return new;
end;
$$;
revoke all on function canvas_private.apply_email_proof() from public, anon, authenticated, service_role;
create trigger canvas_apply_email_proof before insert or update of raw_app_meta_data on auth.users
for each row when (new.raw_app_meta_data ? 'canvas_email_proof')
execute function canvas_private.apply_email_proof();

-- Admin creation initially inserts the user, then applies trusted metadata in the
-- same transaction. Check the final user row, preventing public signup from parking an alias.
create function canvas_private.check_identity_namespace() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  u record;
begin
  select email, raw_app_meta_data into u from auth.users where id=new.id;
  if not found then return null; end if;
  if u.email like '%@canvas-email.sugarv.invalid' then
    if u.raw_app_meta_data->'canvas_account' is distinct from 'true'::jsonb
       or u.email is distinct from canvas_private.email_alias(u.raw_app_meta_data->>'canvas_email') then
      raise exception 'Reserved Canvas identity' using errcode='23514';
    end if;
  elsif u.email like '%@canvas.sugarv.invalid' then
    if u.raw_app_meta_data->'canvas_account' is distinct from 'true'::jsonb
       or u.email !~ '^[0-9a-f]{64}@canvas[.]sugarv[.]invalid$'
       or u.raw_app_meta_data ? 'canvas_email' then
      raise exception 'Reserved Canvas identity' using errcode='23514';
    end if;
  elsif u.raw_app_meta_data->'canvas_account' = 'true'::jsonb then
    raise exception 'Invalid Canvas identity' using errcode='23514';
  end if;
  return null;
end;
$$;
revoke all on function canvas_private.check_identity_namespace() from public, anon, authenticated, service_role;
create constraint trigger canvas_check_identity_namespace after insert or update of email,raw_app_meta_data on auth.users
deferrable initially deferred for each row
when (new.email like '%@canvas-email.sugarv.invalid' or new.email like '%@canvas.sugarv.invalid'
      or new.raw_app_meta_data->'canvas_account' = 'true'::jsonb)
execute function canvas_private.check_identity_namespace();

revoke all on function canvas_private.email_begin(text,text,text,uuid,uuid,uuid,text),
  canvas_private.email_prepare(text,text,text,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function canvas_private.email_begin(text,text,text,uuid,uuid,uuid,text),
  canvas_private.email_prepare(text,text,text,uuid,uuid) to service_role;

create function public.canvas_email_begin(purpose text, mailbox text, code_hash text, owner_id uuid, session_id uuid, proof_session_id uuid, client_key text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select canvas_private.email_begin($1,$2,$3,$4,$5,$6,$7);
$$;
create function public.canvas_email_prepare(purpose text, mailbox text, code_hash text, owner_id uuid, session_id uuid)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select canvas_private.email_prepare($1,$2,$3,$4,$5);
$$;
revoke all on function public.canvas_email_begin(text,text,text,uuid,uuid,uuid,text),
  public.canvas_email_prepare(text,text,text,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.canvas_email_begin(text,text,text,uuid,uuid,uuid,text),
  public.canvas_email_prepare(text,text,text,uuid,uuid) to service_role;
