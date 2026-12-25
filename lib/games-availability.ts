export const gameplayEnabled = true;
export const WHEEL_GAME_TITLE = "Vòng quay may mắn";
export const MYSTERY_BOX_GAME_TITLE = "Cò quay Nga";

const retiredGames = ["meo-san-ca", "meo-xi-khoi", "coinflip", "plinko", "off", "blackjack", "baccarat"] as const;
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
  "/api/games/chat/voice",
]);

export function isHiddenGameRequest(path: string, enabled: boolean = gameplayEnabled) {
  const endpoint = path.replace(/\/+$/, "");
  return !enabled &&
    (endpoint === "/api/games" || endpoint.startsWith("/api/games/")) &&
    !workspaceCreditPaths.has(endpoint);
}
