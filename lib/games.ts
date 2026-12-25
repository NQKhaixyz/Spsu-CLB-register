import type { Club } from "./club";
import type { ChessRoom } from "./co-vua-rooms";
import type { PartyRoom } from "./party-games";
import { NOI_TU_MAX_STAKE } from "./party-game-info";
import { secureGameIndex } from "./game-random";
import type { CreditHistoryKind, CreditMovement, PendingCreditEntry, StoredCreditDebtKind } from "./credit-history";
import { recordCreditDebt, recordCreditEntry } from "./credit-history";
import { activeSharingPeriod, type SharingPeriod } from "./sharing-types";
import type { CreditExchangeReceipt } from "./credit-exchange";
import {
  BLACKJACK_MOVES, BLACKJACK_NATURAL_RETURN, BLACKJACK_WIN_RETURN, blackjackHandIndex, blackjackOptions,
  blackjackResult, blackjackTotalStake, completeBlackjackDealer, dealBlackjack, dealBlackjackTable, playBlackjack,
  resolveBlackjack, shuffleBlackjackDeck, type BlackjackCard, type BlackjackCommand, type BlackjackMove,
  type BlackjackPlayer, type BlackjackResult, type BlackjackRound, type BlackjackView,
} from "./blackjack";
import {
  activeBlackjackRoom, BLACKJACK_ROOM_CAPACITY, BLACKJACK_ROOM_TURN_MS, currentBlackjackSeat,
  type BlackjackRoom, type BlackjackRoomCommand, type BlackjackRoomView, type BlackjackSeat,
} from "./blackjack-room";
import {
  applyMysteryCommand, isMysteryBot, mysteryRoomPotCents, mysteryView, removeMysteryMember, tickMysteryRooms,
  type MysteryCommand, type MysteryDraw, type MysteryFunds, type MysteryRoom, type MysteryRoomView, type MysteryView,
} from "./mystery-box";
import {
  applyCityCommand, CITY_MAX_STAKE, cityRandom, cityRoomFor, cityView, closeCityRooms, removeCityMember, tickCityRoom, tickWageredCityRooms,
  type CityCommand, type CityFunds, type CityIdentity, type CityState, type CityView,
} from "./nhip-pho";
import {
  applyLudoCommand, LUDO_BOT_PAYOUT_PERCENT, LUDO_MAX_STAKE, ludoRandom, ludoRoomFor, ludoRoomPotCents,
  ludoView, removeLudoMember, tickLudoRoom, tickLudoRooms,
  type LudoCommand, type LudoFunds, type LudoIdentity, type LudoRoom, type LudoView,
} from "./co-ca-ngua";
import type { StoredGameChatMessage } from "./game-chat";
import { waitingRoomExpired } from "./game-room-timeout";
import { OffGameError, splitOffGamePot, type OffGameCommand, type OffGameRoom } from "./off-game";
import {
  buildDailyQuestsView, DAILY_QUEST_MAX_CENTS, DailyQuestError,
  ensureDailyQuestBucket, recordDailyQuestMetric,
  type DailyQuestClaimReceipt, type DailyQuestCommand, type DailyQuestGame,
  type DailyQuestsView, type StoredDailyQuestState,
} from "./daily-quests";
import { awardDailyQuestEventPoint, dailyQuestEventView } from "./daily-quest-event";
import {
  PLINKO_MAX_BALLS, PLINKO_RECENT_LIMIT, PLINKO_REFUND_EVERY, PLINKO_REFUND_PERCENT, PLINKO_RISKS, PLINKO_ROWS,
  plinkoBallPayoutCents, plinkoMaxMultiplier, resolvePlinkoBatch,
  type PlinkoCommand, type PlinkoDropBatch, type PlinkoRecentItem,
  type PlinkoRisk, type PlinkoRows,
} from "./plinko";
import {
  applyTienLenCommand, removeTienLenMember, TIEN_LEN_MAX_STAKE, tickTienLenRoom, tickTienLenRooms,
  tienLenRandom, tienLenRoomFor, tienLenView,
  type TienLenCommand, type TienLenFunds, type TienLenIdentity, type TienLenRoom, type TienLenView,
} from "./tien-len";
import { displayedGameTitle, gameTitleCollection, gameTitles, newGameTitleProgress, recordGameTitleMatch, type GameTitleId, type GameTitleProgress } from "./game-titles";
import {
  BACCARAT_BET_MS, BACCARAT_CUT_CARD, BACCARAT_CYCLE_MS, BACCARAT_REVEAL_MS, BACCARAT_SHOE_SIZE,
  baccaratMaxGrossReturnCents, baccaratSameBets, baccaratTotalStake, baccaratZoneSummary,
  dealBaccaratHand, resolveBaccaratBets, shuffleBaccaratShoe,
  type BaccaratBets, type BaccaratCommand, type BaccaratLiveCommand, type BaccaratLiveResult,
  type BaccaratLiveTable, type BaccaratRoadEntry, type BaccaratRoundResult, type BaccaratSeatBet,
  type BaccaratSettledBet, type BaccaratShoeState, type BaccaratSide, type BaccaratZoneSummary,
} from "./baccarat";

export const WHEEL_FACTORS = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6] as const;
export type WheelFactor = typeof WHEEL_FACTORS[number];
export const COIN_SIDES = ["one", "two"] as const;
export type CoinSide = typeof COIN_SIDES[number];
export const COIN_WIN_PAYOUT_CENTS = 190;
export type Mark = "X" | "O";
export type XoSize = 3 | 20;
export const XO_BOARD_SIZE = 20;
export const GAME_RULES_VERSION = "7";
export const WHEEL_REFUND_EVERY = 10;
export const WHEEL_REFUND_PERCENT = 19;

const startingBalance = 1_000_000;
const creditCents = 100;
export const CREDIT_LOAN_LIMIT_CENTS = 1_000_000 * creditCents;
export const CREDIT_LOAN_INTEREST_PERCENT = 20;
export const HAMMER_PRICE_CENTS = 1_500 * creditCents;
export const SHIELD_DURATION_MS = 86_400_000;
const hammerMaxPercent = 50;
const winnerCentsPerCredit = 195;
const coinWinCentsPerCredit = COIN_WIN_PAYOUT_CENTS - creditCents;
const maxBalance = Number.MAX_SAFE_INTEGER;
const blackjackWinCents = BLACKJACK_WIN_RETURN * creditCents;
const blackjackNaturalCents = BLACKJACK_NATURAL_RETURN * creditCents;
const maxBlackjackWager = Math.floor(maxBalance / blackjackNaturalCents);
const recentCount = 5;
const gameResultHistoryLimit = 10;
const requestIdFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const creditNumber = new Intl.NumberFormat("vi-VN");
const rankNames = new Intl.Collator("vi-VN", { numeric: true });

type WheelProgress = { spins: number; netCredits: number };
const emptyWheelProgress: WheelProgress = { spins: 0, netCredits: 0 };
type PlinkoRefundProgress = { manualDrops: number; netCents: string };
type Wallet = {
  balanceCents: number;
  version: number;
  loanDebtCents?: string;
  creditShieldExpiresAt?: number;
  hammersPurchased?: number;
  spins: WheelSpin[];
  flips?: CoinFlip[];
  plinko?: PlinkoRecentItem[];
  plinkoRefund?: PlinkoRefundProgress;
  baccarat?: BaccaratRoundResult[];
  blackjack?: {
    active?: BlackjackRound;
    recent: (BlackjackResult & { moves: BlackjackMove[] })[];
  };
  wheelProgress?: WheelProgress;
  operatorGrants?: CreditAdjustmentReceipt[];
};
export type CreditAdjustmentMode = "add" | "subtract" | "set";
export type CreditAdjustmentReceipt = {
  operationId: string;
  amountCents: number;
  beforeCents: number;
  afterCents: number;
  appliedAt: number;
  actorId?: string;
  mode?: CreditAdjustmentMode;
};
export type CreditAdjustmentCommand = {
  operationId: string;
  memberId: string;
  mode: CreditAdjustmentMode;
  amountCents: number;
  walletVersion: number;
};
export type CreditRecipient = { memberId: string; name: string; balanceCents: number; walletVersion: number; identifier?: string; partnerName?: string };
export type CreditAdjustmentResult = { memberId: string; name: string; balanceCents: number; walletVersion: number; receipt: CreditAdjustmentReceipt };
export type CreditLoanRequest = { id: string; requestedBy: string; amountCents: number; interestCents?: number };
export type CreditLoanCommand = { operationId: string; interestCents?: number } & (
  | { kind: "borrow" | "repay"; amountCents: number; walletVersion: number }
  | { kind: "approve" | "decline" | "cancel"; requestId: string }
);
type CreditLoanOperation = { memberId: string; command: CreditLoanCommand; requestedCupidLoan: boolean };
export type CreditItemCommand = { operationId: string; walletVersion: number } & (
  | { kind: "shield"; quotedCostCents: number }
  | { kind: "hammer"; targetMemberId: string }
);
export type LobbyHammerDraw = { day: string; actorId: string; targetId: string; initial: string };
type LobbyHammerResult = { day: string; notice?: { targetId: string; initial: string; takenCents: number } };
type CreditItemPurchase = { at: number; costCents: number };
type HammerPurchase = { kind: "hammer"; takenCents: number; repaidCents: number };
type DisplayedCreditItemResult = CreditItemPurchase & (
  | { kind: "shield"; expiresAt: number }
  | (HammerPurchase & { outcome: "empty" | "hit"; percent: number })
);
export type CreditItemResult = DisplayedCreditItemResult | (CreditItemPurchase & HammerPurchase & { outcome: "blocked" });
export type CreditItemReceipt = DisplayedCreditItemResult & { id: string; targetName?: string };
export type CreditItemsView = {
  revision: number;
  serverNow: number;
  walletVersion: number;
  balanceCents: string;
  sharedWallet: boolean;
  shieldExpiresAt?: number;
  shieldCostCents: number;
  hammersPurchased: number;
  targets: { memberId: string; name: string }[];
};
const defaultWallet: Wallet = { balanceCents: startingBalance, version: 0, spins: [] };

export type WheelSpin = {
  id: string;
  at: number;
  stake: number;
  factor: WheelFactor;
  netCents: number;
  balanceCents: number;
  auto?: true;
  refundCents?: number;
  loanRepaymentCents?: number;
  walletChangeCents?: number;
};

export type CoinFlip = {
  id: string;
  at: number;
  stake: number;
  pick: CoinSide;
  side: CoinSide;
  netCents: number;
  balanceCents: number;
  loanRepaymentCents?: number;
  walletChangeCents?: number;
};
export type CoinFlipCommand = { kind: "flip"; id: string; stake: number; pick: CoinSide; walletVersion: number };

export type XoRoom = {
  id: string;
  size?: XoSize;
  hostId: string;
  guestId?: string;
  stake: number;
  moves: number[];
  status: "waiting" | "playing" | "won" | "draw" | "cancelled";
  winnerId?: string;
  winnerLoanRepaymentCents?: number;
  finishReason?: "surrender" | "unavailable" | "expired";
  updatedAt: number;
};

type StoredMysterySettlement = {
  startChanges: Record<string, number>;
  settled?: {
    winnerId?: string;
    potCents: number;
    stakeCents: number;
    winnerNetCents?: number;
    winnerLoanRepaymentCents?: number;
    refunded?: boolean;
    walletChanges: Record<string, number>;
  };
};

export type MysterySettlementView = {
  stakeCents: number;
  potCents: number;
  payoutCents: number;
  netCents: number;
  loanRepaymentCents?: number;
  walletChangeCents: number;
  refunded?: boolean;
};

export type MysteryBoxView = MysteryView & {
  balanceCents: number;
  serverNow: number;
  revision: number;
  cupidPartnerId?: string;
  settlement?: MysterySettlementView;
};

export type CityCreditsView = CityView & {
  balanceCents: number;
  maxStake: number;
  cupidPartnerId?: string;
};

export type LudoCreditsView = LudoView & {
  balanceCents: number;
  maxStake: number;
  cupidPartnerId?: string;
};

export type TienLenCreditsView = TienLenView & {
  balanceCents: number;
  maxStake: number;
  cupidPartnerId?: string;
};

export type BaccaratView = {
  revision: number;
  balanceCents: number;
  walletVersion: number;
  maxStake: number;
  cupidPartnerId?: string;
  shoe: {
    shoeNumber: number;
    remaining: number;
    total: number;
    cutCard: number;
    history: BaccaratRoadEntry[];
  };
  recent: BaccaratRoundResult[];
};

export type BaccaratResponse = BaccaratView & { round: BaccaratRoundResult };

export type BaccaratLiveView = {
  revision: number;
  serverNow: number;
  balanceCents: number;
  maxStake: number;
  cupidPartnerId?: string;
  table: {
    shoeNumber: number;
    remaining: number;
    total: number;
    cutCard: number;
    roundNumber: number;
    phase: "betting" | "revealing";
    phaseStartedAt: number;
    phaseEndsAt: number;
    betDurationMs: number;
    revealDurationMs: number;
    history: BaccaratRoadEntry[];
    publicPool: BaccaratZoneSummary;
    myBets: Required<BaccaratBets>;
    myEscrowedCents: number;
    currentResult?: BaccaratLiveResult;
    lastResult?: BaccaratLiveResult;
    recentWinners: { round: number; name: string; netCents: number; winner: BaccaratSide }[];
  };
  recent: BaccaratRoundResult[];
};

export type OpenXoRoom = Pick<XoRoom, "id" | "hostId" | "stake"> & { size: XoSize };
export type GamesState = {
  wallets: Record<string, Wallet>;
  rooms: XoRoom[];
  offGameRooms?: OffGameRoom[];
  blackjackRooms?: BlackjackRoom[];
  mysteryRooms?: MysteryRoom[];
  partyRooms?: PartyRoom[];
  chessRooms?: ChessRoom[];
  ludoRooms?: LudoRoom[];
  tienLenRooms?: TienLenRoom[];
  chat?: StoredGameChatMessage[];
  chatLastMessageAt?: number;
  dailyQuests?: Record<string, StoredDailyQuestState>;
  lobbyHammer?: LobbyHammerResult;
  gameTitles?: Record<string, GameTitleProgress>;
  gameTitleHistoryRecovered?: true;
  baccaratShoe?: BaccaratShoeState;
  baccaratTable?: BaccaratLiveTable;
  mysterySettlements?: Record<string, StoredMysterySettlement>;
  creditHistorySince?: number;
  creditDebtHistorySince?: number;
  debtClearReceipt?: { operation?: string; at: number; borrowers: number; clearedCents: string };
  exchangeReceipts?: CreditExchangeReceipt[];
  loanOperations?: CreditLoanOperation[];
};
export type GamesView = {
  revision: number;
  wallet: Pick<Wallet, "balanceCents" | "version"> & { maxWheelStake: number; maxCoinflipStake: number };
  openRooms: OpenXoRoom[];
  ownRooms: XoRoom[];
  spins: WheelSpin[];
  flips: CoinFlip[];
  blackjack: BlackjackView;
  blackjackRooms: BlackjackRoomView;
  cupidPartnerId?: string;
  wheelProgress: { spins: number; pendingRefundCents: number };
};
export type GamesResponse = GamesView & { spin?: WheelSpin; flip?: CoinFlip };
export type CreditsRanking = {
  revision: number;
  rows: { memberId: string; name: string; balanceCents: number; rank: number; title?: GameTitleId }[];
  titles?: ReturnType<typeof gameTitleCollection>;
};

export type GameCommand =
  | { kind: "create"; id: string; stake: number; walletVersion: number }
  | { kind: "join"; id: string; stake: number; walletVersion: number }
  | { kind: "spin"; id: string; stake: number; walletVersion: number }
  | { kind: "autoSpin"; id: string; stake: number; walletVersion: number }
  | { kind: "move"; id: string; cell: number; turn: number }
  | { kind: "cancel" | "surrender"; id: string };

export type GamesCommand = GameCommand | CoinFlipCommand | BlackjackCommand | BlackjackRoomCommand;

export class GameRuleError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function integerBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function parseCreditAdjustment(data: Record<string, unknown>): CreditAdjustmentCommand {
  const { operationId, memberId, mode, amountCents, walletVersion } = data;
  if (typeof operationId !== "string" || !requestIdFormat.test(operationId) || typeof memberId !== "string" || !memberId || memberId.length > 120)
    throw new GameRuleError("Tài khoản hoặc mã điều chỉnh hạt dẻ không hợp lệ");
  if (mode !== "add" && mode !== "subtract" && mode !== "set")
    throw new GameRuleError("Chọn thao tác điều chỉnh");
  if (!integerBetween(amountCents, mode === "set" ? 0 : 1, maxBalance))
    throw new GameRuleError(mode === "set" ? "Nhập số hạt dẻ từ 0 trở lên" : "Nhập số hạt dẻ lớn hơn 0");
  if (!integerBetween(walletVersion, 0, maxBalance)) throw new GameRuleError("Phiên bản số dư không hợp lệ");
  return { operationId, memberId, mode, amountCents, walletVersion };
}

export function parseCreditLoanCommand(input: unknown): CreditLoanCommand {
  const invalid = () => new GameRuleError("Thao tác vay hoặc trả nợ không hợp lệ");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const { operationId, kind, amountCents, walletVersion, requestId, interestCents } = input as Record<string, unknown>;
  if (typeof operationId !== "string" || !requestIdFormat.test(operationId)) throw invalid();
  if (interestCents !== undefined && !integerBetween(interestCents, 0, maxBalance)) throw invalid();
  if (kind === "borrow" || kind === "repay") {
    if (!integerBetween(amountCents, 1, maxBalance)) throw new GameRuleError("Nhập số hạt dẻ hợp lệ lớn hơn 0");
    if (!integerBetween(walletVersion, 0, maxBalance)) throw invalid();
    return { operationId, kind, amountCents, walletVersion, interestCents };
  }
  if ((kind === "approve" || kind === "decline" || kind === "cancel") &&
      typeof requestId === "string" && requestIdFormat.test(requestId))
    return { operationId, kind, requestId, interestCents };
  throw invalid();
}

export function parseCreditItemCommand(input: unknown): CreditItemCommand {
  const invalid = () => new GameRuleError("Thao tác mua vật phẩm không hợp lệ");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const { operationId, kind, walletVersion, quotedCostCents, targetMemberId } = input as Record<string, unknown>;
  if (typeof operationId !== "string" || !requestIdFormat.test(operationId) || !integerBetween(walletVersion, 0, maxBalance))
    throw invalid();
  if (kind === "shield" && integerBetween(quotedCostCents, 0, maxBalance))
    return { operationId, kind, walletVersion, quotedCostCents };
  if (kind === "hammer" && typeof targetMemberId === "string" && targetMemberId.length > 0 && targetMemberId.length <= 120)
    return { operationId, kind, walletVersion, targetMemberId };
  throw invalid();
}

export function parseGameCommand(body: unknown): GamesCommand {
  const invalid = () => new GameRuleError("Thao tác trò chơi không hợp lệ");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid();
  const { kind, id, stake, walletVersion, cell, turn, pick, move, round, next } = body as Record<string, unknown>;
  if (typeof id !== "string" || !requestIdFormat.test(id)) throw invalid();
  if (kind === "blackjackStart") {
    if (!integerBetween(stake, 1, maxBlackjackWager)) throw new GameRuleError("Mức cược phải là số nguyên dương");
    if (!integerBetween(walletVersion, 0, maxBalance)) throw invalid();
    return { kind, id, stake, walletVersion };
  }
  if (kind === "blackjackMove") {
    if (!integerBetween(turn, 0, 52) || !integerBetween(walletVersion, 0, maxBalance) ||
        !BLACKJACK_MOVES.some(option => option === move)) throw invalid();
    return { kind, id, turn, move: move as BlackjackMove, walletVersion };
  }
  if (kind === "blackjackRoomCreate" || kind === "blackjackRoomJoin") return { kind, id };
  if (kind === "blackjackRoomBet") {
    if (!integerBetween(stake, 0, maxBlackjackWager)) throw new GameRuleError("Mức cược phải là số nguyên không âm");
    if (!integerBetween(walletVersion, 0, maxBalance) || next !== undefined && next !== true) throw invalid();
    if (!integerBetween(round, 1, maxBalance)) throw invalid();
    return { kind, id, round, stake, walletVersion, ...(next ? { next: true as const } : {}) };
  }
  if (kind === "blackjackRoomStart" || kind === "blackjackRoomLeave" || kind === "blackjackRoomNext" || kind === "blackjackRoomMove") {
    if (!integerBetween(round, 1, maxBalance)) throw invalid();
    if (kind !== "blackjackRoomMove") return { kind, id, round };
    if (!integerBetween(turn, 0, maxBalance) || !integerBetween(walletVersion, 0, maxBalance) ||
        !BLACKJACK_MOVES.some(option => option === move)) throw invalid();
    return { kind, id, round, turn, move: move as BlackjackMove, walletVersion };
  }
  if (kind === "create" || kind === "join" || kind === "spin" || kind === "autoSpin" || kind === "flip") {
    if (!integerBetween(stake, 1, Math.floor(maxBalance / (5 * creditCents))))
      throw new GameRuleError("Mức cược phải là số nguyên dương");
    if (!integerBetween(walletVersion, 0, maxBalance)) throw invalid();
    if (kind === "flip") {
      if (pick !== "one" && pick !== "two") throw new GameRuleError("Chọn một mặt đồng xu");
      return { kind, id, stake, walletVersion, pick };
    }
    return { kind, id, stake, walletVersion };
  }
  const lastCell = XO_BOARD_SIZE ** 2 - 1;
  if (kind === "move" && integerBetween(cell, 0, lastCell) && integerBetween(turn, 0, lastCell))
    return { kind, id, cell, turn };
  if (kind === "cancel" || kind === "surrender") return { kind, id };
  throw invalid();
}

