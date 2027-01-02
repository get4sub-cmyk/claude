-- 눈싸움 대난투: 학급방/대기실. 테이블은 직접 접근을 막고 아래 함수로만 사용한다.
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

-- ===== 10차: 상점 품목 확대·값 5배, 혼자 하는 연습은 덩이 없음 =====
alter table public.shop_items drop constraint shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot in ('hat', 'hair', 'eyes', 'glasses', 'mask', 'shirt', 'pajama', 'bag', 'shoes'));
insert into public.shop_items (sort, id, slot, name, price) values
  (1, 'hat_beanie', 'hat', '빨간 털모자', 40),
  (2, 'hat_cap', 'hat', '파란 야구모자', 40),
  (3, 'hat_cat', 'hat', '고양이 귀', 60),
  (4, 'hat_rabbit', 'hat', '토끼 귀', 75),
  (5, 'hat_santa', 'hat', '산타 모자', 75),
  (6, 'hat_crown', 'hat', '황금 왕관', 200),
  (7, 'hat_ribbon', 'hat', '분홍 리본', 40),
  (8, 'hat_flower', 'hat', '꽃핀', 40),
  (9, 'hat_party', 'hat', '고깔모자', 50),
  (10, 'hat_muffs', 'hat', '귀마개', 55),
  (11, 'hat_straw', 'hat', '밀짚모자', 60),
  (12, 'hat_phones', 'hat', '헤드폰', 80),
  (13, 'hat_wizard', 'hat', '마법사 모자', 120),
  (14, 'hair_bob', 'hair', '까만 단발', 50),
  (15, 'hair_twin', 'hair', '갈색 양갈래', 60),
  (16, 'hair_pony', 'hair', '금발 포니테일', 60),
  (17, 'hair_bun', 'hair', '똥머리', 50),
  (18, 'hair_spiky', 'hair', '파란 뾰족머리', 80),
  (19, 'hair_curly', 'hair', '빨간 뽀글머리', 80),
  (20, 'hair_long', 'hair', '분홍 긴 머리', 100),
  (21, 'hair_mohawk', 'hair', '보라 모히칸', 90),
  (22, 'hair_silver', 'hair', '은발 단발', 90),
  (23, 'hair_mint', 'hair', '민트 양갈래', 90),
  (24, 'eyes_big', 'eyes', '반짝 눈', 40),
  (25, 'eyes_blue', 'eyes', '파란 눈', 40),
  (26, 'eyes_smile', 'eyes', '웃는 눈', 30),
  (27, 'eyes_wink', 'eyes', '윙크', 40),
  (28, 'eyes_sleepy', 'eyes', '졸린 눈', 30),
  (29, 'eyes_brave', 'eyes', '용감한 눈', 40),
  (30, 'eyes_star', 'eyes', '별 눈', 75),
  (31, 'eyes_heart', 'eyes', '하트 눈', 75),
  (32, 'glasses_round', 'glasses', '동그란 안경', 40),
  (33, 'glasses_square', 'glasses', '네모 안경', 40),
  (34, 'glasses_sun', 'glasses', '선글라스', 60),
  (35, 'glasses_heart', 'glasses', '하트 안경', 80),
  (36, 'glasses_star', 'glasses', '별 안경', 80),
  (37, 'glasses_goggles', 'glasses', '스키 고글', 100),
  (38, 'mask_white', 'mask', '하얀 마스크', 30),
  (39, 'mask_black', 'mask', '검정 마스크', 30),
  (40, 'mask_mustache', 'mask', '콧수염', 40),
  (41, 'mask_cat', 'mask', '고양이 수염', 45),
  (42, 'mask_bear', 'mask', '곰돌이 코', 45),
  (43, 'mask_rudolph', 'mask', '루돌프 코', 60),
  (44, 'mask_ninja', 'mask', '닌자 복면', 75),
  (45, 'shirt_sky', 'shirt', '하늘색 옷', 25),
  (46, 'shirt_pink', 'shirt', '분홍색 옷', 25),
  (47, 'shirt_mint', 'shirt', '민트색 옷', 25),
  (48, 'shirt_navy', 'shirt', '남색 옷', 40),
  (49, 'shirt_gold', 'shirt', '황금 옷', 150),
  (50, 'shirt_red', 'shirt', '빨간 옷', 25),
  (51, 'shirt_black', 'shirt', '검정 옷', 40),
  (52, 'shirt_white', 'shirt', '하얀 옷', 25),
  (53, 'shirt_stripe', 'shirt', '가로 줄무늬 옷', 50),
  (54, 'shirt_pin', 'shirt', '세로 줄무늬 옷', 50),
  (55, 'shirt_dots', 'shirt', '물방울 옷', 55),
  (56, 'shirt_check', 'shirt', '체크 옷', 60),
  (57, 'shirt_stars', 'shirt', '별무늬 옷', 70),
  (58, 'shirt_hearts', 'shirt', '하트무늬 옷', 70),
  (59, 'shirt_snow', 'shirt', '눈송이 스웨터', 75),
  (60, 'shirt_rainbow', 'shirt', '무지개 옷', 80),
  (61, 'pajama_bear', 'pajama', '곰 잠옷', 150),
  (62, 'pajama_rabbit', 'pajama', '토끼 잠옷', 150),
  (63, 'pajama_frog', 'pajama', '개구리 잠옷', 160),
  (64, 'pajama_chick', 'pajama', '병아리 잠옷', 160),
  (65, 'pajama_pig', 'pajama', '돼지 잠옷', 160),
  (66, 'pajama_penguin', 'pajama', '펭귄 잠옷', 180),
  (67, 'pajama_panda', 'pajama', '판다 잠옷', 180),
  (68, 'pajama_tiger', 'pajama', '호랑이 잠옷', 200),
  (69, 'pajama_dino', 'pajama', '공룡 잠옷', 200),
  (70, 'bag_red', 'bag', '빨간 가방', 25),
  (71, 'bag_blue', 'bag', '파란 가방', 25),
  (72, 'bag_green', 'bag', '초록 가방', 25),
  (73, 'bag_purple', 'bag', '보라 가방', 25),
  (74, 'bag_pink', 'bag', '분홍 가방', 30),
  (75, 'bag_black', 'bag', '검정 가방', 30),
  (76, 'bag_carrot', 'bag', '당근 가방', 60),
  (77, 'bag_star', 'bag', '별 가방', 60),
  (78, 'bag_bear', 'bag', '곰돌이 가방', 75),
  (79, 'bag_wing', 'bag', '천사 날개 가방', 100),
  (80, 'shoes_red', 'shoes', '빨간 신발', 15),
  (81, 'shoes_white', 'shoes', '하얀 신발', 15),
  (82, 'shoes_yellow', 'shoes', '노란 장화', 20),
  (83, 'shoes_gold', 'shoes', '황금 신발', 75),
  (84, 'shoes_pink', 'shoes', '분홍 신발', 15),
  (85, 'shoes_blue', 'shoes', '파란 신발', 15),
  (86, 'shoes_green', 'shoes', '초록 신발', 15),
  (87, 'shoes_bunny', 'shoes', '토끼 실내화', 50),
  (88, 'shoes_bear', 'shoes', '곰발 실내화', 50)
