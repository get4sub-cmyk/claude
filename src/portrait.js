// 대기실과 홈 화면에 쓰는 캐릭터 그림. 게임 속 모델을 한 번 찍어 둔다.
import * as THREE from 'three';
import { createCharacter } from './entities.js';
import { dressIce } from './ice.js';
import { lookOf } from './items.js';

const portraits = new Map();
let studio = null;

// 번호마다 늘 같은 옷 색(대기실과 경기에서 같다).
export const shirtColor = (i) => new THREE.Color().setHSL((i * 0.618) % 1, 0.68, 0.56).getHex();
export const colorFor = (p) => shirtColor(p.bot ? 100 + (parseInt(String(p.name).replace(/\D/g, ''), 10) || 0) : p.number);

// view: 'face'(얼굴 가까이) | 'back'(가방이 보이게) | 전신
export function portrait(color, throwing = false, wear = {}, view = '', scale = 1) {
  const key = `${color}:${throwing}:${view}:${scale}:${Object.values(wear || {}).sort()}`;
  if (portraits.has(key)) return portraits.get(key);
  try { return draw(color, throwing, key, wear, view, scale); } catch { return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; }
}

function draw(color, throwing, key, wear, view, scale) {
  if (!studio) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(220, 260);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
    sun.position.set(2, 4, 5);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 220 / 260, 0.1, 20);
    studio = { renderer, scene, camera };
  }
  const face = view === 'face';
  studio.renderer.setSize(220 * scale, 260 * scale);
  studio.camera.position.set(0, 1.28, face ? 2.85 : 3.6);
  studio.camera.lookAt(0, face ? 1.23 : 0.91, 0);          // 모자와 귀까지 담는다
  const ch = createCharacter(color, { x: 0, y: 0, z: 0 }, wear);
  ch.model.rotation.y = view === 'back' ? Math.PI - 0.5 : throwing ? 0.5 : 0.18;
  if (throwing) {                                           // 눈덩이를 들어 올린 자세
    ch.hands[1].position.set(0.48, 1.2, 0.05);
    ch.snowHeld.visible = true;
    ch.snowHeld.position.set(0.5, 1.4, 0.08);
  }
  if (view === 'ice') dressIce(ch, lookOf(wear).ice).block.scale.set(0.85, 1.15, 0.85);   // 상점의 얼음 견본
  studio.scene.add(ch.group);
  studio.renderer.render(studio.scene, studio.camera);
  const url = studio.renderer.domElement.toDataURL();
  studio.scene.remove(ch.group);
  portraits.set(key, url);
  return url;
}
