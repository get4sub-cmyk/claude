// 8단계 장치: 체육관의 미끄럼 바닥과 농구공, 과학실의 깨지는 비커와 시간제 장판
import * as THREE from 'three';
import { CONFIG } from './config.js';

const COURT = CONFIG.gym;
const LAB = CONFIG.lab;
const hoopBall = new THREE.SphereGeometry(COURT.ballRadius, 18, 12);
const seamRing = new THREE.TorusGeometry(COURT.ballRadius * 1.01, 0.012, 6, 24);
const orange = new THREE.MeshStandardMaterial({ color: 0xe8761f, roughness: 0.6 });
const seam = new THREE.MeshBasicMaterial({ color: 0x3a1d08 });
const glass = new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.45, roughness: 0.05, depthWrite: false });
const flaskBody = new THREE.CylinderGeometry(0.1, 0.18, 0.26, 14);
const flaskNeck = new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12);
const liquidShape = new THREE.CylinderGeometry(0.12, 0.17, 0.13, 14);
const puddleShape = new THREE.CircleGeometry(LAB.puddleRadius, 28);
const LIQUIDS = [0x7ddc3a, 0xb46bff, 0xff5fa2, 0x35c9ff, 0xffb52e, 0x2fe0b0];

export const inGym = (pos) => Math.abs(pos.y - COURT.y) < 1.2 &&
  pos.x > COURT.x[0] && pos.x < COURT.x[1] && pos.z > COURT.z[0] && pos.z < COURT.z[1];

