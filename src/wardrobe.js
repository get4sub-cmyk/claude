// 치장품의 생김새. 모두 기본 도형 조각이며 몸통과 하나로 합쳐진다.
// add(모양, 색, 너비, 높이, 깊이, x, y, z, 기울기(z) 또는 [x, y, z])
import * as THREE from 'three';

const wBall = new THREE.SphereGeometry(0.5, 20, 14);
const wBox = new THREE.BoxGeometry(1, 1, 1);
const wTube = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
const wCone = new THREE.ConeGeometry(0.5, 1, 16);
const wBand = new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true);
const wRing = new THREE.TorusGeometry(0.5, 0.08, 8, 24);
const wArc = new THREE.TorusGeometry(0.5, 0.13, 8, 16, Math.PI);
const headBand = new THREE.TorusGeometry(0.5, 0.035, 8, 24, Math.PI);   // 헤드폰·귀마개 줄
const wShape = (points) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
const wStar = wShape(Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.22 : 0.5;
  return [Math.cos(a) * r, Math.sin(a) * r];
}));
const wHeart = wShape(Array.from({ length: 24 }, (_, i) => {
  const t = (i / 24) * Math.PI * 2;
  return [(16 * Math.sin(t) ** 3) / 34, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2) / 34];
}));
// 후드: 얼굴 앞(+z)을 비운 공과 정수리 뚜껑
const hoodSide = new THREE.SphereGeometry(0.5, 24, 16, Math.PI / 2 + 1.0, Math.PI * 2 - 2.0);
const hoodTop = new THREE.SphereGeometry(0.5, 24, 8, 0, Math.PI * 2, 0, 0.9);

const SIDES = [-1, 1];
const DARK = 0x222222;

// 몸통(캡슐) 겉면의 한 점: 각도 a(앞이 0), 높이 y, 띄움 out
function onBody(a, y, out = 0.006) {
  const c = Math.min(0.6, Math.max(0.36, y));
  const r = Math.sqrt(Math.max(0.0001, 0.0784 - (y - c) ** 2));
  const tilt = -Math.atan2(y - c, r);
  return [Math.sin(a) * (r + out), y, Math.cos(a) * (r + out), [tilt, a, 0]];
}
const across = (y) => 2 * onBody(0, y, 0.004)[2];          // 그 높이의 몸통 지름

// 격자로 무늬를 놓는다. 줄마다 반 칸씩 엇갈린다.
function scatter(rows, count, place) {
  rows.forEach((y, row) => {
    for (let i = 0; i < count; i++) place(((i + (row % 2) / 2) / count) * Math.PI * 2, y, i, row);
  });
}

// 몸통 앞면의 (x, y) 자리
const chest = (x, y, out = 0.008) => onBody(Math.asin(x / 0.28), y, out);
const belt = (add, color, buckle) => {
  add(wBand, color, across(0.3) + 0.012, 0.07, across(0.3) + 0.012, 0, 0.3, 0);
  add(wBox, buckle, 0.1, 0.07, 0.014, ...chest(0, 0.3, 0.02));
};
const collar = (add, color) => { for (const s of SIDES) add(wBox, color, 0.13, 0.055, 0.016, s * 0.065, 0.69, 0.235, [-0.5, s * 0.25, s * 0.55]); };

// 가슴의 등번호: 숫자를 막대로 쓴다.
const DIGITS = { 1: 'cf', 7: 'acf', 9: 'abcdfg', 0: 'abcdef' };
const BARS = { a: [0, 0.075, 1], g: [0, 0, 1], d: [0, -0.075, 1], f: [0.032, 0.0375, 0], e: [-0.032, -0.0375, 0], b: [-0.032, 0.0375, 0], c: [0.032, -0.0375, 0] };
const jersey = (add, text, color) => [...text].forEach((ch, i) => {
  const cx = (i - (text.length - 1) / 2) * 0.115;
  for (const k of DIGITS[ch]) {
    const [x, y, flat] = BARS[k];
    add(wBox, color, flat ? 0.082 : 0.022, flat ? 0.022 : 0.09, 0.012, ...chest(cx + x, 0.49 + y, 0.012));
  }
});

// 국방 무늬: 크기와 방향이 제각각인 얼룩. 늘 같은 모양이 나오게 계산으로 정한다.
const camo = (add, colors) => scatter([0.22, 0.31, 0.4, 0.49, 0.58, 0.67], 7, (a, y, i, row) => {
  const k = i * 3 + row * 5;
  const [x, h, z, [tilt]] = onBody(a + Math.sin(k * 1.7) * 0.2, y + Math.sin(k * 2.3) * 0.025, 0.002 + (k % 3) * 0.002);
  add(wBall, colors[k % colors.length], 0.1 + (k % 4) * 0.022, 0.06 + (k % 3) * 0.018, 0.022, x, h, z, [tilt, a + Math.sin(k * 1.7) * 0.2, Math.sin(k) * 0.9]);
});

