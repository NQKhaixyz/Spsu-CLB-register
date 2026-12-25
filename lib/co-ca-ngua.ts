import { updateWaitingRoomOccupancy, waitingRoomExpired, type WaitingRoomClock } from "./game-room-timeout";
import { secureGameIndex } from "./game-random";

export class LudoError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const LUDO_TRACK_LENGTH = 52;
export const LUDO_HOME_STEPS = 6;
export const LUDO_HORSES_PER_PLAYER = 4;
export const LUDO_MAX_PLAYERS = 4;
export const LUDO_MAX_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / (100 * LUDO_MAX_PLAYERS));
export const LUDO_TURN_MS = 30_000;
export const LUDO_BOT_DELAY_MS = 950;
export const LUDO_MAX_STREAK = 2;
export const LUDO_BOT_PAYOUT_PERCENT = 80;

export function ludoRoomPotCents(stake: number, players: readonly { bot?: boolean }[]): number {
  if (stake <= 0) return 0;
  return stake * players.reduce((sum, player) => sum + (player.bot ? LUDO_BOT_PAYOUT_PERCENT : 100), 0);
}

export type LudoSeat = 0 | 1 | 2 | 3;

export const LUDO_TEAMS: Record<LudoSeat, {
  id: "red" | "blue" | "yellow" | "green";
  name: string;
  short: string;
  accessory: string;
  color: string;
  soft: string;
}> = {
  0: { id: "red", name: "Ngựa Dâu Tây", short: "Dâu Tây", accessory: "Nơ dâu tây", color: "#ff6b8b", soft: "#ffe1ea" },
  1: { id: "blue", name: "Cá Ngựa Biển", short: "Biển Xanh", accessory: "Vương miện bọt biển", color: "#4da8ff", soft: "#dff1ff" },
  2: { id: "yellow", name: "Kỳ Lân Nắng", short: "Nắng Vàng", accessory: "Sừng sao vàng", color: "#ffb830", soft: "#fff3cc" },
  3: { id: "green", name: "Ngựa Cỏ Mây", short: "Cỏ Mây", accessory: "Chồi cỏ 4 lá", color: "#34c77b", soft: "#dcfce9" },
};

export const LUDO_START_INDEX: Record<LudoSeat, number> = {
  0: 0,
  1: 13,
  2: 26,
  3: 39,
};

export const LUDO_GATE_INDEX: Record<LudoSeat, number> = {
  0: 51,
  1: 12,
  2: 25,
  3: 38,
};

