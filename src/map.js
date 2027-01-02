// mapData를 메시와 충돌 상자(AABB)로 바꾼다.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { getTexture } from './textures.js';
import { FLOORS } from './mapData.js';
import { mergeParts } from './merge.js';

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
  // 같은 줄의 벽과 이어지는 끝은 늘이지 않는다. 겹친 면은 화면에서 깜빡인다.
  const joined = (px, pz) => floor.walls.some((o) => o !== wall && (o.z1 === o.z2) === alongX &&
    ((o.x1 === px && o.z1 === pz) || (o.x2 === px && o.z2 === pz)));
  const reach = alongX ? t / 2 : t / 2 - 0.02;        // 세로 벽 끝은 가로 벽 면보다 안쪽
  const startExt = joined(wall.x1, wall.z1) ? 0 : reach;
  const endExt = joined(wall.x2, wall.z2) ? 0 : reach;
  const length = Math.abs(alongX ? wall.x2 - wall.x1 : wall.z2 - wall.z1) + startExt + endExt;
  const shift = (endExt - startExt) / 2;
  let x = (wall.x1 + wall.x2) / 2;
  let z = (wall.z1 + wall.z2) / 2;
  if (alongX) x += shift; else z += shift;
  const w = alongX ? length : t;
  const d = alongX ? t : length;
  const face = textured(wall.tex || 'wall', length / 3, 1);
  const cap = solid(CONFIG.color.wallCap);
  const faces = alongX
    ? [cap, cap, cap, cap, face, face]
    : [face, face, cap, cap, cap, cap];
  // 모서리에서 가로 벽과 같은 평면이 생기지 않도록 세로 벽을 1cm 크게 그린다.
  const lift = alongX ? 0 : 0.01;
  box(floor.group, w + lift, wall.h + lift, d, x, floor.baseY + (wall.h + lift) / 2, z, faces);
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

// 건물 출입문: 유리 쌍여닫이문과 '출입문' 간판. 모양만 있고 충돌은 바깥벽이 맡는다.
let signFace = null, glassFace = null;
function addEntranceGlass(floor, { x, z, w }) {             // 비치는 유리는 합치기(bake) 뒤에 따로 붙인다
  glassFace ||= new THREE.MeshStandardMaterial({ color: 0xcfefff, transparent: true, opacity: 0.22, roughness: 0.15, depthWrite: false });
  for (const s of [-1, 1]) box(floor.group, w / 2 - 0.1, 1.5, 0.06, x + s * w / 4, floor.baseY + 1.35, z, glassFace).castShadow = false;
}
function addEntrance(floor, e) {
  const y = floor.baseY, { x, z, w } = e;
  const frame = solid(0x4a5a6a), panel = solid(0x2f6f8f), metal = solid(0xf2d265);
  for (const s of [-1, 0, 1]) box(floor.group, s ? 0.18 : 0.1, 2.15, 0.42, x + s * (w / 2), y + 1.07, z, frame);
  box(floor.group, w + 0.18, 0.14, 0.42, x, y + 2.14, z, frame);
  for (const s of [-1, 1]) {
    box(floor.group, w / 2 - 0.1, 0.6, 0.4, x + s * w / 4, y + 0.3, z, panel);          // 아래 판(낮은 벽을 덮는다)
    for (const face of [-1, 1]) box(floor.group, 0.08, 0.5, 0.08, x + s * 0.22, y + 1.1, z + face * 0.24, metal);
  }
  if (!signFace) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 128;
    const g = canvas.getContext('2d');
    g.fillStyle = '#1e7d4f'; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 112);
    g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('출 입 문', 256, 68);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    signFace = new THREE.MeshBasicMaterial({ map });
  }
  const edge = solid(0x1e7d4f);
  box(floor.group, 1.8, 0.42, 0.14, x, y + 2.42, z, [edge, edge, edge, edge, signFace, signFace]);
  box(floor.group, w - 0.4, 0.03, 1.1, x, y + 0.02, z - 0.85, solid(0x8a3b3b)).castShadow = false;   // 발깔개
}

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

