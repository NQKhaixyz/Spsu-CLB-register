import type { Color, Square } from "chess.js";
import { z } from "zod";
import type { Club } from "./club";
import { chessMoveFrom, chessPosition, chessPromotions, chessResult, oppositeChessColor, type ChessMove, type ChessResult } from "./co-vua";
import { secureGameIndex } from "./game-random";
import { waitingRoomExpired } from "./game-room-timeout";

const codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const roomCode = z.string().trim().toUpperCase().regex(/^[2-9A-HJ-NP-Z]{5}$/u);
const square = z.custom<Square>(value => typeof value === "string" && /^[a-h][1-8]$/u.test(value));
const version = z.number().int().nonnegative();
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  z.object({ action: z.literal("join"), roomId: roomCode }),
  z.object({ action: z.literal("cancel"), roomId: roomCode }),
  z.object({ action: z.enum(["resign", "offer-draw", "accept-draw", "decline-draw"]), roomId: roomCode, version }),
  z.object({ action: z.literal("move"), roomId: roomCode, version,
    move: z.object({ from: square, to: square, promotion: z.enum(chessPromotions).optional() }) }),
]);

const chessRoomLifetimeMs = 7 * 24 * 60 * 60_000;
const maxOpenRooms = 60;
const maxFinishedRooms = 60;

export type ChessCommand = z.infer<typeof commandSchema>;

export type ChessRoom = {
  id: string;
  hostId: string;
  guestId?: string;
  updatedAt: number;
  version: number;
  moves: ChessMove[];
  drawOfferedBy?: Color;
  result?: ChessResult;
};

type OpenChessRoom = Pick<ChessRoom, "id" | "hostId">;
export type ChessView = { revision: number; room?: ChessRoom; open: OpenChessRoom[] };

export class ChessRoomError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function parseChessCommand(raw: unknown): ChessCommand {
  const parsed = commandSchema.safeParse(raw);
  if (!parsed.success) throw new ChessRoomError("Thao tác hoặc mã bàn cờ không hợp lệ");
  return parsed.data;
}

function isPlayer(room: ChessRoom, memberId: string) {
  return room.hostId === memberId || room.guestId === memberId;
}

function retainedChessRooms(rooms: readonly ChessRoom[], now: number) {
  return rooms.filter(room => room.guestId || room.result
    ? now < room.updatedAt + chessRoomLifetimeMs
    : !waitingRoomExpired(room, now));
}

export function closeExpiredChessWaitingRooms(club: Club, now: number) {
  const rooms = club.games?.chessRooms;
  if (!rooms?.length) return false;
  const kept = rooms.filter(room => room.guestId || room.result || !waitingRoomExpired(room, now));
  if (kept.length === rooms.length) return false;
  club.games!.chessRooms = kept;
  return true;
}

function roomList(club: Club, memberId: string, now: number) {
  const rooms = retainedChessRooms(club.games?.chessRooms ?? [], now);
  const open = rooms.filter(room => !room.result && !room.guestId);
  const live = rooms.find(room => !room.result && isPlayer(room, memberId));
  return { rooms, open, live };
}

export function chessRoomView(club: Club, memberId: string, revision: number, now: number, roomId?: string): ChessView {
  const { rooms, open, live } = roomList(club, memberId, now);
  const requested = roomId && rooms.find(room => room.id === roomId.toUpperCase() && isPlayer(room, memberId));
  const room = live ?? (requested || undefined) ?? rooms.filter(room => room.result && isPlayer(room, memberId))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return { revision, room, open: open.map(({ id, hostId }) => ({ id, hostId })) };
}

export function chessLobbyRooms(club: Club, memberId: string, now: number) {
  const { open, live } = roomList(club, memberId, now);
  return [...open, ...(live?.guestId ? [live] : [])].map(room => ({
    id: room.id,
    hostId: room.hostId,
    count: room.guestId ? 2 : 1,
    status: room.guestId ? "playing" as const : "waiting" as const,
    member: isPlayer(room, memberId),
  }));
}

