// QR코드 만들기(바이트 모드, 오류 정정 M, 버전 1~6: 106바이트까지). 초대 주소용.
const QR_SPEC = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]];   // [데이터, 블록당 정정, 블록 수]

function gfMul(a, b) {
  let r = 0;
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ ((r >>> 7) * 0x11d);
    r ^= ((b >>> i) & 1) * a;
  }
  return r;
}

function reedSolomon(data, length) {
  const divisor = new Array(length).fill(0);
  divisor[length - 1] = 1;
  let root = 1;
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < length; j++) divisor[j] = gfMul(divisor[j], root) ^ (divisor[j + 1] || 0);
    root = gfMul(root, 2);
  }
  const rest = new Array(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    divisor.forEach((c, i) => { rest[i] ^= gfMul(c, factor); });
  }
  return rest;
}

// 결과: true(검은 칸)의 정사각 배열. 너무 길면 null.
export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = QR_SPEC.findIndex((s) => s && bytes.length + 2 <= s[0]);
  if (version < 0) return null;
  const [capacity, ecLength, blocks] = QR_SPEC[version];
  const bits = [];
  const put = (value, count) => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, 8);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, capacity * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const size = capacity / blocks;
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size));
  const checks = parts.map((part) => reedSolomon(part, ecLength));
  const words = [];
  for (let i = 0; i < size; i++) parts.forEach((p) => words.push(p[i]));
  for (let i = 0; i < ecLength; i++) checks.forEach((c) => words.push(c[i]));

  const n = version * 4 + 17;
  const grid = Array.from({ length: n }, () => new Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, dark) => { grid[y][x] = !!dark; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {                // 위치 찾기 무늬
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  if (version > 1) {                                                        // 정렬 무늬
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(n - 7 + dx, n - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  let rem = 0;                                                              // 형식 정보(M, 마스크 0)
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const format = rem ^ 0x5412;
  const bit = (i) => (format >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, 1);

  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {                         // 오른쪽부터 지그재그로 채운다
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - v : v;
        if (fixed[y][x]) continue;
        const dark = k < words.length * 8 && (words[k >>> 3] >>> (7 - (k & 7))) & 1;
        k += 1;
        grid[y][x] = !!(dark ^ ((x + y) % 2 === 0));
      }
    }
  }
  return grid;
}

export function drawQr(canvas, text) {
  const grid = qrMatrix(text);
  if (!grid) return false;
  const scale = 8, quiet = 4;
  canvas.width = canvas.height = (grid.length + quiet * 2) * scale;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  grid.forEach((row, y) => row.forEach((dark, x) => { if (dark) g.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale); }));
  return true;
}
