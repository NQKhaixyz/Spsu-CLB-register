export const MYSTERY_TILE_COUNT = 12;
export const MYSTERY_ROOM_CAPACITY = 6;
export const MYSTERY_MAX_TRAPS = 6;
export const MYSTERY_TURN_MS = 45_000;
const waitingLifetimeMs = 30 * 60_000;
const recapLifetimeMs = 24 * 60 * 60_000;
const maxActiveRooms = 60;
const maxRecaps = 80;
const maxReceipts = 96;
const maxStake = Math.floor(Number.MAX_SAFE_INTEGER / (100 * MYSTERY_ROOM_CAPACITY));

type Seat = { memberId: string; ready: boolean; status: "live" | "trap" | "forfeit"; departed?: true };
type Reveal = { tile: number; trap: boolean; memberId: string };
type Receipt = { requestId: string; memberId: string; payload: string };
type RoomStatus = "waiting" | "playing" | "finished" | "cancelled";
type FinishReason = "normal" | "no-winner" | "host-cancelled" | "expired";

export type MysteryRoom = {
  id: string;
  hostId: string;
  traps: number;
  stake: number;
  version: number;
  status: RoomStatus;
  seats: Seat[];
  updatedAt: number;
  board: number;
  trapTiles: number[];
  revealed: Reveal[];
  receipts: Receipt[];
  lastReveal?: Reveal & { board: number };
  turnMemberId?: string;
  turnDeadline?: number;
  winnerId?: string;
  finishReason?: FinishReason;
};

export type MysteryOpenRoom = Pick<MysteryRoom, "id" | "hostId" | "traps" | "stake" | "version"> & { count: number };
export type MysteryRoomView = Omit<MysteryRoom, "trapTiles" | "receipts" | "seats" | "updatedAt"> & {
  seats: Omit<Seat, "departed">[];
};
export type MysteryView = { open: MysteryOpenRoom[]; room: MysteryRoomView | null };

type RoomCommand = { requestId: string; roomId: string; version: number };
export type MysteryCommand =
  | { kind: "create"; requestId: string; traps: number; stake: number }
  | (RoomCommand & { kind: "join" | "start" | "leave" | "draw" })
  | (RoomCommand & { kind: "ready"; ready: boolean });

export type MysteryFunds = {
  start(room: MysteryRoom): void;
  finish(room: MysteryRoom, winnerId: string | undefined): void;
};
export type MysteryDraw = (limit: number) => number;
export type MysteryOptions = { now: number; activeMemberIds: ReadonlySet<string>; funds: MysteryFunds; random?: MysteryDraw };

export class MysteryRuleError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function requireMystery(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new MysteryRuleError(message, status);
}

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const isIntegerBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

export function parseMysteryCommand(raw: unknown): MysteryCommand {
  requireMystery(raw && typeof raw === "object" && !Array.isArray(raw), "Thao tác không hợp lệ");
  const data = raw as Record<string, unknown>;
  requireMystery(validId(data.requestId), "Mã thao tác không hợp lệ");
  requireMystery(!Object.hasOwn(data, "tile"), "Ô được chọn ngẫu nhiên trên máy chủ");
  if (data.kind === "create") {
    requireMystery(isIntegerBetween(data.traps, 1, MYSTERY_MAX_TRAPS), "Chọn từ 1 đến 6 ô rủi ro");
    requireMystery(isIntegerBetween(data.stake, 1, maxStake), "Nhập mức cược nguyên lớn hơn 0");
    return { kind: "create", requestId: data.requestId, traps: data.traps, stake: data.stake };
  }
  requireMystery(validId(data.roomId) && isIntegerBetween(data.version, 0, Number.MAX_SAFE_INTEGER), "Mã phòng hoặc phiên bản không hợp lệ");
  const command = { requestId: data.requestId, roomId: data.roomId, version: data.version };
  if (data.kind === "ready") {
    requireMystery(typeof data.ready === "boolean", "Chọn trạng thái sẵn sàng");
    return { ...command, kind: "ready", ready: data.ready };
  }
  requireMystery(data.kind === "join" || data.kind === "start" || data.kind === "leave" || data.kind === "draw", "Thao tác không hợp lệ");
  return { ...command, kind: data.kind };
}

function secureDraw(limit: number) {
  const value = new Uint32Array(1);
  const range = 2 ** 32;
  const cutoff = range - range % limit;
  do { crypto.getRandomValues(value); } while (value[0] >= cutoff);
  return value[0] % limit;
}

