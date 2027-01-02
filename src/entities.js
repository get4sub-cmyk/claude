// 캐릭터 모델(기본 도형)과 상태
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createGiantSnowball } from './combat.js';
import { mergeParts } from './merge.js';
import { lookOf } from './items.js';
import { dress, pajamaColor, BAG_DECOS } from './wardrobe.js';

const ballGeometry = new THREE.SphereGeometry(0.5, 20, 14);
const bodyGeometry = new THREE.CapsuleGeometry(0.28, 0.24, 4, 16);
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);

const skins = new Map();
const skin = (color) => {
  if (!skins.has(color)) skins.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  return skins.get(color);
};
const auraMaterial = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.35, depthWrite: false });
const gooMaterial = new THREE.MeshBasicMaterial({ color: 0xc98a12, transparent: true, opacity: 0.8, depthWrite: false });
const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
const torsos = new Map();                                // 같은 차림은 한 번만 만든다

// 몸통·머리·가방처럼 따로 움직이지 않는 부분은 하나로 합친다.
function torso(shirtColor, look) {
  const key = JSON.stringify([shirtColor, look.bag, look.deco, look.hat, look.hair, look.hairColor, look.eyes, look.glasses, look.mask, look.pattern, look.ink, look.pajama, look.skin]);
  if (torsos.has(key)) return torsos.get(key);
  const pieces = [];
  const add = (geometry, color, w, h, d, x, y, z, turn = 0) => {
    const euler = Array.isArray(turn) ? new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ') : new THREE.Euler(0, 0, turn);
    pieces.push({ geometry, color: new THREE.Color(color), matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(w, h, d)) });
  };
  const bag = look.bag ?? 0xf2a93b, trim = look.trim ?? 0xc97f1d;
  add(bodyGeometry, shirtColor, 1, 1, 1, 0, 0.48, 0);
  add(ballGeometry, look.skin ?? 0xffd9b3, 0.72, 0.68, 0.68, 0, 1.05, 0);              // 머리
  for (const s of [-1, 1]) {
    add(ballGeometry, 0xff9a9a, 0.11, 0.07, 0.04, s * 0.22, 0.94, 0.30);  // 볼
    add(boxGeometry, 0x8a5a14, 0.07, 0.4, 0.04, s * 0.17, 0.57, 0.27);    // 어깨끈
  }
  add(boxGeometry, bag, 0.5, 0.46, 0.24, 0, 0.52, -0.37);            // 눈덩이 가방
  add(boxGeometry, trim, 0.54, 0.08, 0.28, 0, 0.75, -0.37);           // 가방 입구
  add(boxGeometry, trim, 0.3, 0.18, 0.05, 0, 0.44, -0.5);             // 앞주머니
  BAG_DECOS[look.deco]?.(add);
  dress(add, look);                                                   // 옷 무늬·머리·얼굴·모자
  torsos.set(key, mergeParts(pieces));
  return torsos.get(key);
}

