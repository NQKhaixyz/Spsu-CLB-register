import {
  cityBoard, cityCards, cityIsProperty, cityRounds, citySalary, cityStartingCash, cityUpgradeCap,
  type CityDeck, type CityProperty,
} from "./nhip-pho-board";
import { updateWaitingRoomOccupancy, waitingRoomExpired, type WaitingRoomClock } from "./game-room-timeout";
import { secureGameIndex } from "./game-random";

export class CityError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const CITY_MAX_SEATS = 4;
export const CITY_MAX_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / (100 * CITY_MAX_SEATS));

export type CityPlayer = { id: string; name: string; cash: number; position: number; bot?: true; out?: true };
type CityHolding = { owner: string; level: number };
type TurnPhase = "roll" | "end";
type CityPhase =
  | { kind: TurnPhase | "waiting" | "finished" }
  | { kind: "buy"; tile: number }
  | { kind: "card"; deck: CityDeck }
  | { kind: "debt"; amount: number; owner?: string }
  | { kind: "auction"; tile: number; openedAtVersion: number; bids: { player: string; amount: number }[] }
  | { kind: "offer"; tile: number; price: number; to: string; resume: TurnPhase };
type CityMove = "start" | "leave" | "roll" | "reveal" | "buy" | "decline" | "bid" |
  "end" | "upgrade" | "sell" | "bankrupt" | "offer" | "answer";
export type CityCommand =
  | { kind: "create"; seats: 2 | 3 | 4; solo: boolean; stake?: number }
  | { kind: "join"; id: string }
  | { kind: CityMove; id: string; version: number; tile?: number; amount?: number; target?: string; accept?: boolean };

export type CitySettlement = {
  winnerId?: string;
  potCents: number;
  refunded?: boolean;
  winnerLoanRepaymentCents?: number;
  walletChanges?: Record<string, number>;
};

export type CityFunds = {
  checkAffordable(memberId: string, stake: number): void;
  start(room: CityRoom): { potCents: number; walletChanges?: Record<string, number> } | void;
  finish(room: CityRoom, winnerId: string | undefined): CitySettlement | void;
};

export type CityRoom = WaitingRoomClock & {
  id: string;
  host: string;
  seats: number;
  players: CityPlayer[];
  holdings: Record<number, CityHolding>;
  phase: CityPhase;
  turn: number;
  round: number;
  version: number;
  updatedAt: number;
  deadline: number;
  built?: boolean;
  dismissedBy?: string[];
  dice?: [number, number];
  drawn?: { deck: CityDeck; index: number; player: string };
  decks: Record<CityDeck, number[]>;
  log: string[];
  stake?: number;
  potCents?: number;
  settled?: boolean;
  settlement?: CitySettlement;
  wageredBy?: string[];
  stakeDebits?: Record<string, number>;
};
export type CityState = { rooms: CityRoom[] };
export type CityIdentity = { id: string; name: string };
export type CityOpenRoom = { id: string; host: string; count: number; seats: number; stake?: number };
export type CityRoomView = Omit<CityRoom, "decks" | "dismissedBy" | "wageredBy" | "stakeDebits" | "phase"> & {
  phase:
    | Exclude<CityPhase, { kind: "auction" }>
    | { readonly kind: "auction"; readonly tile: number; readonly submitted: number; readonly myBid: number | undefined };
};
export type CityView = { open: CityOpenRoom[]; room: CityRoomView | null };

export const cityRandom = secureGameIndex;
type Draw = (upperExclusive: number) => number;
const roomPattern = /^[A-HJ-NP-Z2-9]{6}$/;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const moves = new Set<CityMove>(["start", "leave", "roll", "reveal", "buy", "decline", "bid", "end", "upgrade", "sell", "bankrupt", "offer", "answer"]);
const idleExpiry = 24 * 60 * 60_000;
const finishedExpiry = 45 * 60_000;

function requireCity(condition: unknown, message: string, status = 409): asserts condition {
  if (!condition) throw new CityError(message, status);
}

