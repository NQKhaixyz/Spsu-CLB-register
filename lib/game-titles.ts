import type { DailyQuestGame } from "./daily-quests";

export type GameTitleProgress = {
  played: DailyQuestGame[];
  matches: number;
  wins: number;
  caroWins: number;
  tienLenWins: number;
  streak: number;
  bestStreak: number;
  closeWins: number;
  equipped?: GameTitleId | null;
};

export const gameTitles = [
  { id: "rookie", name: "Tân thủ", icon: "🌱", condition: "Chơi một lượt trong một trò chơi", unlocked: (p: GameTitleProgress) => p.played.length >= 1 },
  { id: "arcade-king", name: "Vua trò chơi", icon: "👑", condition: "Chơi 6 trò khác nhau", unlocked: (p: GameTitleProgress) => p.played.length >= 6 },
  { id: "caro-master", name: "Cao thủ Caro", icon: "🎯", condition: "Thắng 10 ván Caro", unlocked: (p: GameTitleProgress) => p.caroWins >= 10 },
  { id: "strategist", name: "Bậc thầy chiến thuật", icon: "🧠", condition: "Thắng 10 ván Tiến lên Bắc hoặc Nam", unlocked: (p: GameTitleProgress) => p.tienLenWins >= 10 },
  { id: "undefeated", name: "Chiến thần bất bại", icon: "⚔️", condition: "Thắng liên tiếp 5 ván Caro hoặc Tiến lên", unlocked: (p: GameTitleProgress) => p.bestStreak >= 5 },
  { id: "rival", name: "Kỳ phùng địch thủ", icon: "🤝", condition: "Hoàn thành 25 ván Caro hoặc Tiến lên", unlocked: (p: GameTitleProgress) => p.matches >= 25 },
  { id: "comeback", name: "Thánh lật kèo", icon: "⚡", condition: "Thắng 3 ván Tiến lên khi đối thủ còn đúng 1 lá", unlocked: (p: GameTitleProgress) => p.closeWins >= 3 },
  { id: "legend", name: "Huyền thoại", icon: "🏆", condition: "Thắng tổng cộng 50 ván Caro và Tiến lên", unlocked: (p: GameTitleProgress) => p.wins >= 50 },
] as const;

export type GameTitleId = typeof gameTitles[number]["id"];

export function newGameTitleProgress(): GameTitleProgress {
  return { played: [], matches: 0, wins: 0, caroWins: 0, tienLenWins: 0, streak: 0, bestStreak: 0, closeWins: 0 };
}

export function recordGameTitleMatch(progress: GameTitleProgress, game: "xo" | "tien-len", won: boolean, close: boolean) {
  if (!progress.played.includes(game)) progress.played.push(game);
  progress.matches += 1;
  if (!won) {
    progress.streak = 0;
    return;
  }
  progress.wins += 1;
  progress.streak += 1;
  progress.bestStreak = Math.max(progress.bestStreak, progress.streak);
  if (game === "xo") progress.caroWins += 1;
  else progress.tienLenWins += 1;
  if (close) progress.closeWins += 1;
}

export function gameTitleCollection(progress?: GameTitleProgress) {
  return {
    equipped: progress?.equipped,
    unlocked: progress ? gameTitles.filter(title => title.unlocked(progress)).map(title => title.id) : [],
  };
}

export function displayedGameTitle(progress?: GameTitleProgress) {
  if (!progress || progress.equipped === null) return;
  return progress.equipped ?? gameTitles.findLast(title => title.unlocked(progress))?.id;
}
