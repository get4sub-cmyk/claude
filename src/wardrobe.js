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

const PATTERNS = {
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
};

const HATS = {
  beanie(add) {
    add(wBall, 0xe5484d, 0.8, 0.5, 0.78, 0, 1.33, -0.02);
    add(wTube, 0xffffff, 0.8, 0.09, 0.79, 0, 1.28, -0.02);
    add(wBall, 0xffffff, 0.2, 0.2, 0.2, 0, 1.6, -0.02);
  },
  cap(add) {
    add(wBall, 0x3f7fe0, 0.79, 0.42, 0.77, 0, 1.34, -0.03);
    add(wBox, 0x2a5aa8, 0.42, 0.05, 0.3, 0, 1.29, 0.42);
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