on conflict (id) do update set sort = excluded.sort, slot = excluded.slot, name = excluded.name, price = excluded.price;

-- 사람(학생·함께하는 선생님)이 2명 이상인 판에서만 덩이를 준다. 혼자 봇과 하는 연습은 쌓이지 않는다.
create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}';
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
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

-- ===== 11차: 가방 값 4배, 피부색, 업적 기록 =====
alter table public.accounts add column awards jsonb not null default '{}';
alter table public.teachers add column awards jsonb not null default '{}';

alter table public.shop_items drop constraint shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot in ('skin', 'hat', 'hair', 'eyes', 'glasses', 'mask', 'shirt', 'pajama', 'bag', 'shoes'));
insert into public.shop_items (sort, id, slot, name, price) values
  (1, 'skin_white', 'skin', '하얀 피부', 20),
  (2, 'skin_choco', 'skin', '초콜릿 피부', 20),
  (3, 'skin_gray', 'skin', '회색 피부', 20),
  (4, 'skin_yellow', 'skin', '노란 피부', 20),
  (5, 'skin_black', 'skin', '검은 피부', 20),
  (6, 'skin_green', 'skin', '초록 피부', 20),
  (7, 'skin_blue', 'skin', '파란 피부', 20),
  (8, 'skin_pink', 'skin', '분홍 피부', 20),
  (9, 'hat_beanie', 'hat', '빨간 털모자', 40),
  (10, 'hat_cap', 'hat', '파란 야구모자', 40),
  (11, 'hat_cat', 'hat', '고양이 귀', 60),
  (12, 'hat_rabbit', 'hat', '토끼 귀', 75),
  (13, 'hat_santa', 'hat', '산타 모자', 75),
  (14, 'hat_crown', 'hat', '황금 왕관', 200),
  (15, 'hat_ribbon', 'hat', '분홍 리본', 40),
  (16, 'hat_flower', 'hat', '꽃핀', 40),
  (17, 'hat_party', 'hat', '고깔모자', 50),
  (18, 'hat_muffs', 'hat', '귀마개', 55),
  (19, 'hat_straw', 'hat', '밀짚모자', 60),
  (20, 'hat_phones', 'hat', '헤드폰', 80),
  (21, 'hat_wizard', 'hat', '마법사 모자', 120),
  (22, 'hair_bob', 'hair', '까만 단발', 50),
  (23, 'hair_twin', 'hair', '갈색 양갈래', 60),
  (24, 'hair_pony', 'hair', '금발 포니테일', 60),
  (25, 'hair_bun', 'hair', '똥머리', 50),
  (26, 'hair_spiky', 'hair', '파란 뾰족머리', 80),
  (27, 'hair_curly', 'hair', '빨간 뽀글머리', 80),
  (28, 'hair_long', 'hair', '분홍 긴 머리', 100),
  (29, 'hair_mohawk', 'hair', '보라 모히칸', 90),
  (30, 'hair_silver', 'hair', '은발 단발', 90),
  (31, 'hair_mint', 'hair', '민트 양갈래', 90),
  (32, 'eyes_big', 'eyes', '반짝 눈', 40),
  (33, 'eyes_blue', 'eyes', '파란 눈', 40),
  (34, 'eyes_smile', 'eyes', '웃는 눈', 30),
  (35, 'eyes_wink', 'eyes', '윙크', 40),
  (36, 'eyes_sleepy', 'eyes', '졸린 눈', 30),
  (37, 'eyes_brave', 'eyes', '용감한 눈', 40),
  (38, 'eyes_star', 'eyes', '별 눈', 75),
  (39, 'eyes_heart', 'eyes', '하트 눈', 75),
  (40, 'glasses_round', 'glasses', '동그란 안경', 40),
  (41, 'glasses_square', 'glasses', '네모 안경', 40),
  (42, 'glasses_sun', 'glasses', '선글라스', 60),
  (43, 'glasses_heart', 'glasses', '하트 안경', 80),
  (44, 'glasses_star', 'glasses', '별 안경', 80),
  (45, 'glasses_goggles', 'glasses', '스키 고글', 100),
  (46, 'mask_white', 'mask', '하얀 마스크', 30),
  (47, 'mask_black', 'mask', '검정 마스크', 30),
  (48, 'mask_mustache', 'mask', '콧수염', 40),
  (49, 'mask_cat', 'mask', '고양이 수염', 45),
  (50, 'mask_bear', 'mask', '곰돌이 코', 45),
  (51, 'mask_rudolph', 'mask', '루돌프 코', 60),
  (52, 'mask_ninja', 'mask', '닌자 복면', 75),
  (53, 'shirt_sky', 'shirt', '하늘색 옷', 25),
  (54, 'shirt_pink', 'shirt', '분홍색 옷', 25),
  (55, 'shirt_mint', 'shirt', '민트색 옷', 25),
  (56, 'shirt_navy', 'shirt', '남색 옷', 40),
  (57, 'shirt_gold', 'shirt', '황금 옷', 150),
  (58, 'shirt_red', 'shirt', '빨간 옷', 25),
  (59, 'shirt_black', 'shirt', '검정 옷', 40),
  (60, 'shirt_white', 'shirt', '하얀 옷', 25),
  (61, 'shirt_stripe', 'shirt', '가로 줄무늬 옷', 50),
  (62, 'shirt_pin', 'shirt', '세로 줄무늬 옷', 50),
  (63, 'shirt_dots', 'shirt', '물방울 옷', 55),
  (64, 'shirt_check', 'shirt', '체크 옷', 60),
  (65, 'shirt_stars', 'shirt', '별무늬 옷', 70),
  (66, 'shirt_hearts', 'shirt', '하트무늬 옷', 70),
  (67, 'shirt_snow', 'shirt', '눈송이 스웨터', 75),
  (68, 'shirt_rainbow', 'shirt', '무지개 옷', 80),
  (69, 'pajama_bear', 'pajama', '곰 잠옷', 150),
  (70, 'pajama_rabbit', 'pajama', '토끼 잠옷', 150),
  (71, 'pajama_frog', 'pajama', '개구리 잠옷', 160),
  (72, 'pajama_chick', 'pajama', '병아리 잠옷', 160),
  (73, 'pajama_pig', 'pajama', '돼지 잠옷', 160),
  (74, 'pajama_penguin', 'pajama', '펭귄 잠옷', 180),
  (75, 'pajama_panda', 'pajama', '판다 잠옷', 180),
  (76, 'pajama_tiger', 'pajama', '호랑이 잠옷', 200),
  (77, 'pajama_dino', 'pajama', '공룡 잠옷', 200),
  (78, 'bag_red', 'bag', '빨간 가방', 100),
  (79, 'bag_blue', 'bag', '파란 가방', 100),
  (80, 'bag_green', 'bag', '초록 가방', 100),
  (81, 'bag_purple', 'bag', '보라 가방', 100),
  (82, 'bag_pink', 'bag', '분홍 가방', 120),
  (83, 'bag_black', 'bag', '검정 가방', 120),
  (84, 'bag_carrot', 'bag', '당근 가방', 240),
  (85, 'bag_star', 'bag', '별 가방', 240),
  (86, 'bag_bear', 'bag', '곰돌이 가방', 300),
  (87, 'bag_wing', 'bag', '천사 날개 가방', 400),
  (88, 'shoes_red', 'shoes', '빨간 신발', 15),
  (89, 'shoes_white', 'shoes', '하얀 신발', 15),
  (90, 'shoes_yellow', 'shoes', '노란 장화', 20),
  (91, 'shoes_gold', 'shoes', '황금 신발', 75),
  (92, 'shoes_pink', 'shoes', '분홍 신발', 15),
  (93, 'shoes_blue', 'shoes', '파란 신발', 15),
  (94, 'shoes_green', 'shoes', '초록 신발', 15),
  (95, 'shoes_bunny', 'shoes', '토끼 실내화', 50),
  (96, 'shoes_bear', 'shoes', '곰발 실내화', 50)
