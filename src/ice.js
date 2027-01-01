// 체력이 0이 되면 얼음이 되었다가 깨져 사라지는 효과
import * as THREE from 'three';
import { CONFIG } from './config.js';

const iceBlockMaterial = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2, emissive: 0x3a6a8a, emissiveIntensity: 0.35, flatShading: true, depthWrite: false });
const iceBodyMaterial = new THREE.MeshStandardMaterial({ color: 0xa9dcf5, roughness: 0.15, metalness: 0.25, emissive: 0x2a5a80, emissiveIntensity: 0.4 });
const iceBlockGeometry = new THREE.IcosahedronGeometry(0.9, 0);
const shardGeometry = new THREE.TetrahedronGeometry(0.2);
const FREEZE = 1.0, TOTAL = 2.1;

export function createIce(scene, onShatter = () => {}) {
  const cases = [];

  // revivable: 팀전. ch.dead가 될 때까지 얼음인 채로 기다린다.
  function start(ch, revivable = false) {
    const saved = [];
    ch.model.rotation.x = 0;
    ch.model.rotation.z = 0;
    ch.model.position.y = 0;
    ch.model.visible = true;
    ch.group.traverse((m) => { if (m.isMesh) { saved.push([m, m.material]); m.material = iceBodyMaterial; } });
    const block = new THREE.Mesh(iceBlockGeometry, iceBlockMaterial);
    block.position.y = 0.75;
    block.scale.setScalar(0.01);
    ch.group.add(block);
    ch.frozen = true;
    ch.shattered = false;
    cases.push({ ch, saved, block, t: 0, shards: [], revivable });
  }

  function shatter(c) {
    c.ch.shattered = true;
    const ground = c.ch.pos.y;
    for (let i = 0; i < 46; i++) {
      const mesh = new THREE.Mesh(shardGeometry, iceBodyMaterial);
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
