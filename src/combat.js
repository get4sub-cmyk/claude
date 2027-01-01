// 눈덩이 발사, 날아가기, 명중, 넉백, 눈 조각 효과
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { groundBelow } from './physics.js';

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
export function createSnowball() {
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

// 손으로 꾹꾹 뭉친 둥근 눈덩이(지름 1). 울퉁불퉁한 겉과 푸르스름한 얼룩으로 구르는 것이 보인다.
let packed = null;
export function createGiantSnowball() {
  if (!packed) {
    const geometry = new THREE.SphereGeometry(0.5, 40, 28);
    const at = geometry.attributes.position;
    const colors = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      const lump = Math.sin(v.x * 17) * Math.sin(v.y * 19 + 1) * Math.sin(v.z * 15 + 2);
      const grain = Math.sin(v.x * 47 + 3) * Math.sin(v.y * 41) * Math.sin(v.z * 53 + 1);
      v.multiplyScalar(1 + lump * 0.06 + grain * 0.025);
      at.setXYZ(i, v.x, v.y, v.z);
      const shade = Math.max(0, -lump) * 0.22 + Math.max(0, -grain) * 0.1;
      colors.push(0.97 - shade, 0.99 - shade * 0.6, 1);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, emissive: 0x334455, emissiveIntensity: 0.25 });
    packed = { geometry, material };
  }
  const mesh = new THREE.Mesh(packed.geometry, packed.material);
  mesh.castShadow = true;
  return mesh;
}

export function createCombat(scene, onEvent = () => {}) {
  const balls = [];
  const bits = [];
  const ghosts = [];
  const giants = [];                                       // 굴러가는 거대 눈덩이
  const giantGhosts = [];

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

  const lift = 0.7;                                       // 바닥에서 거대 눈덩이 중심까지
  function addGiant(list) {
    const mesh = createGiantSnowball();
    mesh.scale.setScalar(CONFIG.giant.size);
    scene.add(mesh);
    const ball = { mesh };
    list.push(ball);
    return ball;
  }
  const spin = new THREE.Vector3();
  const turnOver = (mesh, dx, dz) => {                     // 간 만큼 굴린다
    const moved = Math.hypot(dx, dz);
    if (moved > 0.0001 && moved < 2) mesh.rotateOnWorldAxis(spin.set(dz / moved, 0, -dx / moved), moved / lift);
  };

  function roll(owner, dir) {
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const ball = addGiant(giants);
    Object.assign(ball, { owner, dir: { x: dir.x / flat, y: 0, z: dir.z / flat }, y: owner.pos.y,
      left: CONFIG.giant.range * (owner.fx.range > 0 ? CONFIG.pickup.rangeBoost : 1) });
    ball.mesh.position.set(owner.pos.x, owner.pos.y + lift, owner.pos.z);
  }

  function updateGiants(dt, colliders, characters) {
    if (!giants.length) return;
    const floor = colliders.filter((c) => c.type === 'slab' || c.type === 'ramp');
    const { radius, over, damage: amount, speed } = CONFIG.giant;
    for (let i = giants.length - 1; i >= 0; i--) {
      const g = giants[i];
      const p = g.mesh.position;
      const step = Math.min(g.left, CONFIG.combat.ballSpeed * speed * dt);
      g.left -= step;
      const x = p.x + g.dir.x * step, z = p.z + g.dir.z * step;
      const ground = groundBelow({ x, y: g.y, z }, floor);
      g.y = Math.max(ground, g.y - 6 * dt);                // 계단은 따라가고, 낭떠러지에서는 떨어진다
      turnOver(g.mesh, x - p.x, z - p.z);
      p.set(x, g.y + lift, z);
      const target = characters.find((ch) => ch !== g.owner && ch.hp > 0 && ch.invulnerable <= 0 &&
        Math.hypot(ch.pos.x - x, ch.pos.z - z) < radius + CONFIG.character.radius &&
        ch.pos.y < g.y + radius * 2 && ch.pos.y + CONFIG.character.height > g.y);
      if (target) damage(target, g.dir, g.owner, amount);
      const r = radius * 0.8;
      const wall = colliders.some((c) => c.type !== 'slab' && c.type !== 'ramp' &&
        c.max.y > g.y + over && c.min.y < g.y + radius * 2 &&
        x + r > c.min.x && x - r < c.max.x && z + r > c.min.z && z - r < c.max.z);
      if (target || wall || g.left <= 0 || g.y < -5) {
        onEvent('splash', null, p, 40);
        scene.remove(g.mesh);
        giants.splice(i, 1);
      }
    }
  }

  function damage(target, dir, owner, amount = CONFIG.combat.damage) {
    const c = CONFIG.combat;
    if (target.invulnerable > 0 || target.fx.shield > 0) return;
    target.hp = Math.max(0, target.hp - amount);
    onEvent('hit', target, target.pos, owner, amount);               // 깎은 뒤에 알려야 얼린 횟수가 잡힌다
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
    updateGiants(dt, colliders, characters);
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

  function mirrorGiants(list) {
    while (giantGhosts.length < list.length) addGiant(giantGhosts);
    for (const extra of giantGhosts.splice(list.length)) scene.remove(extra.mesh);
    list.forEach((v, i) => {
      const { mesh } = giantGhosts[i];
      turnOver(mesh, v[0] - mesh.position.x, v[2] - mesh.position.z);
      mesh.position.set(v[0], v[1], v[2]);
    });
  }

  function clear() {
    for (const item of [...giants, ...giantGhosts]) scene.remove(item.mesh);
    giants.length = giantGhosts.length = 0;
    for (const item of [...balls, ...bits, ...ghosts]) scene.remove(item.mesh);
    ghosts.length = 0;
    balls.length = 0;
    bits.length = 0;
  }

  // 지금 층에 있는 눈덩이만 보여 준다.
  function showLevel(level) {
    for (const item of [...balls, ...bits, ...ghosts, ...giants, ...giantGhosts]) {
      item.mesh.visible = Math.floor((item.mesh.position.y + 0.3) / CONFIG.floorHeight) + 1 === level;
    }
  }

  return { balls, giants, fire, roll, update, clear, showLevel, splash, tick, mirror, mirrorGiants };
}
