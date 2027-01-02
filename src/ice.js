// 체력이 0이 되면 얼음이 되었다가 깨져 사라지는 효과
import * as THREE from 'three';
import { CONFIG } from './config.js';

const iceBlockMaterial = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2, emissive: 0x3a6a8a, emissiveIntensity: 0.35, flatShading: true, depthWrite: false });
const iceBodyMaterial = new THREE.MeshStandardMaterial({ color: 0xa9dcf5, roughness: 0.15, metalness: 0.25, emissive: 0x2a5a80, emissiveIntensity: 0.4 });
const iceBlockGeometry = new THREE.IcosahedronGeometry(0.9, 0);
const shardGeometry = new THREE.TetrahedronGeometry(0.2);
const FREEZE = 1.0, TOTAL = 2.1;

// 상점의 얼음 꾸미기. 겉모습만 다르고 얼어 있는 시간·판정은 같다.
const frost = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.18, ...more });
const snowPaint = frost(0xf4fbff), coalPaint = frost(0x222222), carrotPaint = frost(0xff8a2a), woodPaint = frost(0x9a6a3c);
const redPaint = frost(0xe5393f), goldPaint = frost(0xffd23f), pinkPaint = frost(0xff8fc0), mintPaint = frost(0x8ff0cf);
const crystalBodyPaint = frost(0xd9b8ff, { roughness: 0.1, metalness: 0.3 });
const crystalPaint = frost(0xb98cff, { transparent: true, opacity: 0.55, flatShading: true, depthWrite: false });
const ballShape = new THREE.SphereGeometry(0.5, 16, 12);
const boxShape = new THREE.BoxGeometry(1, 1, 1);
const coneShape = new THREE.ConeGeometry(0.5, 1, 12);
const tubeShape = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
const gemShape = new THREE.OctahedronGeometry(0.5);
const loopShape = new THREE.TorusGeometry(0.5, 0.16, 8, 16);
function put(parent, geometry, material, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
// 바닥(y=0) 기준으로 캐릭터를 덮는 모양. shard는 깨질 때 조각의 재질
const ICE_SHAPES = {
  snowman: { shard: snowPaint, build(g) {
    put(g, ballShape, snowPaint, 1, 0.85, 1, 0, 0.4, 0);
    put(g, ballShape, snowPaint, 0.76, 0.66, 0.76, 0, 0.92, 0);
    put(g, ballShape, snowPaint, 0.56, 0.52, 0.56, 0, 1.36, 0);
    for (const s of [-1, 1]) {
      put(g, ballShape, coalPaint, 0.07, 0.09, 0.07, s * 0.1, 1.42, 0.25);
      put(g, tubeShape, woodPaint, 0.05, 0.5, 0.05, s * 0.52, 1.02, 0).rotation.z = -s * 1.1;
    }
    put(g, coneShape, carrotPaint, 0.11, 0.28, 0.11, 0, 1.33, 0.37).rotation.x = Math.PI / 2;
    for (const y of [1.02, 0.86]) put(g, ballShape, coalPaint, 0.08, 0.08, 0.08, 0, y, 0.37);
    put(g, tubeShape, redPaint, 0.38, 0.26, 0.38, 0, 1.69, 0);
    put(g, tubeShape, redPaint, 0.52, 0.04, 0.52, 0, 1.57, 0);
  } },
  gift: { shard: redPaint, build(g) {
    put(g, boxShape, redPaint, 1, 1.15, 1, 0, 0.58, 0);
    put(g, boxShape, redPaint, 1.1, 0.24, 1.1, 0, 1.22, 0);
    put(g, boxShape, goldPaint, 0.2, 1.4, 1.14, 0, 0.66, 0);
    put(g, boxShape, goldPaint, 1.14, 1.4, 0.2, 0, 0.66, 0);
    for (const s of [-1, 1]) put(g, loopShape, goldPaint, 0.28, 0.24, 0.28, s * 0.17, 1.47, 0).rotation.z = s * 0.5;
  } },
  bar: { shard: pinkPaint, build(g) {
    put(g, boxShape, woodPaint, 0.18, 0.5, 0.08, 0, 0.22, 0);
    put(g, boxShape, mintPaint, 0.84, 0.5, 0.42, 0, 0.66, 0);
    put(g, boxShape, pinkPaint, 0.84, 0.5, 0.42, 0, 1.16, 0);
    put(g, tubeShape, pinkPaint, 0.84, 0.42, 0.84, 0, 1.41, 0).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) put(g, ballShape, coalPaint, 0.08, 0.11, 0.06, s * 0.14, 1.14, 0.22);
    put(g, ballShape, coalPaint, 0.16, 0.06, 0.05, 0, 0.98, 0.22);
  } },
};