const PATTERNS = {
  camo(add) { camo(add, [0x3f4a24, 0x8c7a4b, 0x262b17]); },
  desert(add) { camo(add, [0x9c7b4f, 0xe5d3a8, 0x6e5636]); },
  navycamo(add) { camo(add, [0x1d2c4f, 0x8496b8, 0x101a30]); },
  police(add) {
    collar(add, 0xbfd9ff);
    add(wBox, 0x0d1220, 0.05, 0.26, 0.012, ...chest(0, 0.52));
    add(wStar, 0xffd23f, 0.14, 0.14, 1, ...chest(0.105, 0.58, 0.022));
    add(wBox, 0xdfe6f5, 0.09, 0.03, 0.012, ...chest(-0.105, 0.58, 0.018));
    for (const s of SIDES) add(wBox, 0xffd23f, 0.1, 0.03, 0.12, s * 0.23, 0.69, 0, -s * 0.5);
    belt(add, 0x111111, 0xffd23f);
  },
  fire(add) {
    for (const y of [0.4, 0.56]) {
      add(wBand, 0xffe23f, across(y), 0.075, across(y), 0, y, 0);
      add(wBand, 0xdfe6ee, across(y) + 0.006, 0.026, across(y) + 0.006, 0, y, 0);
    }
    for (const y of [0.25, 0.48, 0.66]) add(wBox, 0x2a2a33, 0.05, 0.03, 0.014, ...chest(0, y, 0.02));
    collar(add, 0x2a2a33);
  },
  soccer(add, ink) {
    collar(add, ink);
    jersey(add, '10', ink);
    for (const a of [1.5, -1.5]) for (const y of [0.3, 0.42, 0.54, 0.66]) add(wBox, ink, 0.07, 0.125, 0.012, ...onBody(a, y));
  },
  soccerStripe(add, ink) {
    for (let i = 0; i < 6; i++) for (const y of [0.24, 0.36, 0.48, 0.6, 0.69]) add(wBox, ink, 0.085, 0.122, 0.01, ...onBody((i / 6) * Math.PI * 2 + 0.52, y, 0.003));
    collar(add, ink);
    jersey(add, '7', ink);
  },
  baseball(add, ink) {
    for (const x of [-0.12, 0.12]) for (const y of [0.24, 0.36, 0.48, 0.6, 0.69]) add(wBox, ink, 0.018, 0.125, 0.01, ...chest(x, y));
    for (const y of [0.34, 0.46, 0.58]) add(wBall, ink, 0.032, 0.032, 0.018, ...chest(0, y, 0.01));
    jersey(add, '9', 0xd93a3f);
    collar(add, ink);
  },
  taekwon(add, ink) {
    for (const s of SIDES) add(wBox, ink, 0.05, 0.3, 0.012, s * 0.065, 0.57, 0.288, [0, 0, -s * 0.42]);
    add(wBand, ink, across(0.32) + 0.012, 0.065, across(0.32) + 0.012, 0, 0.32, 0);
    for (const s of SIDES) add(wBox, ink, 0.045, 0.15, 0.016, s * 0.05, 0.24, 0.3, s * 0.35);
  },
  astronaut(add, ink) {
    add(wBox, 0xdfe6ee, 0.22, 0.14, 0.03, ...chest(0, 0.5, 0.006));
    [0xe5484d, 0x3f7fe0, 0x46d17a].forEach((c, i) => add(wBall, c, 0.045, 0.045, 0.025, (i - 1) * 0.06, 0.51, 0.31));
    for (const y of [0.28, 0.68]) add(wBand, ink, across(y) + 0.008, 0.04, across(y) + 0.008, 0, y, 0);
  },
  stripe(add, ink) { for (const y of [0.26, 0.4, 0.54, 0.68]) add(wBand, ink, across(y), 0.055, across(y), 0, y, 0); },
  pin(add, ink) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (const y of [0.24, 0.36, 0.48, 0.6, 0.7]) add(wBox, ink, 0.032, 0.125, 0.012, ...onBody(a, y));
    }
  },
  dots(add, ink) { scatter([0.25, 0.37, 0.49, 0.61, 0.71], 8, (a, y) => add(wBall, ink, 0.07, 0.07, 0.025, ...onBody(a, y))); },
  check(add, ink) { scatter([0.25, 0.36, 0.47, 0.58, 0.69], 7, (a, y) => add(wBox, ink, 0.115, 0.108, 0.012, ...onBody(a, y))); },
  stars(add, ink) { scatter([0.28, 0.47, 0.66], 6, (a, y) => add(wStar, ink, 0.14, 0.14, 1, ...onBody(a, y, 0.012))); },
  hearts(add, ink) { scatter([0.28, 0.47, 0.66], 6, (a, y) => add(wHeart, ink, 0.13, 0.13, 1, ...onBody(a, y, 0.012))); },
  snow(add, ink) {
    scatter([0.3, 0.53, 0.7], 6, (a, y) => {
      const [x, h, z, [tilt]] = onBody(a, y, 0.01);
      for (const turn of [0, Math.PI / 3, -Math.PI / 3]) add(wBox, ink, 0.022, 0.13, 0.008, x, h, z, [tilt, a, turn]);
    });
  },
  tuxedo(add) {                                            // 펭귄 턱시도: 하얀 배와 빨간 나비넥타이
    add(wBall, 0xffffff, 0.34, 0.44, 0.1, 0, 0.45, 0.245);
    for (const s of SIDES) add(wCone, 0xe5484d, 0.1, 0.12, 0.05, s * 0.06, 0.66, 0.292, s * Math.PI / 2);
    add(wBall, 0xb52a33, 0.05, 0.05, 0.04, 0, 0.66, 0.3);
    for (const y of [0.52, 0.4, 0.28]) add(wBall, 0x17171d, 0.035, 0.035, 0.02, 0, y, 0.298);
  },
  polar(add) {                                             // 북극곰 스웨터: 가슴의 곰 얼굴과 눈송이 점
    scatter([0.25, 0.68], 10, (a, y) => add(wBall, 0xffffff, 0.04, 0.04, 0.02, ...onBody(a, y)));
    for (const s of SIDES) add(wBall, 0xffffff, 0.08, 0.08, 0.03, s * 0.09, 0.57, 0.282);
    add(wBall, 0xffffff, 0.24, 0.2, 0.06, 0, 0.47, 0.278);
    for (const s of SIDES) add(wBall, DARK, 0.028, 0.034, 0.015, s * 0.052, 0.5, 0.31);
    add(wBall, DARK, 0.06, 0.044, 0.02, 0, 0.45, 0.312);
  },
  rainbow(add) {
    [0x8e5bd0, 0x3f7fe0, 0x46a758, 0xffcf33, 0xf28c28, 0xe5484d].forEach((color, i) => {
      const y = 0.23 + i * 0.095;
      add(wBand, color, across(y), 0.097, across(y), 0, y, 0);
    });
  },
};

// 머리 위쪽을 덮는 기본 머리
const crownHair = (add, color) => add(wBall, color, 0.77, 0.47, 0.75, 0, 1.22, -0.04);

