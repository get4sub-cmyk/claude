// 순위와 상, 포인트(덩이)를 정한다. 화면과 무관한 계산만 한다.
const POINTS = [5, 4, 3];                                  // 1~3등, 그 밖은 1덩이
const accuracy = (p) => (p.throws ? p.hits / p.throws : 0);
// 1) 생존 2) 얼린 횟수 3) 타격 횟수 4) 명중률
const better = (a, b) => (b.alive - a.alive) || (b.kills - a.kills) || (b.hits - a.hits) || (accuracy(b) - accuracy(a));

export function rankPlayers(players) {
  const sorted = [...players].sort(better);
  const topKills = Math.max(0, ...players.map((p) => p.kills));
  const deaths = players.filter((p) => !p.alive && !p.left).map((p) => p.diedAt);   // 접속이 끊긴 사람은 빼고
  const firstDeath = deaths.length ? Math.min(...deaths) : null;
  let rank = 0;
  return sorted.map((p, i) => {
    if (i === 0 || better(sorted[i - 1], p) !== 0) rank = i + 1;     // 모두 같으면 공동 순위
    const awards = [];
    if (rank === 1) awards.push('🏆 승리상');
    if (p.alive && p.taken === 0) awards.push('🍃 회피상');
    if (p.alive && p.hits === 0) awards.push('🕊️ 평화상');
    if (!p.alive && !p.left && p.diedAt === firstDeath) awards.push('⚡ 번개상');
    if (topKills > 0 && p.kills === topKills) awards.push('🥊 타격상');
    return { id: p.id, name: p.name, bot: p.bot, alive: p.alive, kills: p.kills, hits: p.hits,
      acc: Math.round(accuracy(p) * 100), rank, awards, points: p.bot ? 0 : POINTS[rank - 1] || 1, total: null };
  });
}
