// 수치 모음. 밸런스와 화면 설정은 이 파일만 고친다.
export const CONFIG = {
  floorHeight: 4.0,
  slabThickness: 0.3,
  wallThickness: 0.3,

  camera: { fov: 45, offset: { x: 0, y: 17, z: 13 }, followSpeed: 6, panSpeed: 12 },

  prop: {
    desk:    { w: 1.4, d: 0.9, h: 0.8 },
    chair:   { w: 0.6, d: 0.6, h: 0.45 },
    teacher: { w: 2.4, d: 1.0, h: 0.9 },
    locker:  { w: 0.6, d: 3.0, h: 2.2 },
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
