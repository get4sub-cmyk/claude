// Canvas로 만드는 프로시저럴 텍스처. 면적이 큰 곳에만 쓴다.
import * as THREE from 'three';

const SIZE = 256;
const cache = new Map();

function makeCanvas(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// 새로고침해도 무늬가 같도록 고정된 난수를 쓴다.
function seeded(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function sign(g, w, h, back, title, sub, color) {
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.fillStyle = color;
  g.font = 'bold 60px sans-serif';
  g.fillText(title, w / 2, h * 0.5);
  g.font = '28px sans-serif';
  g.fillText(sub, w / 2, h * 0.79);
}

const painters = {
  wood(g, w, h) {
    const rand = seeded(11);
    const plank = h / 8;
    for (let i = 0; i < 8; i++) {
      const offset = rand() * w;
      for (const start of [offset - w, offset]) {
        g.fillStyle = `hsl(30, 48%, ${56 + ((i * 37) % 12)}%)`;
        g.fillRect(start, i * plank, w, plank);
        g.fillStyle = 'rgba(70,40,15,.45)';
        g.fillRect(start, i * plank, 2, plank);
      }
      g.fillStyle = 'rgba(70,40,15,.4)';
      g.fillRect(0, i * plank, w, 2);
    }
  },
  tile(g, w, h) {
    const n = 4;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g.fillStyle = (x + y) % 2 ? '#d9ddd6' : '#c3cbc4';
        g.fillRect((x * w) / n, (y * h) / n, w / n, h / n);
        g.strokeStyle = '#9aa49d';
        g.strokeRect((x * w) / n, (y * h) / n, w / n, h / n);
      }
    }
  },
  wall(g, w, h) {
    const rand = seeded(23);
    g.fillStyle = '#f3ead8';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(150,130,100,${rand() * 0.12})`;
      g.fillRect(rand() * w, rand() * h, 2, 2);
    }
    g.fillStyle = '#9fc7b5';        // 아래쪽 색 띠
    g.fillRect(0, h * 0.72, w, h * 0.28);
  },
  parquet(g, w, h) {            // 가로·세로가 번갈아 놓인 마루
    const n = 4, s = w / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = `hsl(36, 42%, ${66 + ((x * 3 + y * 5 + i * 7) % 11)}%)`;
          const across = (x + y) % 2;
          g.fillRect(x * s + (across ? 0 : i * s / 4), y * s + (across ? i * s / 4 : 0),
            across ? s - 1 : s / 4 - 1, across ? s / 4 - 1 : s - 1);
        }
      }
    }
  },
  wallWarm(g, w, h) {
    g.fillStyle = '#fbe9cf';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9a58a';
    g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = '#fff3e0';
    for (let x = 16; x < w; x += 32) g.fillRect(x, h * 0.72, 4, h * 0.28);
  },
  whiteboard(g, w, h) {
    g.fillStyle = '#f7f9fb';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.fillStyle = '#1f5fbf';
    g.font = 'bold 52px sans-serif';
    g.fillText('모둠 활동 시간', w / 2, h * 0.45);
    g.fillStyle = '#d9453f';
    g.font = '28px sans-serif';
    g.fillText('발표 순서: 3 → 1 → 2', w / 2, h * 0.76);
  },
  timetable(g, w, h) {
    g.fillStyle = '#fffdf2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d6a4f'; g.textAlign = 'center'; g.font = 'bold 34px sans-serif';
    g.fillText('우리 반 시간표', w / 2, 42);
    const colors = ['#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff'];
    for (let col = 0; col < 5; col++) {
      for (let row = 0; row < 5; row++) {
        g.fillStyle = colors[(col + row * 2) % 5];
        g.fillRect(14 + col * 47, 62 + row * 37, 42, 32);
      }
    }
  },
  rules(g, w, h) {
    g.fillStyle = '#fff1e6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c0392b'; g.textAlign = 'center'; g.font = 'bold 34px sans-serif';
    g.fillText('우리의 약속', w / 2, 48);
    g.fillStyle = '#333333'; g.font = '26px sans-serif';
    ['먼저 인사하기', '고운 말 쓰기', '차례 지키기', '정리 정돈하기'].forEach((line, i) => g.fillText(line, w / 2, 100 + i * 42));
  },
  musicBoard(g, w, h) { sign(g, w, h, '#2f5d46', '♪ 음악실 ♬', '즐겁게 노래해요', '#ffffff'); },
  scienceBoard(g, w, h) { sign(g, w, h, '#1d4e6b', '과학실', '보안경을 쓰고 실험해요', '#ffffff'); },
  classBoard(g, w, h) { sign(g, w, h, '#2f5d46', '2학년 1반', '서로 돕는 우리', '#ffffff'); },
  computerBoard(g, w, h) { sign(g, w, h, '#37306b', '컴퓨터실', '음식물 반입 금지', '#ffffff'); },
  artBoard(g, w, h) { sign(g, w, h, '#3b3b52', '미술실', '물감은 제자리에', '#ffd166'); },
  broadcastBoard(g, w, h) { sign(g, w, h, '#6b2f3a', '방송실', 'ON AIR', '#ffffff'); },
  englishBoard(g, w, h) { sign(g, w, h, '#1f5c63', '영어실', 'Hello, friends!', '#ffffff'); },
  class3Board(g, w, h) { sign(g, w, h, '#2f5d46', '3학년 1반', '스스로 하는 우리', '#ffffff'); },
  gymBoard(g, w, h) { sign(g, w, h, '#37306b', '체육관', '바닥이 미끄러워요!', '#ffd166'); },
  class4Board(g, w, h) { sign(g, w, h, '#2f5d46', '4학년 1반', '함께 크는 우리', '#ffffff'); },
  libraryBoard(g, w, h) { sign(g, w, h, '#5a3d2b', '도서실', '쉿! 조용히', '#ffffff'); },
  board(g, w, h) {
    g.fillStyle = '#2f5d46';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.textAlign = 'center';
    g.font = 'bold 56px sans-serif';
    g.fillText('눈싸움 대난투!', w / 2, h * 0.5);
    g.font = '28px sans-serif';
    g.fillText('복도에서는 뛰지 않기', w / 2, h * 0.78);
  },
};

// repeatX, repeatY만큼 반복하는 텍스처를 돌려준다. 같은 조건이면 재사용한다.
export function getTexture(name, repeatX = 1, repeatY = 1) {
  const key = `${name}:${repeatX}:${repeatY}`;
  if (cache.has(key)) return cache.get(key);

  if (!cache.has(name)) {
    const [w, h] = /board/i.test(name) ? [512, 192] : [SIZE, SIZE];
    cache.set(name, makeCanvas(w, h, painters[name]));
  }
  const texture = cache.get(name).clone();
  texture.repeat.set(repeatX, repeatY);
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}