const HAIRS = {
  bob(add, color) {
    crownHair(add, color);
    add(wBall, color, 0.76, 0.56, 0.36, 0, 1.03, -0.19);
    for (const s of SIDES) add(wBall, color, 0.2, 0.44, 0.48, s * 0.32, 1.03, -0.03);
  },
  twin(add, color) {
    crownHair(add, color);
    for (const s of SIDES) {
      add(wBall, color, 0.23, 0.42, 0.24, s * 0.44, 1.0, -0.03, s * 0.3);
      add(wBall, 0xe5484d, 0.12, 0.09, 0.14, s * 0.38, 1.18, -0.02);
    }
  },
  pony(add, color) {
    crownHair(add, color);
    add(wBall, 0xe5484d, 0.17, 0.17, 0.17, 0.27, 1.38, -0.14);
    add(wBall, color, 0.3, 0.64, 0.3, 0.46, 1.18, -0.17, 0.6);
  },
  bun(add, color) {
    crownHair(add, color);
    add(wBall, color, 0.34, 0.3, 0.34, 0, 1.49, -0.05);
  },
  spiky(add, color) {
    crownHair(add, color);
    for (const [x, y, z, tilt] of [[0, 1.5, -0.02, 0], [-0.19, 1.45, 0.05, 0.5], [0.19, 1.45, 0.05, -0.5], [-0.31, 1.3, -0.05, 1.1],
      [0.31, 1.3, -0.05, -1.1], [-0.1, 1.43, -0.23, 0.3], [0.1, 1.43, -0.23, -0.3]]) add(wCone, color, 0.21, 0.26, 0.21, x, y, z, tilt);
  },
  curly(add, color) {
    crownHair(add, color);
    for (let i = 0; i < 40; i++) {
      const y = 1 - (i / 39) * 1.15, r = Math.sqrt(1 - y * y), a = i * 2.4;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (z > 0.55 && y < 0.62) continue;                  // 얼굴은 남긴다
      add(wBall, color, 0.24, 0.24, 0.24, x * 0.39, 1.12 + y * 0.35, z * 0.37 - 0.03);
    }
  },
  long(add, color) {
    crownHair(add, color);
    add(wBall, color, 0.74, 0.92, 0.3, 0, 0.93, -0.23);
    for (const s of SIDES) add(wBall, color, 0.15, 0.68, 0.32, s * 0.34, 0.96, -0.02);
  },
  braid(add, color) {                                      // 땋은 머리: 어깨 앞으로 늘어뜨린 두 갈래
    crownHair(add, color);
    for (const s of SIDES) {
      add(wBall, color, 0.2, 0.34, 0.4, s * 0.33, 1.09, -0.02);
      for (let i = 0; i < 6; i++) {
        const x = s * (0.4 + i * 0.012), y = 0.99 - i * 0.056, z = 0.1 + i * 0.035, w = 0.19 - i * 0.012;
        for (const k of [-1, 1]) add(wBall, color, w * 0.7, w * 0.95, w * 0.8, x + k * w * 0.2, y - k * 0.02, z, k * 0.65);
      }
      add(wBall, 0xe5484d, 0.14, 0.075, 0.13, s * 0.47, 0.65, 0.3);
      add(wCone, color, 0.12, 0.14, 0.11, s * 0.48, 0.58, 0.31, Math.PI);
    }
  },
  spike(add, color) {                                      // 가시 머리: 고슴도치처럼 사방으로
    crownHair(add, color);
    for (let i = 0; i < 46; i++) {
      const dy = 1 - (i / 45) * 1.05, r = Math.sqrt(Math.max(0, 1 - dy * dy)), a = i * 2.4;
      const dx = Math.sin(a) * r, dz = Math.cos(a) * r;
      if (dz > 0.45 && dy < 0.7) continue;
      add(wCone, color, 0.12, 0.34, 0.12, dx * 0.44, 1.2 + dy * 0.31, dz * 0.43 - 0.04, [Math.atan2(dz, dy), 0, -Math.asin(dx)]);
    }
  },
  flick(add, color) {                                      // 삐친 머리: 밖으로 뻗친 끝머리와 삐죽 한 가닥
    crownHair(add, color);
    add(wBall, color, 0.74, 0.54, 0.38, 0, 1.06, -0.18);
    for (const s of SIDES) {
      add(wBall, color, 0.19, 0.4, 0.42, s * 0.32, 1.08, -0.04);
      add(wCone, color, 0.17, 0.36, 0.19, s * 0.47, 0.93, -0.02, -s * 2.0);
      add(wCone, color, 0.14, 0.27, 0.15, s * 0.42, 0.88, -0.2, -s * 2.3);
    }
    for (let i = 0; i < 18; i++) {                          // 머리 위로 휘어 올라간 한 가닥
      const t = i / 17, a = t * 2.5;
      add(wBall, color, 0.11 - t * 0.07, 0.11 - t * 0.07, 0.11 - t * 0.07, 0.02 + (1 - Math.cos(a)) * 0.15, 1.44 + Math.sin(a) * 0.24, 0.02);
    }
  },
  messy(add, color) {                                      // 헝클어진 머리: 제멋대로 뭉친 머리
    crownHair(add, color);
    const rnd = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
    for (let i = 0; i < 34; i++) {
      const dy = 1 - (i / 33) * 1.1, r = Math.sqrt(Math.max(0, 1 - dy * dy)), a = i * 2.4;
      const dx = Math.sin(a) * r, dz = Math.cos(a) * r;
      if (dz > 0.45 && dy < 0.65) continue;
      const x = dx * 0.38, y = 1.2 + dy * 0.25, z = dz * 0.37 - 0.04, k = 0.16 + rnd(i) * 0.1;
      add(wBall, color, k, k * 0.8, k, x, y, z);
      add(wCone, color, 0.08, 0.17 + rnd(i + 7) * 0.14, 0.08, x * 1.2, y + 0.07, z * 1.15, [(rnd(i + 3) - 0.5) * 2.4, 0, (rnd(i + 5) - 0.5) * 2.8]);
    }
    for (const [x, t, h] of [[-0.23, -0.5, 0.17], [-0.09, 0.35, 0.22], [0.08, -0.25, 0.15], [0.2, 0.6, 0.2]]) {
      add(wCone, color, 0.11, h, 0.06, x, 1.245 - h * 0.25, 0.32, Math.PI + t);   // 이마로 흘러내린 가닥
    }
  },
  wave(add, color) {                                       // 웨이브 머리: 물결치며 길게
    crownHair(add, color);
    add(wBall, color, 0.46, 0.17, 0.24, -0.12, 1.31, 0.23, 0.3);
    add(wBall, color, 0.4, 0.15, 0.22, 0.17, 1.33, 0.22, -0.35);
    for (const [x, z, n] of [[-0.39, 0.02, 7], [0.39, 0.02, 7], [-0.33, -0.2, 7], [0.33, -0.2, 7], [-0.13, -0.33, 7], [0.13, -0.33, 7]]) {
      for (let i = 0; i < n; i++) {
        const w = Math.sin(i * 1.9) * 0.065, out = x < 0 ? -1 : 1;
        add(wBall, color, 0.21, 0.19, 0.2, x + out * (w + i * 0.008), 1.24 - i * 0.105, z);
      }
    }
  },
  mohawk(add, color) {
    add(wBall, 0x4a3222, 0.735, 0.4, 0.71, 0, 1.23, -0.03);
    for (const [y, z, turn] of [[1.43, 0.22, 0.6], [1.52, 0.09, 0.25], [1.54, -0.07, -0.15], [1.47, -0.22, -0.55], [1.34, -0.33, -0.95]]) {
      add(wCone, color, 0.11, 0.25, 0.17, 0, y, z, [turn, 0, 0]);
    }
  },
};

