// 장면, 조명, 카메라, 게임 루프
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildMap, createColliderHelpers } from './map.js';
import { stepBody, groundBelow } from './physics.js';
import { createCharacter, drawCharacter } from './entities.js';
import { createCombat, createWeapon, updateWeapon } from './combat.js';
import { findAim, throwDirection } from './aim.js';
import { createNav, createBot } from './bot.js';
import { createAudio } from './audio.js';
import { createIce } from './ice.js';
import { createGimmicks, inGym } from './gimmicks.js';
import { createLobby } from './lobby.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 5, far: 95 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);

const floors = buildMap(scene);
const helpers = createColliderHelpers(floors);
scene.add(helpers);

const colliders = floors.flatMap((f) => f.colliders);
const player = createCharacter(0xff6b57, CONFIG.spawn);
const dummy = createCharacter(0x4a7bd0, CONFIG.dummySpawn);      // 대전 상대(봇)
const characters = [player, dummy];
characters.forEach((c) => scene.add(c.group, c.shadow));
const weapon = createWeapon();
const botWeapon = createWeapon();
const bot = createBot(createNav(floors), colliders);
const fighters = [{ ch: player, weapon, pending: null }, { ch: dummy, weapon: botWeapon, pending: null }];
let winner = null;
const audio = createAudio();
const volumeAt = (pos) => Math.max(0, 1 - Math.hypot(pos.x - player.pos.x, (pos.y - player.pos.y) * 2, pos.z - player.pos.z) / 22);
const ice = createIce(scene, (ch) => {
  audio.play('shatter', volumeAt(ch.pos));
  shake = Math.max(shake, 0.3);
});
let shake = 0;
let flash = 0;
const flashScreen = document.getElementById('flash');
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

// 눈덩이가 맞거나 부서질 때: 소리, 화면 흔들림, 피해 숫자
const combat = createCombat(scene, (type, target, pos) => {
  if (type === 'splash') { audio.play('splash', volumeAt(pos)); gimmicks.impact(pos); return; }
  const mine = target === player;
  audio.play(mine ? 'hurt' : 'hit', mine ? 1 : volumeAt(pos));
  shake = Math.max(shake, mine ? 0.35 : 0.15);
  if (mine) flash = 1;
  const el = document.createElement('div');
  el.className = mine ? 'popup mine' : 'popup';
  el.textContent = `-${CONFIG.combat.damage}`;
  document.getElementById('bars').appendChild(el);
  popups.push({ el, pos: pos.clone(), age: 0 });
});

function updateEffects(dt) {
  shake = Math.max(0, shake - dt * 1.4);
  flash = Math.max(player.hp <= 0 ? 1 : 0, flash - dt * 0.7);     // 서리가 서서히 녹는다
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
  (pos) => audio.play('glass', volumeAt(pos)),
  (ball) => audio.play('bounce', volumeAt({ x: ball.x, y: CONFIG.gym.y, z: ball.z }) * 0.6));

const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.32, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }),
);
aimRing.rotation.x = -Math.PI / 2;
scene.add(aimRing);

const keys = new Set();
let jumpQueued = false;
let clicked = false;
let paused = false;
const dash = { left: 0, cooldown: 0 };                      // 실제 시간(초) 기준

function startDash() {
  if (paused || winner || dash.cooldown > 0 || player.hp <= 0) return;
  dash.left = CONFIG.dash.time;
  dash.cooldown = CONFIG.dash.cooldown;
  audio.play('dash');
}
const pauseScreen = document.getElementById('pause');

function setPaused(value) {
  paused = value;
  pauseScreen.style.display = paused ? 'grid' : 'none';
  jumpQueued = false;
  clicked = false;
}
const pointer = new THREE.Vector2();

window.addEventListener('keydown', (e) => {
  if (lobby.blocking) return;                               // 입력창에 글을 쓰는 중
  audio.unlock();
  if (e.code === 'KeyM' && !e.repeat) audio.toggleMute();
  if (e.code === 'F1') {
    e.preventDefault();
    helpers.visible = !helpers.visible;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && !paused) jumpQueued = true;
  }
  if (e.code === 'KeyR') { setPaused(false); restart(); }
  if (e.code === 'KeyP' && !e.repeat) setPaused(!paused);
  if (e.code === 'KeyT' && !paused) moveDummy();
  if (e.code.startsWith('Shift') && !e.repeat) startDash();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
// 조준 고리는 마우스 위치와 1:1로 움직인다(감도 고정).
const place = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
window.addEventListener('pointermove', place);
window.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.button !== 0 || paused || lobby.blocking) return;
  place(e);
  clicked = true;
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
    characters.filter((c) => c !== player && levelOf(c.pos.y) === level));
  if (!found) return;
  aim = found;
  const beaker = !found.onTarget && gimmicks.beakerAt(found.mark);   // 비커를 가리키면 비커 높이로 던진다
  if (beaker) aim.point = { x: beaker.pos.x, y: beaker.pos.y + 0.2, z: beaker.pos.z };
  aimRing.position.set(aim.mark.x, aim.mark.y + 0.05, aim.mark.z);
  aimRing.material.color.set(aim.onTarget ? 0xff4d4d : beaker ? 0x7ddc3a : 0xffffff);
}