function makeRoomCode(rooms: readonly ChessRoom[]) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const code = Array.from({ length: 5 }, () => codeAlphabet[secureGameIndex(codeAlphabet.length)]).join("");
    if (!rooms.some(room => room.id === code)) return code;
  }
  throw new ChessRoomError("Chưa tạo được mã bàn cờ. Vui lòng thử lại", 503);
}

export function applyChessCommand(club: Club, memberId: string, command: ChessCommand, now: number) {
  if (!club.members.some(member => member.id === memberId && member.active))
    throw new ChessRoomError("Vui lòng đăng nhập để chơi", 401);

  const { rooms, live } = roomList(club, memberId, now);
  const recent = new Set(rooms.filter(room => room.result).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, maxFinishedRooms));
  const games = club.games ??= { wallets: {}, rooms: [] };
  games.chessRooms = rooms.filter(room => !room.result || recent.has(room));

  if (command.action === "create") {
    if (live) return live.id;
    if (rooms.filter(room => !room.result).length >= maxOpenRooms)
      throw new ChessRoomError("Đã đủ số bàn mở. Hãy vào một bàn có sẵn", 409);
    const id = makeRoomCode(rooms);
    games.chessRooms.push({ id, hostId: memberId, updatedAt: now, version: 0, moves: [] });
    return id;
  }

  const room = rooms.find(item => item.id === command.roomId);
  if (!room) throw new ChessRoomError("Bàn cờ đã đóng hoặc mã bàn không đúng", 404);

  if (command.action === "join") {
    if (isPlayer(room, memberId) && !room.result) return room.id;
    if (live) throw new ChessRoomError("Bạn đang ở một bàn Cờ vua khác", 409);
    if (room.guestId || room.result) throw new ChessRoomError("Bàn này đã bắt đầu hoặc đã kết thúc", 409);
    room.guestId = memberId;
  } else {
    if (!isPlayer(room, memberId)) throw new ChessRoomError("Bạn chưa tham gia bàn cờ này", 403);
    if (command.action === "cancel") {
      if (room.guestId || room.result) throw new ChessRoomError("Bàn này đã bắt đầu hoặc đã kết thúc", 409);
      games.chessRooms = games.chessRooms.filter(item => item !== room);
      return;
    }
    if (!room.guestId || room.result) throw new ChessRoomError("Bàn cờ không còn ở trạng thái đang chơi", 409);
    if (room.version !== command.version) throw new ChessRoomError("Bàn cờ vừa cập nhật. Vui lòng thử lại", 409);

    const color = room.hostId === memberId ? "w" : "b";
    if (command.action === "move") {
      const position = chessPosition(room.moves);
      if (position.turn() !== color) throw new ChessRoomError("Chưa đến lượt bạn", 409);
      const { from, to, promotion } = command.move;
      const legal = position.moves({ square: from, verbose: true }).find(move => move.to === to && move.promotion === promotion);
      if (!legal) throw new ChessRoomError("Nước đi không hợp lệ");
      position.move(legal);
      room.moves.push(chessMoveFrom(legal));
      room.result = chessResult(position);
      if (room.drawOfferedBy !== color) delete room.drawOfferedBy;
    } else if (command.action === "resign") {
      room.result = { reason: "resigned", winner: oppositeChessColor(color) };
    } else if (command.action === "offer-draw") {
      if (room.drawOfferedBy === oppositeChessColor(color))
        throw new ChessRoomError("Đối thủ đã gửi đề nghị hòa", 409);
      if (room.drawOfferedBy === color) return room.id;
      room.drawOfferedBy = color;
    } else {
      if (room.drawOfferedBy !== oppositeChessColor(color))
        throw new ChessRoomError("Không có đề nghị hòa từ đối thủ", 409);
      if (command.action === "accept-draw") room.result = { reason: "agreement", winner: null };
      delete room.drawOfferedBy;
    }
  }

  if (room.result) delete room.drawOfferedBy;
  room.version++;
  room.updatedAt = now;
  return room.id;
}
