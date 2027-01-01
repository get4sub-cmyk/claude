-- 학교 대난투 3D: 학급방/대기실. 테이블은 직접 접근을 막고 아래 함수로만 사용한다.
create table public.rooms (
  code text primary key,
  host_key uuid not null default gen_random_uuid(),
  status text not null default 'lobby' check (status in ('lobby', 'playing')),
  created_at timestamptz not null default now()
);
create table public.players (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  room_code text not null references public.rooms(code) on delete cascade,
  number int,
  name text not null,
  ready boolean not null default false,
  is_bot boolean not null default false,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create unique index players_number on public.players (room_code, number) where not is_bot;
create index players_room on public.players (room_code);
alter table public.rooms enable row level security;
alter table public.players enable row level security;
revoke all on public.rooms, public.players from anon, authenticated;

create function public.create_room() returns json language plpgsql security definer set search_path = '' as $$
declare c text; k uuid; letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  delete from public.rooms where created_at < now() - interval '12 hours';
  if (select count(*) from public.rooms) >= 200 then raise exception '방이 너무 많습니다. 잠시 뒤 다시 해 주세요.'; end if;
  loop
    select string_agg(substr(letters, 1 + floor(random() * length(letters))::int, 1), '') into c from generate_series(1, 6);
    begin
      insert into public.rooms (code) values (c) returning host_key into k;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return json_build_object('code', c, 'host_key', k);
end $$;

create function public.join_room(p_code text, p_number int, p_name text) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; p public.players; n text := btrim(coalesce(p_name, ''));
begin
  select * into r from public.rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception '학급코드를 다시 확인해 주세요.'; end if;
  if p_number is null or p_number < 1 or p_number > 99 then raise exception '번호는 1~99 사이로 입력해 주세요.'; end if;
  if char_length(n) < 1 or char_length(n) > 10 then raise exception '이름은 1~10글자로 입력해 주세요.'; end if;
  select * into p from public.players where room_code = r.code and number = p_number and not is_bot;
  if found then
    -- 새로고침 등으로 끊긴 학생은 같은 번호와 이름으로 10초 뒤 다시 들어온다.
    if p.name <> n or p.seen_at > now() - interval '10 seconds' then
      raise exception '이미 들어와 있는 번호입니다. 잠시 뒤 다시 하거나 선생님께 알려 주세요.';
    end if;
    update public.players set token = gen_random_uuid(), seen_at = now(), ready = false where id = p.id returning * into p;
  else
    if r.status <> 'lobby' then raise exception '게임이 진행 중입니다. 끝난 뒤에 들어와 주세요.'; end if;
    if (select count(*) from public.players where room_code = r.code) >= 40 then raise exception '방이 가득 찼습니다.'; end if;
    insert into public.players (room_code, number, name) values (r.code, p_number, n) returning * into p;
  end if;
  return json_build_object('code', r.code, 'id', p.id, 'token', p.token);
end $$;

-- 방에 들어온 학생(token) 또는 방장(host_key)만 명단을 볼 수 있다. 부를 때마다 접속 표시를 갱신한다.
create function public.room_state(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid;
begin
  select * into r from public.rooms where code = p_code;
  if not found then return null; end if;
  if p_token is not null then
    update public.players set seen_at = now() where room_code = r.code and token = p_token returning id into me;
  end if;
  if me is null and (p_host is null or p_host <> r.host_key) then return null; end if;
  return json_build_object('status', r.status, 'you', me, 'players', coalesce((
    select json_agg(json_build_object('id', id, 'number', number, 'name', name, 'ready', ready, 'bot', is_bot,
             'online', is_bot or seen_at > now() - interval '10 seconds') order by is_bot, number, joined_at)
    from public.players where room_code = r.code), '[]'::json));
end $$;

create function public.set_ready(p_code text, p_token uuid, p_ready boolean) returns void language sql security definer set search_path = '' as $$
  update public.players p set ready = p_ready from public.rooms r
  where p.room_code = p_code and p.token = p_token and r.code = p.room_code and r.status = 'lobby';
$$;
create function public.leave_room(p_code text, p_token uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.players where room_code = p_code and token = p_token;
$$;

create function public.require_host(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.rooms where code = p_code and host_key = p_host for update;
  if not found then raise exception '방장만 할 수 있습니다.'; end if;
end $$;
create function public.host_add_bot(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k int;
begin
  perform public.require_host(p_code, p_host);
  if (select count(*) from public.players where room_code = p_code) >= 40 then raise exception '방이 가득 찼습니다.'; end if;
  select min(i) into k from generate_series(1, 40) i
    where not exists (select 1 from public.players where room_code = p_code and is_bot and name = '봇 ' || i);
  insert into public.players (room_code, name, ready, is_bot) values (p_code, '봇 ' || k, true, true);
end $$;
create function public.host_remove(p_code text, p_host uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  delete from public.players where room_code = p_code and id = p_id;
end $$;
create function public.host_start(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if (select count(*) from public.players where room_code = p_code) < 2 then raise exception '2명 이상이어야 시작할 수 있습니다(봇 포함).'; end if;
  if exists (select 1 from public.players where room_code = p_code and not ready) then raise exception '아직 준비하지 않은 학생이 있습니다.'; end if;
  update public.rooms set status = 'playing' where code = p_code;
end $$;
create function public.host_lobby(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  update public.rooms set status = 'lobby' where code = p_code;
  update public.players set ready = is_bot where room_code = p_code;
end $$;
create function public.host_close(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  delete from public.rooms where code = p_code;
end $$;

revoke execute on function public.require_host(text, uuid) from public, anon, authenticated;

-- 12시간 지난 방과 명단은 매시간 지운다.
create extension if not exists pg_cron;
select cron.schedule('delete-old-rooms', '17 * * * *', $$delete from public.rooms where created_at < now() - interval '12 hours'$$);

-- ===== 2차: 계정 영구 보관, 한 판 최대 25명 =====
select cron.unschedule('delete-old-rooms');

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(code),
  number int not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (room_code, number)
);
alter table public.accounts enable row level security;
revoke all on public.accounts from anon, authenticated;
alter table public.players add column account_id uuid references public.accounts(id);
insert into public.accounts (room_code, number, name) select room_code, number, name from public.players where not is_bot;
update public.players p set account_id = a.id from public.accounts a where not p.is_bot and a.room_code = p.room_code and a.number = p.number;

drop function public.host_close(text, uuid);

create or replace function public.create_room() returns json language plpgsql security definer set search_path = '' as $$
declare c text; k uuid; letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if (select count(*) from public.rooms) >= 1000 then raise exception '더 이상 방을 만들 수 없습니다.'; end if;
  loop
    select string_agg(substr(letters, 1 + floor(random() * length(letters))::int, 1), '') into c from generate_series(1, 6);
    begin
      insert into public.rooms (code) values (c) returning host_key into k;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return json_build_object('code', c, 'host_key', k);
end $$;

create or replace function public.join_room(p_code text, p_number int, p_name text) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; a public.accounts; p public.players; n text := btrim(coalesce(p_name, ''));
begin
  select * into r from public.rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception '학급코드를 다시 확인해 주세요.'; end if;
  if p_number is null or p_number < 1 or p_number > 99 then raise exception '번호는 1~99 사이로 입력해 주세요.'; end if;
  if char_length(n) < 1 or char_length(n) > 10 then raise exception '닉네임은 1~10글자로 입력해 주세요.'; end if;
  select * into a from public.accounts where room_code = r.code and number = p_number;
  if found and a.name <> n then raise exception '이 번호는 다른 닉네임으로 등록되어 있습니다.'; end if;
  -- 대기실에서 3분 넘게 끊긴 자리는 비운다(계정은 그대로 남는다).
  if r.status = 'lobby' then
    delete from public.players where room_code = r.code and not is_bot and seen_at < now() - interval '3 minutes';
  end if;
  select * into p from public.players where room_code = r.code and number = p_number and not is_bot;
  if found then
    if p.seen_at > now() - interval '10 seconds' then raise exception '이미 들어와 있는 번호입니다. 잠시 뒤 다시 해 주세요.'; end if;
    update public.players set token = gen_random_uuid(), seen_at = now(), ready = false where id = p.id returning * into p;
  else
    if r.status <> 'lobby' then raise exception '게임이 진행 중입니다. 끝난 뒤에 들어와 주세요.'; end if;
    if (select count(*) from public.players where room_code = r.code) >= 25 then raise exception '방이 가득 찼습니다(최대 25명).'; end if;
    if a.id is null then
      if (select count(*) from public.accounts where room_code = r.code) >= 99 then raise exception '학급 계정이 가득 찼습니다.'; end if;
      insert into public.accounts (room_code, number, name) values (r.code, p_number, n) returning * into a;
    end if;
    insert into public.players (room_code, number, name, account_id) values (r.code, p_number, n, a.id) returning * into p;
  end if;
  return json_build_object('code', r.code, 'id', p.id, 'token', p.token);
end $$;

create or replace function public.host_add_bot(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k int;
begin
  perform public.require_host(p_code, p_host);
  if (select count(*) from public.players where room_code = p_code) >= 25 then raise exception '방이 가득 찼습니다(최대 25명).'; end if;
  select min(i) into k from generate_series(1, 25) i
    where not exists (select 1 from public.players where room_code = p_code and is_bot and name = '봇 ' || i);
  insert into public.players (room_code, name, ready, is_bot) values (p_code, '봇 ' || k, true, true);
end $$;

-- ===== 3차: 교사 계정과 관리자 승인 =====
create extension if not exists pgcrypto with schema extensions;

create table public.admins (
  login_id text primary key,
  pass_hash text not null,
  fails int not null default 0,
  locked_until timestamptz
);
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  login_id text not null unique,
  pass_hash text not null,
  school text not null,
  class_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  room_code text unique references public.rooms(code),
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table public.sessions (
  token uuid primary key default gen_random_uuid(),
  teacher_id uuid references public.teachers(id) on delete cascade,
  admin_id text references public.admins(login_id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.admins enable row level security;
alter table public.teachers enable row level security;
alter table public.sessions enable row level security;
revoke all on public.admins, public.teachers, public.sessions from anon, authenticated;

-- 관리자 비밀번호는 제작자가 Supabase SQL Editor에서 직접 정한다(저장소에 적지 않는다).
create function public.set_admin_password(p_id text, p_password text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if char_length(coalesce(p_password, '')) < 4 then raise exception '비밀번호는 4자 이상이어야 합니다.'; end if;
  insert into public.admins (login_id, pass_hash) values (lower(btrim(p_id)), extensions.crypt(p_password, extensions.gen_salt('bf')))
    on conflict (login_id) do update set pass_hash = excluded.pass_hash, fails = 0, locked_until = null;
  delete from public.sessions where admin_id = lower(btrim(p_id));
  return '관리자 비밀번호를 설정했습니다.';
end $$;

create function public.teacher_signup(p_school text, p_class text, p_id text, p_password text) returns void language plpgsql security definer set search_path = '' as $$
declare s text := btrim(coalesce(p_school, '')); c text := btrim(coalesce(p_class, '')); i text := lower(btrim(coalesce(p_id, '')));
begin
  if char_length(s) < 2 or char_length(s) > 30 then raise exception '학교 이름은 2~30글자로 적어 주세요.'; end if;
  if char_length(c) < 1 or char_length(c) > 20 then raise exception '반 이름은 1~20글자로 적어 주세요.'; end if;
  if i !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영문, 숫자, _ 4~20자입니다.'; end if;
  if char_length(coalesce(p_password, '')) < 6 or octet_length(p_password) > 72 then raise exception '비밀번호는 6자 이상 72자 이하입니다.'; end if;
  if i in ('admin', 'get4sub') or exists (select 1 from public.admins where login_id = i) or exists (select 1 from public.teachers where login_id = i)
    then raise exception '이미 사용 중인 아이디입니다.'; end if;
  if (select count(*) from public.teachers where status = 'pending') >= 100 then raise exception '승인 대기가 많습니다. 관리자에게 알려 주세요.'; end if;
  insert into public.teachers (login_id, pass_hash, school, class_name) values (i, extensions.crypt(p_password, extensions.gen_salt('bf')), s, c);
end $$;

-- 틀린 횟수를 남겨야 하므로 예외 대신 {error}를 돌려준다. 5번 틀리면 5분 잠근다.
create function public.login(p_id text, p_password text) returns json language plpgsql security definer set search_path = '' as $$
declare i text := lower(btrim(coalesce(p_id, ''))); a public.admins; t public.teachers; hash text; until timestamptz; k uuid;
  wrong constant json := json_build_object('error', '아이디 또는 비밀번호가 맞지 않습니다.');
begin
  delete from public.sessions where expires_at < now();
  select * into a from public.admins where login_id = i for update;
  if a.login_id is null then select * into t from public.teachers where login_id = i for update; end if;
  hash := coalesce(a.pass_hash, t.pass_hash);
  until := coalesce(a.locked_until, t.locked_until);
  if hash is null then return wrong; end if;
  if until > now() then return json_build_object('error', '여러 번 틀려 잠겼습니다. 5분 뒤에 다시 해 주세요.'); end if;
  if extensions.crypt(coalesce(p_password, ''), hash) <> hash then
    update public.admins set fails = (fails + 1) % 5, locked_until = case when fails >= 4 then now() + interval '5 minutes' end where login_id = a.login_id;
    update public.teachers set fails = (fails + 1) % 5, locked_until = case when fails >= 4 then now() + interval '5 minutes' end where id = t.id;
    return wrong;
  end if;
  update public.admins set fails = 0, locked_until = null where login_id = a.login_id;
  update public.teachers set fails = 0, locked_until = null where id = t.id;
  insert into public.sessions (teacher_id, admin_id, expires_at)
    values (t.id, a.login_id, now() + case when a.login_id is null then interval '90 days' else interval '12 hours' end) returning token into k;
  return json_build_object('token', k, 'role', case when a.login_id is null then 'teacher' else 'admin' end);
end $$;

create function public.me(p_token uuid) returns json language plpgsql security definer set search_path = '' as $$
declare s public.sessions; t public.teachers;
begin
  select * into s from public.sessions where token = p_token and expires_at > now();
  if not found then return null; end if;
  if s.admin_id is not null then return json_build_object('role', 'admin'); end if;
  select * into t from public.teachers where id = s.teacher_id;
  return json_build_object('role', 'teacher', 'status', t.status, 'school', t.school, 'class_name', t.class_name,
    'code', case when t.status = 'approved' then t.room_code end,
    'host_key', case when t.status = 'approved' then (select host_key from public.rooms where code = t.room_code) end);
end $$;

create function public.logout(p_token uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.sessions where token = p_token;
$$;

create function public.require_admin(p_token uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.sessions where token = p_token and admin_id is not null and expires_at > now();
  if not found then raise exception '관리자만 할 수 있습니다.'; end if;
end $$;

create function public.admin_list(p_token uuid) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin(p_token);
  return coalesce((select json_agg(json_build_object('id', id, 'login_id', login_id, 'school', school, 'class_name', class_name,
    'status', status, 'code', room_code) order by status <> 'pending', created_at) from public.teachers), '[]'::json);
end $$;

create function public.admin_set(p_token uuid, p_teacher uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.teachers; c text;
begin
  perform public.require_admin(p_token);
  select * into t from public.teachers where id = p_teacher for update;
  if not found or p_status not in ('approved', 'rejected') then raise exception '대상을 찾지 못했습니다.'; end if;
  c := t.room_code;
  if p_status = 'approved' and c is null then c := public.create_room()->>'code'; end if;
  update public.teachers set status = p_status, room_code = c where id = t.id;
  if p_status = 'rejected' and c is not null then     -- 승인 취소: 방장 권한을 바꾸고 대기실을 비운다(계정은 남는다).
    update public.rooms set host_key = gen_random_uuid(), status = 'lobby' where code = c;
    delete from public.players where room_code = c;
  end if;
end $$;

-- 학급코드는 승인된 선생님의 것만 들어갈 수 있다.
alter function public.join_room(text, int, text) rename to join_room_inner;
create function public.join_room(p_code text, p_number int, p_name text) returns json language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.teachers where room_code = upper(btrim(p_code)) and status = 'approved')
    then raise exception '학급코드를 다시 확인해 주세요.'; end if;
  return public.join_room_inner(p_code, p_number, p_name);
end $$;

revoke execute on function public.set_admin_password(text, text), public.require_admin(uuid),
  public.create_room(), public.join_room_inner(text, int, text) from public, anon, authenticated;

-- ===== 4차: 실시간 대전 연결 신호(WebRTC) =====
create table public.signals (
  player_id uuid primary key references public.players(id) on delete cascade,
  offer text not null,
  answer text
);
alter table public.signals enable row level security;
revoke all on public.signals from anon, authenticated;

create function public.send_offer(p_code text, p_token uuid, p_offer text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  select id into me from public.players where room_code = p_code and token = p_token;
  if me is null or char_length(p_offer) > 20000 then raise exception '연결할 수 없습니다.'; end if;
  insert into public.signals (player_id, offer) values (me, p_offer)
    on conflict (player_id) do update set offer = excluded.offer, answer = null;
end $$;

create function public.get_answer(p_code text, p_token uuid) returns text language sql security definer set search_path = '' as $$
  select s.answer from public.signals s join public.players p on p.id = s.player_id where p.room_code = p_code and p.token = p_token;
$$;

create function public.host_offers(p_code text, p_host uuid) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  return coalesce((select json_agg(json_build_object('id', p.id, 'offer', s.offer)) from public.signals s
    join public.players p on p.id = s.player_id where p.room_code = p_code and s.answer is null), '[]'::json);
end $$;

create function public.send_answer(p_code text, p_host uuid, p_player uuid, p_offer text, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if char_length(p_answer) > 20000 then raise exception '연결할 수 없습니다.'; end if;
  update public.signals s set answer = p_answer from public.players p
    where s.player_id = p.id and p.id = p_player and p.room_code = p_code and s.offer = p_offer;
end $$;

-- ===== 5차: 대기실에 학급 이름 =====
create or replace function public.room_state(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid;
begin
  select * into r from public.rooms where code = p_code;
  if not found then return null; end if;
  if p_token is not null then
    update public.players set seen_at = now() where room_code = r.code and token = p_token returning id into me;
  end if;
  if me is null and (p_host is null or p_host <> r.host_key) then return null; end if;
  return json_build_object('status', r.status, 'you', me,
    'title', (select school || ' ' || class_name from public.teachers where room_code = r.code),
    'players', coalesce((
    select json_agg(json_build_object('id', id, 'number', number, 'name', name, 'ready', ready, 'bot', is_bot,
             'online', is_bot or seen_at > now() - interval '10 seconds') order by is_bot, number, joined_at)
    from public.players where room_code = r.code), '[]'::json));
end $$;

-- ===== 6차: 학급코드는 교사가 직접 정하는 숫자 6자리 =====
create or replace function public.create_room() returns json language plpgsql security definer set search_path = '' as $$
declare c text; k uuid;
begin
  if (select count(*) from public.rooms) >= 1000 then raise exception '더 이상 방을 만들 수 없습니다.'; end if;
  loop
    c := lpad(floor(random() * 1000000)::int::text, 6, '0');
    begin
      insert into public.rooms (code) values (c) returning host_key into k;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return json_build_object('code', c, 'host_key', k);
end $$;

-- 코드를 정해 방을 만든다. 이미 있으면 중복이라고 알린다.
create function public.claim_code(p_code text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_code, '') !~ '^[0-9]{6}$' then raise exception '학급코드는 숫자 6자리로 정해 주세요.'; end if;
  if (select count(*) from public.rooms) >= 1000 then raise exception '더 이상 방을 만들 수 없습니다.'; end if;
  insert into public.rooms (code) values (p_code);
exception when unique_violation then raise exception '중복된 학급코드입니다. 다른 번호를 정해 주세요.';
end $$;
revoke execute on function public.claim_code(text) from public, anon, authenticated;

create function public.code_available(p_code text) returns boolean language sql security definer set search_path = '' as $$
  select coalesce(p_code, '') ~ '^[0-9]{6}$' and not exists (select 1 from public.rooms where code = p_code);
$$;

-- p_code를 보내지 않는 예전 화면에서는 승인할 때 자동으로 만든다.
drop function public.teacher_signup(text, text, text, text);
create function public.teacher_signup(p_school text, p_class text, p_id text, p_password text, p_code text default null) returns void language plpgsql security definer set search_path = '' as $$
declare s text := btrim(coalesce(p_school, '')); c text := btrim(coalesce(p_class, '')); i text := lower(btrim(coalesce(p_id, '')));
begin
  if char_length(s) < 2 or char_length(s) > 30 then raise exception '학교 이름은 2~30글자로 적어 주세요.'; end if;
  if char_length(c) < 1 or char_length(c) > 20 then raise exception '반 이름은 1~20글자로 적어 주세요.'; end if;
  if i !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영문, 숫자, _ 4~20자입니다.'; end if;
  if char_length(coalesce(p_password, '')) < 6 or octet_length(p_password) > 72 then raise exception '비밀번호는 6자 이상 72자 이하입니다.'; end if;
  if i in ('admin', 'get4sub') or exists (select 1 from public.admins where login_id = i) or exists (select 1 from public.teachers where login_id = i)
    then raise exception '이미 사용 중인 아이디입니다.'; end if;
  if (select count(*) from public.teachers where status = 'pending') >= 100 then raise exception '승인 대기가 많습니다. 관리자에게 알려 주세요.'; end if;
  if p_code is not null then perform public.claim_code(p_code); end if;
  insert into public.teachers (login_id, pass_hash, school, class_name, room_code)
    values (i, extensions.crypt(p_password, extensions.gen_salt('bf')), s, c, p_code);
end $$;

-- 예전 영문 코드를 쓰는 승인된 선생님이 숫자 코드를 한 번 정한다. 학생 계정은 새 코드로 옮긴다.
create function public.teacher_set_code(p_token uuid, p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.teachers;
begin
  select t2.* into t from public.sessions s join public.teachers t2 on t2.id = s.teacher_id
    where s.token = p_token and s.expires_at > now() and t2.status = 'approved' for update of t2;
  if not found then raise exception '승인된 선생님만 할 수 있습니다.'; end if;
  if t.room_code ~ '^[0-9]{6}$' then raise exception '학급코드가 이미 정해져 있습니다.'; end if;
  perform public.claim_code(p_code);
  update public.accounts set room_code = p_code where room_code = t.room_code;
  update public.teachers set room_code = p_code where id = t.id;
  delete from public.rooms where code = t.room_code;
end $$;

-- ===== 7차: 선생님 참여(선생님 + 학생 1명으로도 시작) =====
create or replace function public.host_start(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if (select count(*) from public.players where room_code = p_code) < 1 then raise exception '참가자가 없습니다.'; end if;
  if exists (select 1 from public.players where room_code = p_code and not ready) then raise exception '아직 준비하지 않은 학생이 있습니다.'; end if;
  update public.rooms set status = 'playing' where code = p_code;
end $$;

-- ===== 8차: 덩이(포인트) 적립 =====
alter table public.accounts add column dung int not null default 0;
alter table public.teachers add column dung int not null default 0;
alter table public.rooms add column scored boolean not null default true;   -- 이번 판의 덩이를 이미 줬는지

create or replace function public.host_start(p_code text, p_host uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if (select count(*) from public.players where room_code = p_code) < 1 then raise exception '참가자가 없습니다.'; end if;
  if exists (select 1 from public.players where room_code = p_code and not ready) then raise exception '아직 준비하지 않은 학생이 있습니다.'; end if;
  update public.rooms set status = 'playing', scored = false where code = p_code;
end $$;

-- 방장이 순위를 보내면 서버가 점수를 정해 한 판에 한 번만 적립하고, 누적 덩이를 돌려준다.
-- p_ranks: [{"id": 참가자 id 또는 "teacher", "rank": 등수}]
create function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; item record; total int; totals jsonb := '{}';
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + case when fresh then case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end else 0 end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + case when fresh then case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end else 0 end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

create or replace function public.room_state(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid;
begin
  select * into r from public.rooms where code = p_code;
  if not found then return null; end if;
  if p_token is not null then
    update public.players set seen_at = now() where room_code = r.code and token = p_token returning id into me;
  end if;
  if me is null and (p_host is null or p_host <> r.host_key) then return null; end if;
  return json_build_object('status', r.status, 'you', me,
    'title', (select school || ' ' || class_name from public.teachers where room_code = r.code),
    'host_dung', (select dung from public.teachers where room_code = r.code),
    'players', coalesce((
    select json_agg(json_build_object('id', p.id, 'number', p.number, 'name', p.name, 'ready', p.ready, 'bot', p.is_bot,
             'dung', a.dung, 'online', p.is_bot or p.seen_at > now() - interval '10 seconds') order by p.is_bot, p.number, p.joined_at)
    from public.players p left join public.accounts a on a.id = p.account_id where p.room_code = r.code), '[]'::json));
end $$;

-- ===== 9차: 학생 비밀번호 4자리, 상점과 치장품 =====
alter table public.accounts
  add column pin_hash text,                          -- null이면 처음 비밀번호 0000
  add column pin_fails int not null default 0,
  add column pin_locked_until timestamptz,
  add column owned text[] not null default '{}',
  add column wear jsonb not null default '{}';
alter table public.teachers
  add column owned text[] not null default '{}',
  add column wear jsonb not null default '{}';

create table public.shop_items (
  id text primary key,
  slot text not null check (slot in ('hat', 'shirt', 'bag', 'shoes')),
  name text not null,
  price int not null check (price > 0),
  sort int not null
);
alter table public.shop_items enable row level security;
revoke all on public.shop_items from anon, authenticated;
insert into public.shop_items (sort, id, slot, name, price) values
  (1, 'hat_beanie', 'hat', '빨간 털모자', 8), (2, 'hat_cap', 'hat', '파란 야구모자', 8), (3, 'hat_cat', 'hat', '고양이 귀', 12),
  (4, 'hat_rabbit', 'hat', '토끼 귀', 15), (5, 'hat_santa', 'hat', '산타 모자', 15), (6, 'hat_crown', 'hat', '황금 왕관', 40),
  (11, 'shirt_sky', 'shirt', '하늘색 옷', 5), (12, 'shirt_pink', 'shirt', '분홍색 옷', 5), (13, 'shirt_mint', 'shirt', '민트색 옷', 5),
  (14, 'shirt_navy', 'shirt', '남색 옷', 8), (15, 'shirt_gold', 'shirt', '황금 옷', 30),
  (21, 'bag_red', 'bag', '빨간 가방', 5), (22, 'bag_blue', 'bag', '파란 가방', 5), (23, 'bag_green', 'bag', '초록 가방', 5), (24, 'bag_purple', 'bag', '보라 가방', 5),
  (31, 'shoes_red', 'shoes', '빨간 신발', 3), (32, 'shoes_white', 'shoes', '하얀 신발', 3), (33, 'shoes_yellow', 'shoes', '노란 장화', 4), (34, 'shoes_gold', 'shoes', '황금 신발', 15);

-- 학생 로그인에 숫자 4자리 비밀번호를 더한다. 틀린 횟수를 남겨야 하므로 {error}를 돌려준다.
drop function public.join_room(text, int, text);
create function public.join_room(p_code text, p_number int, p_name text, p_pin text default null) returns json language plpgsql security definer set search_path = '' as $$
declare c text := upper(btrim(p_code)); a public.accounts; ok boolean;
begin
  if not exists (select 1 from public.teachers where room_code = c and status = 'approved')
    then raise exception '학급코드를 다시 확인해 주세요.'; end if;
  select * into a from public.accounts where room_code = c and number = p_number for update;
  if a.id is null then
    if coalesce(p_pin, '0000') <> '0000' then return json_build_object('error', '처음 들어올 때의 비밀번호는 0000입니다.'); end if;
  else
    if a.pin_locked_until > now() then return json_build_object('error', '비밀번호를 여러 번 틀렸습니다. 1분 뒤에 하거나 선생님께 알려 주세요.'); end if;
    ok := case when a.pin_hash is null then coalesce(p_pin, '0000') = '0000'
               else p_pin is not null and extensions.crypt(p_pin, a.pin_hash) = a.pin_hash end;
    if not ok then
      update public.accounts set pin_fails = (pin_fails + 1) % 5,
        pin_locked_until = case when pin_fails >= 4 then now() + interval '1 minute' end where id = a.id;
      return json_build_object('error', '비밀번호가 맞지 않습니다. 잊었으면 선생님께 초기화를 부탁하세요.');
    end if;
    update public.accounts set pin_fails = 0, pin_locked_until = null where id = a.id;
  end if;
  return public.join_room_inner(p_code, p_number, p_name);
end $$;

-- 이 방에 들어와 있는 학생의 계정
create function public.my_account(p_code text, p_token uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  select account_id into a from public.players where room_code = p_code and token = p_token and not is_bot;
  if a is null then raise exception '다시 들어와 주세요.'; end if;
  return a;
end $$;

create function public.set_pin(p_code text, p_token uuid, p_pin text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리로 정해 주세요.'; end if;
  if p_pin = '0000' then raise exception '0000이 아닌 번호로 정해 주세요.'; end if;
  update public.accounts set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), pin_fails = 0, pin_locked_until = null
    where id = public.my_account(p_code, p_token);
end $$;

create function public.host_accounts(p_code text, p_host uuid) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  return coalesce((select json_agg(json_build_object('id', id, 'number', number, 'name', name, 'dung', dung, 'changed', pin_hash is not null) order by number)
    from public.accounts where room_code = p_code), '[]'::json);
end $$;

create function public.host_reset_pin(p_code text, p_host uuid, p_account uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  update public.accounts set pin_hash = null, pin_fails = 0, pin_locked_until = null where id = p_account and room_code = p_code;
  if not found then raise exception '학생을 찾지 못했습니다.'; end if;
end $$;

-- 상점: 학생은 token, 선생님은 host 열쇠로 자기 것만 다룬다.
create function public.shop(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear into money, mine, worn from public.teachers where room_code = p_code;
  else
    select dung, owned, wear into money, mine, worn from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn,
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price) order by sort) from public.shop_items));
end $$;

create function public.shop_buy(p_code text, p_item text, p_token uuid default null, p_host uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare i public.shop_items; a uuid; money int; mine text[];
begin
  select * into i from public.shop_items where id = p_item;
  if not found then raise exception '없는 물건입니다.'; end if;
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned into money, mine from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select dung, owned into money, mine from public.accounts where id = a for update;
  end if;
  if i.id = any(mine) then raise exception '이미 가진 물건입니다.'; end if;
  if money < i.price then raise exception '덩이가 모자랍니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where room_code = p_code;
  else
    update public.accounts set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where id = a;
  end if;
end $$;

-- p_item이 null이면 그 자리를 벗는다.
create function public.shop_wear(p_code text, p_slot text, p_item text default null, p_token uuid default null, p_host uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare a uuid; mine text[];
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select owned into mine from public.teachers where room_code = p_code;
  else
    a := public.my_account(p_code, p_token);
    select owned into mine from public.accounts where id = a;
  end if;
  if p_item is not null and not (p_item = any(mine) and exists (select 1 from public.shop_items where id = p_item and slot = p_slot))
    then raise exception '가진 물건만 입을 수 있습니다.'; end if;
  if p_host is not null then
    update public.teachers set wear = case when p_item is null then wear - p_slot else wear || jsonb_build_object(p_slot, p_item) end where room_code = p_code;
  else
    update public.accounts set wear = case when p_item is null then wear - p_slot else wear || jsonb_build_object(p_slot, p_item) end where id = a;
  end if;
end $$;

revoke execute on function public.my_account(text, uuid) from public, anon, authenticated;

create or replace function public.room_state(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid;
begin
  select * into r from public.rooms where code = p_code;
  if not found then return null; end if;
  if p_token is not null then
    update public.players set seen_at = now() where room_code = r.code and token = p_token returning id into me;
  end if;
  if me is null and (p_host is null or p_host <> r.host_key) then return null; end if;
  return json_build_object('status', r.status, 'you', me,
    'title', (select school || ' ' || class_name from public.teachers where room_code = r.code),
    'host_dung', (select dung from public.teachers where room_code = r.code),
    'host_wear', (select wear from public.teachers where room_code = r.code),
    'first_pin', (select a.pin_hash is null from public.players p join public.accounts a on a.id = p.account_id where p.id = me),
    'players', coalesce((
    select json_agg(json_build_object('id', p.id, 'number', p.number, 'name', p.name, 'ready', p.ready, 'bot', p.is_bot,
             'dung', a.dung, 'wear', a.wear, 'online', p.is_bot or p.seen_at > now() - interval '10 seconds') order by p.is_bot, p.number, p.joined_at)
    from public.players p left join public.accounts a on a.id = p.account_id where p.room_code = r.code), '[]'::json));
end $$;