const dot = (add, x, y, z, w = 0.09, h = 0.13, color = DARK) => add(wBall, color, w, h, 0.06, x, y, z);
const bigEyes = (add, iris) => {
  for (const s of SIDES) {
    add(wBall, 0xffffff, 0.17, 0.19, 0.05, s * 0.13, 1.06, 0.318);
    add(wBall, iris, 0.115, 0.135, 0.04, s * 0.13, 1.055, 0.343);
    add(wBall, 0xffffff, 0.04, 0.045, 0.02, s * 0.13 + 0.025, 1.09, 0.366);
  }
};
const EYES = {
  normal(add) { for (const s of SIDES) dot(add, s * 0.13, 1.05, 0.33); },
  big(add) { bigEyes(add, DARK); },
  blue(add) { bigEyes(add, 0x2f7fe0); },
  smile(add) { for (const s of SIDES) add(wArc, DARK, 0.115, 0.115, 0.1, s * 0.13, 1.035, 0.333); },
  wink(add) {
    dot(add, -0.13, 1.05, 0.33, 0.1, 0.14);
    add(wArc, DARK, 0.115, 0.1, 0.1, 0.13, 1.035, 0.333);
  },
  sleepy(add) { for (const s of SIDES) add(wBox, DARK, 0.125, 0.028, 0.03, s * 0.13, 1.04, 0.335); },
  brave(add) {
    for (const s of SIDES) {
      dot(add, s * 0.13, 1.04, 0.33);
      add(wBox, DARK, 0.15, 0.035, 0.03, s * 0.13, 1.15, 0.318, s * 0.4);
    }
  },
  star(add) { for (const s of SIDES) add(wStar, 0xf5a800, 0.18, 0.18, 1, s * 0.13, 1.055, 0.345); },
  heart(add) { for (const s of SIDES) add(wHeart, 0xe5304d, 0.16, 0.16, 1, s * 0.13, 1.055, 0.345); },
  serious(add) {                                           // 진지한 눈: 일자 눈썹, 반쯤 내린 눈꺼풀
    for (const s of SIDES) {
      add(wBall, 0xffffff, 0.16, 0.085, 0.04, s * 0.13, 1.04, 0.325);
      add(wBall, DARK, 0.075, 0.08, 0.035, s * 0.12, 1.038, 0.343);
      add(wBox, DARK, 0.175, 0.022, 0.03, s * 0.13, 1.078, 0.343);
      add(wBox, DARK, 0.19, 0.045, 0.035, s * 0.135, 1.12, 0.345, s * 0.1);
    }
  },
  droopy(add) {                                            // 처진 눈: 바깥쪽이 축 처진 눈과 눈썹
    for (const s of SIDES) {
      dot(add, s * 0.125, 1.03, 0.33, 0.09, 0.1);
      add(wBox, DARK, 0.15, 0.028, 0.03, s * 0.138, 1.065, 0.348, -s * 0.5);
      add(wBox, DARK, 0.16, 0.036, 0.03, s * 0.135, 1.13, 0.343, -s * 0.38);
    }
  },
  surprised(add) {
    for (const s of SIDES) {
      add(wBall, 0xffffff, 0.18, 0.21, 0.05, s * 0.13, 1.06, 0.318);
      add(wBall, DARK, 0.065, 0.075, 0.035, s * 0.13, 1.06, 0.343);
      add(wArc, DARK, 0.13, 0.08, 0.1, s * 0.13, 1.185, 0.315);
    }
  },
  cute(add) {                                              // 귀여운 눈: 큼직하고 반짝이는 눈, 속눈썹
    for (const s of SIDES) {
      add(wBall, DARK, 0.17, 0.205, 0.05, s * 0.135, 1.05, 0.325);
      add(wBall, 0xffffff, 0.065, 0.075, 0.02, s * 0.135 + 0.032, 1.095, 0.353);
      add(wBall, 0xffffff, 0.03, 0.033, 0.02, s * 0.135 - 0.032, 1.01, 0.353);
      for (const [y, t] of [[1.135, 0.75], [1.095, 0.3]]) add(wBox, DARK, 0.075, 0.022, 0.02, s * 0.225, y, 0.33, s * t);
    }
  },
  caterpillar(add) {                                       // 송충이 눈썹: 두툼하고 털이 난 눈썹
    for (const s of SIDES) {
      dot(add, s * 0.13, 1.035, 0.33, 0.085, 0.1);
      for (let i = 0; i < 6; i++) {
        const x = s * (0.045 + i * 0.038), y = 1.095 + Math.sin((i / 5) * Math.PI) * 0.03, z = 0.36 - i * i * 0.0022;
        add(wBall, 0x17110c, 0.072, 0.07, 0.055, x, y, z);
        add(wCone, 0x17110c, 0.028, 0.055, 0.02, x, y + 0.038, z, -s * 0.5);
      }
    }
  },
};

// 안경다리와 가운데 연결
const glassFrame = (add, color) => {
  add(wBox, color, 0.075, 0.022, 0.022, 0, 1.065, 0.38);
  for (const s of SIDES) add(wBox, color, 0.022, 0.022, 0.24, s * 0.3, 1.07, 0.27, [0, s * 0.55, 0]);
};
const GLASSES = {
  round(add) {
    glassFrame(add, DARK);
    for (const s of SIDES) add(wRing, DARK, 0.19, 0.19, 0.2, s * 0.135, 1.055, 0.378);
  },
  square(add) {
    glassFrame(add, 0x7a3b1d);
    for (const s of SIDES) {
      for (const y of [1.125, 0.985]) add(wBox, 0x7a3b1d, 0.2, 0.026, 0.022, s * 0.135, y, 0.375);
      for (const x of [-0.09, 0.09]) add(wBox, 0x7a3b1d, 0.026, 0.16, 0.022, s * 0.135 + x, 1.055, 0.375);
    }
  },
  sun(add) {
    glassFrame(add, 0x111111);
    for (const s of SIDES) add(wBall, 0x111111, 0.22, 0.15, 0.045, s * 0.135, 1.055, 0.375);
    for (const s of SIDES) add(wBox, 0xbfe6ff, 0.05, 0.014, 0.008, s * 0.135 - 0.03, 1.085, 0.4, 0.6);
  },
  heart(add) {
    glassFrame(add, 0xff4f86);
    for (const s of SIDES) add(wHeart, 0xff4f86, 0.23, 0.23, 1, s * 0.135, 1.055, 0.384);
  },
  star(add) {
    glassFrame(add, 0xf5c518);
    for (const s of SIDES) add(wStar, 0xf5c518, 0.27, 0.27, 1, s * 0.135, 1.055, 0.384);
  },
  goggles(add) {
    add(wBand, 0xf28c28, 0.75, 0.09, 0.72, 0, 1.08, 0);
    for (const s of SIDES) {
      add(wBall, 0x8fe3ff, 0.23, 0.18, 0.08, s * 0.125, 1.07, 0.36);
      add(wRing, 0xf28c28, 0.23, 0.18, 0.3, s * 0.125, 1.07, 0.39);
    }
  },
};

