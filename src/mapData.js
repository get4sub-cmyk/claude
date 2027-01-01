// 층별 맵 데이터. 좌표 단위는 m, x는 좌우, z는 앞뒤(+z가 카메라 쪽).
// 벽: h는 "보이는 높이"다. 충돌은 항상 층 전체 높이로 막는다.
const desks = [];
for (const startX of [-16, 2.5]) {            // 교실 두 곳
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 3; row++) {
      const x = startX + col * 3.5;
      const z = -7 + row * 3;
      desks.push({ type: 'desk', x, z });
      desks.push({ type: 'chair', x, z: z + 0.85 });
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
    slabs: [
      { x: -11, z: -5, w: 18, d: 14, tex: 'wood' },  // 1-1 교실
      { x: 7,   z: -5, w: 18, d: 14, tex: 'wood' },  // 1-2 교실
      { x: 18,  z: -5, w: 4,  d: 14, tex: 'tile' },  // 계단 자리(3단계)
      { x: 0,   z: 5,  w: 40, d: 6,  tex: 'tile' },  // 복도
    ],
    walls: [
      { x1: -20, z1: -12, x2: 20,  z2: -12, h: 3.2 },  // 뒤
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
    boards: [
      { x: -11, z: -11.8, w: 8 },
      { x: 7,   z: -11.8, w: 8 },
    ],
    props: [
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
      { type: 'bench',        x: 8,   z: 7.4 },
      { type: 'plant',        x: 15,  z: 7.4 },
    ],
  },
];