export function markOnTurn(turn: number): Mark {
  return turn % 2 === 0 ? "X" : "O";
}

export function xoSize(room: XoRoom) {
  return room.size ?? 3;
}

export function xoWinLength(size: XoSize) {
  return size === XO_BOARD_SIZE ? 5 : 3;
}

export function xoBoard(moves: readonly number[], size: XoSize): (Mark | null)[] {
  const board: (Mark | null)[] = Array.from({ length: size * size }, () => null);
  moves.forEach((cell, turn) => { board[cell] = markOnTurn(turn); });
  return board;
}

const winDirections = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;

export function xoWinningLine(board: readonly (Mark | null)[], size: XoSize, lastMove?: number) {
  if (lastMove === undefined || !board[lastMove]) return;
  const mark = board[lastMove];
  const row = Math.floor(lastMove / size);
  const column = lastMove % size;

  for (const [rowStep, columnStep] of winDirections) {
    const line = [lastMove];
    for (const direction of [-1, 1]) {
      const dy = rowStep * direction;
      const dx = columnStep * direction;
      let y = row + dy;
      let x = column + dx;
      while (y >= 0 && y < size && x >= 0 && x < size && board[y * size + x] === mark) {
        if (direction < 0) line.unshift(y * size + x);
        else line.push(y * size + x);
        y += dy;
        x += dx;
      }
    }
    if (line.length >= xoWinLength(size)) return line;
  }
}

export function isLiveRoom(room: XoRoom) {
  return room.status === "waiting" || room.status === "playing";
}

function isPlayer(room: XoRoom, memberId: string) {
  return room.hostId === memberId || room.guestId === memberId;
}

function walletFor(games: GamesState | undefined, memberId: string): Wallet {
  const wallets = games?.wallets;
  return wallets && Object.hasOwn(wallets, memberId) ? wallets[memberId] : defaultWallet;
}

export function creditWalletBalance(club: Club, memberId: string) {
  return walletFor(club.games, memberId).balanceCents;
}

const two = BigInt(2);
const zero = BigInt(0);
const maxCreditBalance = BigInt(maxBalance);
function creditPair(club: Club, memberId: string) {
  for (const group of club.sharing?.groups ?? []) {
    const period = group.kind === "cupid" ? activeSharingPeriod(group) : undefined;
    if (!period || period.asset !== "credits" || period.memberIds.length !== 2 || !period.memberIds.includes(memberId)) continue;
    const partnerId = period.memberIds.find(id => id !== memberId);
    if (partnerId) return { period, partnerId };
  }
}

export function cupidCreditPartnerId(club: Club, memberId: string) {
  return creditPair(club, memberId)?.partnerId;
}

function personalLoanDebt(games: GamesState | undefined, memberId: string) {
  return BigInt(walletFor(games, memberId).loanDebtCents ?? "0");
}

function sharedLoanDebt(period?: SharingPeriod) {
  return BigInt(period?.loanDebtCents ?? "0");
}

function recordDebtBalance(games: GamesState, memberId: string, at: number, kind: StoredCreditDebtKind, period?: SharingPeriod, repaidCents = 0) {
  const debtCents = (personalLoanDebt(games, memberId) + sharedLoanDebt(period)).toString();
  recordCreditDebt(games, memberId, { at, kind, debtCents, repaidCents });
}

export function creditLoanStatus(club: Club, memberId: string) {
  const pair = creditPair(club, memberId);
  const debt = personalLoanDebt(club.games, memberId) + sharedLoanDebt(pair?.period);
  const partnerHasDebt = pair !== undefined && personalLoanDebt(club.games, pair.partnerId) > zero;
  return { debtCents: debt.toString(), exchangeBlocked: debt > zero || partnerHasDebt };
}

function sharedWalletBalance(club: Club, memberId: string, pair: ReturnType<typeof creditPair>) {
  const balance = BigInt(creditWalletBalance(club, memberId));
  return pair ? balance + BigInt(creditWalletBalance(club, pair.partnerId)) + BigInt(pair.period.creditRemainder ?? 0) : balance;
}

export function creditLoanView(club: Club, memberId: string, revision: number) {
  const wallet = walletFor(club.games, memberId);
  const pair = creditPair(club, memberId);
  const personal = personalLoanDebt(club.games, memberId);
  const shared = sharedLoanDebt(pair?.period);
  const totalDebt = personal + shared;
  const balance = sharedWalletBalance(club, memberId, pair);
  const affordable = balance < totalDebt ? balance : totalDebt;
  return {
    revision, balanceCents: balance.toString(), walletVersion: wallet.version,
    debtCents: totalDebt.toString(), personalDebtCents: personal.toString(), sharedDebtCents: shared.toString(),
    repayableCents: Number(affordable < maxCreditBalance ? affordable : maxCreditBalance),
    partnerId: pair?.partnerId, request: pair?.period.loanRequest,
  };
}

export type CreditLoanView = ReturnType<typeof creditLoanView>;

export function mergeCupidCredits(club: Club, period: SharingPeriod, at: number) {
  const games: GamesState = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const [one, other] = period.memberIds;
  if (!one || !other) return;
  settleBlackjack(club, one, at, true);
  settleBlackjack(club, other, at, true);
  settleBlackjackRoomsBeforeWalletChange(club, one, at);
  settleBlackjackRoomsBeforeWalletChange(club, other, at);
  const total = BigInt(walletFor(games, one).balanceCents) + BigInt(walletFor(games, other).balanceCents);
  const mysteryReserved = reservedMysteryCredits(games, one) > zero || reservedMysteryCredits(games, other) > zero;
  const cityReserved = reservedCityCredits(club.cityGame, one) > zero || reservedCityCredits(club.cityGame, other) > zero;
  const ludoReserved = reservedLudoCredits(games, one) > zero || reservedLudoCredits(games, other) > zero;
  const tienLenReserved = reservedTienLenCredits(games, one) > zero || reservedTienLenCredits(games, other) > zero;
  const baccaratReserved = reservedBaccaratCredits(games, one) > zero || reservedBaccaratCredits(games, other) > zero;
  if (mysteryReserved || cityReserved || ludoReserved || tienLenReserved || baccaratReserved) {
    const oneReserve = reservedCredits(club, one), otherReserve = reservedCredits(club, other);
    if (total > (maxCreditBalance - (oneReserve > otherReserve ? oneReserve : otherReserve)) * two)
      throw new GameRuleError(mysteryReserved
        ? "Hãy hoàn tất phòng Russian Roulette trước khi gộp hai ví hạt dẻ"
        : ludoReserved
          ? "Hãy hoàn tất bàn Cờ Cá Ngựa trước khi gộp hai ví hạt dẻ"
          : tienLenReserved
            ? "Hãy hoàn tất bàn Tiến Lên Miền Nam trước khi gộp hai ví hạt dẻ"
            : baccaratReserved
              ? "Hãy hoàn tất ván Baccarat VIP đang cược trước khi gộp hai ví hạt dẻ"
              : "Hãy hoàn tất bàn Phố Mèo Tỷ Phú trước khi gộp hai ví hạt dẻ", 409);
  }
  const equal = Number(total / two);
  period.creditRemainder = Number(total % two) || undefined;
  const shieldExpiresAt = Math.max(walletFor(games, one).creditShieldExpiresAt ?? 0, walletFor(games, other).creditShieldExpiresAt ?? 0);
  if (shieldExpiresAt > at) period.creditShieldExpiresAt = shieldExpiresAt;
  for (const memberId of [one, other]) {
    const difference = equal - walletFor(games, memberId).balanceCents;
    const wallet = saveWalletBalance(games, memberId, equal);
    delete wallet.creditShieldExpiresAt;
    recordCreditEntry(games, { memberId, at, balanceCents: equal, changeCents: difference, kind: "cupid", label: "Gộp ví Cupid" });
  }
}

export function separateCupidCredits(club: Club, period: SharingPeriod, at: number) {
  const games = club.games;
  const [one, other] = period.memberIds;
  if (!games || !one || !other) return;
  settleBlackjack(club, one, at, true);
  settleBlackjack(club, other, at, true);
  settleBlackjackRoomsBeforeWalletChange(club, one, at);
  settleBlackjackRoomsBeforeWalletChange(club, other, at);
  const balance = walletFor(games, one).balanceCents;
  period.endingCreditBalance = balance;
  const remainder = period.creditRemainder ?? 0;
  if (remainder) {
    saveWalletBalance(games, one, balance + remainder);
    recordCreditEntry(games, { memberId: one, at, balanceCents: balance + remainder, changeCents: remainder,
      kind: "cupid", label: "Phần lẻ khi kết thúc Cupid" });
  }
  for (const memberId of period.memberIds) {
    const wallet = saveWalletBalance(games, memberId, walletFor(games, memberId).balanceCents);
    if ((period.creditShieldExpiresAt ?? 0) > at) wallet.creditShieldExpiresAt = period.creditShieldExpiresAt;
  }
  delete period.creditShieldExpiresAt;
  delete period.creditRemainder;
  const unpaid = sharedLoanDebt(period);
  if (unpaid > zero) {
    const secondShare = unpaid / two;
    walletFor(games, one).loanDebtCents = (personalLoanDebt(games, one) + unpaid - secondShare).toString();
    if (secondShare > zero)
      walletFor(games, other).loanDebtCents = (personalLoanDebt(games, other) + secondShare).toString();
    for (const memberId of period.memberIds) recordDebtBalance(games, memberId, at, "cupidSplit");
  }
  delete period.loanDebtCents;
  delete period.loanRequest;
}

export function initializeCreditHistory(club: Club, now: number) {
  const games: GamesState = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  if (games.creditHistorySince !== undefined) return false;
  const members = new Set(club.members.filter(member => member.userId).map(member => member.id));
  const entries: PendingCreditEntry[] = [];
  for (const [memberId, wallet] of Object.entries(games.wallets)) {
    if (!members.has(memberId)) continue;
    for (const spin of wallet.spins) {
      const refund = spin.refundCents ?? 0;
      entries.push({ memberId, at: spin.at, kind: "wheel", label: `Vòng quay ×${spin.factor}`, changeCents: spin.netCents,
        balanceCents: spin.balanceCents - refund });
      if (refund) entries.push({ memberId, at: spin.at, kind: "refund", label: "Hoàn cược vòng quay",
        changeCents: refund, balanceCents: spin.balanceCents });
    }
    for (const flip of wallet.flips ?? []) entries.push({ memberId, at: flip.at, kind: "coinflip",
      label: flip.netCents > 0 ? "Coinflip · Đoán đúng" : "Coinflip · Đoán sai", changeCents: flip.netCents, balanceCents: flip.balanceCents });
    for (const grant of wallet.operatorGrants ?? []) entries.push({ memberId, at: grant.appliedAt, kind: "adjustment",
      label: "Điều chỉnh credits", changeCents: grant.afterCents - grant.beforeCents, balanceCents: grant.afterCents });
  }
  for (const room of games.rooms) {
    if (room.status !== "won" || !room.winnerId) continue;
    for (const memberId of [room.hostId, room.guestId]) {
      if (!memberId || !members.has(memberId)) continue;
      const won = memberId === room.winnerId;
      entries.push({ memberId, at: room.updatedAt, kind: "xo", label: won ? "XO · Thắng ván" : "XO · Thua ván",
        changeCents: won ? xoPrizeCents(room.stake) - room.stake * creditCents : -room.stake * creditCents, balanceCents: null });
    }
  }
  for (const entry of entries.sort((one, two) => one.at - two.at)) recordCreditEntry(games, entry);
  games.creditHistorySince = now;
  return true;
}

export function formatCredits(cents: number | bigint) {
  const amount = cents < 0 ? -cents : cents;
  const wholeCredits = BigInt(creditCents);
  const remainder = typeof amount === "bigint" ? Number(amount % wholeCredits) : amount % creditCents;
  const whole = creditNumber.format(typeof amount === "bigint" ? amount / wholeCredits : (amount - remainder) / creditCents);
  const fraction = remainder ? "," + String(remainder).padStart(2, "0").replace(/0$/, "") : "";
  return (cents < 0 ? "−" : "") + whole + fraction;
}

export function parseCreditAmount(text: string) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return;
  const cents = Number(match[1]) * creditCents + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function creditLoanInterestCents(principalCents: number) {
  return Number((BigInt(principalCents) * BigInt(CREDIT_LOAN_INTEREST_PERCENT) + BigInt(50)) / BigInt(100));
}

export function creditsRanking(club: Club, revision: number, memberId?: string): CreditsRanking {
  const sorted = club.members
    .filter(member => canReceiveCredits(club, member))
    .map(({ id, name }) => ({ memberId: id, name, balanceCents: walletFor(club.games, id).balanceCents }))
    .sort((a, b) => b.balanceCents - a.balanceCents || rankNames.compare(a.name, b.name) || a.memberId.localeCompare(b.memberId));
  let rank = 0;
  const rows = sorted.map((row, index) => {
    if (sorted[index - 1]?.balanceCents !== row.balanceCents) rank = index + 1;
    const title = displayedGameTitle(club.games?.gameTitles?.[row.memberId]);
    return { ...row, rank, ...(title ? { title } : {}) };
  });
  return { revision, rows, ...(memberId ? { titles: gameTitleCollection(club.games?.gameTitles?.[memberId]) } : {}) };
}

export function equipGameTitle(club: Club, memberId: string, title: unknown) {
  const progress = club.games?.gameTitles?.[memberId];
  if (title === "auto") {
    if (progress) delete progress.equipped;
    return;
  }
  if (title === null) {
    const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
    const titles = games.gameTitles ??= Object.create(null) as Record<string, GameTitleProgress>;
    const memberProgress = titles[memberId] ??= newGameTitleProgress();
    memberProgress.equipped = null;
    return;
  }
  const selected = gameTitles.find(item => item.id === title);
  if (!selected || !progress || !selected.unlocked(progress)) throw new GameRuleError("Bạn chưa mở khóa danh hiệu này", 403);
  progress.equipped = selected.id;
}

function trackGameTitleMatch(club: Club, players: readonly string[], game: "xo" | "tien-len", winnerId?: string, close = false) {
  const titles = club.games!.gameTitles ??= Object.create(null) as Record<string, GameTitleProgress>;
  for (const id of players) {
    const progress = titles[id] ??= newGameTitleProgress();
    recordGameTitleMatch(progress, game, id === winnerId, close);
  }
}

function canReceiveCredits(club: Club, member: Club["members"][number]) {
  return member.active && !!member.userId && !(club.testAccountsDisabled && member.userId === "native:test-member");
}

export function creditRecipients(club: Club): CreditRecipient[] {
  const members = club.members.filter(member => canReceiveCredits(club, member));
  const names = new Map<string, number>();
  const keyFor = (name: string) => name.normalize("NFC").trim().toLocaleLowerCase("vi-VN");
  for (const member of members) {
    const key = keyFor(member.name);
    names.set(key, (names.get(key) ?? 0) + 1);
  }
  return members.map(member => {
    const wallet = walletFor(club.games, member.id);
    const partnerId = cupidCreditPartnerId(club, member.id);
    const partnerName = partnerId ? club.members.find(item => item.id === partnerId)?.name : undefined;
    return {
      memberId: member.id, name: member.name, balanceCents: wallet.balanceCents, walletVersion: wallet.version,
      ...(partnerName ? { partnerName } : {}),
      ...((names.get(keyFor(member.name)) ?? 0) > 1 ? { identifier: member.studentId || member.loginName || member.id } : {}),
    };
  }).sort((a, b) => rankNames.compare(a.name, b.name) || a.memberId.localeCompare(b.memberId));
}

export function adjustGameCredits(club: Club, command: CreditAdjustmentCommand, actorId: string, at: number) {
  const { memberId, operationId, mode, amountCents, walletVersion } = command;
  const member = club.members.find(item => item.id === memberId);
  if (!member) throw new GameRuleError("Không tìm thấy tài khoản nhận hạt dẻ", 404);
  const games: GamesState = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const wallet = walletFor(games, memberId);
  for (const [owner, otherWallet] of Object.entries(games.wallets)) {
    const receipt = otherWallet.operatorGrants?.find(item => item.operationId === operationId);
    if (!receipt) continue;
    if (owner !== memberId || receipt.amountCents !== amountCents || receipt.actorId !== actorId || (receipt.mode ?? "add") !== mode)
      throw new GameRuleError("Mã điều chỉnh hạt dẻ đã được sử dụng", 409);
    const result: CreditAdjustmentResult = { memberId, name: member.name, balanceCents: wallet.balanceCents, walletVersion: wallet.version, receipt };
    return { changed: false, result };
  }
  if (!canReceiveCredits(club, member)) throw new GameRuleError("Tài khoản nhận hạt dẻ đang tạm nghỉ hoặc chưa đăng ký", 409);
  if (wallet.version !== walletVersion) throw new GameRuleError("Số dư vừa thay đổi. Kiểm tra lại số dư hiện tại", 409);
  const changeCents = mode === "set" ? amountCents - wallet.balanceCents : mode === "add" ? amountCents : -amountCents;
  if (mode === "subtract" && amountCents > wallet.balanceCents)
    throw new GameRuleError("Số hạt dẻ muốn trừ lớn hơn số dư hiện tại");
  const multiplier = mode === "set" && creditPair(club, memberId) ? 2 : 1;
  if (changeCents > 0 && BigInt(changeCents) * BigInt(multiplier) > creditHeadroom(club, memberId))
    throw new GameRuleError("Số dư sẽ vượt giới hạn tính toán", 409);
  const movements: CreditMovement[] = [{ kind: "adjustment", label: "Điều chỉnh credits", changeCents }];
  const next = mode === "add" ? updateCreditIncome(club, memberId, at, movements, changeCents).wallet
    : updateBalance(club, memberId, at, movements, multiplier);
  const receipt: CreditAdjustmentReceipt = {
    operationId, mode, amountCents, beforeCents: wallet.balanceCents, afterCents: next.balanceCents, appliedAt: at, actorId,
  };
  next.operatorGrants = [...(next.operatorGrants ?? []), receipt];
  const result: CreditAdjustmentResult = { memberId, name: member.name, balanceCents: next.balanceCents, walletVersion: next.version, receipt };
  return { changed: true, result };
}

function saveWalletBalance(games: GamesState, memberId: string, balanceCents: number) {
  const old = walletFor(games, memberId);
  const wallet = { ...old, balanceCents, version: old.version + 1 };
  games.wallets[memberId] = wallet;
  return wallet;
}

export function restoreStartingCreditBalances(club: Club, at: number) {
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const members = club.members.filter(member => member.role === "member");
  for (const { id } of members) {
    const before = walletFor(games, id).balanceCents;
    const pair = creditPair(club, id);
    if (pair) delete pair.period.creditRemainder;
    saveWalletBalance(games, id, startingBalance);
    if (before !== startingBalance) {
      recordCreditEntry(games, { kind: "adjustment", label: "Đặt lại số dư credits", at, memberId: id,
        balanceCents: startingBalance, changeCents: startingBalance - before });
    }
  }
  return members.length;
}

