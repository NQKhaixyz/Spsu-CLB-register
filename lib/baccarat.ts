const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
const suits = ["spades", "hearts", "clubs", "diamonds"] as const;

export type BaccaratCard = { rank: typeof ranks[number]; suit: typeof suits[number] };
export type BaccaratSide = "player" | "banker" | "tie";
export type BaccaratZone = "player" | "banker" | "tie" | "playerPair" | "bankerPair";

export const BACCARAT_DECKS = 8;
export const BACCARAT_SHOE_SIZE = BACCARAT_DECKS * 52;
export const BACCARAT_CUT_CARD = 48;
export const BACCARAT_ZONES: readonly BaccaratZone[] = ["player", "banker", "tie", "playerPair", "bankerPair"];
export const BACCARAT_BET_MS = 20_000;
export const BACCARAT_REVEAL_MS = 8_000;
export const BACCARAT_CYCLE_MS = BACCARAT_BET_MS + BACCARAT_REVEAL_MS;

export type BaccaratBets = Partial<Record<BaccaratZone, number>>;

export type BaccaratCommand = {
  kind: "baccaratDeal";
  id: string;
  walletVersion: number;
  bets: Required<BaccaratBets>;
};

export type BaccaratSeatBet = {
  memberId: string;
  name: string;
  bets: Required<BaccaratBets>;
  escrowedCents: number;
  updatedAt: number;
  walletChangeCents?: number;
};

export type BaccaratSettledBet = {
  memberId: string;
  name: string;
  bets: Required<BaccaratBets>;
  totalStake: number;
  totalStakeCents: number;
  totalPayoutCents: number;
  netCents: number;
  zoneNetCents: Required<Record<BaccaratZone, number>>;
  loanRepaymentCents?: number;
  walletChangeCents?: number;
};

export type BaccaratLiveResult = BaccaratHandOutcome & {
  round: number;
  shoeNumber: number;
  dealtAt: number;
  settledBets: Record<string, BaccaratSettledBet>;
  zoneTotals: Required<BaccaratBets>;
  bettorCount: number;
};

export type BaccaratLiveTable = {
  shoeNumber: number;
  cards: BaccaratCard[];
  history: BaccaratRoadEntry[];
  roundNumber: number;
  phase: "betting" | "revealing";
  phaseStartedAt: number;
  phaseEndsAt: number;
  bets: Record<string, BaccaratSeatBet>;
  currentResult?: BaccaratLiveResult;
  lastResult?: BaccaratLiveResult;
  recentWinners: { round: number; name: string; netCents: number; winner: BaccaratSide }[];
};

export type BaccaratLiveCommand = {
  kind: "setBets";
  roundNumber: number;
  bets: Required<BaccaratBets>;
};

export type BaccaratZoneSummary = {
  totals: Required<BaccaratBets>;
  counts: Required<Record<BaccaratZone, number>>;
  totalCredits: number;
  bettorCount: number;
  bettors: { memberId: string; name: string; bets: Required<BaccaratBets>; totalStake: number }[];
};

export type BaccaratHandOutcome = {
  playerCards: BaccaratCard[];
  bankerCards: BaccaratCard[];
  playerPoints: number;
  bankerPoints: number;
  winner: BaccaratSide;
  natural: boolean;
  playerPair: boolean;
  bankerPair: boolean;
};

export type BaccaratResolution = {
  totalStake: number;
  totalStakeCents: number;
  totalPayoutCents: number;
  netCents: number;
  zoneNetCents: Required<Record<BaccaratZone, number>>;
};

export type BaccaratRoadEntry = {
  round: number;
  winner: BaccaratSide;
  playerPoints: number;
  bankerPoints: number;
  natural: boolean;
  playerPair: boolean;
  bankerPair: boolean;
};

export type BaccaratShoeState = {
  shoeNumber: number;
  cards: BaccaratCard[];
  history: BaccaratRoadEntry[];
  roundSeq: number;
};

export type BaccaratRoundResult = BaccaratHandOutcome & BaccaratResolution & {
  id: string;
  at: number;
  round: number;
  shoeNumber: number;
  bets: Required<BaccaratBets>;
  balanceCents: number;
  loanRepaymentCents?: number;
  walletChangeCents?: number;
};

export type BaccaratBigRoadCell = {
  row: number;
  col: number;
  winner: BaccaratSide;
  ties: number;
  natural: boolean;
  playerPair: boolean;
  bankerPair: boolean;
  round: number;
  pointsLabel: string;
};

export type BaccaratRoadmap = {
  beadPlate: (BaccaratRoadEntry & { row: number; col: number })[];
  bigRoad: BaccaratBigRoadCell[];
  bigRoadCols: number;
  counts: { banker: number; player: number; tie: number; naturals: number; pairs: number; total: number };
  hotStreak: string | null;
};

