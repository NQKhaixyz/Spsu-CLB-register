import { updateWaitingRoomOccupancy, waitingRoomExpired, type WaitingRoomClock } from "./game-room-timeout";
import { secureGameIndex } from "./game-random";

export class TienLenError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const TIEN_LEN_RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"] as const;
export const TIEN_LEN_SUITS = ["spades", "clubs", "diamonds", "hearts"] as const;
export type TienLenRank = typeof TIEN_LEN_RANKS[number];
export type TienLenSuit = typeof TIEN_LEN_SUITS[number];
export type TienLenCard = { rank: TienLenRank; suit: TienLenSuit };

export const TIEN_LEN_MAX_PLAYERS = 4;
export const TIEN_LEN_MAX_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / (100 * TIEN_LEN_MAX_PLAYERS));
export const TIEN_LEN_TURN_MS = 30_000;
export const TIEN_LEN_BOT_DELAY_MS = 950;

export type TienLenVariant = "south" | "north";
export type TienLenSeat = 0 | 1 | 2 | 3;
export type TienLenComboKind = "single" | "pair" | "triple" | "straight" | "quad" | "pairRun";

export type TienLenCombo = {
  kind: TienLenComboKind;
  cards: TienLenCard[];
  count: number;
  maxPower: number;
  label: string;
  isPig?: boolean;
  isChop?: boolean;
};

export type TienLenIdentity = { id: string; name: string };

export type TienLenPlayer = {
  id: string;
  name: string;
  seat: TienLenSeat;
  bot?: true;
  hand: TienLenCard[];
  cardCount: number;
  out?: true;
  finishBadges?: string[];
};

export type TienLenLastEvent = {
  seq: number;
  kind: "deal" | "play" | "chop" | "pass" | "trickReset" | "instantWin" | "win" | "forfeit";
  actorId: string;
  actorName: string;
  cards?: TienLenCard[];
  combo?: TienLenCombo;
  note: string;
  at: number;
};

export type TienLenSettlement = {
  winnerId?: string;
  potCents: number;
  refunded?: true;
  winnerLoanRepaymentCents?: number;
  walletChanges: Record<string, number>;
};

export type TienLenRoom = WaitingRoomClock & {
  id: string;
  host: string;
  seats: number;
  solo?: true;
  variant?: TienLenVariant;
  stake: number;
  potCents?: number;
  wageredBy?: string[];
  stakeDebits?: Record<string, number>;
  settled?: true;
  settlement?: TienLenSettlement;
  dismissedBy?: string[];
  status: "waiting" | "playing" | "finished";
  turn: number;
  tableHand: TienLenCombo | null;
  tableOwnerId: string | null;
  passed: string[];
  mustInclude: TienLenCard | null;
  instantWinReason?: string;
  deadline?: number;
  winnerId?: string;
  players: TienLenPlayer[];
  eventSeq: number;
  lastEvent?: TienLenLastEvent;
  log: string[];
  version: number;
  createdAt: number;
  updatedAt: number;
};

export type TienLenPlayerView = Omit<TienLenPlayer, "hand"> & {
  hand?: TienLenCard[];
};

export type TienLenOpenRoom = {
  id: string;
  host: string;
  count: number;
  seats: number;
  stake?: number;
  variant?: TienLenVariant;
  bots?: number;
};

export type TienLenRoomView = Omit<TienLenRoom, "wageredBy" | "stakeDebits" | "dismissedBy" | "players"> & {
  players: TienLenPlayerView[];
  myHand: TienLenCard[];
};

export type TienLenView = {
  open: TienLenOpenRoom[];
  room: TienLenRoomView | null;
};

export type TienLenCommand =
  | { kind: "create"; seats: 2 | 3 | 4; solo: boolean; stake?: number; variant?: TienLenVariant; bots?: number }
  | { kind: "join"; id: string }
  | { kind: "start" | "pass" | "leave" | "rematch"; id: string; version: number }
  | { kind: "play"; id: string; version: number; cards: TienLenCard[] };

export type TienLenFunds = {
  checkAffordable(memberId: string, stake: number): void;
  start(room: TienLenRoom): { potCents: number; walletChanges?: Record<string, number> } | void;
  finish(room: TienLenRoom, winnerId: string | undefined): TienLenSettlement | void;
  recordWin?(room: TienLenRoom, winnerId: string): void;
};

const rankIndexMap: Record<TienLenRank, number> = {
  "3": 0, "4": 1, "5": 2, "6": 3, "7": 4, "8": 5, "9": 6,
  "10": 7, "J": 8, "Q": 9, "K": 10, "A": 11, "2": 12,
};
const suitIndexMap: Record<TienLenSuit, number> = {
  spades: 0, clubs: 1, diamonds: 2, hearts: 3,
};
const suitGlyph: Record<TienLenSuit, string> = {
  spades: "♠", clubs: "♣", diamonds: "♦", hearts: "♥",
};
const rankSet = new Set<string>(TIEN_LEN_RANKS);
const suitSet = new Set<string>(TIEN_LEN_SUITS);
const roomPattern = /^[A-HJ-NP-Z2-9]{6}$/;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const botNames = ["Bé Cánh Cụt Bot", "Sóc Nâu AI", "Mèo Bông Bot"] as const;
const idleExpiry = 24 * 60 * 60_000;
const finishedExpiry = 45 * 60_000;

export const tienLenRandom = secureGameIndex;

export function tienLenCardPower(card: TienLenCard): number {
  return rankIndexMap[card.rank] * 4 + suitIndexMap[card.suit];
}

export function tienLenCardId(card: TienLenCard): string {
  return `${card.rank}-${card.suit}`;
}

export function tienLenCardLabel(card: TienLenCard): string {
  return `${card.rank}${suitGlyph[card.suit]}`;
}

export function tienLenSortCards(cards: readonly TienLenCard[]): TienLenCard[] {
  return [...cards].sort((a, b) => tienLenCardPower(a) - tienLenCardPower(b));
}

function northSuitColor(card: TienLenCard) {
  return card.suit === "diamonds" || card.suit === "hearts" ? "red" : "black";
}

export function tienLenVariantName(variant?: TienLenVariant) {
  return variant === "north" ? "Tiến Lên Miền Bắc" : "Tiến Lên Miền Nam";
}