on conflict (id) do update set sort = excluded.sort, slot = excluded.slot, name = excluded.name, price = excluded.price;

-- 업적 횟수 더하기
create function public.add_awards(p_have jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select p_have || coalesce((select jsonb_object_agg(k, coalesce((p_have->>k)::int, 0) + 1)
    from (select distinct jsonb_array_elements_text(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end) as k) t
    where k in ('win', 'dodge', 'peace', 'effort', 'hit')), '{}'::jsonb)
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 when item.rank = 1 then 5 when item.rank = 2 then 4 when item.rank = 3 then 3 else 1 end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, item.awards) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, item.awards) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

create or replace function public.shop(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb; won jsonb;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear, awards into money, mine, worn, won from public.teachers where room_code = p_code;
  else
    select dung, owned, wear, awards into money, mine, worn, won from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn, 'awards', won,
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price) order by sort) from public.shop_items));
end $$;

-- ===== 12차: 상 덤 덩이, 잠옷 150 · 특별 가방 200 =====
update public.shop_items set price = 150 where slot = 'pajama';
update public.shop_items set price = 200 where id in ('bag_carrot', 'bag_star', 'bag_bear', 'bag_wing');

-- 덩이: 순위(5·4·3, 나머지 1) + 회피상 2, 평화상 2, 타격상 1
create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end)
      + (case when item.awards ? 'dodge' then 2 else 0 end)
      + (case when item.awards ? 'peace' then 2 else 0 end)
      + (case when item.awards ? 'hit' then 1 else 0 end) end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, item.awards) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, item.awards) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- ===== 13차: 회피상·평화상 덤은 겹치면 2, 선생님의 덩이 선물 =====
create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 2 else 0 end)
      + (case when item.awards ? 'hit' then 1 else 0 end) end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, item.awards) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, item.awards) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- 선생님이 자기 학급 학생에게 덩이를 선물한다.
create function public.host_gift(p_code text, p_host uuid, p_account uuid, p_amount int) returns int language plpgsql security definer set search_path = '' as $$
declare total int;
begin
  perform public.require_host(p_code, p_host);
  if p_amount is null or p_amount < 1 or p_amount > 500 then raise exception '1부터 500까지의 숫자를 적어 주세요.'; end if;
  update public.accounts set dung = dung + p_amount where id = p_account and room_code = p_code returning dung into total;
  if total is null then raise exception '학생을 찾지 못했습니다.'; end if;
  return total;
end $$;

-- ===== 14차: 눈덩이·이름표 꾸미기(상 15번 필요) =====
alter table public.shop_items add column if not exists need_award text, add column if not exists need_count int;
alter table public.shop_items drop constraint if exists shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot in ('skin','hat','hair','eyes','glasses','mask','shirt','pajama','bag','shoes','ball','name'));
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('ball_pink','ball','분홍 눈덩이',100,1001,'hit',15),('ball_mint','ball','민트 눈덩이',100,1002,'hit',15),
 ('ball_gold','ball','황금 눈덩이',100,1003,'hit',15),('ball_star','ball','별 꼬리 눈덩이',100,1004,'hit',15),
 ('ball_heart','ball','하트 꼬리 눈덩이',100,1005,'hit',15),('ball_rainbow','ball','무지개 눈덩이',100,1006,'hit',15),
 ('name_gold','name','황금 이름표',50,1101,'win',15),('name_pink','name','분홍 이름표',50,1102,'win',15),
 ('name_sky','name','하늘 이름표',50,1103,'win',15),('name_fire','name','불꽃 이름표',50,1104,'win',15),
 ('name_star','name','별 이름표',50,1105,'win',15),('name_rainbow','name','무지개 이름표',50,1106,'win',15)
on conflict (id) do nothing;

create or replace function public.shop(p_code text, p_token uuid default null, p_host uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb; won jsonb;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear, awards into money, mine, worn, won from public.teachers where room_code = p_code;
  else
    select dung, owned, wear, awards into money, mine, worn, won from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn, 'awards', won,
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price, 'need', need_award, 'count', need_count) order by sort) from public.shop_items));
end $$;

create or replace function public.shop_buy(p_code text, p_item text, p_token uuid default null, p_host uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.shop_items; a uuid; money int; mine text[]; won jsonb;
begin
  select * into i from public.shop_items where id = p_item;
  if not found then raise exception '없는 물건입니다.'; end if;
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, awards into money, mine, won from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select dung, owned, awards into money, mine, won from public.accounts where id = a for update;
  end if;
  if i.id = any(mine) then raise exception '이미 가진 물건입니다.'; end if;
  if i.need_award is not null and coalesce((won->>i.need_award)::int, 0) < i.need_count then
    raise exception '% %번을 받아야 살 수 있습니다.', case i.need_award when 'hit' then '타격상' when 'win' then '승리상' else '상' end, i.need_count;
  end if;
  if money < i.price then raise exception '덩이가 모자랍니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where room_code = p_code;
  else
    update public.accounts set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where id = a;
  end if;
end $$;

-- ===== 15차: 선생님은 99999덩이로 시작, 상 조건 없이 구매 (기존 계정에도 적용) =====
alter table public.teachers alter column dung set default 99999;
update public.teachers set dung = 99999 where dung < 99999;

create or replace function public.shop(p_code text, p_token uuid default null, p_host uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb; won jsonb;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear, awards into money, mine, worn, won from public.teachers where room_code = p_code;
  else
    select dung, owned, wear, awards into money, mine, worn, won from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn, 'awards', won,
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price, 
      'need', case when p_host is null then need_award end, 'count', case when p_host is null then need_count end) order by sort) from public.shop_items));
