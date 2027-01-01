// 학급방 입장, 선생님 로그인, 관리자 승인, 대기실. 서버 상태는 Supabase 함수로 읽는다.
import { CONFIG } from './config.js';
import { createHostNet, createGuestNet } from './net.js';

async function rpc(name, args = {}) {
  const res = await fetch(`${CONFIG.supabase.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: CONFIG.supabase.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((data && data.message) || '서버에 연결하지 못했습니다.');
  if (data && data.error) throw new Error(data.error);
  return data;
}

// 비밀번호는 저장하지 않고 로그인 표(token)만 저장한다.
const saved = {
  get(store, key) { try { return JSON.parse(store().getItem(key)); } catch { return null; } },
  set(store, key, value) { try { value ? store().setItem(key, JSON.stringify(value)) : store().removeItem(key); } catch { /* 저장 불가 */ } },
};
const tabStore = () => window.sessionStorage;      // 이 탭에서만
const keepStore = () => window.localStorage;       // 자동 로그인

export function createLobby({ onSolo, onHost, onGuest, onState }) {
  const $ = (id) => document.getElementById(id);
  const screen = $('lobby'), banner = $('roomBanner');
  const views = ['entry', 'loginView', 'signupView', 'pendingView', 'adminView', 'room'];
  const lobby = { blocking: true };
  let student = null;          // { code, token }
  let login = null;            // 선생님·관리자 로그인 { token }
  let host = null;             // 승인된 선생님의 방 { code, key, title }
  let state = null;
  let net = null;              // 방에 있는 동안의 직접 연결
  let matched = false;         // 경기 화면인지
  let lobbyCount = 0;
  let view = 'entry';
  let timer = 0;
  let version = 0;             // 화면이 바뀌면 늦게 온 응답은 버린다
  let busy = false;

  const message = (text = '') => { $('lobbyMessage').textContent = text; };

  function show(next) {                     // views 중 하나, 또는 'game' | 'solo'
    view = next;
    const playing = view === 'game' || view === 'watch' || view === 'solo';
    lobby.blocking = !playing;
    screen.style.display = playing ? 'none' : 'grid';
    banner.style.display = view === 'watch' ? 'block' : 'none';
    for (const id of views) $(id).hidden = id !== view;
    if (playing && document.activeElement) document.activeElement.blur();
  }

  function stop() {
    clearTimeout(timer);
    version += 1;
    state = null;
    if (net) net.close();
    net = null;
    matched = false;
  }
  function go(next, text) { stop(); show(next); message(text); }
  const later = (work, ms) => { clearTimeout(timer); timer = setTimeout(work, ms); };

  function savedLogin() { return saved.get(tabStore, 'brawl-login') || saved.get(keepStore, 'brawl-login'); }
  function forgetLogin() {
    saved.set(tabStore, 'brawl-login', null);
    saved.set(keepStore, 'brawl-login', null);
    login = host = null;
  }
  function leaveStudent(text) {
    saved.set(tabStore, 'brawl-student', null);
    student = null;
    go('entry', text);
  }

  // ---------- 선생님·관리자 ----------
  async function openAccount() {
    stop();
    const mine = version;
    try {
      const info = await rpc('me', { p_token: login.token });
      if (mine !== version) return;
      if (!info) { forgetLogin(); go('loginView', '다시 로그인해 주세요.'); return; }
      if (info.role === 'admin') { await openAdmin(); return; }
      if (info.status === 'approved') {
        host = { code: info.code, key: info.host_key, title: `${info.school} ${info.class_name}` };
        refresh();
        return;
      }
      host = null;
      show('pendingView');
      $('pendingText').textContent = info.status === 'pending'
        ? `${info.school} ${info.class_name}: 관리자 승인을 기다리고 있습니다. 승인되면 학급코드가 나옵니다.`
        : `${info.school} ${info.class_name}: 승인되지 않은 계정입니다.`;
      message();
      later(openAccount, 5000);
    } catch (error) {
      if (mine !== version) return;
      message(error.message);
      later(openAccount, 5000);
    }
  }

  async function openAdmin() {
    stop();
    const mine = version;
    const list = await rpc('admin_list', { p_token: login.token });
    if (mine !== version) return;
    const label = { pending: '승인 대기', approved: '승인됨', rejected: '거절됨' };
    $('teacherList').replaceChildren(...list.map((t) => {
      const li = document.createElement('li');
      const who = document.createElement('span');
      who.textContent = `${t.school} ${t.class_name} (${t.login_id})${t.code ? ` · ${t.code}` : ''}`;
      const mark = document.createElement('em');
      mark.textContent = label[t.status];
      mark.className = t.status === 'approved' ? 'ok' : '';
      li.append(who, mark);
      for (const [status, text] of [['approved', '승인'], ['rejected', t.status === 'approved' ? '승인 취소' : '거절']]) {
        if (t.status === status) continue;
        const button = document.createElement('button');
        button.textContent = text;
        button.onclick = () => once(async () => {
          await rpc('admin_set', { p_token: login.token, p_teacher: t.id, p_status: status });
          await openAdmin();
        });
        li.append(button);
      }
      return li;
    }));
    if (!list.length) $('teacherList').textContent = '가입한 선생님이 아직 없습니다.';
    show('adminView');
    later(() => openAdmin().catch((error) => message(error.message)), 10000);
  }

  // ---------- 대기실 ----------
  function draw() {
    const players = state.players;
    const playing = state.status === 'playing';
    $('roomTitle').textContent = host ? host.title : state.title || '';
    $('roomCode').textContent = host ? host.code : student.code;
    $('roomCount').textContent = `${players.length}/25명 · 준비 ${players.filter((p) => p.ready).length}명`;
    $('roster').replaceChildren(...players.map((p) => {
      const li = document.createElement('li');
      if (p.id === state.you) li.className = 'me';
      const who = document.createElement('span');
      who.textContent = p.bot ? `🤖 ${p.name}` : `${p.number}번 ${p.name}`;
      const mark = document.createElement('em');
      const linked = !host || p.bot || (net && net.connected(p.id));
      mark.textContent = !p.online ? '연결 끊김' : !linked ? '연결 중…' : p.ready ? '준비' : '대기';
      mark.className = p.online && linked && p.ready ? 'ok' : '';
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
    $('readyButton').hidden = !!host;
    $('readyButton').textContent = me && me.ready ? '준비 취소' : '준비';
    $('botButton').hidden = !host || playing;
    $('startButton').hidden = !host || playing;
    $('startButton').disabled = players.length < 2 || players.some((p) => !p.ready || !(p.bot || (net && net.connected(p.id))));
    $('backButton').hidden = !host || !playing;
    $('leaveButton').textContent = host ? '로그아웃' : '나가기';
    $('roomHint').textContent = host
      ? (playing ? '게임이 진행 중입니다.' : '학급코드를 알려 주세요. 모두 준비하면 시작할 수 있습니다.')
      : net && net.connected() ? '연결됨. 준비를 누르고 선생님이 시작하기를 기다리세요.' : '선생님 컴퓨터와 연결하는 중입니다…';
  }

  const auth = () => (host ? { p_code: host.code, p_host: host.key } : { p_code: student.code, p_token: student.token });

  function connect() {
    if (host) {
      if (!net) net = createHostNet(rpc, auth());
      net.poll().catch((error) => message(error.message));
      return;
    }
    if (!net) {
      net = createGuestNet(rpc, auth());
      const mine = net;
      net.onMessage = (data) => {
        if (mine !== net) return;
        if (data.type === 'start') { matched = true; show('game'); onGuest(mine, data); }
        else if (data.type === 'end') { matched = false; refresh(); }        // 새 상태를 읽은 뒤 대기실 표시
        else if (matched) onState(data);
      };
      net.onLost = () => { if (mine === net && matched) { matched = false; show('room'); message('연결이 끊겨 다시 연결합니다.'); } };
    }
    net.connect().catch((error) => message(error.message));
  }

  async function refresh() {
    clearTimeout(timer);
    const mine = version;
    try {
      const next = await rpc('room_state', auth());
      if (mine !== version) return;
      if (!next) {
        if (host) openAccount();               // 승인 상태가 바뀜
        else leaveStudent('방에서 나왔습니다.');
        return;
      }
      state = next;
      connect();
      message();
      draw();
      // 늦게 도착한 옛 응답에 튕기지 않게, 두 번 연속 '대기'일 때만 경기 화면을 닫는다.
      lobbyCount = matched && state.status === 'lobby' ? lobbyCount + 1 : 0;
      if (lobbyCount >= 2) matched = false;
      if (!matched) show('room');
    } catch (error) {
      if (mine === version) message(error.message);
    }
    if (mine === version) later(refresh, 1500);
  }

  // 단추를 연달아 눌러도 한 번만 보낸다.
  async function once(work) {
    if (busy) return;
    busy = true;
    message();
    try { await work(); } catch (error) { message(error.message); }
    busy = false;
  }
  const act = (name, args = {}) => once(async () => { await rpc(name, { ...auth(), ...args }); await refresh(); });

  $('joinForm').onsubmit = (e) => {
    e.preventDefault();
    once(async () => {
      const joined = await rpc('join_room', {
        p_code: $('codeInput').value.trim().toUpperCase(),
        p_number: Number($('numberInput').value) || null,
        p_name: $('nameInput').value,
      });
      stop();
      host = null;
      student = { code: joined.code, token: joined.token };
      saved.set(tabStore, 'brawl-student', student);
      await refresh();
    });
  };
  $('teacherButton').onclick = () => {
    login = savedLogin();
    if (login) openAccount(); else go('loginView');
  };
  $('loginForm').onsubmit = (e) => {
    e.preventDefault();
    once(async () => {
      const result = await rpc('login', { p_id: $('loginId').value, p_password: $('loginPassword').value });
      $('loginPassword').value = '';
      forgetLogin();
      login = { token: result.token };
      // 관리자는 자동 로그인하지 않는다.
      saved.set(result.role === 'teacher' && $('keepLogin').checked ? keepStore : tabStore, 'brawl-login', login);
      await openAccount();
    });
  };
  $('toSignup').onclick = () => go('signupView');
  $('signupForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('newPassword').value !== $('newPassword2').value) { message('비밀번호 두 칸이 서로 다릅니다.'); return; }
    once(async () => {
      await rpc('teacher_signup', { p_school: $('schoolInput').value, p_class: $('classInput').value,
        p_id: $('newId').value, p_password: $('newPassword').value });
      $('loginId').value = $('newId').value;
      $('signupForm').reset();
      go('loginView', '가입했습니다. 로그인해 주세요. 관리자 승인 뒤에 학급코드가 나옵니다.');
    });
  };
  for (const button of document.querySelectorAll('[data-home]')) button.onclick = () => go('entry');
  const logout = () => once(async () => {
    stop();
    await rpc('logout', { p_token: login.token });
    forgetLogin();
    go('entry');
  });
  for (const button of document.querySelectorAll('[data-logout]')) button.onclick = logout;
  $('soloButton').onclick = () => { go('solo'); onSolo(); };
  $('readyButton').onclick = () => {
    const me = state.players.find((p) => p.id === state.you);
    act('set_ready', { p_ready: !(me && me.ready) });
  };
  $('botButton').onclick = () => act('host_add_bot');
  $('startButton').onclick = () => once(async () => {
    await rpc('host_start', auth());
    if (!onHost(net, state.players)) { await rpc('host_lobby', auth()); throw new Error('연결된 참가자가 2명 이상이어야 합니다.'); }
    matched = true;
    show('watch');
    await refresh();
  });
  const endMatch = () => once(async () => {
    await rpc('host_lobby', auth());            // 서버를 먼저 바꾼 뒤 학생에게 알린다
    if (net) net.broadcast({ type: 'end' });
    matched = false;
    await refresh();
  });
  $('backButton').onclick = endMatch;
  $('endButton').onclick = endMatch;
  $('leaveButton').onclick = () => {
    if (host) logout();
    else once(async () => { await rpc('leave_room', auth()); leaveStudent(''); });
  };

  show('entry');
  student = saved.get(tabStore, 'brawl-student');        // 학생: 새로고침하면 이어서 입장
  login = savedLogin();                                  // 선생님: 자동 로그인
  if (student) refresh();
  else if (login) openAccount();
  return lobby;
}
