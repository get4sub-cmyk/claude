// 대기실에서 여는 화면: 상점, 내 비밀번호, 학생 관리(선생님)
import { portrait } from './portrait.js';

const SLOT_NAMES = { hat: '모자', hair: '머리', eyes: '눈', glasses: '안경', mask: '마스크', shirt: '옷', pajama: '동물 잠옷', bag: '가방', shoes: '신발' };
const SLOT_VIEWS = { hat: 'face', hair: 'face', eyes: 'face', glasses: 'face', mask: 'face', bag: 'back' };

// rpc: 서버 호출, auth: 지금 사용자의 열쇠, me: () => 대기실의 내 정보 { color }, changed: 바뀐 뒤 대기실 새로 읽기
export function createPanels({ rpc, auth, me, changed }) {
  const $ = (id) => document.getElementById(id);
  const PANELS = ['shop', 'pinPanel', 'students'];
  let busy = false;
  let tab = 'hat';             // 상점에서 보고 있는 칸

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

  // ---------- 상점 ----------
  async function drawShop() {
    const data = await rpc('shop', auth());
    const worn = data.wear || {};
    const color = me().color;
    $('shopMoney').textContent = `${data.dung}덩이`;
    $('shopMe').src = portrait(color, false, worn);
    const act = (name, args) => run('shop', async () => {
      await rpc(name, { ...auth(), ...args });
      await drawShop();
      await changed();
    });
    const slot = tab;
    const tabs = tag('nav', undefined, 'shopTabs');
    tabs.append(...Object.entries(SLOT_NAMES).map(([key, title]) =>
      button(title, () => { tab = key; run('shop', drawShop); }, key === slot ? 'on' : '')));
    const list = tag('ul', undefined, 'goods');
    list.append(...data.items.filter((i) => i.slot === slot).map((item) => {
      const li = tag('li');
      const face = tag('img');
      const trial = { ...worn, [slot]: item.id };                           // 입어 본 모습
      if (slot !== 'pajama' && (slot === 'hat' || slot === 'hair' || slot === 'shirt')) delete trial.pajama;
      face.src = portrait(color, false, trial, SLOT_VIEWS[slot]);
      face.alt = '';
      li.append(face, tag('b', item.name), tag('small', `${item.price}덩이`));
      if (worn[slot] === item.id) {
        li.className = 'on';
        li.append(button('벗기', () => act('shop_wear', { p_slot: slot, p_item: null })));
      } else if (data.owned.includes(item.id)) {
        li.append(button('입기', () => act('shop_wear', { p_slot: slot, p_item: item.id })));
      } else {
        const buy = button('구매', () => {
          if (window.confirm(`${item.name}을(를) ${item.price}덩이에 살까요?`)) act('shop_buy', { p_item: item.id });
        });
        buy.disabled = data.dung < item.price;
        li.append(buy);
      }
      return li;
    }));
    const hint = worn.pajama && (slot === 'hat' || slot === 'hair' || slot === 'shirt')
      ? [tag('p', '잠옷을 입고 있는 동안에는 모자·머리·옷이 잠옷에 가려져요.', 'hint')] : [];
    $('shopShelf').replaceChildren(tabs, ...hint, list);
  }

  // ---------- 선생님: 학생 비밀번호 초기화 ----------
  async function drawStudents() {
    const list = await rpc('host_accounts', auth());
    $('studentList').replaceChildren(...list.map((s) => {
      const li = tag('li');
      li.append(tag('span', `${s.number}번 ${s.name}`), tag('em', `${s.dung}덩이`),
        tag('em', s.changed ? '비밀번호 설정함' : '처음 비밀번호(0000)'));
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