const clothMask = (add, color) => {
  add(wBall, color, 0.4, 0.22, 0.16, 0, 0.915, 0.285);
  for (const s of SIDES) add(wBox, color, 0.018, 0.018, 0.26, s * 0.27, 0.95, 0.19, [0, s * 0.85, 0]);
};
const MASKS = {
  penguin(add) {                                           // 펭귄 부리
    add(wCone, 0xf6a821, 0.21, 0.19, 0.12, 0, 0.955, 0.41, [Math.PI / 2, 0, 0]);
    add(wCone, 0xd9820f, 0.15, 0.13, 0.06, 0, 0.9, 0.38, [Math.PI / 2 + 0.25, 0, 0]);
  },
  white(add) { clothMask(add, 0xf6f8fa); },
  black(add) { clothMask(add, 0x26262e); },
  mustache(add) { for (const s of SIDES) add(wBall, 0x2e1c10, 0.17, 0.075, 0.06, s * 0.07, 0.945, 0.335, -s * 0.3); },
  cat(add) {
    add(wBall, 0xff7aa0, 0.07, 0.05, 0.05, 0, 0.975, 0.345);
    for (const s of SIDES) {
      for (const turn of [-0.25, 0, 0.25]) add(wBox, DARK, 0.17, 0.012, 0.012, s * 0.2, 0.95 + turn * 0.16, 0.33, [0, s * 0.45, s * turn]);
    }
  },
  bear(add) {
    add(wBall, 0xe8c79a, 0.25, 0.18, 0.13, 0, 0.93, 0.31);
    add(wBall, DARK, 0.09, 0.065, 0.05, 0, 0.975, 0.38);
  },
  rudolph(add) {
    add(wBall, 0xe5222d, 0.15, 0.14, 0.13, 0, 0.975, 0.36);
    add(wBall, 0xffffff, 0.035, 0.035, 0.02, 0.03, 1.005, 0.425);
  },
  ninja(add) {
    add(wBand, 0x232a3f, 0.72, 0.23, 0.7, 0, 0.875, 0);
    add(wBox, 0x232a3f, 0.1, 0.06, 0.18, 0.12, 0.93, -0.4, [0.5, 0.4, 0]);
  },
  robot(add) {
    add(wBox, 0xaeb8c6, 0.42, 0.18, 0.08, 0, 0.91, 0.31);
    for (const y of [0.885, 0.93]) add(wBox, 0x39424f, 0.18, 0.018, 0.012, 0, y, 0.355);
    for (const s of SIDES) {
      add(wBall, 0x3dffa0, 0.06, 0.06, 0.04, s * 0.15, 0.925, 0.355);
      add(wTube, 0x6d7888, 0.12, 0.07, 0.12, s * 0.27, 0.93, 0.24, Math.PI / 2);
    }
  },
  fang(add) {
    add(wBall, 0x4f9a4a, 0.42, 0.22, 0.16, 0, 0.915, 0.285);
    for (const x of [-0.13, -0.065, 0, 0.065, 0.13]) {
      add(wCone, 0xffffff, 0.055, 0.075, 0.03, x, 0.935, 0.37, Math.PI);
      if (x) add(wCone, 0xffffff, 0.045, 0.055, 0.03, x * 0.75, 0.865, 0.362);
    }
    for (const s of SIDES) add(wBall, DARK, 0.03, 0.025, 0.02, s * 0.05, 0.985, 0.35);
  },
  shark(add) {
    add(wBall, 0x7f93a8, 0.46, 0.24, 0.15, 0, 0.915, 0.285);
    add(wBall, 0x5a1620, 0.31, 0.12, 0.05, 0, 0.91, 0.355);
    for (const x of [-0.11, -0.055, 0, 0.055, 0.11]) {
      add(wCone, 0xffffff, 0.048, 0.055, 0.02, x, 0.945, 0.385, Math.PI);
      add(wCone, 0xffffff, 0.04, 0.045, 0.02, x * 0.85, 0.876, 0.382);
    }
  },
  hero(add) {
    for (const s of SIDES) {
      add(wBall, 0xd92f3c, 0.27, 0.22, 0.05, s * 0.135, 1.062, 0.31);
      add(wBall, 0xffffff, 0.15, 0.17, 0.04, s * 0.13, 1.052, 0.32);
      add(wCone, 0xd92f3c, 0.11, 0.17, 0.05, s * 0.25, 1.15, 0.27, -s * 1.0);
      add(wBox, 0xd92f3c, 0.022, 0.055, 0.24, s * 0.31, 1.07, 0.22, [0, s * 0.55, 0]);
    }
    add(wBall, 0xd92f3c, 0.09, 0.07, 0.05, 0, 1.07, 0.33);
  },
  diving(add) {
    for (const s of SIDES) add(wBox, 0x1f2a36, 0.022, 0.055, 0.28, s * 0.32, 1.06, 0.24, [0, s * 0.55, 0]);
    for (const y of [1.17, 0.95]) add(wBox, 0x14b8c8, 0.5, 0.045, 0.06, 0, y, 0.37);
    for (const x of [-0.25, 0, 0.25]) add(wBox, 0x14b8c8, 0.045, x ? 0.24 : 0.1, 0.06, x, x ? 1.06 : 1.14, 0.37);
    add(wTube, 0xffb020, 0.065, 0.5, 0.065, 0.41, 1.2, 0.08);
    add(wTube, 0xe5484d, 0.085, 0.09, 0.085, 0.41, 1.48, 0.08);
    add(wBox, 0xffb020, 0.17, 0.055, 0.055, 0.33, 0.95, 0.24, [0, 0.9, 0]);
  },
};