export class BaccaratError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const creditCents = 100;

export function baccaratCardPoints(card: BaccaratCard) {
  if (card.rank === "A") return 1;
  if (card.rank === "10" || card.rank === "J" || card.rank === "Q" || card.rank === "K") return 0;
  return Number(card.rank);
}

export function baccaratHandPoints(cards: readonly BaccaratCard[]) {
  let sum = 0;
  for (const card of cards) sum += baccaratCardPoints(card);
  return sum % 10;
}

export function shuffleBaccaratShoe(drawIndex: (count: number) => number, decks = BACCARAT_DECKS): BaccaratCard[] {
  const shoe: BaccaratCard[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of suits) {
      for (const rank of ranks) shoe.push({ rank, suit });
    }
  }
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = drawIndex(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

/**
 * Official Macau / Punto Banco 3rd-card drawing rules.
 */
export function dealBaccaratHand(shoe: BaccaratCard[], drawIndex: (count: number) => number = () => 0): BaccaratHandOutcome {
  function drawCard() {
    if (!shoe.length) throw new BaccaratError("Hộp bài Baccarat vừa hết lá, vui lòng chia lại", 500);
    const index = drawIndex(shoe.length);
    if (!Number.isInteger(index) || index < 0 || index >= shoe.length) throw new RangeError("Invalid Baccarat draw");
    return shoe.splice(index, 1)[0];
  }
  const p1 = drawCard();
  const b1 = drawCard();
  const p2 = drawCard();
  const b2 = drawCard();

  const playerCards: BaccaratCard[] = [p1, p2];
  const bankerCards: BaccaratCard[] = [b1, b2];

  const playerPair = p1.rank === p2.rank;
  const bankerPair = b1.rank === b2.rank;

  let playerPoints = baccaratHandPoints(playerCards);
  let bankerPoints = baccaratHandPoints(bankerCards);
  const natural = playerPoints >= 8 || bankerPoints >= 8;

  if (!natural) {
    let playerThirdValue: number | null = null;
    if (playerPoints <= 5) {
      const p3 = drawCard();
      playerCards.push(p3);
      playerThirdValue = baccaratCardPoints(p3);
      playerPoints = baccaratHandPoints(playerCards);
    }

    let bankerDraws = false;
    if (playerThirdValue === null) {
      bankerDraws = bankerPoints <= 5;
    } else if (bankerPoints <= 2) {
      bankerDraws = true;
    } else if (bankerPoints === 3) {
      bankerDraws = playerThirdValue !== 8;
    } else if (bankerPoints === 4) {
      bankerDraws = playerThirdValue >= 2 && playerThirdValue <= 7;
    } else if (bankerPoints === 5) {
      bankerDraws = playerThirdValue >= 4 && playerThirdValue <= 7;
    } else if (bankerPoints === 6) {
      bankerDraws = playerThirdValue === 6 || playerThirdValue === 7;
    }

    if (bankerDraws) {
      bankerCards.push(drawCard());
      bankerPoints = baccaratHandPoints(bankerCards);
    }
  }

  const winner: BaccaratSide = playerPoints > bankerPoints
    ? "player"
    : bankerPoints > playerPoints
      ? "banker"
      : "tie";

  return { playerCards, bankerCards, playerPoints, bankerPoints, winner, natural, playerPair, bankerPair };
}

export function normalizeBaccaratBets(raw?: BaccaratBets): Required<BaccaratBets> {
  return {
    player: raw?.player ?? 0,
    banker: raw?.banker ?? 0,
    tie: raw?.tie ?? 0,
    playerPair: raw?.playerPair ?? 0,
    bankerPair: raw?.bankerPair ?? 0,
  };
}

export function baccaratTotalStake(bets: BaccaratBets) {
  return (bets.player ?? 0) + (bets.banker ?? 0) + (bets.tie ?? 0) + (bets.playerPair ?? 0) + (bets.bankerPair ?? 0);
}

export function baccaratMaxGrossReturnCents(bets: BaccaratBets) {
  const b = normalizeBaccaratBets(bets);
  const mainReturn = Math.max(
    b.player * 200,
    b.banker * 195,
    b.player * 100 + b.banker * 100 + b.tie * 900,
  );
  const pairReturn = (b.playerPair + b.bankerPair) * 1200;
  return mainReturn + pairReturn;
}

export function resolveBaccaratBets(betsInput: BaccaratBets, outcome: Pick<BaccaratHandOutcome, "winner" | "playerPair" | "bankerPair">): BaccaratResolution {
  const bets = normalizeBaccaratBets(betsInput);
  const playerPayout = outcome.winner === "player" ? bets.player * 200 : outcome.winner === "tie" ? bets.player * 100 : 0;
  const bankerPayout = outcome.winner === "banker" ? bets.banker * 195 : outcome.winner === "tie" ? bets.banker * 100 : 0;
  const tiePayout = outcome.winner === "tie" ? bets.tie * 900 : 0;
  const playerPairPayout = outcome.playerPair ? bets.playerPair * 1200 : 0;
  const bankerPairPayout = outcome.bankerPair ? bets.bankerPair * 1200 : 0;

  const totalStake = baccaratTotalStake(bets);
  const totalStakeCents = totalStake * creditCents;
  const totalPayoutCents = playerPayout + bankerPayout + tiePayout + playerPairPayout + bankerPairPayout;

  return {
    totalStake,
    totalStakeCents,
    totalPayoutCents,
    netCents: totalPayoutCents - totalStakeCents,
    zoneNetCents: {
      player: playerPayout - bets.player * creditCents,
      banker: bankerPayout - bets.banker * creditCents,
      tie: tiePayout - bets.tie * creditCents,
      playerPair: playerPairPayout - bets.playerPair * creditCents,
      bankerPair: bankerPairPayout - bets.bankerPair * creditCents,
    },
  };
}

export function baccaratSameBets(a: BaccaratBets, b: BaccaratBets) {
  const na = normalizeBaccaratBets(a);
  const nb = normalizeBaccaratBets(b);
  return BACCARAT_ZONES.every(zone => na[zone] === nb[zone]);
}

export function baccaratZoneSummary(betsMap: Record<string, BaccaratSeatBet>): BaccaratZoneSummary {
  const totals: Required<BaccaratBets> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
  const counts: Required<Record<BaccaratZone, number>> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
  const bettors: { memberId: string; name: string; bets: Required<BaccaratBets>; totalStake: number }[] = [];
  let totalCredits = 0;

  const seats = Object.values(betsMap).sort((a, b) => a.updatedAt - b.updatedAt || a.memberId.localeCompare(b.memberId));
  for (const seat of seats) {
    const normalized = normalizeBaccaratBets(seat.bets);
    const totalStake = baccaratTotalStake(normalized);
    if (totalStake <= 0) continue;
    totalCredits += totalStake;
    for (const zone of BACCARAT_ZONES) {
      if (normalized[zone] > 0) {
        totals[zone] += normalized[zone];
        counts[zone] += 1;
      }
    }
    bettors.push({ memberId: seat.memberId, name: seat.name, bets: normalized, totalStake });
  }

  return { totals, counts, totalCredits, bettorCount: bettors.length, bettors };
}

export function parseBaccaratLiveCommand(body: unknown): BaccaratLiveCommand {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new BaccaratError("Lệnh cược Baccarat không hợp lệ");
  const data = body as Record<string, unknown>;
  if (data.kind !== "setBets") throw new BaccaratError("Loại thao tác không hợp lệ");
  if (typeof data.roundNumber !== "number" || !Number.isSafeInteger(data.roundNumber) || data.roundNumber < 1)
    throw new BaccaratError("Số ván Baccarat chưa hợp lệ");
  if (!data.bets || typeof data.bets !== "object" || Array.isArray(data.bets))
    throw new BaccaratError("Chưa có dữ liệu ô cược");

  const rawBets = data.bets as Record<string, unknown>;
  const bets: Required<BaccaratBets> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
  for (const zone of BACCARAT_ZONES) {
    const val = rawBets[zone];
    if (val === undefined) continue;
    if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 0 || val > 10_000_000) {
      throw new BaccaratError("Số tiền cược mỗi ô phải là số nguyên không âm");
    }
    bets[zone] = val;
  }
  return { kind: "setBets", roundNumber: data.roundNumber, bets };
}

