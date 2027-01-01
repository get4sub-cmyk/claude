// 층별 맵 데이터. 좌표 단위는 m, x는 좌우, z는 앞뒤(+z가 카메라 쪽).
// 벽: h는 "보이는 높이"다. 충돌은 항상 층 전체 높이로 막는다.
const desks = [];
// 1-1: 줄 맞춘 배치
for (let col = 0; col < 4; col++) {
  for (let row = 0; row < 3; row++) {
    const x = -16 + col * 3.5;
    const z = -7 + row * 3;
    desks.push({ type: 'desk', x, z });
    desks.push({ type: 'chair', x, z: z + 0.85 });
  }
}
// 1-2: 4명씩 마주 앉는 모둠 배치
for (const cx of [2, 7, 12]) {
  for (const cz of [-6.3, -1.7]) {
    for (const dx of [-0.7, 0.7]) {
      desks.push({ type: 'desk', x: cx + dx, z: cz - 0.45 });
      desks.push({ type: 'desk', x: cx + dx, z: cz + 0.45 });
      desks.push({ type: 'chair', x: cx + dx, z: cz - 1.25, flip: true });
      desks.push({ type: 'chair', x: cx + dx, z: cz + 1.25 });
    }
  }
}

// z가 일정한 벽을 문(gaps) 자리만 비우고 나눈다.
function wallWithDoors(z, x1, x2, h, gaps) {
  const parts = [];
  let from = x1;
  for (const [a, b] of gaps) {
    parts.push({ x1: from, z1: z, x2: a, z2: z, h });
    from = b;
  }
  parts.push({ x1: from, z1: z, x2, z2: z, h });
  return parts;
}

