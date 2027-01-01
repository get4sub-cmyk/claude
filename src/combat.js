// 눈덩이 발사, 날아가기, 명중, 넉백, 눈 조각 효과
import * as THREE from 'three';
import { CONFIG } from './config.js';

const snowSphere = new THREE.SphereGeometry(0.5, 14, 10);
const snowTip = new THREE.ConeGeometry(0.5, 1, 12);
const snowWhite = new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.5, emissive: 0x335566, emissiveIntensity: 0.25 });
const snowEye = new THREE.MeshBasicMaterial({ color: 0x222222 });

function lump(parent, geometry, material, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

// 귀여운 똥 모양 눈덩이: 3단으로 쌓고 끝을 뾰족하게, 눈 두 개
function createSnowball() {
  const group = new THREE.Group();
  lump(group, snowSphere, snowWhite, 0.52, 0.24, 0.52, 0, -0.12, 0);
  lump(group, snowSphere, snowWhite, 0.4, 0.22, 0.4, 0.02, 0.02, 0);
  lump(group, snowSphere, snowWhite, 0.27, 0.18, 0.27, -0.01, 0.14, 0);
  lump(group, snowTip, snowWhite, 0.13, 0.17, 0.13, 0.03, 0.27, 0);
  for (const s of [-1, 1]) lump(group, snowSphere, snowEye, 0.06, 0.09, 0.05, s * 0.08, 0.03, 0.2);
  return group;
}

export function createWeapon() {
  return { ammo: CONFIG.combat.magazine, reload: 0, cooldown: 0 };
}

export function updateWeapon(weapon, dt) {
  const { magazine, reload } = CONFIG.combat;
  weapon.cooldown = Math.max(0, weapon.cooldown - dt);
  if (weapon.ammo >= magazine) { weapon.reload = 0; return; }
  weapon.reload += dt;
  if (weapon.reload >= reload) { weapon.ammo += 1; weapon.reload = 0; }
}

export function createCombat(scene, onEvent = () => {}) {
  const balls = [];
  const bits = [];
  const ghosts = [];

  function splash(position, count) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(snowSphere, snowWhite);
      mesh.scale.setScalar(0.08 + Math.random() * 0.1);
      mesh.position.copy(position);
      scene.add(mesh);
      bits.push({ mesh, life: 0.45,
        vel: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(7) });
    }
  }

  // dir은 수평 방향(길이 1)
  function fire(owner, weapon, dir) {
    if (weapon.ammo <= 0 || weapon.cooldown > 0 || owner.stun > 0 || owner.hp <= 0) return false;
    weapon.ammo -= 1;
    weapon.cooldown = CONFIG.combat.cooldown;
    const mesh = createSnowball();
    mesh.position.set(owner.pos.x, owner.pos.y + CONFIG.combat.muzzle, owner.pos.z);
    mesh.scale.setScalar(1.3);                        // 눈은 항상 카메라 쪽(+z)을 본다
    scene.add(mesh);
    balls.push({ mesh, owner, dir: { x: dir.x, y: dir.y || 0, z: dir.z }, left: CONFIG.combat.ballRange * (owner.fx.range > 0 ? CONFIG.pickup.rangeBoost : 1) });
    return true;
  }

  const hitsSolid = (p, colliders) => {
    const r = CONFIG.combat.ballRadius;
    const low = (c) => (c.type === 'labTable' ? 0.06 : r);     // 실험대 위의 비커까지 눈이 닿게
    return colliders.some((c) => c.type !== 'ramp' &&
      p.x + r > c.min.x && p.x - r < c.max.x && p.y + r > c.min.y && p.y - low(c) < c.max.y &&
      p.z + r > c.min.z && p.z - r < c.max.z);
  };

  const hitsCharacter = (p, ch) => {
    const { radius, height } = CONFIG.character;
    const r = CONFIG.combat.ballRadius;
    return ch.hp > 0 && Math.hypot(p.x - ch.pos.x, p.z - ch.pos.z) < radius + r &&
      p.y > ch.pos.y - r && p.y < ch.pos.y + height + r;
  };

  function damage(target, dir, owner) {
    const c = CONFIG.combat;
    if (target.invulnerable > 0 || target.fx.shield > 0) return;
    target.hp = Math.max(0, target.hp - c.damage);
    onEvent('hit', target, target.pos, owner);               // 깎은 뒤에 알려야 얼린 횟수가 잡힌다
    target.stun = c.stun;
    target.invulnerable = c.stun + c.invulnerable;
    const flat = Math.hypot(dir.x, dir.z) || 1;           // 밀리는 힘은 수평 방향으로
    target.vel.x = (dir.x / flat) * c.knockback;
    target.vel.z = (dir.z / flat) * c.knockback;
    target.vel.y = c.lift + (target.grounded ? 0 : c.airLift);   // 공중에서 맞으면 더 뜬다
    target.grounded = false;
  }

  function update(dt, colliders, characters) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      // 빠른 눈덩이가 얇은 벽을 건너뛰지 않도록 나눠서 이동한다.
      const count = Math.max(1, Math.ceil(CONFIG.combat.ballSpeed * dt / 0.15));
      let hit = false;
      for (let s = 0; s < count && !hit && b.left > 0; s++) {
        b.left -= CONFIG.combat.ballSpeed * dt / count;
        b.mesh.position.x += b.dir.x * CONFIG.combat.ballSpeed * dt / count;
        b.mesh.position.y += b.dir.y * CONFIG.combat.ballSpeed * dt / count;
        b.mesh.position.z += b.dir.z * CONFIG.combat.ballSpeed * dt / count;
        const target = characters.find((ch) => ch !== b.owner && hitsCharacter(b.mesh.position, ch));
        if (target) damage(target, b.dir, b.owner);
        hit = Boolean(target) || hitsSolid(b.mesh.position, colliders);
      }
      if (hit || b.left <= 0) {                    // 맞았거나 사거리 끝
        onEvent('splash', null, b.mesh.position, hit ? 18 : 6);
        scene.remove(b.mesh);
        balls.splice(i, 1);
      }
    }
    tick(dt);
  }

  function tick(dt) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i];
      bit.life -= dt;
      bit.vel.y -= CONFIG.gravity * dt;
      bit.mesh.position.addScaledVector(bit.vel, dt);
      if (bit.life <= 0) { scene.remove(bit.mesh); bits.splice(i, 1); }
    }
  }

  // 학생 화면: 방장이 보낸 위치에 눈덩이를 그린다.
  function mirror(list) {
    while (ghosts.length < list.length) {
      const mesh = createSnowball();
      mesh.scale.setScalar(1.3);
      scene.add(mesh);
      ghosts.push({ mesh });
    }
    for (const extra of ghosts.splice(list.length)) scene.remove(extra.mesh);
    list.forEach((p, i) => ghosts[i].mesh.position.set(p[0], p[1], p[2]));
  }

  function clear() {
    for (const item of [...balls, ...bits, ...ghosts]) scene.remove(item.mesh);
    ghosts.length = 0;
    balls.length = 0;
    bits.length = 0;
  }

  // 지금 층에 있는 눈덩이만 보여 준다.
  function showLevel(level) {
    for (const item of [...balls, ...bits, ...ghosts]) {
      item.mesh.visible = Math.floor((item.mesh.position.y + 0.3) / CONFIG.floorHeight) + 1 === level;
    }
  }

  return { balls, fire, update, clear, showLevel, splash, tick, mirror };
}
