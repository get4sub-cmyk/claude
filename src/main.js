// 장면, 조명, 카메라, 게임 루프
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildMap } from './map.js';
import { stepBody, groundBelow } from './physics.js';
import { createCharacter, createCrown, drawCharacter, createPadlock } from './entities.js';
import { createCombat, createWeapon, updateWeapon, BALL_STYLES } from './combat.js';
import { findAim, throwDirection } from './aim.js';
import { createNav, createBot } from './bot.js';
import { createAudio } from './audio.js';
import { createIce } from './ice.js';
import { createGimmicks, inGym } from './gimmicks.js';
import { createLobby } from './lobby.js';
import { colorFor } from './portrait.js';
import { createTouch } from './touch.js';
import { createMinimap } from './minimap.js';
import { rankPlayers, teamWinner, TEAMS, AWARD_KEYS } from './score.js';
import { createResults } from './results.js';
import { POWERS, revivable, roomSpots, centerSpots, createPickups, KEYS } from './pickups.js';
import { lookOf } from './items.js';
import { JOBS, assignJobs, jobMark, stairSeals } from './skills.js';

const handheld = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);   // 태블릿은 가볍게 그린다
const renderer = new THREE.WebGLRenderer({ antialias: true });
let pixelRatio = Math.min(window.devicePixelRatio, handheld ? 1.25 : 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;      // 움직이지 않는 사물만 그림자를 만든다
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.color.sky);

const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, 0.5, 120);

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.4));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
sun.position.set(-12, 34, 22);
sun.target.position.set(0, 0, 5);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(handheld ? 1024 : 2048, handheld ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 5, far: 95 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);

const floors = buildMap(scene);

const colliders = floors.flatMap((f) => f.colliders);
const minimap = createMinimap(floors, document.getElementById('minimap'));
const nav = createNav(floors);
const walkable = nav.reachable(CONFIG.spawn);
const pickups = createPickups(scene, roomSpots(floors, walkable), colliders, centerSpots(floors, walkable));

// 경기 참가자. role: 'solo'(혼자 연습) | 'host'(선생님: 계산과 관전) | 'guest'(학생: 조작과 표시)
let role = 'solo';
let net = null;
let fighters = [];
let me = null;                 // 내가 조종하는 참가자(선생님은 없음)
let watched = null;            // 화면이 따라가는 참가자
let winner = null;
let winnerAge = 0;
let timeLeft = CONFIG.matchTime;
let board = null;              // 경기가 끝나면 순위표
let saveNote = '';             // 덩이 적립 상태 안내
let matchNumber = 0;
let teamMode = false;
let gameMode = 'solo';         // 'solo'(개인전·연습) | 'team' | 'king'(세력전) | 앞으로 추가할 모드
const kingMode = () => gameMode === 'king';
const escapeMode = () => gameMode === 'escape';
const doomMode = () => gameMode === 'doom';
const matchTime = () => (doomMode() ? CONFIG.doom.time : CONFIG.matchTime);
const respawnRule = () => (kingMode() ? CONFIG.king : escapeMode() ? CONFIG.escape : null);   // 죽어도 다시 살아나는 모드
let teamDeaths = { red: 0, blue: 0 };   // 세력전·탈출전: 팀이 죽은 횟수
const coldOn = () => CONFIG.cold.modes.includes(gameMode);
const isOut = (ch) => (teamMode ? ch.dead : ch.hp <= 0);     // 팀전은 얼음 시간이 끝나야 탈락
const friend = (a, b) => teamMode && a.ch.team === b.ch.team;
let outAge = 0;                // 탈락한 뒤 지난 시간
let events = [];               // 학생에게 보낼 효과
let sendClock = 0;
const sent = { j: 0, d: 0, t: 0, i: 0, s: 0, h: 0, point: null };          // 학생이 누른 횟수
const audio = createAudio();
const volumeAt = (pos) => (watched ? Math.max(0, 1 - Math.hypot(pos.x - watched.ch.pos.x, (pos.y - watched.ch.pos.y) * 2, pos.z - watched.ch.pos.z) / 22) : 0);
const ice = createIce(scene, (ch) => {
  audio.play('shatter', volumeAt(ch.pos));
  shake = Math.max(shake, 0.3);
});
let shake = 0;
let flash = 0;
const flashScreen = document.getElementById('flash');
const coldScreen = document.getElementById('cold');
const popups = [];

