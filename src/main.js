// 장면, 조명, 카메라, 게임 루프
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildMap, createColliderHelpers } from './map.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.color.sky);

const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, 0.1, 200);

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.4));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
sun.position.set(-12, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 22, bottom: -22, near: 5, far: 70 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const floors = buildMap(scene);
const helpers = createColliderHelpers(floors);
scene.add(helpers);

// 2단계에서 플레이어 위치로 바꾼다.
const focus = new THREE.Vector3(-11, 0, -4);
const keys = new Set();

window.addEventListener('keydown', (e) => {
  if (e.code === 'F1') {
    e.preventDefault();
    helpers.visible = !helpers.visible;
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

function updateCamera(dt) {
  const { followSpeed, panSpeed } = CONFIG.camera;
  offset.copy(CONFIG.camera.offset).multiplyScalar(zoom);
  const dx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const dz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
  focus.x = THREE.MathUtils.clamp(focus.x + dx * panSpeed * dt, -18, 18);
  focus.z = THREE.MathUtils.clamp(focus.z + dz * panSpeed * dt, -9, 6);

  const target = new THREE.Vector3(focus.x + offset.x, focus.y + offset.y, focus.z + offset.z);
  camera.position.lerp(target, 1 - Math.exp(-followSpeed * dt));
  camera.lookAt(camera.position.x - offset.x, camera.position.y - offset.y, camera.position.z - offset.z);
}

camera.position.set(focus.x + CONFIG.camera.offset.x, CONFIG.camera.offset.y, focus.z + CONFIG.camera.offset.z);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  updateCamera(dt);
  renderer.render(scene, camera);
});
