// 학급방 입장, 선생님 로그인, 관리자 승인, 대기실. 서버 상태는 Supabase 함수로 읽는다.
import { lookOf } from './items.js';
import { CONFIG } from './config.js';
import { createHostNet, createGuestNet } from './net.js';
import { portrait, shirtColor, colorFor } from './portrait.js';
import { drawQr } from './qr.js';
import { createPanels } from './panels.js';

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
  const views = ['entry', 'loginView', 'signupView', 'codeView', 'pendingView', 'adminView', 'room'];
  const lobby = { blocking: true };
  let student = null;          // { code, token }
  let login = null;            // 선생님·관리자 로그인 { token }
  let host = null;             // 승인된 선생님의 방 { code, key, title }
  let state = null;
  let roster = [];             // 대기실 명단(참여하는 선생님 포함)
  let net = null;              // 방에 있는 동안의 직접 연결
  let matched = false;         // 경기 화면인지
  let lobbyCount = 0;
  let drawn = '';              // 바뀐 것이 있을 때만 다시 그린다
  let view = 'entry';
  let timer = 0;
  let version = 0;             // 화면이 바뀌면 늦게 온 응답은 버린다
  let busy = false;
  let panels = null;           // 상점·비밀번호·학생 관리

  const message = (text = '') => { $('lobbyMessage').textContent = text; };

  function show(next) {                     // views 중 하나, 또는 'game' | 'solo'
    view = next;
    const playing = view === 'game' || view === 'watch' || view === 'solo';
    lobby.blocking = !playing;
    screen.style.display = playing ? 'none' : 'grid';
    banner.style.display = view === 'watch' ? 'block' : 'none';
    for (const id of views) $(id).hidden = id !== view;
    screen.dataset.view = view;
    if (view !== 'room' && panels) panels.close();
    if (playing && document.activeElement) document.activeElement.blur();
  }

  function stop() {
    clearTimeout(timer);
    version += 1;
    state = null;
    drawn = '';
    $('invite').hidden = true;
    if (panels) panels.close();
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
      if (info.status === 'approved' && !/^[0-9]{6}$/.test(info.code || '')) {   // 예전 영문 코드
        show('codeView');
        message();
        return;
      }
      if (info.status === 'approved') {
        host = { code: info.code, key: info.host_key, title: `${info.school} ${info.class_name}` };
        refresh();
        return;
      }
      host = null;
      show('pendingView');
      $('pendingText').textContent = info.status === 'pending'
        ? `${info.school} ${info.class_name}: 관리자 승인을 기다리고 있습니다. 승인되면 학급방이 열립니다.`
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
  // 선생님이 직접 뛰는지는 이 컴퓨터에 기억한다. 서버 명단에는 넣지 않는다.
  const playing = saved.get(keepStore, 'brawl-teacher') || { play: false, name: '선생님' };
  const teacherEntry = () => ({ id: 'teacher', dung: state.host_dung, wear: state.host_wear || {}, number: 0, name: playing.name.trim() || '선생님', ready: true, bot: false, online: true, teacher: true });
  const savePlaying = () => { saved.set(keepStore, 'brawl-teacher', playing); drawn = ''; if (state) draw(); };
  $('teacherPlay').checked = playing.play;
  $('teacherName').value = playing.name;
  $('teacherPlay').onchange = (e) => { playing.play = e.target.checked; savePlaying(); };
  $('teacherName').oninput = (e) => { playing.name = e.target.value; savePlaying(); };
  function slot(p, linked) {
    const li = document.createElement('li');
    if (!p) { li.className = 'empty'; li.textContent = '빈자리'; return li; }
    const ready = p.online && p.ready && linked(p);
    li.className = `${p.id === state.you ? 'me ' : ''}${ready ? 'ready' : ''}`;
    const face = document.createElement('img');
    face.src = portrait(colorFor(p), false, p.wear);
    face.alt = '';
    const who = document.createElement('b');
    who.textContent = p.name;
    const { tag: deco, title } = lookOf(p.wear);
    if (deco) who.className = `nm nm-${deco}`;
    const badge = document.createElement('small');
    badge.className = 'ttl';
    badge.textContent = title || '';
    const sub = document.createElement('small');
    sub.textContent = p.bot ? '연습 봇' : (p.teacher ? '선생님' : `${p.number}번`) + (p.id === state.you ? ` · ${p.dung || 0}덩이` : '');
    const mark = document.createElement('em');
    mark.textContent = !p.online ? '연결 끊김' : !linked(p) ? '연결 중…' : p.ready ? '준비' : '대기';
    li.append(face, ...(title ? [badge] : []), who, sub, mark);
    if (host && !p.teacher) {
      const kick = document.createElement('button');
      kick.textContent = p.bot ? '빼기' : '강퇴';
      kick.onclick = () => {
        if (p.bot || window.confirm(`${p.name} 학생을 내보낼까요? (다시 로그인하면 들어올 수 있습니다)`)) act('host_remove', { p_id: p.id });
      };
      li.append(kick);
    }
    return li;
  }

  // QR 초대: 배포한 주소가 있어야 다른 기기에서 열 수 있다.
  function invite() {
    const base = CONFIG.gameUrl || (window.location.protocol.startsWith('http') ? window.location.origin + window.location.pathname : '');
    const code = host ? host.code : student.code;
    const url = base && `${base}?code=${code}`;
    const drawnQr = !!url && drawQr($('qr'), url);
    $('qr').hidden = !drawnQr;
    $('inviteCode').textContent = code;
    $('inviteText').textContent = drawnQr ? url
      : '아직 게임 인터넷 주소가 없어 QR코드를 만들 수 없습니다. 게임을 배포하면 여기에 나타납니다.';
    $('invite').hidden = false;
  }

  function draw() {
    const joins = !!host && playing.play;
    roster = joins ? [teacherEntry(), ...state.players] : state.players;
    const players = roster;
    const running = state.status === 'playing';
    $('roomTitle').textContent = state.title || (host && host.title) || '';
    $('roomCode').textContent = host ? host.code : student.code;
    $('roomCount').textContent = `${players.length}/25명 · 준비 ${players.filter((p) => p.ready).length}명`;
    const linked = (p) => !host || p.bot || p.teacher || !!(net && net.connected(p.id));
    const signature = JSON.stringify([players, state.you, !!host, running, players.map(linked)]);
    if (signature !== drawn) {
      drawn = signature;
      $('roster').replaceChildren(...Array.from({ length: 25 }, (_, i) => slot(players[i], linked)));
    }
    const me = players.find((p) => p.id === state.you);
    $('readyButton').hidden = !!host;
    $('readyButton').textContent = me && me.ready ? '준비 취소' : '준비';
    const mode = state.mode || 'solo';
    for (const button of document.querySelectorAll('[data-mode]')) {
      button.classList.toggle('on', button.dataset.mode === mode);
      button.disabled = !host || running;
    }
    $('modeHint').textContent = mode === 'team' ? '시작하면 레드팀·블루팀이 랜덤으로 정해져요.'
      : mode === 'king' ? '상대 팀의 왕을 먼저 쓰러뜨리면 승리! 팀과 왕은 랜덤, 아이템은 없어요.'
      : mode === 'escape' ? '레드팀은 열쇠 2개로 1층 출입문을 열면 승리, 블루팀은 4분 동안 지키면 승리! 아이템은 열쇠뿐이에요.' : '';
    $('studentsButton').hidden = !host;
    $('pinButton').hidden = !!host;
    $('pinWarn').hidden = !!host || !state.first_pin;
    $('teacherJoin').hidden = !host || running;
    $('botButton').hidden = !host || running;
    $('startButton').hidden = !host || running;
    $('startButton').disabled = players.length < 2 || players.length > 25 || players.some((p) => !p.ready || !(p.bot || p.teacher || (net && net.connected(p.id))));
    $('backButton').hidden = !host || !running;
    $('leaveButton').textContent = host ? '로그아웃' : '나가기';
    $('roomHint').textContent = host
      ? (running ? '게임이 진행 중입니다.' : players.length > 25 ? '25명을 넘었습니다. 한 명을 빼거나 선생님 참여를 꺼 주세요.'
        : '학급코드를 알려 주세요. 모두 준비하면 시작할 수 있습니다.')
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
        p_code: $('codeInput').value.trim(),
        p_number: Number($('numberInput').value) || null,
        p_name: $('nameInput').value,
        p_pin: $('pinInput').value,
      });
      $('pinInput').value = '';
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
        p_id: $('newId').value, p_password: $('newPassword').value, p_code: $('newCode').value });
      $('loginId').value = $('newId').value;
      $('signupForm').reset();
      $('newCodeState').textContent = '';
      go('loginView', '가입했습니다. 로그인해 주세요. 관리자가 승인하면 학급코드를 쓸 수 있습니다.');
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
  for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => act('host_set_mode', { p_mode: button.dataset.mode });
  $('startButton').onclick = () => once(async () => {
    await rpc('host_start', auth());
    if (!onHost(net, roster, state.mode)) { await rpc('host_lobby', auth()); throw new Error('연결된 참가자가 2명 이상이어야 합니다.'); }
    matched = true;
    $('bannerText').textContent = playing.play ? '게임 참여 중 · 탈락하면 클릭해서 관전' : '관전 중 · 클릭 또는 Tab: 다음 학생';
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

  $('inviteButton').onclick = invite;
  $('inviteClose').onclick = () => { $('invite').hidden = true; };
  // 홈 화면의 캐릭터들, QR로 들어온 경우 학급코드 채우기
  document.querySelectorAll('[data-hero]').forEach((img, i) => { img.src = portrait(shirtColor(Number(img.dataset.hero)), i % 2 === 0, JSON.parse(img.dataset.wear || '{}'), '', 2); });
  const invited = new URLSearchParams(window.location.search).get('code');
  if (invited) $('codeInput').value = invited.slice(0, 6);

  // 학급코드를 치는 동안 중복인지 알려 준다.
  function checkCode(input, output) {
    const box = $(input), state = $(output);
    box.addEventListener('input', async () => {
      const code = box.value.replace(/\D/g, '').slice(0, 6);
      box.value = code;
      state.className = 'codeState';
      state.textContent = code && code.length < 6 ? '숫자 6자리를 입력해 주세요.' : '';
      if (code.length < 6) return;
      try {
        const free = await rpc('code_available', { p_code: code });
        if (box.value !== code) return;                      // 그사이에 바뀜
        state.className = free ? 'codeState' : 'codeState taken';
        state.textContent = free ? '✅ 사용할 수 있는 코드입니다.' : '⚠️ 중복된 학급코드입니다.';
      } catch { /* 보낼 때 다시 확인한다 */ }
    });
  }
  checkCode('newCode', 'newCodeState');
  checkCode('setCode', 'setCodeState');
  $('codeForm').onsubmit = (e) => {
    e.preventDefault();
    once(async () => {
      await rpc('teacher_set_code', { p_token: login.token, p_code: $('setCode').value });
      $('codeForm').reset();
      $('setCodeState').textContent = '';
      await openAccount();
    });
  };

  panels = createPanels({
    rpc,
    auth,
    // 상점의 입어 보기에 쓰는 내 옷 색
    me: () => ({ color: colorFor(host ? { number: 0 } : (state && state.players.find((p) => p.id === state.you)) || { number: 0 }) }),
    changed: async () => { drawn = ''; await refresh(); },
  });

  // 경기 결과를 서버에 보내 덩이를 적립하고, 참가자별 누적 덩이를 돌려받는다.
  lobby.saveResults = (ranks) => rpc('host_save_result', { ...auth(), p_ranks: ranks });

  show('entry');
  student = saved.get(tabStore, 'brawl-student');        // 학생: 새로고침하면 이어서 입장
  login = savedLogin();                                  // 선생님: 자동 로그인
  if (student) refresh();
  else if (login) openAccount();
  return lobby;
}