function updateBalance(club: Club, memberId: string, at: number, movements: readonly CreditMovement[], multiplier = 1) {
  const games = club.games!;
  const pair = creditPair(club, memberId);
  const other = pair ? walletFor(games, pair.partnerId) : undefined;
  const divisor = pair ? two : BigInt(1);
  let balanceCents = walletFor(games, memberId).balanceCents;
  let partnerBalance = other?.balanceCents ?? 0;
  let total = BigInt(balanceCents) + BigInt(partnerBalance) + BigInt(pair?.period.creditRemainder ?? 0);
  for (const movement of movements) {
    const nextTotal = total + BigInt(movement.changeCents) * BigInt(multiplier);
    if (nextTotal < BigInt(0) || nextTotal > maxCreditBalance * divisor)
      throw new GameRuleError("Số dư hạt dẻ vượt giới hạn tính toán");
    const next = Number(nextTotal / divisor);
    recordCreditEntry(games, { ...movement, at, memberId, balanceCents: next, changeCents: next - balanceCents });
    if (pair) recordCreditEntry(games, { ...movement, label: "Cupid · " + movement.label,
      at, memberId: pair.partnerId, balanceCents: next, changeCents: next - partnerBalance });
    balanceCents = next;
    partnerBalance = next;
    total = nextTotal;
  }
  if (pair) {
    pair.period.creditRemainder = Number(total % two) || undefined;
    saveWalletBalance(games, pair.partnerId, partnerBalance);
  }
  return saveWalletBalance(games, memberId, balanceCents);
}

function applyLoanPayment(games: GamesState, memberId: string, period: SharingPeriod | undefined, amount: bigint,
  at: number, kind: "repayment" | "automatic" | "hammerAutomatic") {
  const shared = sharedLoanDebt(period);
  const jointPayment = amount < shared ? amount : shared;
  if (period && jointPayment > zero) {
    const remaining = shared - jointPayment;
    period.loanDebtCents = remaining ? remaining.toString() : undefined;
  }
  const personalPayment = amount - jointPayment;
  if (personalPayment > zero) {
    const wallet = walletFor(games, memberId);
    const remaining = BigInt(wallet.loanDebtCents ?? "0") - personalPayment;
    wallet.loanDebtCents = remaining ? remaining.toString() : undefined;
  }
  recordDebtBalance(games, memberId, at, kind, period, Number(amount));
  if (period && jointPayment > zero) {
    for (const partnerId of period.memberIds) {
      if (partnerId !== memberId) recordDebtBalance(games, partnerId, at, kind, period, Number(jointPayment));
    }
  }
}

function updateCreditIncome(club: Club, memberId: string, at: number, movements: readonly CreditMovement[], incomeCents: number) {
  const period = creditPair(club, memberId)?.period;
  const debt = personalLoanDebt(club.games, memberId) + sharedLoanDebt(period);
  const halfIncome = BigInt(Math.floor(Math.max(0, incomeCents) / 2));
  const payment = debt < halfIncome ? debt : halfIncome;
  const repaidCents = Number(payment);
  const fromHammer = movements.some(movement => movement.kind === "hammerIncome");
  const wallet = updateBalance(club, memberId, at, repaidCents
    ? [...movements, { kind: fromHammer ? "hammerRepayment" : "loanRepayment", label: "Tự trả nợ credits", changeCents: -repaidCents }]
    : movements);
  if (payment > zero) applyLoanPayment(club.games!, memberId, period, payment, at, fromHammer ? "hammerAutomatic" : "automatic");
  return { wallet, repaidCents };
}

export function spendGameCredits(club: Club, memberId: string, amountCents: number, label: string, at: number) {
  if (!integerBetween(amountCents, 1, creditWalletBalance(club, memberId)))
    throw new GameRuleError("Bạn không đủ hạt dẻ để đổi điểm", 409);
  club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  return updateBalance(club, memberId, at, [{ kind: "exchange", label, changeCents: -amountCents }]);
}

export function awardGameCredits(club: Club, memberId: string, amountCents: number, label: string, at: number) {
  club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  if (!integerBetween(amountCents, 1, maxBalance) || BigInt(amountCents) > creditHeadroom(club, memberId))
    throw new GameRuleError("Số dư sẽ vượt giới hạn tính toán", 409);
  return updateCreditIncome(club, memberId, at, [{ kind: "exchange", label, changeCents: amountCents }], amountCents).wallet;
}

export function clearLegacyInactivity(games: GamesState | undefined) {
  const legacy = games as (GamesState & { inactivityDue?: unknown; inactivityWeek?: unknown }) | undefined;
  if (!legacy || (!Object.hasOwn(legacy, "inactivityDue") && !Object.hasOwn(legacy, "inactivityWeek"))) return false;
  delete legacy.inactivityDue;
  delete legacy.inactivityWeek;
  for (const oldWallet of Object.values(legacy.wallets)) {
    const wallet = oldWallet as Wallet & { creditActivityWeek?: unknown; inactivityCharge?: unknown; gameInactivityCharge?: unknown };
    delete wallet.creditActivityWeek;
    delete wallet.inactivityCharge;
    delete wallet.gameInactivityCharge;
  }
  return true;
}

function liveRoomFor(games: GamesState | undefined, memberId: string) {
  return games?.rooms.find(room => isLiveRoom(room) && isPlayer(room, memberId));
}

function wheelRefundCents(netCredits = 0) {
  return Math.max(0, -netCredits) * (creditCents * WHEEL_REFUND_PERCENT / 100);
}

function plinkoRefundCents(net: string | bigint = zero) {
  const netCents = BigInt(net);
  return netCents < zero
    ? (-netCents * BigInt(PLINKO_REFUND_PERCENT) + BigInt(50)) / BigInt(100)
    : zero;
}

function reservedMysteryCredits(games: GamesState | undefined, memberId: string) {
  if (isMysteryBot(memberId)) return zero;
  let reserve = zero;
  for (const room of games?.mysteryRooms ?? []) {
    const seat = room.status === "playing" && room.seats.find(item => !item.bot && item.memberId === memberId);
    if (seat) {
      const stake = BigInt(room.stake) * BigInt(creditCents);
      reserve += seat.status === "live" ? BigInt(mysteryRoomPotCents(room.stake, room.seats)) : stake;
    }
  }
  return reserve;
}

function reservedCityCredits(cityGame: CityState | undefined, memberId: string) {
  let reserve = zero;
  for (const room of cityGame?.rooms ?? []) {
    if (room.phase.kind === "waiting" || room.phase.kind === "finished" || room.settled || !room.potCents || room.potCents <= 0)
      continue;
    const wagered = room.wageredBy ? room.wageredBy.includes(memberId) : room.players.some(player => player.id === memberId && !player.bot);
    if (!wagered) continue;
    const player = room.players.find(item => item.id === memberId);
    const stake = BigInt(room.stake ?? 0) * BigInt(creditCents);
    reserve += player && !player.out ? BigInt(room.potCents) : stake;
  }
  return reserve;
}

function reservedLudoCredits(games: GamesState | undefined, memberId: string) {
  let reserve = zero;
  for (const room of games?.ludoRooms ?? []) {
    if (room.status !== "playing" || room.settled || room.stake <= 0) continue;
    const potCents = room.potCents ?? ludoRoomPotCents(room.stake, room.players);
    if (potCents <= 0) continue;
    const wagered = room.wageredBy ? room.wageredBy.includes(memberId) : room.players.some(player => player.id === memberId && !player.bot);
    if (!wagered) continue;
    const player = room.players.find(item => item.id === memberId);
    const stake = BigInt(room.stake) * BigInt(creditCents);
    reserve += player && !player.out ? BigInt(potCents) : stake;
  }
  return reserve;
}

function reservedTienLenCredits(games: GamesState | undefined, memberId: string) {
  let reserve = zero;
  for (const room of games?.tienLenRooms ?? []) {
    if (room.status !== "playing" || room.settled || !room.potCents || room.potCents <= 0) continue;
    const wagered = room.wageredBy ? room.wageredBy.includes(memberId) : room.players.some(player => player.id === memberId && !player.bot);
    if (!wagered) continue;
    const player = room.players.find(item => item.id === memberId);
    const stake = BigInt(room.stake) * BigInt(creditCents);
    reserve += player && !player.out ? BigInt(room.potCents) : stake;
  }
  return reserve;
}

function reservedBaccaratCredits(games: GamesState | undefined, memberId: string) {
  const seat = games?.baccaratTable?.bets[memberId];
  return seat ? BigInt(baccaratMaxGrossReturnCents(seat.bets)) : zero;
}

function reservedOffGameCredits(games: GamesState | undefined, memberId: string) {
  let reserved = zero;
  for (const room of games?.offGameRooms ?? []) {
    if (room.status === "open" && room.memberIds.includes(memberId))
      reserved += BigInt(room.stakeCents) * BigInt(room.memberIds.length);
  }
  return reserved;
}

function reservedWordChainCredits(games: GamesState | undefined, memberId: string) {
  let reserved = zero;
  for (const room of games?.partyRooms ?? []) {
    if (room.wageredBy?.includes(memberId)) reserved += BigInt(room.potCents ?? 0);
  }
  return reserved;
}

function reservedCredits(club: Club, memberId: string) {
  const games = club.games;
  const room = liveRoomFor(games, memberId);
  const prize = room ? xoPrizeCents(room.stake) : 0;
  const wallet = walletFor(games, memberId);
  const hand = wallet.blackjack?.active;
  const blackjackPayout = hand ? blackjackTotalStake(hand) * blackjackWinCents : 0;
  const roomSeat = activeBlackjackRoom(games?.blackjackRooms, memberId)?.seats.find(seat => seat.memberId === memberId);
  const roomPayout = Math.max((roomSeat?.stake ?? 0) * blackjackNaturalCents,
    roomSeat?.player ? blackjackTotalStake(roomSeat.player) * blackjackWinCents : 0);
  return BigInt(prize) + BigInt(blackjackPayout) + BigInt(roomPayout) +
    BigInt(wheelRefundCents(wallet.wheelProgress?.netCredits)) + plinkoRefundCents(wallet.plinkoRefund?.netCents) +
    reservedMysteryCredits(games, memberId) + reservedCityCredits(club.cityGame, memberId) +
    reservedLudoCredits(games, memberId) + reservedTienLenCredits(games, memberId) +
    reservedBaccaratCredits(games, memberId) + reservedOffGameCredits(games, memberId) +
    reservedWordChainCredits(games, memberId);
}

function creditHeadroom(club: Club, memberId: string) {
  const games = club.games;
  const reserve = reservedCredits(club, memberId);
  const pair = creditPair(club, memberId);
  const balance = BigInt(walletFor(games, memberId).balanceCents);
  if (!pair) return maxCreditBalance - balance - reserve;
  const partnerReserve = reservedCredits(club, pair.partnerId);
  const total = balance + BigInt(walletFor(games, pair.partnerId).balanceCents) + BigInt(pair.period.creditRemainder ?? 0);
  // Each wallet must still be able to settle its own open wagers after a split.
  return two * (maxCreditBalance - (reserve > partnerReserve ? reserve : partnerReserve)) - total;
}

function pruneMysterySettlements(games: GamesState | undefined) {
  if (!games?.mysterySettlements) return;
  const liveIds = new Set((games.mysteryRooms ?? []).map(room => room.id));
  for (const id of Object.keys(games.mysterySettlements)) {
    if (!liveIds.has(id)) delete games.mysterySettlements[id];
  }
  if (!Object.keys(games.mysterySettlements).length) delete games.mysterySettlements;
}

function mysteryFunds(club: Club, at: number): MysteryFunds {
  return {
    start(room) {
      const humanSeats = room.seats.filter(seat => !seat.bot && !isMysteryBot(seat.memberId));
      const participants = new Set(humanSeats.map(seat => seat.memberId));
      const stake = BigInt(room.stake) * BigInt(creditCents);
      const potCents = mysteryRoomPotCents(room.stake, room.seats);
      const pot = BigInt(potCents);
      if (!Number.isSafeInteger(potCents) || pot > maxCreditBalance || participants.size !== humanSeats.length || participants.size < 1)
        throw new GameRuleError("Mức cược vượt giới hạn tính toán", 409);
      // Validate the whole room, including two seats using the same Cupid
      // wallet, before making any debit. Both wallets need settlement room
      // even if the pair separates before the game resolves.
      for (const memberId of participants) {
        const pair = creditPair(club, memberId);
        const total = sharedWalletBalance(club, memberId, pair);
        const partnerPlays = !!pair && participants.has(pair.partnerId);
        const due = partnerPlays ? stake * two : stake;
        // Keep the same per-player spend limit as the other credit games.
        if (stake > BigInt(creditWalletBalance(club, memberId)) || total < due) {
          const name = club.members.find(member => member.id === memberId)?.name ?? "Thành viên";
          throw new GameRuleError(pair
            ? `Ví Cupid của ${name} không đủ hạt dẻ cho các chỗ đã xác nhận`
            : `${name} không đủ hạt dẻ để bắt đầu`, 409);
        }
        const reserved = reservedCredits(club, memberId) + pot;
        const partnerReserved = pair
          ? reservedCredits(club, pair.partnerId) + (partnerPlays ? pot : zero)
          : zero;
        const maxReserve = reserved > partnerReserved ? reserved : partnerReserved;
        if (total - due > (maxCreditBalance - maxReserve) * (pair ? two : BigInt(1)))
          throw new GameRuleError("Số dư của người chơi có thể vượt giới hạn khi nhận thưởng", 409);
      }
      const beforeBalances: Record<string, number> = {};
      for (const memberId of participants) beforeBalances[memberId] = creditWalletBalance(club, memberId);
      for (const memberId of participants) {
        updateBalance(club, memberId, at,
          [{ kind: "mysteryBox", label: "Russian Roulette · Đặt cược", changeCents: -Number(stake) }]);
      }
      const startChanges: Record<string, number> = {};
      for (const memberId of participants) {
        startChanges[memberId] = creditWalletBalance(club, memberId) - beforeBalances[memberId];
      }
      (club.games!.mysterySettlements ??= {})[room.id] = { startChanges };
    },
    finish(room, winnerId) {
      const stake = room.stake * creditCents;
      const pot = mysteryRoomPotCents(room.stake, room.seats);
      const humanParticipants = room.seats
        .filter(seat => !seat.bot && !isMysteryBot(seat.memberId))
        .map(seat => seat.memberId);
      const beforeBalances: Record<string, number> = {};
      for (const memberId of humanParticipants) beforeBalances[memberId] = creditWalletBalance(club, memberId);
      const record = (club.games!.mysterySettlements ??= {})[room.id] ??= { startChanges: {} };
      if (winnerId && !isMysteryBot(winnerId)) {
        const partner = cupidCreditPartnerId(club, winnerId);
        const betsPaid = partner && humanParticipants.includes(partner) ? 2 : 1;
        const winnerNetCents = pot - betsPaid * stake;
        const { repaidCents } = updateCreditIncome(club, winnerId, at,
          [{ kind: "mysteryBox", label: "Russian Roulette · Nhận thưởng", changeCents: pot }], winnerNetCents);
        const walletChanges: Record<string, number> = {};
        for (const memberId of humanParticipants) {
          const startChange = record.startChanges[memberId] ?? -stake;
          walletChanges[memberId] = startChange + (creditWalletBalance(club, memberId) - beforeBalances[memberId]);
        }
        record.settled = {
          winnerId,
          potCents: pot,
          stakeCents: stake,
          winnerNetCents,
          ...(repaidCents ? { winnerLoanRepaymentCents: repaidCents } : {}),
          walletChanges,
        };
      } else if (winnerId && isMysteryBot(winnerId)) {
        const walletChanges: Record<string, number> = {};
        for (const memberId of humanParticipants) {
          walletChanges[memberId] = record.startChanges[memberId] ?? -stake;
        }
        record.settled = {
          winnerId,
          potCents: pot,
          stakeCents: stake,
          walletChanges,
        };
      } else {
        for (const memberId of humanParticipants) {
          if (club.members.some(member => member.id === memberId)) {
            updateBalance(club, memberId, at,
              [{ kind: "mysteryBox", label: "Russian Roulette · Hoàn cược", changeCents: stake }]);
          }
        }
        const walletChanges: Record<string, number> = {};
        for (const memberId of humanParticipants) {
          if (club.members.some(member => member.id === memberId)) {
            const startChange = record.startChanges[memberId] ?? -stake;
            walletChanges[memberId] = startChange + (creditWalletBalance(club, memberId) - beforeBalances[memberId]);
          }
        }
        record.settled = {
          potCents: pot,
          stakeCents: stake,
          refunded: true,
          walletChanges,
        };
      }
    },
  };
}

function mysteryOptions(club: Club, now: number, random?: MysteryDraw) {
  return { now, activeMemberIds: new Set(club.members.filter(member => canReceiveCredits(club, member)).map(member => member.id)),
    funds: mysteryFunds(club, now), random };
}

export function applyMysteryBoxCommand(club: Club, memberId: string, command: MysteryCommand, now: number, random?: MysteryDraw) {
  const games: GamesState = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  const drawTargetRoom = command.kind === "draw" ? games.mysteryRooms?.find(room => room.id === command.roomId) : undefined;
  const alreadyProcessed = command.kind === "draw" && !!drawTargetRoom?.receipts.some(entry => entry.requestId === command.requestId);
  applyMysteryCommand(games.mysteryRooms ??= [], memberId, command, mysteryOptions(club, now, random));
  if (command.kind === "draw" && !alreadyProcessed) {
    trackDailyQuest(club, memberId, "mystery-box", now);
  }
  pruneMysterySettlements(games);
}

export function settleExpiredMysteryTurns(club: Club, now: number) {
  const rooms = club.games?.mysteryRooms;
  const changed = !!rooms?.length && tickMysteryRooms(rooms, mysteryOptions(club, now));
  if (changed) pruneMysterySettlements(club.games);
  return changed;
}

function mysterySettlementFor(games: GamesState | undefined, room: MysteryRoomView, memberId: string): MysterySettlementView | undefined {
  if (room.status === "waiting" || room.status === "playing") return undefined;
  if (room.status === "cancelled") {
    return { stakeCents: 0, potCents: 0, payoutCents: 0, netCents: 0, walletChangeCents: 0 };
  }
  const settled = games?.mysterySettlements?.[room.id]?.settled;
  if (settled) {
    const { stakeCents, potCents, winnerId, refunded, winnerNetCents, winnerLoanRepaymentCents, walletChanges } = settled;
    if (refunded || !winnerId) {
      return { stakeCents, potCents, payoutCents: stakeCents, netCents: 0, walletChangeCents: walletChanges[memberId] ?? 0, refunded: true };
    }
    if (winnerId === memberId) {
      const netCents = winnerNetCents ?? (potCents - stakeCents);
      return {
        stakeCents,
        potCents,
        payoutCents: potCents,
        netCents,
        ...(winnerLoanRepaymentCents ? { loanRepaymentCents: winnerLoanRepaymentCents } : {}),
        walletChangeCents: walletChanges[memberId] ?? (netCents - (winnerLoanRepaymentCents ?? 0)),
      };
    }
    return {
      stakeCents,
      potCents,
      payoutCents: 0,
      netCents: -stakeCents,
      walletChangeCents: walletChanges[memberId] ?? -stakeCents,
    };
  }
  const stakeCents = room.stake * creditCents;
  const potCents = mysteryRoomPotCents(room.stake, room.seats);
  if (!room.winnerId) {
    return { stakeCents, potCents, payoutCents: stakeCents, netCents: 0, walletChangeCents: 0, refunded: true };
  }
  if (room.winnerId === memberId) {
    return { stakeCents, potCents, payoutCents: potCents, netCents: potCents - stakeCents, walletChangeCents: potCents - stakeCents };
  }
  return { stakeCents, potCents, payoutCents: 0, netCents: -stakeCents, walletChangeCents: -stakeCents };
}

export function mysteryBoxView(club: Club, memberId: string, revision: number, serverNow: number): MysteryBoxView {
  const view = mysteryView(club.games?.mysteryRooms, memberId, serverNow);
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  const settlement = view.room ? mysterySettlementFor(club.games, view.room, memberId) : undefined;
  return {
    ...view,
    balanceCents: creditWalletBalance(club, memberId),
    serverNow,
    revision,
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
    ...(settlement ? { settlement } : {}),
  };
}