function selectRandom<T>(choices: readonly T[], random: MysteryDraw) {
  const index = random(choices.length);
  if (!isIntegerBetween(index, 0, choices.length - 1)) throw new Error("Invalid random draw");
  return choices[index];
}

const tileNumbers = Array.from({ length: MYSTERY_TILE_COUNT }, (_, tile) => tile);

function shuffleBoard(room: MysteryRoom, random: MysteryDraw) {
  const remaining = [...tileNumbers];
  const traps: number[] = [];
  for (let count = 0; count < room.traps; count++) {
    const tile = selectRandom(remaining, random);
    traps.push(tile);
    remaining.splice(remaining.indexOf(tile), 1);
  }
  room.board++;
  room.trapTiles = traps;
  room.revealed = [];
}

const isActiveRoom = (room: MysteryRoom) => room.status === "waiting" || room.status === "playing";
const isWaitingExpired = (room: MysteryRoom, now: number) => now - room.updatedAt >= waitingLifetimeMs;
const isRecapExpired = (room: MysteryRoom, now: number) => now - room.updatedAt >= recapLifetimeMs;
const seatIn = (room: MysteryRoom, memberId: string) =>
  room.seats.find(seat => seat.memberId === memberId && !seat.departed);

function trimRecaps(rooms: MysteryRoom[]) {
  const recaps = rooms.filter(room => !isActiveRoom(room));
  if (recaps.length <= maxRecaps) return;
  const expired = new Set(recaps.sort((a, b) => b.updatedAt - a.updatedAt).slice(maxRecaps));
  for (let index = rooms.length - 1; index >= 0; index--) {
    if (expired.has(rooms[index])) rooms.splice(index, 1);
  }
}

function touchRoom(room: MysteryRoom, now: number) {
  room.updatedAt = now;
  room.version++;
}

function setTurn(room: MysteryRoom, memberId: string, now: number) {
  room.turnMemberId = memberId;
  room.turnDeadline = now + MYSTERY_TURN_MS;
}

function clearTurn(room: MysteryRoom) {
  delete room.turnMemberId;
  delete room.turnDeadline;
}

function finishRoom(room: MysteryRoom, winnerId: string | undefined, funds: MysteryFunds) {
  room.status = "finished";
  room.finishReason = winnerId ? "normal" : "no-winner";
  if (winnerId) room.winnerId = winnerId;
  clearTurn(room);
  room.trapTiles = [];
  funds.finish(room, winnerId);
}

function cancelWaiting(room: MysteryRoom, reason: "host-cancelled" | "expired") {
  room.status = "cancelled";
  room.finishReason = reason;
}

function continueRoom(room: MysteryRoom, now: number, funds: MysteryFunds, advance: boolean) {
  const alive = room.seats.filter(seat => seat.status === "live");
  if (alive.length <= 1) {
    finishRoom(room, alive[0]?.memberId, funds);
  } else if (advance) {
    const turnIndex = room.seats.findIndex(seat => seat.memberId === room.turnMemberId);
    const next = room.seats.slice(turnIndex + 1).find(seat => seat.status === "live") ?? alive[0];
    setTurn(room, next.memberId, now);
  }
}

function forfeitSeats(room: MysteryRoom, seats: readonly Seat[], options: MysteryOptions) {
  for (const seat of seats) seat.status = "forfeit";
  continueRoom(room, options.now, options.funds, seats.some(seat => seat.memberId === room.turnMemberId));
}

export function mysteryNeedsTick(rooms: MysteryRoom[] | undefined, activeMemberIds: ReadonlySet<string>, now: number) {
  return (rooms ?? []).some(room => {
    if (room.status === "waiting")
      return isWaitingExpired(room, now) || room.seats.some(seat => !activeMemberIds.has(seat.memberId));
    if (room.status === "playing")
      return (room.turnDeadline !== undefined && now >= room.turnDeadline) ||
        room.seats.some(seat => seat.status === "live" && !activeMemberIds.has(seat.memberId));
    return isRecapExpired(room, now);
  });
}