export function parseCityCommand(body: unknown): CityCommand {
  if (!body || typeof body !== "object") throw new CityError("Thao tác không hợp lệ");
  const data = body as Record<string, unknown>;
  if (data.kind === "create") {
    requireCity(data.seats === 2 || data.seats === 3 || data.seats === 4, "Chọn bàn 2, 3 hoặc 4 chỗ", 400);
    requireCity(typeof data.solo === "boolean", "Chọn chế độ chơi", 400);
    let stake = 0;
    if (data.stake !== undefined) {
      requireCity(typeof data.stake === "number" && Number.isSafeInteger(data.stake) && data.stake >= 0 && data.stake <= CITY_MAX_STAKE,
        "Mức cược phải là số nguyên từ 0 trở lên", 400);
      stake = data.stake;
    }
    if (data.solo) stake = 0;
    return { kind: "create", seats: data.seats, solo: data.solo, ...(stake ? { stake } : {}) };
  }
  requireCity(typeof data.id === "string" && roomPattern.test(data.id), "Mã phòng chưa hợp lệ", 400);
  if (data.kind === "join") return { kind: "join", id: data.id };
  requireCity(typeof data.kind === "string" && moves.has(data.kind as CityMove) &&
    Number.isSafeInteger(data.version), "Thao tác không hợp lệ", 400);
  return {
    kind: data.kind as CityMove, id: data.id, version: data.version as number,
    tile: typeof data.tile === "number" && Number.isInteger(data.tile) ? data.tile : undefined,
    amount: typeof data.amount === "number" && Number.isSafeInteger(data.amount) ? data.amount : undefined,
    target: typeof data.target === "string" ? data.target : undefined,
    accept: typeof data.accept === "boolean" ? data.accept : undefined,
  };
}

const activePlayers = (room: CityRoom) => room.players.filter(player => !player.out);
const current = (room: CityRoom) => room.players[room.turn];
const addLog = (room: CityRoom, message: string) => { room.log = [message, ...room.log].slice(0, 22); };
const makePlayer = (member: CityIdentity): CityPlayer => ({ id: member.id, name: member.name, cash: cityStartingCash, position: 0 });
const isRunning = (room: CityRoom) => room.phase.kind !== "waiting" && room.phase.kind !== "finished";
const cityHasGuest = (room: CityRoom) => room.players.filter(player => !player.bot && !player.out).length > 1;
const waitingExpired = (room: CityRoom, now: number) => room.phase.kind === "waiting" && waitingRoomExpired(room, now, cityHasGuest(room));
const fresh = (room: CityRoom, now: number) => !waitingExpired(room, now) &&
  room.updatedAt + (room.phase.kind === "finished" ? finishedExpiry : idleExpiry) > now;
export const cityOwned = (room: Pick<CityRoom, "holdings">, id: string) => Object.entries(room.holdings)
  .filter(([, holding]) => holding.owner === id).map(([tile]) => Number(tile));
export const cityAuctionMin = (space: CityProperty) => Math.ceil(space.price / 20) * 10;

export function cityRent(room: Pick<CityRoom, "holdings">, tile: number) {
  const space = cityBoard[tile], holding = room.holdings[tile];
  if (!holding || !cityIsProperty(space)) return 0;
  if (space.kind === "transit") {
    const transitCount = cityOwned(room, holding.owner).filter(index => cityBoard[index].kind === "transit").length;
    return space.rent * transitCount;
  }
  if (holding.level) return space.rent * (1 + holding.level * 2);
  const complete = cityBoard.every((cell, index) =>
    cell.kind !== "lot" || cell.district !== space.district || room.holdings[index]?.owner === holding.owner);
  return complete ? space.rent * 2 : space.rent;
}

function assetValue(room: Pick<CityRoom, "holdings">, tile: number) {
  const space = cityBoard[tile];
  if (!cityIsProperty(space)) return 0;
  return space.price + (space.kind === "lot" ? (room.holdings[tile]?.level ?? 0) * space.upgrade : 0);
}
export const citySellPrice = (room: Pick<CityRoom, "holdings">, tile: number) => Math.floor(assetValue(room, tile) * 0.6);

export function cityRank(room: Pick<CityRoom, "holdings" | "players">) {
  return room.players.map(player => ({ ...player,
    total: player.cash + cityOwned(room, player.id).reduce((sum, tile) => sum + assetValue(room, tile), 0),
  })).sort((a, b) => Number(!!a.out) - Number(!!b.out) || b.total - a.total || b.cash - a.cash);
}

