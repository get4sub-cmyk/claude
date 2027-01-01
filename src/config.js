// 수치 모음. 밸런스와 화면 설정은 이 파일만 고친다.
export const CONFIG = {
  floorHeight: 4.0,
  slabThickness: 0.3,
  wallThickness: 0.3,
  gravity: 25,
  fixedStep: 1 / 60,
  character: { radius: 0.4, height: 1.4, speed: 6, jumpVelocity: 7.5, stepUp: 0.3 },
  spawn: { x: -11, y: 0, z: 4.5 },

  camera: { fov: 45, offset: { x: 0, y: 10.5, z: 8 }, zoom: { min: 0.7, max: 1.7, step: 0.1 }, followSpeed: 6 },

  prop: {
    desk:    { w: 1.4, d: 0.9, h: 0.8 },
    chair:   { w: 0.6, d: 0.6, h: 0.45 },
    teacher: { w: 2.4, d: 1.0, h: 0.9 },
    locker:  { w: 0.6, d: 3.0, h: 2.2 },
    bookshelf: { w: 0.6, d: 2.4, h: 1.8 },
    cleaning:  { w: 1.0, d: 0.7, h: 1.9 },
    bins:      { w: 1.9, d: 0.6, h: 0.8 },
    plant:     { w: 0.7, d: 0.7, h: 0.6 },
    water:     { w: 0.8, d: 0.7, h: 1.4 },
    bench:     { w: 2.6, d: 0.7, h: 0.5 },
    extinguisher: { w: 0.4, d: 0.4, h: 0.8 },
    shoeRack:  { w: 3.0, d: 0.5, h: 0.8 },
    coatRack:  { w: 0.8, d: 0.8, h: 1.8 },
    umbrellas: { w: 0.5, d: 0.5, h: 0.6 },
    cushion:   { w: 0.8, d: 0.8, h: 0.2 },
    easel:     { w: 1.0, d: 0.6, h: 1.6 },
  },

  color: {
    sky: 0xbfe3f5,
    deskTop: 0xd9a066,
    metal: 0x7d8790,
    chair: 0x4f8fd9,
    teacher: 0x8a5a3b,
    locker: 0x6fae8c,
    wallCap: 0x8d7b68,
    boardFrame: 0x9b6b43,
  },
};