export function createGimmicks(scene, colliders, onBreak = () => {}, onBounce = () => {}) {
  const basketballs = COURT.balls.map(([x, z]) => {
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(hoopBall, orange));
    for (const turn of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) {
      const ring = new THREE.Mesh(seamRing, seam);
      ring.rotation.set(turn[0], turn[1], 0);
      mesh.add(ring);
    }
    scene.add(mesh);
    return { mesh, home: { x, z }, x, z, vx: 0, vz: 0, hush: 0 };
  });

  const beakers = LAB.beakers.map(([x, z], i) => {
    const group = new THREE.Group();
    const color = LIQUIDS[i % LIQUIDS.length];
    const liquid = new THREE.Mesh(liquidShape, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }));
    const body = new THREE.Mesh(flaskBody, glass);
    const neck = new THREE.Mesh(flaskNeck, glass);
    liquid.position.y = 0.07;
    body.position.y = 0.13;
    neck.position.y = 0.32;
    group.add(liquid, body, neck);
    group.scale.setScalar(1.5);                              // 장식 플라스크보다 크게
    group.position.set(x, LAB.y, z);
    scene.add(group);
    return { group, color, pos: group.position, broken: 0 };
  });
  const puddles = [];

  function reset() {
    for (const b of basketballs) {
      const angle = Math.random() * Math.PI * 2;
      Object.assign(b, { x: b.home.x, z: b.home.z, vx: Math.cos(angle) * 2, vz: Math.sin(angle) * 2 });
    }
    for (const k of beakers) k.broken = 0;
    for (const p of puddles.splice(0)) scene.remove(p.mesh);
  }
  reset();

  function addPuddle(x, z, color, life) {
    const mesh = new THREE.Mesh(puddleShape, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, LAB.floorY + 0.03 + puddles.length * 0.002, z);
    scene.add(mesh);
    puddles.push({ mesh, life });
  }

  function breakBeaker(k) {
    if (k.broken > 0) return;
    k.broken = LAB.respawn;
    addPuddle(k.pos.x, k.pos.z, k.color, LAB.puddleTime);
    onBreak(k.pos);
  }

  // 방장의 장치 상태를 보내고 받는다.
  const round2 = (v) => Math.round(v * 100) / 100;
  const snapshot = () => ({
    b: basketballs.map((b) => [round2(b.x), round2(b.z)]),
    k: beakers.map((k) => (k.broken > 0 ? 1 : 0)),
    p: puddles.map((p) => [p.mesh.position.x, p.mesh.position.z, p.mesh.material.color.getHex(), round2(p.life)]),
  });
  function apply(data) {
    data.b.forEach(([x, z], i) => Object.assign(basketballs[i], { x, z }));
    data.k.forEach((broken, i) => { beakers[i].broken = broken; });
    while (puddles.length > data.p.length) scene.remove(puddles.pop().mesh);
    data.p.forEach(([x, z, color, life], i) => {
      if (!puddles[i]) addPuddle(x, z, color, life);
      puddles[i].mesh.position.x = x;
      puddles[i].mesh.position.z = z;
      puddles[i].mesh.material.color.setHex(color);
      puddles[i].mesh.material.opacity = 0.6 * Math.min(1, life / 1.5);
    });
  }

  // 눈덩이가 부서진 자리 근처의 비커가 깨진다.
  function impact(point) {
    for (const k of beakers) {
      if (Math.hypot(point.x - k.pos.x, point.z - k.pos.z) < 0.6 && Math.abs(point.y - k.pos.y - 0.2) < 0.9) breakBeaker(k);
    }
  }

  // 조준한 곳 가까이에 비커가 있으면 그 비커를 돌려준다.
  const beakerAt = (mark) => beakers.find((k) => k.broken <= 0 &&
    Math.hypot(mark.x - k.pos.x, mark.z - k.pos.z) < 0.6 && Math.abs(mark.y - k.pos.y) < 0.8);

  const onPuddle = (pos) => puddles.some((p) =>
    Math.abs(pos.y - LAB.floorY) < 0.5 && Math.hypot(pos.x - p.mesh.position.x, pos.z - p.mesh.position.z) < LAB.puddleRadius);

  const blocked = (x, z) => {
    const r = COURT.ballRadius;
    return x - r < COURT.x[0] || x + r > COURT.x[1] || z - r < COURT.z[0] || z + r > COURT.z[1] ||
      colliders.some((c) => c.type !== 'slab' && c.type !== 'ramp' && c.min.y < COURT.y + 2 * r && c.max.y > COURT.y + 0.05 &&
        x + r > c.min.x && x - r < c.max.x && z + r > c.min.z && z - r < c.max.z);
  };

  function updateBasketball(b, dt, characters, snowballs) {
    b.hush -= dt;
    const speed = Math.hypot(b.vx, b.vz);
    if (speed < 0.8) {                                          // 멈추지 않고 계속 굴러다닌다
      const angle = Math.random() * Math.PI * 2;
      b.vx += Math.cos(angle) * 2.5;
      b.vz += Math.sin(angle) * 2.5;
    }
    const keep = 1 - COURT.ballFriction * dt;
    b.vx *= keep;
    b.vz *= keep;
    if (blocked(b.x + b.vx * dt, b.z)) b.vx *= -0.85; else b.x += b.vx * dt;
    if (blocked(b.x, b.z + b.vz * dt)) b.vz *= -0.85; else b.z += b.vz * dt;

    for (const s of snowballs) {                                // 눈덩이에 맞으면 튕겨 나간다
      const p = s.mesh.position;
      if (Math.hypot(p.x - b.x, p.z - b.z) < COURT.ballRadius + 0.25 && p.y > COURT.y - 0.1 && p.y < COURT.y + 1.4) {
        b.vx = s.dir.x * COURT.kick;
        b.vz = s.dir.z * COURT.kick;
        onBounce(b);
        s.left = 0;
      }
    }
    for (const ch of characters) {
      const dx = b.x - ch.pos.x, dz = b.z - ch.pos.z;
      const d = Math.hypot(dx, dz);
      const reach = CONFIG.character.radius + COURT.ballRadius;
      if (ch.hp <= 0 || d >= reach || d === 0 || ch.pos.y > COURT.y + 2 * COURT.ballRadius || ch.pos.y < COURT.y - 0.5) continue;
      const nx = dx / d, nz = dz / d;
      const closing = (ch.vel.x - b.vx) * nx + (ch.vel.z - b.vz) * nz;
      if (closing <= 0) continue;
      const ballSpeed = -(b.vx * nx + b.vz * nz);                // 공이 캐릭터 쪽으로 오던 빠르기
      if (ballSpeed > COURT.bumpSpeed && ch.stun <= 0) {         // 빠른 공에 부딪히면 잠깐 비틀거린다(피해 없음)
        ch.stun = 0.25;
        ch.vel.x = -nx * 5;
        ch.vel.z = -nz * 5;
      }
      b.vx = nx * (closing + 1.5);
      b.vz = nz * (closing + 1.5);
      const ox = ch.pos.x + nx * reach, oz = ch.pos.z + nz * reach;
      if (!blocked(ox, oz)) { b.x = ox; b.z = oz; }              // 공을 몸 밖으로 빼낸다
      else { ch.pos.x -= nx * (reach - d); ch.pos.z -= nz * (reach - d); b.vx = b.vz = 0; }   // 벽에 낀 공은 캐릭터가 비켜선다
      if (b.hush <= 0) { onBounce(b); b.hush = 0.3; }
    }
  }

  function update(dt, characters, snowballs) {
    for (const b of basketballs) updateBasketball(b, dt, characters, snowballs);
    for (const k of beakers) {
      if (k.broken > 0) { k.broken -= dt; continue; }
      const touched = characters.some((ch) => Math.hypot(ch.pos.x - k.pos.x, ch.pos.z - k.pos.z) < 0.55 && Math.abs(ch.pos.y - k.pos.y) < 0.35);
      if (touched) breakBeaker(k);                              // 책상에 올라 건드려도 깨진다
      for (const s of snowballs) {                              // 날아가는 눈덩이에 직접 맞으면 깨진다
        const p = s.mesh.position;
        if (k.broken <= 0 && Math.hypot(p.x - k.pos.x, p.z - k.pos.z) < 0.45 && Math.abs(p.y - k.pos.y - 0.2) < 0.45) {
          breakBeaker(k);
          s.left = 0;
        }
      }
    }
    for (let i = puddles.length - 1; i >= 0; i--) {
      const p = puddles[i];
      p.life -= dt;
      p.mesh.material.opacity = 0.6 * Math.min(1, p.life / 1.5);
      if (p.life <= 0) { scene.remove(p.mesh); puddles.splice(i, 1); }
    }
  }

  // 지금 층의 것만 보여 준다.
  function draw(level) {
    const levelAt = (y) => Math.floor((y + 0.3) / CONFIG.floorHeight) + 1;
    for (const b of basketballs) {
      b.mesh.position.set(b.x, COURT.y + COURT.ballRadius, b.z);
      b.mesh.rotation.set(b.z / COURT.ballRadius, 0, -b.x / COURT.ballRadius);
      b.mesh.visible = levelAt(COURT.y) === level;
    }
    for (const k of beakers) k.group.visible = k.broken <= 0 && levelAt(LAB.floorY) === level;
    for (const p of puddles) p.mesh.visible = levelAt(LAB.floorY) === level;
  }

  return { update, draw, reset, impact, beakerAt, onPuddle, snapshot, apply, basketballs, beakers, puddles };
}