export const LUDO_TRACK_COORDS: readonly [row: number, col: number][] = [
  // 0..5: Red home stretch out
  [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // 6..11: Up left side of top arm
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // 12: Blue gate
  [0, 7],
  // 13..18: Blue start & down right side of top arm
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // 19..24: Right top edge of right arm
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // 25: Yellow gate
  [7, 14],
  // 26..31: Yellow start & left bottom edge of right arm
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // 32..37: Down right side of bottom arm
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // 38: Green gate
  [14, 7],
  // 39..44: Green start & up left side of bottom arm
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // 45..50: Left bottom edge of left arm
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // 51: Red gate
  [7, 0],
];

export const LUDO_HOME_COORDS: Record<LudoSeat, readonly [row: number, col: number][]> = {
  0: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  3: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
};

export function ludoSeatsForCount(seats: number): LudoSeat[] {
  if (seats === 2) return [0, 2];
  if (seats === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

export function ludoGlobalTrackIndex(seat: LudoSeat, progress: number) {
  if (progress < 0 || progress >= LUDO_TRACK_LENGTH) return -1;
  return (LUDO_START_INDEX[seat] + progress) % LUDO_TRACK_LENGTH;
}

export function ludoHorseCoord(seat: LudoSeat, progress: number): { row: number; col: number } | null {
  if (progress < 0) return null;
  if (progress < LUDO_TRACK_LENGTH) {
    const [row, col] = LUDO_TRACK_COORDS[ludoGlobalTrackIndex(seat, progress)];
    return { row, col };
  }
  const homeIdx = progress - LUDO_TRACK_LENGTH;
  if (homeIdx >= 0 && homeIdx < LUDO_HOME_STEPS) {
    const [row, col] = LUDO_HOME_COORDS[seat][homeIdx];
    return { row, col };
  }
  return null;
}

export function ludoHorsePathCoords(seat: LudoSeat, fromPos: number, toPos: number): { row: number; col: number }[] {
  if (fromPos < 0) {
    const coord = ludoHorseCoord(seat, toPos);
    return coord ? [coord] : [];
  }
  const coords: { row: number; col: number }[] = [];
  for (let p = fromPos + 1; p <= toPos; p++) {
    const coord = ludoHorseCoord(seat, p);
    if (coord) coords.push(coord);
  }
  return coords;
}

export type LudoIdentity = { id: string; name: string };

export type LudoPlayer = {
  id: string;
  name: string;
  seat: LudoSeat;
  bot?: true;
  horses: [number, number, number, number];
  out?: true;
  kicks: number;
};

export type LudoKickedInfo = {
  playerId: string;
  seat: LudoSeat;
  horseIndex: number;
  trackIndex: number;
};

export type LudoLastEvent = {
  seq: number;
  kind: "roll" | "exit" | "move" | "kick" | "home" | "skip" | "win" | "forfeit";
  actorId: string;
  seat: LudoSeat;
  dice?: number;
  horseIndex?: number;
  fromPos?: number;
  toPos?: number;
  kicked?: LudoKickedInfo;
  bonus?: boolean;
  note: string;
  at: number;
};

export type LudoSettlement = {
  winnerId?: string;
  potCents: number;
  refunded?: true;
  winnerLoanRepaymentCents?: number;
  walletChanges: Record<string, number>;
};

export type LudoRoom = WaitingRoomClock & {
  id: string;
  host: string;
  seats: number;
  solo?: true;
  stake: number;
  potCents?: number;
  wageredBy?: string[];
  stakeDebits?: Record<string, number>;
  settled?: true;
  settlement?: LudoSettlement;
  dismissedBy?: string[];
  status: "waiting" | "playing" | "finished";
  turn: number;
  step: "roll" | "move";
  dice?: number;
  streak: number;
  deadline?: number;
  winnerId?: string;
  players: LudoPlayer[];
  eventSeq: number;
  lastEvent?: LudoLastEvent;
  log: string[];
  version: number;
  createdAt: number;
  updatedAt: number;
};

export type LudoMoveOption = {
  horseIndex: number;
  fromPos: number;
  toPos: number;
  kind: "exit" | "move" | "kick" | "home";
  kicked?: LudoKickedInfo;
};

export type LudoOpenRoom = {
  id: string;
  host: string;
  count: number;
  seats: number;
  stake?: number;
  botCount?: number;
};

export type LudoRoomView = Omit<LudoRoom, "wageredBy" | "stakeDebits" | "dismissedBy">;

export type LudoView = {
  open: LudoOpenRoom[];
  room: LudoRoomView | null;
};

export type LudoCommand =
  | { kind: "create"; seats: 2 | 3 | 4; solo: boolean; stake?: number; bots?: number }
  | { kind: "join"; id: string }
  | { kind: "start" | "roll" | "leave" | "rematch" | "addBot" | "removeBot"; id: string; version: number }
  | { kind: "move"; id: string; version: number; horseIndex: number };

export type LudoFunds = {
  checkAffordable(memberId: string, stake: number): void;
  start(room: LudoRoom): { potCents: number; walletChanges?: Record<string, number> } | void;
  finish(room: LudoRoom, winnerId: string | undefined): LudoSettlement | void;
};

export const ludoRandom = secureGameIndex;

const roomPattern = /^[A-HJ-NP-Z2-9]{6}$/;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const botNames = ["Bé Mèo Máy", "Cáo Con Bot", "Thỏ Bông AI", "Gấu Mật AI"];
const idleExpiry = 24 * 60 * 60_000;
const finishedExpiry = 45 * 60_000;

function requireLudo(condition: unknown, message: string, status = 409): asserts condition {
  if (!condition) throw new LudoError(message, status);
}

export function parseLudoCommand(body: unknown): LudoCommand {
  if (!body || typeof body !== "object") throw new LudoError("Thao tác không hợp lệ");
  const data = body as Record<string, unknown>;
  if (data.kind === "create") {
    requireLudo(data.seats === 2 || data.seats === 3 || data.seats === 4, "Chọn bàn 2, 3 hoặc 4 chỗ", 400);
    requireLudo(typeof data.solo === "boolean", "Chọn chế độ chơi", 400);
    let stake = 0;
    if (data.stake !== undefined) {
      requireLudo(
        typeof data.stake === "number" && Number.isSafeInteger(data.stake) && data.stake >= 0 && data.stake <= LUDO_MAX_STAKE,
        "Mức cược phải là số nguyên từ 0 trở lên",
        400,
      );
      stake = data.stake;
    }
    let bots = 0;
    if (data.bots !== undefined) {
      requireLudo(
        typeof data.bots === "number" && Number.isSafeInteger(data.bots) && data.bots >= 0 && data.bots <= data.seats - 1,
        `Số lượng máy phải từ 0 đến ${data.seats - 1}`,
        400,
      );
      bots = data.bots;
    }
    if (data.solo) {
      stake = 0;
      bots = 0;
    }
    return { kind: "create", seats: data.seats, solo: data.solo, ...(stake ? { stake } : {}), ...(bots ? { bots } : {}) };
  }
  requireLudo(typeof data.id === "string" && roomPattern.test(data.id), "Mã phòng chưa hợp lệ", 400);
  if (data.kind === "join") return { kind: "join", id: data.id };
  requireLudo(Number.isSafeInteger(data.version), "Thao tác không hợp lệ", 400);
  const version = data.version as number;
  if (data.kind === "start" || data.kind === "roll" || data.kind === "leave" || data.kind === "rematch" || data.kind === "addBot" || data.kind === "removeBot") {
    return { kind: data.kind, id: data.id, version };
  }
  if (data.kind === "move") {
    requireLudo(
      typeof data.horseIndex === "number" && Number.isInteger(data.horseIndex) && data.horseIndex >= 0 && data.horseIndex < LUDO_HORSES_PER_PLAYER,
      "Chọn chú ngựa hợp lệ",
      400,
    );
    return { kind: "move", id: data.id, version, horseIndex: data.horseIndex };
  }
  throw new LudoError("Thao tác không hợp lệ", 400);
}

function addLog(room: LudoRoom, message: string) {
  room.log = [message, ...room.log].slice(0, 18);
}

function emitEvent(room: LudoRoom, event: Omit<LudoLastEvent, "seq">) {
  room.eventSeq += 1;
  room.lastEvent = { seq: room.eventSeq, ...event };
  addLog(room, event.note);
}

function occupantAtTrack(room: Pick<LudoRoom, "players">, trackIndex: number) {
  for (let pIdx = 0; pIdx < room.players.length; pIdx++) {
    const player = room.players[pIdx];
    if (player.out) continue;
    for (let hIdx = 0; hIdx < player.horses.length; hIdx++) {
      const pos = player.horses[hIdx];
      if (pos >= 0 && pos < LUDO_TRACK_LENGTH && ludoGlobalTrackIndex(player.seat, pos) === trackIndex) {
        return { playerIndex: pIdx, player, horseIndex: hIdx, progress: pos };
      }
    }
  }
  return null;
}

export function ludoLegalMoves(room: Pick<LudoRoom, "players">, playerIndex: number, dice: number): LudoMoveOption[] {
  const player = room.players[playerIndex];
  if (!player || player.out || dice < 1 || dice > 6) return [];
  const moves: LudoMoveOption[] = [];

  for (let horseIndex = 0; horseIndex < LUDO_HORSES_PER_PLAYER; horseIndex++) {
    const pos = player.horses[horseIndex];

    // 1. Inside stable: exit on 1 or 6
    if (pos === -1) {
      if (dice !== 1 && dice !== 6) continue;
      const startTrack = ludoGlobalTrackIndex(player.seat, 0);
      const occupant = occupantAtTrack(room, startTrack);
      if (occupant && occupant.player.id === player.id) continue;
      if (occupant) {
        moves.push({
          horseIndex,
          fromPos: -1,
          toPos: 0,
          kind: "kick",
          kicked: {
            playerId: occupant.player.id,
            seat: occupant.player.seat,
            horseIndex: occupant.horseIndex,
            trackIndex: startTrack,
          },
        });
      } else {
        moves.push({ horseIndex, fromPos: -1, toPos: 0, kind: "exit" });
      }
      continue;
    }

    // 2. On outer track (0..51)
    if (pos < LUDO_TRACK_LENGTH) {
      const toPos = pos + dice;
      if (toPos > LUDO_TRACK_LENGTH + LUDO_HOME_STEPS - 1) continue;

      // Intermediate outer track cells cannot be jumped over
      let blocked = false;
      const trackCheckEnd = Math.min(toPos - 1, LUDO_TRACK_LENGTH - 1);
      for (let step = pos + 1; step <= trackCheckEnd; step++) {
        if (occupantAtTrack(room, ludoGlobalTrackIndex(player.seat, step))) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      if (toPos < LUDO_TRACK_LENGTH) {
        const destTrack = ludoGlobalTrackIndex(player.seat, toPos);
        const occupant = occupantAtTrack(room, destTrack);
        if (occupant && occupant.player.id === player.id) continue;
        if (occupant) {
          moves.push({
            horseIndex,
            fromPos: pos,
            toPos,
            kind: "kick",
            kicked: {
              playerId: occupant.player.id,
              seat: occupant.player.seat,
              horseIndex: occupant.horseIndex,
              trackIndex: destTrack,
            },
          });
        } else {
          moves.push({ horseIndex, fromPos: pos, toPos, kind: "move" });
        }
      } else {
        // Entering home ladder: ensure no friendly horse occupies any passed/target home step
        const homeConflict = player.horses.some((otherPos, otherIdx) =>
          otherIdx !== horseIndex && otherPos >= LUDO_TRACK_LENGTH && otherPos <= toPos);
        if (homeConflict) continue;
        moves.push({ horseIndex, fromPos: pos, toPos, kind: "home" });
      }
      continue;
    }

    // 3. On home ladder (52..56)
    if (pos < LUDO_TRACK_LENGTH + LUDO_HOME_STEPS - 1) {
      const directTarget = pos + dice;
      const maxPos = LUDO_TRACK_LENGTH + LUDO_HOME_STEPS - 1;
      const currentStepNumber = pos - LUDO_TRACK_LENGTH + 1; // 1..5
      let toPos = directTarget <= maxPos ? directTarget : -1;
      // Classic VN exact-next-step assist: at home step k (1..5), rolling k+1 climbs 1 step to k+1
      if (toPos === -1 && dice === currentStepNumber + 1) {
        toPos = pos + 1;
      }
      if (toPos === -1 || toPos > maxPos) continue;
      const pathBlocked = player.horses.some((otherPos, otherIdx) =>
        otherIdx !== horseIndex && otherPos > pos && otherPos <= toPos);
      if (pathBlocked) continue;
      moves.push({ horseIndex, fromPos: pos, toPos, kind: "home" });
    }
  }

  return moves;
}

function isThreatened(room: Pick<LudoRoom, "players">, player: LudoPlayer, pos: number) {
  if (pos < 0 || pos >= LUDO_TRACK_LENGTH) return false;
  for (let delta = 1; delta <= 6; delta++) {
    const behindTrack = (ludoGlobalTrackIndex(player.seat, pos) - delta + LUDO_TRACK_LENGTH) % LUDO_TRACK_LENGTH;
    const foe = occupantAtTrack(room, behindTrack);
    if (foe && foe.player.id !== player.id) return true;
  }
  return false;
}

export function chooseLudoBotMove(room: Pick<LudoRoom, "players">, playerIndex: number, dice: number,
  draw?: (count: number) => number): LudoMoveOption | null {
  const options = ludoLegalMoves(room, playerIndex, dice);
  if (!options.length) return null;
  const player = room.players[playerIndex];
  const scored = options.map(option => {
    let score = 0;
    if (option.kind === "kick" && option.kicked) {
      const targetPlayer = room.players.find(p => p.id === option.kicked!.playerId);
      const enemyProgress = targetPlayer?.horses[option.kicked.horseIndex] ?? 0;
      score += 120 + Math.max(0, enemyProgress);
    } else if (option.kind === "home") {
      score += 90 + option.toPos;
    } else if (option.kind === "exit") {
      score += 75;
    } else {
      score += 20 + option.toPos;
    }
    if (option.fromPos >= 0 && isThreatened(room, player, option.fromPos)) {
      score += 40;
    }
    if (option.fromPos >= 0) score += option.fromPos * 0.2;
    return { option, score };
  });
  const best = scored.reduce((highest, item) => item.score > highest.score ? item : highest);
  if (!draw) return best.option;
  const choices = scored.filter(item => item.score >= best.score - 12);
  return choices.length > 1 ? choices[draw(choices.length)].option : best.option;
}

function nextActiveTurn(room: LudoRoom, fromIndex: number) {
  const total = room.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromIndex + offset) % total;
    if (!room.players[idx].out) return idx;
  }
  return fromIndex;
}

function advanceTurn(room: LudoRoom, now: number) {
  room.turn = nextActiveTurn(room, room.turn);
  room.step = "roll";
  room.dice = undefined;
  room.streak = 0;
  const nextPlayer = room.players[room.turn];
  room.deadline = now + (nextPlayer?.bot ? LUDO_BOT_DELAY_MS : LUDO_TURN_MS);
}

function finishLudoRoom(room: LudoRoom, winnerId: string | undefined, now: number, funds?: LudoFunds, note?: string) {
  room.status = "finished";
  room.updatedAt = Math.max(room.updatedAt, now);
  room.winnerId = winnerId;
  room.step = "roll";
  room.dice = undefined;
  room.deadline = undefined;
  if (!room.settled && room.potCents && room.potCents > 0 && funds) {
    const settlement = funds.finish(room, winnerId);
    if (settlement) {
      room.settled = true;
      room.settlement = settlement;
    }
  }
  const winner = winnerId ? room.players.find(p => p.id === winnerId) : undefined;
  const finalNote = note ?? (winner ? `${winner.name} (${LUDO_TEAMS[winner.seat].short}) về đích trọn vẹn 4 ngựa!` : "Ván Cờ Cá Ngựa đã khép lại.");
  emitEvent(room, {
    kind: winner ? "win" : "forfeit",
    actorId: winner?.id ?? room.host,
    seat: winner?.seat ?? room.players[0]?.seat ?? 0,
    note: finalNote,
    at: now,
  });
}

function executeMove(room: LudoRoom, playerIndex: number, option: LudoMoveOption, now: number, funds?: LudoFunds) {
  const player = room.players[playerIndex];
  const dice = room.dice ?? 1;
  player.horses[option.horseIndex] = option.toPos;

  let kickedNote = "";
  if (option.kind === "kick" && option.kicked) {
    const foe = room.players.find(p => p.id === option.kicked!.playerId);
    if (foe) {
      foe.horses[option.kicked.horseIndex] = -1;
      player.kicks += 1;
      kickedNote = ` và đá ${foe.name} về chuồng!`;
    }
  }

  // Win condition: all 4 horses inside home ladder (52..57)
  if (player.horses.every(pos => pos >= LUDO_TRACK_LENGTH)) {
    finishLudoRoom(
      room,
      player.id,
      now,
      funds,
      `${player.name} (${LUDO_TEAMS[player.seat].short}) đưa đủ 4 ngựa về đích và chiến thắng!`,
    );
    return;
  }

  const bonusEligible = (dice === 6 || option.kind === "kick") && room.streak < LUDO_MAX_STREAK;
  const horseLabel = `Ngựa #${option.horseIndex + 1}`;
  let actionLabel = `${player.name} đi ${horseLabel} (${dice} bước)`;
  if (option.kind === "exit") actionLabel = `${player.name} tung ${dice} xuất chuồng ${horseLabel}`;
  else if (option.kind === "kick") actionLabel = `${player.name} cho ${horseLabel} tung ${dice}${kickedNote}`;
  else if (option.kind === "home") {
    const stepNo = option.toPos - LUDO_TRACK_LENGTH + 1;
    actionLabel = `${player.name} đưa ${horseLabel} vào bậc ${stepNo} trên thềm vàng!`;
  }

  emitEvent(room, {
    kind: option.kind,
    actorId: player.id,
    seat: player.seat,
    dice,
    horseIndex: option.horseIndex,
    fromPos: option.fromPos,
    toPos: option.toPos,
    ...(option.kicked ? { kicked: option.kicked } : {}),
    bonus: bonusEligible,
    note: bonusEligible ? `${actionLabel} (+1 lượt!)` : actionLabel,
    at: now,
  });

  if (bonusEligible) {
    room.streak += 1;
    room.step = "roll";
    room.dice = undefined;
    room.deadline = now + (player.bot ? LUDO_BOT_DELAY_MS : LUDO_TURN_MS);
  } else {
    advanceTurn(room, now);
  }
}

function rollForCurrentPlayer(room: LudoRoom, now: number, draw: (max: number) => number, funds?: LudoFunds): "move" | "done" {
  const player = room.players[room.turn];
  const dice = draw(6) + 1;
  room.dice = dice;
  const moves = ludoLegalMoves(room, room.turn, dice);
  if (!moves.length) {
    const bonusOnSix = dice === 6 && room.streak < LUDO_MAX_STREAK;
    emitEvent(room, {
      kind: "skip",
      actorId: player.id,
      seat: player.seat,
      dice,
      bonus: bonusOnSix,
      note: bonusOnSix
        ? `${player.name} tung ${dice} — chưa có nước đi nhưng được tung lại!`
        : `${player.name} tung ${dice} — chưa có nước đi hợp lệ.`,
      at: now,
    });
    if (bonusOnSix) {
      room.streak += 1;
      room.step = "roll";
      room.dice = undefined;
      room.deadline = now + (player.bot ? LUDO_BOT_DELAY_MS : LUDO_TURN_MS);
    } else {
      advanceTurn(room, now);
    }
    return "done";
  }

  room.step = "move";
  emitEvent(room, {
    kind: "roll",
    actorId: player.id,
    seat: player.seat,
    dice,
    bonus: dice === 6 && room.streak < LUDO_MAX_STREAK,
    note: `${player.name} tung được ${dice}!`,
    at: now,
  });

  // Bot picks immediately OR waits one short step for visual roll->move clarity; here bot waits 1 tick in tickLudoRooms
  if (player.bot) {
    room.deadline = now + Math.floor(LUDO_BOT_DELAY_MS * 0.7);
    return "move";
  }

  // Human player gets full move window; if single forced move, keep interactive so user clicks or taps horse/button
  room.deadline = now + LUDO_TURN_MS;
  void funds;
  return "move";
}

function makePlayer(id: string, name: string, seat: LudoSeat, bot?: true): LudoPlayer {
  return {
    id,
    name,
    seat,
    ...(bot ? { bot: true } : {}),
    horses: [-1, -1, -1, -1],
    kicks: 0,
  };
}

function firstFreeSeat(seats: number, players: readonly LudoPlayer[]): LudoSeat {
  const taken = new Set(players.map(p => p.seat));
  const free = ludoSeatsForCount(seats).find(seat => !taken.has(seat));
  requireLudo(free !== undefined, "Phòng đã đủ người chơi");
  return free;
}

function nextBotPlayer(seats: number, players: readonly LudoPlayer[]): LudoPlayer {
  const takenIds = new Set(players.map(p => p.id));
  const takenNames = new Set(players.map(p => p.name));
  let index = 1;
  while (takenIds.has(`bot-${index}`)) index += 1;
  const name = botNames.find(candidate => !takenNames.has(candidate)) ?? botNames[(index - 1) % botNames.length];
  return makePlayer(`bot-${index}`, name, firstFreeSeat(seats, players), true);
}

function startPlayingRoom(room: LudoRoom, now: number, funds?: LudoFunds) {
  if (!room.solo && room.stake > 0 && funds) {
    const funded = funds.start(room);
    if (funded) {
      room.potCents = funded.potCents;
      room.wageredBy = room.players.filter(p => !p.bot).map(p => p.id);
      if (funded.walletChanges) room.stakeDebits = funded.walletChanges;
    }
  }
  room.status = "playing";
  room.turn = 0;
  room.step = "roll";
  room.dice = undefined;
  room.streak = 0;
  room.deadline = now + (room.players[0]?.bot ? LUDO_BOT_DELAY_MS : LUDO_TURN_MS);
  emitEvent(room, {
    kind: "roll",
    actorId: room.players[0].id,
    seat: room.players[0].seat,
    note: `Trận Cờ Cá Ngựa bắt đầu! Lượt đầu thuộc về ${room.players[0].name}.`,
    at: now,
  });
}

function generateRoomId(rooms: LudoRoom[], draw: (max: number) => number) {
  const existing = new Set(rooms.map(r => r.id));
  for (let attempt = 0; attempt < 32; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) code += alphabet[draw(alphabet.length)];
    if (!existing.has(code)) return code;
  }
  throw new LudoError("Chưa tạo được mã phòng. Vui lòng thử lại", 503);
}

function freshRoom(room: LudoRoom, now: number) {
  if (room.status === "finished") return room.updatedAt + finishedExpiry > now;
  if (room.status === "waiting") return !waitingRoomExpired(room, now, ludoHasGuest(room));
  return room.updatedAt + idleExpiry > now;
}

function ludoHasGuest(room: LudoRoom) { return room.players.filter(player => !player.bot).length > 1; }

export function ludoRoomFor(rooms: LudoRoom[] | undefined, memberId: string, now: number): LudoRoom | null {
  if (!rooms?.length) return null;
  let finished: LudoRoom | null = null;
  for (let i = rooms.length - 1; i >= 0; i--) {
    const room = rooms[i];
    if (!freshRoom(room, now)) continue;
    if (room.dismissedBy?.includes(memberId)) continue;
    const player = room.players.find(p => p.id === memberId);
    if (!player) continue;
    if (room.status === "finished") finished ??= room;
    else if (!player.out) return room;
  }
  return finished;
}

export function ludoNeedsTick(room: LudoRoom | null, now: number) {
  if (!room || room.status !== "playing") return false;
  return room.deadline !== undefined && now >= room.deadline;
}

export function tickLudoRoom(room: LudoRoom, now: number, draw = ludoRandom, funds?: LudoFunds) {
  if (room.status !== "playing" || room.deadline === undefined || now < room.deadline) return false;
  let safety = 0;
  let changed = false;
  while (room.status === "playing" && room.deadline !== undefined && now >= room.deadline && safety < 24) {
    safety += 1;
    changed = true;
    const player = room.players[room.turn];
    if (!player || player.out) {
      advanceTurn(room, now);
      continue;
    }
    const deadline = room.deadline;
    if (room.step === "roll") {
      const outcome = rollForCurrentPlayer(room, deadline, draw, funds);
      if (room.status !== "playing") break;
      // If a human timed out, auto-complete their move immediately after auto-roll
      if (!player.bot && outcome === "move" && room.dice !== undefined) {
        const auto = chooseLudoBotMove(room, room.turn, room.dice);
        if (auto) executeMove(room, room.turn, auto, deadline, funds);
      }
    } else if (room.step === "move" && room.dice !== undefined) {
      const auto = chooseLudoBotMove(room, room.turn, room.dice, player.bot ? draw : undefined);
      if (auto) executeMove(room, room.turn, auto, deadline, funds);
      else advanceTurn(room, deadline);
    }
  }
  if (changed) {
    room.version += 1;
    room.updatedAt = Math.max(room.updatedAt, now);
  }
  return changed;
}

export function tickLudoRooms(rooms: LudoRoom[] | undefined, now: number, draw = ludoRandom, funds?: LudoFunds) {
  if (!rooms?.length) return false;
  let changed = false;
  for (let i = rooms.length - 1; i >= 0; i--) {
    const room = rooms[i];
    if (!freshRoom(room, now)) {
      if (room.status === "playing" && room.potCents && room.potCents > 0 && !room.settled) {
        finishLudoRoom(room, undefined, now, funds, "Phòng hết hạn chờ — hệ thống hoàn cược Credits.");
        room.version += 1;
        changed = true;
      } else {
        rooms.splice(i, 1);
        changed = true;
      }
      continue;
    }
    if (tickLudoRoom(room, now, draw, funds)) changed = true;
  }
  return changed;
}

export function applyLudoCommand(
  rooms: LudoRoom[],
  member: LudoIdentity,
  command: LudoCommand,
  availableIds: Set<string>,
  now: number,
  draw = ludoRandom,
  funds?: LudoFunds,
) {
  requireLudo(availableIds.has(member.id), "Tài khoản chưa sẵn sàng để chơi", 403);

  // Clean stale finished rooms dismissed by all humans or expired
  for (let i = rooms.length - 1; i >= 0; i--) {
    if (!freshRoom(rooms[i], now)) {
      if (rooms[i].status === "playing" && rooms[i].potCents && !rooms[i].settled) {
        finishLudoRoom(rooms[i], undefined, now, funds, "Phòng hết hạn chờ — hệ thống hoàn cược.");
        rooms[i].version += 1;
      } else {
        rooms.splice(i, 1);
      }
    }
  }

  if (command.kind === "create") {
    const existing = ludoRoomFor(rooms, member.id, now);
    requireLudo(!existing || existing.status === "finished", "Bạn đang ở trong một bàn Cờ Cá Ngựa khác");
    const stake = command.solo ? 0 : (command.stake ?? 0);
    if (stake > 0 && funds) funds.checkAffordable(member.id, stake);

    const seatMap = ludoSeatsForCount(command.seats);
    const players: LudoPlayer[] = [makePlayer(member.id, member.name, seatMap[0])];
    const requestedBots = command.solo ? command.seats - 1 : (command.bots ?? 0);
    requireLudo(
      Number.isSafeInteger(requestedBots) && requestedBots >= 0 && requestedBots <= command.seats - 1,
      `Số lượng máy phải từ 0 đến ${command.seats - 1}`,
      400,
    );
    for (let idx = 0; idx < requestedBots; idx++) {
      players.push(nextBotPlayer(command.seats, players));
    }
    const room: LudoRoom = {
      id: generateRoomId(rooms, draw),
      host: member.id,
      seats: command.seats,
      ...(command.solo ? { solo: true } : {}),
      stake,
      status: "waiting",
      turn: 0,
      step: "roll",
      streak: 0,
      players,
      eventSeq: 0,
      log: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      waitingAloneSince: now,
    };
    if (existing) existing.dismissedBy = [...(existing.dismissedBy ?? []), member.id];
    rooms.push(room);
    if (command.solo) {
      startPlayingRoom(room, now, funds);
    } else {
      const botNote = requestedBots > 0 ? ` · ${requestedBots} Máy` : "";
      addLog(room, `${member.name} đã mở phòng Cờ Cá Ngựa (${command.seats} chỗ${botNote}${stake ? ` · ${stake} credits` : " · Miễn phí"}).`);
    }
    return room;
  }

  const roomIndex = rooms.findIndex(r => r.id === command.id);
  requireLudo(roomIndex >= 0, "Không tìm thấy phòng Cờ Cá Ngựa", 404);
  const room = rooms[roomIndex];

  if (command.kind === "join") {
    const existing = ludoRoomFor(rooms, member.id, now);
    if (existing?.id === room.id && room.status !== "finished") return room;
    requireLudo(!existing || existing.status === "finished", "Bạn đang ở trong một bàn Cờ Cá Ngựa khác");
    requireLudo(room.status === "waiting" && !room.solo, "Phòng đã bắt đầu hoặc không nhận thêm người");
    requireLudo(room.players.length < room.seats, "Phòng đã đủ người chơi");
    if (room.stake > 0 && funds) funds.checkAffordable(member.id, room.stake);

    const seat = firstFreeSeat(room.seats, room.players);
    if (existing) existing.dismissedBy = [...(existing.dismissedBy ?? []), member.id];
    room.players.push(makePlayer(member.id, member.name, seat));
    updateWaitingRoomOccupancy(room, ludoHasGuest(room), now);
    room.version += 1;
    room.updatedAt = now;
    addLog(room, `${member.name} (${LUDO_TEAMS[seat].short}) đã vào chuồng!`);
    return room;
  }

  const playerIndex = room.players.findIndex(p => p.id === member.id);
  requireLudo(playerIndex >= 0, "Bạn không nằm trong phòng này", 403);
  requireLudo(ludoRoomFor(rooms, member.id, now)?.id === room.id, "Bàn chơi vừa thay đổi, đang đồng bộ lại");
  requireLudo(command.version === room.version, "Bàn chơi vừa thay đổi, đang đồng bộ lại", 409);

  if (command.kind === "addBot") {
    requireLudo(room.status === "waiting" && !room.solo, "Chỉ thêm máy khi phòng đang chờ");
    requireLudo(room.host === member.id, "Chỉ chủ phòng mới thêm máy được", 403);
    requireLudo(room.players.length < room.seats, "Phòng đã đủ chỗ");
    const bot = nextBotPlayer(room.seats, room.players);
    room.players.push(bot);
    updateWaitingRoomOccupancy(room, ludoHasGuest(room), room.updatedAt);
    room.version += 1;
    room.updatedAt = now;
    addLog(room, `${bot.name} (${LUDO_TEAMS[bot.seat].short} · Máy) đã vào bàn.`);
    return room;
  }

  if (command.kind === "removeBot") {
    requireLudo(room.status === "waiting" && !room.solo, "Chỉ bớt máy khi phòng đang chờ");
    requireLudo(room.host === member.id, "Chỉ chủ phòng mới bớt máy được", 403);
    let lastBotIdx = -1;
    for (let i = room.players.length - 1; i >= 0; i--) {
      if (room.players[i].bot) {
        lastBotIdx = i;
        break;
      }
    }
    requireLudo(lastBotIdx >= 0, "Hiện chưa có máy nào trong phòng");
    const [removed] = room.players.splice(lastBotIdx, 1);
    updateWaitingRoomOccupancy(room, ludoHasGuest(room), room.updatedAt);
    room.version += 1;
    room.updatedAt = now;
    addLog(room, `${removed.name} (Máy) đã rời bàn.`);
    return room;
  }

  if (command.kind === "leave") {
    if (room.status === "finished") {
      room.dismissedBy = [...(room.dismissedBy ?? []), member.id];
      const humansLeft = room.players.filter(p => !p.bot && !room.dismissedBy?.includes(p.id));
      if (!humansLeft.length) rooms.splice(roomIndex, 1);
      return room;
    }
    if (room.status === "waiting") {
      room.players.splice(playerIndex, 1);
      updateWaitingRoomOccupancy(room, ludoHasGuest(room), now);
      const nextHuman = room.players.find(p => !p.bot);
      if (!nextHuman) {
        rooms.splice(roomIndex, 1);
        return room;
      }
      if (room.host === member.id) room.host = nextHuman.id;
      room.version += 1;
      room.updatedAt = now;
      addLog(room, `${member.name} đã rời phòng.`);
      return room;
    }
    // Leave mid-game -> mark out, kick horses back to stable, check remaining
    const leaver = room.players[playerIndex];
    leaver.out = true;
    leaver.horses = [-1, -1, -1, -1];
    room.dismissedBy = [...(room.dismissedBy ?? []), member.id];
    const remaining = room.players.filter(p => !p.out);
    const remainingHumans = remaining.filter(p => !p.bot);
    if (remaining.length <= 1 || remainingHumans.length === 0) {
      const winner = remaining[0];
      finishLudoRoom(
        room,
        winner?.id,
        now,
        funds,
        winner
          ? `${leaver.name} rời bàn — ${winner.name}${winner.bot ? " (Máy)" : ""} thắng trọn bàn Cờ Cá Ngựa!`
          : `${leaver.name} rời bàn — ván chơi kết thúc.`,
      );
    } else {
      emitEvent(room, {
        kind: "forfeit",
        actorId: leaver.id,
        seat: leaver.seat,
        note: `${leaver.name} đã rời bàn.`,
        at: now,
      });
      if (room.turn === playerIndex) advanceTurn(room, now);
    }
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  if (command.kind === "rematch") {
    requireLudo(room.status === "finished", "Chỉ mở ván mới sau khi kết thúc trận");
    const solo = !!room.solo;
    const seats = (room.seats === 2 || room.seats === 3 || room.seats === 4 ? room.seats : 4) as 2 | 3 | 4;
    const stake = solo ? 0 : room.stake;
    if (stake > 0 && funds) funds.checkAffordable(member.id, stake);
    const seatMap = ludoSeatsForCount(seats);
    const players: LudoPlayer[] = [makePlayer(member.id, member.name, seatMap[0])];
    const botCount = solo ? seats - 1 : Math.min(seats - 1, room.players.filter(p => p.bot).length);
    for (let idx = 0; idx < botCount; idx++) {
      players.push(nextBotPlayer(seats, players));
    }
    const fresh: LudoRoom = {
      id: generateRoomId(rooms, draw),
      host: member.id,
      seats,
      ...(solo ? { solo: true } : {}),
      stake,
      status: "waiting",
      turn: 0,
      step: "roll",
      streak: 0,
      players,
      eventSeq: 0,
      log: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      waitingAloneSince: now,
    };
    room.dismissedBy = [...(room.dismissedBy ?? []), member.id];
    rooms.push(fresh);
    if (solo) startPlayingRoom(fresh, now, funds);
    else addLog(fresh, `${member.name} đã tạo bàn Cờ Cá Ngựa mới.`);
    return fresh;
  }

  if (command.kind === "start") {
    requireLudo(room.status === "waiting", "Bàn chơi đã bắt đầu rồi");
    requireLudo(room.host === member.id, "Chỉ chủ phòng mới bắt đầu được", 403);
    requireLudo(room.players.length >= 2, "Cần ít nhất 2 người chơi để bắt đầu");
    startPlayingRoom(room, now, funds);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  // Playing commands: roll / move
  requireLudo(room.status === "playing", "Ván chơi chưa bắt đầu hoặc đã kết thúc");
  requireLudo(room.turn === playerIndex, "Chưa tới lượt của bạn");
  requireLudo(!ludoNeedsTick(room, now), "Lượt đã hết giờ, đang đồng bộ lại");

  if (command.kind === "roll") {
    requireLudo(room.step === "roll", "Hãy chọn chú ngựa để di chuyển");
    rollForCurrentPlayer(room, now, draw, funds);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  if (command.kind === "move") {
    requireLudo(room.step === "move" && room.dice !== undefined, "Hãy tung xúc xắc trước");
    const moves = ludoLegalMoves(room, playerIndex, room.dice);
    const chosen = moves.find(m => m.horseIndex === command.horseIndex);
    requireLudo(chosen, "Chú ngựa này chưa đi được với mặt xúc xắc vừa tung");
    executeMove(room, playerIndex, chosen, now, funds);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  return room;
}

export function removeLudoMember(
  rooms: LudoRoom[] | undefined,
  memberId: string,
  now: number,
  funds?: LudoFunds,
  erase = false,
) {
  if (!rooms?.length) return;
  for (let i = rooms.length - 1; i >= 0; i--) {
    const room = rooms[i];
    const pIdx = room.players.findIndex(p => p.id === memberId);
    if (pIdx < 0) continue;
    const leaver = room.players[pIdx];
    let changed = false;
    if (room.status === "waiting") {
      room.players.splice(pIdx, 1);
      const nextHuman = room.players.find(p => !p.bot);
      if (!nextHuman) {
        rooms.splice(i, 1);
        continue;
      }
      if (room.host === memberId) room.host = nextHuman.id;
      updateWaitingRoomOccupancy(room, ludoHasGuest(room), now);
      changed = true;
    }
    if (room.status === "playing" && !leaver.out) {
      leaver.out = true;
      leaver.horses = [-1, -1, -1, -1];
      const remaining = room.players.filter(p => !p.out);
      const remainingHumans = remaining.filter(p => !p.bot);
      if (remaining.length <= 1 || !remainingHumans.length) {
        const winner = remaining[0];
        finishLudoRoom(room, winner?.id, now, funds, "Một người chơi rời Đội — kết thúc bàn Cờ Cá Ngựa.");
      } else if (room.turn === pIdx) {
        advanceTurn(room, now);
      }
      changed = true;
    }
    if (erase) {
      const turnId = room.players[room.turn]?.id;
      room.players = room.players.filter(p => p.id !== memberId);
      if (!room.players.some(p => !p.bot)) {
        rooms.splice(i, 1);
        continue;
      }
      room.turn = Math.max(0, room.players.findIndex(p => p.id === turnId));
      if (room.host === memberId) room.host = (room.players.find(p => !p.bot && !p.out) ?? room.players.find(p => !p.bot) ?? room.players[0]).id;
      if (room.dismissedBy) room.dismissedBy = room.dismissedBy.filter(id => id !== memberId);
      if (room.wageredBy) room.wageredBy = room.wageredBy.filter(id => id !== memberId);
      if (room.stakeDebits) delete room.stakeDebits[memberId];
      if (room.settlement) {
        delete room.settlement.walletChanges[memberId];
        if (room.settlement.winnerId === memberId) {
          delete room.settlement.winnerId;
          delete room.settlement.winnerLoanRepaymentCents;
        }
      }
      if (room.winnerId === memberId) delete room.winnerId;
      if (room.lastEvent?.actorId === memberId || room.lastEvent?.kicked?.playerId === memberId ||
          (leaver.name && room.lastEvent?.note.includes(leaver.name))) delete room.lastEvent;
      if (leaver.name) room.log = room.log.filter(note => !note.includes(leaver.name));
      changed = true;
    }
    if (changed) room.version += 1;
  }
}

export function ludoView(rooms: LudoRoom[] | undefined, memberId: string, now: number): LudoView {
  const active = (rooms ?? []).filter(r => freshRoom(r, now));
  const open: LudoOpenRoom[] = active
    .filter(r => r.status === "waiting" && !r.solo && r.players.length < r.seats && !r.players.some(p => p.id === memberId))
    .map(r => {
      const botCount = r.players.filter(p => p.bot).length;
      return {
        id: r.id,
        host: r.players.find(p => p.id === r.host)?.name ?? r.players.find(p => !p.bot)?.name ?? r.players[0]?.name ?? "Thành viên",
        count: r.players.length,
        seats: r.seats,
        ...(r.stake > 0 ? { stake: r.stake } : {}),
        ...(botCount > 0 ? { botCount } : {}),
      };
    });
  const room = ludoRoomFor(active, memberId, now);
  if (!room) return { open, room: null };
  const publicRoom: LudoRoom = { ...room };
  delete publicRoom.wageredBy;
  delete publicRoom.stakeDebits;
  delete publicRoom.dismissedBy;
  if (room.settlement) {
    publicRoom.settlement = { ...room.settlement, walletChanges: {} };
    if (Object.hasOwn(room.settlement.walletChanges, memberId)) {
      publicRoom.settlement.walletChanges[memberId] = room.settlement.walletChanges[memberId];
    }
    if (room.settlement.winnerId !== memberId) delete publicRoom.settlement.winnerLoanRepaymentCents;
  }
  return { open, room: publicRoom };
}