export const FLOORS = [
  {
    floor: 1,
    baseY: 0,
    // 계단: 앞(+z)에서 fromY, 뒤(-z)에서 toY
    ramps: [{ x: 18, z: -4.5, w: 4, d: 9, fromY: 0, toY: 4 }],
    slabs: [
      { x: -11, z: -5, w: 18, d: 14, tex: 'wood' },  // 1-1 교실
      { x: 7,   z: -5, w: 18, d: 14, tex: 'parquet' },  // 1-2 교실
      { x: 18,  z: -5, w: 4,  d: 14, tex: 'tile' },  // 계단 자리(3단계)
      { x: 0,   z: 5,  w: 40, d: 6,  tex: 'tile' },  // 복도
    ],
    walls: [
      { x1: -20, z1: -12, x2: -2,  z2: -12, h: 3.2 },                   // 뒤 (1-1)
      { x1: -2,  z1: -12, x2: 16,  z2: -12, h: 3.2, tex: 'wallWarm' },  // 뒤 (1-2)
      { x1: 16,  z1: -12, x2: 20,  z2: -12, h: 3.2 },
      { x1: 20,  z1: -12, x2: 20,  z2: 8,   h: 2.0 },  // 오른쪽
      { x1: -2,  z1: -12, x2: -2,  z2: 2,   h: 1.4 },  // 교실 사이
      { x1: 16,  z1: -12, x2: 16,  z2: 2,   h: 1.4 },  // 계단 자리 옆
      ...wallWithDoors(2, -28, 20, 1.5, [
        [-27.4, -24.6], [-23.85, -20.15],
        [-17.4, -14.6], [-6.4, -3.6], [-0.9, 1.9], [11.6, 14.4], [16.6, 19.4],
      ]),
    ],
    // 뒷벽 장식 (충돌 없음)
    clocks: [{ x: -5.3, z: -11.8 }, { x: 12.7, z: -11.8 }],
    notices: [{ x: -17, z: -11.8 }, { x: 1.2, z: -11.8 }],
    posters: [{ x: -3.6, z: -11.8, tex: 'timetable' }, { x: 14, z: -11.8, tex: 'rules' }],
    boards: [
      { x: -11, z: -11.8, w: 8 },
      { x: 7,   z: -11.8, w: 8, tex: 'whiteboard' },
    ],
    rugs: [
      { x: -17.8, z: -1.5, r: 1.5, color: 0xe58f8f },
      { x: 7,     z: -4,   r: 1.2, color: 0x8fb8e5 },
    ],
    props: [
      { type: 'cushion', x: -18.4, z: -2 },
      { type: 'cushion', x: -17.3, z: -0.9 },
      { type: 'shoeRack', x: -10.5, z: 1.6 },
      { type: 'shoeRack', x: 6.5,   z: 1.6 },
      { type: 'coatRack', x: -19.3, z: -9 },
      { type: 'coatRack', x: 15.4,  z: -5 },
      { type: 'umbrellas', x: -13.9, z: 1.5 },
      { type: 'umbrellas', x: 10.9,  z: 1.5 },
      ...desks,
      { type: 'teacher', x: -11, z: -9.8 },
      { type: 'teacher', x: 7,   z: -9.8 },
      { type: 'locker',  x: -27.55, z: 5 },
      { type: 'locker',  x: 19.55,  z: 5 },
      // 교실
      { type: 'bookshelf', x: -19.5, z: -6 },
      { type: 'bookshelf', x: -1.55, z: -6 },
      { type: 'cleaning',  x: -19.2, z: -11.45 },
      { type: 'cleaning',  x: 15.2,  z: -11.45 },
      { type: 'bins',      x: -4,    z: -11.45 },
      { type: 'bins',      x: 0.2,   z: -11.45 },
      { type: 'plant',     x: -19.3, z: 1.2 },
      { type: 'plant',     x: -2.7,  z: -9.8 },
      { type: 'plant',     x: 15.3,  z: 1.2 },
      { type: 'organ', x: -16.2, z: -11.4 },
      { type: 'tv', x: -6.5, z: -11.45 },
      { type: 'fan', x: -3, z: -1.5 },
      { type: 'fishTank', x: -2.5, z: -4.2 },
      { type: 'toyBox', x: -18.9, z: 0 },
      { type: 'organ', x: 3.3, z: -11.4 },
      { type: 'fan', x: 12.9, z: -10 },
      { type: 'balls', x: 14.9, z: -8.5 },
      { type: 'fishTank', x: 15.5, z: -1.8 },
      { type: 'blocks', x: -0.9, z: -0.9 },
      // 복도
      { type: 'measure', x: -18.6, z: 7.5 },
      { type: 'milk', x: -13, z: 7.4 },
      { type: 'bins', x: -11, z: 7.45 },
      { type: 'water', x: -9, z: 7.4 },
      { type: 'bench', x: -7, z: 7.4 },
      { type: 'sink', x: -1, z: 7.35 },
      { type: 'extinguisher', x: 5, z: 7.55 },
      { type: 'bench', x: 7, z: 7.4 },
      { type: 'balls', x: 13, z: 7.4 },
      { type: 'trophy', x: 18.4, z: 7.4 },
      { type: 'cone', x: -8, z: 5.6 },
      { type: 'shoeRack', x: -10.5, z: 2.4 },
      { type: 'shoeRack', x: 4.8, z: 2.4 },
      { type: 'plant', x: -19.3, z: 2.7 },
    ],
  },
  {
    floor: 2,
    baseY: 4,
    slabs: [
      { x: -11, z: -5,    w: 18, d: 14, tex: 'tile' },     // 미술실
      { x: 5,   z: -5,    w: 14, d: 14, tex: 'parquet' },  // 도서실
      { x: 14,  z: -5,    w: 4,  d: 14, tex: 'tile' },     // 계단 통로
      { x: 18,  z: -10.5, w: 4,  d: 3,  tex: 'tile' },     // 계단참
      { x: 0,   z: 5,     w: 40, d: 6,  tex: 'tile' },     // 복도
    ],
    walls: [
      { x1: -20, z1: -12, x2: -2,  z2: -12, h: 3.2, tex: 'wallWarm' },
      { x1: -2,  z1: -12, x2: 12,  z2: -12, h: 3.2 },
      { x1: 12,  z1: -12, x2: 20,  z2: -12, h: 3.2 },
      { x1: 20,  z1: -12, x2: 20,  z2: 8,   h: 2.0 },
      { x1: -2,  z1: -12, x2: -2,  z2: 2,   h: 1.4 },
      { x1: 12,  z1: -12, x2: 12,  z2: 2,   h: 1.4 },
      { x1: 16,  z1: -9,  x2: 16,  z2: 2,   h: 1.0 },      // 계단 난간
      ...wallWithDoors(2, -28, 20, 1.5, [
        [-23.85, -20.15],
        [-17.4, -14.6], [-6.4, -3.6], [-0.9, 1.9], [7.8, 10.6], [12.15, 15.85],
      ]),
    ],
    boards: [
      { x: -11, z: -11.8, w: 8, tex: 'artBoard' },
      { x: 5,   z: -11.8, w: 6, tex: 'libraryBoard' },
    ],
    clocks: [{ x: -5.3, z: -11.8 }],
    notices: [{ x: -17, z: -11.8 }],
    rugs: [{ x: 5, z: -1, r: 1.8, color: 0x8ac6a0 }],
    props: [
      // 미술실: 큰 작업대 4개와 이젤
      ...[[-15, -6], [-8, -6], [-15, -1.5], [-8, -1.5]].flatMap(([x, z]) => [
        { type: 'desk', x: x - 0.7, z }, { type: 'desk', x: x + 0.7, z },
        { type: 'chair', x: x - 0.7, z: z + 0.85 }, { type: 'chair', x: x + 0.7, z: z + 0.85 },
      ]),
      { type: 'easel', x: -18.5, z: -8 },
      { type: 'easel', x: -18.5, z: -4 },
      { type: 'easel', x: -4,    z: -9.5 },
      { type: 'teacher', x: -11, z: -9.8 },
      // 도서실: 책장 줄과 독서 자리
      ...[0, 4, 8].flatMap((x) => [{ type: 'bookshelf', x, z: -8.5 }, { type: 'bookshelf', x, z: -4.5 }]),
      { type: 'bookshelf', x: 11.4, z: -6 },
      { type: 'cushion', x: 4,   z: -1.4 },
      { type: 'cushion', x: 6,   z: -0.4 },
      { type: 'desk', x: 0.5, z: -0.5 },
      { type: 'chair', x: 0.5, z: 0.35 },
      { type: 'plant', x: 11,  z: 1.2 },
      { type: 'supplies', x: -16, z: -11.45 },
      { type: 'sink', x: -7, z: -11.45 },
      { type: 'supplies', x: -3.9, z: -1.2 },
      { type: 'computer', x: 0.4, z: -11.4 },
      { type: 'computer', x: 10, z: -11.4 },
      { type: 'sofa', x: 10.8, z: -1.8 },
      { type: 'cart', x: 8.6, z: 0.8 },
      { type: 'plant', x: 15.4, z: -5 },
      // 복도
      { type: 'locker', x: -27.55, z: 5 },
      { type: 'trophy', x: -12, z: 7.4 },
      { type: 'bench', x: -9, z: 7.4 },
      { type: 'balls', x: -7, z: 7.4 },
      { type: 'water', x: 5, z: 7.4 },
      { type: 'sink', x: 12.7, z: 7.35 },
      { type: 'bench', x: 18.4, z: 7.4 },
      { type: 'cone', x: 13, z: 6 },
      { type: 'plant', x: -19.3, z: 2.7 },
    ],
  },
];

