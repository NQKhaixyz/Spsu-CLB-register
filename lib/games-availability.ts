export const gameplayEnabled = true;

const retiredGames = ["nhip-pho", "coinflip", "wheel", "plinko", "off"] as const;
type RetiredGame = (typeof retiredGames)[number];
const retiredGameIds: ReadonlySet<string> = new Set(retiredGames);

export const isRetiredGame = (id: string | null): id is RetiredGame =>
  id !== null && retiredGameIds.has(id);

export const cardGameIds = ["tien-len", "blackjack", "baccarat"] as const;
export type CardGame = (typeof cardGameIds)[number];
const cardGames: ReadonlySet<string> = new Set(cardGameIds);

export const isCardGame = (id: string): id is CardGame => cardGames.has(id);

export function retiredGameResponse() {
  return Response.json({ error: "Trò chơi này đã đóng." }, {
    status: 410, headers: { "Cache-Control": "no-store" },
  });
}

const workspaceCreditPaths = new Set([
  "/api/games/loans",
  "/api/games/history",
  "/api/games/chat",
  "/api/games/chat/presence",
]);

export function isHiddenGameRequest(path: string, enabled: boolean = gameplayEnabled) {
  const endpoint = path.replace(/\/+$/, "");
  return !enabled &&
    (endpoint === "/api/games" || endpoint.startsWith("/api/games/")) &&
    !workspaceCreditPaths.has(endpoint);
}