// 캐릭터를 얼린 모습으로 바꾼다. 되돌릴 것(saved)과 덮는 덩어리(block), 조각 재질(shard)을 돌려준다.
export function dressIce(ch, kind = '') {
  const saved = [];
  const shape = ICE_SHAPES[kind];
  ch.model.visible = !shape;
  let block, shard = iceBodyMaterial;
  if (shape) {
    block = new THREE.Group();
    const inner = new THREE.Group();                         // 덩어리가 늘어나는 비율(0.85, 1.15)을 되돌린다
    inner.scale.set(1 / 0.85, 1 / 1.15, 1 / 0.85);
    inner.position.y = -0.75 / 1.15;
    shape.build(inner);
    block.add(inner);
    shard = shape.shard;
  } else {
    const body = kind === 'crystal' ? crystalBodyPaint : iceBodyMaterial;
    ch.group.traverse((m) => { if (m.isMesh) { saved.push([m, m.material]); m.material = body; } });
    block = new THREE.Mesh(iceBlockGeometry, kind === 'crystal' ? crystalPaint : iceBlockMaterial);
    if (kind === 'crystal') {
      for (const [x, y, z, w, h, lean] of [[-0.75, -0.25, 0.2, 0.42, 0.95, 0.5], [0.75, -0.2, 0.1, 0.46, 1.05, -0.5], [0.05, 0.85, 0, 0.4, 0.85, 0], [-0.45, 0.6, -0.2, 0.3, 0.65, 0.6], [0.5, 0.55, 0.3, 0.28, 0.6, -0.65]]) {
        put(block, gemShape, crystalPaint, w, h, w, x, y, z).rotation.z = lean;
      }
      shard = crystalBodyPaint;
    }
  }
  block.position.y = 0.75;
  ch.group.add(block);
  return { saved, block, shard };
}

export function createIce(scene, onShatter = () => {}) {
  const cases = [];

  // revivable: 팀전. ch.dead가 될 때까지 얼음인 채로 기다린다.
  function start(ch, revivable = false) {
    ch.model.rotation.x = 0;
    ch.model.rotation.z = 0;
    ch.model.position.y = 0;
    const { saved, block, shard } = dressIce(ch, ch.iceStyle);
    block.scale.setScalar(0.01);
    ch.frozen = true;
    ch.shattered = false;
    cases.push({ ch, saved, block, shard, t: 0, shards: [], revivable });
  }

  function shatter(c) {
    c.ch.shattered = true;
    const ground = c.ch.pos.y;
    for (let i = 0; i < 46; i++) {
      const mesh = new THREE.Mesh(shardGeometry, c.shard);
      const angle = Math.random() * Math.PI * 2;
      mesh.position.set(c.ch.pos.x + Math.cos(angle) * 0.3, ground + Math.random() * 1.5, c.ch.pos.z + Math.sin(angle) * 0.3);
      mesh.scale.setScalar(0.5 + Math.random() * 1.1);
      scene.add(mesh);
      c.shards.push({ mesh, size: mesh.scale.x, ground,
        vel: new THREE.Vector3(Math.cos(angle) * (1 + Math.random() * 3), 2 + Math.random() * 5, Math.sin(angle) * (1 + Math.random() * 3)) });
    }
    onShatter(c.ch);
  }

  function update(dt) {
    for (const c of cases) {
      c.t += dt;
      if (c.revivable) {
        if (!c.ch.dead) {
          const grow = Math.min(1, c.t / 0.25);
          c.block.scale.set(0.85 * grow, 1.15 * grow, 0.85 * grow);
          c.block.position.x = c.t > CONFIG.team.down * 0.7 ? Math.sin(c.t * 90) * 0.05 : 0;
          continue;
        }
        c.revivable = false;
        c.t = FREEZE;                                        // 시간이 다 되면 바로 깨진다
      }
      if (c.t < FREEZE) {
        const grow = Math.min(1, c.t / 0.25);
        const tremble = c.t > FREEZE - 0.3 ? Math.sin(c.t * 90) * 0.05 : 0;    // 깨지기 직전 떨림
        c.block.scale.set(0.85 * grow, 1.15 * grow, 0.85 * grow);
        c.block.position.x = tremble;
        continue;
      }
      if (!c.ch.shattered) shatter(c);
      for (const s of c.shards) {
        s.vel.y -= 18 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += dt * 7;
        s.mesh.rotation.z += dt * 5;
        if (s.mesh.position.y < s.ground + 0.08) { s.mesh.position.y = s.ground + 0.08; s.vel.multiplyScalar(0.5); s.vel.y = Math.abs(s.vel.y) * 0.5; }
        s.mesh.scale.setScalar(s.size * Math.min(1, Math.max(0, (TOTAL - c.t) / 0.5)));
        s.mesh.visible = c.t < TOTAL;
      }
    }
  }

  // 얼음 효과가 모두 끝났는지
  const done = (ch) => cases.some((c) => c.ch === ch && c.t >= TOTAL);

  function restore(c) {
    for (const [mesh, material] of c.saved) mesh.material = material;
    c.ch.group.remove(c.block);
    c.shards.forEach((s) => scene.remove(s.mesh));
    c.ch.frozen = c.ch.shattered = false;
    c.ch.group.visible = true;
    c.ch.model.visible = true;
  }

  function thaw(ch) {                                        // 구급키트로 녹이기
    const i = cases.findIndex((c) => c.ch === ch);
    if (i >= 0) restore(cases.splice(i, 1)[0]);
  }

  function reset() {
    cases.splice(0).forEach(restore);
  }

  return { start, update, done, thaw, reset };
}
