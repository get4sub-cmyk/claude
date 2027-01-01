// mapData를 메시와 충돌 상자(AABB)로 바꾼다.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { getTexture } from './textures.js';
import { FLOORS } from './mapData.js';

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const materials = new Map();

function solid(color, roughness = 0.8) {
  const key = `c:${color}:${roughness}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness }));
  return materials.get(key);
}

function textured(name, rx = 1, ry = 1) {
  const key = `t:${name}:${rx}:${ry}`;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({ map: getTexture(name, rx, ry), roughness: 0.85 }));
  }
  return materials.get(key);
}

function box(group, w, h, d, x, y, z, material) {
  const mesh = new THREE.Mesh(unitBox, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function collider(list, type, x, z, w, d, minY, maxY) {
  list.push({
    type,
    min: { x: x - w / 2, y: minY, z: z - d / 2 },
    max: { x: x + w / 2, y: maxY, z: z + d / 2 },
  });
}

function addSlab(floor, s) {
  const t = CONFIG.slabThickness;
  const tileSize = s.tex === 'wood' ? 4 : 3;
  const top = textured(s.tex, s.w / tileSize, s.d / tileSize);
  const side = solid(CONFIG.color.wallCap);
  // BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z
  const mesh = box(floor.group, s.w, t, s.d, s.x, floor.baseY - t / 2, s.z,
    [side, side, top, side, side, side]);
  mesh.castShadow = false;
  collider(floor.colliders, 'slab', s.x, s.z, s.w, s.d, floor.baseY - t, floor.baseY);
}

function addWall(floor, wall) {
  const t = CONFIG.wallThickness;
  const alongX = wall.z1 === wall.z2;
  const length = Math.abs(alongX ? wall.x2 - wall.x1 : wall.z2 - wall.z1) + t;
  const x = (wall.x1 + wall.x2) / 2;
  const z = (wall.z1 + wall.z2) / 2;
  const w = alongX ? length : t;
  const d = alongX ? t : length;
  const face = textured(wall.tex || 'wall', length / 3, 1);
  const cap = solid(CONFIG.color.wallCap);
  const faces = alongX
    ? [cap, cap, cap, cap, face, face]
    : [face, face, cap, cap, cap, cap];
  box(floor.group, w, wall.h, d, x, floor.baseY + wall.h / 2, z, faces);
  collider(floor.colliders, 'wall', x, z, w, d, floor.baseY, floor.baseY + CONFIG.floorHeight);
}

function addBoard(floor, b) {
  const y = floor.baseY + 1.9;
  box(floor.group, b.w + 0.3, 1.9, 0.08, b.x, y, b.z, solid(CONFIG.color.boardFrame));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(b.w, 1.65), textured(b.tex || 'board'));
  face.position.set(b.x, y, b.z + 0.06);
  floor.group.add(face);
}

// 원기둥·공 모양 소품
const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const unitBall = new THREE.SphereGeometry(0.5, 16, 12);

function shape(group, geometry, w, h, d, x, y, z, material) {
  const mesh = box(group, w, h, d, x, y, z, material);
  mesh.geometry = geometry;
  return mesh;
}

const BOOK_COLORS = [0xd9534f, 0xf0ad4e, 0x5cb85c, 0x337ab7, 0x8e6cc4];

function addClock(floor, c) {
  const y = floor.baseY + 2.5;
  const face = shape(floor.group, unitCyl, 0.9, 0.08, 0.9, c.x, y, c.z + 0.02, solid(0x333333));
  face.rotation.x = Math.PI / 2;
  const dial = shape(floor.group, unitCyl, 0.76, 0.02, 0.76, c.x, y, c.z + 0.07, solid(0xffffff));
  dial.rotation.x = Math.PI / 2;
  box(floor.group, 0.05, 0.28, 0.02, c.x, y + 0.12, c.z + 0.09, solid(0x222222));
  box(floor.group, 0.2, 0.05, 0.02, c.x + 0.09, y, c.z + 0.09, solid(0x222222));
}

// 게시판과 학생 작품
function addNotice(floor, n) {
  const y = floor.baseY + 1.9;
  box(floor.group, 2.6, 1.5, 0.08, n.x, y, n.z, solid(0xb98a55));
  BOOK_COLORS.forEach((color, i) => {
    box(floor.group, 0.6, 0.5, 0.02, n.x - 0.8 + (i % 3) * 0.8, y + 0.32 - Math.floor(i / 3) * 0.64,
      n.z + 0.06, solid(color));
  });
}

// 물건 위치마다 고정된 난수: 새로고침해도 같은 자리에 같은 짐이 놓인다.
function randomAt(p) {
  let seed = Math.abs(Math.round(p.x * 73 + p.z * 151)) + 7;
  for (let i = 0; i < 3; i++) seed = (seed * 16807) % 2147483647;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const BAG_COLORS = [0x2f3b52, 0xc94f7c, 0x3f7f5f, 0x8b5a9f, 0x333333, 0xd9782d];
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

function bag(group, x, y, z, color) {
  box(group, 0.28, 0.42, 0.34, x, y, z, solid(color));
  box(group, 0.32, 0.16, 0.26, x, y - 0.1, z, solid(0xdddddd));
  box(group, 0.08, 0.14, 0.1, x, y + 0.27, z, solid(color));
}

function shoes(group, x, y, z, color) {
  for (const dx of [-0.11, 0.11]) {
    box(group, 0.15, 0.09, 0.3, x + dx, y + 0.045, z, solid(color));
    box(group, 0.15, 0.06, 0.1, x + dx, y + 0.11, z - 0.08, solid(color));
  }
}

function addRug(floor, r) {
  const rug = shape(floor.group, unitCyl, r.r * 2, 0.02, r.r * 2, r.x, floor.baseY + 0.011, r.z, solid(r.color, 1));
  rug.castShadow = false;
}

// 다리 4개
function legs(group, x, z, w, d, baseY, height, material) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(group, 0.08, height, 0.08,
        x + sx * (w / 2 - 0.08), baseY + height / 2, z + sz * (d / 2 - 0.08), material);
    }
  }
}

const propBuilders = {
  desk(group, p, y, { w, d, h }) {
    box(group, w, 0.1, d, p.x, y + h - 0.05, p.z, solid(CONFIG.color.deskTop, 0.6));
    const n = Math.abs(Math.round(p.x * 2 + p.z));               // 책상마다 다른 물건
    if (n % 3 !== 0) box(group, 0.45, 0.08, 0.32, p.x - 0.25, y + h + 0.04, p.z, solid(BOOK_COLORS[n % 5]));
    if (n % 2 === 0) box(group, 0.4, 0.07, 0.09, p.x + 0.3, y + h + 0.035, p.z + 0.15, solid(0xf2d64b));
    legs(group, p.x, p.z, w, d, y, h - 0.1, solid(CONFIG.color.metal, 0.4));
    const rand = randomAt(p);
    const roll = rand();
    if (roll < 0.35) bag(group, p.x + w / 2 + 0.12, y + 0.45, p.z, pick(rand, BAG_COLORS));        // 옆에 건 가방
    else if (roll < 0.5) bag(group, p.x - w / 2 - 0.2, y + 0.21, p.z + 0.2, pick(rand, BAG_COLORS));  // 바닥 가방
    const item = rand();
    if (item < 0.18) {                                                             // 갑 휴지
      box(group, 0.34, 0.14, 0.2, p.x + 0.3, y + h + 0.07, p.z - 0.2, solid(0x9fd3e8));
      box(group, 0.12, 0.12, 0.04, p.x + 0.3, y + h + 0.18, p.z - 0.2, solid(0xffffff));
    } else if (item < 0.3) {                                                       // 두루마리 휴지
      shape(group, unitCyl, 0.22, 0.2, 0.22, p.x + 0.35, y + h + 0.1, p.z - 0.2, solid(0xffffff));
    } else if (item < 0.55) {                                                      // 물통
      shape(group, unitCyl, 0.13, 0.34, 0.13, p.x + 0.45, y + h + 0.17, p.z - 0.25, solid(pick(rand, BOOK_COLORS), 0.3));
    }
  },
  chair(group, p, y, { w, d, h }) {
    const seat = solid(CONFIG.color.chair, 0.5);
    box(group, w, 0.08, d, p.x, y + h - 0.04, p.z, seat);
    const back = p.flip ? -1 : 1;
    box(group, w, 0.4, 0.06, p.x, y + h + 0.2, p.z + back * (d / 2 - 0.03), seat);   // 등받이(충돌 없음)
    const rand = randomAt(p);
    if (rand() < 0.28) {                                                          // 걸쳐 둔 겉옷
      const coat = solid(pick(rand, BAG_COLORS), 1);
      box(group, w + 0.08, 0.34, 0.14, p.x, y + h + 0.27, p.z + back * (d / 2 - 0.02), coat);
      for (const side of [-1, 1]) {
        box(group, 0.12, 0.42, 0.1, p.x + side * (w / 2 + 0.05), y + h + 0.1, p.z + back * (d / 2), coat);
      }
    }
    if (rand() < 0.3) shoes(group, p.x, y, p.z + back * 0.15, pick(rand, [0xffffff, 0x4a90d9, 0xe86a92]));
    legs(group, p.x, p.z, w, d, y, h - 0.08, solid(CONFIG.color.metal, 0.4));
  },
  teacher(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(CONFIG.color.teacher, 0.7));
    // 지구본과 출석부
    shape(group, unitCyl, 0.3, 0.06, 0.3, p.x + 0.75, y + h + 0.03, p.z, solid(0x444444));
    shape(group, unitBall, 0.5, 0.5, 0.5, p.x + 0.75, y + h + 0.31, p.z, solid(0x3f86d6, 0.4));
    box(group, 0.5, 0.06, 0.65, p.x - 0.6, y + h + 0.03, p.z, solid(0x2f4858));
  },
  locker(group, p, y, { w, d, h }) {
    const body = solid(CONFIG.color.locker, 0.45);
    for (let i = 0; i < 4; i++) {
      const dz = -d / 2 + (d / 4) * (i + 0.5);
      box(group, w, h, d / 4 - 0.05, p.x, y + h / 2, p.z + dz, body);
    }
  },
  bookshelf(group, p, y, { w, d, h }) {
    const wood = solid(0x9b6b43, 0.7);
    box(group, w * 0.7, h, d, p.x, y + h / 2, p.z, wood);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 8; i++) {
        box(group, w, 0.36 + (i % 3) * 0.04, 0.2, p.x, y + 0.3 + row * 0.55, p.z - d / 2 + 0.2 + i * 0.28,
          solid(BOOK_COLORS[(i + row) % 5]));
      }
    }
    box(group, w, 0.1, d, p.x, y + h, p.z, wood);
  },
  cleaning(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0x9aa7b0, 0.4));
    box(group, 0.03, h - 0.2, 0.02, p.x, y + h / 2, p.z + d / 2 + 0.01, solid(0x555f66));
    // 빗자루
    shape(group, unitCyl, 0.07, 1.4, 0.07, p.x + w / 2 + 0.15, y + 0.9, p.z, solid(0xc9a26b));
    box(group, 0.3, 0.35, 0.15, p.x + w / 2 + 0.15, y + 0.18, p.z, solid(0xd9b44a));
  },
  bins(group, p, y, { h }) {
    [0x337ab7, 0x5cb85c, 0xf0ad4e].forEach((color, i) => {
      const x = p.x + (i - 1) * 0.65;
      box(group, 0.55, h - 0.1, 0.55, x, y + (h - 0.1) / 2, p.z, solid(color, 0.5));
      box(group, 0.6, 0.1, 0.6, x, y + h - 0.05, p.z, solid(0x444444));
    });
  },
  plant(group, p, y) {
    shape(group, unitCyl, 0.55, 0.5, 0.55, p.x, y + 0.25, p.z, solid(0xc0643c));
    const leaf = solid(0x3f9b52, 0.9);
    shape(group, unitBall, 0.75, 0.7, 0.75, p.x, y + 0.8, p.z, leaf);
    shape(group, unitBall, 0.5, 0.55, 0.5, p.x + 0.15, y + 1.2, p.z, leaf);
  },
  water(group, p, y, { w, d, h }) {
    box(group, w, h - 0.4, d, p.x, y + (h - 0.4) / 2, p.z, solid(0xe8eef2, 0.4));
    shape(group, unitCyl, 0.55, 0.6, 0.55, p.x, y + h - 0.1, p.z, solid(0x6ec6f0, 0.2));
  },
  bench(group, p, y, { w, d, h }) {
    box(group, w, 0.12, d, p.x, y + h - 0.06, p.z, solid(0xb5793f, 0.7));
    legs(group, p.x, p.z, w, d, y, h - 0.12, solid(CONFIG.color.metal, 0.4));
  },
  extinguisher(group, p, y) {
    shape(group, unitCyl, 0.35, 0.65, 0.35, p.x, y + 0.33, p.z, solid(0xd62d2d, 0.35));
    box(group, 0.2, 0.15, 0.1, p.x, y + 0.72, p.z, solid(0x222222));
  },
  shoeRack(group, p, y, { w, d, h }) {
    const wood = solid(0xb08968, 0.8);
    for (const dy of [0.04, 0.42, h]) box(group, w, 0.05, d, p.x, y + dy, p.z, wood);
    for (const sx of [-1, 1]) box(group, 0.06, h, d, p.x + sx * w / 2, y + h / 2, p.z, wood);
    const rand = randomAt(p);
    for (const dy of [0.07, 0.45, h + 0.03]) {
      for (let i = 0; i < 6; i++) {
        if (rand() < 0.75) shoes(group, p.x - w / 2 + 0.28 + i * 0.49, y + dy, p.z,
          pick(rand, [0xffffff, 0x222222, 0x4a90d9, 0xe86a92, 0xd9534f]));
      }
    }
  },
  coatRack(group, p, y, { h }) {
    const metal = solid(CONFIG.color.metal, 0.4);
    shape(group, unitCyl, 0.6, 0.08, 0.6, p.x, y + 0.04, p.z, metal);
    shape(group, unitCyl, 0.1, h, 0.1, p.x, y + h / 2, p.z, metal);
    box(group, 0.8, 0.06, 0.06, p.x, y + h - 0.1, p.z, metal);
    box(group, 0.06, 0.06, 0.8, p.x, y + h - 0.1, p.z, metal);
    const rand = randomAt(p);
    for (const [dx, dz] of [[-0.3, 0], [0.3, 0], [0, 0.3]]) {
      box(group, dx ? 0.18 : 0.5, 0.8, dx ? 0.5 : 0.18, p.x + dx, y + h - 0.55, p.z + dz, solid(pick(rand, BAG_COLORS), 1));
    }
    bag(group, p.x + 0.5, y + 0.21, p.z + 0.4, pick(rand, BAG_COLORS));
  },
  umbrellas(group, p, y, { w, d }) {
    box(group, w, 0.4, d, p.x, y + 0.2, p.z, solid(0x666f77, 0.5));
    [0xd9534f, 0x337ab7, 0xf2d64b].forEach((color, i) => {
      shape(group, unitCyl, 0.14, 0.75, 0.14, p.x - 0.14 + i * 0.14, y + 0.65, p.z + (i % 2) * 0.12 - 0.06, solid(color, 0.5));
      box(group, 0.05, 0.16, 0.05, p.x - 0.14 + i * 0.14, y + 1.1, p.z + (i % 2) * 0.12 - 0.06, solid(0x333333));
    });
  },
  easel(group, p, y, { h }) {
    const wood = solid(0x9b6b43, 0.8);
    for (const dx of [-0.35, 0.35]) box(group, 0.08, h, 0.08, p.x + dx, y + h / 2, p.z, wood);
    box(group, 0.08, h, 0.08, p.x, y + h / 2, p.z - 0.25, wood);
    box(group, 0.9, 0.75, 0.05, p.x, y + 1.05, p.z + 0.07, solid(0xfffdf5));
    const rand = randomAt(p);
    for (let i = 0; i < 4; i++) {
      box(group, 0.2 + rand() * 0.2, 0.15 + rand() * 0.15, 0.02,
        p.x - 0.25 + rand() * 0.5, y + 0.85 + rand() * 0.4, p.z + 0.11, solid(pick(rand, BOOK_COLORS)));
    }
  },
  cushion(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0xf2c14e, 1));
    box(group, w * 0.6, 0.04, d * 0.6, p.x, y + h + 0.02, p.z, solid(0xfff1c9, 1));
  },
};

// 계단: 보이는 것은 계단, 충돌은 매끈한 경사면
function addRamp(floor, r) {
  const steps = 18;
  const depth = r.d / steps;
  for (let i = 0; i < steps; i++) {
    const top = r.fromY + ((r.toY - r.fromY) * (i + 1)) / steps;
    box(floor.group, r.w - CONFIG.wallThickness, 0.3, depth, r.x, floor.baseY + top - 0.15,
      r.z + r.d / 2 - depth * (i + 0.5), solid(i % 2 ? 0xb9bfc4 : 0xa7adb3, 0.9));
  }
  floor.colliders.push({
    type: 'ramp', fromY: floor.baseY + r.fromY, toY: floor.baseY + r.toY,
    min: { x: r.x - r.w / 2, y: floor.baseY + r.fromY, z: r.z - r.d / 2 },
    max: { x: r.x + r.w / 2, y: floor.baseY + r.toY, z: r.z + r.d / 2 },
  });
}

function addProp(floor, p) {
  const size = CONFIG.prop[p.type];
  propBuilders[p.type](floor.group, p, floor.baseY, size);
  collider(floor.colliders, p.type, p.x, p.z, size.w, size.d, floor.baseY, floor.baseY + size.h);
}

export function buildMap(scene) {
  return FLOORS.map((data) => {
    const floor = { number: data.floor, baseY: data.baseY, group: new THREE.Group(), colliders: [] };
    data.slabs.forEach((s) => addSlab(floor, s));
    (data.ramps || []).forEach((r) => addRamp(floor, r));
    data.walls.forEach((w) => addWall(floor, w));
    data.rugs.forEach((r) => addRug(floor, r));
    data.boards.forEach((b) => addBoard(floor, b));
    data.clocks.forEach((c) => addClock(floor, c));
    data.notices.forEach((n) => addNotice(floor, n));
    data.props.forEach((p) => addProp(floor, p));
    scene.add(floor.group);
    return floor;
  });
}

// F1 디버그용 충돌 상자 표시
export function createColliderHelpers(floors) {
  const group = new THREE.Group();
  group.visible = false;
  for (const floor of floors) {
    for (const c of floor.colliders) {
      const b = new THREE.Box3(
        new THREE.Vector3(c.min.x, c.min.y, c.min.z),
        new THREE.Vector3(c.max.x, c.max.y, c.max.z),
      );
      group.add(new THREE.Box3Helper(b, c.type === 'wall' ? 0xff3355 : 0x22ff88));
    }
  }
  return group;
}
