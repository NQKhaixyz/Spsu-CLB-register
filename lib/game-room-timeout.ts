export const WAITING_ROOM_TIMEOUT_MS = 12 * 60 * 60_000;

export function waitingRoomExpired(updatedAt: number, now: number) {
  return updatedAt + WAITING_ROOM_TIMEOUT_MS <= now;
}
