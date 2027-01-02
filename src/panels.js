// 대기실에서 여는 화면: 상점, 내 비밀번호, 학생 관리(선생님)
import { portrait } from './portrait.js';
import { ITEM_LOOKS } from './items.js';
import { AWARD_KEYS } from './score.js';
import { AWARD_ABOUT } from './results.js';

const SLOT_NAMES = { skin: '피부색', hat: '모자', hair: '머리', eyes: '눈', glasses: '안경', mask: '마스크', shirt: '옷', pajama: '동물 잠옷', bag: '가방', shoes: '신발', glove: '장갑', ball: '눈덩이 꾸미기', name: '이름표 꾸미기', title: '칭호', ice: '얼음 꾸미기' };
const NEED_NAMES = Object.fromEntries(Object.entries(AWARD_KEYS).map(([title, key]) => [key, title.split(' ')[1]]));
const SLOT_VIEWS = { skin: 'face', hat: 'face', hair: 'face', eyes: 'face', glasses: 'face', mask: 'face', bag: 'back', ice: 'ice' };

// rpc: 서버 호출, auth: 지금 사용자의 열쇠, me: () => 대기실의 내 정보 { color }, changed: 바뀐 뒤 대기실 새로 읽기
export function createPanels({ rpc, auth, me, changed }) {
  const $ = (id) => document.getElementById(id);
  const PANELS = ['shop', 'closet', 'awardsPanel', 'pinPanel', 'students'];
  let busy = false;
  let tab = 'skin';            // 상점에서 보고 있는 칸

  const note = (panel, text = '') => { $(panel).querySelector('.note').textContent = text; };
  const close = () => { for (const id of PANELS) $(id).hidden = true; };
  function open(id) {
    close();
    note(id);
    $(id).hidden = false;
  }
  async function run(panel, work) {
    if (busy) return;
    busy = true;
    note(panel);
    try { await work(); } catch (error) { note(panel, error.message); }
    busy = false;
  }
  function tag(name, text, className) {
    const el = document.createElement(name);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function button(text, onclick, className) {
    const el = tag('button', text, className);
    el.type = 'button';
    el.onclick = onclick;
    return el;
  }

  // ---------- 상점·옷장 ----------
  // 이름 위에 칭호가 붙은 모습
  function titlePreview(title) {
    const el = tag('span', undefined, 'titleDemo');
    el.append(tag('small', title, 'ttl'), tag('span', me().name || '닉네임'));
    return el;
  }
  // 서버의 내 물건을 읽고, 입거나 산 뒤 같은 화면을 다시 그린다.
  async function wardrobe(panel, redraw) {
    const data = await rpc('shop', auth());
    const worn = data.wear || {};
    const color = me().color;
    const act = (name, args) => run(panel, async () => {
      await rpc(name, { ...auth(), ...args });
      await redraw();
      await changed();
    });
    // 물건 한 칸: 입어 본 모습, 이름, 그리고 벗기·입기·구매
    const card = (item, price) => {
      const { slot } = item;
      const li = tag('li');
      const deco = slot === 'ball' || slot === 'name' || slot === 'title';   // 눈덩이·이름표·칭호는 그림 대신 견본
      const look = deco ? ITEM_LOOKS[item.id] || {} : null;
      const face = !deco ? tag('img') : slot === 'ball' ? tag('i', undefined, `ballDemo ball-${look.ball}`)
        : slot === 'title' ? titlePreview(look.title) : tag('span', me().name || '닉네임', `nm nm-${look.tag}`);
      const trial = { ...worn, [slot]: item.id };
      if (slot === 'hat' || slot === 'hair' || slot === 'shirt') delete trial.pajama;
      if (!deco) { face.src = portrait(color, false, trial, SLOT_VIEWS[slot]); face.alt = ''; }
      li.append(face, tag('b', item.name));
      if (price) li.append(tag('small', `${item.price}덩이`));
      if (worn[slot] === item.id) {
        li.className = 'on';
        li.append(button('벗기', () => act('shop_wear', { p_slot: slot, p_item: null })));
      } else if (data.owned.includes(item.id)) {
        li.append(button('입기', () => act('shop_wear', { p_slot: slot, p_item: item.id })));
      } else {
        const buy = button('구매', () => {
          if (window.confirm(`${item.name}을(를) ${item.price}덩이에 살까요?`)) act('shop_buy', { p_item: item.id });
        });
        const got = (data.awards || {})[item.need] || 0;
        const locked = !!item.need && got < item.count;
        buy.disabled = locked || data.dung < item.price;
        if (locked) li.append(tag('small', `🔒 ${NEED_NAMES[item.need]} ${got}/${item.count}번`));
        li.append(buy);
      }
      return li;
    };
    const hint = worn.pajama ? [tag('p', '잠옷을 입고 있는 동안에는 모자·머리·옷이 잠옷에 가려져요.', 'hint')] : [];
    return { data, worn, card, hint, look: portrait(color, false, worn) };
  }

  async function drawShop() {
    const { data, card, hint, look } = await wardrobe('shop', drawShop);
    $('shopMoney').textContent = `${data.dung}덩이`;
    $('shopMe').src = look;
    const tabs = tag('nav', undefined, 'shopTabs');
    tabs.append(...Object.entries(SLOT_NAMES).map(([key, title]) =>
      button(title, () => { tab = key; run('shop', drawShop); }, key === tab ? 'on' : '')));
    const list = tag('ul', undefined, 'goods');
    list.append(...data.items.filter((i) => i.slot === tab).map((item) => card(item, true)));
    const gated = data.items.some((i) => i.slot === tab && i.need);   // 선생님은 조건이 없다
    const need = gated && { ball: '타격상을 15번 받으면 살 수 있어요.', name: '승리상을 15번 받으면 살 수 있어요.', glove: '팀전 구출상을 3번 받으면 살 수 있어요.', title: '칭호마다 정해진 상을 10번 받으면 1덩이에 살 수 있어요.' }[tab];
    $('shopShelf').replaceChildren(tabs, ...(need ? [tag('p', need, 'hint')] : hint), list);
  }

  // 산 물건만 모아 갈아입는다.
  async function drawCloset() {
    const { data, card, hint, look } = await wardrobe('closet', drawCloset);
    $('closetMe').src = look;
    const groups = Object.entries(SLOT_NAMES).flatMap(([slot, title]) => {
      const mine = data.items.filter((i) => i.slot === slot && data.owned.includes(i.id));
      if (!mine.length) return [];
      const list = tag('ul', undefined, 'goods');
      list.append(...mine.map((item) => card(item, false)));
      return [tag('h3', title), list];
    });
    $('closetShelf').replaceChildren(...hint, ...(groups.length ? groups : [tag('p', '아직 산 물건이 없어요. 상점에서 골라 보세요!', 'hint')]));
  }

  // ---------- 내 업적 ----------
  const QUESTS = { play: '게임 1판 참여하기', win: '게임 1판 승리하기' };
  // 오늘의 퀘스트: 달성하면 '보상 받기'
  function drawQuests(quests = []) {
    $('questBox').hidden = !quests.length;
    $('questList').replaceChildren(...quests.map((q) => {
      const li = tag('li', undefined, q.done && !q.claimed ? 'ready' : '');
      li.append(tag('b', QUESTS[q.id] || q.id), tag('small', q.id === 'win' ? '팀전은 우리 팀 승리, 개인전은 3위 안' : '개인전·팀전 아무거나'));
      const get = button(q.claimed ? '✅ 받았어요' : `보상 받기 +${q.dung}`, () => run('awardsPanel', async () => {
        const pay = await rpc('claim_quest', { ...auth(), p_quest: q.id });
        await drawAwards();
        note('awardsPanel', `${QUESTS[q.id]} 보상 ${pay}덩이를 받았습니다!`);
        await changed();
      }));
      get.disabled = !q.done || q.claimed;
      li.append(get);
      return li;
    }));
  }

  // 상마다 횟수, 보상 단계, 그리고 받을 것이 있으면 '보상 받기'
  async function drawAwards() {
    const data = await rpc('shop', auth());
    const taken = data.claimed || [];
    drawQuests(data.quests);
    const list = Object.entries(AWARD_KEYS);
    $('awardList').replaceChildren(...list.map(([title, key]) => {
      const count = (data.awards || {})[key] || 0;
      const li = tag('li', undefined, count ? 'on' : '');
      li.append(tag('b', title), tag('strong', `${count}번`), tag('small', AWARD_ABOUT[title]));
      const tiers = (data.rewards || []).filter((r) => r.award === key);
      if (!tiers.length) return li;
      const steps = tag('ol', undefined, 'steps');
      let ready = 0;
      steps.append(...tiers.map((r) => {
        const done = taken.includes(`${key}:${r.need}`);
        const open = !done && count >= r.need;
        if (open) ready += r.dung;
        return tag('li', `${done ? '✅' : open ? '🎁' : '🔒'} ${r.need}번 · ${r.dung}덩이`, done ? 'done' : open ? 'ready' : '');
      }));
      const get = button(ready ? `보상 받기 +${ready}` : '보상 받기', () => run('awardsPanel', async () => {
        const pay = await rpc('claim_reward', { ...auth(), p_award: key });
        await drawAwards();
        note('awardsPanel', `${title} 보상 ${pay}덩이를 받았습니다!`);
        await changed();
      }));
      get.disabled = !ready;
      li.append(steps, get);
      return li;
    }));
  }

  // ---------- 선생님: 학생 비밀번호 초기화 ----------
  async function drawStudents() {
    const list = await rpc('host_accounts', auth());
    $('studentList').replaceChildren(...list.map((s) => {
      const li = tag('li');
      li.append(tag('span', `${s.number}번 ${s.name}`), tag('em', `${s.dung}덩이`),
        tag('em', s.changed ? '비밀번호 설정함' : '처음 비밀번호(0000)'));
      const amount = tag('input');
      Object.assign(amount, { type: 'number', min: 1, max: 500, step: 1, placeholder: '덩이', inputMode: 'numeric' });
      amount.setAttribute('aria-label', `${s.name}에게 선물할 덩이`);
      li.append(amount, button('🎁 선물', () => {
        const n = Number(amount.value);
        if (!Number.isInteger(n) || n < 1 || n > 500) { note('students', '1부터 500까지의 숫자를 적어 주세요.'); return; }
        if (!window.confirm(`${s.number}번 ${s.name} 학생에게 ${n}덩이를 선물할까요?`)) return;
        run('students', async () => {
          await rpc('host_gift', { ...auth(), p_account: s.id, p_amount: n });
          await drawStudents();
          note('students', `${s.number}번 ${s.name} 학생에게 ${n}덩이를 선물했습니다.`);
          await changed();
        });
      }));
      li.append(button('비밀번호 초기화', () => {
        if (!window.confirm(`${s.number}번 ${s.name} 학생의 비밀번호를 0000으로 되돌릴까요?`)) return;
        run('students', async () => {
          await rpc('host_reset_pin', { ...auth(), p_account: s.id });
          await drawStudents();
          note('students', `${s.number}번 ${s.name} 학생의 비밀번호를 0000으로 되돌렸습니다.`);
        });
      }));
      return li;
    }));
    if (!list.length) $('studentList').replaceChildren(tag('li', '아직 들어온 학생이 없습니다.'));
  }

  $('shopButton').onclick = () => { open('shop'); $('shopShelf').replaceChildren(); run('shop', drawShop); };
  $('closetButton').onclick = () => { open('closet'); $('closetShelf').replaceChildren(); run('closet', drawCloset); };
  $('awardsButton').onclick = () => { open('awardsPanel'); $('awardList').replaceChildren(); drawQuests(); run('awardsPanel', drawAwards); };
  $('studentsButton').onclick = () => { open('students'); $('studentList').replaceChildren(); run('students', drawStudents); };
  $('pinButton').onclick = () => { open('pinPanel'); $('pinForm').reset(); };
  $('pinForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('pinNew').value !== $('pinNew2').value) { note('pinPanel', '두 칸이 서로 다릅니다.'); return; }
    run('pinPanel', async () => {
      await rpc('set_pin', { ...auth(), p_pin: $('pinNew').value });
      $('pinForm').reset();
      note('pinPanel', '비밀번호를 바꿨습니다. 다음부터 새 번호로 들어오세요.');
      await changed();
    });
  };
  for (const el of document.querySelectorAll('[data-close]')) el.onclick = close;

  return { close };
}