function mark(room: CityRoom, now: number) {
  if (room.phase.kind === "waiting") updateWaitingRoomOccupancy(room, cityHasGuest(room), now);
  room.version++;
  room.updatedAt = now;
  const phase = room.phase;
  const actor = phase.kind === "offer" ? room.players.find(player => player.id === phase.to) : current(room);
  room.deadline = phase.kind === "finished" || phase.kind === "waiting" ? 0 :
    now + (phase.kind === "auction" ? 20_000 : actor?.bot ? 700 : phase.kind === "offer" ? 20_000 : 65_000);
}

function settleRoom(room: CityRoom, funds?: CityFunds, forcedRefund = false) {
  if (room.settled || !room.potCents || room.potCents <= 0) return;
  room.settled = true;
  const active = activePlayers(room);
  const ranked = cityRank(room);
  const winner = forcedRefund || !active.length ? undefined : ranked.find(player => !player.out && !player.bot);
  const winnerId = winner?.id;
  const settlement = funds?.finish(room, winnerId);
  room.settlement = settlement ?? {
    ...(winnerId ? { winnerId } : { refunded: true }),
    potCents: room.potCents,
  };
}

function finishIfNeeded(room: CityRoom, funds?: CityFunds) {
  if (room.round <= cityRounds && activePlayers(room).length > 1) return false;
  room.phase = { kind: "finished" };
  const active = activePlayers(room);
  const winner = active.length ? cityRank(room).find(player => !player.out) : undefined;
  if (winner) addLog(room, `${winner.name} dẫn đầu khi ván kết thúc`);
  settleRoom(room, funds, !winner || !!winner.bot);
  return true;
}

function nextTurn(room: CityRoom, funds?: CityFunds) {
  if (finishIfNeeded(room, funds)) return;
  for (let offset = 1; offset <= room.players.length; offset++) {
    const next = (room.turn + offset) % room.players.length;
    if (room.players[next].out) continue;
    if (next <= room.turn) room.round++;
    room.turn = next;
    break;
  }
  if (finishIfNeeded(room, funds)) return;
  delete room.dice;
  delete room.drawn;
  delete room.built;
  room.phase = { kind: "roll" };
}

function reach(room: CityRoom, steps: number) {
  const player = current(room), through = player.position + steps;
  player.position = through % cityBoard.length;
  if (through >= cityBoard.length) {
    player.cash += citySalary;
    addLog(room, `${player.name} qua Cổng Phố và nhận ${citySalary}`);
  }
  land(room);
}

function settleCharge(room: CityRoom, amount: number, owner?: string) {
  const player = current(room);
  if (player.cash < amount) {
    room.phase = { kind: "debt", amount, owner };
    return;
  }
  player.cash -= amount;
  const recipient = room.players.find(item => item.id === owner && !item.out);
  if (recipient) recipient.cash += amount;
  if (amount) addLog(room, recipient ? `${player.name} trả ${amount} tiền thuê cho ${recipient.name}` :
    `${player.name} đóng ${amount} tiền phí`);
  room.phase = { kind: "end" };
}

function land(room: CityRoom) {
  const player = current(room), tile = player.position, space = cityBoard[tile];
  room.phase = { kind: "end" };
  if (cityIsProperty(space)) {
    const owner = room.holdings[tile]?.owner;
    if (!owner) room.phase = { kind: "buy", tile };
    else if (owner !== player.id) settleCharge(room, cityRent(room, tile), owner);
  } else if (space.kind === "park") {
    player.cash += space.amount;
    addLog(room, `${player.name} nhận ${space.amount} ở ${space.name}`);
  } else if (space.kind === "fee") settleCharge(room, space.amount);
  else if (space.kind === "news" || space.kind === "neighbors") room.phase = { kind: "card", deck: space.kind };
}

function roll(room: CityRoom, random: Draw) {
  room.dice = [random(6) + 1, random(6) + 1];
  const value = room.dice[0] + room.dice[1];
  const tile = cityBoard[(current(room).position + value) % cityBoard.length];
  addLog(room, `${current(room).name} tung ${value} và tới ${tile.name}`);
  reach(room, value);
}