function addPoster(floor, p) {
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), textured(p.tex));
  face.position.set(p.x, floor.baseY + 1.6, p.z + 0.02);
  floor.group.add(face);
}

function addWindow(floor, win) {
  const group = new THREE.Group();
  const frame = solid(0xffffff, 0.5);
  const glass = solid(0xbfe0ea, 0.25);                  // 밖이 보이지 않는 불투명 유리
  const panel = (w, h, depth, dx, dy, material) => {
    const mesh = box(group, w, h, depth, dx, dy, depth / 2, material);
    mesh.castShadow = false;
  };
  panel(win.w, win.h, 0.04, 0, 0, frame);
  panel(win.w - 0.14, win.h - 0.14, 0.06, 0, 0, glass);
  panel(0.07, win.h - 0.1, 0.08, 0, 0, frame);
  panel(win.w + 0.1, 0.08, 0.14, 0, -win.h / 2, frame);   // 창턱
  group.position.set(win.x, floor.baseY + win.y, win.z);
  group.rotation.y = { 'z+': 0, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 }[win.face];
  floor.group.add(group);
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
  piano(group, p, y, { w, d, h }) {
    const black = solid(0x1d1d22, 0.35);
    box(group, w, h * 0.35, d * 0.8, p.x, y + h * 0.72, p.z - d * 0.1, black);
    box(group, w * 0.86, 0.06, 0.24, p.x, y + h * 0.6, p.z + d * 0.38, solid(0xf7f7f7, 0.5));
    for (let i = 0; i < 10; i++) box(group, 0.07, 0.03, 0.13, p.x - w * 0.38 + i * w * 0.084, y + h * 0.65, p.z + d * 0.34, black);
    legs(group, p.x, p.z, w, d * 0.8, y, h * 0.55, black);
  },
  globe(group, p, y, { h }) {
    shape(group, unitCyl, 0.45, 0.06, 0.45, p.x, y + 0.03, p.z, solid(0x8a5a3b));
    shape(group, unitCyl, 0.08, h - 0.5, 0.08, p.x, y + (h - 0.5) / 2, p.z, solid(0x8a5a3b));
    shape(group, unitBall, 0.55, 0.55, 0.55, p.x, y + h - 0.28, p.z, solid(0x3d8fd6, 0.4));
    shape(group, unitBall, 0.3, 0.24, 0.1, p.x + 0.08, y + h - 0.22, p.z + 0.23, solid(0x5cae4e));
    shape(group, unitBall, 0.18, 0.2, 0.1, p.x - 0.14, y + h - 0.38, p.z + 0.21, solid(0x5cae4e));
  },
  statue(group, p, y, { h }) {
    const white = solid(0xeeeae0, 0.6);
    box(group, 0.55, h * 0.5, 0.55, p.x, y + h * 0.25, p.z, solid(0x9a8f80));
    shape(group, unitBall, 0.55, 0.4, 0.36, p.x, y + h * 0.6, p.z, white);
    shape(group, unitBall, 0.36, 0.42, 0.36, p.x, y + h * 0.82, p.z, white);
  },
  medicine(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0xf4f6f7, 0.5));
    box(group, 0.4, 0.12, 0.02, p.x, y + h * 0.7, p.z + d / 2 + 0.012, solid(0xd9342b));
    box(group, 0.12, 0.4, 0.02, p.x, y + h * 0.7, p.z + d / 2 + 0.014, solid(0xd9342b));
    for (const s of [-1, 1]) box(group, 0.06, 0.16, 0.04, p.x + s * 0.08, y + h * 0.35, p.z + d / 2 + 0.03, solid(0x8a9299));
  },
  copier(group, p, y, { w, d, h }) {
    box(group, w, h * 0.75, d, p.x, y + h * 0.375, p.z, solid(0xd7d9dc));
    box(group, w, h * 0.18, d * 0.85, p.x, y + h * 0.86, p.z, solid(0x55595f));
    box(group, 0.4, 0.03, 0.3, p.x - 0.15, y + h * 0.97, p.z, solid(0xffffff));
    box(group, 0.22, 0.05, 0.16, p.x + 0.3, y + h * 0.97, p.z + 0.2, solid(0x35c9ff));
  },
  videoCam(group, p, y, { h }) {
    const dark = solid(0x2b2d33);
    legs(group, p.x, p.z, 0.55, 0.55, y, h * 0.65, solid(CONFIG.color.metal, 0.4));
    shape(group, unitCyl, 0.07, h * 0.75, 0.07, p.x, y + h * 0.4, p.z, dark);
    box(group, 0.34, 0.28, 0.46, p.x, y + h * 0.88, p.z, dark);
    const lens = shape(group, unitCyl, 0.2, 0.18, 0.2, p.x, y + h * 0.88, p.z + 0.3, solid(0x111111, 0.2));
    lens.rotation.x = Math.PI / 2;
    box(group, 0.07, 0.07, 0.07, p.x + 0.1, y + h * 1.03, p.z, solid(0xff3b30));
  },
  speaker(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0x2f3138));
    for (const [size, at] of [[0.4, 0.32], [0.24, 0.72]]) {
      const cone = shape(group, unitCyl, size, 0.03, size, p.x, y + h * at, p.z + d / 2 + 0.02, solid(0x808790, 0.4));
      cone.rotation.x = Math.PI / 2;
    }
  },
  hoop(group, p, y, { h }) {
    shape(group, unitCyl, 0.16, h, 0.16, p.x, y + h / 2, p.z, solid(CONFIG.color.metal, 0.4));
    box(group, 1.6, 0.9, 0.08, p.x, y + h - 0.1, p.z + 0.18, solid(0xffffff, 0.4));
    box(group, 0.6, 0.36, 0.02, p.x, y + h - 0.22, p.z + 0.23, solid(0xd9342b));
    box(group, 0.46, 0.24, 0.02, p.x, y + h - 0.22, p.z + 0.245, solid(0xffffff));
    const rim = shape(group, new THREE.TorusGeometry(0.3, 0.035, 8, 20), 1, 1, 1, p.x, y + h - 0.45, p.z + 0.55, solid(0xff7a1a, 0.4));
    rim.rotation.x = Math.PI / 2;
  },
  vault(group, p, y, { w, d, h }) {
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const shrink = 1 - i * 0.07;
      box(group, w * shrink, h / tiers - 0.02, d * shrink, p.x, y + (i + 0.5) * (h / tiers), p.z,
        solid(i === tiers - 1 ? 0xe8e0cf : i % 2 ? 0xd9a066 : 0xc08a52));
    }
  },
  mat(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0x3f79c9));
    for (const s of [-1, 1]) box(group, 0.08, 0.02, d, p.x + s * w * 0.25, y + h + 0.01, p.z, solid(0xffffff));
  },
  boxes(group, p, y, { w, d }) {
    const card = solid(0xc59a62);
    const tape = solid(0x8f6a3a);
    for (const [dx, dy, s] of [[-w * 0.25, 0.25, 0.52], [w * 0.25, 0.22, 0.46], [-w * 0.15, 0.72, 0.42]]) {
      box(group, s, s * 0.9, d * 0.8, p.x + dx, y + dy, p.z, card);
      box(group, s * 0.2, 0.02, d * 0.8, p.x + dx, y + dy + s * 0.46, p.z, tape);
    }
  },
  vending(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0xd94a3d, 0.4));
    box(group, w * 0.7, h * 0.5, 0.03, p.x - w * 0.08, y + h * 0.66, p.z + d / 2 + 0.02, solid(0x24303c, 0.2));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        box(group, 0.1, 0.18, 0.02, p.x - w * 0.35 + c * 0.18, y + h * 0.5 + r * 0.3, p.z + d / 2 + 0.04, solid(BOOK_COLORS[(r + c) % 5]));
      }
    }
    box(group, w * 0.6, 0.18, 0.03, p.x, y + h * 0.18, p.z + d / 2 + 0.02, solid(0x222222));
  },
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
    for (const [i, [dx, dz]] of [[-0.3, 0], [0.3, 0], [0, 0.3]].entries()) {
      box(group, dx ? 0.18 : 0.5, 0.8 - i * 0.04, dx ? 0.5 : 0.18, p.x + dx, y + h - 0.55 - i * 0.01, p.z + dz, solid(pick(rand, BAG_COLORS), 1));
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
        p.x - 0.25 + rand() * 0.5, y + 0.85 + rand() * 0.4, p.z + 0.11 + i * 0.006, solid(pick(rand, BOOK_COLORS)));
    }
  },
  organ(group, p, y, { w, d, h }) {
    box(group, w, h, d * 0.7, p.x, y + h / 2, p.z - d * 0.15, solid(0x6b3f2a, 0.6));
    box(group, w - 0.2, 0.08, d * 0.4, p.x, y + 0.75, p.z + d * 0.25, solid(0xffffff, 0.4));
    for (let i = 0; i < 9; i++) box(group, 0.07, 0.04, d * 0.22, p.x - 0.64 + i * 0.16, y + 0.8, p.z + d * 0.18, solid(0x111111));
  },
  tv(group, p, y, { w, h }) {
    box(group, w * 0.8, 0.7, 0.5, p.x, y + 0.35, p.z, solid(0xa8794f, 0.7));
    box(group, w, h - 0.8, 0.12, p.x, y + 0.75 + (h - 0.8) / 2, p.z, solid(0x222222, 0.3));
    box(group, w - 0.14, h - 0.94, 0.02, p.x, y + 0.75 + (h - 0.8) / 2, p.z + 0.07, solid(0x5fa8d3, 0.2));
  },
  fan(group, p, y, { h }) {
    const white = solid(0xeef2f5, 0.4);
    shape(group, unitCyl, 0.55, 0.08, 0.55, p.x, y + 0.04, p.z, white);
    shape(group, unitCyl, 0.08, h - 0.4, 0.08, p.x, y + (h - 0.4) / 2, p.z, white);
    shape(group, unitBall, 0.6, 0.6, 0.18, p.x, y + h - 0.3, p.z, solid(0x8ecae6, 0.3));
    shape(group, unitBall, 0.16, 0.16, 0.24, p.x, y + h - 0.3, p.z, white);
  },
  fishTank(group, p, y, { w, d }) {
    box(group, w, 0.6, d, p.x, y + 0.3, p.z, solid(0x8a5a3b, 0.7));
    box(group, w - 0.06, 0.5, d - 0.06, p.x, y + 0.85, p.z, solid(0x7fd3ee, 0.15));
    box(group, w, 0.07, d, p.x, y + 1.13, p.z, solid(0x333333));
    [[0.8, -0.3], [0.95, 0.15], [0.72, 0.4]].forEach(([fy, dz]) => {
      shape(group, unitBall, 0.08, 0.12, 0.22, p.x - w / 2 + 0.01, y + fy, p.z + dz, solid(0xff8c42, 0.5));
      shape(group, unitBall, 0.08, 0.12, 0.22, p.x + w / 2 - 0.01, y + fy, p.z - dz, solid(0xff8c42, 0.5));
    });
  },
  toyBox(group, p, y, { w, d }) {
    box(group, w, 0.4, d, p.x, y + 0.2, p.z, solid(0xe76f51, 0.8));
    BOOK_COLORS.forEach((color, i) => shape(group, i % 2 ? unitBall : unitBox, 0.25, 0.25, 0.25,
      p.x - 0.32 + i * 0.16, y + 0.45, p.z + (i % 2 ? 0.1 : -0.1), solid(color)));
  },
  blocks(group, p, y) {
    [[-0.22, 0.17, -0.2], [0.2, 0.17, -0.15], [0, 0.17, 0.25], [0, 0.5, -0.1]].forEach(([dx, dy, dz], i) =>
      box(group, 0.34, 0.34, 0.34, p.x + dx, y + dy, p.z + dz, solid(BOOK_COLORS[i])));
  },
  balls(group, p, y, { w, d }) {
    const bar = solid(CONFIG.color.metal, 0.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(group, 0.07, 0.6, 0.07, p.x + sx * w / 2, y + 0.3, p.z + sz * d / 2, bar);
    box(group, w, 0.07, d, p.x, y + 0.1, p.z, bar);
    [[-0.22, 0.32, -0.2, 0xe8792b], [0.22, 0.32, -0.1, 0xffffff], [0, 0.32, 0.22, 0xe8792b], [0.02, 0.62, -0.02, 0x3f86d6]]
      .forEach(([dx, dy, dz, color]) => shape(group, unitBall, 0.42, 0.42, 0.42, p.x + dx, y + dy, p.z + dz, solid(color, 0.5)));
  },
  sink(group, p, y, { w, d, h }) {
    box(group, w, h - 0.1, d, p.x, y + (h - 0.1) / 2, p.z, solid(0xcfd8dc, 0.5));
    box(group, w, 0.1, d, p.x, y + h - 0.05, p.z, solid(0x90a4ae, 0.2));
    for (let i = 0; i < 3; i++) {
      const x = p.x - 0.9 + i * 0.9;
      box(group, 0.55, 0.03, 0.4, x, y + h + 0.015, p.z + 0.06, solid(0x546e7a, 0.2));
      box(group, 0.07, 0.3, 0.07, x, y + h + 0.15, p.z - 0.25, solid(0xeceff1, 0.1));
      box(group, 0.07, 0.07, 0.22, x, y + h + 0.3, p.z - 0.17, solid(0xeceff1, 0.1));
    }
  },
  milk(group, p, y) {
    for (const [dx, dy] of [[-0.36, 0.15], [0.36, 0.15], [-0.36, 0.45]]) {
      box(group, 0.66, 0.28, 0.55, p.x + dx, y + dy, p.z, solid(0x3a7bd5, 0.6));
    }
    for (let i = 0; i < 6; i++) box(group, 0.16, 0.24, 0.16, p.x + 0.17 + (i % 3) * 0.19, y + 0.42, p.z - 0.11 + Math.floor(i / 3) * 0.22, solid(0xffffff));
  },
  trophy(group, p, y, { w, d, h }) {
    const wood = solid(0x7a4a2b, 0.6);
    box(group, w, 0.6, d, p.x, y + 0.3, p.z, wood);
    for (const sx of [-1, 1]) box(group, 0.08, h - 0.6, d, p.x + sx * (w / 2 - 0.04), y + 0.6 + (h - 0.6) / 2, p.z, wood);
    for (const dy of [1.15, h]) box(group, w, 0.07, d, p.x, y + dy, p.z, wood);
    const gold = solid(0xf4c430, 0.25);
    for (const dy of [0.72, 1.3, h + 0.15]) for (let i = 0; i < 4; i++) {
      const x = p.x - 0.75 + i * 0.5;
      box(group, 0.2, 0.08, 0.2, x, y + dy - 0.08, p.z, solid(0x333333));
      shape(group, unitCyl, 0.07, 0.14, 0.07, x, y + dy + 0.03, p.z, gold);
      shape(group, unitBall, 0.22, 0.24, 0.22, x, y + dy + 0.2, p.z, gold);
    }
  },
  measure(group, p, y, { h }) {
    box(group, 0.6, 0.1, 0.6, p.x, y + 0.05, p.z, solid(0x607d8b, 0.5));
    box(group, 0.14, h, 0.1, p.x, y + h / 2, p.z - 0.22, solid(0xfff3b0));
    for (let i = 1; i < 12; i++) box(group, i % 2 ? 0.07 : 0.12, 0.02, 0.01, p.x, y + i * 0.16, p.z - 0.165, solid(0x333333));
    box(group, 0.35, 0.07, 0.35, p.x, y + 1.45, p.z - 0.08, solid(0xd9534f));
  },
  cone(group, p, y) {
    box(group, 0.4, 0.06, 0.4, p.x, y + 0.03, p.z, solid(0x333333));
    box(group, 0.32, 0.6, 0.08, p.x, y + 0.36, p.z, solid(0xffcc00, 0.6));
    box(group, 0.08, 0.24, 0.02, p.x, y + 0.45, p.z + 0.05, solid(0x222222));
    box(group, 0.08, 0.08, 0.02, p.x, y + 0.22, p.z + 0.05, solid(0x222222));
  },
  supplies(group, p, y, { w, d, h }) {
    box(group, w, h - 0.1, d, p.x, y + (h - 0.1) / 2, p.z, solid(0xbc8a5f, 0.8));
    box(group, w + 0.06, 0.1, d + 0.06, p.x, y + h - 0.05, p.z, solid(0xeeeeee));
    for (let i = 0; i < 7; i++) {
      const x = p.x - w / 2 + 0.22 + i * 0.32;
      shape(group, unitCyl, 0.2, 0.24, 0.2, x, y + h + 0.12, p.z, solid(BOOK_COLORS[i % 5], 0.3));
      box(group, 0.03, 0.28, 0.03, x + 0.04, y + h + 0.36, p.z, solid(0x8d6e63));
    }
  },
  computer(group, p, y, { w, d, h }) {
    box(group, w, 0.08, d, p.x, y + h - 0.04, p.z, solid(0xd7ccc8, 0.6));
    legs(group, p.x, p.z, w, d, y, h - 0.08, solid(CONFIG.color.metal, 0.4));
    box(group, 0.7, 0.48, 0.07, p.x, y + h + 0.36, p.z - 0.1, solid(0x222222, 0.3));
    box(group, 0.62, 0.4, 0.02, p.x, y + h + 0.36, p.z - 0.055, solid(0x90caf9, 0.2));
    box(group, 0.1, 0.14, 0.1, p.x, y + h + 0.07, p.z - 0.1, solid(0x222222));
    box(group, 0.55, 0.04, 0.2, p.x, y + h + 0.02, p.z + 0.18, solid(0xf5f5f5));
  },
  sofa(group, p, y, { w, d, h }) {
    const cloth = solid(0xef8354, 1);
    box(group, w, h, d, p.x, y + h / 2, p.z, cloth);
    box(group, 0.25, 0.55, d, p.x + w / 2 - 0.125, y + h + 0.275, p.z, cloth);
    for (const s of [-1, 1]) box(group, w, 0.25, 0.22, p.x, y + h + 0.125, p.z + s * (d / 2 - 0.11), cloth);
  },
  cart(group, p, y, { w, d, h }) {
    const frame = solid(0x4e8d7c, 0.6);
    for (const sx of [-1, 1]) box(group, 0.07, h, d, p.x + sx * (w / 2), y + h / 2, p.z, frame);
    for (const dy of [0.2, 0.62]) {
      box(group, w, 0.06, d, p.x, y + dy, p.z, frame);
      for (let i = 0; i < 6; i++) box(group, 0.12, 0.28, d * 0.6, p.x - 0.35 + i * 0.14, y + dy + 0.17, p.z, solid(BOOK_COLORS[(i + 1) % 5]));
    }
  },
  standBoard(group, p, y, { w }) {
    const frame = solid(CONFIG.color.boardFrame);
    for (const s of [-1, 1]) {
      box(group, 0.1, 1.8, 0.1, p.x + s * (w / 2 - 0.05), y + 0.9, p.z, frame);
      box(group, 0.14, 0.07, 0.4, p.x + s * (w / 2 - 0.05), y + 0.035, p.z, frame);
    }
    box(group, w - 0.24, 1.3, 0.08, p.x, y + 1.1, p.z, frame);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 1.16), textured(p.tex));
    face.position.set(p.x, y + 1.1, p.z + 0.06);
    group.add(face);
  },
  labTable(group, p, y, { w, d, h }) {
    box(group, w, 0.12, d, p.x, y + h - 0.06, p.z, solid(0x37474f, 0.3));
    legs(group, p.x, p.z, w, d, y, h - 0.12, solid(CONFIG.color.metal, 0.4));
    [0x4dd0e1, 0xba68c8, 0x81c784].forEach((color, i) => {
      const x = p.x - 0.6 + i * 0.5;
      shape(group, unitBall, 0.24, 0.22, 0.24, x, y + h + 0.11, p.z, solid(color, 0.15));
      shape(group, unitCyl, 0.08, 0.2, 0.08, x, y + h + 0.3, p.z, solid(0xe0f7fa, 0.1));
    });
    box(group, 0.16, 0.3, 0.3, p.x + 0.85, y + h + 0.15, p.z, solid(0x263238));
  },
  drum(group, p, y) {
    shape(group, unitCyl, 0.75, 0.55, 0.75, p.x, y + 0.35, p.z, solid(0xc62828, 0.4));
    shape(group, unitCyl, 0.78, 0.06, 0.78, p.x, y + 0.65, p.z, solid(0xfafafa));
    for (const s of [-1, 1]) box(group, 0.08, 0.08, 0.08, p.x + s * 0.28, y + 0.04, p.z, solid(0x333333));
  },
  skeleton(group, p, y) {
    const bone = solid(0xf5f0e1);
    shape(group, unitCyl, 0.55, 0.08, 0.55, p.x, y + 0.04, p.z, solid(0x444444));
    box(group, 0.07, 1.3, 0.07, p.x, y + 0.75, p.z, bone);
    for (let i = 0; i < 4; i++) box(group, 0.44 - i * 0.04, 0.06, 0.2, p.x, y + 1.2 - i * 0.12, p.z + 0.02, bone);
    shape(group, unitBall, 0.34, 0.38, 0.34, p.x, y + 1.55, p.z, bone);
    for (const s of [-1, 1]) {
      shape(group, unitBall, 0.07, 0.09, 0.05, p.x + s * 0.07, y + 1.56, p.z + 0.17, solid(0x222222));
      box(group, 0.06, 0.6, 0.06, p.x + s * 0.27, y + 0.95, p.z, bone);
    }
  },
  cabinet(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0xb0bec5, 0.5));
    for (const s of [-1, 1]) {
      box(group, w + 0.04, 0.06, d / 2 - 0.12, p.x, y + 1.1, p.z + s * d / 4, solid(0x546e7a));
      box(group, w + 0.04, 0.06, d / 2 - 0.12, p.x, y + 0.6, p.z + s * d / 4, solid(0x546e7a));
    }
  },
  bed(group, p, y, { w, d, h }) {
    box(group, w, 0.3, d, p.x, y + 0.25, p.z, solid(0x90a4ae, 0.5));
    box(group, w - 0.1, 0.2, d - 0.1, p.x, y + h - 0.1, p.z, solid(0xffffff));
    box(group, w - 0.4, 0.14, 0.45, p.x, y + h + 0.07, p.z - d / 2 + 0.4, solid(0xe3f2fd));
    box(group, w - 0.02, 0.08, d * 0.55, p.x, y + h + 0.04, p.z + d * 0.18, solid(0x81d4fa));
    legs(group, p.x, p.z, w, d, y, 0.12, solid(CONFIG.color.metal, 0.4));
  },
  screen(group, p, y, { d, h }) {
    for (const s of [-1, 1]) box(group, 0.08, h, 0.08, p.x, y + h / 2, p.z + s * d / 2, solid(CONFIG.color.metal, 0.4));
    box(group, 0.05, h - 0.4, d - 0.08, p.x, y + h / 2 + 0.1, p.z, solid(0xb2dfdb, 1));
  },
  cushion(group, p, y, { w, d, h }) {
    box(group, w, h, d, p.x, y + h / 2, p.z, solid(0xf2c14e, 1));
    box(group, w * 0.6, 0.04, d * 0.6, p.x, y + h + 0.02, p.z, solid(0xfff1c9, 1));
  },
};

