// 순위와 상, 포인트(덩이)를 정한다. 화면과 무관한 계산만 한다.
const POINTS = [5, 4, 3];                                  // 개인전 1~3등, 그 밖은 1덩이
const TEAM_POINTS = { win: 3, lose: 1 };                   // 팀전은 등수 대신 승패(무승부는 둘 다 1). 상 덤은 똑같이 더한다
const accuracy = (p) => (p.throws ? p.hits / p.throws : 0);
// 1) 생존 2) 얼린 횟수 3) 타격 횟수 4) 명중률
const better = (a, b) => (b.alive - a.alive) || (b.kills - a.kills) || (b.hits - a.hits) || (accuracy(b) - accuracy(a));

// 서버에 남기는 업적 이름
export const AWARD_KEYS = { '🏆 승리상': 'win', '🍃 회피상': 'dodge', '🕊️ 평화상': 'peace', '💪 노력상': 'effort', '🥊 타격상': 'hit', '⛑️ 구출상': 'rescue' };

// 상에 따른 덤(승리상·노력상은 없음). 회피상과 평화상은 함께 받아도 1덩이. 서버의 host_save_result와 같아야 한다
const bonus = (keys) => (keys.includes('dodge') || keys.includes('peace') ? 1 : 0) + (keys.includes('hit') ? 2 : 0)
  + (keys.includes('rescue') ? 1 : 0);

export function rankPlayers(players, random = Math.random) {
  // 네 가지가 모두 같으면 제비뽑기: 먼저 섞은 뒤 순서대로 정렬한다.
  const sorted = [...players];
  for (let i = sorted.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [sorted[i], sorted[k]] = [sorted[k], sorted[i]];
  }
  sorted.sort(better);
  const topKills = Math.max(0, ...players.map((p) => p.kills));
  const deaths = players.filter((p) => !p.alive && !p.left).map((p) => p.diedAt);   // 접속이 끊긴 사람은 빼고
  const firstDeath = deaths.length ? Math.min(...deaths) : null;
  const winningTeam = players.some((p) => p.team) ? teamWinner(players) : null;   // 개인전은 null
  // 구출상(팀전): 구급상자로 같은 팀원을 가장 많이 살린 1명. 같으면 제비뽑기
  const topSaves = winningTeam === null ? 0 : Math.max(0, ...players.map((p) => p.saves || 0));
  const savers = topSaves > 0 ? sorted.filter((p) => p.saves === topSaves) : [];
  const rescuer = savers.length ? savers[Math.floor(random() * savers.length)].id : null;
  return sorted.map((p, i) => {
    const rank = i + 1;                                              // 공동 순위는 없다
    const awards = [];
    if (rank === 1) awards.push('🏆 승리상');
    if (p.alive && p.taken === 0) awards.push('🍃 회피상');
    if (p.alive && p.hits === 0) awards.push('🕊️ 평화상');
    if (!p.alive && !p.left && p.diedAt === firstDeath) awards.push('💪 노력상');
    if (topKills > 0 && p.kills === topKills) awards.push('🥊 타격상');
    if (rescuer !== null && p.id === rescuer) awards.push('⛑️ 구출상');
    return { id: p.id, name: p.name, team: p.team || '', bot: p.bot, alive: p.alive, kills: p.kills, hits: p.hits,
      acc: Math.round(accuracy(p) * 100), rank, awards, ...(winningTeam === null ? {} : { won: p.team === winningTeam }),
      points: p.bot ? 0 : (winningTeam === null ? (POINTS[rank - 1] || 1) : TEAM_POINTS[p.team === winningTeam ? 'win' : 'lose'])
        + bonus(awards.map((a) => AWARD_KEYS[a])) };
  });
}

export const TEAMS = {
  red: { name: '레드', icon: '🔴', color: 0xff4b4b, floors: [1, 2] },
  blue: { name: '블루', icon: '🔵', color: 0x3b8bff, floors: [3, 4] },
};

// 팀전 승패: 남은 인원 → 얼린 횟수 → 타격 횟수. 모두 같으면 ''(무승부)
export function teamWinner(rows) {
  const total = (team) => rows.filter((r) => r.team === team)
    .reduce(([a, k, h], r) => [a + (r.alive ? 1 : 0), k + r.kills, h + r.hits], [0, 0, 0]);
  const red = total('red'), blue = total('blue');
  const i = red.findIndex((v, n) => v !== blue[n]);
  return i < 0 ? '' : red[i] > blue[i] ? 'red' : 'blue';
}