function reveal(room: CityRoom, deck: CityDeck, random: Draw) {
  const stack = room.decks[deck];
  if (!stack.length) {
    const order = cityCards[deck].map((_, index) => index);
    for (let i = order.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    stack.push(...order);
  }
  const index = stack.pop()!;
  const card = cityCards[deck][index], effect = card.effect, player = current(room);
  room.drawn = { deck, index, player: player.id };
  room.phase = { kind: "end" };
  addLog(room, `${player.name} lật thẻ ${card.title}`);
  if (effect.kind === "move") {
    reach(room, (effect.target - player.position + cityBoard.length) % cityBoard.length);
    return;
  }
  if (effect.kind === "fee" || effect.kind === "perUpgrade") {
    const levels = cityOwned(room, player.id).reduce((sum, tile) => sum + room.holdings[tile].level, 0);
    settleCharge(room, effect.amount * (effect.kind === "perUpgrade" ? levels : 1));
    return;
  }
  const amount = effect.amount * (effect.kind === "perLot" ? cityOwned(room, player.id).length : 1);
  player.cash += amount;
  if (amount) addLog(room, `${player.name} nhận ${amount} tiền phố`);
}

function purchase(room: CityRoom, player: CityPlayer, tile: number, price: number) {
  const space = cityBoard[tile];
  requireCity(cityIsProperty(space) && !room.holdings[tile] && player.cash >= price, "Không đủ tiền hoặc tài sản đã có chủ");
  player.cash -= price;
  room.holdings[tile] = { owner: player.id, level: 0 };
  addLog(room, `${player.name} mua ${space.name} với ${price}`);
}

function settleAuction(room: CityRoom, auction: Extract<CityPhase, { kind: "auction" }>, force = false, funds?: CityFunds) {
  const space = cityBoard[auction.tile];
  if (!cityIsProperty(space)) return;
  const eligible = activePlayers(room).filter(player => player.cash >= cityAuctionMin(space));
  if (!force && eligible.some(player => !auction.bids.some(bid => bid.player === player.id))) return;
  const winner = auction.bids.filter(bid => bid.amount > 0 && eligible.some(player => player.id === bid.player))
    .sort((a, b) => b.amount - a.amount)[0];
  if (winner) purchase(room, eligible.find(player => player.id === winner.player)!, auction.tile, winner.amount);
  else addLog(room, `${space.name} chưa có người mua`);
  room.phase = { kind: "end" };
  if (current(room).out) nextTurn(room, funds);
}

function auction(room: CityRoom, tile: number, funds?: CityFunds) {
  const space = cityBoard[tile];
  if (!cityIsProperty(space)) return;
  const min = cityAuctionMin(space);
  const bids = activePlayers(room).filter(player => player.bot && player.cash >= min).map(player => ({
    player: player.id, amount: player.cash > min + 120 ? min : 0,
  }));
  const phase = { kind: "auction", tile, openedAtVersion: room.version + 1, bids } as const;
  room.phase = phase;
  addLog(room, `${space.name} được đưa ra đấu giá`);
  settleAuction(room, phase, false, funds);
}

function sell(room: CityRoom, player: CityPlayer, tile: number, debtor?: Extract<CityPhase, { kind: "debt" }>) {
  requireCity(room.holdings[tile]?.owner === player.id, "Bạn cần chọn tài sản của mình");
  const price = citySellPrice(room, tile);
  player.cash += price;
  delete room.holdings[tile];
  addLog(room, `${player.name} bán lại ${cityBoard[tile].name}, nhận ${price}`);
  if (debtor) settleCharge(room, debtor.amount, debtor.owner);
}

function retire(room: CityRoom, player: CityPlayer, funds?: CityFunds) {
  const phase = room.phase;
  if (current(room) === player && phase.kind === "debt" && phase.owner) {
    const creditor = room.players.find(item => item.id === phase.owner && !item.out);
    if (creditor) creditor.cash += Math.min(player.cash, phase.amount);
  }
  for (const tile of cityOwned(room, player.id)) delete room.holdings[tile];
  player.out = true;
  player.cash = 0;
  addLog(room, `${player.name} rời ván`);
  if (finishIfNeeded(room, funds)) return;
  if (phase.kind === "auction") settleAuction(room, phase, false, funds);
  else if (current(room) === player) nextTurn(room, funds);
  else if (phase.kind === "offer" && phase.to === player.id) room.phase = { kind: phase.resume };
  else if (phase.kind === "debt" && phase.owner === player.id) room.phase = { kind: "end" };
}

export function eraseCityMember(state: CityState | undefined, memberId: string, now = Date.now(), funds?: CityFunds) {
  if (!state) return;
  for (const room of state.rooms) {
    const player = room.players.find(item => item.id === memberId);
    if (!player) continue;
    if (isRunning(room) && !room.settled && (room.potCents ?? 0) > 0) {
      room.phase = { kind: "finished" };
      settleRoom(room, funds, true);
    } else if (isRunning(room) && !player.out) {
      retire(room, player, funds);
    }
    const turn = current(room);
    room.players = room.players.filter(item => item !== player);
    if (room.phase.kind === "auction") room.phase.bids = room.phase.bids.filter(bid => bid.player !== memberId);
    if (room.drawn?.player === memberId) delete room.drawn;
    if (room.dismissedBy) room.dismissedBy = room.dismissedBy.filter(id => id !== memberId);
    if (room.wageredBy) room.wageredBy = room.wageredBy.filter(id => id !== memberId);
    if (room.stakeDebits) delete room.stakeDebits[memberId];
    if (room.settlement?.winnerId === memberId) delete room.settlement.winnerId;
    if (room.settlement?.walletChanges) delete room.settlement.walletChanges[memberId];
    for (const tile of cityOwned(room, memberId)) delete room.holdings[tile];
    room.turn = Math.max(0, room.players.indexOf(turn));
    if (room.host === memberId) room.host = room.players.find(item => !item.bot && !item.out)?.id ?? "";
    room.log = room.log.filter(line => !line.includes(player.name));
    mark(room, now);
  }
  state.rooms = state.rooms.filter(room => room.players.some(player => !player.bot));
}

export function removeCityMember(state: CityState | undefined, memberId: string, now = Date.now(), funds?: CityFunds, erase = false) {
  if (!state) return;
  if (erase) {
    eraseCityMember(state, memberId, now, funds);
    return;
  }
  for (const room of state.rooms) {
    const player = room.players.find(item => item.id === memberId);
    if (!player) continue;
    if (room.phase.kind === "waiting") {
      room.players = room.players.filter(item => item !== player);
      if (room.host === memberId) room.host = room.players[0]?.id ?? "";
      mark(room, now);
    } else if (isRunning(room) && !player.out) {
      retire(room, player, funds);
      mark(room, now);
    }
  }
  state.rooms = state.rooms.filter(room => room.players.some(player => !player.bot && !player.out) || room.phase.kind === "finished");
}

export function cityRoomFor(state: CityState | undefined, member: string, now: number) {
  const rooms = state?.rooms ?? [];
  return rooms.find(room => fresh(room, now) && room.phase.kind !== "finished" && room.players.some(player => player.id === member && !player.out)) ??
    rooms.find(room => fresh(room, now) && room.phase.kind === "finished" && !room.dismissedBy?.includes(member) &&
      room.players.some(player => player.id === member));
}

export function cityNeedsTick(room: CityRoom | undefined, available: ReadonlySet<string>, now: number) {
  return !!room && (isRunning(room) && room.deadline <= now ||
    room.phase.kind !== "finished" && activePlayers(room).some(player => !player.bot && !available.has(player.id)));
}

export function tickCityRoom(
  room: CityRoom, available: ReadonlySet<string>, now: number, random: Draw = cityRandom, funds?: CityFunds,
) {
  let changed = false;
  if (room.phase.kind === "waiting") {
    const unavailable = activePlayers(room).filter(player => !player.bot && !available.has(player.id));
    if (unavailable.length) {
      const removed = new Set(unavailable.map(player => player.id));
      room.players = room.players.filter(item => !removed.has(item.id));
      if (removed.has(room.host)) room.host = room.players[0]?.id ?? "";
      changed = true;
    }
  } else if (isRunning(room)) {
    const active = activePlayers(room);
    const unavailable = active.filter(player => !player.bot && !available.has(player.id));
    if (unavailable.length) {
      changed = true;
      if (unavailable.length === active.length) {
        for (const player of unavailable) {
          for (const tile of cityOwned(room, player.id)) delete room.holdings[tile];
          player.out = true;
          player.cash = 0;
          addLog(room, `${player.name} rời ván`);
        }
        room.phase = { kind: "finished" };
        settleRoom(room, funds, true);
      } else {
        for (const player of unavailable) {
          if (!player.out && isRunning(room)) retire(room, player, funds);
        }
      }
    }
  }
  const phase = room.phase;
  if (isRunning(room) && room.deadline <= now) {
    const player = current(room);
    if (phase.kind === "roll") roll(room, random);
    else if (phase.kind === "card") reveal(room, phase.deck, random);
    else if (phase.kind === "buy") {
      const cell = cityBoard[phase.tile];
      if (player.bot && cityIsProperty(cell) && player.cash >= cell.price + 150) {
        purchase(room, player, phase.tile, cell.price);
        room.phase = { kind: "end" };
      } else auction(room, phase.tile, funds);
    } else if (phase.kind === "auction") settleAuction(room, phase, true, funds);
    else if (phase.kind === "offer") room.phase = { kind: phase.resume };
    else if (phase.kind === "debt") {
      const owned = cityOwned(room, player.id).sort((a, b) => citySellPrice(room, a) - citySellPrice(room, b));
      if (owned.length) sell(room, player, owned[0], phase);
      else retire(room, player, funds);
    } else if (phase.kind === "end") {
      const tile = player.position, cell = cityBoard[tile], holding = room.holdings[tile];
      if (player.bot && cell.kind === "lot" && holding?.owner === player.id &&
          holding.level < cityUpgradeCap && player.cash >= cell.upgrade + 320) {
        player.cash -= cell.upgrade;
        holding.level++;
        addLog(room, `${player.name} nâng cấp ${cell.name}`);
      }
      nextTurn(room, funds);
    }
    changed = true;
  }
  if (changed) mark(room, now);
  return changed;
}

export function closeCityRooms(state: CityState | undefined, now: number, funds: CityFunds) {
  let changed = false;
  for (const room of state?.rooms ?? []) {
    if (room.phase.kind === "finished") continue;
    room.phase = { kind: "finished" };
    addLog(room, "Phố Mèo đã đóng");
    settleRoom(room, funds, true);
    mark(room, now);
    changed = true;
  }
  return changed;
}

export function tickWageredCityRooms(
  state: CityState | undefined, available: ReadonlySet<string>, now: number, funds: CityFunds, random: Draw = cityRandom,
) {
  if (!state?.rooms.length) return false;
  let changed = state.rooms.some(room => waitingExpired(room, now));
  if (changed) state.rooms = state.rooms.filter(room => !waitingExpired(room, now));
  for (const room of state.rooms) {
    if (!isRunning(room) || room.settled || !(room.potCents && room.potCents > 0)) continue;
    if (!fresh(room, now)) {
      room.phase = { kind: "finished" };
      addLog(room, "Ván hết hạn, đã hoàn lại credits");
      settleRoom(room, funds, true);
      mark(room, now);
      changed = true;
      continue;
    }
    if (cityNeedsTick(room, available, now) && tickCityRoom(room, available, now, random, funds)) {
      changed = true;
    }
  }
  return changed;
}

export function applyCityCommand(
  state: CityState, user: CityIdentity, command: CityCommand, available: ReadonlySet<string>, now: number,
  random: Draw = cityRandom, funds?: CityFunds,
) {
  for (const existing of state.rooms) {
    if (!fresh(existing, now) && isRunning(existing) && !existing.settled && (existing.potCents ?? 0) > 0) {
      existing.phase = { kind: "finished" };
      settleRoom(existing, funds, true);
    }
  }
  state.rooms = state.rooms.filter(room => room.players.length && fresh(room, now));
  const own = cityRoomFor(state, user.id, now);
  if (command.kind === "create") {
    requireCity(!own || own.phase.kind === "finished", "Rời phòng hiện tại trước khi tạo phòng mới");
    requireCity(state.rooms.filter(room => room.phase.kind !== "finished").length < 60, "Đã đủ phòng đang mở");
    const stake = command.solo ? 0 : (command.stake ?? 0);
    requireCity(typeof stake === "number" && Number.isSafeInteger(stake) && stake >= 0 && stake <= CITY_MAX_STAKE,
      "Mức cược phải là số nguyên từ 0 trở lên", 400);
    if (stake > 0) funds?.checkAffordable(user.id, stake);
    let id = "";
    for (let attempt = 0; attempt < 8; attempt++) {
      id = Array.from({ length: 6 }, () => alphabet[random(alphabet.length)]).join("");
      if (!state.rooms.some(room => room.id === id)) break;
      id = "";
    }
    requireCity(id, "Chưa tạo được mã phòng, thử lại");
    const room: CityRoom = { id, host: user.id, seats: command.solo ? 2 : command.seats, turn: 0, round: 1,
      updatedAt: now, version: 0, deadline: 0, phase: { kind: "waiting" }, holdings: {}, decks: { news: [], neighbors: [] },
      players: [makePlayer(user)], log: [], stake };
    if (command.solo) {
      room.players.push({ ...makePlayer({ id: "cpu", name: "Bạn Phố" }), bot: true });
      room.phase = { kind: "roll" };
      addLog(room, "Ván tập bắt đầu");
    }
    mark(room, now);
    state.rooms.unshift(room);
    return;
  }
  const room = state.rooms.find(item => item.id === command.id);
  requireCity(room, "Không tìm thấy phòng", 404);
  const player = room.players.find(item => item.id === user.id);
  if (command.kind === "join") {
    if (player && !player.out && room.phase.kind !== "finished") return;
    tickCityRoom(room, available, now, random, funds);
    requireCity(!own || own.phase.kind === "finished", "Bạn đang ở một phòng khác");
    requireCity(room.host && room.phase.kind === "waiting" && room.players.length < room.seats, "Phòng đã đầy hoặc đã bắt đầu");
    if ((room.stake ?? 0) > 0) funds?.checkAffordable(user.id, room.stake!);
    room.players.push(makePlayer(user));
    mark(room, now);
    return;
  }
  requireCity(player, "Bạn không ở trong phòng này", 403);
  if (command.kind === "leave") {
    if (isRunning(room)) {
      if (!player.out) retire(room, player, funds);
      if (room.phase.kind === "finished") (room.dismissedBy ??= []).push(user.id);
    } else if (room.phase.kind === "finished") {
      if (!room.dismissedBy?.includes(user.id)) (room.dismissedBy ??= []).push(user.id);
    } else {
      room.players = room.players.filter(item => item !== player);
      if (room.host === user.id) room.host = room.players[0]?.id ?? "";
    }
    if (!room.players.some(item => !item.bot && !item.out)) state.rooms = state.rooms.filter(item => item !== room);
    else mark(room, now);
    return;
  }
  tickCityRoom(room, available, now, random, funds);
  requireCity(command.version === room.version || command.kind === "bid" && room.phase.kind === "auction" &&
    command.tile === room.phase.tile && command.version >= room.phase.openedAtVersion && command.version < room.version,
    "Bàn cờ vừa thay đổi. Hãy thử lại");
  const phase = room.phase;
  if (command.kind === "start") {
    requireCity(room.host === user.id && phase.kind === "waiting" && room.players.length >= 2, "Chủ phòng cần ít nhất 2 người để bắt đầu");
    const stake = room.stake ?? 0;
    if (stake > 0) {
      requireCity(room.players.every(item => !item.bot), "Phòng cược credits không hỗ trợ chơi với máy", 400);
      const started = funds?.start(room);
      room.potCents = started?.potCents ?? stake * 100 * room.players.length;
      room.wageredBy = room.players.map(item => item.id);
      if (started?.walletChanges) room.stakeDebits = started.walletChanges;
    }
    room.phase = { kind: "roll" };
    addLog(room, "Ván mới bắt đầu");
  } else if (phase.kind === "auction" && command.kind === "bid") {
    const space = cityBoard[phase.tile], amount = command.amount;
    requireCity(command.tile === phase.tile && !player.out && cityIsProperty(space) && !phase.bids.some(bid => bid.player === player.id),
      "Bạn đã gửi giá hoặc không còn ở trong ván");
    requireCity(amount !== undefined && (amount === 0 || amount >= cityAuctionMin(space)) && player.cash >= amount,
      "Giá cần đạt mức mở và nằm trong số tiền đang có");
    phase.bids.push({ player: player.id, amount });
    settleAuction(room, phase, false, funds);
    if (room.phase === phase) { room.version++; room.updatedAt = now; return; }
  } else if (phase.kind === "offer" && command.kind === "answer") {
    requireCity(phase.to === user.id && !player.out && command.accept !== undefined, "Chỉ người nhận mới được trả lời");
    if (command.accept) {
      const seller = current(room), lot = room.holdings[phase.tile];
      requireCity(player.cash >= phase.price && lot?.owner === seller.id, "Giao dịch đã thay đổi hoặc bạn không đủ tiền");
      player.cash -= phase.price;
      seller.cash += phase.price;
      lot.owner = player.id;
      addLog(room, `${player.name} mua ${cityBoard[phase.tile].name} từ ${seller.name} với ${phase.price}`);
    } else addLog(room, `${player.name} từ chối giao dịch`);
    room.phase = { kind: phase.resume };
  } else {
    requireCity(isRunning(room) && !player.out && current(room) === player, "Chưa đến lượt của bạn");
    const manage = phase.kind === "roll" || phase.kind === "end";
    const tile = command.tile ?? -1;
    const cell = cityBoard[tile], holding = room.holdings[tile];
    if (command.kind === "roll" && phase.kind === "roll") roll(room, random);
    else if (command.kind === "reveal" && phase.kind === "card") reveal(room, phase.deck, random);
    else if (command.kind === "buy" && phase.kind === "buy") {
      const space = cityBoard[phase.tile];
      requireCity(cityIsProperty(space), "Ô đất không hợp lệ");
      purchase(room, player, phase.tile, space.price);
      room.phase = { kind: "end" };
    } else if (command.kind === "decline" && phase.kind === "buy") auction(room, phase.tile, funds);
    else if (command.kind === "end" && phase.kind === "end") nextTurn(room, funds);
    else if (command.kind === "sell" && (manage || phase.kind === "debt")) sell(room, player, tile, phase.kind === "debt" ? phase : undefined);
    else if (command.kind === "bankrupt" && phase.kind === "debt") retire(room, player, funds);
    else if (command.kind === "upgrade" && manage) {
      requireCity(cell?.kind === "lot" && holding?.owner === player.id && holding.level < cityUpgradeCap && !room.built &&
        player.cash >= cell.upgrade, "Chọn lô của bạn còn nâng cấp được và đủ tiền");
      requireCity(phase.kind === "end" && player.position === tile || cityBoard.every((space, index) =>
        space.kind !== "lot" || space.district !== cell.district || room.holdings[index]?.owner === player.id),
        "Hãy dừng ở lô này hoặc sở hữu đủ khu để nâng cấp");
      player.cash -= cell.upgrade;
      holding.level++;
      room.built = true;
      addLog(room, `${player.name} nâng cấp ${cell.name}`);
    } else if (command.kind === "offer" && manage) {
      const to = room.players.find(item => item.id === command.target && item.id !== player.id && !item.out && !item.bot);
      requireCity(holding?.owner === player.id && to && command.amount !== undefined && command.amount > 0 && to.cash >= command.amount,
        "Chọn tài sản, người nhận và số tiền hợp lệ");
      room.phase = { kind: "offer", tile, price: command.amount, to: to.id, resume: phase.kind as TurnPhase };
    } else throw new CityError("Thao tác chưa dùng được ở bước này", 409);
  }
  mark(room, now);
}

export function cityView(state: CityState | undefined, member: string, now: number): CityView {
  const room = cityRoomFor(state, member, now);
  const open: CityOpenRoom[] = (state?.rooms ?? []).filter(item => fresh(item, now) && item.phase.kind === "waiting" && item.players.length < item.seats)
    .map(item => ({
      id: item.id,
      host: item.players[0]?.name ?? "",
      count: item.players.length,
      seats: item.seats,
      ...(item.stake && item.stake > 0 ? { stake: item.stake } : {}),
    }));
  if (!room) return { open, room: null };
  const { decks: _private, dismissedBy: _dismissed, wageredBy: _wageredBy, stakeDebits: _stakeDebits, phase, ...publicRoom } = room;
  const safePhase = phase.kind === "auction" ? {
    kind: phase.kind, tile: phase.tile, submitted: phase.bids.length, myBid: phase.bids.find(bid => bid.player === member)?.amount,
  } as const : phase;
  return { open, room: { ...publicRoom, phase: safePhase } };
}
