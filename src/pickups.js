// 교실에 놓이는 게임 아이템: 생기기, 줍기, 쓰기, 바닥 함정. 계산은 방장(또는 혼자 연습)만 한다.
import * as THREE from 'three';
import { CONFIG } from './config.js';

export const POWERS = {
  banana: { icon: '🍌', name: '바나나', tip: '발밑에 놓기(3번) · 밟으면 미끄러짐', color: '#ffe35a' },
  heal:   { icon: '❤️', name: '회복약', tip: '체력 40 회복', color: '#ff9aa8' },
  shield: { icon: '🛡️', name: '무적', tip: '3초 동안 무적', color: '#9fe3ff' },
  range:  { icon: '🎯', name: '멀리 던지기', tip: '30초 동안 사거리 +50%', color: '#c7a6ff' },
  speed:  { icon: '⚡', name: '번개', tip: '10초 동안 빨라짐', color: '#ffb347' },
  glue:   { icon: '🍯', name: '끈적이', tip: '밟으면 5초간 이동·공격 90% 느려짐', color: '#b8e986' },
  wall:   { icon: '🧊', name: '빙벽', tip: '앞에 세우기 · 눈덩이 5번 맞으면 깨짐', color: '#bfe4ff' },
  ice:    { icon: '⛸️', name: '빙판', tip: '발밑에 놓기 · 밟으면 체력 -40', color: '#8fe0ff' },
  power:  { icon: '💥', name: '강화 눈덩이', tip: '다음 3발의 피해 2배', color: '#ff7a59' },
  kit:    { icon: '⛑️', name: '구급키트', tip: '얼음이 된 우리 팀을 10초 안에 가까이서 살리기', color: '#ff6b6b' },
  silverkey: { icon: '🗝️', name: '은 열쇠', tip: '1층 출입문의 은 자물쇠 앞에서 쓰기', color: '#cfd8e3' },
  goldkey:   { icon: '🔑', name: '금 열쇠', tip: '1층 출입문의 금 자물쇠 앞에서 쓰기', color: '#ffd23f' },
};
export const KEYS = ['silverkey', 'goldkey'];
const isKey = (kind) => KEYS.includes(kind);
const KINDS = Object.keys(POWERS).filter((k) => k !== 'kit' && !k.endsWith('key'));
const TEAM_KINDS = [...KINDS, 'kit', 'kit'];               // 팀전에서만, 다른 아이템보다 두 배 자주

// 구급키트로 지금 살릴 수 있는 우리 팀
export const revivable = (ch, others) => others.filter((o) => o !== ch && o.team === ch.team && o.frozen && !o.dead && o.hp <= 0 &&
  Math.abs(o.pos.y - ch.pos.y) < 1.2 && Math.hypot(o.pos.x - ch.pos.x, o.pos.z - ch.pos.z) < CONFIG.team.reviveReach);

export const newEffects = () => ({ shield: 0, range: 0, speed: 0, slow: 0 });

// 사방이 넓은 바닥(교실)만 고른다. 복도(폭 6m)와 계단 통로(폭 4m)는 빠진다.
// 양 끝 계단실(x ±20 바깥)도 넓지만 교실이 아니라서 뺀다.
export function roomSpots(floors, walkable) {
  return floors.map((floor) => {
    const rooms = floor.colliders.filter((c) => c.type === 'slab' && c.max.x - c.min.x >= 8 && c.max.z - c.min.z >= 12 &&
      c.min.x >= -20 && c.max.x <= 20);
    const things = floor.colliders.filter((c) => c.type !== 'slab' && c.type !== 'ramp');
    const clear = (p) => !things.some((c) => c.max.y > p.y + 0.05 && c.min.y < p.y + 1.4 &&      // 낮은 방석 위도 뺀다
      p.x + 0.5 > c.min.x && p.x - 0.5 < c.max.x && p.z + 0.5 > c.min.z && p.z - 0.5 < c.max.z);
    return walkable.filter((p) => Math.abs(p.y - floor.baseY) < 0.1 && clear(p) &&
      rooms.some((r) => p.x > r.min.x + 0.7 && p.x < r.max.x - 0.7 && p.z > r.min.z + 0.7 && p.z < r.max.z - 0.7));
  });
}