// ---- 복도 건너편(남쪽) 교실들. z 8~22
const at = (type, x, z, extra = {}) => ({ type, x, z, ...extra });
const deskSet = (x, z) => [at('desk', x, z), at('chair', x, z + 0.85)];
const grid = (xs, zs, make) => xs.flatMap((x) => zs.flatMap((z) => make(x, z)));

function southWing(floor, rooms, doors) {
  const { walls, slabs, props } = floor;
  slabs.push(
    { x: -11, z: 15, w: 18, d: 14, tex: rooms[0] },
    { x: 5,   z: 15, w: 14, d: 14, tex: rooms[1] },
    { x: 16,  z: 15, w: 8,  d: 14, tex: rooms[2] },
  );
  walls.push(
    ...wallWithDoors(8, -20, 20, 0.9, doors),
    { x1: -20, z1: 22, x2: 20,  z2: 22, h: 0.5 },
    { x1: -20, z1: 8,  x2: -20, z2: 22, h: 2.0 },
    { x1: 20,  z1: 8,  x2: 20,  z2: 22, h: 2.0 },
    { x1: -2,  z1: 8,  x2: -2,  z2: 22, h: 1.4 },
    { x1: 12,  z1: 8,  x2: 12,  z2: 22, h: 1.4 },
  );
  return props;
}

const SOUTH_DOORS = [[-17, -14.2], [-5.5, -2.7], [1, 3.8], [8.6, 11.4], [14, 16.8]];

// 1층: 음악실, 과학실, 보건실
southWing(FLOORS[0], ['parquet', 'tile', 'wood'], SOUTH_DOORS).push(
  at('standBoard', -9.8, 9, { tex: 'musicBoard' }),
  at('organ', -17.5, 11.5), at('organ', -5, 11.5), at('teacher', -11, 11.5),
  ...grid([-15, -12.5, -10, -7.5, -5], [14.5, 16.5, 18.5], (x, z) => [at('chair', x, z)]),
  at('drum', -18.5, 15), at('drum', -18.5, 17), at('drum', -18.5, 19),
  at('bookshelf', -2.5, 17), at('plant', -19.2, 21.2), at('plant', -2.9, 21.2),

  at('standBoard', 6.2, 9, { tex: 'scienceBoard' }),
  ...grid([1.2, 5, 8.8], [12.8, 17], (x, z) => [at('labTable', x, z),
    at('chair', x - 0.7, z + 1.25), at('chair', x + 0.7, z + 1.25)]),
  at('skeleton', -1.2, 9.4), at('cabinet', 11.4, 12), at('cabinet', 11.4, 15), at('sink', 5, 21.4),

  at('bed', 18.8, 12), at('bed', 18.8, 16), at('screen', 17.6, 14),
  at('cabinet', 12.6, 13), at('computer', 13.6, 19), at('chair', 13.6, 20),
  at('measure', 19.2, 20.8), at('sofa', 19.2, 9.8), at('plant', 12.8, 21.2),
);

