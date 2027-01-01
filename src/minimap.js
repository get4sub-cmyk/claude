// 지금 층의 평면도 위에 내 위치만 표시한다(상대는 보여 주지 않는다).
const MAP_WIDTH = 440;                                     // 선명하게 2배로 그린다

export function createMinimap(floors, canvas) {
  const solids = floors.flatMap((f) => f.colliders).filter((c) => c.type === 'slab' || c.type === 'wall' || c.type === 'ramp');
  const minX = Math.min(...solids.map((c) => c.min.x)) - 1, maxX = Math.max(...solids.map((c) => c.max.x)) + 1;
  const minZ = Math.min(...solids.map((c) => c.min.z)) - 1, maxZ = Math.max(...solids.map((c) => c.max.z)) + 1;
  const scale = MAP_WIDTH / (maxX - minX);
  canvas.width = MAP_WIDTH;
  canvas.height = Math.round((maxZ - minZ) * scale);
  const g = canvas.getContext('2d');

  // 층마다 평면도는 한 번만 그려 둔다.
  const plans = floors.map((floor) => {
    const plan = document.createElement('canvas');
    plan.width = canvas.width;
    plan.height = canvas.height;
    const p = plan.getContext('2d');
    const rect = (c, color) => {
      p.fillStyle = color;
      p.fillRect((c.min.x - minX) * scale, (c.min.z - minZ) * scale,
        Math.max(3, (c.max.x - c.min.x) * scale), Math.max(3, (c.max.z - c.min.z) * scale));
    };
    for (const c of floor.colliders) if (c.type === 'slab') rect(c, 'rgba(255,255,255,.28)');
    // 계단: 이 층에서 올라가는 것과 내려가는 것
    const stairs = [floor, floors[floor.number - 2]].flatMap((f) => (f ? f.colliders.filter((c) => c.type === 'ramp') : []));
    for (const c of stairs) rect(c, '#f2a93b');
    for (const c of floor.colliders) if (c.type === 'wall') rect(c, '#fff');
    return plan;
  });

  let last = '';
  // ch가 없으면(대기실·관전) 숨긴다.
  function draw(level, ch) {
    canvas.hidden = !ch;
    if (!ch) return;
    const x = (ch.pos.x - minX) * scale, y = (ch.pos.z - minZ) * scale;
    const facing = ch.model.rotation.y;
    const key = `${level}:${x.toFixed(0)}:${y.toFixed(0)}:${facing.toFixed(1)}`;
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(plans[level - 1], 0, 0);
    g.save();
    g.translate(x, y);
    g.rotate(-facing);                                     // 모델의 앞은 +z(아래쪽)
    g.fillStyle = '#ff5d5d';
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 16); g.lineTo(-10, -9); g.lineTo(10, -9);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  return { draw };
}