export function parseBaccaratCommand(body: unknown): BaccaratCommand {
  if (!body || typeof body !== "object") throw new BaccaratError("Lệnh cược Baccarat không hợp lệ");
  const data = body as Record<string, unknown>;
  if (data.kind !== "baccaratDeal") throw new BaccaratError("Loại thao tác không hợp lệ");
  if (typeof data.id !== "string" || !uuidPattern.test(data.id))
    throw new BaccaratError("Mã ván bài không hợp lệ");
  if (typeof data.walletVersion !== "number" || !Number.isSafeInteger(data.walletVersion) || data.walletVersion < 0)
    throw new BaccaratError("Phiên bản ví chưa hợp lệ");
  if (!data.bets || typeof data.bets !== "object") throw new BaccaratError("Chưa có dữ liệu ô cược");

  const rawBets = data.bets as Record<string, unknown>;
  const bets: Required<BaccaratBets> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };
  for (const zone of BACCARAT_ZONES) {
    const val = rawBets[zone];
    if (val === undefined) continue;
    if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 0 || val > 10_000_000) {
      throw new BaccaratError("Số tiền cược mỗi ô phải là số nguyên không âm");
    }
    bets[zone] = val;
  }
  if (baccaratTotalStake(bets) < 1) throw new BaccaratError("Hãy đặt ít nhất 1 hạt dẻ lên bàn trước khi chia bài");
  return { kind: "baccaratDeal", id: data.id, walletVersion: data.walletVersion, bets };
}