end $$;

create or replace function public.shop_buy(p_code text, p_item text, p_token uuid default null, p_host uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.shop_items; a uuid; money int; mine text[]; won jsonb;
begin
  select * into i from public.shop_items where id = p_item;
  if not found then raise exception '없는 물건입니다.'; end if;
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned into money, mine from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select dung, owned, awards into money, mine, won from public.accounts where id = a for update;
  end if;
  if i.id = any(mine) then raise exception '이미 가진 물건입니다.'; end if;
  if p_host is null and i.need_award is not null and coalesce((won->>i.need_award)::int, 0) < i.need_count then
    raise exception '% %번을 받아야 살 수 있습니다.', case i.need_award when 'hit' then '타격상' when 'win' then '승리상' else '상' end, i.need_count;
  end if;
  if money < i.price then raise exception '덩이가 모자랍니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where room_code = p_code;
  else
    update public.accounts set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where id = a;
  end if;
end $$;

-- ===== 16차: 새 치장품 39가지 =====
insert into public.shop_items (id, slot, name, price, sort) values
 ('hat_capred','hat','빨간 야구모자',40,1201),
 ('hat_capblack','hat','검정 야구모자',40,1202),
 ('hat_capgreen','hat','초록 야구모자',40,1203),
 ('hat_capcamo','hat','국방무늬 야구모자',50,1204),
 ('hat_police','hat','경찰 모자',60,1205),
 ('hat_fire','hat','소방 헬멧',80,1206),
 ('mask_robot','mask','로봇 마스크',75,1207),
 ('mask_fang','mask','공룡 이빨 마스크',45,1208),
 ('mask_shark','mask','상어 입 마스크',45,1209),
 ('mask_hero','mask','영웅 눈가리개',60,1210),
 ('mask_diving','mask','잠수 마스크',60,1211),
 ('shirt_camo','shirt','국방무늬 옷',60,1212),
 ('shirt_desert','shirt','사막 국방무늬 옷',60,1213),
 ('shirt_navycamo','shirt','파랑 국방무늬 옷',60,1214),
 ('shirt_police','shirt','경찰복',150,1215),
 ('shirt_fire','shirt','소방복',150,1216),
 ('shirt_astronaut','shirt','우주복',150,1217),
 ('shirt_soccer_red','shirt','빨강 축구 유니폼',80,1218),
 ('shirt_soccer_blue','shirt','파랑 축구 유니폼',80,1219),
 ('shirt_soccer_stripe','shirt','줄무늬 축구 유니폼',80,1220),
 ('shirt_baseball','shirt','야구 유니폼',80,1221),
 ('shirt_taekwon','shirt','태권도 도복',80,1222),
 ('pajama_shark','pajama','상어 잠옷',150,1223),
 ('pajama_lion','pajama','사자 잠옷',150,1224),
 ('pajama_wolf','pajama','늑대 잠옷',150,1225),
 ('pajama_dragon','pajama','용 잠옷',150,1226),
 ('pajama_croc','pajama','악어 잠옷',150,1227),
 ('pajama_eagle','pajama','독수리 잠옷',150,1228),
 ('bag_camo','bag','국방무늬 가방',120,1229),
 ('bag_soccer','bag','축구공 가방',200,1230),
 ('bag_rocket','bag','로켓 가방',200,1231),
 ('shoes_soccer','shoes','검정 축구화',40,1232),
 ('shoes_soccer_neon','shoes','형광 축구화',40,1233),
 ('shoes_boots','shoes','군화',50,1234),
 ('shoes_flame','shoes','불꽃 운동화',60,1235),
 ('shoes_bolt','shoes','번개 운동화',60,1236),
 ('shoes_rocket','shoes','로켓 부츠',80,1237),
 ('shoes_dino','shoes','공룡발 실내화',50,1238),
 ('shoes_shark','shoes','상어 슬리퍼',50,1239)
on conflict (id) do nothing;

-- ===== 17차: 게임 모드(개인전·팀전) =====
alter table public.rooms add column mode text not null default 'solo' check (mode in ('solo', 'team'));

create or replace function public.host_set_mode(p_code text, p_host uuid, p_mode text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if p_mode is null or p_mode not in ('solo', 'team') then raise exception '알 수 없는 게임 모드입니다.'; end if;
  update public.rooms set mode = p_mode where code = p_code and status = 'lobby';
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
  return json_build_object('status', r.status, 'mode', r.mode, 'you', me,
    'title', (select school || ' ' || class_name from public.teachers where room_code = r.code),
    'host_dung', (select dung from public.teachers where room_code = r.code),
    'host_wear', (select wear from public.teachers where room_code = r.code),
    'first_pin', (select a.pin_hash is null from public.players p join public.accounts a on a.id = p.account_id where p.id = me),
    'players', coalesce((
    select json_agg(json_build_object('id', p.id, 'number', p.number, 'name', p.name, 'ready', p.ready, 'bot', p.is_bot,
             'dung', a.dung, 'wear', a.wear, 'online', p.is_bot or p.seen_at > now() - interval '10 seconds') order by p.is_bot, p.number, p.joined_at)
    from public.players p left join public.accounts a on a.id = p.account_id where p.room_code = r.code), '[]'::json));
end $$;

-- ===== 18차: 팀전 덩이는 이긴 팀 3, 진 팀 1 (상 덤은 따로 더함) =====
create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 2 else 0 end)
      + (case when item.awards ? 'hit' then 1 else 0 end) end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, item.awards) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, item.awards) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- ===== 19차: 다른 사람이 모은 덩이는 보내지 않는다 (내 것만) =====