function maxCityStake(club: Club, memberId: string) {
  const balanceCents = creditWalletBalance(club, memberId);
  return Math.max(0, Math.min(Math.floor(balanceCents / creditCents), CITY_MAX_STAKE));
}

type BoardWagerRoom = {
  stake?: number;
  potCents?: number;
  wageredBy?: string[];
  stakeDebits?: Record<string, number>;
  players: { id: string; bot?: boolean }[];
};

function createBoardRoomFunds<TRoom extends BoardWagerRoom>(
  club: Club,
  at: number,
  options: { kind: CreditHistoryKind; title: string; maxStake: number; botPayoutPercent?: number },
) {
  return {
    checkAffordable(memberId: string, stake: number) {
      const member = club.members.find(item => item.id === memberId);
      if (!member || !canReceiveCredits(club, member))
        throw new GameRuleError("Tài khoản chưa thể tham gia bàn cược hạt dẻ", 403);
      if (!integerBetween(stake, 1, options.maxStake))
        throw new GameRuleError("Mức cược phải là số nguyên lớn hơn 0", 400);
      if (BigInt(stake) * BigInt(creditCents) > BigInt(creditWalletBalance(club, memberId)))
        throw new GameRuleError("Bạn không đủ hạt dẻ cho mức cược này", 409);
    },
    start(room: TRoom) {
      const stakeUnits = room.stake ?? 0;
      if (stakeUnits <= 0) return;
      const humans = room.players.filter(player => !player.bot);
      const botCount = room.players.length - humans.length;
      const participants = new Set(humans.map(player => player.id));
      const stake = BigInt(stakeUnits) * BigInt(creditCents);
      const allowBots = options.botPayoutPercent !== undefined && options.botPayoutPercent > 0;
      const pot = allowBots
        ? stake * BigInt(participants.size) + BigInt(stakeUnits) * BigInt(options.botPayoutPercent!) * BigInt(botCount)
        : stake * BigInt(participants.size);
      const minPlayersValid = allowBots
        ? humans.length >= 1 && room.players.length >= 2
        : humans.length >= 2;
      if (pot > maxCreditBalance || participants.size !== humans.length || !minPlayersValid)
        throw new GameRuleError("Mức cược vượt giới hạn tính toán", 409);
      club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
      // Validate every seated player, including two seats sharing a Cupid wallet, before debiting.
      for (const memberId of participants) {
        const member = club.members.find(item => item.id === memberId);
        if (!member || !canReceiveCredits(club, member)) {
          const name = member?.name ?? "Thành viên";
          throw new GameRuleError(`${name} chưa thể tham gia bàn cược hạt dẻ`, 409);
        }
        const pair = creditPair(club, memberId);
        const total = sharedWalletBalance(club, memberId, pair);
        const partnerPlays = !!pair && participants.has(pair.partnerId);
        const due = partnerPlays ? stake * two : stake;
        if (stake > BigInt(creditWalletBalance(club, memberId)) || total < due) {
          throw new GameRuleError(pair
            ? `Ví Cupid của ${member.name} không đủ hạt dẻ cho các chỗ đã vào bàn`
            : `${member.name} không đủ hạt dẻ để bắt đầu`, 409);
        }
        const reserved = reservedCredits(club, memberId) + pot;
        const partnerReserved = pair
          ? reservedCredits(club, pair.partnerId) + (partnerPlays ? pot : zero)
          : zero;
        const maxReserve = reserved > partnerReserved ? reserved : partnerReserved;
        if (total - due > (maxCreditBalance - maxReserve) * (pair ? two : BigInt(1)))
          throw new GameRuleError("Số dư của người chơi có thể vượt giới hạn khi nhận thưởng", 409);
      }
      const beforeBalances: Record<string, number> = {};
      for (const memberId of participants) beforeBalances[memberId] = creditWalletBalance(club, memberId);
      for (const memberId of participants) {
        updateBalance(club, memberId, at,
          [{ kind: options.kind, label: `${options.title} · Đặt cược`, changeCents: -Number(stake) }]);
      }
      const walletChanges: Record<string, number> = {};
      for (const memberId of participants) {
        walletChanges[memberId] = creditWalletBalance(club, memberId) - beforeBalances[memberId];
      }
      return { potCents: Number(pot), walletChanges };
    },
    finish(room: TRoom, winnerId: string | undefined) {
      const potCents = room.potCents ?? 0;
      const stakeCents = (room.stake ?? 0) * creditCents;
      if (potCents <= 0 || stakeCents <= 0) return;
      club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
      const wageredIds = room.wageredBy?.length
        ? room.wageredBy
        : room.players.filter(player => !player.bot).map(player => player.id);
      const beforeBalances: Record<string, number> = {};
      for (const id of wageredIds) beforeBalances[id] = creditWalletBalance(club, id);

      const botWinner = options.botPayoutPercent !== undefined && winnerId
        ? room.players.find(player => player.id === winnerId && player.bot)
        : undefined;
      if (botWinner) {
        const walletChanges: Record<string, number> = {};
        for (const id of wageredIds) {
          if (club.members.some(member => member.id === id)) {
            walletChanges[id] = room.stakeDebits?.[id] ?? -stakeCents;
          }
        }
        return {
          winnerId: botWinner.id,
          potCents,
          walletChanges,
        };
      }

      const validWinner = winnerId && club.members.some(member => member.id === winnerId) ? winnerId : undefined;
      if (validWinner) {
        const partner = cupidCreditPartnerId(club, validWinner);
        const betsPaid = partner && wageredIds.includes(partner) ? 2 : 1;
        const netProfit = potCents - betsPaid * stakeCents;
        const { repaidCents } = updateCreditIncome(club, validWinner, at,
          [{ kind: options.kind, label: `${options.title} · Nhận thưởng`, changeCents: potCents }], netProfit);
        const walletChanges: Record<string, number> = {};
        for (const id of wageredIds) {
          const startChange = room.stakeDebits?.[id] ?? -stakeCents;
          walletChanges[id] = startChange + (creditWalletBalance(club, id) - beforeBalances[id]);
        }
        return {
          winnerId: validWinner,
          potCents,
          ...(repaidCents ? { winnerLoanRepaymentCents: repaidCents } : {}),
          walletChanges,
        };
      }
      for (const id of wageredIds) {
        if (club.members.some(member => member.id === id)) {
          updateBalance(club, id, at,
            [{ kind: options.kind, label: `${options.title} · Hoàn cược`, changeCents: stakeCents }]);
        }
      }
      const walletChanges: Record<string, number> = {};
      for (const id of wageredIds) {
        if (club.members.some(member => member.id === id)) {
          const startChange = room.stakeDebits?.[id] ?? -stakeCents;
          walletChanges[id] = startChange + (creditWalletBalance(club, id) - beforeBalances[id]);
        }
      }
      return {
        potCents,
        refunded: true as const,
        walletChanges,
      };
    },
  };
}

function cityFunds(club: Club, at: number): CityFunds {
  return createBoardRoomFunds(club, at, { kind: "nhipPho", title: "Phố Mèo Tỷ Phú", maxStake: CITY_MAX_STAKE });
}

export function wordChainFunds(club: Club, at: number) {
  return createBoardRoomFunds(club, at, { kind: "noiTu", title: "Nối từ", maxStake: NOI_TU_MAX_STAKE });
}

function ludoFunds(club: Club, at: number): LudoFunds {
  return createBoardRoomFunds(club, at, {
    kind: "coCaNgua",
    title: "Cờ Cá Ngựa",
    maxStake: LUDO_MAX_STAKE,
    botPayoutPercent: LUDO_BOT_PAYOUT_PERCENT,
  });
}

function tienLenFunds(club: Club, at: number): TienLenFunds {
  return {
    ...createBoardRoomFunds(club, at, { kind: "tienLen", title: "Tiến Lên", maxStake: TIEN_LEN_MAX_STAKE }),
    recordWin(room, winnerId) {
      const close = room.players.some(player => player.id !== winnerId && player.cardCount === 1);
      trackGameTitleMatch(club, room.players.map(player => player.id), "tien-len", winnerId, close);
    },
  };
}

function cityActiveIds(club: Club) {
  return new Set(club.members.filter(member => member.active).map(member => member.id));
}

function cityCreditEligibleIds(club: Club) {
  return new Set(club.members.filter(member => canReceiveCredits(club, member)).map(member => member.id));
}

export function applyCityCreditsCommand(
  club: Club, member: CityIdentity, command: CityCommand, now: number, random?: (max: number) => number,
) {
  const target = command.kind !== "create" ? club.cityGame?.rooms.find(room => room.id === command.id) : undefined;
  const wagered = command.kind === "create" ? !command.solo && (command.stake ?? 0) > 0 : (target?.stake ?? 0) > 0;
  const available = wagered ? cityCreditEligibleIds(club) : cityActiveIds(club);
  applyCityCommand(club.cityGame ??= { rooms: [] }, member, command, available, now, random, cityFunds(club, now));
  if (command.kind === "roll") {
    trackDailyQuest(club, member.id, "nhip-pho", now);
  }
}

export function tickCityCreditsRoom(club: Club, memberId: string, now: number, random?: (max: number) => number) {
  const room = cityRoomFor(club.cityGame, memberId, now);
  if (!room) return false;
  const available = (room.stake ?? 0) > 0 ? cityCreditEligibleIds(club) : cityActiveIds(club);
  return tickCityRoom(room, available, now, random ?? cityRandom, cityFunds(club, now));
}

export function settleExpiredCityRooms(club: Club, now: number, random?: (max: number) => number) {
  return tickWageredCityRooms(club.cityGame, cityCreditEligibleIds(club), now, cityFunds(club, now), random ?? cityRandom);
}

export function closeCityCreditRooms(club: Club, now: number) {
  return closeCityRooms(club.cityGame, now, cityFunds(club, now));
}

export function cityCreditsView(club: Club, memberId: string, now: number): CityCreditsView {
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  return {
    ...cityView(club.cityGame, memberId, now),
    balanceCents: creditWalletBalance(club, memberId),
    maxStake: maxCityStake(club, memberId),
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
  };
}

function maxLudoStake(club: Club, memberId: string) {
  const balanceCents = creditWalletBalance(club, memberId);
  return Math.max(0, Math.min(Math.floor(balanceCents / creditCents), LUDO_MAX_STAKE));
}

export function applyLudoCreditsCommand(
  club: Club, member: LudoIdentity, command: LudoCommand, now: number, random?: (max: number) => number,
) {
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const target = command.kind !== "create" ? games.ludoRooms?.find(room => room.id === command.id) : undefined;
  const wagered = command.kind === "create" ? !command.solo && (command.stake ?? 0) > 0 : (target?.stake ?? 0) > 0;
  const available = wagered ? cityCreditEligibleIds(club) : cityActiveIds(club);
  applyLudoCommand(games.ludoRooms ??= [], member, command, available, now, random, ludoFunds(club, now));
  if (command.kind === "roll") {
    trackDailyQuest(club, member.id, "co-ca-ngua", now);
  }
}

export function tickLudoCreditsRoom(club: Club, memberId: string, now: number, random?: (max: number) => number) {
  const room = ludoRoomFor(club.games?.ludoRooms, memberId, now);
  if (!room) return false;
  return tickLudoRoom(room, now, random ?? ludoRandom, ludoFunds(club, now));
}

export function settleExpiredLudoRooms(club: Club, now: number, random?: (max: number) => number) {
  return tickLudoRooms(club.games?.ludoRooms, now, random ?? ludoRandom, ludoFunds(club, now));
}

export function ludoCreditsView(club: Club, memberId: string, now: number): LudoCreditsView {
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  return {
    ...ludoView(club.games?.ludoRooms, memberId, now),
    balanceCents: creditWalletBalance(club, memberId),
    maxStake: maxLudoStake(club, memberId),
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
  };
}

function maxTienLenStake(club: Club, memberId: string) {
  const balanceCents = creditWalletBalance(club, memberId);
  return Math.max(0, Math.min(Math.floor(balanceCents / creditCents), TIEN_LEN_MAX_STAKE));
}

export function applyTienLenCreditsCommand(
  club: Club, member: TienLenIdentity, command: TienLenCommand, now: number, random?: (max: number) => number,
) {
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const target = command.kind !== "create" ? games.tienLenRooms?.find(room => room.id === command.id) : undefined;
  const wagered = command.kind === "create" ? !command.solo && !command.bots && (command.stake ?? 0) > 0 : (target?.stake ?? 0) > 0;
  const available = wagered ? cityCreditEligibleIds(club) : cityActiveIds(club);
  const result = applyTienLenCommand(games.tienLenRooms ??= [], member, command, available, now, random ?? tienLenRandom, tienLenFunds(club, now));
  if (command.kind === "play") {
    trackDailyQuest(club, member.id, "tien-len", now);
  }
  return result;
}

export function tickTienLenCreditsRoom(club: Club, memberId: string, now: number) {
  const room = tienLenRoomFor(club.games?.tienLenRooms, memberId, now);
  if (!room) return false;
  return tickTienLenRoom(room, now, tienLenFunds(club, now));
}

export function settleExpiredTienLenRooms(club: Club, now: number) {
  return tickTienLenRooms(club.games?.tienLenRooms, now, tienLenFunds(club, now));
}

export function tienLenCreditsView(club: Club, memberId: string, now: number): TienLenCreditsView {
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  return {
    ...tienLenView(club.games?.tienLenRooms, memberId, now),
    balanceCents: creditWalletBalance(club, memberId),
    maxStake: maxTienLenStake(club, memberId),
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
  };
}

function shieldPrice(balance: bigint) {
  return Number((balance + BigInt(4)) / BigInt(5));
}

function hammerTargetWallet(club: Club, targetId: string, at: number) {
  const pair = creditPair(club, targetId);
  return {
    balance: sharedWalletBalance(club, targetId, pair),
    blocked: ((pair?.period ?? walletFor(club.games, targetId)).creditShieldExpiresAt ?? 0) > at,
  };
}

function hammerTakenCents(balance: bigint, percent: number) {
  return Number(balance * BigInt(percent) / BigInt(100));
}

function moveHammerCredits(club: Club, actorId: string, targetId: string, takenCents: number, costCents: number, at: number) {
  updateBalance(club, targetId, at, [{ kind: "hammerLoss", label: "Credits bị lấy bằng búa", changeCents: -takenCents }]);
  return updateCreditIncome(club, actorId, at,
    [{ kind: "hammerIncome", label: "Credits nhận từ búa", changeCents: takenCents }], takenCents - costCents).repaidCents;
}

function lobbyHammerBalance(club: Club, actorId: string, targetId: string, at: number) {
  const actor = club.members.find(member => member.id === actorId);
  const target = club.members.find(member => member.id === targetId);
  if (!actor || !target || !canReceiveCredits(club, actor) || !canReceiveCredits(club, target) ||
      actorId === targetId || creditPair(club, actorId)?.partnerId === targetId) return zero;
  const wallet = hammerTargetWallet(club, targetId, at);
  return wallet.blocked || wallet.balance / two > creditHeadroom(club, actorId) ? zero : wallet.balance;
}

export function canStrikeWithLobbyHammer(club: Club, actorId: string, targetId: string, at: number) {
  return lobbyHammerBalance(club, actorId, targetId, at) >= two;
}

export function applyLobbyHammer(club: Club, draw: LobbyHammerDraw, at: number, percent: number) {
  const { day, actorId, targetId, initial } = draw;
  const last = club.games?.lobbyHammer;
  if (last && last.day >= day) return;
  if (!integerBetween(percent, 1, hammerMaxPercent)) throw new RangeError("Tỷ lệ búa ngoài dải");
  const takenCents = hammerTakenCents(lobbyHammerBalance(club, actorId, targetId, at), percent);
  if (!takenCents) return;
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  moveHammerCredits(club, actorId, targetId, takenCents, 0, at);
  games.lobbyHammer = { day, notice: { targetId, initial, takenCents } };
  return { day, initial, takenCents };
}

export function creditItemsView(club: Club, memberId: string, revision: number, now: number): CreditItemsView {
  const wallet = walletFor(club.games, memberId);
  const pair = creditPair(club, memberId);
  const balance = sharedWalletBalance(club, memberId, pair);
  const expiry = (pair?.period ?? wallet).creditShieldExpiresAt;
  const targets = club.members
    .filter(member => member.id !== memberId && member.id !== pair?.partnerId && canReceiveCredits(club, member))
    .map(({ id, name }) => ({ memberId: id, name }))
    .sort((a, b) => rankNames.compare(a.name, b.name) || a.memberId.localeCompare(b.memberId));
  return {
    revision, serverNow: now, walletVersion: wallet.version, balanceCents: balance.toString(), sharedWallet: !!pair,
    shieldCostCents: shieldPrice(balance), shieldExpiresAt: expiry && expiry > now ? expiry : undefined,
    hammersPurchased: wallet.hammersPurchased ?? 0, targets,
  };
}

export function applyCreditItemCommand(club: Club, memberId: string, command: CreditItemCommand,
  at: number, percent: number): CreditItemResult {
  const member = club.members.find(person => person.id === memberId);
  if (!member || !canReceiveCredits(club, member))
    throw new GameRuleError("Vật phẩm dành cho tài khoản đang hoạt động", 403);
  const games: GamesState = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const wallet = walletFor(games, memberId);
  if (wallet.version !== command.walletVersion)
    throw new GameRuleError("Ví vừa thay đổi. Kiểm tra số dư trước khi mua", 409);
  const pair = creditPair(club, memberId);
  const balance = sharedWalletBalance(club, memberId, pair);
  if (command.kind === "shield") {
    if (((pair?.period ?? wallet).creditShieldExpiresAt ?? 0) > at)
      throw new GameRuleError("Khiên đang bảo vệ ví. Bạn có thể mua lại khi khiên hết hạn", 409);
    const costCents = shieldPrice(balance);
    if (costCents !== command.quotedCostCents)
      throw new GameRuleError("Giá khiên vừa thay đổi. Kiểm tra lại giá trước khi mua", 409);
    const next = updateBalance(club, memberId, at, [{ kind: "shieldFee", label: "Mua khiên", changeCents: -costCents }]);
    const expiresAt = at + SHIELD_DURATION_MS;
    (pair?.period ?? next).creditShieldExpiresAt = expiresAt;
    return { kind: "shield", at, costCents, expiresAt };
  }

  const targetId = command.targetMemberId;
  const target = club.members.find(person => person.id === targetId);
  if (!target || !canReceiveCredits(club, target) || memberId === targetId || targetId === pair?.partnerId)
    throw new GameRuleError("Chọn một thành viên đang dùng ví khác", 409);
  if (balance < BigInt(HAMMER_PRICE_CENTS)) throw new GameRuleError("Ví cần đủ 1.500 hạt dẻ để mua búa", 409);
  if (!integerBetween(percent, 0, hammerMaxPercent)) throw new RangeError("Tỷ lệ búa ngoài dải");

  const { balance: targetBalance, blocked } = hammerTargetWallet(club, targetId, at);
  if (targetBalance / two > creditHeadroom(club, memberId) + BigInt(HAMMER_PRICE_CENTS))
    throw new GameRuleError("Ví không đủ chỗ để nhận toàn bộ kết quả có thể xảy ra", 409);
  const takenCents = blocked ? 0 : hammerTakenCents(targetBalance, percent);
  const charged = updateBalance(club, memberId, at, [{ kind: "hammerFee", label: "Mua búa", changeCents: -HAMMER_PRICE_CENTS }]);
  charged.hammersPurchased = (wallet.hammersPurchased ?? 0) + 1;
  const applied = { kind: "hammer" as const, at, costCents: HAMMER_PRICE_CENTS, takenCents };
  if (blocked) return { ...applied, outcome: "blocked", repaidCents: 0 };
  if (!takenCents) return { ...applied, outcome: "empty", percent, repaidCents: 0 };

  const repaidCents = moveHammerCredits(club, memberId, targetId, takenCents, HAMMER_PRICE_CENTS, at);
  return { ...applied, outcome: "hit", percent, repaidCents };
}

