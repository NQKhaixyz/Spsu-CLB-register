export const WAITING_ROOM_TIMEOUT_MS = 30 * 60_000;
export const OCCUPIED_WAITING_ROOM_TIMEOUT_MS = 12 * 60 * 60_000;

export type WaitingRoomClock = { updatedAt: number; waitingAloneSince?: number };

export function updateWaitingRoomOccupancy(room: WaitingRoomClock, hasGuest: boolean, now: number) {
  if (hasGuest) delete room.waitingAloneSince;
  else room.waitingAloneSince ??= now;
}

export function waitingRoomExpired(room: WaitingRoomClock, now: number, hasGuest = false) {
  return hasGuest ? room.updatedAt + OCCUPIED_WAITING_ROOM_TIMEOUT_MS <= now
    : (room.waitingAloneSince ?? room.updatedAt) + WAITING_ROOM_TIMEOUT_MS <= now;
}
