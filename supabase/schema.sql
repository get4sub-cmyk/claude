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
