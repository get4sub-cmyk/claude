// 마우스가 가리키는 곳과 눈덩이가 날아갈 방향(높이 포함)
import { CONFIG } from './config.js';

const AIM_EPS = 0.001;

// ray: { origin, direction }. colliders는 지금 보이는 층의 것만 넘긴다.
export function findAim(ray, colliders, targets) {
  const { origin: o, direction: d } = ray;
  const atHeight = (y) => {
    const t = (y - o.y) / d.y;
    return { t, x: o.x + d.x * t, y, z: o.z + d.z * t };
  };

  // 1) 상대를 가리키면 그 상대의 몸통 높이를 겨눈다.
  for (const ch of targets) {
    const center = { x: ch.pos.x - o.x, y: ch.pos.y + 0.7 - o.y, z: ch.pos.z - o.z };
    const along = center.x * d.x + center.y * d.y + center.z * d.z;
    const miss = Math.hypot(center.x - d.x * along, center.y - d.y * along, center.z - d.z * along);
    if (ch.hp > 0 && miss < CONFIG.combat.snapRadius) {
      const mark = atHeight(ch.pos.y + CONFIG.combat.chest);
      return { mark, point: mark, onTarget: true };
    }
  }

  // 2) 아니면 마우스 아래의 바닥이나 사물 윗면
  let best = null;
  for (const c of colliders) {
    if (c.type === 'wall') continue;
    let hit;
    if (c.type === 'ramp') {
      const slope = (c.toY - c.fromY) / (c.max.z - c.min.z);
      const t = (c.fromY + (c.max.z - o.z) * slope - o.y) / (d.y + d.z * slope);
      hit = { t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    } else {
      hit = atHeight(c.max.y);
    }
    if (hit.t > 0 && (!best || hit.t < best.t) && hit.x >= c.min.x - AIM_EPS && hit.x <= c.max.x + AIM_EPS &&
        hit.z >= c.min.z - AIM_EPS && hit.z <= c.max.z + AIM_EPS) best = hit;
  }
  if (!best) return null;
  return { mark: best, point: { x: best.x, y: best.y + CONFIG.combat.chest, z: best.z }, onTarget: false };
}

// 던지는 손에서 겨눈 곳까지의 방향(길이 1). 높이 차가 작으면 수평으로 던진다.
export function throwDirection(pos, point) {
  const x = point.x - pos.x;
  const z = point.z - pos.z;
  let y = point.y - (pos.y + CONFIG.combat.muzzle);
  if (Math.abs(y) < CONFIG.combat.levelAim) y = 0;
  const length = Math.hypot(x, y, z);
  return Math.hypot(x, z) < 0.1 ? null : { x: x / length, y: y / length, z: z / length };
}