export function classifyTienLenHand(cards: readonly TienLenCard[], variant?: TienLenVariant): TienLenCombo | null {
  const n = cards.length;
  if (n < 1 || n > 13) return null;
  const seen = new Set<string>();
  for (const card of cards) {
    if (!rankSet.has(card.rank) || !suitSet.has(card.suit)) return null;
    const id = tienLenCardId(card);
    if (seen.has(id)) return null;
    seen.add(id);
  }
  const sorted = tienLenSortCards(cards);
  const maxPower = tienLenCardPower(sorted[n - 1]);

  if (n === 1) {
    const c = sorted[0];
    const isPig = c.rank === "2";
    return {
      kind: "single",
      cards: sorted,
      count: 1,
      maxPower,
      label: isPig ? `Heo ${suitGlyph[c.suit]}` : `${c.rank}${suitGlyph[c.suit]}`,
      ...(isPig ? { isPig: true } : {}),
    };
  }

  if (n === 2) {
    if (sorted[0].rank !== sorted[1].rank) return null;
    if (variant === "north" && northSuitColor(sorted[0]) !== northSuitColor(sorted[1])) return null;
    const isPig = sorted[0].rank === "2";
    return {
      kind: "pair",
      cards: sorted,
      count: 2,
      maxPower,
      label: isPig ? "Đôi Heo" : `Đôi ${sorted[0].rank}`,
      ...(isPig ? { isPig: true } : {}),
    };
  }

  if (n === 3 && sorted[0].rank === sorted[1].rank && sorted[1].rank === sorted[2].rank) {
    const isPig = sorted[0].rank === "2";
    return {
      kind: "triple",
      cards: sorted,
      count: 3,
      maxPower,
      label: isPig ? "Sám Heo" : `Sám ${sorted[0].rank}`,
      ...(isPig ? { isPig: true } : {}),
    };
  }

  if (n === 4 && sorted.every(c => c.rank === sorted[0].rank)) {
    const isPig = sorted[0].rank === "2";
    return {
      kind: "quad",
      cards: sorted,
      count: 4,
      maxPower,
      label: isPig ? "Tứ quý Heo" : `Tứ quý ${sorted[0].rank}`,
      ...(isPig ? { isPig: true } : {}),
      isChop: true,
    };
  }

  // Straight: >= 3 consecutive distinct ranks, strictly NO "2"
  if (n >= 3 && sorted.every(c => c.rank !== "2")) {
    let isStraight = true;
    for (let i = 1; i < n; i++) {
      if (rankIndexMap[sorted[i].rank] !== rankIndexMap[sorted[i - 1].rank] + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight && (variant !== "north" || sorted.every(card => card.suit === sorted[0].suit))) {
      return {
        kind: "straight",
        cards: sorted,
        count: n,
        maxPower,
        label: `Sảnh ${n} lá`,
      };
    }
  }

  if (variant === "north") return null;

  // Consecutive pairs (3, 4, 5, or 6 Đôi thông): strictly NO "2"
  if ((n === 6 || n === 8 || n === 10 || n === 12) && sorted.every(c => c.rank !== "2")) {
    const pairs = n / 2;
    let isPairRun = true;
    for (let p = 0; p < pairs; p++) {
      if (sorted[p * 2].rank !== sorted[p * 2 + 1].rank) {
        isPairRun = false;
        break;
      }
      if (p > 0 && rankIndexMap[sorted[p * 2].rank] !== rankIndexMap[sorted[(p - 1) * 2].rank] + 1) {
        isPairRun = false;
        break;
      }
    }
    if (isPairRun) {
      return {
        kind: "pairRun",
        cards: sorted,
        count: n,
        maxPower,
        label: `${pairs} Đôi thông`,
        isChop: true,
      };
    }
  }

  return null;
}

export function isTienLenSpecialChop(play: TienLenCombo, current: TienLenCombo | null, variant?: TienLenVariant): boolean {
  if (!current) return false;
  if (variant === "north") return play.kind === "quad" && current.kind === "single" && current.isPig === true;
  // 3 Đôi thông chops single 2
  if (play.kind === "pairRun" && play.count === 6) {
    return current.kind === "single" && current.cards[0].rank === "2";
  }
  // Tứ quý chops single 2, pair 2 (Đôi Heo), and 3 Đôi thông
  if (play.kind === "quad") {
    return (
      (current.kind === "single" && current.cards[0].rank === "2") ||
      (current.kind === "pair" && current.cards[0].rank === "2") ||
      (current.kind === "pairRun" && current.count === 6)
    );
  }
  // 4 Đôi thông chops single 2, pair 2, 3 Đôi thông, and Tứ quý
  if (play.kind === "pairRun" && play.count === 8) {
    return (
      (current.kind === "single" && current.cards[0].rank === "2") ||
      (current.kind === "pair" && current.cards[0].rank === "2") ||
      (current.kind === "pairRun" && current.count === 6) ||
      current.kind === "quad"
    );
  }
  return false;
}

export function canBeatTienLen(play: TienLenCombo, current: TienLenCombo | null, variant?: TienLenVariant): boolean {
  if (variant === "north" && play.kind === "pairRun") return false;
  if (!current) return true;
  if (play.kind === current.kind && play.count === current.count && play.maxPower > current.maxPower) {
    if (variant !== "north" || play.kind === "quad") return true;
    if (play.kind === "single" && play.isPig) return true;
    if (play.kind === "pair") return northSuitColor(play.cards[0]) === northSuitColor(current.cards[0]);
    return play.cards.every((card, index) => card.suit === current.cards[index].suit);
  }
  return isTienLenSpecialChop(play, current, variant);
}

export function detectTienLenInstantWin(hand: readonly TienLenCard[]): string | null {
  if (hand.length !== 13) return null;
  const counts = Array.from({ length: 13 }, () => 0);
  for (const card of hand) counts[rankIndexMap[card.rank]] += 1;

  // 1. Sảnh Rồng: all 12 non-2 ranks (3..A) present
  if (counts.slice(0, 12).every(c => c >= 1)) {
    return "Tới trắng · Sảnh Rồng (3–A)!";
  }
  // 2. Tứ quý Heo: four 2s
  if (counts[12] === 4) {
    return "Tới trắng · Tứ quý Heo!";
  }
  // 3. 5 Đôi thông: 5 consecutive non-2 ranks with >= 2 cards each
  let run = 0;
  for (let r = 0; r < 12; r++) {
    if (counts[r] >= 2) {
      run += 1;
      if (run >= 5) return "Tới trắng · 5 Đôi thông!";
    } else {
      run = 0;
    }
  }
  // 4. 6 Đôi (quad counts as 2 pairs)
  let pairs = 0;
  for (let r = 0; r < 13; r++) pairs += Math.floor(counts[r] / 2);
  if (pairs >= 6) {
    return "Tới trắng · 6 Đôi!";
  }
  return null;
}

function groupByRank(sorted: readonly TienLenCard[]): Map<number, TienLenCard[]> {
  const map = new Map<number, TienLenCard[]>();
  for (const card of sorted) {
    const r = rankIndexMap[card.rank];
    const bucket = map.get(r);
    if (bucket) bucket.push(card);
    else map.set(r, [card]);
  }
  return map;
}

function cheapestPairBeating(cardsOfRank: readonly TienLenCard[], minPower: number): TienLenCard[] | null {
  if (cardsOfRank.length < 2) return null;
  // cardsOfRank is already sorted ascending by power
  for (let hi = 1; hi < cardsOfRank.length; hi++) {
    if (tienLenCardPower(cardsOfRank[hi]) > minPower) {
      return [cardsOfRank[0], cardsOfRank[hi]];
    }
  }
  return null;
}

function findQuads(byRank: Map<number, TienLenCard[]>, minPower = -1): TienLenCard[][] {
  const result: TienLenCard[][] = [];
  for (let r = 0; r < 13; r++) {
    const bucket = byRank.get(r);
    if (bucket && bucket.length === 4 && tienLenCardPower(bucket[3]) > minPower) {
      result.push([...bucket]);
    }
  }
  return result;
}

function findPairRuns(byRank: Map<number, TienLenCard[]>, pairs: number, minPower = -1): TienLenCard[][] {
  const result: TienLenCard[][] = [];
  for (let start = 0; start <= 12 - pairs; start++) {
    const top = start + pairs - 1;
    let ok = true;
    for (let r = start; r <= top; r++) {
      if ((byRank.get(r)?.length ?? 0) < 2) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const topPair = cheapestPairBeating(byRank.get(top)!, minPower);
    if (!topPair) continue;
    const cards: TienLenCard[] = [];
    for (let r = start; r < top; r++) {
      const b = byRank.get(r)!;
      cards.push(b[0], b[1]);
    }
    cards.push(...topPair);
    result.push(cards);
  }
  return result;
}

function findNorthHint(
  hand: readonly TienLenCard[], table: TienLenCombo | null, mustInclude?: TienLenCard | null,
): TienLenCard[] | null {
  let best: TienLenCombo | null = null;
  const required = mustInclude && tienLenCardId(mustInclude);
  const consider = (cards: TienLenCard[]) => {
    if (required && !cards.some(card => tienLenCardId(card) === required)) return;
    const combo = classifyTienLenHand(cards, "north");
    if (!combo || !canBeatTienLen(combo, table, "north")) return;
    if (!best || combo.count === hand.length || (best.count !== hand.length && (
      (table ? combo.count < best.count : combo.count > best.count) ||
      (combo.count === best.count && combo.maxPower < best.maxPower)
    ))) best = combo;
  };
  for (const group of groupByRank(tienLenSortCards(hand)).values()) {
    for (let mask = 1; mask < 2 ** group.length; mask++) {
      consider(group.filter((_, index) => (mask & (1 << index)) !== 0));
    }
  }
  for (const suit of TIEN_LEN_SUITS) {
    const suited = tienLenSortCards(hand.filter(card => card.suit === suit && card.rank !== "2"));
    for (let start = 0; start < suited.length; start++) {
      for (let end = start + 1; end < suited.length; end++) {
        if (rankIndexMap[suited[end].rank] - rankIndexMap[suited[end - 1].rank] !== 1) break;
        if (end - start >= 2) consider(suited.slice(start, end + 1));
      }
    }
  }
  const result = best as TienLenCombo | null;
  return result?.cards ?? null;
}

export function findTienLenHint(
  hand: readonly TienLenCard[],
  tableHand: TienLenCombo | null,
  mustInclude?: TienLenCard | null,
  variant?: TienLenVariant,
): TienLenCard[] | null {
  if (!hand.length) return null;
  if (variant === "north") return findNorthHint(hand, tableHand, mustInclude);
  const sorted = tienLenSortCards(hand);
  const mustId = mustInclude ? tienLenCardId(mustInclude) : null;
  const includesRequired = (cards: readonly TienLenCard[]) =>
    !mustId || cards.some(card => tienLenCardId(card) === mustId);

  // Instant win if entire remaining hand forms one legal beating play
  const whole = classifyTienLenHand(sorted);
  if (whole && includesRequired(sorted) && canBeatTienLen(whole, tableHand)) {
    return sorted;
  }

  const byRank = groupByRank(sorted);

  if (!tableHand) {
    // Leading a fresh trick
    if (mustInclude) {
      const requiredCard = sorted.find(card => tienLenCardId(card) === mustId);
      if (!requiredCard) return null;
      const reqRank = rankIndexMap[requiredCard.rank];
      // Prefer a low straight containing mustInclude (sheds multiple low cards without burning high honors)
      if (reqRank < 12) {
        for (let len = Math.min(6, 12 - reqRank); len >= 3; len--) {
          const cards: TienLenCard[] = [requiredCard];
          let ok = true;
          for (let r = reqRank + 1; r < reqRank + len; r++) {
            const b = byRank.get(r);
            if (!b?.length) { ok = false; break; }
            cards.push(b[0]);
          }
          if (ok && reqRank + len - 1 <= 9) return tienLenSortCards(cards);
        }
      }
      const sameRank = byRank.get(reqRank) ?? [requiredCard];
      if (sameRank.length >= 2 && sameRank.length <= 3) return [...sameRank];
      return [requiredCard];
    }

    // Free lead: shed low straight >= 3 (max <= Q), else lowest triple, else lowest non-2 pair, else lowest single
    for (let start = 0; start <= 9; start++) {
      let end = start;
      while (end < 12 && (byRank.get(end)?.length ?? 0) >= 1) end += 1;
      const len = end - start;
      if (len >= 3) {
        const useLen = Math.min(len, 6);
        if (start + useLen - 1 <= 10 || sorted.length <= 6) {
          const cards: TienLenCard[] = [];
          for (let r = start; r < start + useLen; r++) cards.push(byRank.get(r)![0]);
          return cards;
        }
      }
    }
    for (let r = 0; r < 12; r++) {
      const b = byRank.get(r);
      if (b && b.length === 3) return [...b];
    }
    for (let r = 0; r < 12; r++) {
      const b = byRank.get(r);
      if (b && b.length === 2) return [...b];
    }
    return [sorted[0]];
  }

  // Following an existing tableHand: collect cheapest legal beating combos
  const candidates: TienLenCombo[] = [];
  const addCandidate = (cards: TienLenCard[]) => {
    if (!includesRequired(cards)) return;
    const combo = classifyTienLenHand(cards);
    if (combo && canBeatTienLen(combo, tableHand)) candidates.push(combo);
  };

  if (tableHand.kind === "single") {
    for (const card of sorted) {
      if (tienLenCardPower(card) > tableHand.maxPower) addCandidate([card]);
    }
    if (tableHand.cards[0].rank === "2") {
      for (const pr3 of findPairRuns(byRank, 3)) addCandidate(pr3);
      for (const q of findQuads(byRank)) addCandidate(q);
      for (const pr4 of findPairRuns(byRank, 4)) addCandidate(pr4);
    }
  } else if (tableHand.kind === "pair") {
    for (let r = 0; r < 13; r++) {
      const b = byRank.get(r);
      if (!b || b.length < 2) continue;
      const pair = cheapestPairBeating(b, tableHand.maxPower);
      if (pair) addCandidate(pair);
    }
    if (tableHand.cards[0].rank === "2") {
      for (const q of findQuads(byRank)) addCandidate(q);
      for (const pr4 of findPairRuns(byRank, 4)) addCandidate(pr4);
    }
  } else if (tableHand.kind === "triple") {
    for (let r = 0; r < 13; r++) {
      const b = byRank.get(r);
      if (b && b.length >= 3 && tienLenCardPower(b[2]) > tableHand.maxPower) {
        addCandidate([b[0], b[1], b[2]]);
      }
    }
  } else if (tableHand.kind === "straight") {
    const len = tableHand.count;
    for (let start = 0; start <= 12 - len; start++) {
      const top = start + len - 1;
      let ok = true;
      for (let r = start; r <= top; r++) {
        if (!(byRank.get(r)?.length)) { ok = false; break; }
      }
      if (!ok) continue;
      const topCard = byRank.get(top)!.find(c => tienLenCardPower(c) > tableHand.maxPower);
      if (!topCard) continue;
      const cards: TienLenCard[] = [];
      for (let r = start; r < top; r++) cards.push(byRank.get(r)![0]);
      cards.push(topCard);
      addCandidate(cards);
    }
  } else if (tableHand.kind === "quad") {
    for (const q of findQuads(byRank, tableHand.maxPower)) addCandidate(q);
    for (const pr4 of findPairRuns(byRank, 4)) addCandidate(pr4);
  } else if (tableHand.kind === "pairRun") {
    const pairs = tableHand.count / 2;
    for (const pr of findPairRuns(byRank, pairs, tableHand.maxPower)) addCandidate(pr);
    if (tableHand.count === 6) {
      for (const q of findQuads(byRank)) addCandidate(q);
      for (const pr4 of findPairRuns(byRank, 4)) addCandidate(pr4);
    }
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const aSpecial = isTienLenSpecialChop(a, tableHand) ? 1 : 0;
    const bSpecial = isTienLenSpecialChop(b, tableHand) ? 1 : 0;
    if (aSpecial !== bSpecial) return aSpecial - bSpecial;
    if (a.maxPower !== b.maxPower) return a.maxPower - b.maxPower;
    return a.count - b.count;
  });
  return candidates[0].cards;
}

function requireTienLen(condition: unknown, message: string, status = 409): asserts condition {
  if (!condition) throw new TienLenError(message, status);
}

export function parseTienLenCommand(body: unknown): TienLenCommand {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TienLenError("Thao tác không hợp lệ");
  const data = body as Record<string, unknown>;
  if (data.kind === "create") {
    requireTienLen(data.seats === 2 || data.seats === 3 || data.seats === 4, "Chọn bàn 2, 3 hoặc 4 nhà", 400);
    requireTienLen(typeof data.solo === "boolean", "Chọn chế độ chơi", 400);
    let stake = 0;
    if (data.stake !== undefined) {
      requireTienLen(
        typeof data.stake === "number" && Number.isSafeInteger(data.stake) && data.stake >= 0 && data.stake <= TIEN_LEN_MAX_STAKE,
        "Mức cược phải là số nguyên từ 0 trở lên",
        400,
      );
      stake = data.stake;
    }
    requireTienLen(data.variant === undefined || data.variant === "south" || data.variant === "north", "Chọn luật Miền Bắc hoặc Miền Nam", 400);
    const bots = data.bots ?? 0;
    requireTienLen(typeof bots === "number" && Number.isInteger(bots) && bots >= 0 && bots < data.seats, "Số chỗ cho bot không hợp lệ", 400);
    if (data.solo || bots) stake = 0;
    return {
      kind: "create", seats: data.seats, solo: data.solo,
      ...(data.variant === "north" ? { variant: "north" } : {}),
      ...(bots ? { bots } : {}),
      ...(stake ? { stake } : {}),
    };
  }
  requireTienLen(typeof data.id === "string" && roomPattern.test(data.id), "Mã phòng chưa hợp lệ", 400);
  if (data.kind === "join") return { kind: "join", id: data.id };
  requireTienLen(
    typeof data.version === "number" && Number.isSafeInteger(data.version) && data.version >= 0,
    "Phiên bản bàn chơi không hợp lệ",
    400,
  );
  if (data.kind === "start" || data.kind === "pass" || data.kind === "leave" || data.kind === "rematch") {
    return { kind: data.kind, id: data.id, version: data.version };
  }
  if (data.kind === "play") {
    requireTienLen(Array.isArray(data.cards) && data.cards.length >= 1 && data.cards.length <= 13, "Chọn ít nhất 1 lá bài hợp lệ", 400);
    const cards: TienLenCard[] = [];
    for (const raw of data.cards) {
      requireTienLen(raw && typeof raw === "object" && !Array.isArray(raw), "Lá bài không hợp lệ", 400);
      const c = raw as Record<string, unknown>;
      requireTienLen(typeof c.rank === "string" && rankSet.has(c.rank) && typeof c.suit === "string" && suitSet.has(c.suit),
        "Lá bài không hợp lệ", 400);
      cards.push({ rank: c.rank as TienLenRank, suit: c.suit as TienLenSuit });
    }
    return { kind: "play", id: data.id, version: data.version, cards };
  }
  throw new TienLenError("Thao tác không hợp lệ", 400);
}

function addLog(room: TienLenRoom, note: string) {
  room.log = [note, ...room.log].slice(0, 24);
}

function emitEvent(room: TienLenRoom, event: Omit<TienLenLastEvent, "seq">) {
  room.eventSeq += 1;
  room.lastEvent = { seq: room.eventSeq, ...event };
  addLog(room, event.note);
}

function makePlayer(id: string, name: string, seat: TienLenSeat, bot?: true): TienLenPlayer {
  return {
    id,
    name,
    seat,
    ...(bot ? { bot: true } : {}),
    hand: [],
    cardCount: 0,
  };
}

function makeStartingPlayers(member: TienLenIdentity, bots: number) {
  const players = [makePlayer(member.id, member.name, 0)];
  for (let index = 1; index <= bots; index++) {
    players.push(makePlayer(`bot-${index}`, botNames[index - 1], index as TienLenSeat, true));
  }
  return players;
}

function freshRoom(room: TienLenRoom, now: number) {
  if (room.status === "waiting") return !waitingRoomExpired(room, now, tienLenHasGuest(room));
  return room.updatedAt + (room.status === "finished" ? finishedExpiry : idleExpiry) > now;
}

function tienLenHasGuest(room: TienLenRoom) { return room.players.filter(player => !player.bot).length > 1; }

function generateRoomId(rooms: readonly TienLenRoom[], draw = tienLenRandom): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    let id = "";
    for (let i = 0; i < 6; i++) id += alphabet[draw(alphabet.length)];
    if (!rooms.some(r => r.id === id)) return id;
  }
  throw new TienLenError("Chưa tạo được mã phòng, thử lại", 503);
}