// 화면 가장자리에 낄 서리 무늬를 한 번 그려 둔다.
function frostImage() {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 960, t = canvas.height = 600;
  const g = canvas.getContext('2d');
  const fog = g.createRadialGradient(w / 2, t / 2, t * 0.5, w / 2, t / 2, w * 0.64);
  fog.addColorStop(0, 'rgba(210,240,255,0)');
  fog.addColorStop(0.6, 'rgba(210,240,255,0.12)');
  fog.addColorStop(1, 'rgba(225,245,255,0.75)');
  g.fillStyle = fog;
  g.fillRect(0, 0, w, t);
  g.lineCap = 'round';
  const crystal = (x, y, angle, length, depth) => {       // 가지를 치며 자라는 얼음 결정
    const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length;
    g.lineWidth = depth;
    g.strokeStyle = `rgba(245,252,255,${0.35 + depth * 0.18})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    if (depth <= 1) return;
    for (const k of [0.4, 0.75]) {
      for (const side of [-1, 1]) crystal(x + (ex - x) * k, y + (ey - y) * k, angle + side * 1.05, length * 0.42, depth - 1);
    }
  };
  for (let i = 0; i < 70; i++) {
    const side = i % 4, k = Math.random();
    const x = side === 0 ? 0 : side === 1 ? w : k * w;
    const y = side === 2 ? 0 : side === 3 ? t : k * t;
    const inward = [0, Math.PI, Math.PI / 2, -Math.PI / 2][side];
    crystal(x, y, inward + (Math.random() - 0.5) * 1.3, 18 + Math.random() * 40, 3);
  }
  return canvas.toDataURL();
}
flashScreen.style.backgroundImage = `url(${frostImage()})`;

function popup(className, text, x, y, z) {                   // 머리 위로 떠오르는 글자
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  document.getElementById('bars').appendChild(el);
  popups.push({ el, pos: new THREE.Vector3(x, y, z), age: 0 });
}

// 효과음과 화면 효과. 방장은 같은 내용을 학생에게도 보낸다.
const round2 = (v) => Math.round(v * 100) / 100;
function effect(kind, i = -1, x = 0, y = 0, z = 0, extra = 0) {
  if (role === 'host') events.push([kind, i, round2(x), round2(y), round2(z), extra]);
  const f = fighters[i];
  const mine = f && f === me;
  const at = { x, y, z };
  if (kind === 'hit' && f) {
    audio.play(mine ? 'hurt' : 'hit', mine ? 1 : volumeAt(at));
    shake = Math.max(shake, mine ? 0.35 : 0.15 * volumeAt(at));
    if (mine) flash = 1;
    popup(mine ? 'popup mine' : 'popup', `-${extra || CONFIG.combat.damage}`, x, y, z);
  } else if (kind === 'cold' && f) {
    if (mine) { audio.play('hurt', 0.6); flash = Math.max(flash, 0.6); }
    popup(mine ? 'popup mine' : 'popup', `❄️ -${CONFIG.cold.damage}`, x, y, z);
  } else if (kind === 'ice' && f) {
    if (mine) { audio.play('hurt'); flash = 1; }
    popup(mine ? 'popup mine' : 'popup', `🧊 -${CONFIG.pickup.ice}`, x, y, z);
  } else if (kind === 'notrap') {
    if (mine) popup('popup note', '함정이 너무 가까워요', x, y, z);
  } else if (kind === 'healed') {
    if (mine) audio.play('reload');
    popup('popup note', '💚 회복!', x, y, z);
  } else if (kind === 'skill') audio.play('dash', mine ? 1 : volumeAt(at));
  else if (kind === 'teamfull') {
    if (mine) popup('popup note', '다친 팀원이 없어요', x, y, z);
  } else if (kind === 'full') {
    if (mine) popup('popup note', '체력이 가득해요', x, y, z);
  } else if (kind === 'nowall') {
    if (mine) popup('popup note', '여기에는 못 세워요', x, y, z);
  } else if (kind === 'revive') {
    audio.play('reload', mine ? 1 : volumeAt(at));
    popup('popup note', '⛑️ 부활!', x, y, z);
  } else if (kind === 'nokit') {
    if (mine) popup('popup note', '살릴 팀원이 가까이에 없었어요', x, y, z);
  } else if (kind === 'nolock') {
    if (mine) popup('popup note', '1층 출입문 자물쇠 앞에서 쓰세요', x, y, z);
  } else if (kind === 'unlock') {
    audio.play('reload');
    popup('popup note', `🔓 ${extra === 'goldkey' ? '금' : '은'} 자물쇠가 열렸어요!`, x, y, z);
    banner(`🔓 ${extra === 'goldkey' ? '금' : '은'} 자물쇠가 열렸어요!`, 'cold long');
  } else if (kind === 'giant') audio.play('reload', mine ? 1 : volumeAt(at));
  else if (kind === 'pickup') { if (mine) audio.play('reload'); }
  else if (kind === 'use') audio.play('dash', mine ? 1 : volumeAt(at) * 0.5);
  else if (kind === 'slip' || kind === 'sticky') audio.play('bounce', mine ? 1 : volumeAt(at));
  else if (kind === 'splash') {
    audio.play('splash', volumeAt(at));
    combat.splash(new THREE.Vector3(x, y, z), extra);
  } else if (kind === 'throw' || kind === 'jump' || kind === 'glass') audio.play(kind, volumeAt(at));
  else if (kind === 'bounce') audio.play('bounce', volumeAt(at) * 0.6);
  else if ((kind === 'dash' || kind === 'empty') && mine) audio.play(kind);
}
const combat = createCombat(scene, (type, target, pos, extra, amount) => {
  if (type === 'splash') { effect('splash', -1, pos.x, pos.y, pos.z, extra); gimmicks.impact(pos); return; }
  const victim = fighters.findIndex((f) => f.ch === target);
  score(fighters.find((f) => f.ch === extra), fighters[victim]);
  effect('hit', victim, pos.x, pos.y, pos.z, amount);
});

function revive(ch) {
  const f = fighters.find((o) => o.ch === ch);
  ice.thaw(ch);
  ch.hp = CONFIG.team.reviveHp;
  ch.invulnerable = CONFIG.team.reviveSafe;
  ch.stun = ch.down = 0;
  ch.vel.set(0, 0, 0);
  f.stats.diedAt = null;
  effect('revive', fighters.indexOf(f), ch.pos.x, ch.pos.y, ch.pos.z);
}

// 탈출전: 열쇠가 처음 놓이는 자리와 출입문의 자물쇠
const KEY_FLOOR = { silverkey: 3, goldkey: 4 };
const KEY_NAME = { silverkey: '🗝️ 은', goldkey: '🔑 금' };
const { door } = CONFIG.escape;
const locks = Object.fromEntries(KEYS.map((kind, i) => {
  const mesh = createPadlock(kind === 'goldkey' ? 0xffc21f : 0xd6dee8);
  mesh.position.set(door.x + (i ? 0.85 : -0.85), floors[0].baseY + 1.4, door.z - 1.5);     // 간판에 가리지 않게 문 앞쪽에
  mesh.scale.setScalar(1.5);
  mesh.visible = false;
  scene.add(mesh);
  return [kind, { mesh, open: false }];
}));
let keySpots = {};
const lockSpot = (kind) => ({ x: locks[kind].mesh.position.x, y: floors[0].baseY, z: door.z - 2 });
const atLock = ({ pos }, kind) => Math.abs(pos.y - floors[0].baseY) < 1.2 &&
  Math.hypot(pos.x - locks[kind].mesh.position.x, pos.z - locks[kind].mesh.position.z) < CONFIG.escape.lockReach;

function resetEscape() {                                   // 방장(또는 연습)만 열쇠를 놓는다
  keySpots = {};
  for (const lock of Object.values(locks)) lock.open = false;
  if (!escapeMode() || role === 'guest') return;
  const rooms = roomSpots(floors, walkable);
  for (const kind of KEYS) {
    const list = rooms[KEY_FLOOR[kind] - 1];
    keySpots[kind] = list[Math.floor(Math.random() * list.length)];
    pickups.putKey(kind, keySpots[kind]);
  }
}

// 열쇠를 가진 사람이 죽거나 나가면 처음 자리에 다시 놓는다
function updateEscape() {
  for (const f of fighters) {
    if (f.ch.hp > 0 && !f.left) continue;
    for (let i = f.items.length - 1; i >= 0; i--) if (KEYS.includes(f.items[i])) { f.items.splice(i, 1); f.stock.splice(i, 1); }
  }
  for (const kind of KEYS) {
    if (!locks[kind].open && !pickups.boxes.some((b) => b.kind === kind) && !fighters.some((f) => f.items.includes(kind))) pickups.putKey(kind, keySpots[kind]);
  }
}

function keyStatus(kind) {
  if (locks[kind].open) return `${KEY_NAME[kind]} 🔓`;
  const box = pickups.boxes.find((b) => b.kind === kind);
  return `${KEY_NAME[kind]} ${box ? `${levelOf(box.y)}층` : '레드가 가짐'}`;
}

function itemEvent(kind, fighter, item) {
  if (kind === 'unlock') {                                  // 열렸으면 true: 열쇠를 쓴 것으로 친다
    if (!escapeMode() || fighter.ch.team !== 'red' || !atLock(fighter.ch, item)) {
      const { x, y, z } = fighter.ch.pos;
      effect('nolock', fighters.indexOf(fighter), x, y, z);
      return false;
    }
    locks[item].open = true;
    fighter.stats.unlocked = true;                          // 탈출상
    effect('unlock', fighters.indexOf(fighter), door.x, floors[0].baseY, door.z - 1, item);
    return true;
  }
  if (kind === 'revive') { fighter.stats.saves += 1; revive(item); return; }        // item 자리에 살릴 캐릭터가 온다
  if (kind === 'ice' && fighter.ch.hp <= 0) fighter.stats.diedAt = elapsed();   // 함정은 맞은 횟수·얼린 횟수에 넣지 않는다
  const { x, y, z } = fighter.ch.pos;
  effect(kind, fighters.indexOf(fighter), x, y, z, item);
}

// 맞힌 사람과 맞은 사람의 기록
function score(attacker, victim) {
  if (!victim) return;
  victim.stats.taken += 1;
  if (attacker) attacker.stats.hits += 1;
  if (victim.ch.hp <= 0) {
    victim.stats.diedAt = matchTime() - timeLeft;
    if (attacker) attacker.stats.kills += 1;
    if (attacker && victim.king) attacker.stats.slew = true;      // 세력전: 왕을 쓰러뜨림(제압상)
    if (attacker && victim.items.some((k) => KEYS.includes(k))) attacker.stats.caught = true;   // 탈출전: 검거상
  }
}

// 왕 표시: 금관과 이름표의 👑
function setKing(f, on) {
  f.king = on;
  if (on && !f.crown) { f.crown = createCrown(); f.ch.model.add(f.crown); }
  if (f.crown) f.crown.visible = on;
  if (f.bar) f.bar.classList.toggle('king', on);
}
const kingOf = (team) => fighters.find((f) => f.king && f.ch.team === team);

// 왕이 접속을 끊으면 같은 팀의 다른 사람에게 왕관을 넘긴다(살아 있는 사람, 사람 먼저)
function passCrown(old) {
  const mates = fighters.filter((f) => f !== old && f.ch.team === old.ch.team && !f.left)
    .sort((a, b) => ((b.ch.hp > 0) - (a.ch.hp > 0)) || ((a.kind === 'bot') - (b.kind === 'bot')));
  if (!mates.length) return false;
  setKing(old, false);
  setKing(mates[0], true);
  if (mates[0].ch.hp <= 0) respawn(mates[0]);
  return true;
}

// 세력전: 죽은 사람은 잠시 뒤 처음 자리에서 다시 시작한다
function respawn(f) {
  const { ch } = f;
  ice.thaw(ch);
  Object.assign(ch, { hp: CONFIG.combat.maxHp, dead: false, down: 0, stun: 0, invulnerable: respawnRule().safe, throwing: 0, ammo: CONFIG.combat.magazine });
  ch.pos.copy(ch.home);
  ch.vel.set(0, 0, 0);
  f.weapon = createWeapon();
  f.pending = null;
  f.dash.left = f.dash.cooldown = 0;
  f.counted = false;
  f.wait = 0;
}

function updateRespawn(dt) {
  for (const f of fighters) {
    const { ch } = f;
    if (ch.hp <= 0 && !f.counted) {                        // 이번 죽음을 한 번만 센다
      f.counted = true;
      if (!f.left) { f.stats.deaths += 1; teamDeaths[ch.team] += 1; f.stats.firstDeath ??= elapsed(); }
    }
    if (!ch.dead || f.king || f.left || winner) continue;
    f.wait -= dt / CONFIG.gameSpeed;
    if (f.wait <= 0) respawn(f);
  }
}

function updateEffects(dt) {
  shake = Math.max(0, shake - dt * 1.4);
  flash = Math.max(me && me.ch.hp <= 0 && watched === me ? 1 : 0, flash - dt * 0.7);     // 서리가 서서히 녹는다
  flashScreen.style.opacity = Math.min(0.85, flash * 1.4);
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.age += dt;
    screen.copy(p.pos);
    screen.y += 2.2 + p.age;
    screen.project(camera);
    p.el.style.left = `${((screen.x + 1) / 2) * window.innerWidth}px`;
    p.el.style.top = `${((1 - screen.y) / 2) * window.innerHeight}px`;
    p.el.style.opacity = Math.max(0, 1 - p.age / 0.8);
    if (p.age > 0.8) { p.el.remove(); popups.splice(i, 1); }
  }
}

const gimmicks = createGimmicks(scene, colliders,
  (pos) => effect('glass', -1, pos.x, pos.y, pos.z),
  (ball) => effect('bounce', -1, ball.x, CONFIG.gym.y, ball.z));

const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.32, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }),
);
aimRing.rotation.x = -Math.PI / 2;
scene.add(aimRing);

const keys = new Set();
let jumpQueued = false;
let itemQueued = 0;                                        // 쓸 아이템 칸(1·2), 0이면 안 씀
let skillQueued = false;
let clicked = false;
let holding = false;                                       // 탄창이 가득할 때 누른 채(손을 떼면 던진다)
let paused = false;

function startDash(f) {                                    // 남은 시간은 실제 시간(초) 기준
  if (winner || f.dash.cooldown > 0 || f.ch.hp <= 0) return;
  f.dash.left = CONFIG.dash.time;
  f.dash.cooldown = CONFIG.dash.cooldown;
  effect('dash', fighters.indexOf(f));
}
const pauseScreen = document.getElementById('pause');

function setPaused(value) {
  paused = value;
  pauseScreen.style.display = paused ? 'grid' : 'none';
  jumpQueued = false;
  itemQueued = 0;
  clicked = false;
  holding = false;
}
const pointer = new THREE.Vector2();

// 살아 있는 참가자를 차례로 본다(관전).
function watchNext() {
  if (role === 'solo') return;
  const alive = fighters.filter((f) => f.ch.hp > 0 && (!me || !teamMode || friend(f, me)));   // 팀전은 우리 팀만
  if (!alive.length) return;
  follow(alive[(alive.indexOf(watched) + 1) % alive.length]);
}
// 대기실·상점에서는 M 키 대신 단추로 소리를 끄고 켠다.
const soundButton = document.getElementById('soundButton');
const toggleSound = () => { soundButton.textContent = audio.toggleMute() ? '🔇 소리 꺼짐' : '🔊 소리 켜짐'; };
soundButton.onclick = () => { audio.unlock(); toggleSound(); };
window.addEventListener('keydown', (e) => {
  if (lobby.blocking) return;                               // 입력창에 글을 쓰는 중
  audio.unlock();
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if (e.code === 'Tab') { e.preventDefault(); if (!me || isOut(me.ch)) watchNext(); }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && !paused) jumpQueued = true;
  }
  if (role === 'solo') {                                    // 혼자 연습에서만
    if (e.code === 'KeyR') { setPaused(false); restart(); }
    if (e.code === 'KeyP' && !e.repeat) setPaused(!paused);
    if (e.code === 'KeyB' && !paused) moveDummy();
  }
  if (e.code === 'KeyR' && role !== 'solo' && doomMode() && !e.repeat && me && !paused) skillQueued = true;
  const slot = { KeyT: 1, Digit1: 1, Numpad1: 1, Digit2: 2, Numpad2: 2 }[e.code];
  if (slot && !e.repeat && me && !paused) itemQueued = slot;
  if (e.code.startsWith('Shift') && !e.repeat && me && !paused) {
    if (role === 'guest') sent.d += 1; else startDash(me);
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); holding = false; });
// 조준 고리는 마우스 위치와 1:1로 움직인다(감도 고정).
const place = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
window.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' || e.target === renderer.domElement) place(e); });
window.addEventListener('pointerup', (e) => {
  audio.unlock();                                           // 태블릿은 손을 뗄 때 소리를 켤 수 있다
  if (e.button !== 0 || !holding || e.pointerType === 'touch' && e.target !== renderer.domElement) return;
  holding = false;
  if (me && !me.ch.giant && !paused) clicked = true;        // 다 모으기 전에 떼면 보통 눈덩이
});
window.addEventListener('pointercancel', () => { holding = false; });
window.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.button !== 0 || paused || lobby.blocking) return;
  if (e.target !== renderer.domElement) return;
  place(e);
  if (!me || me.ch.hp <= 0) { if (!me || isOut(me.ch)) watchNext(); }   // 관전 중 클릭: 다음 친구
  else if (!me.ch.giant && me.weapon.ammo >= CONFIG.combat.magazine) holding = true;
  else clicked = true;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const offset = new THREE.Vector3();

// 조준 고리는 마우스 바로 아래의 바닥·책상·상대 위에 놓인다.
const raycaster = new THREE.Raycaster();
let aim = null;
function updateAim() {
  raycaster.setFromCamera(pointer, camera);
  const found = findAim(raycaster.ray, floors[level - 1].colliders,
    fighters.filter((f) => f !== me && !(me && friend(f, me)) && levelOf(f.ch.pos.y) === level).map((f) => f.ch));
  if (!found) return;
  aim = found;
  const beaker = !found.onTarget && gimmicks.beakerAt(found.mark);   // 비커를 가리키면 비커 높이로 던진다
  if (beaker) aim.point = { x: beaker.pos.x, y: beaker.pos.y + 0.2, z: beaker.pos.z };
  aimRing.position.set(aim.mark.x, aim.mark.y + 0.05, aim.mark.z);
  aimRing.material.color.set(aim.onTarget ? 0xff4d4d : beaker ? 0x7ddc3a : 0xffffff);
}

const touch = createTouch({
  onPress: (name) => {
    if (lobby.blocking) return;
    audio.unlock();
    if (role === 'solo' && name === 'restart') { setPaused(false); restart(); return; }
    if (role === 'solo' && name === 'pause') { setPaused(!paused); return; }
    if (!me || paused) return;
    if (name === 'jump') jumpQueued = true;
    if (name === 'skill' && doomMode()) skillQueued = true;
    if (name === 'item' || name === 'slot1') itemQueued = 1;
    if (name === 'slot2') itemQueued = 2;
    if (name === 'dash') { if (role === 'guest') sent.d += 1; else startDash(me); }
  },
});

const reachOf = (f) => (f.ch.giant ? CONFIG.giant.range : CONFIG.combat.ballRange) * (f.ch.fx.range > 0 ? CONFIG.pickup.rangeBoost : 1);

let stickDown = false, stickCharge = false, stickHolds = false, stickMade = false;
// 오른쪽 조이스틱 방향을 화면의 조준 위치로 바꾼다. 살짝 눌렀다 떼면 가까운 상대에게 던진다.
function touchAim() {
  let shot = touch.takeShot();
  const held = touch.aiming;
  const centred = !!held && Math.hypot(held.x, held.y) <= 0.35;
  if (held && !stickDown) stickCharge = !!me && !me.ch.giant && me.weapon.ammo >= CONFIG.combat.magazine;
  if (held && !centred) stickCharge = false;                // 끌면 보통 조준
  stickDown = !!held;
  stickHolds = stickDown && stickCharge;
  if (stickCharge && me && me.ch.giant) { stickMade = true; }
  if (!held) { if (stickMade) shot = null; stickMade = stickCharge = false; }   // 다 모은 손가락은 떼도 안 던진다
  const stick = shot || touch.aiming;
  if (!stick || !me || me.ch.hp <= 0 || paused) return;
  const { pos, facing } = me.ch;
  const length = Math.hypot(stick.x, stick.y);
  const point = new THREE.Vector3();
  if (length > 0.25) {
    const distance = reachOf(me) * length;
    point.set(pos.x + (stick.x / length) * distance, pos.y, pos.z + (stick.y / length) * distance);
  } else {
    const near = (f) => Math.hypot(f.ch.pos.x - pos.x, f.ch.pos.z - pos.z);
    const foe = fighters.filter((f) => f !== me && !friend(f, me) && f.ch.hp > 0 && levelOf(f.ch.pos.y) === level && near(f) <= reachOf(me))
      .sort((a, b) => near(a) - near(b))[0];
    if (foe) point.copy(foe.ch.pos).y += CONFIG.combat.chest;
    else point.set(pos.x + Math.sin(facing) * 4, pos.y, pos.z + Math.cos(facing) * 4);
  }
  point.project(camera);
  pointer.set(point.x, point.y);
  if (shot) clicked = true;
}

// 이동 방향: 조이스틱이 우선, 아니면 WASD.
function moveInput() {
  if (touch.move.x || touch.move.z) return { x: touch.move.x, z: touch.move.z };
  return { x: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), z: (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0) };
}

// 연습용: 상대를 조준 고리 자리로 옮긴다.
function moveDummy() {
  if (!aim || aim.onTarget) return;
  const dummy = fighters[1].ch;
  dummy.pos.set(aim.mark.x, aim.mark.y, aim.mark.z);
  dummy.vel.set(0, 0, 0);
}

// 던지기: 동작을 시작하고, 중간에 눈덩이가 손을 떠난다. 플레이어와 봇이 같이 쓴다.
function startThrow(fighter, point) {
  const { ch } = fighter;
  if (ch.giant) { rollGiant(fighter, point); return; }
  if (fighter.weapon.ammo <= 0 && !fighter.pending) effect('empty', fighters.indexOf(fighter));
  if (fighter.pending || fighter.weapon.ammo <= 0 || fighter.weapon.cooldown > 0 || ch.stun > 0 || ch.hp <= 0) return;
  const dir = point && throwDirection(ch.pos, point);
  if (!dir) return;
  fighter.pending = dir;
  ch.facing = Math.atan2(dir.x, dir.z);
  ch.throwing = CONFIG.combat.throwTime;
}

function rollGiant(fighter, point) {
  const { ch } = fighter;
  if (fighter.giantGuard > 0 || ch.stun > 0 || ch.hp <= 0) return;
  const dir = point && throwDirection(ch.pos, point);
  if (!dir) return;
  ch.giant = false;
  ch.facing = Math.atan2(dir.x, dir.z);
  ch.throwing = CONFIG.combat.throwTime;
  fighter.weapon.cooldown = CONFIG.combat.cooldown;
  fighter.stats.throws += 1;
  combat.roll(ch, dir);
  effect('throw', fighters.indexOf(fighter), ch.pos.x, ch.pos.y, ch.pos.z);
}

// 탄창이 가득할 때 누르고 있으면 눈을 모은다. 다 모으면 탄창을 모두 쓴다.
function gather(fighter, hold, dt) {
  const { ch, weapon: gun } = fighter;
  fighter.giantGuard = Math.max(0, fighter.giantGuard - dt);
  const can = hold && !ch.giant && !fighter.pending && ch.stun <= 0 && ch.hp > 0 && gun.ammo >= CONFIG.combat.magazine;
  ch.charge = can ? ch.charge + (dt / CONFIG.gameSpeed) * (ch.fx.slow > 0 ? CONFIG.pickup.slowPace : 1) : 0;
  if (ch.charge < CONFIG.giant.charge) return;
  ch.giant = true;
  ch.charge = 0;
  gun.ammo = 0;
  gun.reload = 0;
  fighter.giantGuard = CONFIG.giant.guard;
  effect('giant', fighters.indexOf(fighter), ch.pos.x, ch.pos.y, ch.pos.z);
}

function updateThrow(fighter, dt) {
  const { ch, weapon: gun } = fighter;
  if (!ch.giant) updateWeapon(gun, ch.fx.slow > 0 ? dt * CONFIG.pickup.slowPace : dt);     // 끈적이면 공격도 느리다
  ch.throwing = Math.max(0, ch.throwing - dt);
  if (fighter.pending && (ch.stun > 0 || ch.hp <= 0)) fighter.pending = null;   // 맞으면 취소
  if (fighter.pending) {
    ch.facing = Math.atan2(fighter.pending.x, fighter.pending.z);
    if (CONFIG.combat.throwTime - ch.throwing >= CONFIG.combat.release) {
      if (combat.fire(ch, gun, fighter.pending)) {
        fighter.stats.throws += 1;
        effect('throw', fighters.indexOf(fighter), ch.pos.x, ch.pos.y, ch.pos.z);
      }
      fighter.pending = null;
    }
  }
  ch.ammo = gun.ammo - (fighter.pending ? 1 : 0);
}

function updateCharacter(ch, inputX, inputZ, jump, dt, pace = 1) {
  ch.stun = Math.max(0, ch.stun - dt);
  ch.invulnerable = Math.max(0, ch.invulnerable - dt);
  if (ch.frozen) return;                                    // 얼어붙으면 그 자리에 고정
  const { throwTime, stopTime } = CONFIG.combat;           // 이동사격 불가: 던지는 순간에만 멈춤
  if (ch.throwing > throwTime - stopTime) { inputX = 0; inputZ = 0; jump = false; }
  if (ch.stun > 0 || ch.hp <= 0) {                        // 밀려나는 중
    const keep = Math.max(0, 1 - (inGym(ch.pos) ? CONFIG.gym.slide : CONFIG.combat.friction) * dt);
    ch.vel.x *= keep;
    ch.vel.z *= keep;
  } else {
    const length = Math.hypot(inputX, inputZ) || 1;       // 대각선도 같은 속도
    const speed = CONFIG.character.speed * pace * (gimmicks.onPuddle(ch.pos) ? CONFIG.lab.slow : 1);
    const grip = inGym(ch.pos) ? Math.min(1, CONFIG.gym.grip * dt) : 1;   // 체육관에서만 관성이 남는다
    ch.vel.x += ((inputX / length) * speed - ch.vel.x) * grip;
    ch.vel.z += ((inputZ / length) * speed - ch.vel.z) * grip;
    if (jump && ch.grounded) {
      ch.vel.y = CONFIG.character.jumpVelocity;
      ch.grounded = false;
      effect('jump', -1, ch.pos.x, ch.pos.y, ch.pos.z);
    }
  }
  stepBody(ch, colliders, dt);
  if (ch.pos.y < -5) {                                    // 맵 밖으로 떨어지면 처음 위치로
    ch.pos.copy(ch.home);
    ch.vel.set(0, 0, 0);
  }
}

// 봇은 가까운 상대를 노린다(다른 층은 더 멀게 친다).
function nearestFoe(f) {
  let best = null, score = Infinity;
  for (const other of fighters) {
    if (other === f || other.ch.hp <= 0 || friend(f, other)) continue;
    let d = Math.hypot(other.ch.pos.x - f.ch.pos.x, other.ch.pos.z - f.ch.pos.z) + Math.abs(other.ch.pos.y - f.ch.pos.y) * 4;
    if (other.king || other.items.some((k) => KEYS.includes(k))) d *= 0.5;   // 왕이나 열쇠 가진 사람을 먼저 노린다
    if (d < score) { best = other; score = d; }
  }
  return best;
}

// ---------- 섬멸전 R 스킬 ----------
function useSkill(f, point) {
  const { ch } = f;
  if (!doomMode() || winner || ch.hp <= 0 || ch.stun > 0 || f.cool > 0) return;
  const i = fighters.indexOf(f), { x, y, z } = ch.pos;
  const note = (kind) => effect(kind, i, x, y, z);
  if (f.job === 'tank') {
    if (!pickups.buildWall(f, groundBelow(ch.pos, colliders), fighters.map((o) => o.ch))) { note('nowall'); return; }
  } else if (f.job === 'healer') {
    const hurt = fighters.filter((o) => o.ch.team === ch.team && o.ch.hp > 0 && o.ch.hp < CONFIG.combat.maxHp);
    if (!hurt.length) { note('teamfull'); return; }          // 다친 사람이 없으면 아껴 둔다
    for (const o of hurt) { o.ch.hp = CONFIG.combat.maxHp; effect('healed', fighters.indexOf(o), o.ch.pos.x, o.ch.pos.y, o.ch.pos.z); }
  } else if (f.job === 'assassin') {
    const ground = point && ch.pos.y % CONFIG.floorHeight < 0.2 && Math.abs(point.y - ch.pos.y) < 0.5;   // 멀리 가게, 바닥을 가리켜도 수평으로
    const dir = (point && throwDirection(ch.pos, ground ? { ...point, y: ch.pos.y + CONFIG.combat.muzzle } : point)) || { x: Math.sin(ch.facing), y: 0, z: Math.cos(ch.facing) };
    ch.facing = Math.atan2(dir.x, dir.z);
    ch.throwing = CONFIG.combat.throwTime;
    f.pending = null;
    combat.cube(ch, dir);
    effect('throw', i, x, y, z);
  } else {
    if (ch.hp >= CONFIG.combat.maxHp) { note('full'); return; }
    ch.hp = Math.min(CONFIG.combat.maxHp, ch.hp + CONFIG.doom.heal);
    effect('healed', i, x, y, z);
  }
  f.cool = CONFIG.doom.cooldown[f.job];
  note('skill');
}

// R 스킬이 향할 곳. 태블릿은 가까운 상대, 마우스는 조준 고리
function skillPoint() {
  if (!touch.enabled) return aim && { x: aim.point.x, y: aim.point.y, z: aim.point.z };
  const near = fighters.filter((o) => o !== me && !friend(o, me) && o.ch.hp > 0 && Math.abs(o.ch.pos.y - me.ch.pos.y) < 1.5)
    .map((o) => ({ o, d: Math.hypot(o.ch.pos.x - me.ch.pos.x, o.ch.pos.z - me.ch.pos.z) }))
    .filter((v) => v.d < (me.job === 'assassin' ? CONFIG.doom.cubeRange : CONFIG.combat.ballRange)).sort((a, b) => a.d - b.d)[0];
  return near ? { x: near.o.ch.pos.x, y: near.o.ch.pos.y + CONFIG.combat.chest, z: near.o.ch.pos.z } : null;
}

// 봇은 쓸모 있을 때 스킬을 쓴다. 돌려주는 값은 { point } 또는 null
function botSkill(f, foe, dt) {
  const { ch } = f;
  if (!doomMode() || f.cool > 0 || !foe) return null;
  const gap = Math.hypot(foe.ch.pos.x - ch.pos.x, foe.ch.pos.z - ch.pos.z);
  const level = Math.abs(foe.ch.pos.y - ch.pos.y) < 1;
  const point = { x: foe.ch.pos.x, y: foe.ch.pos.y + CONFIG.combat.chest, z: foe.ch.pos.z };
  if (f.job === 'healer') return fighters.some((o) => o.ch.team === ch.team && o.ch.hp > 0 && o.ch.hp <= 60) ? {} : null;
  if (f.job === 'normal') return ch.hp <= 80 ? {} : null;
  if (!level || Math.random() > dt) return null;             // 1초에 한 번쯤 생각한다
  if (f.job === 'tank') return gap > 2.5 && gap < 8 ? {} : null;
  return gap < CONFIG.doom.cubeRange * 0.6 ? { point } : null;
}

const idle = { x: 0, z: 0, jump: false, item: false, hold: false, target: null };
// 한파: 정해진 시간이 지나면 1층·4층에 머무는 동안 체력이 닳는다.
const elapsed = () => matchTime() - timeLeft;
const coldFloor = (y) => CONFIG.cold.floors.includes(levelOf(y));         // levelOf 는 1층이 1
function applyCold(dt) {
  if (!coldOn() || elapsed() < CONFIG.cold.after) return;
  fighters.forEach((f, i) => {
    const { ch } = f;
    if (ch.hp <= 0 || !coldFloor(ch.pos.y)) return;
    ch.cold = (ch.cold || 0) + dt / CONFIG.gameSpeed;       // 잠깐 나갔다 와도 머문 시간은 이어서 센다
    if (ch.cold < CONFIG.cold.every) return;
    ch.cold -= CONFIG.cold.every;
    ch.hp = Math.max(0, ch.hp - CONFIG.cold.damage);
    if (ch.hp <= 0) f.stats.diedAt = elapsed();             // 맞은 횟수·얼린 횟수에는 넣지 않는다
    effect('cold', i, ch.pos.x, ch.pos.y, ch.pos.z);
  });
}
// 봇은 예고가 뜨면 2~3층으로 피하고, 상대가 추운 층에 있어도 따라가지 않는다.
let refugeSpots = null;
function refuge(f) {
  const { pos } = f.ch;
  if (f.safe && Math.hypot(f.safe.x - pos.x, f.safe.z - pos.z) > 1.5) return f.safe;
  refugeSpots ||= nav.reachable(CONFIG.spawn).filter((p) => !coldFloor(p.y));
  const y = floors[levelOf(pos.y) <= 2 ? 1 : 2].baseY;
  const spots = refugeSpots.filter((p) => Math.abs(p.y - y) < 0.1);
  return (f.safe = spots[Math.floor(Math.random() * spots.length)]);
}

function orderFor(f, dt) {
  if (f.kind === 'local') {
    return { ...moveInput(), jump: jumpQueued, item: itemQueued, skill: skillQueued ? { point: skillPoint() } : null, hold: holding || stickHolds, target: clicked && aim ? aim.point : null };
  }
  if (f.kind === 'remote') {                                 // 학생이 보낸 조작
    const { input, used } = f;
    if (input.d > used.d) { used.d = input.d; startDash(f); }
    const order = { x: input.x, z: input.z, jump: input.j > used.j, skill: input.k > used.k ? { point: input.kp } : null, item: input.i > used.i ? (input.s === 2 ? 2 : 1) : 0, hold: !!input.h, target: input.t > used.t ? input.point : null };
    used.j = input.j;
    used.t = input.t;
    used.i = input.i;
    used.k = input.k;
    return order;
  }
  const ready = !winner && f.ch.stun <= 0 && f.ch.hp > 0;
  const foe = ready && nearestFoe(f);
  const goal = ready && escapeMode() && f.ch.team === 'red' ? keyGoal(f) : null;   // 탈출전 레드 봇: 열쇠 → 출입문
  if (goal) {
    const other = foe ? foe.ch : { pos: { x: f.ch.pos.x, y: -100, z: f.ch.pos.z } };
    return { ...f.bot.update(dt, f.ch, other, goal, true), target: foe && Math.random() < dt && Math.abs(other.pos.y - f.ch.pos.y) < 1
      && Math.hypot(other.pos.x - f.ch.pos.x, other.pos.z - f.ch.pos.z) < CONFIG.bot.shootRange ? { x: other.pos.x, y: other.pos.y + CONFIG.combat.chest, z: other.pos.z } : null,
      item: botUses(f, foe, dt) };
  }
  if (!foe) return idle;
  // 왕 봇은 쫓아다니지 않고 가까이 온 상대만 상대한다
  if (f.king && (Math.abs(foe.ch.pos.y - f.ch.pos.y) > 1 || Math.hypot(foe.ch.pos.x - f.ch.pos.x, foe.ch.pos.z - f.ch.pos.z) > 10)) return idle;
  const flee = coldOn() && elapsed() >= CONFIG.cold.after - CONFIG.cold.warn && (coldFloor(f.ch.pos.y) || coldFloor(foe.ch.pos.y));
  const order = { ...f.bot.update(dt, f.ch, foe.ch, flee ? refuge(f) : botWants(f), flee), item: botUses(f, foe, dt), skill: botSkill(f, foe, dt) };
  order.hold = botGathers(f, foe, dt);
  if (order.hold) order.target = null;                       // 눈을 모으는 동안은 던지지 않는다
  return order;
}

// 열쇠를 들고 있으면 그 자물쇠로, 아니면 바닥에 놓인 가까운 열쇠로
function keyGoal(f) {
  const held = f.items.find((k) => KEYS.includes(k));
  if (held) return lockSpot(held);
  const { pos } = f.ch;
  const far = (b) => Math.hypot(b.x - pos.x, b.z - pos.z) + Math.abs(b.y - pos.y) * 4;
  return pickups.boxes.filter((b) => KEYS.includes(b.kind)).sort((a, b) => far(a) - far(b))[0] || null;
}

// 손이 비었으면 같은 층의 가까운 아이템을 주우러 간다.
function botWants(f) {
  if (f.items.includes('kit')) {                            // 얼음이 된 팀원에게 달려간다
    const down = fighters.find((o) => o !== f && friend(o, f) && o.ch.frozen && !o.ch.dead && o.ch.hp <= 0 && Math.abs(o.ch.pos.y - f.ch.pos.y) < 1);
    if (down) return down.ch.pos;
  }
  if (escapeMode() || doomMode() || f.items.length >= CONFIG.pickup.hold) return null;   // 탈출전의 열쇠는 레드 봇만 keyGoal 로 찾는다
  const { pos } = f.ch;
  const far = (b) => Math.hypot(b.x - pos.x, b.z - pos.z);
  return pickups.boxes.filter((b) => Math.abs(b.y - pos.y) < 1 && far(b) < CONFIG.bot.itemSight).sort((a, b) => far(a) - far(b))[0] || null;
}

// 탄창이 가득하고 상대가 조금 떨어져 있으면 가끔 거대 눈덩이를 만든다.
function botGathers(f, foe, dt) {
  const { ch } = f;
  if (ch.giant || ch.stun > 0 || f.weapon.ammo < CONFIG.combat.magazine) { f.gathering = 0; return false; }
  if (f.gathering > 0) { f.gathering -= dt; return f.gathering > 0; }
  const gap = Math.hypot(foe.ch.pos.x - ch.pos.x, foe.ch.pos.z - ch.pos.z);
  if (Math.abs(foe.ch.pos.y - ch.pos.y) < 1 && gap > 4 && gap < 11 && Math.random() < CONFIG.bot.giantChance * dt) f.gathering = CONFIG.giant.charge + 0.3;
  return f.gathering > 0;
}

// 봇은 잠깐 들고 있다가, 쓸모 있을 때 쓴다. 돌려주는 값은 쓸 칸(1·2), 0이면 안 씀.
function botUses(f, foe, dt) {
  if (!f.items.length) return 0;
  const key = f.items.findIndex((k) => KEYS.includes(k) && atLock(f.ch, k));
  if (key >= 0) return key + 1;
  if (!foe || escapeMode()) return 0;
  f.itemAge += dt;
  const gap = Math.hypot(foe.ch.pos.x - f.ch.pos.x, foe.ch.pos.z - f.ch.pos.z);
  const useful = (item) => {
    if (item === 'kit') return revivable(f.ch, fighters.map((o) => o.ch)).length > 0;
    if (f.itemAge < 3) return false;
    if (item === 'heal') return f.ch.hp <= 60;
    if (item === 'power' && f.ch.power > 0) return false;
    return Math.abs(foe.ch.pos.y - f.ch.pos.y) < 1 && gap < (['banana', 'glue', 'wall', 'ice'].includes(item) ? 5 : 8);
  };
  const slot = f.items.findIndex(useful);
  if (slot < 0) return 0;
  if (f.items[slot] !== 'kit') f.itemAge = 0;                // 다음 것은 조금 뒤에
  return slot + 1;
}

function update(dt) {
  const orders = fighters.map((f) => orderFor(f, dt));
  clicked = false;
  jumpQueued = false;
  itemQueued = 0;
  skillQueued = false;
  const characters = fighters.map((f) => f.ch);
  fighters.forEach((f, i) => {
    const order = winner ? idle : orders[i];
    f.cool = Math.max(0, f.cool - dt / CONFIG.gameSpeed);
    if (order.skill) useSkill(f, order.skill.point);
    if (order.item) pickups.use(f, groundBelow(f.ch.pos, colliders), itemEvent, characters, order.item - 1);
    gather(f, order.hold && !winner, dt);
    if (order.target) startThrow(f, order.target);          // 던지기를 먼저 정해야 같은 순간에 멈춘다
    f.dash.left = Math.max(0, f.dash.left - dt / CONFIG.gameSpeed);
    f.dash.cooldown = Math.max(0, f.dash.cooldown - dt / CONFIG.gameSpeed);
    const { fx } = f.ch;
    const pace = (f.kind === 'bot' ? CONFIG.bot.speed : f.dash.left > 0 ? CONFIG.dash.boost : 1)
      * (f.ch.giant || f.ch.charge > CONFIG.giant.show ? CONFIG.giant.carryPace : 1)
      * (fx.speed > 0 ? CONFIG.pickup.speedBoost : 1) * (fx.slow > 0 ? CONFIG.pickup.slowPace : 1);
    updateCharacter(f.ch, order.x, order.z, order.jump, dt, pace);
  });
  fighters.forEach((f) => updateThrow(f, dt));
  gimmicks.update(dt, characters, combat.balls);
  if (!winner) pickups.update(dt / CONFIG.gameSpeed, fighters, itemEvent);
  combat.update(dt, colliders, winner ? [] : characters);
  if (!winner) applyCold(dt);
  freezeFallen();
  for (const { ch } of fighters) {                          // 팀전: 얼음 시간이 지나면 탈락
    if (!teamMode || !ch.frozen || ch.dead) continue;
    ch.down -= dt / CONFIG.gameSpeed;
    if (ch.down <= 0) { ch.dead = true; if (respawnRule()) fighters.find((f) => f.ch === ch).wait = respawnRule().respawn; }
  }
  if (respawnRule()) updateRespawn(dt);
  if (escapeMode() && !winner) updateEscape();
  const alive = fighters.filter((f) => f.ch.hp > 0);
  if (!winner) {
    timeLeft = Math.max(0, timeLeft - dt / CONFIG.gameSpeed);
    const over = kingMode() ? fighters.some((f) => f.king && f.ch.hp <= 0)            // 왕이 죽으면 끝
      : escapeMode() ? KEYS.every((kind) => locks[kind].open)                          // 자물쇠가 모두 열리면 끝
      : fighters.length > 1 && (teamMode ? new Set(alive.map((f) => f.ch.team)).size : alive.length) <= 1;
    if (timeLeft === 0 || over) finish();
  }
}

// 경기 끝: 순위를 정하고, 여럿이 한 경기면 덩이를 적립한다.
function finish() {
  board = rankPlayers(fighters.map((f) => ({ id: f.id, name: f.name, team: f.ch.team, bot: f.kind === 'bot', alive: f.ch.hp > 0,
    left: f.left, king: f.king, job: f.job, ...(escapeMode() ? { winTeam: KEYS.every((kind) => locks[kind].open) ? 'red' : 'blue' } : {}), ...f.stats })));
  winner = fighters.find((f) => f.id === board[0].id);
  const practice = board.filter((r) => !r.bot).length < 2;          // 혼자 봇과 하는 연습은 덩이가 없다
  if (practice) for (const row of board) row.points = 0;
  audio.play(me && !won() ? 'lose' : 'win');
  if (role === 'host') savePoints(board, matchNumber, 1, practice);
}

function won() {                                           // 내가 이겼는지(팀전은 우리 팀 승리)
  if (!me || !board) return false;
  return teamMode ? teamWinner(board) === me.ch.team : board.find((r) => r.id === me.id).rank === 1;
}

async function savePoints(rows, match, attempt, practice) {
  saveNote = '덩이를 적립하는 중…';
  try {
    await lobby.saveResults(rows.filter((r) => !r.bot).map((r) => ({ id: r.id, rank: r.rank, awards: r.awards.map((a) => AWARD_KEYS[a]), won: r.won, ...(kingMode() ? { mode: 'king', draw: r.draw } : r.won !== undefined && !escapeMode() ? { mode: 'team', draw: r.draw } : {}) })));
    if (match !== matchNumber) return;
    saveNote = practice ? '혼자 한 연습 판은 덩이가 쌓이지 않아요.' : '덩이가 계정에 적립되었습니다.';
  } catch (error) {
    if (match !== matchNumber) return;
    if (attempt < 4) { setTimeout(() => savePoints(rows, match, attempt + 1, practice), 2000 * attempt); return; }
    saveNote = `덩이를 적립하지 못했습니다: ${error.message}`;
  }
}

function freezeFallen() {                                   // 밀려난 뒤 땅에 닿으면 얼어붙는다
  for (const { ch } of fighters) {
    if (ch.frozen && ch.hp > 0) ice.thaw(ch);               // 학생 화면: 살아난 사람 녹이기
    if (ch.hp <= 0 && !ch.frozen && ch.stun <= 0 && ch.grounded) {
      for (const key of Object.keys(ch.fx)) ch.fx[key] = 0;
      ch.aura.visible = ch.goo.visible = false;
      ch.giant = false;
      ch.charge = ch.power = 0;
      if (ch.big) ch.big.visible = false;
      ch.down = (respawnRule() || (doomMode() ? CONFIG.doom : CONFIG.team)).down;
      ice.start(ch, teamMode && !ch.dead);
      audio.play('freeze', volumeAt(ch.pos));
    }
  }
}

// ---------- 통신 ----------
const number = (v, limit) => (Number.isFinite(v) ? Math.max(-limit, Math.min(limit, v)) : 0);
function receiveInput(id, data) {
  const f = fighters.find((o) => o.id === id);
  if (!f || f.kind !== 'remote' || data.type !== 'input') return;
  const p = data.point;
  Object.assign(f.input, { x: number(data.x, 1), z: number(data.z, 1), j: data.j | 0, d: data.d | 0, t: data.t | 0, i: data.i | 0, s: data.s | 0, h: data.h | 0, k: data.k | 0,
    kp: data.kp && [data.kp.x, data.kp.y, data.kp.z].every(Number.isFinite) ? { x: data.kp.x, y: data.kp.y, z: data.kp.z } : null,
    point: p && [p.x, p.y, p.z].every(Number.isFinite) ? { x: p.x, y: p.y, z: p.z } : null });
}

let sendNumber = 0, seenNumber = 0;
const snapshot = () => ({
  type: 'state',
  n: ++sendNumber,                                          // 순서가 뒤바뀌어 온 옛 상태를 가려낸다
  f: fighters.map(({ ch, weapon, dash }) => [ch.pos.x, ch.pos.y, ch.pos.z, ch.vel.x, ch.vel.z, ch.facing, ch.hp, ch.stun,
    ch.invulnerable, ch.throwing, ch.ammo, ch.grounded ? 1 : 0, weapon.ammo, weapon.reload, dash.left, dash.cooldown,
    ch.fx.shield, ch.fx.range, ch.fx.speed, ch.fx.slow, ch.giant ? 1 : 0, ch.charge, ch.power, ch.dead ? 1 : 0].map(round2)),
  ...(kingMode() ? { K: [kingOf('red'), kingOf('blue')].map((f) => fighters.indexOf(f)) } : {}),
  ...(respawnRule() ? { D: [teamDeaths.red, teamDeaths.blue], W: fighters.map((f) => round2(f.wait || 0)) } : {}),
  ...(doomMode() ? { S: fighters.map((f) => round2(f.cool)) } : {}),
  ...(escapeMode() ? { E: KEYS.map((kind) => (locks[kind].open ? 1 : 0)) } : {}),
  G: combat.giants.map(({ mesh }) => [mesh.position.x, mesh.position.y, mesh.position.z].map(round2)),
  h: fighters.map((f) => f.items),                         // 가진 아이템
    k: fighters.map((f) => f.stock),                         // 남은 사용 횟수
  p: pickups.snapshot(),
  b: combat.balls.map(({ mesh, style }) => [...[mesh.position.x, mesh.position.y, mesh.position.z].map(round2), BALL_STYLES.indexOf(style)]),
  g: gimmicks.snapshot(),
  w: winner ? fighters.indexOf(winner) : -1,
  c: round2(timeLeft),
  r: board && { rows: board, note: saveNote },
  e: events.splice(0),
});

function receiveState(data) {
  if (data.type !== 'state' || data.f.length !== fighters.length) return;
  if (data.n <= seenNumber) {                               // 늦게 온 상태는 버리고, 그 안의 사건만 보여 준다
    for (const e of data.e) effect(...e);
    return;
  }
  seenNumber = data.n;
  data.f.forEach((v, i) => {
    const f = fighters[i];
    const [x, y, z, vx, vz, facing, hp, stun, invulnerable, throwing, ammo, grounded, shots, reload, left, cooldown, shield, range, speed, slow, giant, charge, power, dead] = v;
    f.ch.dead = !!dead;
    f.ch.power = power;
    Object.assign(f.ch, { giant: !!giant, charge });
    Object.assign(f.ch.fx, { shield, range, speed, slow });
    f.items = data.h[i];
    f.stock = data.k[i];
    f.goal.set(x, y, z);
    if (f.goal.distanceTo(f.ch.pos) > 3) f.ch.pos.copy(f.goal);
    f.ch.vel.set(vx, 0, vz);
    if (f === me && shots > f.weapon.ammo) audio.play('reload');
    Object.assign(f.ch, { facing, hp, stun, invulnerable, throwing, ammo, grounded: !!grounded });
    Object.assign(f.weapon, { ammo: shots, reload });
    Object.assign(f.dash, { left, cooldown });
  });
  if (data.K) fighters.forEach((f, i) => { if (f.king !== data.K.includes(i)) setKing(f, data.K.includes(i)); });   // 왕관
  if (data.D) {                                            // 팀의 죽은 횟수, 부활까지 남은 시간
    fighters.forEach((f, i) => { f.wait = data.W[i]; });
    [teamDeaths.red, teamDeaths.blue] = data.D;
  }
  if (data.S) fighters.forEach((f, i) => { f.cool = data.S[i]; });
  if (data.E) KEYS.forEach((kind, i) => { locks[kind].open = !!data.E[i]; });
  combat.mirror(data.b);
  combat.mirrorGiants(data.G);
  gimmicks.apply(data.g);
  pickups.apply(data.p);
  for (const e of data.e) effect(...e);
  timeLeft = data.c;
  if (data.r) { board = data.r.rows; saveNote = data.r.note; }
  if (data.w >= 0 && !winner) {
    winner = fighters[data.w];
    audio.play(won() ? 'win' : 'lose');
  }
}

// 학생: 조작을 보내고, 받은 위치 사이를 부드럽게 채운다.
function guestStep(dt) {
  if (jumpQueued) sent.j += 1;
  if (clicked && aim) { sent.t += 1; sent.point = aim.point; }
  if (itemQueued) { sent.i += 1; sent.s = itemQueued; }
  if (skillQueued && me) { sent.k += 1; sent.kp = skillPoint(); }
  clicked = jumpQueued = skillQueued = false;
  itemQueued = 0;
  sendClock += dt;
  if (sendClock >= 1 / 30) {
    sendClock = 0;
    net.send({ type: 'input', ...moveInput(), ...sent, h: holding || stickHolds ? 1 : 0 });
  }
  const k = 1 - Math.exp(-18 * dt);
  for (const f of fighters) if (!f.ch.frozen) f.ch.pos.lerp(f.goal, k);
  combat.tick(dt);
  freezeFallen();
}

// ---------- 경기 시작 ----------
// 서로 멀리 떨어진 시작 자리를 1~4층에서 고른다.
function spawnPoints(count, floorNumbers) {
  if (!count) return [];
  const spots = nav.reachable(CONFIG.spawn).filter((p) => (!floorNumbers ||
    floorNumbers.some((n) => Math.abs(p.y - floors[n - 1].baseY) < 0.1)) && !sealed(p));
  const chosen = [spots[Math.floor(Math.random() * spots.length)]];
  const gap = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 2, a.z - b.z);
  const near = spots.map((p) => gap(p, chosen[0]));
  while (chosen.length < count) {
    let best = 0;
    for (let i = 1; i < spots.length; i++) if (near[i] > near[best]) best = i;
    chosen.push(spots[best]);
    for (let i = 0; i < spots.length; i++) near[i] = Math.min(near[i], gap(spots[i], spots[best]));
  }
  return chosen;
}

// list: [{ id, name, kind, color, spawn }], myIndex: 내 번호(-1이면 관전)
function buildFighters(list, myIndex, mode = 'solo') {
  gameMode = mode;
  touch.reset();
  ice.reset();
  for (const f of fighters) {
    scene.remove(f.ch.group, f.ch.shadow);
    if (f.ch.ring) scene.remove(f.ch.ring);
    if (f.bar) f.bar.remove();
  }
  teamMode = list.some((entry) => entry.team);
  sealStairs(mode === 'doom');
  fighters = list.map((entry, i) => {
    const ch = createCharacter(entry.color, entry.spawn, entry.wear);
    scene.add(ch.group, ch.shadow);
    const look = lookOf(entry.wear);
    ch.ball = look.ball || '';
    ch.iceStyle = look.ice || '';
    if (entry.team) {                                       // 발밑 팀 색 고리(얼음이 되어도 색 유지)
      ch.team = entry.team;
      const mark = entry.job && jobMark(entry.job, teamPaint[entry.team]);   // 섬멸전: 역할 모양
      ch.ring = mark || new THREE.Mesh(teamRing, teamPaint[entry.team]);
      if (!mark) ch.ring.rotation.x = -Math.PI / 2;
      scene.add(ch.ring);
    }
    let bar = null;
    if (i !== myIndex || look.tag || entry.team) {                      // 꾸민 이름표는 내 것도 보인다
      bar = document.createElement('div');
      bar.className = `${i === myIndex ? 'tag self' : 'tag'}${entry.team ? ` ${entry.team}` : ''}`;
      const label = document.createElement('span');
      label.textContent = entry.job ? `${JOBS[entry.job].icon} ${entry.name}` : entry.name;
      if (look.tag) label.className = `nm nm-${look.tag}`;
      const gauge = document.createElement('div');
      gauge.className = 'bar';
      gauge.appendChild(document.createElement('i'));
      bar.append(label, gauge);
      document.getElementById('bars').appendChild(bar);
    }
    return { ...entry, ch, bar, weapon: createWeapon(), pending: null, dash: { left: 0, cooldown: 0 }, items: [], stock: [], itemAge: 0, giantGuard: 0, gathering: 0,
      left: false, stats: { throws: 0, hits: 0, taken: 0, kills: 0, saves: 0, diedAt: null },
      goal: ch.pos.clone(), input: { x: 0, z: 0, j: 0, d: 0, t: 0, i: 0, s: 0, h: 0, k: 0, kp: null, point: null }, used: { j: 0, d: 0, t: 0, i: 0, k: 0 }, cool: 0,
      bot: entry.kind === 'bot' ? createBot(nav, colliders) : null, king: false, crown: null, counted: false, wait: 0 };
  });
  teamDeaths = { red: 0, blue: 0 };
  list.forEach((entry, i) => { if (entry.king) setKing(fighters[i], true); });
  for (const f of fighters) Object.assign(f.stats, { deaths: 0, firstDeath: null });
  document.body.classList.toggle('noitems', mode === 'king' || mode === 'doom');
  document.body.classList.toggle('doom', mode === 'doom');
  me = fighters[myIndex] || null;
  winner = null;
  winnerAge = outAge = 0;
  timeLeft = matchTime();
  board = null;
  saveNote = '';
  kitNoticed = false;
  coldStage = 0;
  matchNumber += 1;
  events = [];
  Object.assign(sent, { j: 0, d: 0, t: 0, i: 0, k: 0, kp: null, point: null });
  itemQueued = 0;
  holding = stickCharge = stickHolds = stickMade = stickDown = false;
  pickups.reset(teamMode, mode === 'king' || mode === 'escape' || mode === 'doom');
  skillQueued = false;
  resetEscape();
  combat.clear();
  gimmicks.reset();
  popups.splice(0).forEach((p) => p.el.remove());
  shake = flash = 0;
  follow(me || fighters[0]);
  showTeam();
  document.getElementById('soloKeys').hidden = role !== 'solo';
  document.body.classList.toggle('solo', role === 'solo');
  document.body.classList.toggle('player', !!me);
}

let seals = null;                                           // 섬멸전: 1·4층 계단 막기
const sealed = (p) => !!seals && seals.some(({ group, solid }) => group.visible && Math.abs(p.y - solid.min.y) < 0.1 &&
  p.x > solid.min.x - 0.4 && p.x < solid.max.x + 0.4 && p.z > solid.min.z - 0.4 && p.z < solid.max.z + 0.4);
function sealStairs(on) {
  seals ||= stairSeals(floors);
  for (const { group, solid } of seals) {
    const at = colliders.indexOf(solid);
    if (on && at < 0) colliders.push(solid);
    if (!on && at >= 0) colliders.splice(at, 1);
    group.visible = on;
  }
  renderer.shadowMap.needsUpdate = true;
}

const teamRing = new THREE.RingGeometry(0.48, 0.74, 32);
const teamPaint = Object.fromEntries(Object.entries(TEAMS).map(([key, t]) =>
  [key, new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })]));
let introTimer = 0;
function banner(text, className) {                         // 화면 가운데 큰 알림
  const intro = document.getElementById('teamIntro');
  clearTimeout(introTimer);
  intro.className = className;
  intro.textContent = text;
  intro.hidden = false;
  introTimer = setTimeout(() => { intro.hidden = true; }, 3500);
}
function showTeam() {                                      // 경기 시작 때 내 팀을 크게 알린다
  const intro = document.getElementById('teamIntro');
  clearTimeout(introTimer);
  intro.hidden = !(teamMode && me);
  if (intro.hidden) return;
  const t = TEAMS[me.ch.team];
  intro.className = me.ch.team;
  if (escapeMode()) {
    banner(me.ch.team === 'red' ? '🔴 레드팀! 열쇠 2개를 찾아 1층 출입문을 여세요' : '🔵 블루팀! 4분 동안 출입문을 지키세요', `${me.ch.team} long`);
    return;
  }
  if (me.job) {
    const job = JOBS[me.job];
    banner(`${job.icon} 당신은 ${t.name}팀 ${job.name}! ${touch.enabled ? '스킬' : 'R'}: ${job.skill}`, `${me.ch.team} long`);
    return;
  }
  intro.textContent = me.king ? `👑 당신은 ${t.name}팀의 왕! 죽으면 져요` : `${t.icon} 당신은 ${t.name}팀!`;
  introTimer = setTimeout(() => { intro.hidden = true; }, 3500);
}
let kitNoticed = false;
const skillBox = document.getElementById('skillBox');
const skillButton = document.getElementById('skillButton');
function drawSkill() {                                      // 내 역할과 R 스킬, 남은 시간
  const show = doomMode() && !!me && me.ch.hp > 0 && !winner;
  skillBox.hidden = !show;
  if (!show) return;
  const job = JOBS[me.job];
  const wait = Math.ceil(me.cool);
  setText(skillBox, `${job.icon} ${job.name} · ${touch.enabled ? '' : 'R '}${job.skill} ${wait > 0 ? `${wait}초` : '준비!'}`);
  skillBox.classList.toggle('ready', wait <= 0);
  setText(skillButton, wait > 0 ? String(wait) : job.icon);
}
function noticeKits() {                                     // 고정 구급키트가 나타난 순간 알린다(방장·학생 공통)
  if (kitNoticed || !teamMode || respawnRule() || doomMode() || !me || winner || timeLeft > CONFIG.matchTime - CONFIG.team.kitDrop) return;
  kitNoticed = true;
  const intro = document.getElementById('teamIntro');
  clearTimeout(introTimer);
  intro.className = me.ch.team;
  intro.textContent = '⛑️ 층마다 가운데에 구급키트 등장!';
  intro.hidden = false;
  introTimer = setTimeout(() => { intro.hidden = true; }, 3500);
}

function startSolo() {
  role = 'solo';
  net = null;
  buildFighters([
    { id: 'me', name: '나', kind: 'local', color: 0xff6b57, spawn: CONFIG.spawn },
    { id: 'bot', name: '덩1', kind: 'bot', color: 0x4a7bd0, spawn: CONFIG.dummySpawn },
  ], 0);
}
const restart = startSolo;

// 선생님: 연결된 학생과 봇으로 경기를 연다. 선생님이 참여하면 이 화면에서 직접 조종한다.
// 팀전: 섞어서 번갈아 나눈다. 홀수면 남는 한 명의 팀은 랜덤
function splitTeams(count) {
  const order = [...Array(count).keys()];
  for (let i = count - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  const flip = Math.random() < 0.5 ? 0 : 1;
  const teams = [];
  order.forEach((index, n) => { teams[index] = (n + flip) % 2 ? 'blue' : 'red'; });
  return teams;
}

function startHost(hostNet, players, mode) {
  const joined = players.filter((p) => p.bot || p.teacher || hostNet.connected(p.id));
  if (joined.length < 2) return false;
  role = 'host';
  net = hostNet;
  const teams = ['team', 'king', 'escape', 'doom'].includes(mode) ? splitTeams(joined.length) : [];
  const jobs = mode === 'doom' ? assignJobs(teams) : [];
  // 세력전: 팀마다 사람 중에서 한 명을 왕으로 뽑는다(사람이 없으면 봇)
  const kings = mode === 'king' ? Object.keys(TEAMS).map((key) => {
    const mates = joined.map((p, i) => i).filter((i) => teams[i] === key);
    const humans = mates.filter((i) => !joined[i].bot);
    const from = humans.length ? humans : mates;
    return from[Math.floor(Math.random() * from.length)];
  }) : [];
  sealStairs(mode === 'doom');                              // 막힌 계단 자리에는 아무도 놓지 않는다
  const pools = {};
  for (const key of teams.length ? Object.keys(TEAMS) : []) pools[key] = spawnPoints(teams.filter((t, i) => t === key && !kings.includes(i)).length, mode === 'doom' ? [key === 'red' ? 2 : 3] : TEAMS[key].floors);
  // 레드 왕은 1층, 블루 왕은 4층
  const spawns = teams.length ? teams.map((t, i) => (kings.includes(i) ? spawnPoints(1, [t === 'red' ? 1 : 4])[0] : pools[t].pop()))
    : spawnPoints(joined.length);
  const roster = joined.map((p, i) => ({ id: p.id, name: p.name, team: teams[i] || '', kind: p.bot ? 'bot' : p.teacher ? 'local' : 'remote', color: colorFor(p), wear: p.wear || {}, spawn: spawns[i], king: kings.includes(i), job: jobs[i] || '' }));
  buildFighters(roster, roster.findIndex((p) => p.kind === 'local'), mode || 'solo');
  net.onMessage = receiveInput;
  net.onOpen = (id) => net.send(id, { type: 'start', you: id, roster, mode: gameMode });      // 다시 연결된 학생
  net.onClose = (id) => {                                   // 나간 학생은 탈락
    const f = fighters.find((o) => o.id === id);
    if (!f || winner) return;
    if (respawnRule()) {                                    // 부활 대기 중이어도 나간 것으로 처리한다
      if (f.left) return;
      f.left = true;
      if (f.king && !passCrown(f)) { f.left = false; }      // 넘길 팀원이 없으면 왕이 죽은 것으로 끝난다
      f.ch.hp = 0; f.ch.dead = true;
      return;
    }
    if (!f.ch.dead && (f.ch.hp > 0 || teamMode)) { f.ch.hp = 0; f.ch.dead = true; f.left = true; f.stats.diedAt = matchTime() - timeLeft; }
  };
  for (const f of fighters) if (f.kind === 'remote') net.onOpen(f.id);
  return true;
}

function startGuest(guestNet, data) {
  seenNumber = 0;
  role = 'guest';
  net = guestNet;
  const mine = data.roster.findIndex((p) => p.id === data.you);
  buildFighters(data.roster.map((p) => ({ ...p, kind: 'remote' })), mine, data.mode);
}
// 내가 있는 층만 보여 준다. 경계에서 깜빡이지 않게 올라갈 때와 내려갈 때 기준을 다르게 둔다.
let level = 1;
let shownLevel = 0;
const label = document.getElementById('floor');
const levelOf = (y) => Math.floor((y + 0.4) / CONFIG.floorHeight) + 1;
function updateFloors() {
  const h = CONFIG.floorHeight;
  const y = watched.ch.pos.y;
  if (y > level * h - 0.4) level += 1;
  else if (y < (level - 1) * h - 0.7) level -= 1;
  level = THREE.MathUtils.clamp(level, 1, floors.length);
  combat.showLevel(level);
  if (level === shownLevel) return;
  shownLevel = level;
  floors.forEach((f) => {
    f.group.visible = f.number === level;
    f.stairs.visible = f.number === level || f.number === level - 1;
  });
  renderer.shadowMap.needsUpdate = true;
  label.textContent = `${level}층`;
}
function follow(f) {
  watched = f;
  level = THREE.MathUtils.clamp(levelOf(f.ch.pos.y), 1, floors.length);
  focus.copy(f.ch.pos);
}

// 화면 표시: 내 체력, 탄창, 머리 위 체력바, 승리 알림
const hpText = document.getElementById('hp');
const hpFill = document.getElementById('hpFill');
const hpTrail = document.getElementById('hpTrail');
const ammoFills = [...document.querySelectorAll('#ammo i')];
const result = document.getElementById('result');
const resultTitle = document.getElementById('resultTitle');
const screen = new THREE.Vector3();
const aliveText = document.getElementById('alive');
const timerText = document.getElementById('timer');
const results = createResults();
document.getElementById('again').addEventListener('click', () => { setPaused(false); startSolo(); });
const outText = document.getElementById('out');
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const dashBox = document.getElementById('dash');
const dashFill = document.getElementById('dashFill');
const dashText = document.getElementById('dashText');

const slotButtons = [...document.querySelectorAll('#items .slot')];
const effectText = document.getElementById('effects');
function updateItemBox({ items, stock, ch }) {                     // 아이템 두 칸과 걸려 있는 효과
  slotButtons.forEach((button, i) => {
    const power = POWERS[items[i]];
    setText(button.querySelector('.icon'), power ? power.icon : '');
    setText(button.querySelector('b'), power ? `${power.name}${stock[i] > 1 ? ` ×${stock[i]}` : ''}` : '빈 칸');
    setText(button.querySelector('small'), power ? power.tip : '교실에서 주워요');
    button.classList.toggle('full', !!power);
  });
  setText(document.getElementById('itemButton'), POWERS[items[0]]?.icon || '템');
  const snow = ch.giant ? '⛄ 거대 눈덩이! ' + (touch.enabled ? '❄️로 굴리기' : '클릭해서 굴리기')
    : ch.charge > CONFIG.giant.show ? `⛄ 눈 모으는 중 ${Math.round((ch.charge / CONFIG.giant.charge) * 100)}%` : '';
  setText(effectText, [snow, ch.power > 0 ? `💥 강화 ${ch.power}발` : '', ...Object.entries({ shield: '🛡️ 무적', range: '🎯 사거리', speed: '⚡ 번개', slow: '🍯 끈적' })
    .filter(([key]) => ch.fx[key] > 0).map(([key, name]) => `${name} ${Math.ceil(ch.fx[key])}초`)].filter(Boolean).join(' · '));
}

let coldStage = 0;                                          // 0: 평소, 1: 예고함, 2: 한파 시작을 알림
function noticeCold() {                                     // 방장·학생 공통
  const { after, warn } = CONFIG.cold;
  const stage = !coldOn() ? 0 : elapsed() >= after ? 2 : elapsed() >= after - warn ? 1 : 0;
  const here = stage > 0 && !winner && !!me && me.ch.hp > 0 && coldFloor(me.ch.pos.y);
  coldScreen.className = here ? (stage === 2 ? 'on' : 'soon') : '';
  if (stage <= coldStage || winner) return;
  coldStage = stage;
  const intro = document.getElementById('teamIntro');
  clearTimeout(introTimer);
  intro.className = 'cold';
  intro.textContent = stage === 1 ? `❄️ ${warn}초 뒤 1층·4층이 추워져요!` : '❄️ 1층·4층 한파! 2~3층으로 가세요';
  intro.hidden = false;
  introTimer = setTimeout(() => { intro.hidden = true; }, 3500);
}

function updateHud() {
  const shown = watched;
  const { ch, weapon, dash } = shown;
  const active = dash.left > 0;
  dashBox.className = active ? 'active' : dash.cooldown > 0 ? '' : 'ready';
  setText(dashText, active ? `대시 중 ${Math.ceil(dash.left)}초` : dash.cooldown > 0 ? `대시 ${Math.ceil(dash.cooldown)}초 뒤` : touch.enabled ? '대시 준비' : '대시 준비 (Shift)');
  dashFill.style.width = `${active ? (dash.left / CONFIG.dash.time) * 100 : (1 - dash.cooldown / CONFIG.dash.cooldown) * 100}%`;
  updateItemBox(shown);
  setText(document.getElementById('hpName'), shown === me ? '내 체력' : `관전: ${shown.name}`);
  setText(hpText, String(ch.hp));
  const ratio = ch.hp / CONFIG.combat.maxHp;
  hpFill.style.width = hpTrail.style.width = `${ratio * 100}%`;   // 흰 잔상은 천천히 따라 줄어든다
  hpFill.style.background = ratio > 0.5 ? '#5ddc6a' : ratio > 0.25 ? '#ffc93c' : '#ff5d5d';
  ammoFills.forEach((el, i) => {
    const amount = i < weapon.ammo ? 1 : i === weapon.ammo ? weapon.reload / CONFIG.combat.reload : 0;
    el.style.height = `${amount * 100}%`;
    el.parentElement.classList.toggle('ready', amount === 1);
  });
  const left = (team) => fighters.filter((f) => f.ch.hp > 0 && (!team || f.ch.team === team)).length;
  const kingLine = (team, icon) => `${icon} 왕 ${Math.max(0, kingOf(team)?.ch.hp || 0)}`;
  const survivors = kingMode() ? `👑${kingLine('red', '🔴')} · 죽음 ${teamDeaths.red}:${teamDeaths.blue} · ${kingLine('blue', '🔵')}${me ? ` · 나는 ${TEAMS[me.ch.team].name}팀${me.king ? ' 왕' : ''}` : ''}`
    : escapeMode() ? `${KEYS.map(keyStatus).join(' · ')}${me ? ` · 나는 ${TEAMS[me.ch.team].name}팀` : ''}`
    : teamMode ? `🔴 ${left('red')}명 : ${left('blue')}명 🔵${me ? ` · 나는 ${TEAMS[me.ch.team].name}팀` : ''}`
    : `${fighters.length}명 중 ${left()}명 생존`;
  setText(aliveText, survivors);
  setText(outText, role === 'solo' || !me || me.ch.hp > 0 ? ''
    : respawnRule() ? (me.king ? '' : isOut(me.ch) ? `${Math.ceil(me.wait)}초 뒤 부활! 클릭하면 우리 팀 친구를 봅니다` : '얼음!')
    : doomMode() ? (isOut(me.ch) ? '탈락! 클릭하면 우리 팀 친구를 봅니다' : '얼음!')
    : !isOut(me.ch) ? `얼음! ${CONFIG.team.down}초 안에 우리 팀이 구급키트로 살릴 수 있어요`
      : teamMode ? '탈락! 클릭하면 우리 팀 친구를 봅니다' : '탈락! 클릭하면 다른 친구를 봅니다');
  minimap.draw(level, me && me.ch.hp > 0 && !lobby.blocking ? me.ch : null);   // 내 위치만
  for (const f of fighters) {
    if (!f.bar) continue;
    screen.copy(f.ch.pos);
    screen.y += f.king ? 2.4 : 1.9;                         // 왕관을 가리지 않게
    screen.project(camera);
    const down = f.ch.hp <= 0 && teamMode && !respawnRule() && !doomMode() && f.ch.frozen && !f.ch.dead && !!me && friend(f, me);   // 우리 팀만 보는 구조 신호
    f.bar.classList.toggle('down', down);
    f.bar.style.display = levelOf(f.ch.pos.y) === level && (f.ch.hp > 0 || down) && screen.z < 1 ? 'block' : 'none';
    f.bar.style.transform = `translate(${((screen.x + 1) / 2) * window.innerWidth}px, ${((1 - screen.y) / 2) * window.innerHeight}px)`;
    f.bar.lastChild.firstChild.style.width = `${(f.ch.hp / CONFIG.combat.maxHp) * 100}%`;
  }
  noticeKits();
  noticeCold();
  drawSkill();
  const seconds = Math.ceil(timeLeft);
  setText(timerText, `⏱ ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  timerText.classList.toggle('hurry', seconds <= 30);
  const over = !!board && winnerAge > 2.2;
  result.style.display = over ? 'flex' : 'none';
  document.body.classList.toggle('over', over);
  if (!over) return;
  const mine = me && board.find((r) => r.id === me.id);
  const team = teamMode && teamWinner(board);
  setText(resultTitle, teamMode ? `${team ? `${TEAMS[team].icon} ${TEAMS[team].name}팀 승리!` : '무승부!'}${mine ? ` (나는 ${mine.rank}등)` : ''}`
    : mine && mine.rank === 1 ? '우승!' : mine ? `${mine.rank}등` : `${board[0].name} 우승!`);
  setText(document.getElementById('resultHint'), role === 'solo' ? '연습 경기는 덩이가 쌓이지 않습니다.'
    : role === 'host' ? '아래의 대기실로 돌아가기 버튼을 누르면 다음 판을 할 수 있습니다.' : '선생님이 대기실로 돌리면 다음 판을 시작합니다.');
  document.getElementById('again').hidden = role !== 'solo';
  results.draw(board, me && me.id, { saved: saveNote, scored: role !== 'solo' });
}

const focus = new THREE.Vector3().copy(CONFIG.spawn);
const target = new THREE.Vector3();

function updateCamera(dt) {
  focus.lerp(watched.ch.pos, 1 - Math.exp(-CONFIG.camera.followSpeed * dt));
  offset.copy(CONFIG.camera.offset);
  camera.position.copy(target.copy(focus).add(offset));
  camera.lookAt(focus);
  camera.position.x += (Math.random() - 0.5) * shake;       // 맞았을 때 화면 흔들림
  camera.position.y += (Math.random() - 0.5) * shake;
  camera.updateMatrixWorld();
}

const lobby = createLobby({
  onSolo: () => { setPaused(false); keys.clear(); startSolo(); audio.unlock(); },
  onHost: (hostNet, players, mode) => { setPaused(false); keys.clear(); audio.unlock(); return startHost(hostNet, players, mode); },
  onGuest: (guestNet, data) => { setPaused(false); keys.clear(); startGuest(guestNet, data); audio.unlock(); },
  onState: receiveState,
});

startSolo();                                                // 입장 화면 뒤의 배경
updateCamera(1);
let last = performance.now();
let pending = 0;
// 느린 기기에서는 해상도를 한 단계씩 낮춰 부드러움을 지킨다.
let slowTime = 0;
let frames = 0;
function tune(seconds) {
  if (document.hidden || seconds > 0.5) return;             // 가려졌던 창은 빼고 센다
  slowTime += seconds;
  if (++frames < 90) return;
  if (slowTime / frames > 1 / 45 && pixelRatio > 0.75) {
    pixelRatio = Math.max(0.75, pixelRatio - 0.25);
    renderer.setPixelRatio(pixelRatio);
  }
  slowTime = frames = 0;
}
let covered = 0;                                            // 대기실 화면에 가려진 채 그린 장면 수
function frame(now) {
  tune((now - last) / 1000);
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  touchAim();
  updateAim();
  aimRing.visible = !touch.enabled || !!touch.aiming;
  document.body.classList.toggle('playing', !lobby.blocking);
  const running = !paused && !(role === 'solo' && lobby.blocking);
  const step = running ? dt * CONFIG.gameSpeed : 0;
  if (role === 'guest') guestStep(step);
  else {
    pending += step;
    while (pending >= CONFIG.fixedStep) {                 // 물리는 고정 간격으로
      update(CONFIG.fixedStep);
      pending -= CONFIG.fixedStep;
    }
    sendClock += dt;
    if (role === 'host' && sendClock >= 1 / 15) { sendClock = 0; const data = snapshot(); net.broadcast(data, !data.e.length); }
  }
  if (winner) winnerAge += step;
  // 탈락하면 잠시 뒤 다른 사람을 본다. 팀전은 보던 팀원이 탈락해도 다음 팀원으로 넘어간다.
  if (me && isOut(me.ch) && (teamMode ? isOut(watched.ch) : watched === me) && !winner) {
    if ((outAge += step) > 2.5) { outAge = 0; watchNext(); }
  } else outAge = 0;
  if (respawnRule() && me && me.ch.hp > 0 && watched !== me) follow(me);   // 부활하면 다시 내 화면
  fighters.forEach(({ ch }) => {
    if (!ch.frozen) drawCharacter(ch, groundBelow(ch.pos, colliders), step);
    const here = levelOf(ch.pos.y) === level && !(ch.frozen && ch.shattered);
    ch.group.visible = here;
    ch.shadow.visible = here && ch.shadow.visible;
    if (ch.frozen) ch.shadow.visible = here;
    if (ch.ring) {
      ch.ring.visible = here;
      ch.ring.position.set(ch.pos.x, ch.pos.y + 0.07, ch.pos.z);
    }
  });
  ice.update(step);
  gimmicks.draw(level);
  pickups.draw(level, step);
  for (const lock of Object.values(locks)) lock.mesh.visible = escapeMode() && !lock.open && level === 1;
  updateCamera(step);
  updateFloors();
  const menu = document.getElementById('lobby').dataset.view === 'room'
    ? (document.getElementById('shop').hidden ? 'lobby' : 'shop') : 0;
  audio.setMusic(lobby.blocking ? menu : paused || winner ? 0 : level);
  updateHud();
  updateEffects(step);
  // 대기실·상점 화면은 3D를 완전히 가린다. 처음 몇 장만 그려 두고(미리 준비) 그 뒤에는 그리지 않아 발열과 배터리를 아낀다.
  covered = lobby.blocking ? covered + 1 : 0;
  if (!document.hidden && covered <= 3) renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
// 선생님 창이 가려져도 경기는 계속 계산한다(가려진 창은 화면 갱신이 멈추므로 별도 시계를 쓴다).
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })));
ticker.onmessage = () => { if (document.hidden && role === 'host') frame(performance.now()); };
