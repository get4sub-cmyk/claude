// 멸망전: 역할과 R 스킬, 발밑 역할 마커
import * as THREE from 'three';

export const JOBS = {
  tank:     { icon: '🛡️', name: '탱커',   skill: '눈벽 세우기',  tip: '눈덩이 5번, 거대 눈덩이 2번에 깨지고 30초 뒤 녹아요' },
  healer:   { icon: '❤️', name: '힐러',   skill: '우리 팀 회복', tip: '우리 팀 모두의 체력을 가득 채워요' },
  assassin: { icon: '🧊', name: '암살자', skill: '얼음 큐브',    tip: '맞으면 바로 얼어요. 눈벽과 건물 벽에는 막혀요' },
  normal:   { icon: '✚',  name: '일반인', skill: '체력 한 칸',   tip: '내 체력을 20 채워요' },
};
export const ROLE_MARKS = ['tank', 'healer', 'assassin'];

// 섞은 뒤 나눠 준다. 3명 이하면 일반인 없이 탱커·힐러·암살자 가운데서 겹치지 않게
export function assignJobs(teams, random = Math.random) {
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [list[i], list[k]] = [list[k], list[i]];
    }
    return list;
  };
  const jobs = [];
  for (const key of new Set(teams)) {
    const members = shuffle(teams.map((t, i) => (t === key ? i : -1)).filter((i) => i >= 0));
    const marks = members.length <= ROLE_MARKS.length ? shuffle([...ROLE_MARKS]) : ROLE_MARKS;
    members.forEach((index, n) => { jobs[index] = marks[n] || 'normal'; });
  }
  return jobs;
}

// 발밑 마커. 일반인은 원래 팀 고리를 쓴다.
const flat = (outline) => {
  const shape = new THREE.Shape();
  outline(shape, 1);
  const hole = new THREE.Path();
  outline(hole, 0.66);
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape, 12).rotateX(-Math.PI / 2);
};
const shieldShape = flat((p, s) => {
  p.moveTo(-0.8 * s, 0.72 * s);
  p.quadraticCurveTo(0, 0.95 * s, 0.8 * s, 0.72 * s);
  p.lineTo(0.78 * s, 0);
  p.quadraticCurveTo(0.6 * s, -0.7 * s, 0, -1.02 * s);
  p.quadraticCurveTo(-0.6 * s, -0.7 * s, -0.78 * s, 0);
  p.lineTo(-0.8 * s, 0.72 * s);
});
const heartShape = flat((p, s) => {
  p.moveTo(0, -0.95 * s);
  p.bezierCurveTo(-1.5 * s, 0.05 * s, -0.75 * s, 1.2 * s, 0, 0.45 * s);
  p.bezierCurveTo(0.75 * s, 1.2 * s, 1.5 * s, 0.05 * s, 0, -0.95 * s);
});
const bar = new THREE.BoxGeometry(1, 1, 1);
const iceGlass = new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.3, depthWrite: false });
function cubeMark(paint) {                                   // 정육면체 얼음: 모서리 12개와 옅은 얼음
  const group = new THREE.Group();
  const size = 1.15, high = 0.55, edge = 0.07;
  const add = (w, h, d, x, y, z, material = paint) => {
    const mesh = new THREE.Mesh(bar, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    add(size, edge, edge, 0, high / 2 + a * high / 2, b * size / 2);
    add(edge, edge, size, b * size / 2, high / 2 + a * high / 2, 0);
    add(edge, high, edge, a * size / 2, high / 2, b * size / 2);
  }
  add(size, high, size, 0, high / 2, 0, iceGlass);
  return group;
}
export function jobMark(job, paint) {
  if (job === 'assassin') return cubeMark(paint);
  const geometry = job === 'tank' ? shieldShape : job === 'healer' ? heartShape : null;
  return geometry && new THREE.Mesh(geometry, paint);
}
