import type { Club } from "./club";
import { ensureCreditHistory } from "./credit-history";
import type { DailyQuestGame } from "./daily-quests";
import { newGameTitleProgress, recordGameTitleMatch, type GameTitleProgress } from "./game-titles";

// The first published source that recorded title counters was created at this time.
const titleTrackingStart = Date.parse("2026-12-06T22:27:06+07:00");
const gameByCreditKind = {
  coinflip: "coinflip", wheel: "wheel", xo: "xo", blackjack: "blackjack", mysteryBox: "mystery-box",
  nhipPho: "nhip-pho", coCaNgua: "co-ca-ngua", baccarat: "baccarat", tienLen: "tien-len",
} as const satisfies Record<string, DailyQuestGame>;
type HistoricalPlay = { memberId: string; kind: keyof typeof gameByCreditKind };
type Match = { game: "xo" | "tien-len"; at: number; players: string[]; winner?: string; close: boolean };

export function recoverGameTitleHistory(club: Club, recordedPlays: readonly HistoricalPlay[] = []) {
  const games = club.games;
  if (!games || games.gameTitleHistoryRecovered) return false;
  const roster = new Set(club.members.map(member => member.id));
  const titles = games.gameTitles ??= Object.create(null) as Record<string, GameTitleProgress>;
  const plays = new Map<string, Set<DailyQuestGame>>();
  function addPlay(memberId: string, game: DailyQuestGame) {
    if (!roster.has(memberId)) return;
    const played = plays.get(memberId) ?? new Set<DailyQuestGame>();
    played.add(game);
    plays.set(memberId, played);
  }
  for (const row of recordedPlays) if (Object.hasOwn(gameByCreditKind, row.kind)) addPlay(row.memberId, gameByCreditKind[row.kind]);
  for (const [id, daily] of Object.entries(games.dailyQuests ?? {})) {
    for (const game of daily.playedGames ?? []) addPlay(id, game);
  }
  for (const [id, wallet] of Object.entries(games.wallets)) {
    if (wallet.spins?.length) addPlay(id, "wheel");
    if (wallet.flips?.length) addPlay(id, "coinflip");
    if (wallet.blackjack?.recent?.length) addPlay(id, "blackjack");
    if (wallet.baccarat?.length) addPlay(id, "baccarat");
  }
  const matches: Match[] = [];
  for (const room of games.rooms) {
    if (!room.guestId || !["won", "draw"].includes(room.status)) continue;
    const players = [room.hostId, room.guestId];
    for (const id of players) addPlay(id, "xo");
    if (!room.finishReason) matches.push({ game: "xo", at: room.updatedAt, players, winner: room.winnerId, close: false });
  }
  for (const room of games.tienLenRooms ?? []) {
    if (room.status !== "finished" || !room.winnerId || room.settlement?.refunded) continue;
    const players = room.players.filter(player => !player.bot);
    for (const player of players) addPlay(player.id, "tien-len");
    if (players.length < 2 || players.length !== room.players.length || players.some(player => player.out)) continue;
    matches.push({ game: "tien-len", at: room.lastEvent?.at ?? room.updatedAt, players: players.map(player => player.id),
      winner: room.winnerId, close: players.some(player => player.id !== room.winnerId && player.cardCount === 1) });
  }

  const older = new Map<string, GameTitleProgress>();
  for (const match of matches.filter(match => match.at < titleTrackingStart).sort((a, b) => a.at - b.at)) {
    for (const id of match.players) {
      if (!roster.has(id)) continue;
      const progress = older.get(id) ?? newGameTitleProgress();
      recordGameTitleMatch(progress, match.game, id === match.winner, match.close);
      older.set(id, progress);
    }
  }
  for (const [id, played] of plays) {
    const progress = titles[id] ??= newGameTitleProgress();
    progress.played = [...new Set([...progress.played, ...played])];
    const historical = older.get(id);
    if (!historical) continue;
    if (progress.matches === progress.streak) progress.streak += historical.streak;
    progress.bestStreak = Math.max(progress.bestStreak, historical.bestStreak, progress.streak);
    progress.matches += historical.matches;
    progress.wins += historical.wins;
    progress.caroWins += historical.caroWins;
    progress.tienLenWins += historical.tienLenWins;
    progress.closeWins += historical.closeWins;
  }
  games.gameTitleHistoryRecovered = true;
  return true;
}

export async function initializeGameTitleHistory(db: D1Database, club: Club, revision: number) {
  if (!club.games || club.games.gameTitleHistoryRecovered) return false;
  await ensureCreditHistory(db);
  const { results } = await db.prepare(`
    SELECT DISTINCT member_id AS memberId, kind FROM credit_history
    WHERE write_revision <= ? AND (kind IN ('wheel', 'coinflip') OR (
      kind IN ('xo', 'blackjack', 'mysteryBox', 'nhipPho', 'coCaNgua', 'baccarat', 'tienLen')
      AND change_cents > 0 AND label NOT LIKE '%Hoàn%'
    ))
  `).bind(revision).all<HistoricalPlay>();
  return recoverGameTitleHistory(club, results);
}