function createShuffledDeck(draw = tienLenRandom): TienLenCard[] {
  const deck: TienLenCard[] = [];
  for (const rank of TIEN_LEN_RANKS) {
    for (const suit of TIEN_LEN_SUITS) deck.push({ rank, suit });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function computeFinishBadges(player: TienLenPlayer): string[] {
  if (!player.hand.length) return [];
  const badges: string[] = [];
  if (player.hand.length === 13 && !player.out) {
    badges.push("Cóng 13 lá");
  }
  const counts = Array.from({ length: 13 }, () => 0);
  for (const card of player.hand) counts[rankIndexMap[card.rank]] += 1;
  if (counts[12] === 1) badges.push("Thối Heo");
  else if (counts[12] === 2) badges.push("Thối Đôi Heo");
  else if (counts[12] >= 3) badges.push(`Thối ${counts[12]} Heo`);
  for (let r = 0; r < 12; r++) {
    if (counts[r] === 4) {
      badges.push("Thối Tứ quý");
      break;
    }
  }
  return badges;
}

function settleTienLenRoom(room: TienLenRoom, winnerId: string | undefined, funds?: TienLenFunds) {
  if (room.settled || !room.potCents || room.potCents <= 0) return;
  room.settled = true;
  const settlement = funds?.finish(room, winnerId);
  room.settlement = settlement ?? {
    ...(winnerId ? { winnerId } : { refunded: true }),
    potCents: room.potCents,
    walletChanges: {},
  };
}

function finishTienLenRoom(
  room: TienLenRoom,
  winnerId: string | undefined,
  now: number,
  funds: TienLenFunds | undefined,
  note: string,
  eventKind: "win" | "instantWin" = "win",
) {
  room.status = "finished";
  room.winnerId = winnerId;
  room.deadline = undefined;
  room.updatedAt = now;
  for (const player of room.players) {
    player.hand = tienLenSortCards(player.hand);
    player.cardCount = player.hand.length;
    if (player.id !== winnerId) {
      const badges = computeFinishBadges(player);
      if (badges.length) player.finishBadges = badges;
    }
  }
  settleTienLenRoom(room, winnerId, funds);
  if (winnerId && room.players.every(player => !player.bot && !player.out)) funds?.recordWin?.(room, winnerId);
  const winner = room.players.find(p => p.id === winnerId);
  emitEvent(room, {
    kind: eventKind,
    actorId: winnerId ?? room.host,
    actorName: winner?.name ?? "Hệ thống",
    note,
    at: now,
  });
}

function setNextDeadline(room: TienLenRoom, now: number) {
  if (room.status !== "playing") {
    room.deadline = undefined;
    return;
  }
  const actor = room.players[room.turn];
  room.deadline = now + (actor?.bot ? TIEN_LEN_BOT_DELAY_MS : TIEN_LEN_TURN_MS);
}

function nextEligibleTurn(room: TienLenRoom, fromIndex: number): number {
  const n = room.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    const candidate = room.players[idx];
    if (!candidate.out && !room.passed.includes(candidate.id)) return idx;
  }
  return fromIndex;
}

function startPlayingRoom(room: TienLenRoom, now: number, draw = tienLenRandom, funds?: TienLenFunds) {
  if (room.stake > 0 && funds) {
    const started = funds.start(room);
    if (started) {
      room.potCents = started.potCents;
      room.wageredBy = room.players.filter(p => !p.bot).map(p => p.id);
      if (started.walletChanges) room.stakeDebits = started.walletChanges;
    }
  } else if (room.stake > 0) {
    room.potCents = room.stake * 100 * room.players.filter(p => !p.bot).length;
    room.wageredBy = room.players.filter(p => !p.bot).map(p => p.id);
  }

  const deck = createShuffledDeck(draw);
  for (let i = 0; i < room.players.length; i++) {
    const dealt = tienLenSortCards(deck.slice(i * 13, (i + 1) * 13));
    room.players[i].hand = dealt;
    room.players[i].cardCount = dealt.length;
    delete room.players[i].finishBadges;
    delete room.players[i].out;
  }

  // Find lead player: holder of 3♠ (power 0) or overall lowest dealt card in 2-3 player games
  let leadIdx = 0;
  let lowestCard = room.players[0].hand[0];
  let lowestPower = tienLenCardPower(lowestCard);
  for (let i = 1; i < room.players.length; i++) {
    const first = room.players[i].hand[0];
    const power = tienLenCardPower(first);
    if (power < lowestPower) {
      lowestPower = power;
      lowestCard = first;
      leadIdx = i;
    }
  }

  room.status = "playing";
  room.turn = leadIdx;
  room.tableHand = null;
  room.tableOwnerId = null;
  room.passed = [];
  room.mustInclude = lowestCard;
  delete room.instantWinReason;
  room.updatedAt = now;

  // Check Tới Trắng starting from lead player order
  for (let step = 0; step < room.players.length; step++) {
    const idx = (leadIdx + step) % room.players.length;
    const player = room.players[idx];
    const reason = room.variant === "north" ? null : detectTienLenInstantWin(player.hand);
    if (reason) {
      room.instantWinReason = reason;
      finishTienLenRoom(room, player.id, now, funds, `${player.name} ${reason}`, "instantWin");
      return;
    }
  }

  setNextDeadline(room, now);
  emitEvent(room, {
    kind: "deal",
    actorId: room.players[leadIdx].id,
    actorName: room.players[leadIdx].name,
    note: `Đã chia 13 lá! ${room.players[leadIdx].name} giữ ${tienLenCardLabel(lowestCard)} đi trước.`,
    at: now,
  });
}

function executePlay(room: TienLenRoom, playerIndex: number, cards: readonly TienLenCard[], now: number, funds?: TienLenFunds) {
  const player = room.players[playerIndex];
  const combo = classifyTienLenHand(cards, room.variant);
  requireTienLen(combo, `Bộ bài chưa hợp lệ theo luật ${tienLenVariantName(room.variant)}`);

  // Verify player owns every card in hand
  const handIds = new Set(player.hand.map(tienLenCardId));
  for (const card of combo.cards) {
    requireTienLen(handIds.has(tienLenCardId(card)), "Bạn không có lá bài này trên tay");
  }

  if (room.mustInclude) {
    const reqId = tienLenCardId(room.mustInclude);
    requireTienLen(
      combo.cards.some(card => tienLenCardId(card) === reqId),
      `Lượt mở bàn phải đánh kèm lá ${tienLenCardLabel(room.mustInclude)}`,
    );
  }
  requireTienLen(canBeatTienLen(combo, room.tableHand, room.variant), "Bộ bài chưa chặn được bài trên bàn");

  const priorTable = room.tableHand;
  const isChop = !!priorTable && (isTienLenSpecialChop(combo, priorTable, room.variant) || (!!combo.isChop && !!priorTable.isChop));

  const playedIds = new Set(combo.cards.map(tienLenCardId));
  player.hand = player.hand.filter(card => !playedIds.has(tienLenCardId(card)));
  player.cardCount = player.hand.length;
  room.mustInclude = null;
  room.tableHand = combo;
  room.tableOwnerId = player.id;
  room.updatedAt = now;

  if (player.hand.length === 0) {
    finishTienLenRoom(room, player.id, now, funds, `${player.name} về nhất với ${combo.label}!`, "win");
    return;
  }

  const remainingResponders = room.players.filter(p => !p.out && p.id !== player.id && !room.passed.includes(p.id));
  if (!remainingResponders.length) {
    room.tableHand = null;
    room.tableOwnerId = null;
    room.passed = [];
    room.turn = playerIndex;
  } else {
    room.turn = nextEligibleTurn(room, playerIndex);
  }
  setNextDeadline(room, now);
  emitEvent(room, {
    kind: isChop ? "chop" : "play",
    actorId: player.id,
    actorName: player.name,
    cards: combo.cards,
    combo,
    note: isChop
      ? `${player.name} tung ${combo.label} — CHẶT ${priorTable!.label}!`
      : `${player.name} đánh ${combo.label}.`,
    at: now,
  });
}

function executePass(room: TienLenRoom, playerIndex: number, now: number) {
  const player = room.players[playerIndex];
  requireTienLen(room.tableHand !== null, "Bạn đang dẫn vòng mới, không thể bỏ lượt");
  requireTienLen(!room.passed.includes(player.id), "Bạn đã bỏ lượt ở vòng này");

  room.passed.push(player.id);
  room.updatedAt = now;

  const remainingInTrick = room.players.filter(p => !p.out && !room.passed.includes(p.id));
  if (remainingInTrick.length <= 1) {
    const winnerIdx = room.players.findIndex(p => p.id === room.tableOwnerId && !p.out);
    const nextIdx = winnerIdx >= 0
      ? winnerIdx
      : Math.max(0, room.players.findIndex(p => p.id === remainingInTrick[0]?.id));
    const leader = room.players[nextIdx];
    room.tableHand = null;
    room.tableOwnerId = null;
    room.passed = [];
    room.turn = nextIdx;
    setNextDeadline(room, now);
    emitEvent(room, {
      kind: "trickReset",
      actorId: player.id,
      actorName: player.name,
      note: `${player.name} bỏ lượt — ${leader.name} giành quyền đi vòng mới!`,
      at: now,
    });
    return;
  }

  room.turn = nextEligibleTurn(room, playerIndex);
  setNextDeadline(room, now);
  emitEvent(room, {
    kind: "pass",
    actorId: player.id,
    actorName: player.name,
    note: `${player.name} bỏ lượt.`,
    at: now,
  });
}

export function tienLenRoomFor(rooms: readonly TienLenRoom[] | undefined, memberId: string, now: number): TienLenRoom | undefined {
  if (!rooms?.length) return undefined;
  return rooms.find(r =>
    freshRoom(r, now) &&
    r.players.some(p => p.id === memberId && !p.out) &&
    !(r.status === "finished" && r.dismissedBy?.includes(memberId)),
  ) ?? rooms.find(r =>
    freshRoom(r, now) &&
    r.status === "finished" &&
    r.players.some(p => p.id === memberId) &&
    !r.dismissedBy?.includes(memberId),
  );
}

export function tienLenNeedsTick(room: TienLenRoom | undefined, now: number): boolean {
  return !!room && room.status === "playing" && room.deadline !== undefined && now >= room.deadline;
}

function chooseTienLenBotMove(room: TienLenRoom, hand: readonly TienLenCard[]) {
  const { tableHand, mustInclude, variant } = room;
  const preferred = findTienLenHint(hand, tableHand, mustInclude, variant);
  if (!preferred || preferred.length === hand.length || mustInclude || tienLenRandom(2) === 0) return preferred;
  const heldCard = tienLenCardId(preferred[tienLenRandom(preferred.length)]);
  const alternate = findTienLenHint(hand.filter(card => tienLenCardId(card) !== heldCard), tableHand, mustInclude, variant);
  return alternate?.length === preferred.length ? alternate : preferred;
}

export function tickTienLenRoom(room: TienLenRoom, now: number, funds?: TienLenFunds): boolean {
  let changed = false;
  let guard = 0;
  while (room.status === "playing" && room.deadline !== undefined && now >= room.deadline && guard < 24) {
    guard += 1;
    const player = room.players[room.turn];
    if (!player || player.out) {
      room.turn = nextEligibleTurn(room, room.turn);
      setNextDeadline(room, now);
      changed = true;
      continue;
    }
    const at = room.deadline;
    changed = true;
    if (room.tableHand === null) {
      const hint = player.bot ? chooseTienLenBotMove(room, player.hand) : findTienLenHint(player.hand, null, room.mustInclude, room.variant);
      if (hint) executePlay(room, room.turn, hint, at, funds);
      else break;
    } else if (player.bot) {
      const hint = chooseTienLenBotMove(room, player.hand);
      if (hint) executePlay(room, room.turn, hint, at, funds);
      else executePass(room, room.turn, at);
    } else {
      executePass(room, room.turn, at);
    }
  }
  if (changed) {
    room.version += 1;
    room.updatedAt = Math.max(room.updatedAt, now);
  }
  return changed;
}

export function tickTienLenRooms(rooms: TienLenRoom[] | undefined, now: number, funds?: TienLenFunds): boolean {
  if (!rooms?.length) return false;
  let changed = false;
  for (let i = rooms.length - 1; i >= 0; i--) {
    const room = rooms[i];
    if (!freshRoom(room, now)) {
      if (room.status === "playing" && room.potCents && room.potCents > 0 && !room.settled) {
        finishTienLenRoom(room, undefined, now, funds, "Phòng hết hạn chờ — hệ thống hoàn cược Credits.");
        room.version += 1;
        changed = true;
      } else {
        rooms.splice(i, 1);
        changed = true;
      }
      continue;
    }
    if (tickTienLenRoom(room, now, funds)) changed = true;
  }
  return changed;
}

export function applyTienLenCommand(
  rooms: TienLenRoom[],
  member: TienLenIdentity,
  command: TienLenCommand,
  availableIds: ReadonlySet<string>,
  now: number,
  draw = tienLenRandom,
  funds?: TienLenFunds,
): TienLenRoom {
  requireTienLen(availableIds.has(member.id), "Tài khoản chưa sẵn sàng để chơi", 403);

  for (let i = rooms.length - 1; i >= 0; i--) {
    if (!freshRoom(rooms[i], now)) {
      if (rooms[i].status === "playing" && rooms[i].potCents && !rooms[i].settled) {
        finishTienLenRoom(rooms[i], undefined, now, funds, "Phòng hết hạn chờ — hệ thống hoàn cược.");
        rooms[i].version += 1;
      } else {
        rooms.splice(i, 1);
      }
    }
  }

  if (command.kind === "create") {
    const existing = tienLenRoomFor(rooms, member.id, now);
    requireTienLen(!existing || existing.status === "finished", "Bạn đang ở trong một bàn Tiến Lên khác");
    const bots = command.solo ? command.seats - 1 : (command.bots ?? 0);
    requireTienLen(Number.isInteger(bots) && bots >= 0 && bots < command.seats, "Số chỗ cho bot không hợp lệ", 400);
    const stake = bots ? 0 : (command.stake ?? 0);
    if (stake > 0 && funds) funds.checkAffordable(member.id, stake);
    const players = makeStartingPlayers(member, bots);
    const room: TienLenRoom = {
      id: generateRoomId(rooms, draw),
      host: member.id,
      seats: command.seats,
      ...(command.solo ? { solo: true } : {}),
      ...(command.variant === "north" ? { variant: "north" } : {}),
      stake,
      status: "waiting",
      turn: 0,
      tableHand: null,
      tableOwnerId: null,
      passed: [],
      mustInclude: null,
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
      startPlayingRoom(room, now, draw, funds);
    } else {
      addLog(room, `${member.name} đã mở bàn ${tienLenVariantName(room.variant)} (${command.seats} nhà${stake ? ` · ${stake} credits` : " · Miễn phí"}).`);
    }
    return room;
  }

  const roomIndex = rooms.findIndex(r => r.id === command.id);
  requireTienLen(roomIndex >= 0, "Không tìm thấy bàn Tiến Lên", 404);
  const room = rooms[roomIndex];

  if (command.kind === "join") {
    const existing = tienLenRoomFor(rooms, member.id, now);
    if (existing?.id === room.id && room.status !== "finished") return room;
    requireTienLen(!existing || existing.status === "finished", "Bạn đang ở trong một bàn Tiến Lên khác");
    requireTienLen(room.status === "waiting" && !room.solo, "Bàn đã bắt đầu hoặc không nhận thêm người");
    requireTienLen(room.players.length < room.seats, "Bàn đã đủ người chơi");
    if (room.stake > 0 && funds) funds.checkAffordable(member.id, room.stake);

    if (existing) existing.dismissedBy = [...(existing.dismissedBy ?? []), member.id];
    room.players.push(makePlayer(member.id, member.name, room.players.length as TienLenSeat));
    updateWaitingRoomOccupancy(room, tienLenHasGuest(room), now);
    room.version += 1;
    room.updatedAt = now;
    addLog(room, `${member.name} đã ngồi vào bàn!`);
    return room;
  }

  const playerIndex = room.players.findIndex(p => p.id === member.id);
  requireTienLen(playerIndex >= 0, "Bạn không nằm trong bàn này", 403);
  requireTienLen(tienLenRoomFor(rooms, member.id, now)?.id === room.id, "Bàn chơi vừa thay đổi, đang đồng bộ lại");
  requireTienLen(command.version === room.version, "Bàn chơi vừa thay đổi, đang đồng bộ lại", 409);

  if (command.kind === "leave") {
    if (room.status === "finished") {
      room.dismissedBy = [...(room.dismissedBy ?? []), member.id];
      const humansLeft = room.players.filter(p => !p.bot && !room.dismissedBy?.includes(p.id));
      if (!humansLeft.length) rooms.splice(roomIndex, 1);
      return room;
    }
    if (room.status === "waiting") {
      room.players.splice(playerIndex, 1);
      updateWaitingRoomOccupancy(room, tienLenHasGuest(room), now);
      if (!room.players.some(p => !p.bot)) {
        rooms.splice(roomIndex, 1);
        return room;
      }
      room.players.forEach((p, idx) => { p.seat = idx as TienLenSeat; });
      if (room.host === member.id) room.host = room.players.find(p => !p.bot)!.id;
      room.version += 1;
      room.updatedAt = now;
      addLog(room, `${member.name} đã rời bàn.`);
      return room;
    }
    const leaver = room.players[playerIndex];
    leaver.out = true;
    room.dismissedBy = [...(room.dismissedBy ?? []), member.id];
    const remaining = room.players.filter(p => !p.out);
    const remainingHumans = remaining.filter(p => !p.bot);
    if (remaining.length <= 1 || remainingHumans.length === 0) {
      const winner = remaining.length === 1 && !remaining[0].bot ? remaining[0] : remainingHumans[0];
      finishTienLenRoom(
        room,
        winner?.id,
        now,
        funds,
        winner
          ? `${leaver.name} rời bàn — ${winner.name} thắng trọn bàn Tiến Lên!`
          : `${leaver.name} rời bàn — ván chơi kết thúc.`,
      );
    } else {
      room.passed = room.passed.filter(id => id !== leaver.id);
      const remainingInTrick = room.players.filter(p => !p.out && !room.passed.includes(p.id));
      if (remainingInTrick.length <= 1) {
        const nextLeaderIdx = Math.max(0, room.players.findIndex(p => p.id === remainingInTrick[0]?.id));
        room.tableHand = null;
        room.tableOwnerId = null;
        room.passed = [];
        room.turn = nextLeaderIdx;
      } else if (room.turn === playerIndex) {
        room.turn = nextEligibleTurn(room, playerIndex);
      }
      setNextDeadline(room, now);
      emitEvent(room, {
        kind: "forfeit",
        actorId: leaver.id,
        actorName: leaver.name,
        note: `${leaver.name} đã rời bàn.`,
        at: now,
      });
    }
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  if (command.kind === "rematch") {
    requireTienLen(room.status === "finished", "Chỉ mở ván mới sau khi kết thúc trận");
    const solo = !!room.solo;
    const seats = (room.seats === 2 || room.seats === 3 || room.seats === 4 ? room.seats : 4) as 2 | 3 | 4;
    const stake = solo ? 0 : room.stake;
    if (stake > 0 && funds) funds.checkAffordable(member.id, stake);
    const players = makeStartingPlayers(member, room.players.filter(player => player.bot).length);
    const fresh: TienLenRoom = {
      id: generateRoomId(rooms, draw),
      host: member.id,
      seats,
      ...(solo ? { solo: true } : {}),
      ...(room.variant ? { variant: room.variant } : {}),
      stake,
      status: "waiting",
      turn: 0,
      tableHand: null,
      tableOwnerId: null,
      passed: [],
      mustInclude: null,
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
    if (solo) startPlayingRoom(fresh, now, draw, funds);
    else addLog(fresh, `${member.name} đã tạo bàn ${tienLenVariantName(fresh.variant)} mới.`);
    return fresh;
  }

  if (command.kind === "start") {
    requireTienLen(room.status === "waiting", "Bàn chơi đã bắt đầu rồi");
    requireTienLen(room.host === member.id, "Chỉ chủ phòng mới bắt đầu được", 403);
    requireTienLen(room.players.length >= 2, "Cần ít nhất 2 người chơi để bắt đầu");
    requireTienLen(!room.players.some(player => player.bot) || room.players.length === room.seats, "Chờ đủ người thật cho số chỗ đã chọn");
    startPlayingRoom(room, now, draw, funds);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  // Playing commands: play / pass
  requireTienLen(room.status === "playing", "Ván chơi chưa bắt đầu hoặc đã kết thúc");
  requireTienLen(room.turn === playerIndex, "Chưa tới lượt của bạn");
  requireTienLen(!tienLenNeedsTick(room, now), "Lượt đã hết giờ, đang đồng bộ lại");

  if (command.kind === "play") {
    executePlay(room, playerIndex, command.cards, now, funds);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  if (command.kind === "pass") {
    executePass(room, playerIndex, now);
    room.version += 1;
    room.updatedAt = now;
    return room;
  }

  return room;
}

export function removeTienLenMember(
  rooms: TienLenRoom[] | undefined,
  memberId: string,
  now: number,
  funds?: TienLenFunds,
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
      if (!room.players.some(p => !p.bot)) {
        rooms.splice(i, 1);
        continue;
      }
      room.players.forEach((p, idx) => { p.seat = idx as TienLenSeat; });
      if (room.host === memberId) room.host = room.players.find(p => !p.bot)!.id;
      updateWaitingRoomOccupancy(room, tienLenHasGuest(room), now);
      changed = true;
    }
    if (room.status === "playing" && !leaver.out) {
      leaver.out = true;
      const remaining = room.players.filter(p => !p.out);
      const remainingHumans = remaining.filter(p => !p.bot);
      if (erase && room.potCents && room.potCents > 0 && !room.settled) {
        finishTienLenRoom(room, undefined, now, funds, "Một người chơi rời Đội — hoàn cược bàn Tiến Lên.");
      } else if (remaining.length <= 1 || !remainingHumans.length) {
        const winner = remaining.length === 1 && !remaining[0].bot ? remaining[0] : remainingHumans[0];
        finishTienLenRoom(room, winner?.id, now, funds, "Một người chơi rời Đội — kết thúc bàn Tiến Lên.");
      } else {
        room.passed = room.passed.filter(id => id !== memberId);
        const remainingInTrick = room.players.filter(p => !p.out && !room.passed.includes(p.id));
        if (remainingInTrick.length <= 1) {
          const nextLeaderIdx = Math.max(0, room.players.findIndex(p => p.id === remainingInTrick[0]?.id));
          room.tableHand = null;
          room.tableOwnerId = null;
          room.passed = [];
          room.turn = nextLeaderIdx;
        } else if (room.turn === pIdx) {
          room.turn = nextEligibleTurn(room, pIdx);
        }
        setNextDeadline(room, now);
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
      if (room.host === memberId) room.host = (room.players.find(p => !p.bot && !p.out) ?? room.players[0]).id;
      if (room.tableOwnerId === memberId) room.tableOwnerId = null;
      room.passed = room.passed.filter(id => id !== memberId);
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
      if (room.lastEvent?.actorId === memberId || (leaver.name && room.lastEvent?.note.includes(leaver.name))) {
        delete room.lastEvent;
      }
      if (leaver.name) room.log = room.log.filter(note => !note.includes(leaver.name));
      changed = true;
    }
    if (changed) room.version += 1;
  }
}

export function tienLenView(rooms: readonly TienLenRoom[] | undefined, memberId: string, now: number): TienLenView {
  const active = (rooms ?? []).filter(r => freshRoom(r, now));
  const open: TienLenOpenRoom[] = active
    .filter(r => r.status === "waiting" && !r.solo && r.players.length < r.seats && !r.players.some(p => p.id === memberId))
    .map(r => ({
      id: r.id,
      host: r.players.find(p => p.id === r.host)?.name ?? r.players[0]?.name ?? "Thành viên",
      count: r.players.length,
      seats: r.seats,
      variant: r.variant,
      bots: r.players.filter(player => player.bot).length,
      ...(r.stake > 0 ? { stake: r.stake } : {}),
    }));

  const room = tienLenRoomFor(active, memberId, now);
  if (!room) return { open, room: null };

  const revealAll = room.status === "finished";
  const me = room.players.find(p => p.id === memberId);
  const myHand = me ? tienLenSortCards(me.hand) : [];

  const publicPlayers: TienLenPlayerView[] = room.players.map(player => {
    const { hand, ...rest } = player;
    if (player.bot && player.id === "bot-2") rest.name = botNames[1];
    if (revealAll || player.id === memberId) {
      return { ...rest, hand: tienLenSortCards(hand) };
    }
    return rest;
  });

  const { wageredBy: _wageredBy, stakeDebits: _stakeDebits, dismissedBy: _dismissedBy, players: _players, ...restRoom } = room;
  void _wageredBy;
  void _stakeDebits;
  void _dismissedBy;
  void _players;

  const publicRoom: TienLenRoomView = {
    ...restRoom,
    players: publicPlayers,
    myHand,
  };
  if (room.settlement) {
    publicRoom.settlement = { ...room.settlement, walletChanges: {} };
    if (Object.hasOwn(room.settlement.walletChanges, memberId)) {
      publicRoom.settlement.walletChanges[memberId] = room.settlement.walletChanges[memberId];
    }
    if (room.settlement.winnerId !== memberId) delete publicRoom.settlement.winnerLoanRepaymentCents;
  }
  return { open, room: publicRoom };
}