// 층마다 한가운데에서 가장 가까운 빈자리(사물이 있으면 바로 옆). 팀전 고정 구급키트 자리.
export function centerSpots(floors, walkable) {
  return floors.map((floor) => {
    const slabs = floor.colliders.filter((c) => c.type === 'slab');
    const mid = (axis) => (Math.min(...slabs.map((c) => c.min[axis])) + Math.max(...slabs.map((c) => c.max[axis]))) / 2;
    const x = mid('x'), z = mid('z');
    const things = floor.colliders.filter((c) => c.type !== 'slab' && c.type !== 'ramp');
    const far = (p) => Math.hypot(p.x - x, p.z - z);
    return walkable.filter((p) => Math.abs(p.y - floor.baseY) < 0.1 && !things.some((c) => c.max.y > p.y + 0.05 && c.min.y < p.y + 1.4 &&
      p.x + 0.5 > c.min.x && p.x - 0.5 < c.max.x && p.z + 0.5 > c.min.z && p.z - 0.5 < c.max.z)).sort((a, b) => far(a) - far(b))[0];
  }).filter(Boolean);
}

function badge(kind) {                                      // 큰 그림과 이름표
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 320;
  const g = canvas.getContext('2d');
  const glow = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 256, 256);
  g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2);
  g.fillStyle = POWERS[kind].color; g.fill();
  g.lineWidth = 14; g.strokeStyle = '#17324d'; g.stroke();
  g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2);
  g.fillStyle = '#fff'; g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#222';
  g.font = '124px sans-serif';
  g.fillText(POWERS[kind].icon, 128, 138);
  g.font = 'bold 38px sans-serif';
  const w = g.measureText(POWERS[kind].name).width + 30;
  g.fillStyle = '#17324d';
  g.fillRect(128 - w / 2, 258, w, 56);
  g.fillStyle = '#fff';
  g.fillText(POWERS[kind].name, 128, 288);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map });
}

const halo = new THREE.RingGeometry(0.45, 0.68, 32);         // 바닥의 빛나는 고리
const haloMaterials = {};

const peel = new THREE.ConeGeometry(0.11, 0.55, 8);
const yellow = new THREE.MeshStandardMaterial({ color: 0xffd735, roughness: 0.5 });
const puddle = new THREE.CircleGeometry(0.75, 20);
const sticky = new THREE.MeshBasicMaterial({ color: 0xc98a12, transparent: true, opacity: 0.75, depthWrite: false });

function trapModel(kind) {
  const group = new THREE.Group();
  if (kind === 'banana') {
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(peel, yellow);
      const a = (i / 3) * Math.PI * 2;
      leaf.position.set(Math.sin(a) * 0.22, 0.07, Math.cos(a) * 0.22);
      leaf.rotation.set(Math.PI / 2, 0, -a, 'YXZ');
      leaf.rotation.y = a;
      group.add(leaf);
    }
    const heart = new THREE.Mesh(peel, yellow);
    heart.scale.set(1.1, 0.6, 1.1);
    heart.position.y = 0.17;
    group.add(heart);
  } else {
    for (const [x, z, s] of [[0, 0, 1], [0.45, 0.25, 0.55], [-0.4, -0.35, 0.45]]) {
      const blob = new THREE.Mesh(puddle, sticky);
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(x, 0.035 + s * 0.004, z);
      blob.scale.setScalar(s);
      group.add(blob);
    }
  }
  return group;
}

const slickTop = new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.8, depthWrite: false });
const crack = new THREE.MeshBasicMaterial({ color: 0xffffff });
const sliver = new THREE.BoxGeometry(1, 0.012, 0.05);

function iceModel() {                                       // 금이 간 얼음판
  const group = new THREE.Group();
  const sheet = new THREE.Mesh(puddle, slickTop);
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.04;
  group.add(sheet);
  for (const [x, z, turn, long] of [[-0.15, 0.1, 0.5, 0.8], [0.2, -0.2, -0.8, 0.55], [0.1, 0.3, 1.7, 0.4]]) {
    const line = new THREE.Mesh(sliver, crack);
    line.position.set(x, 0.05, z);
    line.rotation.y = turn;
    line.scale.x = long;
    group.add(line);
  }
  return group;
}

const block = new THREE.BoxGeometry(1, 1, 1);
const packedSnow = new THREE.MeshStandardMaterial({ color: 0xb4e2ff, roughness: 0.25, emissive: 0x23506e, emissiveIntensity: 0.25 });

