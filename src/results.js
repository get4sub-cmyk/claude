// 경기 결과표
const AWARDS = ['🏆 승리상', '🍃 회피상', '🕊️ 평화상', '⚡ 번개상', '🥊 타격상'];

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
    $('awards').replaceChildren(...AWARDS.map((award) => {
      const names = rows.filter((r) => r.awards.includes(award)).map((r) => r.name);
      const li = document.createElement('li');
      li.textContent = `${award} ${names.length ? names.join(', ') : '-'}`;
      return li;
    }));
    const head = document.createElement('tr');
    for (const title of ['순위', '이름', '상태', '얼림', '타격', '명중률', ...(scored ? ['덩이', '모은 덩이'] : [])]) cell(head, title, 'th');
    $('ranking').replaceChildren(head, ...rows.map((r) => {
      const tr = document.createElement('tr');
      if (r.id === myId) tr.className = 'me';
      cell(tr, `${r.rank}등`);
      cell(tr, r.name);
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