create or replace function public.room_state(p_code text, p_token uuid default null, p_host uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid;
begin
  select * into r from public.rooms where code = p_code;
  if not found then return null; end if;
  if p_token is not null then
    update public.players set seen_at = now() where room_code = r.code and token = p_token returning id into me;
  end if;
  if me is null and (p_host is null or p_host <> r.host_key) then return null; end if;
  return json_build_object('status', r.status, 'mode', r.mode, 'you', me,
    'title', (select school || ' ' || class_name from public.teachers where room_code = r.code),
    'host_dung', (select dung from public.teachers where room_code = r.code and r.host_key = p_host),
    'host_wear', (select wear from public.teachers where room_code = r.code),
    'first_pin', (select a.pin_hash is null from public.players p join public.accounts a on a.id = p.account_id where p.id = me),
    'players', coalesce((
    select json_agg(json_build_object('id', p.id, 'number', p.number, 'name', p.name, 'ready', p.ready, 'bot', p.is_bot,
             'dung', case when p.id = me then a.dung end, 'wear', a.wear, 'online', p.is_bot or p.seen_at > now() - interval '10 seconds') order by p.is_bot, p.number, p.joined_at)
    from public.players p left join public.accounts a on a.id = p.account_id where p.room_code = r.code), '[]'::json));
end $$;

-- ===== 20차: 회피상·평화상 1덩이, 타격상 2덩이, 팀전 구출상 1덩이 (배포할 때 적용) =====
create or replace function public.add_awards(p_have jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select p_have || coalesce((select jsonb_object_agg(k, coalesce((p_have->>k)::int, 0) + 1)
    from (select distinct jsonb_array_elements_text(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end) as k) t
    where k in ('win', 'dodge', 'peace', 'effort', 'hit', 'rescue')), '{}'::jsonb)
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end) end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, item.awards) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, item.awards) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- 장갑(양손 치장품): 팀전 구출상 3번이 필요하다(선생님은 조건 없음)
alter table public.shop_items drop constraint if exists shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot in ('skin','hat','hair','eyes','glasses','mask','shirt','pajama','bag','shoes','ball','name','glove'));
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('glove_red','glove','빨간 벙어리장갑',15,1201,'rescue',3),
 ('glove_blue','glove','파란 벙어리장갑',15,1202,'rescue',3),
 ('glove_green','glove','초록 벙어리장갑',15,1203,'rescue',3),
 ('glove_pink','glove','분홍 벙어리장갑',15,1204,'rescue',3),
 ('glove_stripe','glove','줄무늬 장갑',40,1205,'rescue',3),
 ('glove_snow','glove','눈꽃 장갑',40,1206,'rescue',3),
 ('glove_bear','glove','곰발 장갑',50,1207,'rescue',3),
 ('glove_cat','glove','고양이 발 장갑',50,1208,'rescue',3),
 ('glove_dino','glove','공룡발 장갑',50,1209,'rescue',3),
 ('glove_boxing','glove','권투 글러브',60,1210,'rescue',3),
 ('glove_ski','glove','스키 장갑',60,1211,'rescue',3),
 ('glove_robot','glove','로봇 손',80,1212,'rescue',3),
 ('glove_flame','glove','불꽃 장갑',80,1213,'rescue',3)
on conflict (id) do nothing;

create or replace function public.shop_buy(p_code text, p_item text, p_token uuid default null, p_host uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.shop_items; a uuid; money int; mine text[]; won jsonb;
begin
  select * into i from public.shop_items where id = p_item;
  if not found then raise exception '없는 물건입니다.'; end if;
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned into money, mine from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select dung, owned, awards into money, mine, won from public.accounts where id = a for update;
  end if;
  if i.id = any(mine) then raise exception '이미 가진 물건입니다.'; end if;
  if p_host is null and i.need_award is not null and coalesce((won->>i.need_award)::int, 0) < i.need_count then
    raise exception '% %번을 받아야 살 수 있습니다.', case i.need_award when 'hit' then '타격상' when 'win' then '승리상' when 'rescue' then '구출상' else '상' end, i.need_count;
  end if;
  if money < i.price then raise exception '덩이가 모자랍니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where room_code = p_code;
  else
    update public.accounts set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where id = a;
  end if;
end $$;

-- ===== 21차: 헤어 5종·눈 5종 추가 (배포할 때 적용) =====
insert into public.shop_items (id, slot, name, price, sort) values
 ('hair_braid','hair','땋은 머리',50,1301),
 ('hair_spike','hair','가시 머리',90,1302),
 ('hair_flick','hair','삐친 머리',50,1303),
 ('hair_messy','hair','헝클어진 머리',60,1304),
 ('hair_wave','hair','웨이브 머리',120,1305),
 ('eyes_serious','eyes','진지한 눈',30,1306),
 ('eyes_droopy','eyes','처진 눈',30,1307),
 ('eyes_surprised','eyes','놀란 눈',30,1308),
 ('eyes_cute','eyes','귀여운 눈',80,1309),
 ('eyes_caterpillar','eyes','송충이 눈썹',60,1310)
on conflict (id) do nothing;

-- ===== 22차: 펭귄·북극곰 치장품 12가지 (배포할 때 적용) =====
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('hat_penguin','hat','펭귄 모자',80,1301,null,null),
 ('hat_polar','hat','북극곰 털모자',80,1302,null,null),
 ('mask_penguin','mask','펭귄 부리',45,1303,null,null),
 ('shirt_penguin','shirt','펭귄 턱시도',150,1304,null,null),
 ('shirt_polar','shirt','북극곰 스웨터',150,1305,null,null),
 ('pajama_polar','pajama','북극곰 잠옷',150,1306,null,null),
 ('bag_penguin','bag','아기 펭귄 가방',200,1307,null,null),
 ('bag_polar','bag','아기 북극곰 가방',200,1308,null,null),
 ('shoes_penguin','shoes','펭귄 발 신발',60,1309,null,null),
 ('shoes_polar','shoes','북극곰 발 부츠',60,1310,null,null),
 ('glove_penguin','glove','펭귄 날개 장갑',60,1311,'rescue',3),
 ('glove_polar','glove','북극곰 발 장갑',60,1312,'rescue',3)
on conflict (id) do nothing;

-- ===== 23차: 눈덩이·이름표 꾸미기 값은 150덩이 (2027-01-02 적용) =====
update public.shop_items set price = 150 where slot in ('ball', 'name');

-- ===== 24차: 업적 달성 보상 (배포할 때 적용) =====
alter table public.accounts add column claimed text[] not null default '{}';   -- 받은 보상 ('hit:10' 꼴)
alter table public.teachers add column claimed text[] not null default '{}';

-- 보상표: 상 이름, 횟수, 덩이
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'teamwin']) a,
         (values (1, 10), (10, 100), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 10), ('peace', 10, 100), ('effort', 1, 10)) v
$$;