function checkLoanHeadroom(club: Club, memberId: string, amountCents: number, interestCents: number) {
  if (BigInt(amountCents) > creditHeadroom(club, memberId))
    throw new GameRuleError("Số dư sẽ vượt giới hạn tính toán", 409);
  const pair = creditPair(club, memberId);
  const debt = personalLoanDebt(club.games, memberId) + sharedLoanDebt(pair?.period) +
    (pair ? personalLoanDebt(club.games, pair.partnerId) : zero);
  if (debt + BigInt(amountCents) + BigInt(interestCents) > BigInt(CREDIT_LOAN_LIMIT_CENTS))
    throw new GameRuleError(`Khoản vay vượt hạn mức dư nợ ${formatCredits(CREDIT_LOAN_LIMIT_CENTS)} hạt dẻ của ví`, 409);
}

function drawCreditLoan(club: Club, memberId: string, amountCents: number, interestCents: number, period: SharingPeriod | undefined, at: number) {
  const label = interestCents ? `Vay credits · Lãi ${formatCredits(interestCents)} credits` : "Vay credits";
  const wallet = updateBalance(club, memberId, at, [{ kind: "loan", label, changeCents: amountCents }]);
  const added = BigInt(amountCents) + BigInt(interestCents);
  if (period) period.loanDebtCents = (sharedLoanDebt(period) + added).toString();
  else wallet.loanDebtCents = (BigInt(wallet.loanDebtCents ?? "0") + added).toString();
  for (const borrower of period?.memberIds ?? [memberId]) recordDebtBalance(club.games!, borrower, at, "loan", period);
}

function repayCreditLoan(club: Club, memberId: string, amountCents: number, pair: ReturnType<typeof creditPair>, at: number) {
  const amount = BigInt(amountCents);
  const debt = personalLoanDebt(club.games, memberId) + sharedLoanDebt(pair?.period);
  if (amount > debt) throw new GameRuleError("Số hạt dẻ trả lớn hơn dư nợ", 409);
  if (amount > sharedWalletBalance(club, memberId, pair)) throw new GameRuleError("Số dư không đủ để trả nợ", 409);
  updateBalance(club, memberId, at, [{ kind: "loanRepayment", label: "Trả nợ credits", changeCents: -amountCents }]);
  applyLoanPayment(club.games!, memberId, pair?.period, amount, at, "repayment");
}

function sameLoanCommand(one: CreditLoanCommand, other: CreditLoanCommand) {
  if (one.kind !== other.kind || one.interestCents !== other.interestCents) return false;
  if ("amountCents" in one && "amountCents" in other)
    return one.amountCents === other.amountCents && one.walletVersion === other.walletVersion;
  return "requestId" in one && "requestId" in other && one.requestId === other.requestId;
}

export function applyCreditLoanCommand(club: Club, memberId: string, command: CreditLoanCommand, at: number) {
  const member = club.members.find(item => item.id === memberId);
  if (!member || !canReceiveCredits(club, member))
    throw new GameRuleError("Vay và trả nợ dành cho tài khoản đang hoạt động", 403);

  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const previous = games.loanOperations?.find(item => item.command.operationId === command.operationId);
  if (previous) {
    if (previous.memberId !== memberId || !sameLoanCommand(previous.command, command))
      throw new GameRuleError("Mã giao dịch đã được sử dụng", 409);
    return previous.requestedCupidLoan;
  }

  const pair = creditPair(club, memberId);
  const requestedCupidLoan = command.kind === "borrow" && !!pair;
  if ("amountCents" in command) {
    const wallet = walletFor(games, memberId);
    if (wallet.version !== command.walletVersion)
      throw new GameRuleError("Ví vừa thay đổi. Kiểm tra số dư rồi thử lại", 409);
    if (command.kind === "repay") {
      repayCreditLoan(club, memberId, command.amountCents, pair, at);
    } else {
      const interest = creditLoanInterestCents(command.amountCents);
      if (command.interestCents !== interest)
        throw new GameRuleError("Điều kiện vay vừa đổi. Tải lại để xem tiền lãi trước khi vay", 409);
      checkLoanHeadroom(club, memberId, command.amountCents, interest);
      if (pair) {
        if (pair.period.loanRequest) throw new GameRuleError("Ví Cupid đang có đề nghị vay chờ xác nhận", 409);
        pair.period.loanRequest = { id: command.operationId, requestedBy: memberId, amountCents: command.amountCents, interestCents: interest };
      } else {
        drawCreditLoan(club, memberId, command.amountCents, interest, undefined, at);
      }
    }
  } else {
    const request = pair?.period.loanRequest;
    if (!pair || !request || request.id !== command.requestId)
      throw new GameRuleError("Đề nghị vay đã được xử lý hoặc ví Cupid đã thay đổi", 409);
    const authorized = command.kind === "cancel" ? request.requestedBy === memberId : request.requestedBy === pair.partnerId;
    if (!authorized) throw new GameRuleError("Tài khoản này không thể xử lý đề nghị", 403);
    if (command.kind === "approve") {
      const interest = request.interestCents ?? 0;
      if ((command.interestCents ?? 0) !== interest)
        throw new GameRuleError("Tải lại đề nghị để xem tiền lãi trước khi xác nhận", 409);
      checkLoanHeadroom(club, memberId, request.amountCents, interest);
      drawCreditLoan(club, memberId, request.amountCents, interest, pair.period, at);
    }
    delete pair.period.loanRequest;
  }
  (games.loanOperations ??= []).push({ memberId, command, requestedCupidLoan });
  return requestedCupidLoan;
}

function maxWheelStake(club: Club, memberId: string) {
  const balanceCents = walletFor(club.games, memberId).balanceCents;
  return Math.max(0, Math.min(
    Math.floor(balanceCents / (5 * creditCents)),
    Number(creditHeadroom(club, memberId) / BigInt(5 * creditCents)),
  ));
}

function maxCoinflipStake(club: Club, memberId: string) {
  const wallet = walletFor(club.games, memberId);
  return Math.max(0, Math.min(
    Math.floor(wallet.balanceCents / creditCents),
    Number(creditHeadroom(club, memberId) / BigInt(coinWinCentsPerCredit)),
    Math.floor(maxBalance / (5 * creditCents)),
  ));
}

function maxBaccaratStake(club: Club, memberId: string) {
  const balanceCents = creditWalletBalance(club, memberId);
  return Math.max(0, Math.min(
    Math.floor(balanceCents / creditCents),
    Number(creditHeadroom(club, memberId) / BigInt(11 * creditCents)),
    Math.floor(maxBalance / (12 * creditCents)),
  ));
}

function ensureBaccaratShoe(games: GamesState, drawIndex: (count: number) => number): BaccaratShoeState {
  if (!games.baccaratShoe || games.baccaratShoe.cards.length < BACCARAT_CUT_CARD) {
    const nextNumber = (games.baccaratShoe?.shoeNumber ?? 0) + 1;
    games.baccaratShoe = {
      shoeNumber: nextNumber,
      cards: shuffleBaccaratShoe(drawIndex),
      history: [],
      roundSeq: 0,
    };
  }
  return games.baccaratShoe;
}

export function baccaratView(club: Club, memberId: string, revision: number): BaccaratView {
  const wallet = walletFor(club.games, memberId);
  const shoe = club.games?.baccaratShoe;
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  return {
    revision,
    balanceCents: creditWalletBalance(club, memberId),
    walletVersion: wallet.version,
    maxStake: maxBaccaratStake(club, memberId),
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
    shoe: {
      shoeNumber: shoe?.shoeNumber ?? 1,
      remaining: shoe ? shoe.cards.length : BACCARAT_SHOE_SIZE,
      total: BACCARAT_SHOE_SIZE,
      cutCard: BACCARAT_CUT_CARD,
      history: shoe?.history ?? [],
    },
    recent: wallet.baccarat ?? [],
  };
}

export function applyBaccaratDeal(
  club: Club,
  memberId: string,
  command: BaccaratCommand,
  at: number,
  drawIndex = secureGameIndex,
): BaccaratRoundResult {
  const member = club.members.find(item => item.id === memberId && item.active);
  if (!member || !canReceiveCredits(club, member))
    throw new GameRuleError("Tài khoản chưa thể tham gia bàn cược hạt dẻ", 403);
  const games = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  const wallet = walletFor(games, memberId);
  const previous = wallet.baccarat?.find(round => round.id === command.id);
  if (previous) {
    if (!baccaratSameBets(previous.bets, command.bets))
      throw new GameRuleError("Ván Baccarat đã được chia với lựa chọn cược khác", 409);
    return previous;
  }
  if (wallet.version !== command.walletVersion)
    throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);

  const totalStake = baccaratTotalStake(command.bets);
  const totalStakeCents = totalStake * creditCents;
  const beforeCents = creditWalletBalance(club, memberId);
  if (totalStake < 1 || totalStakeCents > beforeCents)
    throw new GameRuleError("Bạn không đủ hạt dẻ cho tổng cược trên bàn", 409);

  const worstNet = baccaratMaxGrossReturnCents(command.bets) - totalStakeCents;
  if (BigInt(worstNet) > creditHeadroom(club, memberId))
    throw new GameRuleError("Tổng thưởng tối đa vượt giới hạn ví hạt dẻ");

  const shoe = ensureBaccaratShoe(games, drawIndex);
  const outcome = dealBaccaratHand(shoe.cards, drawIndex);
  const resolution = resolveBaccaratBets(command.bets, outcome);

  shoe.roundSeq += 1;
  const roadEntry: BaccaratRoadEntry = {
    round: shoe.roundSeq,
    winner: outcome.winner,
    playerPoints: outcome.playerPoints,
    bankerPoints: outcome.bankerPoints,
    natural: outcome.natural,
    playerPair: outcome.playerPair,
    bankerPair: outcome.bankerPair,
  };
  shoe.history = [...shoe.history, roadEntry].slice(-72);

  const label = resolution.netCents > 0
    ? `Baccarat VIP · Thắng ${outcome.winner === "banker" ? "Cái" : outcome.winner === "player" ? "Con" : "Hòa"}`
    : "Baccarat VIP · Đặt cược";
  const { wallet: next, repaidCents } = updateCreditIncome(
    club,
    memberId,
    at,
    resolution.netCents !== 0 ? [{ kind: "baccarat", label, changeCents: resolution.netCents }] : [],
    resolution.netCents,
  );
  const afterCents = next.balanceCents;
  const round: BaccaratRoundResult = {
    ...outcome,
    ...resolution,
    id: command.id,
    at,
    round: shoe.roundSeq,
    shoeNumber: shoe.shoeNumber,
    bets: command.bets,
    balanceCents: afterCents,
    ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
    ...(repaidCents || creditPair(club, memberId) ? { walletChangeCents: afterCents - beforeCents } : {}),
  };
  next.baccarat = [round, ...(wallet.baccarat ?? [])].slice(0, 12);
  trackDailyQuest(club, memberId, "baccarat", at);
  return round;
}

const emptyBaccaratBets: Required<BaccaratBets> = { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 };

function ensureBaccaratTable(games: GamesState, now: number, drawIndex: (count: number) => number): BaccaratLiveTable {
  if (games.baccaratTable) return games.baccaratTable;
  const legacy = games.baccaratShoe;
  const hasUsableLegacy = !!legacy && legacy.cards.length >= BACCARAT_CUT_CARD;
  const shoeNumber = legacy ? (hasUsableLegacy ? legacy.shoeNumber : legacy.shoeNumber + 1) : 1;
  const cards = hasUsableLegacy ? [...legacy.cards] : shuffleBaccaratShoe(drawIndex);
  const history = hasUsableLegacy ? legacy.history.slice(-72) : [];
  const roundNumber = (hasUsableLegacy ? legacy.roundSeq : 0) + 1;
  games.baccaratTable = {
    shoeNumber,
    cards,
    history,
    roundNumber,
    phase: "betting",
    phaseStartedAt: now,
    phaseEndsAt: now + BACCARAT_BET_MS,
    bets: Object.create(null) as Record<string, BaccaratSeatBet>,
    recentWinners: [],
  };
  return games.baccaratTable;
}

function maxBaccaratLiveStake(club: Club, memberId: string) {
  const seat = club.games?.baccaratTable?.bets[memberId];
  const heldStake = seat ? Math.floor(seat.escrowedCents / creditCents) : 0;
  const balanceCents = creditWalletBalance(club, memberId);
  const totalAvailableCredits = Math.floor(balanceCents / creditCents) + heldStake;
  const ownReserve = seat ? BigInt(baccaratMaxGrossReturnCents(seat.bets)) : zero;
  const pair = creditPair(club, memberId);
  const baseHeadroom = creditHeadroom(club, memberId) + ownReserve * (pair ? two : BigInt(1)) - BigInt(seat?.escrowedCents ?? 0);
  const maxByHeadroom = baseHeadroom > zero ? Number(baseHeadroom / BigInt(11 * creditCents)) : 0;
  return Math.max(heldStake, Math.min(
    totalAvailableCredits,
    maxByHeadroom,
    Math.floor(maxBalance / (12 * creditCents)),
  ));
}

export function baccaratNeedsTick(games: GamesState | undefined, now: number, onlyIfBets = false) {
  const table = games?.baccaratTable;
  if (!table) return !onlyIfBets;
  if (onlyIfBets) {
    return table.phase === "betting" && now >= table.phaseEndsAt && Object.keys(table.bets).length > 0;
  }
  return now >= table.phaseEndsAt;
}

export function tickBaccaratTable(club: Club, now: number, drawIndex = secureGameIndex): boolean {
  const games = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  const existed = !!games.baccaratTable;
  const table = ensureBaccaratTable(games, now, drawIndex);
  let changed = !existed;

  while (now >= table.phaseEndsAt) {
    changed = true;
    if (table.phase === "betting") {
      const settledAt = table.phaseEndsAt;
      if (table.cards.length < BACCARAT_CUT_CARD) {
        table.shoeNumber += 1;
        table.cards = shuffleBaccaratShoe(drawIndex);
        table.history = [];
      }
      const outcome = dealBaccaratHand(table.cards, drawIndex);
      const summary = baccaratZoneSummary(table.bets);
      const settledBets: Record<string, BaccaratSettledBet> = {};
      const roundWinners: { round: number; name: string; netCents: number; winner: BaccaratSide }[] = [];

      const seats = Object.values(table.bets).sort((a, b) => a.updatedAt - b.updatedAt || a.memberId.localeCompare(b.memberId));
      for (const seat of seats) {
        if (!club.members.some(member => member.id === seat.memberId)) continue;
        const resolution = resolveBaccaratBets(seat.bets, outcome);
        const beforeSettle = creditWalletBalance(club, seat.memberId);
        let repaidCents = 0;
        let afterSettle = beforeSettle;
        let wallet: Wallet;
        if (resolution.totalPayoutCents > 0) {
          const label = resolution.netCents === 0 ? "Baccarat VIP · Hoàn cược (Hòa)" : "Baccarat VIP · Trả thưởng";
          const income = updateCreditIncome(
            club,
            seat.memberId,
            settledAt,
            [{ kind: "baccarat", label, changeCents: resolution.totalPayoutCents }],
            Math.max(0, resolution.netCents),
          );
          wallet = income.wallet;
          repaidCents = income.repaidCents;
          afterSettle = wallet.balanceCents;
        } else {
          wallet = Object.hasOwn(games.wallets, seat.memberId)
            ? games.wallets[seat.memberId]
            : (games.wallets[seat.memberId] = { ...defaultWallet });
        }
        const escrowDelta = seat.walletChangeCents ?? -seat.escrowedCents;
        const walletChangeCents = escrowDelta + (afterSettle - beforeSettle);
        const settledBet: BaccaratSettledBet = {
          memberId: seat.memberId,
          name: seat.name,
          bets: { ...seat.bets },
          ...resolution,
          ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
          walletChangeCents,
        };
        settledBets[seat.memberId] = settledBet;
        const roundRecord: BaccaratRoundResult = {
          ...outcome,
          ...resolution,
          id: `live:${table.shoeNumber}:${table.roundNumber}`,
          at: settledAt,
          round: table.roundNumber,
          shoeNumber: table.shoeNumber,
          bets: { ...seat.bets },
          balanceCents: afterSettle,
          ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
          ...(repaidCents || walletChangeCents !== resolution.netCents ? { walletChangeCents } : {}),
        };
        wallet.baccarat = [roundRecord, ...(wallet.baccarat ?? [])].slice(0, 12);
        trackDailyQuest(club, seat.memberId, "baccarat", settledAt);
        if (resolution.netCents > 0) {
          roundWinners.push({ round: table.roundNumber, name: seat.name, netCents: resolution.netCents, winner: outcome.winner });
        }
      }

      if (roundWinners.length) {
        roundWinners.sort((a, b) => b.netCents - a.netCents);
        table.recentWinners = [...roundWinners, ...table.recentWinners].slice(0, 8);
      }

      const roadEntry: BaccaratRoadEntry = {
        round: table.roundNumber,
        winner: outcome.winner,
        playerPoints: outcome.playerPoints,
        bankerPoints: outcome.bankerPoints,
        natural: outcome.natural,
        playerPair: outcome.playerPair,
        bankerPair: outcome.bankerPair,
      };
      table.history = [...table.history, roadEntry].slice(-72);

      const liveResult: BaccaratLiveResult = {
        ...outcome,
        round: table.roundNumber,
        shoeNumber: table.shoeNumber,
        dealtAt: settledAt,
        settledBets,
        zoneTotals: summary.totals,
        bettorCount: summary.bettorCount,
      };
      table.currentResult = liveResult;
      table.lastResult = liveResult;
      table.bets = Object.create(null) as Record<string, BaccaratSeatBet>;
      table.phase = "revealing";
      table.phaseStartedAt = settledAt;
      table.phaseEndsAt = settledAt + BACCARAT_REVEAL_MS;
    } else {
      const nextStart = table.phaseEndsAt;
      table.roundNumber += 1;
      table.phase = "betting";
      table.phaseStartedAt = nextStart;
      table.phaseEndsAt = nextStart + BACCARAT_BET_MS;
      delete table.currentResult;
      if (Object.keys(table.bets).length === 0 && now - table.phaseEndsAt > BACCARAT_CYCLE_MS * 18) {
        const skip = Math.floor((now - table.phaseStartedAt) / BACCARAT_CYCLE_MS) - 18;
        if (skip > 0) {
          table.roundNumber += skip;
          table.phaseStartedAt += skip * BACCARAT_CYCLE_MS;
          table.phaseEndsAt = table.phaseStartedAt + BACCARAT_BET_MS;
        }
      }
    }
  }
  return changed;
}

export function settleExpiredBaccaratTable(club: Club, now: number, drawIndex = secureGameIndex) {
  return baccaratNeedsTick(club.games, now, true) && tickBaccaratTable(club, now, drawIndex);
}

export function applyBaccaratLiveBets(
  club: Club,
  member: { id: string; name: string },
  command: BaccaratLiveCommand,
  now: number,
  drawIndex = secureGameIndex,
) {
  tickBaccaratTable(club, now, drawIndex);
  const memberRecord = club.members.find(item => item.id === member.id && item.active);
  if (!memberRecord || !canReceiveCredits(club, memberRecord))
    throw new GameRuleError("Tài khoản chưa thể tham gia bàn cược hạt dẻ", 403);
  const table = club.games!.baccaratTable!;
  if (table.phase !== "betting" || command.roundNumber !== table.roundNumber) {
    throw new GameRuleError("Ván này đã khóa cược, vui lòng đặt cho ván tiếp theo", 409);
  }
  const existing = Object.hasOwn(table.bets, member.id) ? table.bets[member.id] : undefined;
  const previousEscrow = existing?.escrowedCents ?? 0;
  const newTotalStake = baccaratTotalStake(command.bets);
  const newEscrow = newTotalStake * creditCents;
  if (existing && baccaratSameBets(existing.bets, command.bets)) return table;
  if (!existing && newTotalStake === 0) return table;

  const deltaCents = newEscrow - previousEscrow;
  if (deltaCents > 0 && deltaCents > creditWalletBalance(club, member.id)) {
    throw new GameRuleError("Bạn không đủ hạt dẻ cho tổng cược trên bàn", 409);
  }
  if (newTotalStake > 0) {
    const newMaxGross = BigInt(baccaratMaxGrossReturnCents(command.bets));
    if (newMaxGross > maxCreditBalance) {
      throw new GameRuleError("Tổng thưởng tối đa vượt giới hạn ví hạt dẻ");
    }
    const pair = creditPair(club, member.id);
    const total = sharedWalletBalance(club, member.id, pair);
    const newTotal = total - BigInt(deltaCents);
    const oldReserve = reservedBaccaratCredits(club.games, member.id);
    const newOwnReserve = reservedCredits(club, member.id) - oldReserve + newMaxGross;
    const partnerReserve = pair ? reservedCredits(club, pair.partnerId) : zero;
    const maxReserve = newOwnReserve > partnerReserve ? newOwnReserve : partnerReserve;
    if (newTotal < zero || newTotal > (maxCreditBalance - maxReserve) * (pair ? two : BigInt(1))) {
      throw new GameRuleError("Tổng thưởng tối đa vượt giới hạn ví hạt dẻ");
    }
  }

  const beforeBalance = creditWalletBalance(club, member.id);
  if (deltaCents > 0) {
    const label = previousEscrow > 0 ? "Baccarat VIP · Thêm cược" : "Baccarat VIP · Đặt cược";
    updateBalance(club, member.id, now, [{ kind: "baccarat", label, changeCents: -deltaCents }]);
  } else if (deltaCents < 0) {
    const label = newEscrow === 0 ? "Baccarat VIP · Hoàn cược" : "Baccarat VIP · Điều chỉnh cược";
    updateBalance(club, member.id, now, [{ kind: "baccarat", label, changeCents: -deltaCents }]);
  }
  const afterBalance = creditWalletBalance(club, member.id);
  const walletChangeCents = (existing?.walletChangeCents ?? 0) + (afterBalance - beforeBalance);

  if (newTotalStake === 0) {
    delete table.bets[member.id];
  } else {
    table.bets[member.id] = {
      memberId: member.id,
      name: memberRecord.name,
      bets: { ...command.bets },
      escrowedCents: newEscrow,
      updatedAt: existing?.updatedAt ?? now,
      walletChangeCents,
    };
  }
  return table;
}