const ballCap = (add, color, brim) => {
  add(wBall, color, 0.79, 0.42, 0.77, 0, 1.34, -0.03);
  add(wBox, brim, 0.42, 0.05, 0.3, 0, 1.29, 0.42);
  add(wBall, brim, 0.08, 0.05, 0.08, 0, 1.55, -0.03);
};
const HATS = {
  penguin(add) {                                           // 펭귄 모자: 머리 위에 얹은 펭귄 얼굴
    add(wBall, 0x232a40, 0.82, 0.54, 0.8, 0, 1.35, -0.03);
    for (const s of SIDES) {
      add(wBall, 0xffffff, 0.24, 0.24, 0.08, s * 0.12, 1.43, 0.31);
      add(wBall, DARK, 0.08, 0.09, 0.04, s * 0.11, 1.43, 0.355);
      add(wBall, 0x232a40, 0.14, 0.36, 0.2, s * 0.42, 1.16, -0.02, s * 0.25);   // 날개 모양 귀덮개
    }
    add(wCone, 0xf6a821, 0.17, 0.17, 0.09, 0, 1.33, 0.43, [Math.PI / 2 + 0.25, 0, 0]);
  },
  polar(add) {                                             // 북극곰 털모자: 둥근 귀와 하늘색 방울 끈
    add(wBall, 0xf4f8fc, 0.84, 0.56, 0.82, 0, 1.34, -0.03);
    add(wTube, 0x7cc4ee, 0.83, 0.07, 0.81, 0, 1.25, -0.03);
    for (const s of SIDES) {
      add(wBall, 0xf4f8fc, 0.25, 0.25, 0.15, s * 0.27, 1.6, -0.02);
      add(wBall, 0xbfd9ea, 0.12, 0.12, 0.05, s * 0.27, 1.6, 0.055);
      add(wBall, DARK, 0.055, 0.065, 0.03, s * 0.11, 1.43, 0.345);
      add(wBox, 0x7cc4ee, 0.03, 0.32, 0.03, s * 0.4, 1.08, 0.04);
      add(wBall, 0xf4f8fc, 0.13, 0.13, 0.13, s * 0.41, 0.9, 0.04);
    }
    add(wBall, DARK, 0.085, 0.06, 0.04, 0, 1.37, 0.37);
  },
  beanie(add) {
    add(wBall, 0xe5484d, 0.8, 0.5, 0.78, 0, 1.33, -0.02);
    add(wTube, 0xffffff, 0.8, 0.09, 0.79, 0, 1.28, -0.02);
    add(wBall, 0xffffff, 0.2, 0.2, 0.2, 0, 1.6, -0.02);
  },
  cap(add) { ballCap(add, 0x3f7fe0, 0x2a5aa8); },
  capred(add) { ballCap(add, 0xd93a3f, 0xa3262b); },
  capblack(add) { ballCap(add, 0x26262e, 0x111116); },
  capgreen(add) { ballCap(add, 0x2f8f4e, 0x1f6636); },
  capcamo(add) {
    ballCap(add, 0x6b7a3a, 0x3f4a24);
    for (const [x, y, z, c] of [[-0.24, 1.43, 0.2, 0x3f4a24], [0.18, 1.5, 0.12, 0x8c7a4b], [0.3, 1.38, -0.18, 0x262b17], [-0.15, 1.5, -0.2, 0x8c7a4b], [-0.33, 1.34, -0.1, 0x262b17], [0.04, 1.42, 0.31, 0x262b17], [0.05, 1.38, -0.38, 0x3f4a24]]) {
      add(wBall, c, 0.17, 0.1, 0.15, x, y, z);
    }
  },
  police(add) {
    add(wTube, 0x1d2c4f, 0.76, 0.15, 0.74, 0, 1.35, -0.02);
    add(wTube, 0x24365e, 0.86, 0.08, 0.84, 0, 1.46, -0.02);
    add(wBox, 0x111111, 0.46, 0.035, 0.24, 0, 1.29, 0.39);
    add(wStar, 0xffd23f, 0.17, 0.17, 1, 0, 1.38, 0.362);
  },
  fire(add) {
    add(wBall, 0xd93a2b, 0.84, 0.56, 0.82, 0, 1.36, -0.02);
    add(wTube, 0xb52a1e, 0.98, 0.05, 1.0, 0, 1.28, -0.05);
    add(wBox, 0xd93a2b, 0.09, 0.08, 0.66, 0, 1.63, -0.02);
    add(wBall, 0xffd23f, 0.2, 0.22, 0.07, 0, 1.45, 0.38);
  },
  cat(add) {
    for (const s of SIDES) {
      add(wCone, 0x3a2a20, 0.26, 0.28, 0.16, s * 0.23, 1.47, 0, -s * 0.35);
      add(wCone, 0xff9ab0, 0.13, 0.15, 0.06, s * 0.22, 1.45, 0.08, -s * 0.35);
    }
  },
  rabbit(add) {
    for (const s of SIDES) {
      add(wBall, 0xffffff, 0.17, 0.56, 0.12, s * 0.16, 1.62, -0.02, -s * 0.18);
      add(wBall, 0xff9ab0, 0.07, 0.38, 0.04, s * 0.16, 1.63, 0.04, -s * 0.18);
    }
  },
  santa(add) {
    add(wTube, 0xffffff, 0.82, 0.12, 0.8, 0, 1.31, -0.02);
    add(wCone, 0xd93a3f, 0.66, 0.46, 0.64, 0.05, 1.57, -0.02, -0.25);
    add(wBall, 0xffffff, 0.17, 0.17, 0.17, 0.11, 1.79, -0.02);
  },
  crown(add) {
    add(wTube, 0xf5c518, 0.5, 0.15, 0.5, 0, 1.47, -0.02);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(wCone, 0xf5c518, 0.14, 0.2, 0.14, Math.sin(a) * 0.19, 1.63, Math.cos(a) * 0.19 - 0.02);
    }
    add(wBall, 0xd93a3f, 0.09, 0.09, 0.06, 0, 1.47, 0.24);
  },
  ribbon(add) {
    for (const s of SIDES) add(wCone, 0xff4f86, 0.2, 0.22, 0.13, 0.2 + s * 0.11, 1.46, 0.12, s * Math.PI / 2);
    add(wBall, 0xd9306a, 0.11, 0.11, 0.11, 0.2, 1.46, 0.13);
  },
  flower(add) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(wBall, 0xffffff, 0.11, 0.11, 0.05, -0.23 + Math.cos(a) * 0.08, 1.36 + Math.sin(a) * 0.08, 0.26);
    }
    add(wBall, 0xffcf33, 0.09, 0.09, 0.07, -0.23, 1.36, 0.28);
  },
  party(add) {
    add(wCone, 0x8e5bd0, 0.4, 0.46, 0.4, 0, 1.64, -0.02);
    add(wBand, 0xffcf33, 0.3, 0.07, 0.3, 0, 1.54, -0.02);
    add(wBall, 0xffcf33, 0.12, 0.12, 0.12, 0, 1.88, -0.02);
  },
  muffs(add) {
    add(headBand, 0x46a758, 0.78, 0.86, 1, 0, 1.08, 0);
    for (const s of SIDES) add(wBall, 0xff8fc0, 0.18, 0.3, 0.3, s * 0.39, 1.04, 0);
  },
  straw(add) {
    add(wTube, 0xe8c66a, 1.08, 0.04, 1.04, 0, 1.31, -0.02);
    add(wBall, 0xe8c66a, 0.62, 0.46, 0.62, 0, 1.37, -0.02);
    add(wBand, 0xd93a3f, 0.625, 0.07, 0.625, 0, 1.37, -0.02);
  },
  phones(add) {
    add(headBand, 0x2a2a33, 0.8, 0.9, 1.4, 0, 1.08, 0);
    for (const s of SIDES) {
      add(wBall, 0x2a2a33, 0.17, 0.3, 0.28, s * 0.39, 1.03, 0);
      add(wBall, 0x39d5e8, 0.06, 0.16, 0.16, s * 0.47, 1.03, 0);
    }
  },
  wizard(add) {
    add(wTube, 0x3b2f8f, 0.98, 0.04, 0.94, 0, 1.33, -0.02);
    add(wCone, 0x3b2f8f, 0.56, 0.62, 0.56, 0, 1.65, -0.02);
    add(wStar, 0xffd45c, 0.2, 0.2, 1, 0, 1.55, 0.2, [-0.4, 0, 0]);
    add(wBand, 0xffd45c, 0.545, 0.05, 0.545, 0, 1.37, -0.02);
  },
};

// 동물 잠옷: 색, 배 색, 그리고 후드의 장식
const roundEars = (add, outer, inner) => {
  for (const s of SIDES) {
    add(wBall, outer, 0.25, 0.25, 0.13, s * 0.28, 1.43, 0);
    add(wBall, inner, 0.13, 0.13, 0.05, s * 0.28, 1.43, 0.065);
  }
};
const beak = (add, color) => add(wCone, color, 0.16, 0.16, 0.1, 0, 1.34, 0.41, [Math.PI / 2 + 0.25, 0, 0]);
const beadEyes = (add) => { for (const s of SIDES) add(wBall, DARK, 0.07, 0.08, 0.04, s * 0.13, 1.42, 0.3); };

