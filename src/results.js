// 경기 결과표
import { JOBS } from './skills.js';
import { TEAMS } from './score.js';
export const AWARD_ABOUT = {
  '🏆 승리상': '1등! 생존 → 얼림 → 타격 → 명중률 순',
  '🍃 회피상': '한 대도 맞지 않고 끝까지 생존 (+1덩이, 평화상과 함께 받아도 1덩이)',
  '🕊️ 평화상': '한 대도 때리지 않고 끝까지 생존 (+1덩이)',
  '💪 노력상': '가장 먼저 얼음! 다음 판을 응원해요',
  '🥊 타격상': '친구를 가장 많이 얼림 (+2덩이)',
  '⛑️ 구출상': '팀전에서 구급상자로 팀원을 2번 이상 살리면 누구나 (+1덩이)',
  '⚔️ 제압상': '세력전에서 상대 팀 왕을 쓰러뜨림 (+1덩이)',
  '🔓 탈출상': '탈출전에서 열쇠로 자물쇠를 엶 (+1덩이)',
  '🚨 검거상': '탈출전에서 열쇠를 가진 상대를 쓰러뜨림 (+1덩이)',
};
const AWARDS = Object.entries(AWARD_ABOUT);

export function createResults() {
  const $ = (id) => document.getElementById(id);
  let drawn = '';

  function cell(row, text, tag = 'td') {
    const el = document.createElement(tag);
    el.textContent = text;
    row.appendChild(el);
    return el;
  }

  // rows: rankPlayers의 결과, myId: 내 줄, saving: 적립 상태 안내
  function draw(rows, myId, { saved, scored }) {
    const signature = JSON.stringify([rows, myId, saved, scored]);
    if (signature === drawn) return;
    drawn = signature;
    $('awards').replaceChildren(...AWARDS.filter(([award]) => (award !== '⛑️ 구출상' || rows.some((r) => r.team && r.deaths === undefined))
      && (award !== '⚔️ 제압상' || rows.some((r) => r.king))
      && (award !== '⛑️ 구출상' || !rows.some((r) => r.job))
      && (!['🔓 탈출상', '🚨 검거상'].includes(award) || rows.some((r) => r.winTeam))).map(([award, about]) => {
      const names = rows.filter((r) => r.awards.includes(award)).map((r) => r.name);
      const li = document.createElement('li');
      const title = document.createElement('b');
      title.textContent = `${award} ${names.length ? names.join(', ') : '-'}`;
      const note = document.createElement('small');
      note.textContent = award === '🏆 승리상' && rows.some((r) => r.deaths !== undefined) ? '1등! 얼림 → 적게 죽음 → 타격 → 명중률 순' : about;
      li.append(title, note);
      return li;
    }));
    const head = document.createElement('tr');
    const king = rows.some((r) => r.deaths !== undefined);   // 부활하는 모드는 죽은 횟수도
    for (const title of ['순위', '이름', '상태', ...(king ? ['죽음'] : []), '얼림', '타격', '명중률', ...(scored ? ['덩이'] : [])]) cell(head, title, 'th');
    $('ranking').replaceChildren(head, ...rows.map((r) => {
      const tr = document.createElement('tr');
      if (r.id === myId) tr.className = 'me';
      cell(tr, `${r.rank}등`);
      cell(tr, r.team ? `${TEAMS[r.team].icon} ${r.king ? '👑 ' : ''}${r.job ? `${JOBS[r.job].icon} ` : ''}${r.name}` : r.name);
      cell(tr, r.alive ? '생존' : '얼음');
      if (king) cell(tr, r.deaths);
      cell(tr, r.kills);
      cell(tr, r.hits);
      cell(tr, `${r.acc}%`);
      if (scored) {
        cell(tr, r.bot ? '-' : `+${r.points}`);
      }
      return tr;
    }));
    $('saved').textContent = saved;
    const mine = $('ranking').querySelector('tr.me');
    if (mine) mine.scrollIntoView({ block: 'center' });       // 사람이 많아도 내 줄이 보이게
  }
  return { draw };
}