/**
 * Computes Bead Plate, Big Road (with Tie slashes and Dragon Tails), counts, and hot-streak tag.
 */
export function buildBaccaratRoadmap(history: readonly BaccaratRoadEntry[]): BaccaratRoadmap {
  const recent = history.slice(-72);
  const beadPlate = recent.map((entry, idx) => ({
    ...entry,
    col: Math.floor(idx / 6),
    row: idx % 6,
  }));

  const counts = { banker: 0, player: 0, tie: 0, naturals: 0, pairs: 0, total: recent.length };
  for (const entry of recent) {
    counts[entry.winner] += 1;
    if (entry.natural) counts.naturals += 1;
    if (entry.playerPair || entry.bankerPair) counts.pairs += 1;
  }

  // Authentic Big Road placement with Dragon Tail after row 5
  const bigRoad: BaccaratBigRoadCell[] = [];
  const occupied = new Set<string>();
  const key = (r: number, c: number) => `${r},${c}`;
  let columnStart = 0;
  let lastSide: "player" | "banker" | null = null;
  let lastRow = 0;
  let lastCol = 0;

  for (const entry of recent) {
    const pts = `${entry.playerPoints}-${entry.bankerPoints}`;
    if (entry.winner === "tie") {
      if (bigRoad.length > 0) {
        bigRoad[bigRoad.length - 1].ties += 1;
      } else {
        occupied.add(key(0, 0));
        bigRoad.push({
          row: 0, col: 0, winner: "tie", ties: 1,
          natural: entry.natural, playerPair: entry.playerPair, bankerPair: entry.bankerPair,
          round: entry.round, pointsLabel: pts,
        });
      }
      continue;
    }

    if (bigRoad.length === 1 && bigRoad[0].winner === "tie" && lastSide === null) {
      // Upgrade initial tie placeholder slot cleanly into first decisive cell with tie slash
      const ties = bigRoad[0].ties;
      bigRoad[0] = {
        row: 0, col: 0, winner: entry.winner, ties,
        natural: entry.natural, playerPair: entry.playerPair, bankerPair: entry.bankerPair,
        round: entry.round, pointsLabel: pts,
      };
      lastSide = entry.winner;
      lastRow = 0;
      lastCol = 0;
      continue;
    }

    let row = 0;
    let col = 0;
    if (lastSide === null) {
      row = 0;
      col = 0;
      columnStart = 0;
    } else if (entry.winner === lastSide) {
      if (lastRow + 1 < 6 && !occupied.has(key(lastRow + 1, lastCol))) {
        row = lastRow + 1;
        col = lastCol;
      } else {
        // Dragon tail: bend right along same row
        row = lastRow;
        col = lastCol + 1;
        while (occupied.has(key(row, col))) col += 1;
      }
    } else {
      columnStart += 1;
      while (occupied.has(key(0, columnStart))) columnStart += 1;
      row = 0;
      col = columnStart;
    }

    occupied.add(key(row, col));
    bigRoad.push({
      row, col, winner: entry.winner, ties: 0,
      natural: entry.natural, playerPair: entry.playerPair, bankerPair: entry.bankerPair,
      round: entry.round, pointsLabel: pts,
    });
    lastSide = entry.winner;
    lastRow = row;
    lastCol = col;
  }

  let bigRoadCols = 14;
  for (const cell of bigRoad) {
    if (cell.col + 1 > bigRoadCols) bigRoadCols = cell.col + 1;
  }

  // Hot streak detection ignoring ties
  const nonTies = recent.filter(r => r.winner !== "tie");
  let hotStreak: string | null = null;
  if (nonTies.length >= 3) {
    const latest = nonTies[nonTies.length - 1].winner;
    let run = 0;
    for (let i = nonTies.length - 1; i >= 0 && nonTies[i].winner === latest; i--) run += 1;
    if (run >= 3) {
      hotStreak = `Cầu bệt ${latest === "banker" ? "Cái" : "Con"} ×${run}`;
    } else {
      const a = nonTies[nonTies.length - 1].winner;
      const b = nonTies[nonTies.length - 2].winner;
      const c = nonTies[nonTies.length - 3].winner;
      const d = nonTies[nonTies.length - 4]?.winner;
      if (a !== b && b !== c && (!d || c !== d)) {
        hotStreak = "Cầu 1-1 đang chạy";
      }
    }
  }

  return { beadPlate, bigRoad, bigRoadCols, counts, hotStreak };
}
