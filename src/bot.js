// 봇: 두 층을 잇는 격자 길찾기(A*)와 대전 판단
import { CONFIG } from './config.js';

const CELL = 0.5;

export function createNav(floors) {
  const all = floors.flatMap((f) => f.colliders);
  const slabs = all.filter((c) => c.type === 'slab');
  const minX = Math.min(...slabs.map((c) => c.min.x));
  const minZ = Math.min(...slabs.map((c) => c.min.z));
  const nx = Math.round((Math.max(...slabs.map((c) => c.max.x)) - minX) / CELL);
  const nz = Math.round((Math.max(...slabs.map((c) => c.max.z)) - minZ) / CELL);
  const size = nx * nz;
  const id = (f, i, k) => f * size + k * nx + i;
  const where = (n) => ({ f: Math.floor(n / size), i: n % nx, k: Math.floor((n % size) / nx) });
  const center = (n) => { const { f, i, k } = where(n); return { f, x: minX + (i + 0.5) * CELL, z: minZ + (k + 0.5) * CELL }; };
  const inside = (c, x, z) => x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z;
  const ramps = all.filter((c) => c.type === 'ramp');
  const rampFloor = (c) => floors.findIndex((f) => Math.abs(f.baseY - c.fromY) < 0.1);
  const rampAt = (f, x, z) => ramps.find((c) => rampFloor(c) === f && inside(c, x, z));

  const walk = new Uint8Array(size * floors.length);
  floors.forEach((floor, f) => {
    const solids = floor.colliders.filter((c) => c.type !== 'slab' && c.type !== 'ramp' &&
      c.max.y - floor.baseY > CONFIG.character.stepUp && c.min.y < floor.baseY + CONFIG.character.height);
    const r = CONFIG.character.radius + 0.02;
    for (let n = f * size; n < (f + 1) * size; n++) {
      const { x, z } = center(n);
      const ground = rampAt(f, x, z) || slabs.some((c) => Math.abs(c.max.y - floor.baseY) < 0.1 && inside(c, x, z));
      walk[n] = ground && !solids.some((c) => x + r > c.min.x && x - r < c.max.x && z + r > c.min.z && z - r < c.max.z) ? 1 : 0;
    }
  });

  const links = new Map();
  const link = (a, b) => { if (!links.has(a)) links.set(a, []); links.get(a).push(b); };
  const rampCell = new Float32Array(size * floors.length);      // 계단 칸의 높이(바닥 기준)
  for (let n = 0; n < rampCell.length; n++) {
    const { f, x, z } = center(n);
    const ramp = rampAt(f, x, z);
    if (ramp) rampCell[n] = (ramp.max.z - z) / (ramp.max.z - ramp.min.z) * (ramp.toY - ramp.fromY);
  }
  for (const ramp of ramps) {                              // 계단 꼭대기 ↔ 위층 계단참
    const f = rampFloor(ramp);
    const top = Math.round((ramp.min.z - minZ) / CELL);
    for (let i = 0; i < nx; i++) {
      const x = minX + (i + 0.5) * CELL;
      if (x < ramp.min.x || x > ramp.max.x) continue;
      const low = id(f, i, top), high = id(f + 1, i, top - 1);
      if (walk[low] && walk[high]) { link(low, high); link(high, low); }
    }
  }
  // 계단은 아래쪽 입구로만 드나든다. 옆면이나 꼭대기 아래로는 못 지나간다.
  const stepOk = (a, b) => (rampCell[a] > 0) === (rampCell[b] > 0) || Math.max(rampCell[a], rampCell[b]) <= CONFIG.character.stepUp;

  function neighbors(n) {
    const { f, i, k } = where(n);
    const list = [];
    for (let dk = -1; dk <= 1; dk++) {
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dk) || i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz) continue;
        const m = id(f, i + di, k + dk);
        if (!walk[m] || !stepOk(n, m)) continue;
        if (di && dk && (!walk[id(f, i + di, k)] || !walk[id(f, i, k + dk)])) continue;   // 모서리 끼임 방지
        list.push([m, di && dk ? 1.414 : 1]);
      }
    }
    for (const m of links.get(n) || []) list.push([m, 1]);
    return list;
  }

  const floorOf = (pos) => {
    const ramp = ramps.find((c) => inside(c, pos.x, pos.z) && pos.y >= c.fromY - 0.1 && pos.y < c.toY - 0.05);
    return ramp ? rampFloor(ramp) : Math.max(0, Math.min(floors.length - 1, Math.round(pos.y / CONFIG.floorHeight)));
  };

  // 사물 위에 있는 등 서 있는 칸이 막혔으면 가장 가까운 빈칸을 쓴다.
  function nearest(pos) {
    const f = floorOf(pos);
    const i = Math.floor((pos.x - minX) / CELL), k = Math.floor((pos.z - minZ) / CELL);
    for (let r = 0; r < 12; r++) {
      let best = -1, bestD = Infinity;
      for (let dk = -r; dk <= r; dk++) {
        for (let di = -r; di <= r; di++) {
          if (i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz) continue;
          const n = id(f, i + di, k + dk), d = Math.hypot(di, dk);
          if (walk[n] && d < bestD) { best = n; bestD = d; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // 길 찾기는 봇마다 자주 부르므로, 이웃 칸은 한 번만 구해 두고 계산용 배열은 다시 쓴다.
  const total = rampCell.length, cached = [];
  const cellX = new Float32Array(total), cellZ = new Float32Array(total);
  for (let n = 0; n < total; n++) { const p = center(n); cellX[n] = p.x; cellZ[n] = p.z; }
  const cost = new Float64Array(total), came = new Int32Array(total);
  const seen = new Uint32Array(total), done = new Uint32Array(total);
  const heapN = [], heapF = [];
  let search = 0, length = 0;
  function push(f, n) {
    let i = length++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[i] = heapF[p]; heapN[i] = heapN[p]; i = p;
    }
    heapF[i] = f; heapN[i] = n;
  }
  function pop() {
    const top = heapN[0], f = heapF[--length], n = heapN[length];
    let i = 0;
    for (let c = 1; c < length; c = 2 * i + 1) {
      if (c + 1 < length && heapF[c + 1] < heapF[c]) c += 1;
      if (heapF[c] >= f) break;
      heapF[i] = heapF[c]; heapN[i] = heapN[c]; i = c;
    }
    heapF[i] = f; heapN[i] = n;
    return top;
  }

  function findPath(from, to) {
    const start = nearest(from), goal = nearest(to);
    if (start < 0 || goal < 0) return [];
    const ex = cellX[goal], ez = cellZ[goal];
    const h = (n) => { const x = cellX[n] - ex, z = cellZ[n] - ez; return Math.sqrt(x * x + z * z) / CELL; };
    search += 1;
    length = 0;
    cost[start] = 0; came[start] = -1; seen[start] = search;
    push(h(start), start);
    while (length) {
      const n = pop();
      if (n === goal) {
        const path = [];
        for (let m = n; m >= 0; m = came[m]) path.push(center(m));
        return path.reverse();
      }
      if (done[n] === search) continue;
      done[n] = search;
      for (const [m, step] of cached[n] || (cached[n] = neighbors(n))) {
        const g = cost[n] + step;
        if (seen[m] !== search || g < cost[m]) { seen[m] = search; cost[m] = g; came[m] = n; push(g + h(m), m); }
      }
    }
    return [];
  }

  // from에서 걸어갈 수 있는 평평한 자리 전부
  function reachable(from) {
    const start = nearest(from);
    const seen = new Set([start]), queue = [start];
    for (let q = 0; q < queue.length; q++) {
      for (const [m] of neighbors(queue[q])) if (!seen.has(m)) { seen.add(m); queue.push(m); }
    }
    return queue.filter((n) => !rampCell[n]).map((n) => { const p = center(n); return { x: p.x, y: floors[p.f].baseY, z: p.z }; });
  }

  return { findPath, reachable };
}

// 눈덩이가 벽이나 사물에 막히지 않고 갈 수 있는지
export function canSee(from, to, colliders) {
  const r = CONFIG.combat.ballRadius;
  const a = { x: from.x, y: from.y + CONFIG.combat.muzzle, z: from.z };
  const b = { x: to.x, y: to.y + CONFIG.combat.chest, z: to.z };
  const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.2);
  for (let s = 1; s < count; s++) {
    const t = s / count;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    if (colliders.some((c) => c.type !== 'ramp' && x + r > c.min.x && x - r < c.max.x &&
      y + r > c.min.y && y - r < c.max.y && z + r > c.min.z && z - r < c.max.z)) return false;
  }
  return true;
}

export function createBot(nav, colliders) {
  const cfg = CONFIG.bot;
  let s;
  const between = ([a, b]) => a + Math.random() * (b - a);
  function reset() {
    s = { wait: cfg.startDelay, think: Math.random() * cfg.think, path: [], next: 0.5, side: 1, sideTime: 1, last: null, stuckTime: 0, seen: 0, hp: null, goal: null, goalTime: 0 };
  }
  reset();

  // 반환: 이동 방향(x, z), 점프 여부, 던질 곳(없으면 null)
  function update(dt, me, foe, want, flee = false) {       // want: 주우러 갈 아이템 자리, flee: 한파를 피해 want로 간다
    const out = { x: 0, z: 0, jump: false, target: null };
    if (s.wait > 0) { s.wait -= dt; return out; }
    const distance = Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z);

    if (s.hp !== null && me.hp < s.hp) s.seen = cfg.memory;   // 맞으면 바로 알아챈다
    s.hp = me.hp;
    s.seen = Math.max(0, s.seen - dt);
    s.goalTime -= dt;
    s.think -= dt;
    if (s.think <= 0) {
      s.think = cfg.think;
      s.visible = Math.abs(foe.pos.y - me.pos.y) < 3 && canSee(me.pos, foe.pos, colliders);
      if (s.visible && distance < cfg.sight) s.seen = cfg.memory;
      if (want && (flee || !(s.visible && distance < cfg.keepNear))) { // 가까이에 상대가 없으면 아이템부터
        s.goal = null;
        s.path = nav.findPath(me.pos, want);
      } else if (s.seen > 0) {                              // 추적
        s.goal = null;
        s.path = nav.findPath(me.pos, foe.pos);
      } else {                                              // 배회: 상대 주변 어딘가를 기웃거린다
        if (!s.goal || s.goalTime <= 0 || Math.hypot(s.goal.x - me.pos.x, s.goal.z - me.pos.z) < 1) {
          const angle = Math.random() * Math.PI * 2, r = Math.random() * cfg.wander;
          s.goal = { x: foe.pos.x + Math.cos(angle) * r, y: foe.pos.y, z: foe.pos.z + Math.sin(angle) * r };
          s.goalTime = 5;
        }
        s.path = nav.findPath(me.pos, s.goal);
        if (!s.path.length) s.goal = null;
      }
    }

    if (!flee && s.seen > 0 && s.visible && distance < (want ? cfg.keepNear : cfg.keepNear + 2)) {        // 보이고 가까우면 좌우로 움직이며 견제
      s.sideTime -= dt;
      if (s.sideTime <= 0) { s.side = -s.side; s.sideTime = 0.6 + Math.random(); }
      const ux = (foe.pos.x - me.pos.x) / (distance || 1), uz = (foe.pos.z - me.pos.z) / (distance || 1);
      const back = distance < cfg.keepNear ? -0.6 : 0;
      out.x = -uz * s.side + ux * back;
      out.z = ux * s.side + uz * back;
    } else {                                               // 아니면 길을 따라 쫓아간다
      while (s.path.length > 1 && Math.hypot(s.path[0].x - me.pos.x, s.path[0].z - me.pos.z) < 0.45) s.path.shift();
      const p = s.path[0];
      if (p && Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 0.15) { out.x = p.x - me.pos.x; out.z = p.z - me.pos.z; }
    }

    // 가려는데 못 움직이면 점프하고 방향을 바꾼다.
    s.stuckTime += dt;
    if (!s.last) s.last = { x: me.pos.x, z: me.pos.z };
    if (s.stuckTime >= 0.6) {
      if ((out.x || out.z) && Math.hypot(me.pos.x - s.last.x, me.pos.z - s.last.z) < 0.4) {
        out.jump = true;
        s.side = -s.side;
        s.think = 0;
        s.breaking = colliders.find((c) => c.type === 'snow' && Math.abs(c.min.y - me.pos.y) < 1 &&   // 빙벽에 막히면 부순다
          Math.hypot((c.min.x + c.max.x) / 2 - me.pos.x, (c.min.z + c.max.z) / 2 - me.pos.z) < 2.5) || s.breaking;
      }
      s.last = { x: me.pos.x, z: me.pos.z };
      s.stuckTime = 0;
    }

    s.next -= dt;
    const ice = s.breaking;
    if (ice) {
      const x = (ice.min.x + ice.max.x) / 2, z = (ice.min.z + ice.max.z) / 2;
      if (!colliders.includes(ice) || Math.hypot(x - me.pos.x, z - me.pos.z) > 3.5) s.breaking = null;
      else {
        if (s.next <= 0) { s.next = 0.5; out.target = { x, y: ice.min.y + CONFIG.combat.chest, z }; }
        return out;
      }
    }
    if (s.next <= 0 && s.visible && distance < cfg.shootRange) {
      s.next = between(cfg.interval);
      const error = (Math.random() - 0.5) * 2 * cfg.aimError;
      const dx = foe.pos.x - me.pos.x, dz = foe.pos.z - me.pos.z;
      out.target = {
        x: me.pos.x + dx * Math.cos(error) - dz * Math.sin(error),
        y: foe.pos.y + CONFIG.combat.chest,
        z: me.pos.z + dx * Math.sin(error) + dz * Math.cos(error),
      };
    }
    return out;
  }

  return { update, reset };
}