// 2층: 2-1 교실, 컴퓨터실, 교무실
southWing(FLOORS[1], ['wood', 'tile', 'parquet'], SOUTH_DOORS).push(
  at('standBoard', -9.8, 9, { tex: 'classBoard' }), at('teacher', -11, 11.3),
  ...grid([-16, -12.5, -9, -5.5], [13.5, 16.5, 19.5], deskSet),
  at('coatRack', -19.3, 20), at('cleaning', -19.2, 9), at('bookshelf', -19.5, 13),
  at('shoeRack', -9.8, 21.4), at('plant', -2.9, 21.2),

  at('standBoard', 6.2, 9, { tex: 'computerBoard' }),
  ...grid([0.5, 4.5, 8.5], [12.5, 15.8, 19.1], (x, z) => [at('computer', x, z), at('chair', x, z + 0.95)]),
  at('cabinet', 11.4, 11), at('plant', -1.2, 21.2),

  ...grid([14.4, 17.8], [12, 16.5], (x, z) => [at('computer', x, z), at('chair', x, z + 0.95)]),
  at('cabinet', 19.4, 11), at('cabinet', 19.4, 14), at('cabinet', 19.4, 19),
  at('sofa', 13, 20), at('water', 16, 21.4), at('plant', 19.2, 21.2),
);

// ---- 창문 (불투명 유리). face: 창이 바라보는 방향
const win = (x, z, face, w, h, y) => ({ x, z, face, w, h, y });
const sideWindows = [
  ...[11, 15, 19].map((z) => win(-19.85, z, 'x+', 2.4, 1.0, 1.35)),
  ...[-9, -5, -1].map((z) => win(-19.85, z, 'x+', 2.4, 0.6, 0.85)),   // 계단실 쪽 낮은 창
  ...[11, 15, 19].map((z) => win(19.85, z, 'x-', 2.4, 1.0, 1.35)),
];
const corridorWindows = (xs) => xs.map((x) => win(x, 2.15, 'z+', 1.7, 0.7, 1.0));
FLOORS[0].windows = [...sideWindows, ...corridorWindows([-12.4, -8.6, 3.4, 6.8, 10.2])];
FLOORS[1].windows = [...sideWindows, ...corridorWindows([-12.4, -8.6, -2.2, 3.4, 6])];

// ---- 왼쪽 계단실: 오른쪽과 마주보는 두 번째 계단
function westWing(floor) {
  floor.slabs.push({ x: -24, z: 5, w: 8, d: 6, tex: 'tile' });        // 복도 연장
  floor.walls.push(
    { x1: -28, z1: -12, x2: -20, z2: -12, h: 3.2 },
    { x1: -28, z1: -12, x2: -28, z2: 8,   h: 2.0 },
    { x1: -28, z1: 8,   x2: -20, z2: 8,   h: 0.5 },
    { x1: -20, z1: -12, x2: -20, z2: 2,   h: 1.4 },
  );
}
westWing(FLOORS[0]);
westWing(FLOORS[1]);
FLOORS[0].walls.push({ x1: -24, z1: -12, x2: -24, z2: 2, h: 1.4 });   // 계단 옆 벽
FLOORS[0].ramps.push({ x: -26, z: -4.5, w: 4, d: 9, fromY: 0, toY: 4 });
FLOORS[0].slabs.push({ x: -24, z: -5, w: 8, d: 14, tex: 'tile' });
FLOORS[0].props.push({ type: 'plant', x: -20.8, z: -11.2 }, { type: 'cabinet', x: -20.75, z: -5 });
FLOORS[1].slabs.push(
  { x: -22, z: -5,    w: 4, d: 14, tex: 'tile' },      // 계단 통로
  { x: -26, z: -10.5, w: 4, d: 3,  tex: 'tile' },      // 계단참
);
FLOORS[1].walls.push({ x1: -24, z1: -9, x2: -24, z2: 2, h: 1.0 });    // 계단 난간
FLOORS[1].props.push({ type: 'plant', x: -20.8, z: -11.2 });
