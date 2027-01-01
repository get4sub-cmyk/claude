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
      { x1: -20, z1: -12, x2: -20, z2: 8,   h: 2.0 },  // 왼쪽
      { x1: 20,  z1: -12, x2: 20,  z2: 8,   h: 2.0 },  // 오른쪽
      { x1: -20, z1: 8,   x2: 20,  z2: 8,   h: 0.5 },  // 앞(카메라 쪽)
      { x1: -2,  z1: -12, x2: -2,  z2: 2,   h: 1.4 },  // 교실 사이
      { x1: 16,  z1: -12, x2: 16,  z2: 2,   h: 1.4 },  // 계단 자리 옆
      ...wallWithDoors(2, -20, 20, 0.9, [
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
      { type: 'locker',  x: -19.55, z: 5 },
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
      // 복도
      { type: 'water',        x: -10, z: 7.4 },
      { type: 'bench',        x: -6,  z: 7.4 },
      { type: 'extinguisher', x: 4,   z: 7.55 },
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
      { type: 'milk', x: -15, z: 7.4 },
      { type: 'sink', x: -2, z: 7.35 },
      { type: 'balls', x: 1.6, z: 7.4 },
      { type: 'trophy', x: 11.6, z: 7.4 },
      { type: 'measure', x: -17.6, z: 7.5 },
      { type: 'cone', x: -8, z: 5.6 },
      { type: 'shoeRack', x: -10.5, z: 2.4 },
      { type: 'shoeRack', x: 4.8, z: 2.4 },
      { type: 'plant', x: -19.3, z: 2.7 },
      { type: 'bins', x: -13, z: 7.45 },
      { type: 'bench',        x: 8,   z: 7.4 },
      { type: 'plant',        x: 15,  z: 7.4 },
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
      { x1: -20, z1: -12, x2: -20, z2: 8,   h: 2.0 },
      { x1: 20,  z1: -12, x2: 20,  z2: 8,   h: 2.0 },
      { x1: -20, z1: 8,   x2: 20,  z2: 8,   h: 0.5 },
      { x1: -2,  z1: -12, x2: -2,  z2: 2,   h: 1.4 },
      { x1: 12,  z1: -12, x2: 12,  z2: 2,   h: 1.4 },
      { x1: 16,  z1: -9,  x2: 16,  z2: 2,   h: 1.0 },      // 계단 난간
      ...wallWithDoors(2, -20, 20, 0.9, [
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
      // 복도
      { type: 'locker', x: -19.55, z: 5 },
      { type: 'bench',  x: -9, z: 7.4 },
      { type: 'water',  x: 4,  z: 7.4 },
      { type: 'plant',  x: 19, z: 7.3 },
      { type: 'supplies', x: -16, z: -11.45 },
      { type: 'sink', x: -7, z: -11.45 },
      { type: 'supplies', x: -3.9, z: -1.2 },
      { type: 'computer', x: 0.4, z: -11.4 },
      { type: 'computer', x: 10, z: -11.4 },
      { type: 'sofa', x: 10.8, z: -1.8 },
      { type: 'cart', x: 8.6, z: 0.8 },
      { type: 'trophy', x: -14, z: 7.4 },
      { type: 'balls', x: -3, z: 7.4 },
      { type: 'sink', x: 10, z: 7.35 },
      { type: 'cone', x: 13, z: 6 },
      { type: 'plant', x: 15.4, z: -5 },
      { type: 'plant', x: -19.3, z: 2.7 },
      { type: 'bench', x: 14, z: 7.4 },
    ],
  },
];