export function baccaratLiveView(club: Club, memberId: string, revision: number, now: number): BaccaratLiveView {
  const wallet = walletFor(club.games, memberId);
  const table = club.games?.baccaratTable;
  const legacy = club.games?.baccaratShoe;
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  const ownSeat = table && Object.hasOwn(table.bets, memberId) ? table.bets[memberId] : undefined;
  const myBets = ownSeat ? { ...ownSeat.bets } : { ...emptyBaccaratBets };
  const myEscrowedCents = ownSeat?.escrowedCents ?? 0;
  const publicPool = baccaratZoneSummary(table?.bets ?? {});
  return {
    revision,
    serverNow: now,
    balanceCents: creditWalletBalance(club, memberId),
    maxStake: maxBaccaratLiveStake(club, memberId),
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
    table: {
      shoeNumber: table?.shoeNumber ?? legacy?.shoeNumber ?? 1,
      remaining: table ? table.cards.length : (legacy ? legacy.cards.length : BACCARAT_SHOE_SIZE),
      total: BACCARAT_SHOE_SIZE,
      cutCard: BACCARAT_CUT_CARD,
      roundNumber: table?.roundNumber ?? (legacy ? legacy.roundSeq + 1 : 1),
      phase: table?.phase ?? "betting",
      phaseStartedAt: table?.phaseStartedAt ?? now,
      phaseEndsAt: table?.phaseEndsAt ?? now + BACCARAT_BET_MS,
      betDurationMs: BACCARAT_BET_MS,
      revealDurationMs: BACCARAT_REVEAL_MS,
      history: table?.history ?? legacy?.history ?? [],
      publicPool,
      myBets,
      myEscrowedCents,
      ...(table?.currentResult ? { currentResult: table.currentResult } : {}),
      ...(table?.lastResult ? { lastResult: table.lastResult } : {}),
      recentWinners: table?.recentWinners ?? [],
    },
    recent: wallet.baccarat ?? [],
  };
}

export function drawCoinSide(): CoinSide {
  return COIN_SIDES[secureGameIndex(COIN_SIDES.length)];
}

export function applyCoinFlip(club: Club, memberId: string, command: CoinFlipCommand, side: CoinSide, at: number): CoinFlip {
  if (!club.members.some(member => member.id === memberId && member.active))
    throw new GameRuleError("Tài khoản đang tạm nghỉ", 403);
  const games = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  const wallet = walletFor(games, memberId);
  const previous = wallet.flips?.find(flip => flip.id === command.id);
  if (previous) {
    if (previous.stake !== command.stake || previous.pick !== command.pick)
      throw new GameRuleError("Lượt tung xu đã dùng lựa chọn khác", 409);
    return previous;
  }
  if (wallet.version !== command.walletVersion)
    throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
  if (!integerBetween(command.stake, 1, maxCoinflipStake(club, memberId)))
    throw new GameRuleError("Mức cược vượt số hạt dẻ có thể dùng");
  const netCents = command.stake * (command.pick === side ? coinWinCentsPerCredit : -creditCents);
  const { wallet: next, repaidCents } = updateCreditIncome(club, memberId, at, [{ kind: "coinflip",
    label: command.pick === side ? "Coinflip · Đoán đúng" : "Coinflip · Đoán sai", changeCents: netCents }], netCents);
  const flip = { id: command.id, at, stake: command.stake, pick: command.pick, side, netCents, balanceCents: next.balanceCents,
    ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
    ...(repaidCents || creditPair(club, memberId) ? { walletChangeCents: next.balanceCents - wallet.balanceCents } : {}) };
  next.flips = [flip, ...(wallet.flips ?? [])].slice(0, gameResultHistoryLimit);
  trackDailyQuest(club, memberId, "coinflip", at);
  return flip;
}

export function wheelNetCents(stake: number, factor: WheelFactor) {
  return (factor - 1) * stake * creditCents;
}

export function xoPrizeCents(stake: number) {
  return stake * winnerCentsPerCredit;
}

export function wheelFactorForRoll(roll: number): WheelFactor {
  if (!integerBetween(roll, 0, WHEEL_FACTORS.length - 1))
    throw new RangeError("Số ngẫu nhiên ngoài dải vòng quay");
  return WHEEL_FACTORS[roll];
}

export function drawWheelFactor(): WheelFactor {
  return wheelFactorForRoll(secureGameIndex(WHEEL_FACTORS.length));
}

export function drawHammerPercent(minimum: 0 | 1 = 0) {
  return minimum + secureGameIndex(hammerMaxPercent - minimum + 1);
}

export function drawBlackjackDeck(decks = 1) {
  return shuffleBlackjackDeck(secureGameIndex, decks);
}

function blackjackHeadroomPerCredit(club: Club, memberId: string, payout: number) {
  // Reserve each player's gross payout even when their balance is shared.
  return BigInt(payout * (creditPair(club, memberId) ? 2 : 1) - creditCents);
}

function maxBlackjackStake(club: Club, memberId: string) {
  return Math.max(0, Math.min(
    Math.floor(creditWalletBalance(club, memberId) / creditCents),
    Number(creditHeadroom(club, memberId) / blackjackHeadroomPerCredit(club, memberId, blackjackNaturalCents)),
    maxBlackjackWager,
  ));
}

function canAddBlackjackStake(club: Club, memberId: string, round: BlackjackPlayer, stake: number) {
  return stake * creditCents <= creditWalletBalance(club, memberId) &&
    BigInt(blackjackTotalStake(round) + stake) * BigInt(blackjackWinCents) <= maxCreditBalance &&
    BigInt(stake) * blackjackHeadroomPerCredit(club, memberId, blackjackWinCents) <= creditHeadroom(club, memberId);
}

function blackjackView(club: Club, memberId: string): BlackjackView {
  const table = walletFor(club.games, memberId).blackjack;
  const recent = (table?.recent ?? []).map(({ moves: _moves, ...result }) => result);
  const round = table?.active;
  if (!round) return { maxStake: maxBlackjackStake(club, memberId), recent };
  const handIndex = blackjackHandIndex(round);
  const { canDouble, canSplit } = blackjackOptions(round);
  const canAfford = (canDouble || canSplit) && canAddBlackjackStake(club, memberId, round, round.hands[handIndex].stake);
  return { maxStake: 0, recent, active: {
    id: round.id, turn: round.moves.length, handIndex, dealerUpCard: round.dealer[0],
    hands: round.hands.map(({ cards, stake }) => ({ cards, stake })),
    canDouble: canDouble && canAfford, canSplit: canSplit && canAfford,
  } };
}

function settleBlackjack(club: Club, memberId: string, at: number, autoStood = false) {
  const wallet = walletFor(club.games, memberId);
  const table = wallet.blackjack;
  const round = table?.active;
  if (!round) return;
  const result = payBlackjackPlayer(club, memberId, round, resolveBlackjack(round, at, creditCents), at, autoStood);
  delete table.active;
  table.recent = [{ ...result, moves: round.moves }, ...table.recent].slice(0, gameResultHistoryLimit);
}

function payBlackjackPlayer(club: Club, memberId: string, player: BlackjackPlayer,
  result: Omit<BlackjackResult, "walletChangeCents" | "loanRepaymentCents">, at: number, autoStood: boolean, room = false): BlackjackResult {
  const wallet = walletFor(club.games, memberId);
  let balance = wallet.balanceCents;
  let repaidCents = 0;
  if (result.payoutCents) {
    const label = result.netCents === 0 ? "Hoàn cược" : "Trả thưởng";
    const income = updateCreditIncome(club, memberId, at,
      [{ kind: "blackjack", label: (room ? "Blackjack phòng · " : "Blackjack · ") + label, changeCents: result.payoutCents }], result.netCents);
    balance = income.wallet.balanceCents;
    repaidCents = income.repaidCents;
  }
  trackDailyQuest(club, memberId, "blackjack", at);
  return {
    ...result, walletChangeCents: player.walletChangeCents + (balance - wallet.balanceCents),
    ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
    ...(autoStood ? { autoStood: true as const } : {}),
  };
}

function moveBlackjackPlayer(club: Club, memberId: string, player: BlackjackPlayer, deck: BlackjackCard[],
  { move, walletVersion }: { move: BlackjackMove; walletVersion: number }, at: number, labelPrefix = "Blackjack") {
  if (move === "double" || move === "split") {
    const { canDouble, canSplit } = blackjackOptions(player);
    if (!(move === "double" ? canDouble : canSplit))
      throw new GameRuleError("Tay bài hiện tại chưa thể thực hiện thao tác này", 409);
    const wallet = walletFor(club.games, memberId);
    if (walletVersion !== wallet.version)
      throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
    const stake = player.hands[blackjackHandIndex(player)].stake;
    if (!canAddBlackjackStake(club, memberId, player, stake))
      throw new GameRuleError("Bạn không đủ hạt dẻ để thêm cược");
    const label = labelPrefix + (move === "double" ? " · Gấp đôi" : " · Tách bài");
    const next = updateBalance(club, memberId, at, [{ kind: "blackjack", label, changeCents: -stake * creditCents }]);
    player.walletChangeCents += next.balanceCents - wallet.balanceCents;
  }
  playBlackjack(player, move, deck);
}

export function applyBlackjackCommand(club: Club, memberId: string, command: BlackjackCommand, at: number, deck?: BlackjackCard[]) {
  if (!club.members.some(member => member.id === memberId && member.active))
    throw new GameRuleError("Tài khoản đang tạm nghỉ", 403);
  club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  const wallet = walletFor(club.games, memberId);
  const table = wallet.blackjack ?? { recent: [] };
  const active = table.active;
  const previous = table.recent.find(result => result.id === command.id);
  const round = active?.id === command.id ? active : undefined;
  if (command.kind === "blackjackStart") {
    const existing = round ?? previous;
    if (existing) {
      if (existing.stake !== command.stake) throw new GameRuleError("Ván này đã dùng mức cược khác", 409);
      return;
    }
    if (active) throw new GameRuleError("Hãy hoàn tất ván Blackjack đang chơi", 409);
    if (activeBlackjackRoom(club.games.blackjackRooms, memberId))
      throw new GameRuleError("Bạn đang có mặt trong phòng Blackjack", 409);
    if (command.walletVersion !== wallet.version)
      throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
    if (!integerBetween(command.stake, 1, maxBlackjackStake(club, memberId)))
      throw new GameRuleError("Mức cược vượt số hạt dẻ có thể dùng");
    if (!deck) throw new Error("Máy chủ chưa xáo bộ bài Blackjack");
    const dealt = dealBlackjack(command.id, command.stake, deck);
    const next = updateBalance(club, memberId, at,
      [{ kind: "blackjack", label: "Blackjack · Đặt cược", changeCents: -command.stake * creditCents }]);
    dealt.walletChangeCents = next.balanceCents - wallet.balanceCents;
    table.active = dealt;
    next.blackjack = table;
    if (blackjackHandIndex(dealt) < 0) settleBlackjack(club, memberId, at);
    return;
  }
  const played = (round ?? previous)?.moves[command.turn];
  if (played === command.move) return;
  if (!round || round.moves.length !== command.turn)
    throw new GameRuleError("Ván đã đổi lượt hoặc đã kết thúc", 409);
  moveBlackjackPlayer(club, memberId, round, round.deck, command, at);
  if (blackjackHandIndex(round) < 0) settleBlackjack(club, memberId, at);
}

const blackjackRoomExpired = (room: BlackjackRoom, at: number) =>
  room.state !== "playing" && waitingRoomExpired(room, at, room.state === "finished" || room.seats.filter(seat => !seat.left).length > 1);

function blackjackRoomsView(club: Club, memberId: string, now: number): BlackjackRoomView {
  const rooms = (club.games?.blackjackRooms ?? []).filter(room => !blackjackRoomExpired(room, now));
  const room = activeBlackjackRoom(rooms, memberId) ?? rooms.filter(item =>
    item.state === "finished" && item.seats.some(seat => seat.memberId === memberId && !seat.left))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const ownSeat = room?.seats.find(seat => seat.memberId === memberId);
  const held = room?.state === "waiting" ? ownSeat?.stake ?? 0 : 0;
  const view: BlackjackRoomView = {
    maxStake: Math.min(maxBlackjackWager, held + maxBlackjackStake(club, memberId)),
    stakeLimit: maxBlackjackWager,
    open: rooms.filter(item => item.seats.some(seat => !seat.left) && item.id !== room?.id)
      .map(({ id, hostId, round, state, seats }) => ({
        id, hostId, round, state, count: seats.filter(seat => !seat.left).length,
        betting: seats.filter(seat => !!seat.stake).length,
      })),
  };
  if (!room) return view;
  const current = room.state === "playing" ? currentBlackjackSeat(room) : undefined;
  const player = current?.memberId === memberId ? current.player : undefined;
  const handIndex = player && blackjackHandIndex(player);
  const options = player && blackjackOptions(player);
  const canAdd = player && handIndex !== undefined && options?.canDouble &&
    canAddBlackjackStake(club, memberId, player, player.hands[handIndex].stake);
  view.own = {
    id: room.id, hostId: room.hostId, round: room.round, turn: room.turn, state: room.state, deadline: room.deadline,
    dealer: room.state === "playing" ? (room.dealer ?? []).slice(0, 1) : room.dealer ?? [],
    activeMemberId: current?.memberId, handIndex,
    canDouble: !!canAdd, canSplit: !!canAdd && !!options?.canSplit,
    seats: room.seats.map(seat => ({ memberId: seat.memberId, stake: seat.stake, left: seat.left,
      hands: (seat.player?.hands ?? seat.result?.hands ?? []).map(({ cards, stake }) => ({ cards, stake })),
      netCents: seat.result?.netCents })),
    nextStake: ownSeat?.nextStake ?? ownSeat?.stake,
    result: ownSeat?.result,
  };
  return view;
}

function trimBlackjackRooms(games: GamesState) {
  if (!games.blackjackRooms) return;
  const finished = games.blackjackRooms.filter(room => room.state === "finished" && room.seats.some(seat => !seat.left))
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 24);
  games.blackjackRooms = [
    ...games.blackjackRooms.filter(room => room.state === "playing" || room.state === "waiting" && room.seats.some(seat => !seat.left)),
    ...finished,
  ];
}

function settleBlackjackRoom(club: Club, room: BlackjackRoom, at: number) {
  const dealer = room.dealer!;
  const players = room.seats.flatMap(seat => seat.player ? [seat.player] : []);
  completeBlackjackDealer(dealer, room.deck!, players);
  for (const seat of room.seats) {
    if (!seat.player) continue;
    const result = blackjackResult(seat.player, dealer, at, creditCents);
    seat.result = payBlackjackPlayer(club, seat.memberId, seat.player, result, at, !!seat.autoStood, true);
    delete seat.player;
  }
  room.state = "finished";
  room.updatedAt = at;
  delete room.deck;
  delete room.deadline;
  trimBlackjackRooms(club.games!);
}

function advanceBlackjackRoom(club: Club, room: BlackjackRoom, at: number) {
  if (currentBlackjackSeat(room)) room.deadline = at + BLACKJACK_ROOM_TURN_MS;
  else settleBlackjackRoom(club, room, at);
}

function standBlackjackSeat(seat: BlackjackSeat) {
  if (!seat.player || blackjackHandIndex(seat.player) < 0) return;
  for (const hand of seat.player.hands) hand.complete = true;
  seat.autoStood = true;
}

export function settleExpiredBlackjackTurns(club: Club, now: number) {
  let changed = false;
  for (const room of club.games?.blackjackRooms ?? []) {
    while (room.state === "playing" && room.deadline !== undefined && room.deadline <= now) {
      const expiredAt = room.deadline;
      const current = currentBlackjackSeat(room);
      if (current) standBlackjackSeat(current);
      room.turn++;
      room.updatedAt = expiredAt;
      advanceBlackjackRoom(club, room, expiredAt);
      changed = true;
    }
  }
  return changed;
}

function removeBlackjackSeat(club: Club, room: BlackjackRoom, seat: BlackjackSeat, at: number) {
  if (room.state === "playing" && seat.player) {
    const wasPlaying = currentBlackjackSeat(room) === seat;
    standBlackjackSeat(seat);
    seat.left = true;
    room.turn++;
    if (wasPlaying) advanceBlackjackRoom(club, room, at);
  } else {
    if (room.state === "waiting" && seat.stake) updateBalance(club, seat.memberId, at,
      [{ kind: "blackjack", label: "Blackjack phòng · Hoàn cược", changeCents: seat.stake * creditCents }]);
    room.seats = room.seats.filter(item => item !== seat);
  }
  if (room.hostId === seat.memberId) room.hostId = room.seats.find(item => !item.left)?.memberId ?? room.hostId;
  room.updatedAt = at;
  trimBlackjackRooms(club.games!);
}

function settleBlackjackRoomsBeforeWalletChange(club: Club, memberId: string, at: number) {
  const room = activeBlackjackRoom(club.games?.blackjackRooms, memberId);
  const seat = room?.seats.find(seat => seat.memberId === memberId);
  if (!room || !seat?.stake) return;
  if (room.state === "waiting") {
    removeBlackjackSeat(club, room, seat, at);
    return;
  }
  for (const seat of room.seats) standBlackjackSeat(seat);
  settleBlackjackRoom(club, room, at);
}

function canSitAtBlackjackTable(club: Club, memberId: string) {
  return !walletFor(club.games, memberId).blackjack?.active && !activeBlackjackRoom(club.games?.blackjackRooms, memberId);
}

function reserveBlackjackRoomBet(club: Club, seat: BlackjackSeat, stake: number, at: number) {
  const previous = seat.stake ?? 0;
  if (stake === previous) return;
  const wallet = walletFor(club.games, seat.memberId);
  const changeCents = (previous - stake) * creditCents;
  const label = !stake ? "Hoàn cược" : previous ? "Đổi mức cược" : "Đặt cược";
  const next = updateBalance(club, seat.memberId, at,
    [{ kind: "blackjack", label: "Blackjack phòng · " + label, changeCents }]);
  if (stake) {
    seat.stake = stake;
    seat.walletChangeCents = (seat.walletChangeCents ?? 0) + next.balanceCents - wallet.balanceCents;
  } else {
    delete seat.stake;
    delete seat.walletChangeCents;
  }
}

function closeExpiredBlackjackRooms(club: Club, at: number) {
  const rooms = club.games?.blackjackRooms;
  if (!rooms?.length) return false;
  let changed = false;
  for (let index = rooms.length - 1; index >= 0; index--) {
    const room = rooms[index];
    if (!blackjackRoomExpired(room, at)) continue;
    if (room.state === "waiting") {
      for (const seat of room.seats) {
        if (!seat.left && seat.stake && club.members.some(member => member.id === seat.memberId))
          reserveBlackjackRoomBet(club, seat, 0, at);
      }
    }
    rooms.splice(index, 1);
    changed = true;
  }
  return changed;
}

