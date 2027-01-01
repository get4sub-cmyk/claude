// 순위와 상, 포인트(덩이)를 정한다. 화면과 무관한 계산만 한다.
const POINTS = [5, 4, 3];                                  // 1~3등, 그 밖은 1덩이
const accuracy = (p) => (p.throws ? p.hits / p.throws : 0);
// 1) 생존 2) 얼린 횟수 3) 타격 횟수 4) 명중률
const better = (a, b) => (b.alive - a.alive) || (b.kills - a.kills) || (b.hits - a.hits) || (accuracy(b) - accuracy(a));

// 서버에 남기는 업적 이름
export const AWARD_KEYS = { '🏆 승리상': 'win', '🍃 회피상': 'dodge', '🕊️ 평화상': 'peace', '💪 노력상': 'effort', '🥊 타격상': 'hit' };

// 상에 따른 덤(승리상·노력상은 없음). 회피상과 평화상은 함께 받아도 2덩이. 서버의 host_save_result와 같아야 한다
const bonus = (keys) => (keys.includes('dodge') || keys.includes('peace') ? 2 : 0) + (keys.includes('hit') ? 1 : 0);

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
  return sorted.map((p, i) => {
    const rank = i + 1;                                              // 공동 순위는 없다
    const awards = [];
    if (rank === 1) awards.push('🏆 승리상');
    if (p.alive && p.taken === 0) awards.push('🍃 회피상');
    if (p.alive && p.hits === 0) awards.push('🕊️ 평화상');
    if (!p.alive && !p.left && p.diedAt === firstDeath) awards.push('💪 노력상');
    if (topKills > 0 && p.kills === topKills) awards.push('🥊 타격상');
    return { id: p.id, name: p.name, bot: p.bot, alive: p.alive, kills: p.kills, hits: p.hits,
      acc: Math.round(accuracy(p) * 100), rank, awards, points: p.bot ? 0 : (POINTS[rank - 1] || 1) + bonus(awards.map((a) => AWARD_KEYS[a])), total: null };
  });
}