export function tickMysteryRooms(rooms: MysteryRoom[], options: MysteryOptions) {
  const { now, activeMemberIds } = options;
  let changed = false;
  for (let index = rooms.length - 1; index >= 0; index--) {
    const room = rooms[index];
    if (room.status === "waiting") {
      if (isWaitingExpired(room, now) || !activeMemberIds.has(room.hostId)) {
        cancelWaiting(room, isWaitingExpired(room, now) ? "expired" : "host-cancelled");
      } else {
        const eligible = room.seats.filter(seat => activeMemberIds.has(seat.memberId));
        if (eligible.length === room.seats.length) continue;
        room.seats = eligible;
      }
    } else if (room.status === "playing") {
      const timedOut = room.turnDeadline !== undefined && now >= room.turnDeadline ? room.turnMemberId : undefined;
      const seats = room.seats.filter(seat => seat.status === "live" &&
        (!activeMemberIds.has(seat.memberId) || seat.memberId === timedOut));
      if (!seats.length) continue;
      forfeitSeats(room, seats, options);
    } else {
      if (!isRecapExpired(room, now)) continue;
      rooms.splice(index, 1);
      changed = true;
      continue;
    }
    touchRoom(room, now);
    changed = true;
  }
  if (changed) trimRecaps(rooms);
  return changed;
}

export function removeMysteryMember(rooms: MysteryRoom[], memberId: string, options: MysteryOptions, erase = false) {
  let changed = false;
  for (let index = rooms.length - 1; index >= 0; index--) {
    const room = rooms[index];
    const seat = room.seats.find(row => row.memberId === memberId);
    if (!seat) continue;
    if (erase) {
      if (room.status === "playing") finishRoom(room, undefined, options.funds);
      rooms.splice(index, 1);
    } else if (room.status === "waiting") {
      if (room.hostId === memberId) cancelWaiting(room, "host-cancelled");
      else room.seats = room.seats.filter(row => row !== seat);
      touchRoom(room, options.now);
    } else if (room.status === "playing" && seat.status === "live") {
      forfeitSeats(room, [seat], options);
      touchRoom(room, options.now);
    } else continue;
    changed = true;
  }
  if (changed) trimRecaps(rooms);
  return changed;
}

export function mysteryView(rooms: MysteryRoom[] | undefined, viewerId: string, now: number): MysteryView {
  const open: MysteryOpenRoom[] = [];
  const memberships: MysteryRoom[] = [];
  for (const room of rooms ?? []) {
    const waiting = room.status === "waiting" && !isWaitingExpired(room, now);
    if (waiting && room.seats.length < MYSTERY_ROOM_CAPACITY) {
      open.push({ id: room.id, hostId: room.hostId, traps: room.traps, stake: room.stake,
        count: room.seats.length, version: room.version });
    }
    if ((waiting || room.status === "playing" || (!isActiveRoom(room) && !isRecapExpired(room, now))) && seatIn(room, viewerId))
      memberships.push(room);
  }
  const own = memberships.sort((a, b) => Number(isActiveRoom(b)) - Number(isActiveRoom(a)) || b.updatedAt - a.updatedAt)[0];
  if (!own) return { open, room: null };
  return { open, room: {
    id: own.id, hostId: own.hostId, traps: own.traps, stake: own.stake, version: own.version, status: own.status,
    seats: own.seats.map(({ memberId, ready, status }) => ({ memberId, ready, status })),
    board: own.board, revealed: own.revealed, lastReveal: own.lastReveal,
    turnMemberId: own.turnMemberId, turnDeadline: own.turnDeadline, winnerId: own.winnerId, finishReason: own.finishReason,
  } };
}

function commandPayload(command: Exclude<MysteryCommand, {kind: "create"}>) {
  return JSON.stringify([command.kind, command.version, command.kind === "ready" ? command.ready : null]);
}

function availableForSeat(rooms: MysteryRoom[], memberId: string, now: number) {
  return !rooms.some(room => isActiveRoom(room) &&
    (room.status !== "waiting" || !isWaitingExpired(room, now)) && seatIn(room, memberId));
}

function makeRoom(rooms: MysteryRoom[], memberId: string, command: Extract<MysteryCommand, {kind: "create"}>, now: number) {
  const previous = rooms.find(room => room.id === command.requestId);
  if (previous) {
    requireMystery(previous.hostId === memberId && previous.traps === command.traps && previous.stake === command.stake,
      "Mã phòng đã được sử dụng", 409);
    return;
  }
  requireMystery(availableForSeat(rooms, memberId, now), "Bạn đang ở phòng khác", 409);
  requireMystery(rooms.filter(room => isActiveRoom(room) &&
    (room.status !== "waiting" || !isWaitingExpired(room, now))).length < maxActiveRooms, "Đã đủ phòng đang mở", 409);
  requireMystery(isIntegerBetween(command.traps, 1, MYSTERY_MAX_TRAPS) && isIntegerBetween(command.stake, 1, maxStake),
    "Cấu hình phòng không hợp lệ");
  rooms.unshift({ id: command.requestId, hostId: memberId, traps: command.traps, stake: command.stake,
    version: 0, status: "waiting", seats: [{ memberId, ready: false, status: "live" }],
    updatedAt: now, board: 0, trapTiles: [], revealed: [], receipts: [] });
}