export function closeRetiredCardTables(club: Club, at: number) {
  const games = club.games;
  if (!games) return false;
  const members = new Set(club.members.map(member => member.id));
  const refund = (id: string, label: string, cents: number) => {
    if (cents > 0 && members.has(id)) updateBalance(club, id, at, [{ kind: "refund", label, changeCents: cents }]);
  };
  let changed = false;
  const baccarat = games.baccaratTable;
  if (baccarat?.phase === "betting" && Object.keys(baccarat.bets).length) {
    const bets = Object.values(baccarat.bets);
    baccarat.bets = {};
    for (const bet of bets) refund(bet.memberId, "Baccarat · Hoàn cược khi đóng bàn", bet.escrowedCents);
    changed = true;
  }
  for (const room of games.blackjackRooms ?? []) {
    if (room.state === "finished") continue;
    const waiting = room.state === "waiting";
    room.state = "finished";
    room.updatedAt = at;
    delete room.deadline;
    delete room.deck;
    for (const seat of room.seats) {
      const stake = seat.player ? blackjackTotalStake(seat.player) : waiting && !seat.left ? seat.stake ?? 0 : 0;
      delete seat.player;
      delete seat.stake;
      refund(seat.memberId, "Xì dách · Hoàn cược khi đóng bàn", stake * creditCents);
    }
    changed = true;
  }
  for (const [id, wallet] of Object.entries(games.wallets)) {
    if (!wallet.blackjack?.active) continue;
    const stake = blackjackTotalStake(wallet.blackjack.active);
    delete wallet.blackjack.active;
    refund(id, "Xì dách · Hoàn cược khi đóng bàn", stake * creditCents);
    changed = true;
  }
  return changed;
}

export function applyBlackjackRoomCommand(club: Club, memberId: string, command: BlackjackRoomCommand, at: number, deck?: BlackjackCard[]) {
  if (!club.members.some(member => member.id === memberId && member.active))
    throw new GameRuleError("Tài khoản đang tạm nghỉ", 403);
  const games: GamesState = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  closeExpiredBlackjackRooms(club, at);
  const rooms = games.blackjackRooms ??= [];
  const room = rooms.find(item => item.id === command.id);
  if (command.kind === "blackjackRoomCreate") {
    if (room?.creatorId === memberId) return;
    if (room) throw new GameRuleError("Mã phòng đã được sử dụng", 409);
    if (!canSitAtBlackjackTable(club, memberId)) throw new GameRuleError("Hãy hoàn tất bàn Blackjack hiện tại trước", 409);
    rooms.unshift({ id: command.id, creatorId: memberId, hostId: memberId, round: 1,
      state: "waiting", seats: [{ memberId }], updatedAt: at, turn: 0 });
    return;
  }
  if (!room) {
    if (command.kind === "blackjackRoomLeave") return;
    throw new GameRuleError("Phòng Blackjack đã đóng", 404);
  }
  const seat = room.seats.find(item => item.memberId === memberId);
  if (command.kind === "blackjackRoomJoin") {
    if (seat && !seat.left) return;
    const current = activeBlackjackRoom(rooms, memberId);
    if (current !== room && !canSitAtBlackjackTable(club, memberId))
      throw new GameRuleError("Hãy hoàn tất bàn Blackjack hiện tại trước", 409);
    if (seat) delete seat.left;
    else room.seats.push({ memberId });
    room.updatedAt = at;
    return;
  }
  if (command.kind === "blackjackRoomNext" && room.round === command.round + 1 && room.hostId === memberId) return;
  if (!("round" in command) || room.round !== command.round) throw new GameRuleError("Phòng đã chuyển sang ván mới", 409);
  if (command.kind === "blackjackRoomBet") {
    if (!seat || seat.left) throw new GameRuleError("Hãy vào phòng trước khi đặt cược", 403);
    const { stake, walletVersion, next } = command;
    if (!integerBetween(stake, 0, maxBlackjackWager)) throw new GameRuleError("Mức cược không hợp lệ");
    if (next) {
      if (room.state === "waiting") throw new GameRuleError("Phòng đang nhận cược cho ván sắp chơi", 409);
      if ((seat.nextStake ?? seat.stake ?? 0) === stake) return;
      seat.nextStake = stake;
      room.updatedAt = at;
      return;
    }
    if (room.state !== "waiting") throw new GameRuleError("Ván đã bắt đầu", 409);
    const held = seat.stake ?? 0;
    if (stake === held && (seat.nextStake ?? held) === stake) return;
    if (walletVersion !== walletFor(games, memberId).version)
      throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
    if (stake - held > maxBlackjackStake(club, memberId))
      throw new GameRuleError("Mức cược vượt số hạt dẻ có thể dùng");
    if (stake > 0 && !held && room.seats.filter(item => !!item.stake).length >= BLACKJACK_ROOM_CAPACITY)
      throw new GameRuleError("Ván này đã đủ 6 người đặt cược. Bạn có thể xem và chờ ván sau", 409);
    reserveBlackjackRoomBet(club, seat, stake, at);
    seat.nextStake = stake;
    room.updatedAt = at;
    return;
  }
  if (command.kind === "blackjackRoomLeave") {
    if (seat && !seat.left) removeBlackjackSeat(club, room, seat, at);
    return;
  }
  if (!seat || seat.left) throw new GameRuleError("Bạn chưa có mặt trong phòng", 403);
  if (command.kind === "blackjackRoomStart" || command.kind === "blackjackRoomNext") {
    if (memberId !== room.hostId) throw new GameRuleError("Chỉ chủ phòng có thể chia bài hoặc mở ván mới", 403);
    if (command.kind === "blackjackRoomNext") {
      if (room.state !== "finished") throw new GameRuleError("Ván hiện tại chưa kết thúc", 409);
      if (!canSitAtBlackjackTable(club, memberId)) throw new GameRuleError("Hãy hoàn tất bàn Blackjack hiện tại trước", 409);
      const continuing = room.seats.filter(item => !item.left && canSitAtBlackjackTable(club, item.memberId) &&
        club.members.some(member => member.id === item.memberId && member.active));
      room.seats = continuing.map(({ memberId, nextStake, stake }) => ({ memberId, nextStake: nextStake ?? stake }));
      room.round++;
      room.state = "waiting";
      room.turn = 0;
      room.updatedAt = at;
      delete room.dealer;
      delete room.lastMove;
      const priorBettors = new Set(continuing.filter(item => !!item.stake).map(item => item.memberId));
      const queue = [...room.seats.filter(item => priorBettors.has(item.memberId)),
        ...room.seats.filter(item => !priorBettors.has(item.memberId))];
      let placed = 0;
      for (const item of queue) {
        if (placed >= BLACKJACK_ROOM_CAPACITY) break;
        if (item.nextStake && item.nextStake <= maxBlackjackStake(club, item.memberId)) {
          reserveBlackjackRoomBet(club, item, item.nextStake, at);
          placed++;
        }
      }
      return;
    }
    if (room.state !== "waiting") return;
    const bettors = room.seats.filter(item => item.stake !== undefined && !item.left);
    if (!bettors.length) throw new GameRuleError("Cần ít nhất một người đặt cược trước khi chia bài");
    if (!deck) throw new Error("Máy chủ chưa xáo bộ bài Blackjack");
    const table = dealBlackjackTable(room.id + ":" + room.round, bettors.map(item => item.stake!), deck);
    room.deck = table.deck;
    room.dealer = table.dealer;
    bettors.forEach((item, index) => {
      item.player = table.players[index];
      item.player.walletChangeCents = item.walletChangeCents ?? 0;
    });
    room.state = "playing";
    room.turn++;
    room.updatedAt = at;
    advanceBlackjackRoom(club, room, at);
    return;
  }
  if (command.kind !== "blackjackRoomMove") throw new GameRuleError("Thao tác phòng không hợp lệ");
  const { turn, move } = command;
  if (room.lastMove?.turn === turn && room.lastMove.memberId === memberId && room.lastMove.move === move) return;
  if (room.state !== "playing" || room.turn !== turn || currentBlackjackSeat(room) !== seat ||
      (room.deadline !== undefined && room.deadline <= at))
    throw new GameRuleError("Đã đổi lượt hoặc ván đã kết thúc", 409);
  moveBlackjackPlayer(club, memberId, seat.player!, room.deck!, command, at, "Blackjack phòng");
  room.lastMove = { turn, move, memberId };
  room.turn++;
  room.updatedAt = at;
  advanceBlackjackRoom(club, room, at);
}

function trimFinishedRooms(games: GamesState) {
  const counts = new Map<string, number>();
  games.rooms.sort((a, b) => b.updatedAt - a.updatedAt);
  games.rooms = games.rooms.filter(room => {
    if (isLiveRoom(room)) return true;
    let keep = false;
    for (const id of [room.hostId, room.guestId]) {
      if (!id) continue;
      const count = counts.get(id) ?? 0;
      if (count < recentCount) keep = true;
      counts.set(id, count + 1);
    }
    return keep;
  });
}

function finishRoom(club: Club, room: XoRoom, at: number,
  status: "won" | "draw" | "cancelled", winnerId?: string, reason?: XoRoom["finishReason"]) {
  if (status === "won" && winnerId) {
    const prize = xoPrizeCents(room.stake);
    const opponent = winnerId === room.hostId ? room.guestId : room.hostId;
    const partnerId = cupidCreditPartnerId(club, winnerId);
    const profit = prize - room.stake * creditCents * (partnerId && partnerId === opponent ? 2 : 1);
    const { repaidCents } = updateCreditIncome(club, winnerId, at,
      [{ kind: "xo", label: "XO · Nhận thưởng thắng ván", changeCents: prize }], profit);
    if (repaidCents) room.winnerLoanRepaymentCents = repaidCents;
  } else if (status !== "won") {
    const returned = [{ kind: "xo" as const, label: "XO · Hoàn tiền cược", changeCents: room.stake * creditCents }];
    updateBalance(club, room.hostId, at, returned);
    if (room.guestId) updateBalance(club, room.guestId, at, returned);
  }
  room.status = status;
  room.winnerId = winnerId;
  room.finishReason = reason;
  room.updatedAt = at;
  if ((status === "won" || status === "draw") && !reason && room.guestId)
    trackGameTitleMatch(club, [room.hostId, room.guestId], "xo", winnerId);
  trimFinishedRooms(club.games!);
}

function closeExpiredXoRooms(club: Club, at: number) {
  const expired = (club.games?.rooms ?? []).filter(room => room.status === "waiting" && waitingRoomExpired(room, at));
  for (const room of expired) finishRoom(club, room, at, "cancelled", undefined, "expired");
  return expired.length > 0;
}

function reserveOffGameStake(club: Club, memberId: string, walletVersion: number, room: OffGameRoom, at: number) {
  const games = club.games!;
  const wallet = walletFor(games, memberId);
  if (walletVersion !== wallet.version) throw new OffGameError("Số dư vừa thay đổi, hãy kiểm tra lại mức cược", 409);
  if (wallet.balanceCents < room.stakeCents) throw new OffGameError("Bạn không đủ hạt dẻ để đặt cược", 409);
  const stake = BigInt(room.stakeCents);
  if (stake * BigInt(room.memberIds.length) > maxCreditBalance)
    throw new OffGameError("Quỹ phòng vượt giới hạn tính toán", 409);

  const priorRooms = games.offGameRooms;
  games.offGameRooms = [room, ...(priorRooms ?? []).filter(existing => existing.id !== room.id)];
  const partnerId = cupidCreditPartnerId(club, memberId);
  const fits = room.memberIds.every(id => {
    const debit = id === memberId || id === partnerId ? stake : zero;
    return creditHeadroom(club, id) + debit >= zero;
  });
  if (!fits) {
    games.offGameRooms = priorRooms;
    throw new OffGameError("Quỹ phòng vượt mức hạt dẻ có thể trả cho người chơi", 409);
  }
  updateBalance(club, memberId, at, [{ kind: "offGame", label: "Trò chơi off · Đặt cược", changeCents: -room.stakeCents }]);
}

function cancelOffGameRoom(club: Club, room: OffGameRoom, at: number) {
  room.status = "cancelled";
  room.updatedAt = at;
  room.revision++;
  for (const id of room.memberIds) {
    if (!club.members.some(member => member.id === id)) continue;
    updateBalance(club, id, at, [{ kind: "offGame", label: "Trò chơi off · Hoàn cược", changeCents: room.stakeCents }]);
  }
}

export function closeOffGameRooms(club: Club, at: number, scope: "expired" | "all" = "expired") {
  let changed = false;
  for (const room of club.games?.offGameRooms ?? []) {
    if (room.status !== "open" || (scope === "expired" && !waitingRoomExpired(room, at, room.memberIds.length > 1))) continue;
    cancelOffGameRoom(club, room, at);
    changed = true;
  }
  return changed;
}

export function settleExpiredWaitingBets(club: Club, now: number) {
  const closedXo = closeExpiredXoRooms(club, now);
  const closedOffGame = closeOffGameRooms(club, now);
  const closedBlackjack = closeExpiredBlackjackRooms(club, now);
  return closedXo || closedOffGame || closedBlackjack;
}

function settleOffGameRoom(club: Club, room: OffGameRoom, recipientIds: readonly string[], at: number) {
  const awards = splitOffGamePot(room.stakeCents * room.memberIds.length, recipientIds);
  room.status = "settled";
  room.updatedAt = at;
  room.revision++;
  room.awards = awards;

  const unpaid = new Map(awards.map(award => [award.memberId, award.amountCents]));
  for (const award of awards) {
    if (!unpaid.delete(award.memberId)) continue;
    const partner = cupidCreditPartnerId(club, award.memberId);
    const partnerShare = partner ? unpaid.get(partner) ?? 0 : 0;
    if (partnerShare && partner) unpaid.delete(partner);
    const gross = award.amountCents + partnerShare;
    const stake = room.stakeCents * (partner && room.memberIds.includes(partner) ? 2 : 1);
    updateCreditIncome(club, award.memberId, at,
      [{ kind: "offGame", label: "Trò chơi off · Nhận phần quỹ", changeCents: gross }], gross - stake);
  }
}

export function applyOffGameCommand(club: Club, memberId: string, command: OffGameCommand, at: number) {
  const actor = club.members.find(member => member.id === memberId);
  if (!actor || !canReceiveCredits(club, actor)) throw new OffGameError("Tài khoản không thể tham gia phòng", 403);
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  closeOffGameRooms(club, at);
  const room = games.offGameRooms?.find(item => item.id === command.id);

  if (command.kind === "create") {
    if (room) {
      if (room.hostId === memberId && room.stakeCents === command.stakeCents && room.title === command.title) return;
      throw new OffGameError("Mã phòng đã được dùng", 409);
    }
    reserveOffGameStake(club, memberId, command.walletVersion, {
      id: command.id, title: command.title, hostId: memberId, stakeCents: command.stakeCents,
      memberIds: [memberId], status: "open", revision: 1, updatedAt: at,
    }, at);
    return;
  }
  if (!room) throw new OffGameError("Không tìm thấy phòng", 404);
  if (command.kind === "join") {
    if (command.stakeCents !== room.stakeCents) throw new OffGameError("Mức cược không khớp với phòng", 409);
    if (room.memberIds.includes(memberId)) return;
    if (room.status !== "open") throw new OffGameError("Phòng đã kết thúc", 409);
    reserveOffGameStake(club, memberId, command.walletVersion, {
      ...room, memberIds: [...room.memberIds, memberId], revision: room.revision + 1, updatedAt: at,
    }, at);
    return;
  }
  if (room.hostId !== memberId) throw new OffGameError("Chỉ chủ phòng mới được chia quỹ hoặc hủy phòng", 403);
  if (command.kind === "cancel" && room.status === "cancelled") return;
  if (command.kind === "settle" && room.status === "settled" && room.awards?.length === command.recipientIds.length &&
    room.awards.every(award => command.recipientIds.includes(award.memberId))) return;
  if (room.status !== "open") throw new OffGameError("Phòng đã kết thúc", 409);
  if (room.revision !== command.roomRevision)
    throw new OffGameError("Quỹ phòng vừa thay đổi, hãy kiểm tra lại trước khi xác nhận", 409);

  if (command.kind === "cancel") {
    cancelOffGameRoom(club, room, at);
    return;
  }
  const selected = new Set(command.recipientIds);
  const recipients = room.memberIds.filter(id => selected.has(id));
  if (recipients.length !== selected.size || recipients.length === 0)
    throw new OffGameError("Chọn người nhận trong danh sách đã đặt cược của phòng", 409);
  settleOffGameRoom(club, room, recipients, at);
}

export function dropMemberFromGames(club: Club, memberId: string, erase = false, at = Date.now()) {
  if (club.cityGame?.rooms.length)
    removeCityMember(club.cityGame, memberId, at, club.games ? cityFunds(club, at) : undefined, erase);
  const games = club.games;
  if (!games) return;
  if (games.chessRooms) {
    games.chessRooms = games.chessRooms.filter(room => {
      if (room.hostId !== memberId && room.guestId !== memberId) return true;
      if (erase || !room.guestId) return false;
      if (!room.result) {
        room.result = { reason: "unavailable", winner: null };
        delete room.drawOfferedBy;
        room.version++;
        room.updatedAt = at;
      }
      return true;
    });
  }
  for (const room of games.offGameRooms ?? []) {
    if (room.status === "open" && room.memberIds.includes(memberId)) cancelOffGameRoom(club, room, at);
  }
  const room = liveRoomFor(games, memberId);
  if (room) finishRoom(club, room, at, "cancelled", undefined, "unavailable");
  if (!erase) settleBlackjack(club, memberId, at, true);
  settleBlackjackRoomsBeforeWalletChange(club, memberId, at);
  if (games.mysteryRooms?.length)
    removeMysteryMember(games.mysteryRooms, memberId, mysteryOptions(club, at), erase);
  pruneMysterySettlements(games);
  if (games.ludoRooms?.length)
    removeLudoMember(games.ludoRooms, memberId, at, ludoFunds(club, at), erase);
  if (games.tienLenRooms?.length)
    removeTienLenMember(games.tienLenRooms, memberId, at, tienLenFunds(club, at), erase);
  const baccaratSeat = games.baccaratTable && Object.hasOwn(games.baccaratTable.bets, memberId)
    ? games.baccaratTable.bets[memberId]
    : undefined;
  if (baccaratSeat) {
    if (baccaratSeat.escrowedCents > 0 && club.members.some(member => member.id === memberId)) {
      updateBalance(club, memberId, at,
        [{ kind: "baccarat", label: "Baccarat VIP · Hoàn cược", changeCents: baccaratSeat.escrowedCents }]);
    }
    delete games.baccaratTable!.bets[memberId];
  }
  for (const table of games.blackjackRooms ?? []) {
    const seat = table.seats.find(item => item.memberId === memberId);
    if (!seat) continue;
    if (erase) table.seats = table.seats.filter(item => item !== seat);
    else seat.left = true;
    if (table.hostId === memberId) table.hostId = table.seats.find(item => !item.left)?.memberId ?? table.hostId;
    if (erase && table.creatorId === memberId) table.creatorId = table.hostId;
  }
  trimBlackjackRooms(games);
  if (erase) {
    const memberName = club.members.find(member => member.id === memberId)?.name;
    if (games.lobbyHammer?.notice?.targetId === memberId) delete games.lobbyHammer.notice;
    delete games.wallets[memberId];
    games.rooms = games.rooms.filter(room => !isPlayer(room, memberId));
    if (games.offGameRooms) games.offGameRooms = games.offGameRooms.filter(room => !room.memberIds.includes(memberId));
    if (games.chat) {
      games.chat = games.chat.filter(msg => msg.memberId !== memberId);
      for (const message of games.chat) {
        if (message.mentions) message.mentions = message.mentions.filter(mention => mention.memberId !== memberId);
        if (message.mentionReadBy) message.mentionReadBy = message.mentionReadBy.filter(id => id !== memberId);
      }
    }
    if (games.dailyQuests) delete games.dailyQuests[memberId];
    if (games.gameTitles) delete games.gameTitles[memberId];
    if (games.exchangeReceipts) games.exchangeReceipts = games.exchangeReceipts.filter(row => row.memberId !== memberId);
    if (games.loanOperations) games.loanOperations = games.loanOperations.filter(row => row.memberId !== memberId);
    if (games.baccaratTable) {
      if (games.baccaratTable.currentResult?.settledBets) delete games.baccaratTable.currentResult.settledBets[memberId];
      if (games.baccaratTable.lastResult?.settledBets) delete games.baccaratTable.lastResult.settledBets[memberId];
      if (memberName) games.baccaratTable.recentWinners = games.baccaratTable.recentWinners.filter(item => item.name !== memberName);
    }
    if (games.mysterySettlements) {
      for (const entry of Object.values(games.mysterySettlements)) {
        delete entry.startChanges[memberId];
        if (entry.settled) {
          delete entry.settled.walletChanges[memberId];
          if (entry.settled.winnerId === memberId) delete entry.settled.winnerId;
        }
      }
    }
  }
}

