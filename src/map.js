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
  const face = textured('wall', length / 3, 1);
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
  const face = new THREE.Mesh(new THREE.PlaneGeometry(b.w, 1.65), textured('board'));
  face.position.set(b.x, y, b.z + 0.06);
  floor.group.add(face);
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
    legs(group, p.x, p.z, w, d, y, h - 0.1, solid(CONFIG.color.metal, 0.4));
  },
  chair(group, p, y, { w, d, h }) {
    const seat = solid(CONFIG.color.chair, 0.5);
    box(group, w, 0.08, d, p.x, y + h - 0.04, p.z, seat);
    box(group, w, 0.4, 0.06, p.x, y + h + 0.2, p.z + d / 2 - 0.03, seat);   // 등받이(충돌 없음)
    legs(group, p.x, p.z, w, d, y, h - 0.08, solid(CONFIG.color.metal, 0.4));
  },
  teacher(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(CONFIG.color.teacher, 0.7));
  },
  locker(group, p, y, { w, d, h }) {
    const body = solid(CONFIG.color.locker, 0.45);
    for (let i = 0; i < 4; i++) {
      const dz = -d / 2 + (d / 4) * (i + 0.5);
      box(group, w, h, d / 4 - 0.05, p.x, y + h / 2, p.z + dz, body);
    }
  },
};

function addProp(floor, p) {
  const size = CONFIG.prop[p.type];
  propBuilders[p.type](floor.group, p, floor.baseY, size);
  collider(floor.colliders, p.type, p.x, p.z, size.w, size.d, floor.baseY, floor.baseY + size.h);
}

export function buildMap(scene) {
  return FLOORS.map((data) => {
    const floor = { number: data.floor, baseY: data.baseY, group: new THREE.Group(), colliders: [] };
    data.slabs.forEach((s) => addSlab(floor, s));
    data.walls.forEach((w) => addWall(floor, w));
    data.boards.forEach((b) => addBoard(floor, b));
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