function part(parent, geometry, color, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(geometry, skin(color));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// 신발 장식. 좌표는 발 크기에 대한 비율이라 앞이 z +0.5, 위가 y +0.5 이다.
function shoeDeco(foot, kind) {
  const ball = (color, w, h, d, x, y, z) => part(foot, ballGeometry, color, w, h, d, x, y, z);
  const box = (color, w, h, d, x, y, z, turn = 0) => { part(foot, boxGeometry, color, w, h, d, x, y, z).rotation.y = turn; };
  if (kind === 'bolt') {
    box(0xffd60a, 0.16, 0.08, 0.34, 0.07, 0.5, -0.08, 0.5);
    box(0xffd60a, 0.34, 0.08, 0.13, 0, 0.51, 0.08, 0.15);
    box(0xffd60a, 0.14, 0.08, 0.34, -0.07, 0.49, 0.24, 0.5);
    return;
  }
  if (kind === 'flame') {
    for (const [x, z, s] of [[0, 0.3, 1], [-0.22, 0.14, 0.75], [0.22, 0.14, 0.75]]) {
      ball(0xff7a00, 0.22 * s, 0.2, 0.5 * s, x, 0.44, z);
      ball(0xffd60a, 0.11 * s, 0.22, 0.3 * s, x, 0.46, z + 0.06);
    }
  }
  for (const s of [-1, 1]) {
    if (kind === 'bunny') ball(0xffc2d6, 0.24, 0.9, 0.2, s * 0.22, 0.55, 0.22);
    else if (kind === 'bear') ball(0x6b4526, 0.34, 0.42, 0.22, s * 0.28, 0.42, 0.3);
    else if (kind === 'flame') ball(0xff7a00, 0.16, 0.34, 0.6, s * 0.46, 0.08, -0.1);
    else if (kind === 'rocket') {
      ball(0xe5484d, 0.16, 0.7, 0.34, s * 0.5, 0.2, -0.22);
      ball(0x39424f, 0.3, 0.44, 0.2, s * 0.2, 0.05, -0.52);
      ball(0xffb020, 0.18, 0.28, 0.34, s * 0.2, 0.05, -0.74);
    } else if (kind === 'shark') {
      ball(0x17171d, 0.16, 0.24, 0.12, s * 0.28, 0.4, 0.22);
    }
  }
  if (kind === 'dino') for (const x of [-0.28, 0, 0.28]) ball(0xffffff, 0.17, 0.26, 0.24, x, 0.02, 0.52);
  if (kind === 'penguin') for (const x of [-0.36, 0, 0.36]) ball(0xf6a821, 0.44, 0.34, 0.6, x, -0.26, 0.48);
  if (kind === 'polar') {
    for (const x of [-0.26, 0, 0.26]) ball(0x39424f, 0.13, 0.17, 0.16, x, 0.06, 0.52);
    ball(0x7cc4ee, 1.06, 0.18, 1.06, 0, 0.32, -0.04);
  }
  if (kind === 'shark') {
    box(0x47698f, 0.1, 0.6, 0.3, 0, 0.6, -0.12);
    box(0x5a1620, 0.66, 0.16, 0.08, 0, -0.02, 0.48);
    for (const x of [-0.24, -0.08, 0.08, 0.24]) ball(0xffffff, 0.11, 0.18, 0.1, x, 0.08, 0.52);
  }
}

// 장갑 장식. 좌표는 손 크기에 대한 비율이고, s는 몸 바깥쪽(왼손 -1, 오른손 1)이다.
function gloveDeco(hand, s, color, kind) {
  const ball = (c, w, h, d, x, y, z) => part(hand, ballGeometry, c, w, h, d, x, y, z);
  const box = (c, w, h, d, x, y, z) => part(hand, boxGeometry, c, w, h, d, x, y, z);
  const cuff = { boxing: 0xf4f4f4, ski: 0xf28c28, robot: 0x39424f, flame: 0xff7a00, penguin: 0xffffff, polar: 0x7cc4ee }[kind] ?? 0xf4f4f4;
  ball(color, 0.44, 0.5, 0.5, -s * 0.44, 0.02, 0.24);                    // 엄지
  ball(cuff, 0.86, 0.3, 0.86, 0, 0.44, 0);                               // 손목
  if (kind === 'stripe') for (const y of [-0.22, 0.12]) ball(0xffffff, 1.04, 0.14, 1.04, 0, y, 0);
  if (kind === 'snow') for (const [w, h] of [[0.5, 0.12], [0.12, 0.5]]) { box(0xffffff, 0.08, h, w, s * 0.5, 0, 0); box(0xffffff, w, h, 0.08, 0, 0, 0.5); }
  if (kind === 'bear' || kind === 'cat') {                                // 발바닥 무늬
    const pad = kind === 'bear' ? 0xf2d2a9 : 0xff8fc0;
    ball(pad, 0.46, 0.4, 0.14, 0, -0.14, 0.46);
    for (const x of [-0.26, 0, 0.26]) ball(pad, 0.18, 0.18, 0.14, x, 0.18, 0.46);
  }
  if (kind === 'dino') for (const x of [-0.28, 0, 0.28]) ball(0xffffff, 0.18, 0.44, 0.2, x, -0.44, 0.32);
  if (kind === 'penguin') {                                               // 납작하고 긴 날개
    ball(color, 0.72, 1.5, 1.04, s * 0.16, -0.3, 0);
    ball(0xffffff, 0.42, 1.0, 0.24, s * 0.12, -0.26, 0.46);
  }
  if (kind === 'polar') {
    ball(0x9fc9e4, 0.46, 0.4, 0.14, 0, -0.14, 0.46);
    for (const x of [-0.26, 0, 0.26]) { ball(0x9fc9e4, 0.18, 0.18, 0.14, x, 0.18, 0.46); ball(0x39424f, 0.1, 0.2, 0.14, x, -0.46, 0.28); }
  }
  if (kind === 'boxing') ball(color, 1.24, 1.14, 1.32, 0, -0.1, 0.08);
  if (kind === 'ski') ball(0xdfe6ee, 1.04, 0.14, 1.04, 0, 0.05, 0);
  if (kind === 'robot') {
    box(0x6d7887, 0.86, 0.22, 0.86, 0, -0.2, 0);
    ball(0x35d6ff, 0.3, 0.3, 0.16, 0, 0.1, 0.48);
    for (const x of [-0.24, 0.24]) box(0x6d7887, 0.2, 0.42, 0.24, x, -0.5, 0.14);
  }
  if (kind === 'flame') for (const [x, z, h] of [[0, 0.44, 0.8], [s * 0.44, 0.1, 0.7], [0, -0.4, 0.6]]) {
    ball(0xff7a00, 0.34, h, 0.24, x, -0.02, z);
    ball(0xffd60a, 0.18, h * 0.55, 0.28, x, -0.12, z);
  }
}

// 모델의 앞쪽은 +z
export function createCharacter(shirtColor, spawn, wear) {
  const look = lookOf(wear);
  const group = new THREE.Group();
  const model = new THREE.Group();
  group.add(model);

  const suit = pajamaColor(look.pajama);                          // 잠옷은 옷·손·발까지 같은 색
  model.add(new THREE.Mesh(torso(suit ?? look.shirt ?? shirtColor, look), bodyMaterial));
  const feet = [-1, 1].map((s) => part(model, ballGeometry, look.shoes ?? suit ?? 0x333a55, 0.24, 0.18, 0.34, s * 0.16, 0.09, 0.04));
  const size = look.glove === undefined ? 0.18 : 0.25;                  // 장갑을 끼면 손이 조금 커 보인다(판정과 무관)
  const hands = [-1, 1].map((s) => part(model, ballGeometry, look.glove ?? suit ?? look.skin ?? 0xffd9b3, size, size, size, s * 0.36, 0.55, 0));
  if (look.glove !== undefined) hands.forEach((h, i) => gloveDeco(h, i ? 1 : -1, look.glove, look.grip));

  for (const foot of look.toe ? feet : []) shoeDeco(foot, look.toe);

  // 가방 위의 눈덩이는 남은 탄 수만큼 보인다.
  const stock = [-0.18, 0, 0.18].map((x, i) =>
    part(model, ballGeometry, 0xf4fbff, 0.23, 0.2, 0.23, x, i === 1 ? 0.91 : 0.86, -0.46));
  const snowHeld = part(model, ballGeometry, 0xf4fbff, 0.26, 0.24, 0.26, 0, 0, 0);   // 손에 쥔 눈덩이
  snowHeld.visible = false;

  const aura = new THREE.Mesh(ballGeometry, auraMaterial);          // 무적 방울
  aura.scale.set(1.5, 1.9, 1.5);
  aura.position.y = 0.8;
  const goo = new THREE.Mesh(ballGeometry, gooMaterial);            // 발에 붙은 끈적이
  goo.scale.set(0.95, 0.16, 0.95);
  goo.position.y = 0.06;
  aura.visible = goo.visible = false;
  group.add(aura, goo);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(CONFIG.character.radius, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;

  return {
    group, model, feet, hands, shadow, aura, goo,
    team: '', dead: false, down: 0, ring: null,          // 팀전: 팀, 얼음 시간이 끝났는지, 발밑 팀 표시
    giant: false, charge: 0, big: null,                  // 거대 눈덩이
    power: 0, ball: '',                                  // 남은 강화 눈덩이, 눈덩이 꾸미기
    fx: { shield: 0, range: 0, speed: 0, slow: 0 },      // 아이템 효과의 남은 시간
    pos: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
    vel: new THREE.Vector3(),
    grounded: true,
    facing: 0,
    walk: 0,
    home: { ...spawn },
    hp: CONFIG.combat.maxHp,
    stun: 0,                                             // 맞아서 조작할 수 없는 시간
    invulnerable: 0,
    throwing: 0,                                         // 던지는 동작의 남은 시간
    ammo: CONFIG.combat.magazine,
    snowHeld,
    stock,
  };
}

// 세력전: 왕의 머리 위 금관
const crownBand = new THREE.CylinderGeometry(0.27, 0.24, 0.16, 16, 1, true);
const crownTip = new THREE.ConeGeometry(0.075, 0.2, 8);
const crownGem = new THREE.SphereGeometry(0.05, 8, 6);
const gold = new THREE.MeshStandardMaterial({ color: 0xffd23c, metalness: 0.5, roughness: 0.3, emissive: 0x7a5a00, side: THREE.DoubleSide });
const ruby = new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0x66000f });
export function createCrown() {
  const crown = new THREE.Group();
  crown.add(new THREE.Mesh(crownBand, gold));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip = new THREE.Mesh(crownTip, gold);
    tip.position.set(Math.sin(a) * 0.23, 0.16, Math.cos(a) * 0.23);
    crown.add(tip);
  }
  const gem = new THREE.Mesh(crownGem, ruby);
  gem.position.set(0, 0, 0.27);
  crown.add(gem);
  crown.position.y = 1.72;
  return crown;
}