// 연습용: 상대를 조준 고리 자리로 옮긴다.
function moveDummy() {
  if (!aim || aim.onTarget) return;
  dummy.pos.set(aim.mark.x, aim.mark.y, aim.mark.z);
  dummy.vel.set(0, 0, 0);
}

// 던지기: 동작을 시작하고, 중간에 눈덩이가 손을 떠난다. 플레이어와 봇이 같이 쓴다.
function startThrow(fighter, point) {
  const { ch } = fighter;
  if (ch === player && fighter.weapon.ammo <= 0 && !fighter.pending) audio.play('empty');
  if (fighter.pending || fighter.weapon.ammo <= 0 || fighter.weapon.cooldown > 0 || ch.stun > 0 || ch.hp <= 0) return;
  const dir = point && throwDirection(ch.pos, point);
  if (!dir) return;
  fighter.pending = dir;
  ch.facing = Math.atan2(dir.x, dir.z);
  ch.throwing = CONFIG.combat.throwTime;
}

function updateThrow(fighter, dt) {
  const { ch, weapon: gun } = fighter;
  const ammoBefore = gun.ammo;
  updateWeapon(gun, dt);
  if (ch === player && gun.ammo > ammoBefore) audio.play('reload');
  ch.throwing = Math.max(0, ch.throwing - dt);
  if (fighter.pending && (ch.stun > 0 || ch.hp <= 0)) fighter.pending = null;   // 맞으면 취소
  if (fighter.pending) {
    ch.facing = Math.atan2(fighter.pending.x, fighter.pending.z);
    if (CONFIG.combat.throwTime - ch.throwing >= CONFIG.combat.release) {
      if (combat.fire(ch, gun, fighter.pending)) audio.play('throw', volumeAt(ch.pos));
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
      audio.play('jump', volumeAt(ch.pos));
    }
  }
  stepBody(ch, colliders, dt);
  if (ch.pos.y < -5) {                                    // 맵 밖으로 떨어지면 처음 위치로
    ch.pos.copy(ch.home);
    ch.vel.set(0, 0, 0);
  }
}

function update(dt) {
  const dx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const dz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
  const order = winner || dummy.stun > 0 ? { x: 0, z: 0 } : bot.update(dt, dummy, player);
  if (clicked && !winner) startThrow(fighters[0], aim && aim.point);
  if (order.target) startThrow(fighters[1], order.target);
  clicked = false;
  dash.left = Math.max(0, dash.left - dt / CONFIG.gameSpeed);
  dash.cooldown = Math.max(0, dash.cooldown - dt / CONFIG.gameSpeed);
  updateCharacter(player, dx, dz, jumpQueued, dt, dash.left > 0 ? CONFIG.dash.boost : 1);         // 던지기를 먼저 정해야 같은 순간에 멈춘다
  updateCharacter(dummy, order.x, order.z, order.jump, dt, CONFIG.bot.speed);
  jumpQueued = false;
  fighters.forEach((f) => updateThrow(f, dt));
  gimmicks.update(dt, characters, combat.balls);
  combat.update(dt, colliders, winner ? [] : characters);
  for (const ch of characters) {                           // 밀려난 뒤 땅에 닿으면 얼어붙는다
    if (ch.hp <= 0 && !ch.frozen && ch.stun <= 0 && ch.grounded) {
      ice.start(ch);
      audio.play('freeze', volumeAt(ch.pos));
    }
  }
  if (!winner && (player.hp <= 0 || dummy.hp <= 0)) {
    winner = player.hp > 0 ? player : dummy;
    audio.play(winner === player ? 'win' : 'lose');
  }
}

function restart() {
  for (const ch of characters) {
    ch.pos.copy(ch.home);
    ch.vel.set(0, 0, 0);
    Object.assign(ch, { hp: CONFIG.combat.maxHp, stun: 0, invulnerable: 0, throwing: 0, ammo: CONFIG.combat.magazine, grounded: true });
  }
  for (const f of fighters) { Object.assign(f.weapon, createWeapon()); f.pending = null; }
  winner = null;
  bot.reset();
  combat.clear();
  gimmicks.reset();
  dash.left = dash.cooldown = 0;
  ice.reset();
  popups.splice(0).forEach((p) => p.el.remove());
  shake = 0;
  flash = 0;
  focus.copy(player.pos);
}