// 계단: 보이는 것은 계단, 충돌은 매끈한 경사면
function addRamp(floor, r, stairs) {
  const steps = 18;
  const depth = r.d / steps;
  for (let i = 0; i < steps; i++) {
    const top = r.fromY + ((r.toY - r.fromY) * (i + 1)) / steps;
    box(stairs, r.w - CONFIG.wallThickness, 0.3, depth, r.x, floor.baseY + top - 0.15,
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

// 층의 조각들을 '단색 전체'와 '그림별'로 합친다(그림자를 만드는 것과 아닌 것은 따로).
const plain = [true, false].map(() => new THREE.MeshLambertMaterial({ vertexColors: true }));
const painted = new Map();

function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const total = mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count;
    const ranges = Array.isArray(mesh.material) ? mesh.geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const range of ranges) {
      const material = list[range.materialIndex];
      const map = material.map;
      const key = `${map ? map.source.uuid : 'color'}:${mesh.castShadow}`;
      if (!buckets.has(key)) {
        let shared = plain[mesh.castShadow ? 0 : 1];
        if (map) {
          if (!painted.has(map.source.uuid)) {
            const texture = map.clone();
            texture.repeat.set(1, 1);                       // 반복 횟수는 꼭짓점의 uv에 담는다
            painted.set(map.source.uuid, new THREE.MeshLambertMaterial({ map: texture, vertexColors: true }));
          }
          shared = painted.get(map.source.uuid);
        }
        buckets.set(key, { material: shared, cast: mesh.castShadow, parts: [] });
      }
      buckets.get(key).parts.push({ geometry: mesh.geometry, matrix: mesh.matrixWorld, start: range.start, count: range.count,
        color: map ? null : material.color, uvScale: map ? [map.repeat.x, map.repeat.y] : null });
    }
  });
  const merged = [...buckets.values()].map(({ material, cast, parts }) => {
    const mesh = new THREE.Mesh(mergeParts(parts), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
  group.clear();
  group.add(...merged);
}

export function buildMap(scene) {
  return FLOORS.map((data) => {
    const floor = { number: data.floor, baseY: data.baseY, group: new THREE.Group(), colliders: [], stairs: new THREE.Group() };
    scene.add(floor.stairs);                            // 계단은 층 묶음과 따로 켜고 끈다
    data.slabs.forEach((s) => addSlab(floor, s));
    (data.ramps || []).forEach((r) => addRamp(floor, r, floor.stairs));
    floor.walls = data.walls;
    data.walls.forEach((w) => addWall(floor, w));
    data.rugs.forEach((r) => addRug(floor, r));
    (data.windows || []).forEach((w) => addWindow(floor, w));
    (data.posters || []).forEach((p) => addPoster(floor, p));
    data.boards.forEach((b) => addBoard(floor, b));
    data.clocks.forEach((c) => addClock(floor, c));
    data.notices.forEach((n) => addNotice(floor, n));
    (data.entrances || []).forEach((e) => addEntrance(floor, e));
    data.props.forEach((p) => addProp(floor, p));
    bake(floor.group);
    bake(floor.stairs);
    (data.entrances || []).forEach((e) => addEntranceGlass(floor, e));
    scene.add(floor.group);
    return floor;
  });
}
