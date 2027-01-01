// 캐릭터 모델(기본 도형)과 상태
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mergeParts } from './merge.js';
import { lookOf } from './items.js';

const ballGeometry = new THREE.SphereGeometry(0.5, 20, 14);
const bodyGeometry = new THREE.CapsuleGeometry(0.28, 0.24, 4, 16);
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const tubeGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
const coneGeometry = new THREE.ConeGeometry(0.5, 1, 16);

const skins = new Map();
const skin = (color) => {
  if (!skins.has(color)) skins.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  return skins.get(color);
};
const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
const torsos = new Map();                                // 옷·가방·모자 조합마다 한 번만 만든다

const HATS = {                                            // add(모양, 색, 너비, 높이, 깊이, x, y, z, 기울기)
  beanie(add) {
    add(ballGeometry, 0xe5484d, 0.8, 0.5, 0.78, 0, 1.33, -0.02);
    add(tubeGeometry, 0xffffff, 0.8, 0.09, 0.79, 0, 1.28, -0.02);
    add(ballGeometry, 0xffffff, 0.2, 0.2, 0.2, 0, 1.6, -0.02);
  },
  cap(add) {
    add(ballGeometry, 0x3f7fe0, 0.79, 0.42, 0.77, 0, 1.34, -0.03);
    add(boxGeometry, 0x2a5aa8, 0.42, 0.05, 0.3, 0, 1.29, 0.42);
  },
  cat(add) {
    for (const s of [-1, 1]) {
      add(coneGeometry, 0x3a2a20, 0.26, 0.28, 0.16, s * 0.23, 1.47, 0, -s * 0.35);
      add(coneGeometry, 0xff9ab0, 0.13, 0.15, 0.06, s * 0.22, 1.45, 0.08, -s * 0.35);
    }
  },
  rabbit(add) {
    for (const s of [-1, 1]) {
      add(ballGeometry, 0xffffff, 0.17, 0.56, 0.12, s * 0.16, 1.62, -0.02, -s * 0.18);
      add(ballGeometry, 0xff9ab0, 0.07, 0.38, 0.04, s * 0.16, 1.63, 0.04, -s * 0.18);
    }
  },
  santa(add) {
    add(tubeGeometry, 0xffffff, 0.82, 0.12, 0.8, 0, 1.31, -0.02);
    add(coneGeometry, 0xd93a3f, 0.66, 0.46, 0.64, 0.05, 1.57, -0.02, -0.25);
    add(ballGeometry, 0xffffff, 0.17, 0.17, 0.17, 0.11, 1.79, -0.02);
  },
  crown(add) {
    add(tubeGeometry, 0xf5c518, 0.5, 0.15, 0.5, 0, 1.47, -0.02);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(coneGeometry, 0xf5c518, 0.14, 0.2, 0.14, Math.sin(a) * 0.19, 1.63, Math.cos(a) * 0.19 - 0.02);
    }
    add(ballGeometry, 0xd93a3f, 0.09, 0.09, 0.06, 0, 1.47, 0.24);
  },
};

// 몸통·머리·가방처럼 따로 움직이지 않는 부분은 하나로 합친다.
function torso(shirtColor, bag, trim, hat) {
  const key = `${shirtColor}:${bag}:${hat}`;
  if (torsos.has(key)) return torsos.get(key);
  const pieces = [];
  const add = (geometry, color, w, h, d, x, y, z, tilt = 0) => pieces.push({ geometry, color: new THREE.Color(color),
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt), new THREE.Vector3(w, h, d)) });
  add(bodyGeometry, shirtColor, 1, 1, 1, 0, 0.48, 0);
  add(ballGeometry, 0xffd9b3, 0.72, 0.68, 0.68, 0, 1.05, 0);              // 머리
  add(ballGeometry, 0x4a3222, 0.76, 0.46, 0.74, 0, 1.22, -0.04);          // 머리카락
  for (const s of [-1, 1]) {
    add(ballGeometry, 0x222222, 0.09, 0.13, 0.06, s * 0.13, 1.05, 0.33);  // 눈
    add(ballGeometry, 0xff9a9a, 0.11, 0.07, 0.04, s * 0.22, 0.94, 0.30);  // 볼
    add(boxGeometry, 0x8a5a14, 0.07, 0.4, 0.04, s * 0.17, 0.57, 0.27);    // 어깨끈
  }
  add(boxGeometry, bag, 0.5, 0.46, 0.24, 0, 0.52, -0.37);            // 눈덩이 가방
  add(boxGeometry, trim, 0.54, 0.08, 0.28, 0, 0.75, -0.37);           // 가방 입구
  add(boxGeometry, trim, 0.3, 0.18, 0.05, 0, 0.44, -0.5);             // 앞주머니
  if (HATS[hat]) HATS[hat](add);
  torsos.set(key, mergeParts(pieces));
  return torsos.get(key);
}

