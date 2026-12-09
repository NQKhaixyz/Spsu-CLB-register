export const gameplayEnabled = true;

const retiredGames = ["meo-san-ca", "coinflip", "wheel", "plinko", "off", "blackjack", "baccarat"] as const;
type RetiredGame = (typeof retiredGames)[number];
const retiredGameIds: ReadonlySet<string> = new Set(retiredGames);

export const isRetiredGame = (id: string | null): id is RetiredGame =>
  id !== null && retiredGameIds.has(id);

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
