// 경기 결과표
import { TEAMS } from './score.js';
export const AWARD_ABOUT = {
  '🏆 승리상': '1등! 생존 → 얼림 → 타격 → 명중률 순',
  '🍃 회피상': '한 대도 맞지 않고 끝까지 생존 (+2덩이, 평화상과 겹치면 합쳐서 2)',
  '🕊️ 평화상': '한 대도 때리지 않고 끝까지 생존 (+2덩이)',
  '💪 노력상': '가장 먼저 얼음! 다음 판을 응원해요',
  '🥊 타격상': '친구를 가장 많이 얼림 (+1덩이)',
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
    const team = rows.some((r) => r.team);                   // 팀전은 상에 덤 덩이가 없다
    $('awards').replaceChildren(...AWARDS.map(([award, about]) => {
      const names = rows.filter((r) => r.awards.includes(award)).map((r) => r.name);
      const li = document.createElement('li');
      const title = document.createElement('b');
      title.textContent = `${award} ${names.length ? names.join(', ') : '-'}`;
      const note = document.createElement('small');
      note.textContent = team ? about.replace(/ \([^)]*덩이[^)]*\)/, '') : about;
      li.append(title, note);
      return li;
    }));
    const head = document.createElement('tr');
    for (const title of ['순위', '이름', '상태', '얼림', '타격', '명중률', ...(scored ? ['덩이', '모은 덩이'] : [])]) cell(head, title, 'th');
    $('ranking').replaceChildren(head, ...rows.map((r) => {
      const tr = document.createElement('tr');
      if (r.id === myId) tr.className = 'me';
      cell(tr, `${r.rank}등`);
      cell(tr, r.team ? `${TEAMS[r.team].icon} ${r.name}` : r.name);
      cell(tr, r.alive ? '생존' : '얼음');
      cell(tr, r.kills);
      cell(tr, r.hits);
      cell(tr, `${r.acc}%`);
      if (scored) {
        cell(tr, r.bot ? '-' : `+${r.points}`);
        cell(tr, r.total === null ? '-' : r.total);
      }
      return tr;
    }));
    $('saved').textContent = saved;
    const mine = $('ranking').querySelector('tr.me');
    if (mine) mine.scrollIntoView({ block: 'center' });       // 사람이 많아도 내 줄이 보이게
  }
  return { draw };
}
