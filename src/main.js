// 장면, 조명, 카메라, 게임 루프
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildMap, createColliderHelpers } from './map.js';
import { stepBody, groundBelow } from './physics.js';
import { createCharacter, drawCharacter } from './entities.js';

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
scene.add(player.group, player.shadow);

const keys = new Set();
let jumpQueued = false;

window.addEventListener('keydown', (e) => {
  if (e.code === 'F1') {
    e.preventDefault();
    helpers.visible = !helpers.visible;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) jumpQueued = true;
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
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

function updatePlayer(dt) {
  const dx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const dz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
  const length = Math.hypot(dx, dz) || 1;               // 대각선도 같은 속도
  player.vel.x = (dx / length) * CONFIG.character.speed;
  player.vel.z = (dz / length) * CONFIG.character.speed;
  if (jumpQueued && player.grounded) {
    player.vel.y = CONFIG.character.jumpVelocity;
    player.grounded = false;
  }
  jumpQueued = false;
  stepBody(player, colliders, dt);
  if (player.pos.y < -5) {                              // 맵 밖으로 떨어지면 처음 위치로
    player.pos.copy(CONFIG.spawn);
    player.vel.set(0, 0, 0);
  }
}

const focus = new THREE.Vector3().copy(CONFIG.spawn);
const target = new THREE.Vector3();

// 내가 있는 층만 보여 준다. 경계에서 깜빡이지 않게 올라갈 때와 내려갈 때 기준을 다르게 둔다.
let level = 1;
let shownLevel = 0;
const label = document.getElementById('floor');
function updateFloors() {
  const h = CONFIG.floorHeight;
  if (player.pos.y > level * h - 0.4) level += 1;
  else if (player.pos.y < (level - 1) * h - 0.7) level -= 1;
  level = THREE.MathUtils.clamp(level, 1, floors.length);
  if (level === shownLevel) return;
  shownLevel = level;
  floors.forEach((f) => { f.group.visible = f.number === level; });
  renderer.shadowMap.needsUpdate = true;
  label.textContent = `${level}층`;
}

function updateCamera(dt) {
  focus.lerp(player.pos, 1 - Math.exp(-CONFIG.camera.followSpeed * dt));
  offset.copy(CONFIG.camera.offset).multiplyScalar(zoom);
  camera.position.copy(target.copy(focus).add(offset));
  camera.lookAt(focus);
}

let last = performance.now();
let pending = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  pending += dt;
  while (pending >= CONFIG.fixedStep) {                 // 물리는 고정 간격으로
    updatePlayer(CONFIG.fixedStep);
    pending -= CONFIG.fixedStep;
  }
  drawCharacter(player, groundBelow(player.pos, colliders), dt);
  updateFloors();
  updateCamera(dt);
  renderer.render(scene, camera);
});
