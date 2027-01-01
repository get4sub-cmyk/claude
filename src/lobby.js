// 학급방 입장 화면과 대기실. 명단은 Supabase 함수로 2초마다 읽는다.
import { CONFIG } from './config.js';

async function rpc(name, args = {}) {
  const res = await fetch(`${CONFIG.supabase.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: CONFIG.supabase.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((data && data.message) || '서버에 연결하지 못했습니다.');
  return data;
}

const saved = {
  get(store, key) { try { return JSON.parse(store().getItem(key)); } catch { return null; } },
  set(store, key, value) { try { value ? store().setItem(key, JSON.stringify(value)) : store().removeItem(key); } catch { /* 저장 불가 */ } },
};
const studentStore = () => window.sessionStorage;    // 탭마다 따로: 한 컴퓨터에서 시험 가능
const hostStore = () => window.localStorage;         // 선생님은 창을 닫았다 열어도 방 유지

export function createLobby({ onPlay }) {
  const $ = (id) => document.getElementById(id);
  const screen = $('lobby'), banner = $('roomBanner');
  const lobby = { blocking: true };
  let session = null;          // { code, token } 또는 { code, host }
  let state = null;
  let timer = 0;
  let busy = false;

  const message = (text = '') => { $('lobbyMessage').textContent = text; };

  function show(view) {                     // 'entry' | 'room' | 'game' | 'solo'
    const playing = view === 'game' || view === 'solo';
    lobby.blocking = !playing;
    screen.style.display = playing ? 'none' : 'grid';
    banner.style.display = view === 'game' ? 'block' : 'none';
    $('entry').hidden = view !== 'entry';
    $('room').hidden = view !== 'room';
    if (playing && document.activeElement) document.activeElement.blur();
    $('resumeButton').hidden = !saved.get(hostStore, 'brawl-host');
  }

  function forget(text) {
    clearTimeout(timer);
    if (session) saved.set(session.host ? hostStore : studentStore, session.host ? 'brawl-host' : 'brawl-student', null);
    $('keyInput').value = '';
    session = state = null;
    show('entry');
    message(text);
  }

  function draw() {
    const host = !!session.host;
    const players = state.players;
    const playing = state.status === 'playing';
    $('roomCode').textContent = session.code;
    $('roomCount').textContent = `${players.length}/25명 · 준비 ${players.filter((p) => p.ready).length}명`;
    $('roster').replaceChildren(...players.map((p) => {
      const li = document.createElement('li');
      if (p.id === state.you) li.className = 'me';
      const who = document.createElement('span');
      who.textContent = p.bot ? `🤖 ${p.name}` : `${p.number}번 ${p.name}`;
      const mark = document.createElement('em');
      mark.textContent = !p.online ? '연결 끊김' : p.ready ? '준비' : '대기';
      mark.className = p.online && p.ready ? 'ok' : '';
      li.append(who, mark);
      if (host) {
        const remove = document.createElement('button');
        remove.textContent = '✕';
        remove.title = '내보내기';
        remove.onclick = () => act('host_remove', { p_id: p.id });
        li.append(remove);
      }
      return li;
    }));
    const me = players.find((p) => p.id === state.you);
    $('readyButton').hidden = host;
    $('readyButton').textContent = me && me.ready ? '준비 취소' : '준비';
    $('botButton').hidden = !host || playing;
    $('startButton').hidden = !host || playing;
    $('startButton').disabled = players.length < 2 || players.some((p) => !p.ready);
    $('backButton').hidden = !host || !playing;
    $('keyButton').hidden = !host;
    $('roomHint').textContent = host
      ? (playing ? '게임이 진행 중입니다.' : '학급코드를 알려 주세요. 모두 준비하면 시작할 수 있습니다.')
      : '준비를 누르고 선생님이 시작하기를 기다리세요.';
  }

  async function refresh() {
    clearTimeout(timer);
    const mine = session;
    if (!mine) return;
    try {
      const next = await rpc('room_state', { p_code: mine.code, p_token: mine.token || null, p_host: mine.host || null });
      if (session !== mine) return;
      if (!next) { forget(mine.host ? '선생님 열쇠가 맞지 않습니다.' : '방에서 나왔습니다.'); return; }
      const wasPlaying = state && state.status === 'playing';
      state = next;
      message();
      draw();
      if (!mine.host && state.status === 'playing') {
        if (!wasPlaying) { show('game'); onPlay(); }
      } else show('room');
    } catch (error) {
      if (session === mine) message(error.message);
    }
    clearTimeout(timer);
    if (session === mine) timer = setTimeout(refresh, 2000);
  }

  // 단추를 연달아 눌러도 한 번만 보낸다.
  async function once(work) {
    if (busy) return;
    busy = true;
    message();
    try { await work(); } catch (error) { message(error.message); }
    busy = false;
  }

  const auth = () => (session.host ? { p_code: session.code, p_host: session.host } : { p_code: session.code, p_token: session.token });
  const act = (name, args = {}) => once(async () => { await rpc(name, { ...auth(), ...args }); await refresh(); });

  $('joinForm').onsubmit = (e) => {
    e.preventDefault();
    once(async () => {
      const joined = await rpc('join_room', {
        p_code: $('codeInput').value.trim().toUpperCase(),
        p_number: Number($('numberInput').value) || null,
        p_name: $('nameInput').value,
      });
      session = { code: joined.code, token: joined.token };
      saved.set(studentStore, 'brawl-student', session);
      await refresh();
    });
  };
  $('createButton').onclick = () => once(async () => {
    const made = await rpc('create_room');
    session = { code: made.code, host: made.host_key };
    saved.set(hostStore, 'brawl-host', session);
    await refresh();
  });
  $('soloButton').onclick = () => { show('solo'); onPlay(); };
  $('readyButton').onclick = () => {
    const me = state.players.find((p) => p.id === state.you);
    act('set_ready', { p_ready: !(me && me.ready) });
  };
  $('botButton').onclick = () => act('host_add_bot');
  $('startButton').onclick = () => act('host_start');
  $('backButton').onclick = () => act('host_lobby');
  // 선생님은 화면만 나가고(학급방은 남는다), 학생은 대기실 명단에서 빠진다(계정은 남는다).
  $('leaveButton').onclick = () => once(async () => {
    if (!session.host) { await rpc('leave_room', auth()); forget(''); return; }
    clearTimeout(timer);
    session = state = null;
    show('entry');
  });
  // 선생님 열쇠: 다른 컴퓨터에서 같은 학급방을 여는 비밀 글자.
  $('keyButton').onclick = async () => {
    const key = `${session.code}:${session.host}`;
    try { await navigator.clipboard.writeText(key); message('선생님 열쇠를 복사했습니다. 학생에게는 보여 주지 마세요.'); }
    catch { window.prompt('이 선생님 열쇠를 복사해 두세요. 학생에게는 보여 주지 마세요.', key); }
  };
  $('keyForm').onsubmit = (e) => {
    e.preventDefault();
    const [code, host] = $('keyInput').value.trim().split(':');
    if (!code || !/^[0-9a-f-]{36}$/i.test(host || '')) { message('선생님 열쇠를 다시 확인해 주세요.'); return; }
    session = { code: code.toUpperCase(), host };
    saved.set(hostStore, 'brawl-host', session);
    refresh();
  };
  $('resumeButton').onclick = () => { session = saved.get(hostStore, 'brawl-host'); if (session) refresh(); };

  show('entry');
  session = saved.get(studentStore, 'brawl-student');     // 새로고침하면 이어서 입장
  if (session) refresh();
  return lobby;
}
