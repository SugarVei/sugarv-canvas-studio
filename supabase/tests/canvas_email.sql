-- All users, sessions, messages and counters created in this test are rolled back.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  person uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  active uuid := gen_random_uuid();
  confirmation uuid := gen_random_uuid();
  visitor_session uuid := gen_random_uuid();
  address text := gen_random_uuid()::text || '@example.com';
  new_address text := gen_random_uuid()::text || '@example.com';
  bad_address text := gen_random_uuid()::text || '@example.com';
  legacy text := encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex') || '@canvas.sugarv.invalid';
  new_alias text := canvas_private.email_alias(address);
  signin_alias text := canvas_private.email_alias(new_address);
  good text := repeat('a',64);
  bad text := repeat('b',64);
  client text := encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
  result jsonb;
  t uuid;
begin
  -- Untrusted raw_user_meta_data is intentionally never consulted.
  begin
    insert into auth.users(id,email,raw_app_meta_data) values (gen_random_uuid(),new_alias,'{}');
    set constraints auth.canvas_check_identity_namespace immediate;
    raise exception 'Public signup could reserve an alias';
  exception when check_violation then null; end;
  insert into auth.users(id,email,raw_app_meta_data) values(person,legacy,'{}');
  update auth.users set raw_app_meta_data=jsonb_build_object('canvas_account',true,'canvas_recovery_seed',good) where id=person;
  insert into auth.users(id,email,raw_app_meta_data) values(guest,bad_address,'{}');
  insert into auth.sessions(id,user_id) values(active,person),(confirmation,person),(visitor_session,guest);
  set constraints auth.canvas_check_identity_namespace immediate;
  set constraints auth.canvas_check_identity_namespace deferred;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',guest,'session_id',visitor_session)::text,true);
  set local role authenticated;
  begin
    insert into public.canvas_drafts(owner_id,project) values(guest,'{}');
    raise exception 'A different application account gained access to Canvas';
  exception when insufficient_privilege then null; end;
  begin
    perform public.canvas_email_begin('signup',address,good,null,null,null,client);
    raise exception 'An ordinary client could request an OTP via RPC';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role service_role;
  assert public.canvas_email_begin('reset',bad_address,good,null,null,null,client)->>'state'='skip';
  assert public.canvas_email_begin('reset',bad_address,good,null,null,null,client)->>'state'='cooldown';
  assert public.canvas_email_prepare('reset',bad_address,good,null,null) is null;
  assert public.canvas_email_begin('bind',address,good,person,active,active,client)->>'state'='auth';
  result:=public.canvas_email_begin('bind',address,good,person,active,confirmation,client);
  assert result->>'state'='send';
  assert public.canvas_email_prepare('reset',address,good,null,null) is null;
  assert public.canvas_email_prepare('bind',address,good,person,confirmation) is null;
  assert public.canvas_email_prepare('bind',address,good,guest,visitor_session) is null;
  result:=public.canvas_email_prepare('bind',address,good,person,active);
  assert (result->>'owner_id')::uuid=person;
  t:=(result->>'ticket')::uuid;
  reset role;
  -- GoTrue updates the email, then the app metadata, in one transaction.
  update auth.users set email=new_alias where id=person;
  update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_email',address,'canvas_email_proof',t) where id=person;
  set constraints auth.canvas_check_identity_namespace immediate;
  set constraints auth.canvas_check_identity_namespace deferred;
  assert not exists(select 1 from canvas_private.recovery_codes where owner_id=person);
  assert not exists(select 1 from auth.users where id=person and raw_app_meta_data ? 'canvas_email_proof');
  begin
    update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_email_proof',t) where id=person;
    raise exception 'Bind ticket was replayed';
  exception when insufficient_privilege then null; end;
  set local role service_role;
  assert public.canvas_email_begin('signup',address,good,null,null,null,client)->>'state'='skip';
  assert public.canvas_email_begin('reset',address,good,null,null,null,client)->>'state'='send';
  for i in 1..5 loop
    assert public.canvas_email_prepare('reset',address,bad,null,null) is null;
  end loop;
  assert public.canvas_email_prepare('reset',address,good,null,null) is null;
  assert public.canvas_email_begin('signup',new_address,good,null,null,null,client)->>'state'='send';
  result:=public.canvas_email_prepare('signup',new_address,good,null,null);
  assert result->>'owner_id' is null and result->>'ticket' is not null;
  t:=(result->>'ticket')::uuid;
  reset role;
  insert into auth.users(id,email,raw_app_meta_data) values (gen_random_uuid(),signin_alias,'{}');
  update auth.users set raw_app_meta_data=jsonb_build_object('canvas_account',true,'canvas_email',new_address,'canvas_email_proof',t)
    where email=signin_alias;
  set constraints auth.canvas_check_identity_namespace immediate;
  set constraints auth.canvas_check_identity_namespace deferred;
  -- Only this test fixture's timestamp moves, preserving wall-clock semantics in production.
  update canvas_private.email_challenges set created_at=statement_timestamp()-interval '11 minutes', attempts=0
    where mailbox=address and purpose='reset';
  set local role service_role;
  assert public.canvas_email_prepare('reset',address,good,null,null) is null;
  assert public.canvas_email_begin('reset',address,good,null,null,null,client)->>'state'='send';
  result:=public.canvas_email_prepare('reset',address,good,null,null);
  assert (result->>'owner_id')::uuid=person;
  t:=(result->>'ticket')::uuid;
  reset role;
  update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_email_proof',t) where id=person;
  begin
    update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_email_proof',t) where id=person;
    raise exception 'Password reset ticket was replayed';
  exception when insufficient_privilege then null; end;
  set local role service_role;
  assert public.canvas_email_begin('reset',address,good,null,null,null,client)->>'state'='cooldown';
  assert public.canvas_email_prepare('reset',address,good,null,null) is null;
  reset role;
  set constraints auth.canvas_check_identity_namespace immediate;
end;
$test$;
rollback;