function part(parent, geometry, color, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(geometry, skin(color));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// 모델의 앞쪽은 +z
export function createCharacter(shirtColor, spawn, wear) {
  const look = lookOf(wear);
  const group = new THREE.Group();
  const model = new THREE.Group();
  group.add(model);

  model.add(new THREE.Mesh(torso(look.shirt ?? shirtColor, look.bag ?? 0xf2a93b, look.trim ?? 0xc97f1d, look.hat), bodyMaterial));
  const feet = [-1, 1].map((s) => part(model, ballGeometry, look.shoes ?? 0x333a55, 0.24, 0.18, 0.34, s * 0.16, 0.09, 0.04));
  const hands = [-1, 1].map((s) => part(model, ballGeometry, 0xffd9b3, 0.18, 0.18, 0.18, s * 0.36, 0.55, 0));

  // 가방 위의 눈덩이는 남은 탄 수만큼 보인다.
  const stock = [-0.18, 0, 0.18].map((x, i) =>
    part(model, ballGeometry, 0xf4fbff, 0.23, 0.2, 0.23, x, i === 1 ? 0.91 : 0.86, -0.46));
  const snowHeld = part(model, ballGeometry, 0xf4fbff, 0.26, 0.24, 0.26, 0, 0, 0);   // 손에 쥔 눈덩이
  snowHeld.visible = false;

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(CONFIG.character.radius, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;

  return {
    group, model, feet, hands, shadow,
    pos: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
    vel: new THREE.Vector3(),
    grounded: true,
    facing: 0,
    walk: 0,
    home: { ...spawn },
    hp: CONFIG.combat.maxHp,
    stun: 0,                                             // 맞아서 조작할 수 없는 시간
    invulnerable: 0,
    throwing: 0,                                         // 던지는 동작의 남은 시간
    ammo: CONFIG.combat.magazine,
    snowHeld,
    stock,
  };
}

// 던지기: 팔을 뒤로 젖혔다가(준비) 앞으로 휘두르고 몸을 숙인다.
function animateThrow(ch) {
  const { throwTime, release } = CONFIG.combat;
  const hand = ch.hands[1];
  hand.position.x = 0.36;
  ch.snowHeld.visible = false;
  if (ch.throwing <= 0 || ch.stun > 0 || ch.hp <= 0) return;
  const t = throwTime - ch.throwing;
  if (t < release) {                                     // 준비
    const k = t / release;
    hand.position.set(0.44, 0.55 + 0.7 * k, -0.42 * k);
    ch.model.rotation.x = -0.25 * k;
    ch.snowHeld.visible = true;
    ch.snowHeld.position.copy(hand.position).y += 0.16;
  } else {                                               // 휘두르고 되돌아오기
    const k = (t - release) / (throwTime - release);
    const swing = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2);
    const back = Math.max(0, (k - 0.5) * 2);
    hand.position.set(0.44 - 0.08 * back, (1.25 - 0.55 * swing) * (1 - back) + 0.55 * back, (-0.42 + 0.95 * swing) * (1 - back));
    ch.model.rotation.x = (-0.25 + 0.6 * swing) * (1 - back);
  }
}

// 물리 상태를 화면에 반영한다.
export function drawCharacter(ch, ground, dt) {
  const speed = Math.hypot(ch.vel.x, ch.vel.z);
  if (speed > 0.1 && ch.stun <= 0) ch.facing = Math.atan2(ch.vel.x, ch.vel.z);
  const turn = Math.atan2(Math.sin(ch.facing - ch.model.rotation.y), Math.cos(ch.facing - ch.model.rotation.y));
  if (ch.stun > 0) {                                     // 맞으면 빙글빙글
    ch.model.rotation.y += 18 * dt;
    ch.model.rotation.z = 0.35;
  } else {
    ch.model.rotation.y += turn * Math.min(1, (ch.throwing > 0 ? 25 : 9) * dt);
    ch.model.rotation.z = 0;
  }
  ch.model.rotation.x = 0;
  ch.model.visible = ch.invulnerable <= 0 || ch.stun > 0 || Math.floor(ch.invulnerable * 12) % 2 === 0;

  ch.walk = speed > 0.1 && ch.grounded ? ch.walk + dt * 14 : 0;
  const swing = Math.sin(ch.walk);
  ch.feet.forEach((f, i) => { f.position.z = 0.04 + (i ? -swing : swing) * 0.16; });
  ch.hands.forEach((h, i) => {
    h.position.z = (i ? swing : -swing) * 0.16;
    h.position.y = ch.grounded ? 0.55 : 0.85;            // 점프하면 만세
  });
  ch.model.position.y = Math.abs(swing) * 0.05;
  ch.stock.forEach((ball, i) => { ball.visible = i < ch.ammo; });
  animateThrow(ch);

  ch.group.position.copy(ch.pos);
  ch.shadow.visible = Number.isFinite(ground);
  if (ch.shadow.visible) {
    ch.shadow.position.set(ch.pos.x, ground + 0.03, ch.pos.z);
    ch.shadow.scale.setScalar(Math.max(0.4, 1 - (ch.pos.y - ground) * 0.3));
  }
}