// axis: 벽이 길게 뻗는 쪽('x' 또는 'z')
const wallSize = (axis) => {
  const { wallLong, wallThick } = CONFIG.pickup;
  return axis === 'x' ? [wallLong, wallThick] : [wallThick, wallLong];
};
function wallModel(axis) {
  const group = new THREE.Group();
  const [w, d] = wallSize(axis);
  const high = CONFIG.pickup.wallHigh;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4; i++) {
      const brick = new THREE.Mesh(block, packedSnow);
      const along = (i - 1.5) * (CONFIG.pickup.wallLong / 4);
      brick.scale.set(axis === 'x' ? CONFIG.pickup.wallLong / 4 - 0.04 : w, high / 3 - 0.04, axis === 'x' ? d : CONFIG.pickup.wallLong / 4 - 0.04);
      brick.position.set(axis === 'x' ? along : 0, (row + 0.5) * (high / 3), axis === 'x' ? 0 : along);
      brick.castShadow = true;
      group.add(brick);
    }
  }
  return group;
}

// solids: 몸과 눈덩이를 막는 상자 목록(빙벽이 여기에 들어갔다 나온다)
export function createPickups(scene, spots, solids, centers = []) {
  const cfg = CONFIG.pickup;
  const badges = {};
  const boxes = [];                                          // 바닥에 놓인 아이템
  const traps = [];
  let clock = 0, nextId = 1, age = 0, kinds = KINDS;
  let dropIn = 0;                                            // 고정 구급키트까지 남은 시간(0이면 없음)

  function addBox(id, kind, x, y, z) {
    const mesh = new THREE.Sprite(badges[kind] || (badges[kind] = badge(kind)));
    mesh.scale.set(1.4, 1.75, 1);
    mesh.position.set(x, y + 1.25, z);
    const ring = new THREE.Mesh(halo, haloMaterials[kind] || (haloMaterials[kind] =
      new THREE.MeshBasicMaterial({ color: POWERS[kind].color, transparent: true, opacity: 0.9, depthWrite: false })));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.05, z);
    scene.add(mesh, ring);
    boxes.push({ id, kind, x, y, z, mesh, ring });
  }
  function addTrap(id, kind, x, y, z, extra) {             // extra: 함정은 놓은 사람, 방벽은 뻗는 쪽
    const wall = kind === 'wall';
    const mesh = wall ? wallModel(extra) : kind === 'ice' ? iceModel() : trapModel(kind);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const trap = { id, kind, x, y, z, mesh, owner: wall ? null : extra, axis: wall ? extra : '', hits: 0 };
    if (wall) {
      const [w, d] = wallSize(extra);
      trap.solid = { type: 'snow', hits: 0, min: new THREE.Vector3(x - w / 2, y, z - d / 2), max: new THREE.Vector3(x + w / 2, y + cfg.wallHigh, z + d / 2) };
      solids.push(trap.solid);
    }
    traps.push(trap);
  }
  function removeAt(list, i) {
    const { mesh, ring, solid } = list[i];
    scene.remove(mesh);
    if (ring) scene.remove(ring);
    if (solid) solids.splice(solids.indexOf(solid), 1);
    list.splice(i, 1);
  }

  // 바라보는 쪽에 방벽을 세울 자리. 사람과 겹치거나 진짜 벽 너머면 null.
  function wallSpot(ch, ground, others) {
    const dx = Math.sin(ch.facing), dz = Math.cos(ch.facing);
    const alongX = Math.abs(dz) >= Math.abs(dx);            // 앞(z)을 보면 좌우(x)로 긴 벽
    const x = ch.pos.x + (alongX ? 0 : Math.sign(dx) * cfg.wallGap);
    const z = ch.pos.z + (alongX ? Math.sign(dz) * cfg.wallGap : 0);
    const axis = alongX ? 'x' : 'z';
    const [w, d] = wallSize(axis);
    const r = CONFIG.character.radius;
    const body = others.some((o) => o.hp > 0 && Math.abs(o.pos.y - ground) < 1.5 &&
      Math.abs(o.pos.x - x) < w / 2 + r && Math.abs(o.pos.z - z) < d / 2 + r);
    const behind = solids.some((c) => c.type === 'wall' && c.min.y < ground + 1 && c.max.y > ground + 0.5 &&
      Math.max(ch.pos.x, x) > c.min.x && Math.min(ch.pos.x, x) < c.max.x && Math.max(ch.pos.z, z) > c.min.z && Math.min(ch.pos.z, z) < c.max.z);
    const built = traps.some((t) => t.solid && Math.abs(t.y - ground) < 1 && Math.hypot(t.x - x, t.z - z) < cfg.trapGap);
    return body || behind || built ? null : { x, z, axis };
  }

  // 층마다 교실 안 빈자리 한 곳에 하나씩
  function spawn() {
    spots.forEach((list) => {
      if (!list.length || boxes.filter((b) => !b.fixed && Math.abs(b.y - list[0].y) < 1).length >= cfg.most) return;
      let p;
      for (let tries = 0; tries < 20; tries++) {
        p = list[Math.floor(Math.random() * list.length)];
        if (!boxes.some((b) => Math.abs(b.y - p.y) < 1 && Math.hypot(b.x - p.x, b.z - p.z) < 2)) break;
      }
      addBox(nextId++, kinds[Math.floor(Math.random() * kinds.length)], p.x, p.y, p.z);
    });
  }

  let off = false;                                          // 아이템이 없는 모드
  function reset(team = false, none = false) {
    off = none;
    kinds = team ? TEAM_KINDS : KINDS;
    dropIn = team && !none ? CONFIG.team.kitDrop : 0;
    while (boxes.length) removeAt(boxes, 0);
    while (traps.length) removeAt(traps, 0);
    clock = 0;
  }

  const near = (ch, o, reach) => Math.hypot(ch.pos.x - o.x, ch.pos.z - o.z) < reach && Math.abs(ch.pos.y - o.y) < 0.8;

  // fighters: { ch, items }, dt: 실제 시간(초). onEvent(kind, fighter)
  function update(dt, fighters, onEvent) {
    clock -= dt;
    if (clock <= 0) { if (!off) spawn(); clock += cfg.every; }
    if (dropIn > 0 && (dropIn -= dt) <= 0) {                // 층마다 동시에, 한 번만
      for (const p of centers) { addBox(nextId++, 'kit', p.x, p.y, p.z); boxes[boxes.length - 1].fixed = true; }
    }
    for (const f of fighters) {
      const { ch } = f;
      for (const key of Object.keys(ch.fx)) ch.fx[key] = Math.max(0, ch.fx[key] - dt);
      if (ch.hp <= 0) continue;
      if (f.items.length < cfg.hold) {                      // 두 칸이 다 차면 써야 또 줍는다
        const i = boxes.findIndex((b) => near(ch, b, cfg.grab) && (!isKey(b.kind) || ch.team === 'red'));   // 열쇠는 레드팀만
        if (i >= 0) {
          if (!f.items.length) f.itemAge = 0;
          f.items.push(boxes[i].kind);
          f.stock[f.items.length - 1] = boxes[i].kind === 'banana' ? cfg.bananaUses : 1;
          removeAt(boxes, i);
          onEvent('pickup', f);
        }
      }
      const i = traps.findIndex((t) => t.kind !== 'wall' && t.owner !== f && !(ch.team && t.owner.ch.team === ch.team) && ch.grounded && near(ch, t, cfg.trapReach));
      if (i >= 0 && ch.fx.shield <= 0) {
        if (traps[i].kind === 'banana') {
          const speed = Math.hypot(ch.vel.x, ch.vel.z);
          const dir = speed > 0.5 ? { x: ch.vel.x / speed, z: ch.vel.z / speed } : { x: Math.sin(ch.facing), z: Math.cos(ch.facing) };
          ch.stun = cfg.slip;
          ch.vel.x = dir.x * 8;
          ch.vel.z = dir.z * 8;
          onEvent('slip', f);
        } else if (traps[i].kind === 'ice') {
          ch.hp = Math.max(0, ch.hp - cfg.ice);
          onEvent('ice', f);
        } else {
          ch.fx.slow = cfg.slow;
          onEvent('sticky', f);
        }
        removeAt(traps, i);
      }
    }
    for (let i = traps.length - 1; i >= 0; i--) {           // 빙벽은 눈덩이를 여러 번 맞으면 깨진다
      const t = traps[i];
      if (!t.solid) continue;
      t.hits = t.solid.hits;
      if (t.life !== undefined) t.life -= dt;                // 스킬 눈벽은 시간이 지나면 녹는다
      if (t.hits >= cfg.wallHits || t.life <= 0) removeAt(traps, i);
    }
  }

  // 탈출전의 열쇠는 정해진 자리에 하나만 놓인다
  function putKey(kind, p) {
    addBox(nextId++, kind, p.x, p.y, p.z);
    boxes[boxes.length - 1].fixed = true;
  }

  // 멸망전 탱커의 눈벽. 세울 자리가 없으면 false
  function buildWall(f, ground, others) {
    const spot = Number.isFinite(ground) && wallSpot(f.ch, ground, others);
    if (!spot) return false;
    addTrap(nextId++, 'wall', spot.x, ground, spot.z, spot.axis);
    const trap = traps[traps.length - 1];
    trap.life = CONFIG.doom.wallTime;
    trap.solid.giant = CONFIG.doom.wallGiant;
    return true;
  }

  // slot 번째 아이템을 쓴다. ground: 발밑 바닥 높이, others: 모든 캐릭터
  function use(f, ground, onEvent, others = [], slot = 0) {
    const { ch } = f, item = f.items[slot];
    if (!item || ch.hp <= 0 || ch.stun > 0) return;
    if (isKey(item)) {                                     // 자물쇠 앞이 아니면 그대로 들고 있는다
      if (!onEvent('unlock', f, item)) return;
    } else if (item === 'kit') {                           // 살릴 팀원이 없어도 아이템은 없어진다
      const far = (o) => Math.hypot(o.pos.x - ch.pos.x, o.pos.z - ch.pos.z);
      const friend = revivable(ch, others).sort((a, b) => far(a) - far(b))[0];
      onEvent(friend ? 'revive' : 'nokit', f, friend);
    } else if (item === 'heal') {
      if (ch.hp >= CONFIG.combat.maxHp) { onEvent('full', f); return; }      // 가득 차 있으면 아껴 둔다
      ch.hp = Math.min(CONFIG.combat.maxHp, ch.hp + cfg.heal);
    } else if (item === 'banana' || item === 'glue' || item === 'ice') {
      if (!Number.isFinite(ground)) return;
      if (traps.some((t) => !t.solid && Math.abs(t.y - ground) < 1 && Math.hypot(t.x - ch.pos.x, t.z - ch.pos.z) < cfg.trapGap)) { onEvent('notrap', f); return; }
      addTrap(nextId++, item, ch.pos.x, ground, ch.pos.z, f);
    } else if (item === 'wall') {
      const spot = Number.isFinite(ground) && wallSpot(ch, ground, others);
      if (!spot) { onEvent('nowall', f); return; }
      addTrap(nextId++, 'wall', spot.x, ground, spot.z, spot.axis);
    } else if (item === 'power') ch.power = cfg.power;
    else ch.fx[item] = cfg[item];
    const left = item === 'banana' ? (f.stock[slot] || cfg.bananaUses) - 1 : 0;
    if (left > 0) f.stock[slot] = left;                     // 바나나는 세 번 놓는다
    else { f.items.splice(slot, 1); f.stock.splice(slot, 1); }
    onEvent('use', f, item);
  }

  const round2 = (v) => Math.round(v * 100) / 100;
  const snapshot = () => ({
    b: boxes.map((b) => [b.id, b.kind, round2(b.x), b.y, round2(b.z)]),
    t: traps.map((t) => [t.id, t.kind, round2(t.x), round2(t.y), round2(t.z), t.axis, t.hits]),
  });
  // 학생 화면: 방장이 보낸 것과 똑같이 맞춘다.
  function apply(data) {
    for (const [list, rows, add] of [[boxes, data.b, addBox], [traps, data.t, addTrap]]) {
      const ids = new Set(rows.map((r) => r[0]));
      for (let i = list.length - 1; i >= 0; i--) if (!ids.has(list[i].id)) removeAt(list, i);
      const have = new Set(list.map((o) => o.id));
      for (const row of rows) if (!have.has(row[0])) add(...row);
    }
    for (const row of data.t) { const t = traps.find((o) => o.id === row[0]); if (t) t.hits = row[6] || 0; }
  }

  // 지금 층의 것만 보여 주고, 아이템은 둥실둥실 뜬다.
  function draw(level, dt) {
    age += dt;
    const levelOfY = (y) => Math.floor((y + 0.4) / CONFIG.floorHeight) + 1;
    for (const b of boxes) {
      b.mesh.visible = b.ring.visible = levelOfY(b.y) === level;
      b.mesh.position.y = b.y + 1.25 + Math.sin(age * 3 + b.id) * 0.14;
      b.ring.scale.setScalar(1 + Math.sin(age * 5 + b.id) * 0.15);
    }
    for (const t of traps) {
      t.mesh.visible = levelOfY(t.y) === level;
      if (t.kind !== 'wall') continue;                      // 맞은 만큼 위쪽 얼음 벽돌이 떨어져 나간다
      const bricks = t.mesh.children;
      bricks.forEach((brick, i) => { brick.visible = i < bricks.length - t.hits * 2; });
    }
  }

  return { buildWall, boxes, traps, putKey, reset, update, use, snapshot, apply, draw };
}