const PAJAMAS = {
  polar: { color: 0xd3e5f4, belly: 0xcfe6f5, extra(add) {
    roundEars(add, 0xd3e5f4, 0x9fc4e0);
    beadEyes(add);
    add(wBall, 0xffffff, 0.23, 0.14, 0.13, 0, 1.34, 0.37);
    add(wBall, DARK, 0.085, 0.06, 0.05, 0, 1.365, 0.435);
    add(wBand, 0x3f8fd0, across(0.66) + 0.04, 0.09, across(0.66) + 0.04, 0, 0.67, 0);   // 목도리
    add(wBox, 0x3f8fd0, 0.09, 0.24, 0.04, ...chest(0.1, 0.54, 0.035));
    add(wBox, 0xffffff, 0.095, 0.035, 0.045, ...chest(0.1, 0.46, 0.037));
  } },
  bear: { color: 0xa8713f, belly: 0xf0d3a8, extra(add) { roundEars(add, 0xa8713f, 0xf0d3a8); } },
  rabbit: { color: 0xf6f3f7, belly: 0xffd5e2, extra(add) { HATS.rabbit(add); beadEyes(add); add(wBall, 0xff7aa0, 0.08, 0.06, 0.04, 0, 1.35, 0.36); } },
  frog: { color: 0x5cb85c, belly: 0xe4f5b8, extra(add) {
    for (const s of SIDES) {
      add(wBall, 0x5cb85c, 0.27, 0.27, 0.25, s * 0.2, 1.47, 0.07);
      add(wBall, 0xffffff, 0.17, 0.17, 0.08, s * 0.2, 1.49, 0.18);
      add(wBall, DARK, 0.08, 0.09, 0.04, s * 0.2, 1.49, 0.225);
    }
  } },
  chick: { color: 0xffd93d, belly: 0xfff2b0, extra(add) {
    beadEyes(add); beak(add, 0xf28c28);
    for (const s of [-1, 0, 1]) add(wBall, 0xf28c28, 0.07, 0.19, 0.07, s * 0.07, 1.52, 0, -s * 0.5);
  } },
  pig: { color: 0xffa9bd, belly: 0xffd0db, extra(add) {
    beadEyes(add);
    add(wBall, 0xf27d99, 0.19, 0.14, 0.1, 0, 1.32, 0.38);
    for (const s of SIDES) {
      add(wBall, 0xc4506e, 0.035, 0.05, 0.02, s * 0.04, 1.32, 0.432);
      add(wCone, 0xf27d99, 0.22, 0.22, 0.12, s * 0.27, 1.43, 0.02, -s * 0.8);
    }
  } },
  penguin: { color: 0x2b3554, belly: 0xffffff, extra(add) {
    for (const s of SIDES) {
      add(wBall, 0xffffff, 0.13, 0.14, 0.05, s * 0.13, 1.42, 0.29);
      add(wBall, DARK, 0.06, 0.07, 0.03, s * 0.13, 1.42, 0.32);
    }
    beak(add, 0xf6a821);
  } },
  panda: { color: 0xf5f5f5, belly: 0xffffff, extra(add) {
    roundEars(add, 0x222222, 0x3a3a3a);
    add(wBand, 0x222222, across(0.62), 0.13, across(0.62), 0, 0.62, 0);
    for (const s of SIDES) add(wBall, 0x222222, 0.13, 0.17, 0.05, s * 0.13, 1.4, 0.29, s * 0.5);
  } },
  tiger: { color: 0xf0932b, belly: 0xffe2b0, extra(add) {
    roundEars(add, 0xf0932b, 0xffe2b0);
    for (const x of [-0.11, 0, 0.11]) add(wBox, 0x2b1a0e, 0.04, 0.14, 0.03, x, 1.4, 0.3, [-0.65, 0, 0]);
    for (const y of [0.28, 0.43, 0.58]) {
      for (const a of [1.15, 1.75, -1.15, -1.75]) add(wBox, 0x2b1a0e, 0.16, 0.035, 0.012, ...onBody(a, y));
    }
  } },
  dino: { color: 0x3fae72, belly: 0xe2f2a4, extra(add) {
    for (const [y, z, turn] of [[1.5, 0.08, 0.2], [1.47, -0.15, -0.5], [1.32, -0.34, -1.1], [1.12, -0.41, -1.5]]) {
      add(wCone, 0xf6a821, 0.12, 0.22, 0.18, 0, y, z, [turn, 0, 0]);
    }
    beadEyes(add);
    for (const x of [-0.14, -0.05, 0.05, 0.14]) add(wCone, 0xffffff, 0.07, 0.09, 0.05, x, 1.28, 0.355, Math.PI);
  } },
  shark: { color: 0x5b7fa6, belly: 0xf2f6fa, extra(add) {
    add(wCone, 0x47698f, 0.1, 0.42, 0.34, 0, 1.62, -0.08, [-0.35, 0, 0]);
    beadEyes(add);
    for (const x of [-0.2, -0.12, -0.04, 0.04, 0.12, 0.2]) add(wCone, 0xffffff, 0.075, 0.1, 0.04, x, 1.285 - x * x * 0.9, 0.36 - x * x * 0.6, Math.PI);
    for (const s of SIDES) add(wCone, 0x47698f, 0.1, 0.3, 0.16, s * 0.34, 0.5, -0.06, -s * 2.0);
  } },
  lion: { color: 0xe8a83a, belly: 0xffe6b0, extra(add) {
    for (let i = 0; i < 18; i++) {                              // 얼굴 둘레의 갈기
      const a = (i / 18) * Math.PI * 2;
      add(wBall, i % 2 ? 0xb5651d : 0x96501a, 0.25, 0.25, 0.17, Math.sin(a) * 0.4, 1.08 + Math.cos(a) * 0.39, 0.13);
    }
    roundEars(add, 0xe8a83a, 0x96501a);
    add(wBall, 0xb5651d, 0.19, 0.19, 0.19, 0, 0.22, -0.41);
  } },
  wolf: { color: 0x7d8594, belly: 0xe9ecf1, extra(add) {
    for (const s of SIDES) {
      add(wCone, 0x5c6370, 0.24, 0.36, 0.15, s * 0.23, 1.52, 0, -s * 0.28);
      add(wCone, 0xf2d3d8, 0.11, 0.21, 0.05, s * 0.23, 1.49, 0.08, -s * 0.28);
    }
    beadEyes(add);
    add(wBall, DARK, 0.09, 0.065, 0.05, 0, 1.34, 0.39);
    add(wBall, 0x5c6370, 0.23, 0.46, 0.23, 0.3, 0.32, -0.34, -0.9);
    add(wBall, 0xf2f4f8, 0.15, 0.17, 0.15, 0.46, 0.45, -0.34);
  } },
  dragon: { color: 0xc0392b, belly: 0xffd98a, extra(add) {
    for (const s of SIDES) {
      add(wCone, 0xffd23f, 0.13, 0.32, 0.13, s * 0.22, 1.54, -0.04, -s * 0.45);
      for (const [x, y, w, h, turn] of [[0.46, 0.72, 0.34, 0.13, 0.65], [0.5, 0.6, 0.34, 0.11, 0.25], [0.45, 0.5, 0.26, 0.1, -0.15]]) {
        add(wBall, 0x7a1f2b, w, h, 0.05, s * x, y, -0.3, s * turn);
      }
    }
    beadEyes(add);
    for (const [y, z, turn] of [[1.49, 0.06, 0.1], [1.43, -0.22, -0.7], [1.24, -0.39, -1.3]]) add(wCone, 0xffd23f, 0.1, 0.18, 0.15, 0, y, z, [turn, 0, 0]);
  } },
  croc: { color: 0x3d6b35, belly: 0xd9e59a, extra(add) {
    add(wBall, 0x4a7f40, 0.34, 0.14, 0.36, 0, 1.36, 0.42);
    for (const s of SIDES) {
      add(wBall, 0x4a7f40, 0.17, 0.17, 0.15, s * 0.17, 1.47, 0.17);
      add(wBall, 0xffd23f, 0.09, 0.09, 0.05, s * 0.17, 1.48, 0.24);
      add(wBall, DARK, 0.03, 0.07, 0.02, s * 0.17, 1.48, 0.268);
      add(wBall, DARK, 0.04, 0.03, 0.04, s * 0.06, 1.43, 0.54);
      for (const z of [0.36, 0.45, 0.54]) add(wCone, 0xffffff, 0.045, 0.07, 0.035, s * (0.15 - (z - 0.36) * 0.4), 1.29, z, Math.PI);
    }
    for (const [y, z] of [[1.5, -0.08], [1.4, -0.28], [1.24, -0.39]]) for (const x of [-0.08, 0.08]) add(wCone, 0x2a4d24, 0.08, 0.13, 0.09, x, y, z, [-0.7, 0, 0]);
  } },
  eagle: { color: 0x6e4a2a, belly: 0xf4efe6, extra(add) {
    add(wBall, 0xffffff, 0.66, 0.24, 0.5, 0, 1.38, 0.01);            // 흰 머리깃
    beadEyes(add);
    add(wCone, 0xffc400, 0.17, 0.24, 0.14, 0, 1.33, 0.44, [Math.PI / 2 + 0.55, 0, 0]);
    for (const s of SIDES) {
      [[0.42, 0.58, 0.16, 0.36], [0.5, 0.52, 0.12, 0.32], [0.56, 0.46, 0.09, 0.24]].forEach(([x, y, w, h]) => add(wBall, 0x52361e, w, h, 0.09, s * x, y, -0.12, s * 0.55));
    }
  } },
};

