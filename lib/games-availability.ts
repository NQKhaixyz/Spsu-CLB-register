export const gameplayEnabled = true;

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
