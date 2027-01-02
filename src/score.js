// 순위와 상, 포인트(덩이)를 정한다. 화면과 무관한 계산만 한다.
const POINTS = [5, 4, 3];                                  // 개인전 1~3등, 그 밖은 1덩이
const TEAM_POINTS = { win: 4, lose: 1, draw: 2 };          // 팀전은 등수 대신 승패. 상 덤은 똑같이 더한다
const ESCAPE_POINTS = { win: 3, lose: 1 };                 // 탈출전(무승부 없음)
const accuracy = (p) => (p.throws ? p.hits / p.throws : 0);
// 1) 생존 2) 얼린 횟수 3) 타격 횟수 4) 명중률
const better = (a, b) => (b.alive - a.alive) || (b.kills - a.kills) || (b.hits - a.hits) || (accuracy(b) - accuracy(a));

// 서버에 남기는 업적 이름
export const AWARD_KEYS = { '🏆 승리상': 'win', '🍃 회피상': 'dodge', '🕊️ 평화상': 'peace', '💪 노력상': 'effort', '🥊 타격상': 'hit', '⛑️ 구출상': 'rescue', '⚔️ 제압상': 'slay', '🔓 탈출상': 'escape', '🚨 검거상': 'arrest' };

// 상에 따른 덤(승리상·노력상은 없음). 회피상과 평화상은 함께 받아도 1덩이. 서버의 host_save_result와 같아야 한다
const bonus = (keys) => (keys.includes('dodge') || keys.includes('peace') ? 1 : 0) + (keys.includes('hit') ? 2 : 0)
  + (keys.includes('rescue') ? 1 : 0) + (keys.includes('slay') ? 1 : 0)
  + (keys.includes('escape') ? 1 : 0) + (keys.includes('arrest') ? 1 : 0);

// 세력전: 얼린 횟수 → 적게 죽음 → 타격 횟수 → 명중률
const betterKing = (a, b) => (b.kills - a.kills) || (a.deaths - b.deaths) || (b.hits - a.hits) || (accuracy(b) - accuracy(a));
const KING_POINTS = { win: 4, lose: 1, draw: 2 };

export function rankPlayers(players, random = Math.random) {
  const king = players.some((p) => p.king || p.winTeam);           // 부활하는 모드(세력전·탈출전)
  // 네 가지가 모두 같으면 제비뽑기: 먼저 섞은 뒤 순서대로 정렬한다.
  const sorted = [...players];
  for (let i = sorted.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [sorted[i], sorted[k]] = [sorted[k], sorted[i]];
  }
  sorted.sort(king ? betterKing : better);
  const topKills = Math.max(0, ...players.map((p) => p.kills));
  // 세력전은 부활하므로 '처음 죽은 때'로 본다
  const diedWhen = (p) => (king ? p.firstDeath : p.alive ? null : p.diedAt);
  const deaths = players.filter((p) => !p.left && diedWhen(p) != null).map(diedWhen);   // 접속이 끊긴 사람은 빼고
  const firstDeath = deaths.length ? Math.min(...deaths) : null;
  const winningTeam = players.some((p) => p.team) ? teamWinner(players) : null;   // 개인전은 null
  return sorted.map((p, i) => {
    const rank = i + 1;                                              // 공동 순위는 없다
    const awards = [];
    if (rank === 1) awards.push('🏆 승리상');
    const lived = king ? !p.left && p.deaths === 0 : p.alive;        // 끝까지 생존(세력전은 한 번도 안 죽음)
    if (lived && p.taken === 0) awards.push('🍃 회피상');
    if (lived && p.hits === 0) awards.push('🕊️ 평화상');
    if (!p.left && firstDeath !== null && diedWhen(p) === firstDeath) awards.push('💪 노력상');
    if (topKills > 0 && p.kills === topKills) awards.push('🥊 타격상');
    if (!king && winningTeam !== null && p.saves >= 2) awards.push('⛑️ 구출상');   // 팀전: 2번 이상 살리면 누구나
    if (p.slew) awards.push('⚔️ 제압상');                    // 세력전: 상대 왕을 쓰러뜨린 사람
    if (p.unlocked) awards.push('🔓 탈출상');                         // 탈출전: 자물쇠를 연 사람(여러 명 가능)
    if (p.caught) awards.push('🚨 검거상');                           // 탈출전: 열쇠를 가진 사람을 쓰러뜨린 사람
    return { id: p.id, name: p.name, team: p.team || '', bot: p.bot, alive: p.alive, kills: p.kills, hits: p.hits,
      acc: Math.round(accuracy(p) * 100), rank, awards, ...(winningTeam === null ? {} : { won: p.team === winningTeam }),
      ...(king ? { king: !!p.king, deaths: p.deaths, draw: winningTeam === '' } : {}),
      ...(winningTeam !== null && !king ? { draw: winningTeam === '' } : {}),
      ...(p.winTeam ? { winTeam: p.winTeam } : {}),
      ...(p.job ? { job: p.job } : {}),
      points: p.bot ? 0 : (winningTeam === null ? (POINTS[rank - 1] || 1)
        : king && !p.winTeam ? KING_POINTS[winningTeam === '' ? 'draw' : p.team === winningTeam ? 'win' : 'lose']
          : p.winTeam ? ESCAPE_POINTS[p.team === winningTeam ? 'win' : 'lose']
          : TEAM_POINTS[winningTeam === '' ? 'draw' : p.team === winningTeam ? 'win' : 'lose'])
        + bonus(awards.map((a) => AWARD_KEYS[a])) };
  });
}

export const TEAMS = {
  red: { name: '레드', icon: '🔴', color: 0xff4b4b, floors: [1, 2] },
  blue: { name: '블루', icon: '🔵', color: 0x3b8bff, floors: [3, 4] },
};

// 팀전 승패: 남은 인원 → 얼린 횟수 → 타격 횟수. 모두 같으면 ''(무승부)
export function teamWinner(rows) {
  if (rows[0]?.winTeam) return rows[0].winTeam;                    // 탈출전: 문이 열렸는지로 정해진다
  if (rows.some((r) => r.king)) return kingWinner(rows);
  const total = (team) => rows.filter((r) => r.team === team)
    .reduce(([a, k, h], r) => [a + (r.alive ? 1 : 0), k + r.kills, h + r.hits], [0, 0, 0]);
  const red = total('red'), blue = total('blue');
  const i = red.findIndex((v, n) => v !== blue[n]);
  return i < 0 ? '' : red[i] > blue[i] ? 'red' : 'blue';
}

// 세력전: 왕이 죽은 팀이 패배. 시간이 다 되면 죽은 횟수가 많은 팀이 패배(같으면 '')
function kingWinner(rows) {
  const down = (team) => rows.some((r) => r.team === team && r.king && !r.alive);
  if (down('red') !== down('blue')) return down('red') ? 'blue' : 'red';
  if (down('red')) return '';
  const deaths = (team) => rows.filter((r) => r.team === team).reduce((sum, r) => sum + r.deaths, 0);
  const red = deaths('red'), blue = deaths('blue');
  return red === blue ? '' : red < blue ? 'red' : 'blue';
}