// 내가 있는 층만 보여 준다. 경계에서 깜빡이지 않게 올라갈 때와 내려갈 때 기준을 다르게 둔다.
let level = 1;
let shownLevel = 0;
const label = document.getElementById('floor');
const levelOf = (y) => Math.floor((y + 0.4) / CONFIG.floorHeight) + 1;
function updateFloors() {
  const h = CONFIG.floorHeight;
  if (player.pos.y > level * h - 0.4) level += 1;
  else if (player.pos.y < (level - 1) * h - 0.7) level -= 1;
  level = THREE.MathUtils.clamp(level, 1, floors.length);
  const dummyVisible = levelOf(dummy.pos.y) === level;
  dummy.group.visible = dummy.shadow.visible && dummyVisible;
  dummy.shadow.visible = dummy.shadow.visible && dummyVisible;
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

// 화면 표시: 내 체력, 탄창, 머리 위 체력바, 승리 알림
const hpText = document.getElementById('hp');
const hpFill = document.getElementById('hpFill');
const hpTrail = document.getElementById('hpTrail');
const ammoFills = [...document.querySelectorAll('#ammo i')];
const result = document.getElementById('result');
const resultTitle = document.getElementById('resultTitle');
const bars = [dummy].map((ch) => {
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.appendChild(document.createElement('i'));
  document.getElementById('bars').appendChild(bar);
  return { ch, bar };
});
const screen = new THREE.Vector3();

const dashBox = document.getElementById('dash');
const dashFill = document.getElementById('dashFill');
const dashText = document.getElementById('dashText');

function updateHud() {
  const active = dash.left > 0;
  dashBox.className = active ? 'active' : dash.cooldown > 0 ? '' : 'ready';
  dashText.textContent = active ? `대시 중 ${Math.ceil(dash.left)}초` : dash.cooldown > 0 ? `대시 ${Math.ceil(dash.cooldown)}초 뒤` : '대시 준비 (Shift)';
  dashFill.style.width = `${active ? (dash.left / CONFIG.dash.time) * 100 : (1 - dash.cooldown / CONFIG.dash.cooldown) * 100}%`;
  hpText.textContent = player.hp;
  const ratio = player.hp / CONFIG.combat.maxHp;
  hpFill.style.width = hpTrail.style.width = `${ratio * 100}%`;   // 흰 잔상은 천천히 따라 줄어든다
  hpFill.style.background = ratio > 0.5 ? '#5ddc6a' : ratio > 0.25 ? '#ffc93c' : '#ff5d5d';
  ammoFills.forEach((el, i) => {
    const amount = i < weapon.ammo ? 1 : i === weapon.ammo ? weapon.reload / CONFIG.combat.reload : 0;
    el.style.height = `${amount * 100}%`;
    el.parentElement.classList.toggle('ready', amount === 1);
  });
  for (const { ch, bar } of bars) {
    screen.copy(ch.pos);
    screen.y += 1.9;
    screen.project(camera);
    bar.style.display = levelOf(ch.pos.y) === level && ch.hp > 0 && screen.z < 1 ? 'block' : 'none';
    bar.style.left = `${((screen.x + 1) / 2) * window.innerWidth}px`;
    bar.style.top = `${((1 - screen.y) / 2) * window.innerHeight}px`;
    bar.firstChild.style.width = `${(ch.hp / CONFIG.combat.maxHp) * 100}%`;
  }
  const loser = winner === player ? dummy : player;
  resultTitle.textContent = winner === player ? '승리!' : '패배';
  result.style.display = winner && ice.done(loser) ? 'grid' : 'none';
}

const focus = new THREE.Vector3().copy(CONFIG.spawn);
const target = new THREE.Vector3();

function updateCamera(dt) {
  focus.lerp(player.pos, 1 - Math.exp(-CONFIG.camera.followSpeed * dt));
  offset.copy(CONFIG.camera.offset);
  camera.position.copy(target.copy(focus).add(offset));
  camera.lookAt(focus);
  camera.position.x += (Math.random() - 0.5) * shake;       // 맞았을 때 화면 흔들림
  camera.position.y += (Math.random() - 0.5) * shake;
  camera.updateMatrixWorld();
}

const lobby = createLobby({ onPlay: () => { setPaused(false); keys.clear(); restart(); audio.unlock(); } });

updateCamera(1);
let last = performance.now();
let pending = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  updateAim();
  const step = paused || lobby.blocking ? 0 : dt * CONFIG.gameSpeed;
  pending += step;
  while (pending >= CONFIG.fixedStep) {                 // 물리는 고정 간격으로
    update(CONFIG.fixedStep);
    pending -= CONFIG.fixedStep;
  }
  characters.forEach((c) => {
    if (!c.frozen) { drawCharacter(c, groundBelow(c.pos, colliders), step); return; }
    c.group.visible = c.shadow.visible = !c.shattered;
  });
  ice.update(step);
  gimmicks.draw(level);
  updateCamera(step);
  updateFloors();
  audio.setMusic(paused || winner || lobby.blocking ? 0 : level);
  updateHud();
  updateEffects(step);
  renderer.render(scene, camera);
});
