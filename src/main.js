// 장면, 조명, 카메라, 게임 루프
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildMap, createColliderHelpers } from './map.js';
import { stepBody, groundBelow } from './physics.js';
import { createCharacter, drawCharacter } from './entities.js';
import { createCombat, createWeapon, updateWeapon } from './combat.js';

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
const dummy = createCharacter(0x4a7bd0, CONFIG.dummySpawn);      // 연습 상대(5단계에서 봇이 된다)
const characters = [player, dummy];
characters.forEach((c) => scene.add(c.group, c.shadow));
const weapon = createWeapon();
const combat = createCombat(scene);

const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.32, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }),
);
aimRing.rotation.x = -Math.PI / 2;
scene.add(aimRing);

const keys = new Set();
let jumpQueued = false;
let clicked = false;
const pointer = new THREE.Vector2();

window.addEventListener('keydown', (e) => {
  if (e.code === 'F1') {
    e.preventDefault();
    helpers.visible = !helpers.visible;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) jumpQueued = true;
  }
  if (e.code === 'KeyR') restart();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
});
window.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  clicked = true;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 마우스 휠로 시야 거리 조절
let zoom = 1;
const offset = new THREE.Vector3();
window.addEventListener('wheel', (e) => {
  const { min, max, step } = CONFIG.camera.zoom;
  zoom = THREE.MathUtils.clamp(zoom + Math.sign(e.deltaY) * step, min, max);
}, { passive: true });

// 마우스가 가리키는 곳: 손 높이의 수평면과 만나는 점
const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mousePoint = new THREE.Vector3();
const aimPoint = aimRing.position;                      // 조준 고리는 마우스를 천천히 따라간다
function updateAim(dt) {
  aimPlane.constant = -(player.pos.y + CONFIG.combat.muzzle);
  raycaster.setFromCamera(pointer, camera);
  if (raycaster.ray.intersectPlane(aimPlane, mousePoint)) {
    aimPoint.lerp(mousePoint, 1 - Math.exp(-CONFIG.combat.aimSmooth * dt));
  }
}

let pendingThrow = null;                                // 손에서 떠나기를 기다리는 방향

function startThrow() {
  if (pendingThrow || weapon.ammo <= 0 || weapon.cooldown > 0 || player.stun > 0 || player.hp <= 0) return;
  const dx = aimPoint.x - player.pos.x;
  const dz = aimPoint.z - player.pos.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.1) return;
  pendingThrow = { x: dx / length, z: dz / length };
  player.facing = Math.atan2(dx, dz);
  player.throwing = CONFIG.combat.throwTime;
}

function updateThrow(dt) {
  player.throwing = Math.max(0, player.throwing - dt);
  if (!pendingThrow) return;
  if (player.stun > 0 || player.hp <= 0) { pendingThrow = null; return; }   // 맞으면 취소
  player.facing = Math.atan2(pendingThrow.x, pendingThrow.z);
  if (CONFIG.combat.throwTime - player.throwing >= CONFIG.combat.release) {
    combat.fire(player, weapon, pendingThrow);
    pendingThrow = null;
  }
}

function updateCharacter(ch, inputX, inputZ, jump, dt) {
  ch.stun = Math.max(0, ch.stun - dt);
  ch.invulnerable = Math.max(0, ch.invulnerable - dt);
  if (ch.stun > 0 || ch.hp <= 0) {                        // 밀려나는 중
    const keep = Math.max(0, 1 - CONFIG.combat.friction * dt);
    ch.vel.x *= keep;
    ch.vel.z *= keep;
  } else {
    const length = Math.hypot(inputX, inputZ) || 1;       // 대각선도 같은 속도
    ch.vel.x = (inputX / length) * CONFIG.character.speed;
    ch.vel.z = (inputZ / length) * CONFIG.character.speed;
    if (jump && ch.grounded) {
      ch.vel.y = CONFIG.character.jumpVelocity;
      ch.grounded = false;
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
  updateCharacter(player, dx, dz, jumpQueued, dt);
  updateCharacter(dummy, 0, 0, false, dt);
  jumpQueued = false;
  updateWeapon(weapon, dt);
  if (clicked) startThrow();
  clicked = false;
  updateThrow(dt);
  player.ammo = weapon.ammo - (pendingThrow ? 1 : 0);
  combat.update(dt, colliders, characters);
}

function restart() {
  for (const ch of characters) {
    ch.pos.copy(ch.home);
    ch.vel.set(0, 0, 0);
    Object.assign(ch, { hp: CONFIG.combat.maxHp, stun: 0, invulnerable: 0, throwing: 0, ammo: CONFIG.combat.magazine, grounded: true });
  }
  Object.assign(weapon, createWeapon());
  pendingThrow = null;
  combat.clear();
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
  floors.forEach((f) => { f.group.visible = f.number === level; });
  renderer.shadowMap.needsUpdate = true;
  label.textContent = `${level}층`;
}

// 화면 표시: 내 체력, 탄창, 머리 위 체력바, 승리 알림
const hpText = document.getElementById('hp');
const hpFill = document.getElementById('hpFill');
const ammoFills = [...document.querySelectorAll('#ammo i')];
const result = document.getElementById('result');
const bars = [dummy].map((ch) => {
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.appendChild(document.createElement('i'));
  document.getElementById('bars').appendChild(bar);
  return { ch, bar };
});
const screen = new THREE.Vector3();

function updateHud() {
  hpText.textContent = player.hp;
  hpFill.style.width = `${(player.hp / CONFIG.combat.maxHp) * 100}%`;
  ammoFills.forEach((el, i) => {
    const amount = i < weapon.ammo ? 1 : i === weapon.ammo ? weapon.reload / CONFIG.combat.reload : 0;
    el.style.width = `${amount * 100}%`;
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
  result.style.display = dummy.hp <= 0 && dummy.stun <= 0 ? 'grid' : 'none';
}

const focus = new THREE.Vector3().copy(CONFIG.spawn);
const target = new THREE.Vector3();

function updateCamera(dt) {
  focus.lerp(player.pos, 1 - Math.exp(-CONFIG.camera.followSpeed * dt));
  offset.copy(CONFIG.camera.offset).multiplyScalar(zoom);
  camera.position.copy(target.copy(focus).add(offset));
  camera.lookAt(focus);
  camera.updateMatrixWorld();
}

updateCamera(1);
let last = performance.now();
let pending = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  updateAim(dt);
  pending += dt;
  while (pending >= CONFIG.fixedStep) {                 // 물리는 고정 간격으로
    update(CONFIG.fixedStep);
    pending -= CONFIG.fixedStep;
  }
  characters.forEach((c) => drawCharacter(c, groundBelow(c.pos, colliders), dt));
  updateCamera(dt);
  updateFloors();
  updateHud();
  renderer.render(scene, camera);
});
