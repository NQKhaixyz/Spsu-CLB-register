export const gameplayEnabled = false;

const workspaceCreditPaths = new Set([
  "/api/games/exchange",
  "/api/games/loans",
  "/api/games/history",
  "/api/games/chat",
  "/api/games/chat/presence",
]);

export function isHiddenGameRequest(path: string) {
  const endpoint = path.replace(/\/+$/, "");
  return !gameplayEnabled &&
    (endpoint === "/api/games" || endpoint.startsWith("/api/games/")) &&
    !workspaceCreditPaths.has(endpoint);
}