-- 팀전 승리('teamwin')도 센다
create or replace function public.add_awards(p_have jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select p_have || coalesce((select jsonb_object_agg(k, coalesce((p_have->>k)::int, 0) + 1)
    from (select distinct jsonb_array_elements_text(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end) as k) t
    where k in ('win', 'dodge', 'peace', 'effort', 'hit', 'rescue', 'teamwin')), '{}'::jsonb)
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb;
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

create or replace function public.shop(p_code text, p_token uuid default null, p_host uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb; won jsonb; taken text[];
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear, awards, claimed into money, mine, worn, won, taken from public.teachers where room_code = p_code;
  else
    select dung, owned, wear, awards, claimed into money, mine, worn, won, taken from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn, 'awards', won, 'claimed', to_json(taken),
    'rewards', (select json_agg(json_build_object('award', award, 'need', need, 'dung', dung) order by award, need) from public.reward_tiers()),
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price,
      'need', case when p_host is null then need_award end, 'count', case when p_host is null then need_count end) order by sort) from public.shop_items));
end $$;

-- 한 가지 상에서 달성했는데 아직 안 받은 보상을 모두 받는다. 받은 덩이를 돌려준다.
create or replace function public.claim_reward(p_code text, p_award text, p_token uuid default null, p_host uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare a uuid; won jsonb; taken text[]; pay int; keys text[];
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select awards, claimed into won, taken from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select awards, claimed into won, taken from public.accounts where id = a for update;
  end if;
  select sum(t.dung), array_agg(t.award || ':' || t.need) into pay, keys from public.reward_tiers() t
    where t.award = p_award and coalesce((won->>t.award)::int, 0) >= t.need and not (t.award || ':' || t.need = any(taken));
  if pay is null then raise exception '받을 수 있는 보상이 없습니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung + pay, claimed = claimed || keys where room_code = p_code;
  else
    update public.accounts set dung = dung + pay, claimed = claimed || keys where id = a;
  end if;
  return pay;
end $$;

revoke execute on function public.reward_tiers() from public, anon, authenticated;
grant execute on function public.claim_reward(text, text, uuid, uuid) to anon, authenticated;

-- ===== 25차: 오늘의 퀘스트 (배포할 때 적용) =====
-- quest: {"day": "2027-01-03", "done": ["play"], "claimed": ["play"]}. 날짜(한국 시간)가 바뀌면 새로 시작한다.
alter table public.accounts add column quest jsonb not null default '{}';
alter table public.teachers add column quest jsonb not null default '{}';

create or replace function public.quest_list() returns table (id text, dung int, sort int) language sql immutable set search_path = '' as $$
  values ('play', 1, 1), ('win', 1, 2)
$$;

-- 저장된 기록이 오늘 것이 아니면 빈 기록
create or replace function public.today_quest(p_quest jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when p_quest->>'day' = (now() at time zone 'Asia/Seoul')::date::text then p_quest
    else jsonb_build_object('day', (now() at time zone 'Asia/Seoul')::date::text, 'done', '[]'::jsonb, 'claimed', '[]'::jsonb) end
$$;

create or replace function public.mark_quest(p_quest jsonb, p_done text[]) returns jsonb language sql stable set search_path = '' as $$
  select case when cardinality(p_done) = 0 then p_quest else jsonb_set(public.today_quest(p_quest), '{done}',
    (select jsonb_agg(distinct v) from (select jsonb_array_elements_text(public.today_quest(p_quest)->'done')
      union all select unnest(p_done)) t(v))) end
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb; cleared text[];
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    -- 오늘의 퀘스트: 참여는 누구나, 승리는 팀전 승리 팀 또는 개인전 3위 안
    cleared := case when not fresh then '{}'::text[]
      when coalesce(item.won, item.rank <= 3) then array['play', 'win'] else array['play'] end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end,
        quest = public.mark_quest(quest, cleared)
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end,
        quest = public.mark_quest(a.quest, cleared)
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

create or replace function public.shop(p_code text, p_token uuid default null, p_host uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare money int; mine text[]; worn jsonb; won jsonb; taken text[]; q jsonb;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned, wear, awards, claimed, quest into money, mine, worn, won, taken, q from public.teachers where room_code = p_code;
  else
    select dung, owned, wear, awards, claimed, quest into money, mine, worn, won, taken, q from public.accounts where id = public.my_account(p_code, p_token);
  end if;
  return json_build_object('dung', money, 'owned', to_json(mine), 'wear', worn, 'awards', won, 'claimed', to_json(taken),
    'quests', (select json_agg(json_build_object('id', t.id, 'dung', t.dung,
        'done', coalesce((public.today_quest(q)->'done') ? t.id, false),
        'claimed', coalesce((public.today_quest(q)->'claimed') ? t.id, false)) order by t.sort) from public.quest_list() t),
    'rewards', (select json_agg(json_build_object('award', award, 'need', need, 'dung', dung) order by award, need) from public.reward_tiers()),
    'items', (select json_agg(json_build_object('id', id, 'slot', slot, 'name', name, 'price', price,
      'need', case when p_host is null then need_award end, 'count', case when p_host is null then need_count end) order by sort) from public.shop_items));
end $$;

-- 달성한 오늘의 퀘스트 보상을 하나 받는다. 받은 덩이를 돌려준다.
create or replace function public.claim_quest(p_code text, p_quest text, p_token uuid default null, p_host uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare a uuid; q jsonb; pay int;
begin
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select public.today_quest(quest) into q from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select public.today_quest(quest) into q from public.accounts where id = a for update;
  end if;
  select t.dung into pay from public.quest_list() t
    where t.id = p_quest and (q->'done') ? t.id and not (q->'claimed') ? t.id;
  if pay is null then raise exception '받을 수 있는 보상이 없습니다.'; end if;
  q := jsonb_set(q, '{claimed}', (q->'claimed') || to_jsonb(p_quest));
  if p_host is not null then
    update public.teachers set dung = dung + pay, quest = q where room_code = p_code;
  else
    update public.accounts set dung = dung + pay, quest = q where id = a;
  end if;
  return pay;
end $$;

revoke execute on function public.quest_list(), public.today_quest(jsonb), public.mark_quest(jsonb, text[]) from public, anon, authenticated;
grant execute on function public.claim_quest(text, text, uuid, uuid) to anon, authenticated;

-- ===== 26차: 게임 모드 '세력전' (배포할 때 적용) =====
alter table public.rooms drop constraint rooms_mode_check;
alter table public.rooms add constraint rooms_mode_check check (mode in ('solo', 'team', 'king'));

create or replace function public.host_set_mode(p_code text, p_host uuid, p_mode text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if p_mode is null or p_mode not in ('solo', 'team', 'king') then raise exception '알 수 없는 게임 모드입니다.'; end if;
  update public.rooms set mode = p_mode where code = p_code and status = 'lobby';
end $$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb; cleared text[];
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won,
      e->>'mode' as mode, (e->>'draw')::boolean as draw from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.mode = 'king' then (case when item.draw then 2 when item.won then 4 else 1 end)   -- 세력전: 승 4, 패 1, 무 2
        when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    -- 오늘의 퀘스트: 참여는 누구나, 승리는 팀전 승리 팀 또는 개인전 3위 안
    cleared := case when not fresh then '{}'::text[]
      when coalesce(item.won, item.rank <= 3) then array['play', 'win'] else array['play'] end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end,
        quest = public.mark_quest(quest, cleared)
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end,
        quest = public.mark_quest(a.quest, cleared)
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- ===== 27차: 제압상(세력전에서 왕을 잡은 사람) (배포할 때 적용) =====
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'teamwin', 'slay']) a,
         (values (1, 10), (10, 100), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 10), ('peace', 10, 100), ('effort', 1, 10)) v
$$;

create or replace function public.add_awards(p_have jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select p_have || coalesce((select jsonb_object_agg(k, coalesce((p_have->>k)::int, 0) + 1)
    from (select distinct jsonb_array_elements_text(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end) as k) t
    where k in ('win', 'dodge', 'peace', 'effort', 'hit', 'rescue', 'teamwin', 'slay')), '{}'::jsonb)
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb; cleared text[];
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won,
      e->>'mode' as mode, (e->>'draw')::boolean as draw from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.mode = 'king' then (case when item.draw then 2 when item.won then 4 else 1 end)   -- 세력전: 승 4, 패 1, 무 2
        when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end)
      + (case when item.awards ? 'slay' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    -- 오늘의 퀘스트: 참여는 누구나, 승리는 팀전 승리 팀 또는 개인전 3위 안
    cleared := case when not fresh then '{}'::text[]
      when coalesce(item.won, item.rank <= 3) then array['play', 'win'] else array['play'] end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end,
        quest = public.mark_quest(quest, cleared)
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end,
        quest = public.mark_quest(a.quest, cleared)
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- ===== 28차: 게임 모드 '탈출전' (배포할 때 적용). 덩이는 팀전과 같은 승 3·패 1 =====
alter table public.rooms drop constraint rooms_mode_check;
alter table public.rooms add constraint rooms_mode_check check (mode in ('solo', 'team', 'king', 'escape'));

create or replace function public.host_set_mode(p_code text, p_host uuid, p_mode text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_host(p_code, p_host);
  if p_mode is null or p_mode not in ('solo', 'team', 'king', 'escape') then raise exception '알 수 없는 게임 모드입니다.'; end if;
  update public.rooms set mode = p_mode where code = p_code and status = 'lobby';
end $$;

-- ===== 29차: 탈출상·검거상 (배포할 때 적용) =====
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'teamwin', 'slay', 'escape', 'arrest']) a,
         (values (1, 10), (10, 100), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 10), ('peace', 10, 100), ('effort', 1, 10)) v
$$;

create or replace function public.add_awards(p_have jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select p_have || coalesce((select jsonb_object_agg(k, coalesce((p_have->>k)::int, 0) + 1)
    from (select distinct jsonb_array_elements_text(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end) as k) t
    where k in ('win', 'dodge', 'peace', 'effort', 'hit', 'rescue', 'teamwin', 'slay', 'escape', 'arrest')), '{}'::jsonb)
$$;

create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb; cleared text[];
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won,
      e->>'mode' as mode, (e->>'draw')::boolean as draw from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.mode = 'king' then (case when item.draw then 2 when item.won then 4 else 1 end)   -- 세력전: 승 4, 패 1, 무 2
        when item.won is not null then (case when item.won then 3 else 1 end)      -- 팀전은 승패
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end)
      + (case when item.awards ? 'slay' then 1 else 0 end)
      + (case when item.awards ? 'escape' then 1 else 0 end)
      + (case when item.awards ? 'arrest' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    -- 오늘의 퀘스트: 참여는 누구나, 승리는 팀전 승리 팀 또는 개인전 3위 안
    cleared := case when not fresh then '{}'::text[]
      when coalesce(item.won, item.rank <= 3) then array['play', 'win'] else array['play'] end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end,
        quest = public.mark_quest(quest, cleared)
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end,
        quest = public.mark_quest(a.quest, cleared)
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- 30. 팀전 승리 업적 삭제(기록 횟수는 지우지 않고 보상 단계만 없앤다), 10번 달성 보상은 모두 50덩이
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'slay', 'escape', 'arrest']) a,
         (values (1, 10), (10, 50), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 10), ('peace', 10, 50), ('effort', 1, 10)) v
