-- Synthetic auth records and profiles are rolled back at the end of this test.
begin;
set local plpgsql.check_asserts=on;
do $profile$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid();
  sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sg uuid:=gen_random_uuid();
  mailbox text:=gen_random_uuid()::text || '@example.org';
  avatar_image text:='data:image/webp;base64,UklGRjwAAABXRUJQVlA4IDAAAADwAQCdASoCAAIAAUAmJaACdLoB+AAETAAA/vDXA/9QZ8gz5Bn6qX/ylXgsbm+AAAA=';
  changed integer;
  info jsonb;
begin
  insert into auth.users(id,email,raw_app_meta_data) values
    (a,canvas_private.email_alias(mailbox),jsonb_build_object('canvas_account',true,'canvas_email',mailbox)),
    (b,encode(sha256(convert_to(b::text,'UTF8')),'hex') || '@canvas.sugarv.invalid',
       jsonb_build_object('canvas_account',true,'canvas_handle','test-legacy')),
    (guest,gen_random_uuid()::text || '@example.org','{}');
  insert into auth.sessions(id,user_id) values (sa,a),(sb,b),(sg,guest);
  set constraints auth.canvas_check_identity_namespace immediate;
  set local role anon;
  begin
    perform public.canvas_workspace_session();
    raise exception 'Anonymous client could call session verification';
  exception when insufficient_privilege then null; end;
  begin
    perform avatar from public.canvas_profiles;
    raise exception 'Anonymous client could access profiles';
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa)::text,true);
  set local role authenticated;
  info:=public.canvas_workspace_session();
  assert info=jsonb_build_object('id',a,'email',mailbox,'handle',null);
  insert into public.canvas_profiles(owner_id,avatar) values(a,'preset:01');
  insert into public.canvas_profiles(owner_id,avatar) values(a,avatar_image)
    on conflict(owner_id) do update set avatar=excluded.avatar;
  assert (select avatar=avatar_image from public.canvas_profiles where owner_id=a);
  begin
    update public.canvas_profiles set avatar='preset:36' where owner_id=a;
    raise exception 'Out-of-range preset was accepted';
  exception when check_violation then null; end;
  begin
    update public.canvas_profiles set avatar='data:image/svg+xml,<svg/>' where owner_id=a;
    raise exception 'Non-WebP data was accepted';
  exception when check_violation then null; end;
  begin
    update public.canvas_profiles set avatar=avatar_image || repeat('a',174787) where owner_id=a;
    raise exception 'Oversize image was accepted';
  exception when check_violation then null; end;
  begin
    update public.canvas_profiles set owner_id=b where owner_id=a;
    raise exception 'Changing avatar owner succeeded';
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',sb)::text,true);
  set local role authenticated;
  assert public.canvas_workspace_session()=jsonb_build_object('id',b,'email',null,'handle','test-legacy');
  assert not exists(select 1 from public.canvas_profiles where owner_id=a);
  update public.canvas_profiles set avatar='preset:02' where owner_id=a;
  get diagnostics changed=row_count;
  assert changed=0;
  begin
    insert into public.canvas_profiles(owner_id,avatar) values(a,'preset:02');
    raise exception 'Foreign avatar insertion succeeded';
  exception when insufficient_privilege then null; end;
  insert into public.canvas_profiles(owner_id,avatar) values(b,'preset:35');
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',guest,'session_id',sg)::text,true);
  set local role authenticated;
  assert public.canvas_workspace_session() is null;
  begin
    insert into public.canvas_profiles(owner_id,avatar) values(guest,'preset:02');
    raise exception 'Another application user could create a Canvas profile';
  exception when insufficient_privilege then null; end;
  reset role;
  delete from auth.sessions where id=sa;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa)::text,true);
  set local role authenticated;
  assert public.canvas_workspace_session() is null;
  assert not exists(select 1 from public.canvas_profiles where owner_id=a);
  update public.canvas_profiles set avatar='preset:03' where owner_id=a;
  get diagnostics changed=row_count;
  assert changed=0;
  begin
    insert into public.canvas_profiles(owner_id,avatar) values(a,'preset:02') on conflict(owner_id) do update set avatar=excluded.avatar;
    raise exception 'Revoked session could upsert an avatar';
  exception when insufficient_privilege then null; end;
  reset role;
end;
$profile$;
rollback;
