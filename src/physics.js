// 이동과 충돌. 캐릭터 위치(pos)는 발 높이 기준이며, 몸은 AABB로 계산한다.
import { CONFIG } from './config.js';

const EPS = 0.001;

// 가로 방향(x, z)으로 겹치는지
function overlapsXZ(pos, r, c) {
  return pos.x + r > c.min.x + EPS && pos.x - r < c.max.x - EPS &&
         pos.z + r > c.min.z + EPS && pos.z - r < c.max.z - EPS;
}

function moveAxis(body, colliders, axis, delta) {
  const { radius, height, stepUp } = CONFIG.character;
  const { pos } = body;
  const before = pos[axis];
  pos[axis] += delta;
  for (const c of colliders) {
    if (c.type === 'ramp' || !overlapsXZ(pos, radius, c)) continue;
    if (pos.y >= c.max.y - EPS || pos.y + height <= c.min.y + EPS) continue;
    if (body.grounded && c.max.y - pos.y <= stepUp) {   // 낮은 턱은 걸어서 오른다
      pos.y = c.max.y;
      continue;
    }
    const pushed = delta > 0 ? c.min[axis] - radius - EPS : c.max[axis] + radius + EPS;
    // 위층 바닥처럼 넓은 것에 걸치면 먼 끝으로 튕기지 않고 그대로 지나간다.
    if (Math.abs(pushed - before) > Math.abs(delta) + radius * 2) continue;
    pos[axis] = pushed;
  }
}

// 발 아래에서 가장 높은 바닥. 없으면 -Infinity
export function groundBelow(pos, colliders) {
  let top = -Infinity;
  for (const c of colliders) {
    if (c.type === 'ramp') {
      if (pos.x < c.min.x || pos.x > c.max.x || pos.z < c.min.z || pos.z > c.max.z) continue;
      const h = c.fromY + ((c.max.z - pos.z) / (c.max.z - c.min.z)) * (c.toY - c.fromY);
      if (h <= pos.y + CONFIG.character.stepUp && h > top) top = h;
    } else if (c.max.y <= pos.y + EPS && c.max.y > top && overlapsXZ(pos, CONFIG.character.radius, c)) top = c.max.y;
  }
  return top;
}

// 위층 바닥을 머리로 뚫고 올라가지 않게 한다.
function hitCeiling(body, colliders, dt) {
  const { radius, height } = CONFIG.character;
  const head = body.pos.y + height;
  for (const c of colliders) {
    if (c.type !== 'slab' || c.min.y < head - EPS || c.min.y > head + body.vel.y * dt) continue;
    if (overlapsXZ(body.pos, radius, c)) body.vel.y = 0;
  }
}

export function stepBody(body, colliders, dt) {
  // 빠르게 움직여도 벽을 뚫지 않도록 잘게 나눈다.
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(body.vel.x), Math.abs(body.vel.z)) * dt / 0.2));
  for (let i = 0; i < count; i++) {
    moveAxis(body, colliders, 'x', body.vel.x * dt / count);
    moveAxis(body, colliders, 'z', body.vel.z * dt / count);
  }

  const wasGrounded = body.grounded;
  body.vel.y -= CONFIG.gravity * dt;
  if (body.vel.y > 0) hitCeiling(body, colliders, dt);
  const ground = groundBelow(body.pos, colliders);
  const nextY = body.pos.y + body.vel.y * dt;
  // 계단을 내려갈 때 통통 튀지 않도록 낮은 차이는 바닥에 붙인다.
  const stick = wasGrounded && body.pos.y - ground <= CONFIG.character.stepUp;
  if (body.vel.y <= 0 && (nextY <= ground || stick)) {
    body.pos.y = ground;
    body.vel.y = 0;
    body.grounded = true;
  } else {
    body.pos.y = nextY;
    body.grounded = false;
  }
}
