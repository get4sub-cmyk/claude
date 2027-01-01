// 상점 물건의 모양. 이름과 값은 서버(shop_items)가 정한다. 겉모습만 바꾸고 게임에는 영향이 없다.
export const ITEM_LOOKS = {
  hat_beanie: { hat: 'beanie' }, hat_cap: { hat: 'cap' }, hat_cat: { hat: 'cat' },
  hat_rabbit: { hat: 'rabbit' }, hat_santa: { hat: 'santa' }, hat_crown: { hat: 'crown' },
  shirt_sky: { shirt: 0x6fc3f0 }, shirt_pink: { shirt: 0xff8fc0 }, shirt_mint: { shirt: 0x5fd6b0 },
  shirt_navy: { shirt: 0x2c3e7a }, shirt_gold: { shirt: 0xf5c518 },
  bag_red: { bag: 0xe5484d, trim: 0xa92f33 }, bag_blue: { bag: 0x3f7fe0, trim: 0x2a5aa8 },
  bag_green: { bag: 0x46a758, trim: 0x2f7a3d }, bag_purple: { bag: 0x8e5bd0, trim: 0x65399e },
  shoes_red: { shoes: 0xd93a3f }, shoes_white: { shoes: 0xf4f4f4 }, shoes_yellow: { shoes: 0xffcf33 }, shoes_gold: { shoes: 0xd9a400 },
};

// 입은 물건 { hat, shirt, bag, shoes } → 색과 모자 모양
export const lookOf = (wear) => Object.assign({}, ...Object.values(wear || {}).map((id) => ITEM_LOOKS[id]));
