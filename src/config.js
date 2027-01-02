// 수치 모음. 밸런스와 화면 설정은 이 파일만 고친다.
export const CONFIG = {
  gameUrl: 'https://school-brawl.vercel.app/', // 배포한 게임 주소(QR 초대에 쓴다)
  // 공개용 주소와 키(브라우저에 넣어도 되는 값). 데이터는 supabase/schema.sql의 함수로만 접근한다.
  supabase: { url: 'https://accabenydpyevogjrflh.supabase.co', key: 'sb_publishable_o-lHBVdOBWMf-D8NCtN9ww_Vi4G8K6l' },
  floorHeight: 4.0,
  slabThickness: 0.3,
  wallThickness: 0.3,
  gravity: 25,
  fixedStep: 1 / 60,
  matchTime: 240,                                            // 한 판 시간(초)
  gameSpeed: 0.9,                                            // 전체 속도감
  character: { radius: 0.4, height: 1.4, speed: 5.4, jumpVelocity: 7.5, stepUp: 0.3 },
  spawn: { x: -11, y: 0, z: 4.5 },
  dummySpawn: { x: 8, y: 0, z: 4.5 },                       // 봇이 시작하는 곳
  bot: {
    startDelay: 1.5, speed: 0.75,                            // 시작 대기(초), 플레이어 대비 속도
    think: 0.35,                                             // 길을 다시 찾는 간격
    keepNear: 4, shootRange: 6,                             // 유지하려는 거리, 던지는 거리
    interval: [1.0, 1.8], aimError: 0.1,
    sight: 13, memory: 6, wander: 8, itemSight: 14, giantChance: 0.2,                         // 시야 거리, 놓친 뒤 쫓는 시간(초), 배회 범위                     // 던지는 간격(초), 조준 오차(라디안)
  },
  combat: {
    maxHp: 100, damage: 20,
    magazine: 3, reload: 1.2, cooldown: 0.4,                  // 탄창, 1발 재장전(초), 던지는 간격
    throwTime: 0.36, release: 0.12, stopTime: 0.18,                          // 던지는 동작 길이, 손에서 떠나는 시점
    chest: 0.8, levelAim: 0.3, snapRadius: 0.8,              // 겨누는 높이, 수평으로 치는 높이 차, 상대 인식 범위
    ballSpeed: 18, ballRange: 7, ballRadius: 0.22, muzzle: 0.95,
    knockback: 9, lift: 4, airLift: 4, friction: 5,
    stun: 0.45, invulnerable: 0.6,
  },

  gym: {                                                     // 4층 체육관
    y: 12, x: [-19.8, -2.2], z: [-11.8, 1.8],
    grip: 2.2, slide: 1.6,                                   // 미끄럼: 방향이 바뀌는 빠르기, 밀려날 때 마찰
    balls: [[-15, -6], [-11, -2], [-7, -7], [-13, -9], [-6, -3]],
    ballRadius: 0.3, ballFriction: 0.25, kick: 9, bumpSpeed: 4.5,
  },
  lab: {                                                     // 1층 과학실
    floorY: 0, y: 0.85,
    beakers: [[1.2, 12.8], [1.2, 17], [5, 12.8], [5, 17], [8.8, 12.8], [8.8, 17]],
    puddleRadius: 1.7, puddleTime: 6, respawn: 12, slow: 0.5,
  },

  giant: {                                                   // 거대 눈덩이(탄창이 가득할 때 꾹 누르기)
    show: 0.25, charge: 1.2, guard: 0.3,                     // 모이기 시작, 완성, 완성 직후 잘못 던지기 방지(초)
    carryPace: 0.6, speed: 0.2, range: 10, damage: 80,       // 들고 걷는 속도, 눈덩이 대비 속도, 거리(m), 피해
    size: 1.4, radius: 0.7, over: 1.15,                      // 그림 배율, 맞는 크기, 이 높이까지의 사물은 뚫고 간다
  },
  pickup: {                                                  // 교실 아이템(시간은 초)
    every: 30, most: 3, hold: 2, grab: 0.9, trapReach: 0.8, trapGap: 1,     // 함정·빙벽은 밟거나 부수기 전까지 남는다
    bananaUses: 3, wallHits: 5, wallLong: 2.4, wallThick: 0.5, wallHigh: 1.4, wallGap: 1.1, power: 3, powerBoost: 2,
    heal: 40, shield: 3, range: 30, speed: 10, slow: 5, ice: 40,
    rangeBoost: 1.5, speedBoost: 1.4, slowPace: 0.1, slip: 1.2,
  },
  team: { down: 10, reviveReach: 2.5, reviveHp: 40, reviveSafe: 1.5, kitDrop: 45 },   // 팀전: 얼음 상태(초), 구급키트 거리(m), 살아난 체력, 잠깐 무적(초), 층 가운데 구급키트가 나타나는 때(초)
  king: { down: 1, respawn: 20, safe: 2 },   // 세력전: 얼음(초) 뒤 사망, 부활까지(초), 부활 직후 무적(초)
  escape: { down: 1, respawn: 60, safe: 2, lockReach: 2.5, door: { x: -4, z: 22 } },   // 탈출전: 부활까지 60초, 자물쇠에 열쇠를 쓸 수 있는 거리(m), 1층 출입문
  doom: { time: 120, down: 1, heal: 20, wallTime: 20, cubeRange: 20, wallGiant: 2.5,   // 섬멸전(2~3층만): 한 판 시간(초), 얼음(초) 뒤 탈락, 일반인 회복량, 눈벽 유지(초), 얼음 큐브 사거리(m), 거대 눈덩이 한 번이 치는 횟수(2번이면 깨짐)
    cooldown: { tank: 20, healer: 20, assassin: 20, normal: 20 } },   // R 스킬을 다시 쓰기까지(초)
  cold: { after: 150, warn: 30, every: 5, damage: 20, floors: [1, 4], modes: ['solo', 'team'] },   // 한파(개인전·팀전만. 새 모드는 따로 정하기 전까지 넣지 않는다): 시작 몇 초 뒤, 예고(초), 몇 초마다, 닳는 체력, 추워지는 층
  dash: { boost: 1.6, time: 5, cooldown: 60 },               // Shift: 속도 배율, 지속(초), 다시 쓰기까지(초)

  camera: { fov: 45, offset: { x: 0, y: 10.5, z: 8 }, followSpeed: 6 },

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
    organ:     { w: 1.8, d: 0.7, h: 1.1 },
    tv:        { w: 1.5, d: 0.6, h: 1.7 },
    fan:       { w: 0.6, d: 0.6, h: 1.4 },
    fishTank:  { w: 0.6, d: 1.4, h: 1.2 },
    toyBox:    { w: 1.0, d: 0.7, h: 0.5 },
    blocks:    { w: 0.9, d: 0.9, h: 0.5 },
    balls:     { w: 0.9, d: 0.9, h: 0.6 },
    sink:      { w: 2.8, d: 0.7, h: 0.9 },
    milk:      { w: 1.4, d: 0.6, h: 0.6 },
    trophy:    { w: 2.2, d: 0.6, h: 1.7 },
    measure:   { w: 0.6, d: 0.6, h: 2.0 },
    cone:      { w: 0.4, d: 0.4, h: 0.7 },
    supplies:  { w: 2.4, d: 0.6, h: 1.0 },
    computer:  { w: 1.6, d: 0.7, h: 0.75 },
    sofa:      { w: 0.9, d: 2.2, h: 0.45 },
    cart:      { w: 1.0, d: 0.6, h: 0.9 },
    standBoard: { w: 3.8, d: 0.4, h: 1.8 },
    labTable:  { w: 2.4, d: 1.3, h: 0.85 },
    drum:      { w: 0.8, d: 0.8, h: 0.7 },
    skeleton:  { w: 0.6, d: 0.5, h: 1.7 },
    cabinet:   { w: 0.8, d: 1.8, h: 1.6 },
    bed:       { w: 1.5, d: 2.6, h: 0.6 },
    screen:    { w: 0.2, d: 2.0, h: 1.5 },
    piano:     { w: 2.0, d: 1.0, h: 1.1 },
    globe:     { w: 0.6, d: 0.6, h: 1.1 },
    statue:    { w: 0.6, d: 0.6, h: 1.6 },
    medicine:  { w: 1.2, d: 0.5, h: 1.6 },
    copier:    { w: 1.0, d: 0.7, h: 1.0 },
    videoCam:  { w: 0.6, d: 0.6, h: 1.4 },
    speaker:   { w: 0.6, d: 0.6, h: 1.2 },
    hoop:      { w: 0.5, d: 0.5, h: 3.0 },
    vault:     { w: 1.8, d: 0.9, h: 0.9 },
    mat:       { w: 2.4, d: 1.4, h: 0.2 },
    boxes:     { w: 1.2, d: 0.9, h: 1.0 },
    vending:   { w: 1.0, d: 0.8, h: 2.0 },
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