// 던지기: 팔을 뒤로 젖혔다가(준비) 앞으로 휘두르고 몸을 숙인다.
function animateThrow(ch) {
  const { throwTime, release } = CONFIG.combat;
  const hand = ch.hands[1];
  hand.position.x = 0.36;
  ch.snowHeld.visible = false;
  if (ch.throwing <= 0 || ch.stun > 0 || ch.hp <= 0) return;
  const t = throwTime - ch.throwing;
  if (t < release) {                                     // 준비
    const k = t / release;
    hand.position.set(0.44, 0.55 + 0.7 * k, -0.42 * k);
    ch.model.rotation.x = -0.25 * k;
    ch.snowHeld.visible = true;
    ch.snowHeld.position.copy(hand.position).y += 0.16;
  } else {                                               // 휘두르고 되돌아오기
    const k = (t - release) / (throwTime - release);
    const swing = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2);
    const back = Math.max(0, (k - 0.5) * 2);
    hand.position.set(0.44 - 0.08 * back, (1.25 - 0.55 * swing) * (1 - back) + 0.55 * back, (-0.42 + 0.95 * swing) * (1 - back));
    ch.model.rotation.x = (-0.25 + 0.6 * swing) * (1 - back);
  }
}

// 물리 상태를 화면에 반영한다.
export function drawCharacter(ch, ground, dt) {
  const speed = Math.hypot(ch.vel.x, ch.vel.z);
  if (speed > 0.1 && ch.stun <= 0) ch.facing = Math.atan2(ch.vel.x, ch.vel.z);
  const turn = Math.atan2(Math.sin(ch.facing - ch.model.rotation.y), Math.cos(ch.facing - ch.model.rotation.y));
  if (ch.stun > 0) {                                     // 맞으면 빙글빙글
    ch.model.rotation.y += 18 * dt;
    ch.model.rotation.z = 0.35;
  } else {
    ch.model.rotation.y += turn * Math.min(1, (ch.throwing > 0 ? 25 : 9) * dt);
    ch.model.rotation.z = 0;
  }
  ch.model.rotation.x = 0;
  ch.model.visible = ch.invulnerable <= 0 || ch.stun > 0 || Math.floor(ch.invulnerable * 12) % 2 === 0;

  ch.walk = speed > 0.1 && ch.grounded ? ch.walk + dt * 14 : 0;
  const swing = Math.sin(ch.walk);
  ch.feet.forEach((f, i) => { f.position.z = 0.04 + (i ? -swing : swing) * 0.16; });
  ch.hands.forEach((h, i) => {
    h.position.z = (i ? swing : -swing) * 0.16;
    h.position.y = ch.grounded ? 0.55 : 0.85;            // 점프하면 만세
  });
  ch.model.position.y = Math.abs(swing) * 0.05;
  ch.stock.forEach((ball, i) => { ball.visible = i < ch.ammo; });
  animateThrow(ch);

  const { show, charge, size } = CONFIG.giant;
  const grown = ch.giant ? 1 : ch.charge > show ? Math.min(1, (ch.charge - show) / (charge - show)) : 0;
  if (grown > 0 || (!ch.giant && ch.charge > show)) {
    if (!ch.big) { ch.big = createGiantSnowball(); ch.model.add(ch.big); }
    ch.big.scale.setScalar(size * (0.3 + 0.7 * grown));
    ch.big.position.set(0, 0.7, 1.05);                   // 몸 앞에 안고 다닌다
    ch.big.visible = true;
    ch.hands.forEach((h) => { h.position.z = 0.4; h.position.y = 0.75; });
  } else if (ch.big) ch.big.visible = false;
  ch.aura.visible = ch.fx.shield > 0;
  ch.goo.visible = ch.fx.slow > 0;
  ch.group.position.copy(ch.pos);
  ch.shadow.visible = Number.isFinite(ground);
  if (ch.shadow.visible) {
    ch.shadow.position.set(ch.pos.x, ground + 0.03, ch.pos.z);
    ch.shadow.scale.setScalar(Math.max(0.4, 1 - (ch.pos.y - ground) * 0.3));
  }
}

// 탈출전: 출입문에 걸린 자물쇠
export function createPadlock(color) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3, emissive: color, emissiveIntensity: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.2), paint);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 20, Math.PI), paint);
  loop.position.y = 0.25;
  const hole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.22), new THREE.MeshBasicMaterial({ color: 0x222222 }));
  group.add(body, loop, hole);
  return group;
}
