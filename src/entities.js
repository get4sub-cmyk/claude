// 캐릭터 모델(기본 도형)과 상태
import * as THREE from 'three';
import { CONFIG } from './config.js';

const ballGeometry = new THREE.SphereGeometry(0.5, 20, 14);
const bodyGeometry = new THREE.CapsuleGeometry(0.28, 0.24, 4, 16);

function part(parent, geometry, color, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// 모델의 앞쪽은 +z
export function createCharacter(shirtColor, spawn) {
  const group = new THREE.Group();
  const model = new THREE.Group();
  group.add(model);

  part(model, bodyGeometry, shirtColor, 1, 1, 1, 0, 0.48, 0);
  part(model, ballGeometry, 0xffd9b3, 0.72, 0.68, 0.68, 0, 1.05, 0);              // 머리
  part(model, ballGeometry, 0x4a3222, 0.76, 0.46, 0.74, 0, 1.22, -0.04);          // 머리카락
  for (const s of [-1, 1]) {
    part(model, ballGeometry, 0x222222, 0.09, 0.13, 0.06, s * 0.13, 1.05, 0.33);  // 눈
    part(model, ballGeometry, 0xff9a9a, 0.11, 0.07, 0.04, s * 0.22, 0.94, 0.30);  // 볼
  }
  const feet = [-1, 1].map((s) => part(model, ballGeometry, 0x333a55, 0.24, 0.18, 0.34, s * 0.16, 0.09, 0.04));
  const hands = [-1, 1].map((s) => part(model, ballGeometry, 0xffd9b3, 0.18, 0.18, 0.18, s * 0.36, 0.55, 0));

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
  };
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
    ch.model.rotation.y += turn * Math.min(1, 15 * dt);
    ch.model.rotation.z = 0;
  }
  ch.model.rotation.x = ch.hp <= 0 && ch.stun <= 0 ? -Math.PI / 2 : 0;   // 쓰러짐
  ch.model.visible = ch.invulnerable <= 0 || ch.stun > 0 || Math.floor(ch.invulnerable * 12) % 2 === 0;

  ch.walk = speed > 0.1 && ch.grounded ? ch.walk + dt * 14 : 0;
  const swing = Math.sin(ch.walk);
  ch.feet.forEach((f, i) => { f.position.z = 0.04 + (i ? -swing : swing) * 0.16; });
  ch.hands.forEach((h, i) => {
    h.position.z = (i ? swing : -swing) * 0.16;
    h.position.y = ch.grounded ? 0.55 : 0.85;            // 점프하면 만세
  });
  ch.model.position.y = Math.abs(swing) * 0.05;

  ch.group.position.copy(ch.pos);
  ch.shadow.visible = Number.isFinite(ground);
  if (ch.shadow.visible) {
    ch.shadow.position.set(ch.pos.x, ground + 0.03, ch.pos.z);
    ch.shadow.scale.setScalar(Math.max(0.4, 1 - (ch.pos.y - ground) * 0.3));
  }
}