export function gamesView(club: Club, memberId: string, revision: number, legacyOnly = false, now = Date.now()): GamesView {
  const games = club.games;
  const wallet = walletFor(games, memberId);
  const { balanceCents, version, spins, wheelProgress } = wallet;
  const activeMembers = new Set(club.members.filter(member => member.active).map(member => member.id));
  const rooms = (games?.rooms ?? []).filter(room => (!legacyOnly || xoSize(room) === 3) &&
    (room.status !== "waiting" || !waitingRoomExpired(room, now)));
  return {
    revision,
    wallet: { balanceCents, version, maxWheelStake: maxWheelStake(club, memberId),
      maxCoinflipStake: maxCoinflipStake(club, memberId) },
    openRooms: rooms.filter(room => room.status === "waiting" && activeMembers.has(room.hostId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(room => ({ id: room.id, hostId: room.hostId, stake: room.stake, size: xoSize(room) })),
    ownRooms: rooms.filter(room => isPlayer(room, memberId))
      .sort((a, b) => Number(isLiveRoom(b)) - Number(isLiveRoom(a)) || b.updatedAt - a.updatedAt)
      .slice(0, recentCount),
    spins,
    flips: wallet.flips ?? [],
    blackjack: blackjackView(club, memberId),
    blackjackRooms: blackjackRoomsView(club, memberId, now),
    cupidPartnerId: cupidCreditPartnerId(club, memberId),
    wheelProgress: { spins: wheelProgress?.spins ?? 0, pendingRefundCents: wheelRefundCents(wheelProgress?.netCredits) },
  };
}

function reserveXoStake(club: Club, memberId: string, stake: number, walletVersion: number, at: number) {
  const games = club.games!;
  const wallet = walletFor(games, memberId);
  if (walletVersion !== wallet.version) throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
  if (liveRoomFor(games, memberId)) throw new GameRuleError("Bạn đang có phòng XO", 409);
  if (wallet.balanceCents < stake * creditCents) throw new GameRuleError("Bạn không đủ hạt dẻ để đặt cược");
  const prizeReserve = BigInt(xoPrizeCents(stake)) * (creditPair(club, memberId) ? two : BigInt(1));
  if (creditHeadroom(club, memberId) < prizeReserve - BigInt(stake * creditCents))
    throw new GameRuleError("Mức cược vượt giới hạn tính toán");
  updateBalance(club, memberId, at, [{ kind: "xo", label: "XO · Đặt cược", changeCents: -stake * creditCents }]);
}

export function applyGameCommand(club: Club, memberId: string, command: GameCommand, at: number,
  wheelFactor?: WheelFactor): WheelSpin | undefined {
  if (!club.members.some(member => member.id === memberId && member.active))
    throw new GameRuleError("Tài khoản đang tạm nghỉ", 403);
  const games = club.games ??= { rooms: [], wallets: Object.create(null) as GamesState["wallets"] };
  if (command.kind === "spin" || command.kind === "autoSpin") {
    const auto = command.kind === "autoSpin";
    const wallet = walletFor(games, memberId);
    const previous = wallet.spins.find(spin => spin.id === command.id);
    if (previous) {
      if (previous.stake !== command.stake) throw new GameRuleError("Lượt quay đã dùng mức cược khác", 409);
      if (!!previous.auto !== auto) throw new GameRuleError("Lượt quay đã dùng chế độ khác", 409);
      return previous;
    }
    if (wallet.version !== command.walletVersion)
      throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
    if (command.stake > maxWheelStake(club, memberId))
      throw new GameRuleError("Bạn không đủ hạt dẻ cho mức cược này");
    if (wheelFactor === undefined) throw new Error("Máy chủ chưa chọn hệ số");
    const netCents = wheelNetCents(command.stake, wheelFactor);
    const progress = wallet.wheelProgress ?? emptyWheelProgress;
    const nextProgress = auto ? progress : {
      spins: progress.spins + 1,
      netCredits: progress.netCredits + netCents / creditCents,
    };
    const settleRefund = !auto && nextProgress.spins >= WHEEL_REFUND_EVERY;
    const refundCents = settleRefund ? wheelRefundCents(nextProgress.netCredits) : 0;
    const { wallet: next, repaidCents } = updateCreditIncome(club, memberId, at, [
      { kind: "wheel", label: `Vòng quay ×${wheelFactor}`, changeCents: netCents },
      { kind: "refund", label: "Hoàn cược vòng quay", changeCents: refundCents },
    ], netCents);
    if (!auto) next.wheelProgress = settleRefund ? emptyWheelProgress : nextProgress;
    const spin: WheelSpin = {
      id: command.id, at, stake: command.stake, factor: wheelFactor, netCents, balanceCents: next.balanceCents,
      ...(auto ? { auto: true as const } : {}),
      ...(refundCents ? { refundCents } : {}),
      ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
      ...(repaidCents || creditPair(club, memberId) ? { walletChangeCents: next.balanceCents - wallet.balanceCents } : {}),
    };
    next.spins = [spin, ...next.spins].slice(0, gameResultHistoryLimit);
    trackDailyQuest(club, memberId, "wheel", at);
    return spin;
  }
  closeExpiredXoRooms(club, at);
  const room = games.rooms.find(room => room.id === command.id);
  if (command.kind === "create") {
    if (room) {
      if (room.hostId === memberId && room.stake === command.stake) return;
      throw new GameRuleError("Phòng đã được tạo", 409);
    }
    reserveXoStake(club, memberId, command.stake, command.walletVersion, at);
    games.rooms.unshift({
      id: command.id, size: XO_BOARD_SIZE, hostId: memberId, stake: command.stake,
      moves: [], status: "waiting", updatedAt: at,
    });
    return;
  }
  if (command.kind === "join" && room) {
    if (room.guestId === memberId && room.stake === command.stake) return;
    if (room.status !== "waiting" || !club.members.some(member => member.id === room.hostId && member.active))
      throw new GameRuleError("Phòng đã có người hoặc đã đóng", 409);
    if (room.hostId === memberId) throw new GameRuleError("Bạn là người tạo phòng");
    if (room.stake !== command.stake) throw new GameRuleError("Mức cược của phòng đã thay đổi", 409);
    reserveXoStake(club, memberId, room.stake, command.walletVersion, at);
    room.guestId = memberId;
    room.status = "playing";
    room.updatedAt = at;
    return;
  }
  if (!room || !isPlayer(room, memberId)) throw new GameRuleError("Không tìm thấy phòng XO", 404);
  if (command.kind === "cancel") {
    if (room.status === "cancelled") return;
    if (room.status !== "waiting" || room.hostId !== memberId)
      throw new GameRuleError("Chỉ có thể hủy phòng khi đang chờ người chơi", 409);
    finishRoom(club, room, at, "cancelled");
    return;
  }
  const mark = room.hostId === memberId ? "X" : "O";
  if (command.kind === "surrender") {
    const opponent = mark === "X" ? room.guestId : room.hostId;
    if (room.finishReason === "surrender" && room.winnerId === opponent) return;
    if (room.status !== "playing" || !opponent) throw new GameRuleError("Ván XO đã kết thúc", 409);
    finishRoom(club, room, at, "won", opponent, "surrender");
    return;
  }
  if (command.kind !== "move") throw new GameRuleError("Không tìm thấy phòng XO", 404);
  const size = xoSize(room);
  if (command.cell >= size * size) throw new GameRuleError("Ô đánh nằm ngoài bàn cờ");
  if (room.moves[command.turn] === command.cell && markOnTurn(command.turn) === mark) return;
  if (room.status !== "playing" || room.moves.length !== command.turn || markOnTurn(command.turn) !== mark)
    throw new GameRuleError("Đã đổi lượt hoặc ván XO đã kết thúc", 409);
  if (room.moves.includes(command.cell)) throw new GameRuleError("Ô này đã được đánh", 409);
  room.moves.push(command.cell);
  room.updatedAt = at;
  trackDailyQuest(club, memberId, "xo", at);
  if (xoWinningLine(xoBoard(room.moves, size), size, command.cell)) finishRoom(club, room, at, "won", memberId);
  else if (room.moves.length === size * size) finishRoom(club, room, at, "draw");
}

export function trackDailyQuest(club: Club, memberId: string, metric: DailyQuestGame | "chat", now: number) {
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const store = games.dailyQuests ??= Object.create(null) as Record<string, StoredDailyQuestState>;
  const bucket = recordDailyQuestMetric(store, memberId, metric, now);
  if (metric !== "chat") {
    const titles = games.gameTitles ??= Object.create(null) as Record<string, GameTitleProgress>;
    const progress = titles[memberId] ??= newGameTitleProgress();
    if (!progress.played.includes(metric)) progress.played.push(metric);
  }
  awardDailyQuestEventPoint(club, memberId, bucket, now);
}

export function dailyQuestsView(club: Club, memberId: string, now: number): DailyQuestsView {
  const member = club.members.find(item => item.id === memberId);
  const canClaim = !!member && canReceiveCredits(club, member);
  const stored = club.games?.dailyQuests && Object.hasOwn(club.games.dailyQuests, memberId)
    ? club.games.dailyQuests[memberId]
    : undefined;
  const view = buildDailyQuestsView(stored, creditWalletBalance(club, memberId), canClaim, now);
  const event = dailyQuestEventView(club, memberId, view.day);
  return event ? { ...view, event } : view;
}

export function applyDailyQuestCommand(
  club: Club,
  memberId: string,
  command: DailyQuestCommand,
  now: number,
): DailyQuestClaimReceipt {
  const member = club.members.find(item => item.id === memberId && item.active);
  if (!member || !canReceiveCredits(club, member)) {
    throw new DailyQuestError("Tài khoản chưa thể nhận thưởng nhiệm vụ hạt dẻ", 403);
  }
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const store = games.dailyQuests ??= Object.create(null) as Record<string, StoredDailyQuestState>;
  const bucket = ensureDailyQuestBucket(store, memberId, now);
  const view = buildDailyQuestsView(bucket, creditWalletBalance(club, memberId), true, now);

  let toClaim = view.quests.filter(q => q.claimable);
  if (command.kind === "claim") {
    const target = view.quests.find(q => q.id === command.questId);
    if (!target) {
      throw new DailyQuestError("Không tìm thấy nhiệm vụ này hôm nay", 404);
    }
    if (target.claimed) {
      throw new DailyQuestError("Bạn đã nhận thưởng nhiệm vụ này hôm nay rồi", 409);
    }
    if (!target.completed) {
      throw new DailyQuestError("Hãy hoàn thành đủ mục tiêu trước khi nhận thưởng", 409);
    }
    if (!target.claimable) {
      throw new DailyQuestError("Bạn đã đạt giới hạn tối đa 2.000 hạt dẻ nhiệm vụ hôm nay", 409);
    }
    toClaim = [target];
  } else if (toClaim.length === 0 && !view.rewardAdjustmentCents) {
    if (bucket.claimedCents >= DAILY_QUEST_MAX_CENTS) {
      throw new DailyQuestError("Bạn đã đạt giới hạn tối đa 2.000 hạt dẻ nhiệm vụ hôm nay", 409);
    }
    throw new DailyQuestError("Chưa có nhiệm vụ nào sẵn sàng để nhận thưởng", 409);
  }

  const totalRewardCents = toClaim.reduce((sum, q) => sum + q.rewardCredits * creditCents, view.rewardAdjustmentCents);
  if (bucket.claimedCents + totalRewardCents > DAILY_QUEST_MAX_CENTS) {
    throw new DailyQuestError("Bạn đã đạt giới hạn tối đa 2.000 hạt dẻ nhiệm vụ hôm nay", 409);
  }
  if (BigInt(totalRewardCents) > creditHeadroom(club, memberId)) {
    throw new DailyQuestError("Số dư sẽ vượt giới hạn ví hạt dẻ", 409);
  }

  for (const quest of toClaim) {
    if (!bucket.claimedIds.includes(quest.id)) {
      bucket.claimedIds.push(quest.id);
    }
  }
  bucket.claimedCents += totalRewardCents;

  const movements: CreditMovement[] = toClaim.map(quest => ({
    kind: "quest",
    label: `Nhiệm vụ hằng ngày · ${quest.title}`,
    changeCents: quest.rewardCredits * creditCents,
  }));
  if (view.rewardAdjustmentCents) movements.push({
    kind: "quest", label: "Nhiệm vụ hằng ngày · Bổ sung thưởng đã nhận", changeCents: view.rewardAdjustmentCents,
  });
  const { repaidCents } = updateCreditIncome(club, memberId, now, movements, totalRewardCents);

  return {
    claimedIds: toClaim.map(q => q.id),
    claimedCredits: Math.floor(totalRewardCents / creditCents),
    claimedCents: totalRewardCents,
    ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
  };
}

export type PlinkoView = {
  revision: number;
  balanceCents: number;
  walletVersion: number;
  maxStakeByMode: Record<string, number>;
  cupidPartnerId?: string;
  recent: PlinkoRecentItem[];
  refundProgress: { manualDrops: number; pendingRefundCents: number };
};

export function maxPlinkoStake(
  club: Club,
  memberId: string,
  rows: PlinkoRows,
  risk: PlinkoRisk,
  count = 1,
): number {
  const safeCount = Math.max(1, Math.min(PLINKO_MAX_BALLS, Math.floor(count)));
  const balanceCents = BigInt(creditWalletBalance(club, memberId));
  const maxByBalance = balanceCents / BigInt(creditCents * safeCount);
  const maxMult = plinkoMaxMultiplier(rows, risk);
  const worstNetPerBall = BigInt(Math.max(1, plinkoBallPayoutCents(1, maxMult) - creditCents));
  const pairMultiplier = creditPair(club, memberId) ? two : BigInt(1);
  const headroom = creditHeadroom(club, memberId);
  const maxByHeadroom = headroom > zero
    ? headroom / (worstNetPerBall * BigInt(safeCount) * pairMultiplier)
    : zero;
  const maxByCap = BigInt(maxBalance) / BigInt(plinkoBallPayoutCents(1, maxMult) * safeCount);
  const smallest = [maxByBalance, maxByHeadroom, maxByCap].reduce((a, b) => (a < b ? a : b));
  return smallest > zero ? Number(smallest) : 0;
}

export function plinkoView(club: Club, memberId: string, revision: number): PlinkoView {
  const wallet = walletFor(club.games, memberId);
  const maxStakeByMode: Record<string, number> = {};
  for (const rows of PLINKO_ROWS) {
    for (const risk of PLINKO_RISKS) {
      maxStakeByMode[`${rows}:${risk}`] = maxPlinkoStake(club, memberId, rows, risk, 1);
    }
  }
  const cupidPartnerId = cupidCreditPartnerId(club, memberId);
  return {
    revision,
    balanceCents: creditWalletBalance(club, memberId),
    walletVersion: wallet.version,
    maxStakeByMode,
    ...(cupidPartnerId ? { cupidPartnerId } : {}),
    recent: wallet.plinko ?? [],
    refundProgress: {
      manualDrops: wallet.plinkoRefund?.manualDrops ?? 0,
      pendingRefundCents: Number(plinkoRefundCents(wallet.plinkoRefund?.netCents)),
    },
  };
}

export function applyPlinkoDrop(
  club: Club,
  memberId: string,
  command: PlinkoCommand,
  at: number,
  drawBit?: () => 0 | 1,
): PlinkoDropBatch {
  const member = club.members.find(item => item.id === memberId && item.active);
  if (!member || !canReceiveCredits(club, member)) {
    throw new GameRuleError("Tài khoản chưa thể chơi Plinko hạt dẻ", 403);
  }
  const games = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const wallet = walletFor(games, memberId);

  const previous = wallet.plinko?.find(item => item.id === command.id);
  if (previous) {
    if (
      previous.stake !== command.stake ||
      previous.count !== command.count ||
      previous.rows !== command.rows ||
      previous.risk !== command.risk ||
      previous.mode !== command.mode
    ) {
      throw new GameRuleError("Lượt thả Plinko đã dùng cấu hình khác", 409);
    }
    return { ...previous, walletVersion: wallet.version, balls: [] };
  }

  if (wallet.version !== command.walletVersion) {
    throw new GameRuleError("Số dư đã thay đổi, kiểm tra lại mức cược", 409);
  }

  const totalStakeCents = BigInt(command.stake) * BigInt(command.count) * BigInt(creditCents);
  const beforeBalance = creditWalletBalance(club, memberId);
  if (totalStakeCents > BigInt(beforeBalance)) {
    throw new GameRuleError("Bạn không đủ hạt dẻ cho lượt thả xu này", 409);
  }

  const maxMult = plinkoMaxMultiplier(command.rows, command.risk);
  const worstGrossCents = BigInt(command.count) * BigInt(plinkoBallPayoutCents(command.stake, maxMult));
  const worstNetCents = worstGrossCents - totalStakeCents;
  const pairMultiplier = creditPair(club, memberId) ? two : BigInt(1);
  if (worstNetCents > zero && worstNetCents * pairMultiplier > creditHeadroom(club, memberId)) {
    throw new GameRuleError("Mức cược vượt giới hạn thưởng tối đa", 400);
  }

  const outcome = resolvePlinkoBatch(command.stake, command.count, command.rows, command.risk, drawBit);
  const label = outcome.netCents > 0
    ? `Plinko ${command.rows} tầng · ${command.count} xu (Đỉnh ×${outcome.maxMultiplier})`
    : `Plinko ${command.rows} tầng · Thả ${command.count} xu`;
  const movements: CreditMovement[] = outcome.netCents !== 0
    ? [{ kind: "plinko", label, changeCents: outcome.netCents }]
    : [];

  // Earlier clients send the same command for manual and automatic drops.
  const manual = command.mode === "manual";
  const progress = wallet.plinkoRefund;
  const manualDrops = (progress?.manualDrops ?? 0) + 1;
  const cycleNetCents = BigInt(progress?.netCents ?? 0) + BigInt(outcome.netCents);
  const closesCycle = manual && manualDrops >= PLINKO_REFUND_EVERY;
  const refundCents = closesCycle ? Number(plinkoRefundCents(cycleNetCents)) : 0;
  if (refundCents > 0) movements.push({ kind: "refund", label: "Hoàn cược Plinko", changeCents: refundCents });

  const { wallet: next, repaidCents } = updateCreditIncome(club, memberId, at, movements, outcome.netCents);
  if (manual) next.plinkoRefund = closesCycle ? undefined : { manualDrops, netCents: cycleNetCents.toString() };
  const recentEntry: PlinkoRecentItem = {
    id: command.id,
    at,
    rows: command.rows,
    risk: command.risk,
    stake: command.stake,
    count: command.count,
    totalStakeCents: outcome.totalStakeCents,
    totalPayoutCents: outcome.totalPayoutCents,
    netCents: outcome.netCents,
    maxMultiplier: outcome.maxMultiplier,
    balanceCents: next.balanceCents,
    buckets: outcome.balls.map(b => b.bucket),
    multipliers: outcome.balls.map(b => b.multiplier),
    ...(command.mode ? { mode: command.mode } : {}),
    ...(refundCents ? { refundCents } : {}),
    ...(repaidCents ? { loanRepaymentCents: repaidCents } : {}),
    ...(refundCents || repaidCents || creditPair(club, memberId) ? { walletChangeCents: next.balanceCents - beforeBalance } : {}),
  };
  next.plinko = [recentEntry, ...(wallet.plinko ?? [])].slice(0, PLINKO_RECENT_LIMIT);

  return {
    ...recentEntry,
    walletVersion: next.version,
    balls: outcome.balls,
  };
}