$$;

-- 31. 1번 달성 보상은 모두 5덩이
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'slay', 'escape', 'arrest']) a,
         (values (1, 5), (10, 50), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 5), ('peace', 10, 50), ('effort', 1, 5)) v
$$;

-- 32. 노력상에 10번 달성 보상(10덩이) 추가
create or replace function public.reward_tiers() returns table (award text, need int, dung int) language sql immutable set search_path = '' as $$
  select a, t.need, t.dung
    from unnest(array['win', 'hit', 'dodge', 'rescue', 'slay', 'escape', 'arrest']) a,
         (values (1, 5), (10, 50), (30, 150), (50, 200)) t(need, dung)
  union all select * from (values ('peace', 1, 5), ('peace', 10, 50), ('effort', 1, 5), ('effort', 10, 10)) v
$$;

-- 33. 팀전 덩이: 승리 4, 패배 1, 무승부 2
create or replace function public.host_save_result(p_code text, p_host uuid, p_ranks jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare fresh boolean; humans int; item record; total int; totals jsonb := '{}'; pay int; got jsonb; cleared text[];
begin
  perform public.require_host(p_code, p_host);
  if jsonb_typeof(p_ranks) is distinct from 'array' or jsonb_array_length(p_ranks) > 25 then raise exception '결과를 저장할 수 없습니다.'; end if;
  select not scored into fresh from public.rooms where code = p_code;
  select count(distinct e->>'id') into humans from jsonb_array_elements(p_ranks) e
    where e->>'id' = 'teacher' or exists (select 1 from public.players p where p.room_code = p_code and p.id::text = e->>'id' and p.account_id is not null);
  fresh := fresh and humans >= 2;
  for item in select distinct on (e->>'id') e->>'id' as id, (e->>'rank')::int as rank, e->'awards' as awards, (e->>'won')::boolean as won,
      e->>'mode' as mode, (e->>'draw')::boolean as draw from jsonb_array_elements(p_ranks) e loop
    total := null;
    if item.rank is null or item.rank < 1 then continue; end if;
    pay := case when not fresh then 0 else
      (case when item.mode = 'king' then (case when item.draw then 2 when item.won then 4 else 1 end)   -- 세력전: 승 4, 패 1, 무 2
        when item.mode = 'team' then (case when item.draw then 2 when item.won then 4 else 1 end)   -- 팀전: 승 4, 패 1, 무 2
        when item.won is not null then (case when item.won then 3 else 1 end)      -- 탈출전: 승 3, 패 1
        else (case item.rank when 1 then 5 when 2 then 4 when 3 then 3 else 1 end) end)
      + (case when item.awards ? 'dodge' or item.awards ? 'peace' then 1 else 0 end)
      + (case when item.awards ? 'hit' then 2 else 0 end)
      + (case when item.awards ? 'rescue' then 1 else 0 end)
      + (case when item.awards ? 'slay' then 1 else 0 end)
      + (case when item.awards ? 'escape' then 1 else 0 end)
      + (case when item.awards ? 'arrest' then 1 else 0 end) end;
    got := case when jsonb_typeof(item.awards) = 'array' then item.awards else '[]'::jsonb end
      || case when item.won then '["teamwin"]'::jsonb else '[]'::jsonb end;
    -- 오늘의 퀘스트: 참여는 누구나, 승리는 팀전 승리 팀 또는 개인전 3위 안
    cleared := case when not fresh then '{}'::text[]
      when coalesce(item.won, item.rank <= 3) then array['play', 'win'] else array['play'] end;
    if item.id = 'teacher' then
      update public.teachers set dung = dung + pay, awards = case when fresh then public.add_awards(awards, got) else awards end,
        quest = public.mark_quest(quest, cleared)
        where room_code = p_code returning dung into total;
    else
      update public.accounts a set dung = a.dung + pay, awards = case when fresh then public.add_awards(a.awards, got) else a.awards end,
        quest = public.mark_quest(a.quest, cleared)
        from public.players p where p.room_code = p_code and p.id::text = item.id and a.id = p.account_id returning a.dung into total;
    end if;
    if total is not null then totals := totals || jsonb_build_object(item.id, total); end if;
  end loop;
  update public.rooms set scored = true where code = p_code;
  return totals::json;
end $$;

-- 34. 피부색 값은 모두 50덩이(이미 산 사람은 그대로)
update public.shop_items set price = 50 where slot = 'skin';

-- 35. 눈덩이 200덩이, 이름표 300덩이, 새 눈덩이 5종·이름표 4종
update public.shop_items set price = 200 where slot = 'ball';
update public.shop_items set price = 300 where slot = 'name';
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('ball_cola','ball','콜라 눈덩이',200,1007,'hit',15),
 ('ball_burger','ball','햄버거 눈덩이',200,1008,'hit',15),
 ('ball_meteor','ball','운석 눈덩이',200,1009,'hit',15),
 ('ball_flame','ball','불꽃 눈덩이',200,1010,'hit',15),
 ('ball_bomb','ball','폭탄 눈덩이',200,1011,'hit',15),
 ('name_bolt','name','번개 이름표',300,1107,'win',15),
 ('name_wind','name','바람 이름표',300,1108,'win',15),
 ('name_flower','name','꽃무늬 이름표',300,1109,'win',15),
 ('name_wood','name','나무 이름표',300,1110,'win',15)
on conflict (id) do nothing;

-- 36. 이름표 값은 모두 200덩이, 군인 이름표 추가
update public.shop_items set price = 200 where slot = 'name';
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('name_army','name','군인 이름표',200,1111,'win',15)
on conflict (id) do nothing;

-- 37. 단색 눈덩이·이름표 3종씩은 150덩이
update public.shop_items set price = 150 where id in ('ball_pink', 'ball_mint', 'ball_gold', 'name_gold', 'name_pink', 'name_sky');

-- 38. 칭호(업적 10번, 1덩이)와 얼음 꾸미기(200덩이)
alter table public.shop_items drop constraint if exists shop_items_slot_check;
alter table public.shop_items add constraint shop_items_slot_check check (slot in ('skin','hat','hair','eyes','glasses','mask','shirt','pajama','bag','shoes','ball','name','glove','title','ice'));
insert into public.shop_items (id, slot, name, price, sort, need_award, need_count) values
 ('title_win','title','눈싸움 왕',1,1201,'win',10),
 ('title_dodge','title','회피의 달인',1,1202,'dodge',10),
 ('title_peace','title','평화 지킴이',1,1203,'peace',10),
 ('title_effort','title','불굴의 도전자',1,1204,'effort',10),
 ('title_hit','title','눈덩이 장인',1,1205,'hit',10),
 ('title_rescue','title','구급대장',1,1206,'rescue',10),
 ('title_slay','title','왕 사냥꾼',1,1207,'slay',10),
 ('title_escape','title','탈출의 명수',1,1208,'escape',10),
 ('title_arrest','title','열쇠 파수꾼',1,1209,'arrest',10),
 ('ice_snowman','ice','눈사람 얼음',200,1401,null,null),
 ('ice_crystal','ice','수정 얼음',200,1402,null,null),
 ('ice_gift','ice','선물 상자 얼음',200,1403,null,null),
 ('ice_bar','ice','아이스바 얼음',200,1404,null,null)
on conflict (id) do nothing;
create or replace function public.shop_buy(p_code text, p_item text, p_token uuid default null, p_host uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.shop_items; a uuid; money int; mine text[]; won jsonb;
begin
  select * into i from public.shop_items where id = p_item;
  if not found then raise exception '없는 물건입니다.'; end if;
  if p_host is not null then
    perform public.require_host(p_code, p_host);
    select dung, owned into money, mine from public.teachers where room_code = p_code for update;
  else
    a := public.my_account(p_code, p_token);
    select dung, owned, awards into money, mine, won from public.accounts where id = a for update;
  end if;
  if i.id = any(mine) then raise exception '이미 가진 물건입니다.'; end if;
  if p_host is null and i.need_award is not null and coalesce((won->>i.need_award)::int, 0) < i.need_count then
    raise exception '% %번을 받아야 살 수 있습니다.', case i.need_award when 'win' then '승리상' when 'dodge' then '회피상' when 'peace' then '평화상' when 'effort' then '노력상' when 'hit' then '타격상'
      when 'rescue' then '구출상' when 'slay' then '제압상' when 'escape' then '탈출상' when 'arrest' then '검거상' else '상' end, i.need_count;
  end if;
  if money < i.price then raise exception '덩이가 모자랍니다.'; end if;
  if p_host is not null then
    update public.teachers set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where room_code = p_code;
  else
    update public.accounts set dung = dung - i.price, owned = owned || i.id, wear = wear || jsonb_build_object(i.slot, i.id) where id = a;
  end if;
end $$;