export function applyMysteryCommand(rooms: MysteryRoom[], memberId: string, command: MysteryCommand, options: MysteryOptions) {
  const { now, activeMemberIds, funds, random = secureDraw } = options;
  requireMystery(activeMemberIds.has(memberId), "Tài khoản chưa thể tham gia", 403);
  if (command.kind === "create") {
    makeRoom(rooms, memberId, command, now);
    return;
  }

  const room = rooms.find(room => room.id === command.roomId);
  requireMystery(room, "Không tìm thấy phòng", 404);
  const payload = commandPayload(command);
  const previous = room.receipts.find(entry => entry.requestId === command.requestId);
  if (previous) {
    requireMystery(previous.memberId === memberId && previous.payload === payload, "Mã thao tác đã được sử dụng", 409);
    return;
  }
  requireMystery(room.version === command.version, "Phòng vừa thay đổi, kiểm tra lại", 409);
  requireMystery(room.status !== "waiting" || !isWaitingExpired(room, now), "Phòng chờ đã hết hạn", 409);
  const seat = seatIn(room, memberId);

  if (command.kind === "join") {
    requireMystery(room.status === "waiting" && room.seats.length < MYSTERY_ROOM_CAPACITY && activeMemberIds.has(room.hostId),
      "Phòng đã đầy hoặc đã bắt đầu", 409);
    requireMystery(availableForSeat(rooms, memberId, now), "Bạn đang ở một phòng", 409);
    room.seats.push({ memberId, ready: false, status: "live" });
  } else {
    requireMystery(seat, "Bạn chưa vào phòng này", 403);
    if (command.kind === "ready") {
      requireMystery(room.status === "waiting", "Phòng đã bắt đầu", 409);
      seat.ready = command.ready;
    } else if (command.kind === "start") {
      requireMystery(room.hostId === memberId, "Chỉ trưởng phòng có thể bắt đầu", 403);
      requireMystery(room.status === "waiting" && room.seats.length >= 2 &&
        room.seats.every(row => row.ready && activeMemberIds.has(row.memberId)),
        "Cần ít nhất hai người và tất cả đã sẵn sàng", 409);
      const first = selectRandom(room.seats, random);
      funds.start(room);
      room.status = "playing";
      shuffleBoard(room, random);
      setTurn(room, first.memberId, now);
    } else if (command.kind === "leave") {
      if (room.status === "waiting" && room.hostId !== memberId) {
        room.seats = room.seats.filter(row => row !== seat);
      } else {
        seat.departed = true;
        if (room.status === "waiting") cancelWaiting(room, "host-cancelled");
        if (room.status === "playing" && seat.status === "live") forfeitSeats(room, [seat], options);
      }
    } else {
      requireMystery(room.status === "playing" && room.turnMemberId === memberId && seat.status === "live",
        "Chưa đến lượt bạn", 409);
      requireMystery(room.turnDeadline !== undefined && now < room.turnDeadline, "Lượt của bạn đã hết giờ", 409);
      const opened = new Set(room.revealed.map(reveal => reveal.tile));
      const tile = selectRandom(tileNumbers.filter(slot => !opened.has(slot)), random);
      const trap = room.trapTiles.includes(tile);
      const revealed = { tile, trap, memberId };
      room.revealed.push(revealed);
      room.lastReveal = { ...revealed, board: room.board };
      if (trap) seat.status = "trap";
      continueRoom(room, now, funds, true);
      if (room.status === "playing" &&
        (room.revealed.length === MYSTERY_TILE_COUNT || room.revealed.filter(entry => entry.trap).length === room.traps))
        shuffleBoard(room, random);
    }
  }
  room.receipts.push({ requestId: command.requestId, memberId, payload });
  if (room.receipts.length > maxReceipts) room.receipts.shift();
  touchRoom(room, now);
  if (!isActiveRoom(room)) trimRecaps(rooms);
}
