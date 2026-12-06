-- Run with a database administration connection. All fixtures are rolled back.
begin;
set local plpgsql.check_asserts = on;

do $test$
declare
  owner uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  proof_sid uuid := gen_random_uuid();
  email_address text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','') || '@canvas.sugarv.invalid';
  seed text := repeat('a',64);
  rotated text := repeat('b',64);
  written integer;
begin
  insert into auth.users (id,email,raw_app_meta_data,encrypted_password)
    values (owner,email_address,'{}','initial-fixture-only');
  -- GoTrue performs the metadata update inside its admin-create transaction.
  update auth.users set raw_app_meta_data=jsonb_build_object('canvas_account',true,'canvas_recovery_seed',seed)
    where id=owner;
  assert not exists (select 1 from auth.users where id=owner and raw_app_meta_data ? 'canvas_recovery_seed');
  insert into auth.sessions (id,user_id) values (sid,owner),(proof_sid,owner);

  set local role service_role;
  assert public.canvas_recovery_owner(email_address,seed)=owner;
  assert public.canvas_recovery_status(owner,sid) is true;
  assert public.canvas_issue_recovery(owner,sid,sid,rotated) is false;
  assert public.canvas_issue_recovery(owner,sid,proof_sid,rotated) is true;
  assert public.canvas_recovery_owner(email_address,seed) is null;
  assert public.canvas_recovery_owner(email_address,rotated)=owner;
  reset role;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'session_id',sid)::text,true);
  set local role authenticated;
  insert into public.canvas_drafts(owner_id,project) values(owner,'{}');
  insert into public.canvas_components(owner_id,id,component) values(owner,'qa','{}');
  assert exists(select 1 from public.canvas_drafts where owner_id=owner);
  assert exists(select 1 from public.canvas_components where owner_id=owner);
  begin
    perform public.canvas_recovery_owner(email_address,rotated);
    raise exception 'An authenticated client could call a privileged RPC';
  exception when insufficient_privilege then null; end;
  reset role;

  begin
    -- GoTrue writes the password and revokes sessions before checking app metadata.
    update auth.users set encrypted_password='rejected-fixture-only' where id=owner;
    delete from auth.sessions where user_id=owner;
    update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_recovery_consume',seed)
      where id=owner;
    raise exception 'An old recovery code succeeded';
  exception when insufficient_privilege then null; end;
  assert (select encrypted_password='initial-fixture-only' from auth.users where id=owner);
  assert (select count(*)=2 from auth.sessions where user_id=owner);

  update auth.users set encrypted_password='accepted-fixture-only' where id=owner;
  delete from auth.sessions where user_id=owner;
  update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_recovery_consume',rotated)
    where id=owner;
  assert not exists(select 1 from auth.users where id=owner and raw_app_meta_data ? 'canvas_recovery_consume');
  begin
    update auth.users set raw_app_meta_data=raw_app_meta_data || jsonb_build_object('canvas_recovery_consume',rotated)
      where id=owner;
    raise exception 'Replaying a consumed recovery code succeeded';
  exception when insufficient_privilege then null; end;

  set local role service_role;
  assert public.canvas_recovery_owner(email_address,rotated) is null;
  assert public.canvas_recovery_status(owner,sid) is null;
  assert public.canvas_issue_recovery(owner,sid,proof_sid,seed) is false;
  reset role;
  set local role authenticated;
  assert not exists(select 1 from public.canvas_drafts where owner_id=owner);
  assert not exists(select 1 from public.canvas_components where owner_id=owner);
  update public.canvas_drafts set revision=2 where owner_id=owner;
  get diagnostics written=row_count;
  assert written=0;
  update public.canvas_components set component='{}' where owner_id=owner;
  get diagnostics written=row_count;
  assert written=0;
  begin
    insert into public.canvas_components(owner_id,id,component) values(owner,'revoked','{}');
    raise exception 'A revoked session inserted a component';
  exception when insufficient_privilege then null; end;
  reset role;
end;
$test$;
rollback;