export const pajamaColor = (name) => PAJAMAS[name]?.color;

// 머리부터 옷까지. look 은 items.js 의 모양을 합친 것.
export function dress(add, look) {
  const pajama = PAJAMAS[look.pajama];
  if (pajama) {
    add(wBall, pajama.belly, 0.36, 0.4, 0.1, 0, 0.43, 0.245);
    add(hoodSide, pajama.color, 0.84, 0.8, 0.82, 0, 1.08, -0.01);
    add(hoodTop, pajama.color, 0.84, 0.8, 0.82, 0, 1.08, -0.01);
    add(wBall, pajama.color, 0.17, 0.17, 0.22, 0, 0.22, -0.3);                   // 꼬리
    pajama.extra(add);
  } else {
    PATTERNS[look.pattern]?.(add, look.ink);
    if (look.hair) HAIRS[look.hair](add, look.hairColor);
    else add(wBall, 0x4a3222, 0.76, 0.46, 0.74, 0, 1.22, -0.04);
    HATS[look.hat]?.(add);
  }
  if (look.darkSkin) {                                         // 어두운 피부에서도 눈이 보이게
    for (const s of SIDES) add(wBall, 0xffffff, 0.16, 0.18, 0.05, s * 0.13, 1.055, 0.312);
  }
  (EYES[look.eyes] || EYES.normal)(add);
  MASKS[look.mask]?.(add);
  GLASSES[look.glasses]?.(add);
}

// 가방 장식(가방 뒷면은 -z)
const BACK = [0, Math.PI, 0];
export const BAG_DECOS = {
  penguin(add) {
    add(wBall, 0xffffff, 0.34, 0.38, 0.09, 0, 0.5, -0.505);
    for (const s of SIDES) {
      add(wBall, DARK, 0.05, 0.065, 0.02, s * 0.075, 0.6, -0.552);
      add(wBall, 0x232a40, 0.09, 0.3, 0.18, s * 0.29, 0.48, -0.4, s * 0.35);
      add(wBall, 0xf6a821, 0.13, 0.07, 0.1, s * 0.11, 0.28, -0.46);
    }
    add(wCone, 0xf6a821, 0.1, 0.1, 0.07, 0, 0.52, -0.585, [-Math.PI / 2, 0, 0]);
  },
  polar(add) {
    for (const s of SIDES) {
      add(wBall, 0xf4f8fc, 0.18, 0.18, 0.11, s * 0.18, 0.82, -0.44);
      add(wBall, 0xbfd9ea, 0.09, 0.09, 0.03, s * 0.18, 0.82, -0.5);
      add(wBall, DARK, 0.045, 0.06, 0.02, s * 0.08, 0.57, -0.53);
    }
    add(wBall, 0xffffff, 0.2, 0.14, 0.06, 0, 0.47, -0.53);
    add(wBall, DARK, 0.065, 0.05, 0.03, 0, 0.495, -0.565);
    for (const s of SIDES) add(wCone, 0x3f8fd0, 0.1, 0.12, 0.04, s * 0.06, 0.34, -0.535, s * Math.PI / 2);   // 파란 나비 리본
    add(wBall, 0x2a6aa8, 0.05, 0.05, 0.03, 0, 0.34, -0.55);
  },
  camo(add) {
    const colors = [0x3f4a24, 0x8c7a4b, 0x262b17];
    [[-0.17, 0.66], [0.06, 0.62], [0.19, 0.5], [-0.08, 0.34], [0.15, 0.33], [-0.19, 0.46]].forEach(([x, y], i) =>
      add(wBall, colors[i % 3], 0.14, 0.09, 0.02, x, y, -0.493, i * 1.3));
    [[-0.08, 0.47], [0.07, 0.41]].forEach(([x, y], i) => add(wBall, colors[i + 1], 0.11, 0.07, 0.015, x, y, -0.527, i + 0.5));
    for (const s of SIDES) [[0.64, -0.4], [0.5, -0.32], [0.37, -0.42]].forEach(([y, z], i) => add(wBall, colors[(i + (s > 0 ? 1 : 0)) % 3], 0.02, 0.1, 0.13, s * 0.251, y, z));
  },
  soccer(add) {
    add(wBall, 0xffffff, 0.34, 0.34, 0.16, 0, 0.5, -0.52);
    add(wStar, 0x17171d, 0.14, 0.14, 1, 0, 0.5, -0.605, BACK);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 5;
      add(wBall, 0x17171d, 0.05, 0.05, 0.03, Math.cos(a) * 0.13, 0.5 + Math.sin(a) * 0.13, -0.575);
    }
  },
  rocket(add) {
    add(wTube, 0xf4f6fb, 0.15, 0.25, 0.09, 0, 0.5, -0.54);
    add(wCone, 0xe5484d, 0.15, 0.12, 0.09, 0, 0.685, -0.54);
    for (const s of SIDES) add(wCone, 0xe5484d, 0.09, 0.12, 0.05, s * 0.1, 0.4, -0.54, -s * 0.5);
    add(wBall, 0x3f7fe0, 0.08, 0.08, 0.03, 0, 0.53, -0.59);
    add(wCone, 0xffb030, 0.1, 0.13, 0.07, 0, 0.31, -0.54, Math.PI);
  },
  carrot(add) {
    add(wCone, 0xffb054, 0.18, 0.3, 0.07, 0, 0.47, -0.54, Math.PI);
    for (const s of [-1, 0, 1]) add(wCone, 0x46a758, 0.07, 0.15, 0.06, s * 0.06, 0.67, -0.53, -s * 0.6);
  },
  star(add) { add(wStar, 0xffd45c, 0.26, 0.26, 1, 0, 0.5, -0.532, BACK); },
  bear(add) {
    for (const s of SIDES) {
      add(wBall, 0x7d5229, 0.17, 0.17, 0.1, s * 0.18, 0.82, -0.44);
      add(wBall, DARK, 0.045, 0.06, 0.02, s * 0.08, 0.5, -0.53);
    }
    add(wBall, 0xf0d3a8, 0.16, 0.11, 0.05, 0, 0.41, -0.53);
    add(wBall, DARK, 0.06, 0.045, 0.02, 0, 0.43, -0.56);
  },
  wing(add) {
    for (const s of SIDES) {
      [[0.38, 0.68, 0.34, 0.16], [0.43, 0.56, 0.32, 0.14], [0.4, 0.45, 0.24, 0.12]].forEach(([x, y, w, h]) => add(wBall, 0xffffff, w, h, 0.07, s * x, y, -0.4, s * 0.45));
    }
  },
};
