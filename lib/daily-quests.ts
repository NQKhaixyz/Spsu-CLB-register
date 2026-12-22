import { isRetiredGame, MYSTERY_BOX_GAME_TITLE, WHEEL_GAME_TITLE } from "./games-availability";

export const DAILY_QUEST_MAX_CREDITS = 2_000;
export const DAILY_QUEST_MAX_CENTS = DAILY_QUEST_MAX_CREDITS * 100;
export const DAILY_GAME_QUEST_COUNT = 5;
const rotatingGameQuestsFrom = "2026-12-07";
const fullQuestRewardsFrom = "2026-12-08";
const retiredGamesFrom = "2026-12-09";
const wheelQuestsResumeFrom = "2026-12-23";

export const DAILY_QUEST_GAMES = [
  "tien-len",
  "co-ca-ngua",
  "nhip-pho",
  "baccarat",
  "blackjack",
  "mystery-box",
  "xo",
  "coinflip",
  "wheel",
] as const;

const partyQuestGames = ["noi-tu", "meo-san-ca"] as const;
const questGames = [...DAILY_QUEST_GAMES, ...partyQuestGames];
export type DailyQuestGame = (typeof DAILY_QUEST_GAMES | typeof partyQuestGames)[number];
const questGameUnavailable = (game: string, day: string) =>
  isRetiredGame(game) || (game === "wheel" && day < wheelQuestsResumeFrom);
export type DailyQuestMetric = DailyQuestGame | "chat" | "distinctGames";
export type DailyQuestDestination = DailyQuestGame | "chat";
export type DailyQuestAccent = "sky" | "peach" | "mint" | "berry" | "honey" | "lavender";

export class DailyQuestError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type StoredDailyQuestState = {
  day: string;
  counts: Partial<Record<DailyQuestMetric, number>>;
  playedGames: DailyQuestGame[];
  claimedIds: string[];
  claimedCents: number;
};

export type DailyQuestDefinition = {
  id: string;
  metric: DailyQuestMetric;
  game: DailyQuestDestination | "all";
  category: "game" | "social" | "milestone";
  title: string;
  description: string;
  target: number;
  rewardCredits: number;
  badge: string;
  accent: DailyQuestAccent;
};

export type DailyQuestItemView = DailyQuestDefinition & {
  progress: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
};

export type DailyQuestsView = {
  day: string;
  resetAt: number;
  serverNow: number;
  balanceCents: number;
  maxCredits: number;
  earnedCredits: number;
  earnedCents: number;
  remainingCredits: number;
  readyCount: number;
  readyCredits: number;
  rewardAdjustmentCents: number;
  completedCount: number;
  totalCount: number;
  playedGames: DailyQuestGame[];
  allGames: readonly DailyQuestGame[];
  quests: DailyQuestItemView[];
  canClaim: boolean;
  event?: {
    name: string;
    startDate: string;
    endDate: string;
    pointsPerDay: number;
    maxPoints: number;
    earnedPoints: number;
    awardedToday: boolean;
  };
};

export type DailyQuestCommand =
  | { kind: "claim"; questId: string }
  | { kind: "claimAll" };

export type DailyQuestClaimReceipt = {
  claimedIds: string[];
  claimedCredits: number;
  claimedCents: number;
  loanRepaymentCents?: number;
};

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1_000;
const DAY_MS = 86_400_000;
const validGames = new Set<string>([...DAILY_QUEST_GAMES, ...partyQuestGames]);

export function vietnamDayKey(at: number): string {
  return new Date(at + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

export function nextVietnamMidnightMs(at: number): number {
  const shiftedDay = Math.floor((at + VIETNAM_OFFSET_MS) / DAY_MS) + 1;
  return shiftedDay * DAY_MS - VIETNAM_OFFSET_MS;
}

function hashDay(day: string): number {
  let h = 2166136261;
  for (let i = 0; i < day.length; i++) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

type Variant = { title: string; description: string; target: number };

const GAME_QUEST_TEMPLATES: readonly {
  id: string;
  metric: DailyQuestGame;
  game: DailyQuestGame;
  rewardCredits: number;
  badge: string;
  accent: DailyQuestAccent;
  variants: readonly Variant[];
}[] = [
  {
    id: "tien-len-play",
    metric: "tien-len",
    game: "tien-len",
    rewardCredits: 150,
    badge: "Tiến Lên",
    accent: "sky",
    variants: [
      { title: "Cao thủ 13 lá", description: "Ra bài hợp lệ 3 lượt trong Tiến Lên Miền Nam (Bot hoặc Phòng cược)", target: 3 },
      { title: "Săn Heo cùng Cáo Nhỏ", description: "Đánh 4 lượt bài hợp lệ trong Tiến Lên Miền Nam hôm nay", target: 4 },
    ],
  },
  {
    id: "co-ca-ngua-roll",
    metric: "co-ca-ngua",
    game: "co-ca-ngua",
    rewardCredits: 150,
    badge: "Cá Ngựa",
    accent: "peach",
    variants: [
      { title: "Đua ngựa sao vàng", description: "Tung xúc xắc 4 lượt trong Cờ Cá Ngựa Cute", target: 4 },
      { title: "Nước rút về chuồng", description: "Thực hiện 5 lượt tung xúc xắc trong Cờ Cá Ngựa Cute", target: 5 },
    ],
  },
  {
    id: "nhip-pho-roll",
    metric: "nhip-pho",
    game: "nhip-pho",
    rewardCredits: 150,
    badge: "Phố Mèo",
    accent: "mint",
    variants: [
      { title: "Dạo bước Phố Mèo", description: "Tung xúc xắc 3 lượt trong Phố Mèo Tỷ Phú", target: 3 },
      { title: "Chủ nhà đèn lồng", description: "Tung xúc xắc 4 lượt dạo quanh Phố Mèo Tỷ Phú", target: 4 },
    ],
  },
  {
    id: "baccarat-bet",
    metric: "baccarat",
    game: "baccarat",
    rewardCredits: 150,
    badge: "Baccarat 20s",
    accent: "berry",
    variants: [
      { title: "Cổ vũ Cánh Cụt & Sóc Nâu", description: "Tham gia đặt cược và hoàn tất 2 ván Baccarat LIVE 20s", target: 2 },
      { title: "Soi cầu Đường Lớn", description: "Hoàn tất 3 ván có đặt cược trên bàn Baccarat 20s", target: 3 },
    ],
  },
  {
    id: "blackjack-hand",
    metric: "blackjack",
    game: "blackjack",
    rewardCredits: 150,
    badge: "Xì Dách",
    accent: "honey",
    variants: [
      { title: "Thử vận may 21 điểm", description: "Hoàn tất 2 ván Xì Dách cùng Sóc Nâu (Solo hoặc Phòng)", target: 2 },
      { title: "Tiệc bài Sóc Nâu", description: "Hoàn tất 3 ván Xì Dách Sóc Nâu hôm nay", target: 3 },
    ],
  },
  {
    id: "roulette-shot",
    metric: "mystery-box",
    game: "mystery-box",
    rewardCredits: 150,
    badge: MYSTERY_BOX_GAME_TITLE,
    accent: "lavender",
    variants: [
      { title: "Bữa tiệc 12 hộp", description: `Mở 2 hộp trong ${MYSTERY_BOX_GAME_TITLE}`, target: 2 },
      { title: "Nhà khám phá", description: `Mở 3 hộp trong ${MYSTERY_BOX_GAME_TITLE}`, target: 3 },
    ],
  },
  {
    id: "xo-move",
    metric: "xo",
    game: "xo",
    rewardCredits: 150,
    badge: "Cờ XO",
    accent: "sky",
    variants: [
      { title: "Nước cờ gỗ xinh", description: "Đánh 4 nước đi trên bàn Cờ XO Gỗ Xinh", target: 4 },
      { title: "Chiến thuật 5 quân", description: "Đánh 5 nước đi trong Cờ XO Gỗ Xinh cùng bạn bè", target: 5 },
    ],
  },
  {
    id: "coinflip-flip",
    metric: "coinflip",
    game: "coinflip",
    rewardCredits: 120,
    badge: "Tung Xu",
    accent: "honey",
    variants: [
      { title: "Tung xu cầu vồng", description: "Tung đồng xu 3 lần trong Tung Xu Cầu Vồng", target: 3 },
      { title: "Bắt trọn ánh cầu vồng", description: "Thực hiện 4 lượt Tung Xu Cầu Vồng hôm nay", target: 4 },
    ],
  },
  {
    id: "wheel-spin",
    metric: "wheel",
    game: "wheel",
    rewardCredits: 120,
    badge: WHEEL_GAME_TITLE,
    accent: "mint",
    variants: [
      { title: "Vòng quay rực rỡ", description: `Quay 3 lượt trong ${WHEEL_GAME_TITLE}`, target: 3 },
      { title: "Săn hệ số ×6", description: `Quay 4 lượt trong ${WHEEL_GAME_TITLE} hôm nay`, target: 4 },
    ],
  },
  {
    id: "noi-tu-word",
    metric: "noi-tu",
    game: "noi-tu",
    rewardCredits: 400,
    badge: "Nối từ",
    accent: "mint",
    variants: [
      { title: "Nối từ cùng bạn", description: "Nối đúng 3 cụm từ", target: 3 },
      { title: "Tiếp nối", description: "Nối đúng 4 cụm từ", target: 4 },
    ],
  },
  {
    id: "meo-san-ca-draw",
    metric: "meo-san-ca",
    game: "meo-san-ca",
    rewardCredits: 400,
    badge: "Mèo săn cá",
    accent: "honey",
    variants: [
      { title: "Ra khơi", description: "Rút 3 thẻ trong Mèo săn cá", target: 3 },
      { title: "Giỏ cá của mèo", description: "Rút 4 thẻ trong Mèo săn cá", target: 4 },
    ],
  },
];

const CHAT_VARIANTS: readonly Variant[] = [
  { title: "Rủ hội cùng vui", description: "Gửi 2 tin nhắn rủ bạn bè trong Chat", target: 2 },
  { title: "Tiếng nói Muôn Màu", description: "Gửi 3 tin nhắn giao lưu ở Chat", target: 3 },
];

export function dailyQuestsForDay(day: string, stored?: StoredDailyQuestState): DailyQuestDefinition[] {
  const seed = hashDay(day);
  const all: DailyQuestDefinition[] = GAME_QUEST_TEMPLATES.map((tpl, idx) => {
    const pick = tpl.variants[(seed + idx) % tpl.variants.length];
    return {
      id: tpl.id,
      metric: tpl.metric,
      game: tpl.game,
      category: "game",
      title: pick.title,
      description: pick.description,
      target: pick.target,
      rewardCredits: tpl.rewardCredits,
      badge: tpl.badge,
      accent: tpl.accent,
    };
  });
  const quests = all.slice(0, DAILY_QUEST_GAMES.length);

  // Keep the original set for historical challenge scoring. Rotate five games each new day.
  if (day >= rotatingGameQuestsFrom) {
    const elapsed = (Date.parse(day) - Date.parse(rotatingGameQuestsFrom)) / DAY_MS;
    const pool = day > retiredGamesFrom ? all.filter(quest => !questGameUnavailable(quest.game, day)) : quests;
    const start = (elapsed * DAILY_GAME_QUEST_COUNT) % pool.length;
    const ordered = [...pool.slice(start), ...pool.slice(0, start)];
    let selected = ordered.slice(0, DAILY_GAME_QUEST_COUNT);
    if (day === retiredGamesFrom) {
      const today = stored?.day === day ? stored : undefined;
      const unavailable = (game: string) => game === "nhip-pho" || questGameUnavailable(game, day);
      // Keep completed or claimed tasks on the day the catalog changes.
      selected = [
        ...selected.filter(quest => !unavailable(quest.game) || today?.claimedIds.includes(quest.id) ||
          (today?.counts[quest.metric] ?? 0) >= quest.target),
        ...[...ordered.slice(DAILY_GAME_QUEST_COUNT), ...all.slice(quests.length)].filter(quest => !unavailable(quest.game)),
      ].slice(0, DAILY_GAME_QUEST_COUNT);
    }
    return day < fullQuestRewardsFrom ? selected : selected.map(quest => ({
      ...quest, rewardCredits: DAILY_QUEST_MAX_CREDITS / DAILY_GAME_QUEST_COUNT,
    }));
  }

  const chatPick = CHAT_VARIANTS[(seed + 9) % CHAT_VARIANTS.length];
  quests.push({
    id: "chat-say",
    metric: "chat",
    game: "chat",
    category: "social",
    title: chatPick.title,
    description: chatPick.description,
    target: chatPick.target,
    rewardCredits: 60,
    badge: "Chat",
    accent: "peach",
  });

  quests.push({
    id: "explorer-5",
    metric: "distinctGames",
    game: "all",
    category: "milestone",
    title: "Khám phá 5 trò chơi",
    description: "Tham gia hành động ở ít nhất 5 trò chơi khác nhau hôm nay",
    target: 5,
    rewardCredits: 200,
    badge: "Mốc 5/9",
    accent: "sky",
  });

  quests.push({
    id: "grand-master-9",
    metric: "distinctGames",
    game: "all",
    category: "milestone",
    title: "Chinh phục trọn 9 trò!",
    description: "Chơi qua đủ cả 9 trò chơi thú cưng 3D trong ngày hôm nay",
    target: DAILY_QUEST_GAMES.length,
    rewardCredits: 450,
    badge: "Đủ 9/9 trò",
    accent: "berry",
  });

  return quests;
}

export function ensureDailyQuestBucket(
  store: Record<string, StoredDailyQuestState>,
  memberId: string,
  now: number,
): StoredDailyQuestState {
  const day = vietnamDayKey(now);
  const existing = Object.hasOwn(store, memberId) ? store[memberId] : undefined;
  if (existing && existing.day === day) {
    return existing;
  }
  const fresh: StoredDailyQuestState = {
    day,
    counts: {},
    playedGames: [],
    claimedIds: [],
    claimedCents: 0,
  };
  store[memberId] = fresh;
  return fresh;
}

export function recordDailyQuestMetric(
  store: Record<string, StoredDailyQuestState>,
  memberId: string,
  metric: DailyQuestGame | "chat",
  now: number,
  amount = 1,
): StoredDailyQuestState {
  const bucket = ensureDailyQuestBucket(store, memberId, now);
  const step = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 1;
  bucket.counts[metric] = Math.min(999, (bucket.counts[metric] ?? 0) + step);
  if (validGames.has(metric)) {
    const game = metric as DailyQuestGame;
    if (!bucket.playedGames.includes(game)) {
      bucket.playedGames.push(game);
    }
  }
  return bucket;
}

export function buildDailyQuestsView(
  stored: StoredDailyQuestState | undefined,
  balanceCents: number,
  canClaim: boolean,
  now: number,
): DailyQuestsView {
  const day = vietnamDayKey(now);
  const active = stored && stored.day === day ? stored : undefined;
  const defs = dailyQuestsForDay(day, active);
  const playedGames = active ? active.playedGames.filter((g): g is DailyQuestGame => validGames.has(g)) : [];
  const claimedSet = new Set(active?.claimedIds ?? []);
  const earnedCents = Math.min(DAILY_QUEST_MAX_CENTS, Math.max(0, active?.claimedCents ?? 0));
  const earnedCredits = Math.floor(earnedCents / 100);
  const unclaimedCredits = defs.reduce((sum, quest) => sum + (claimedSet.has(quest.id) ? 0 : quest.rewardCredits), 0);
  const maxCredits = day >= fullQuestRewardsFrom ? DAILY_QUEST_MAX_CREDITS :
    Math.min(DAILY_QUEST_MAX_CREDITS, earnedCredits + unclaimedCredits);
  const remainingCredits = maxCredits - earnedCredits;
  const rewardAdjustmentCents = canClaim && day >= fullQuestRewardsFrom
    ? Math.max(0, DAILY_QUEST_MAX_CENTS - unclaimedCredits * 100 - earnedCents) : 0;

  const quests: DailyQuestItemView[] = defs.map(def => {
    const rawProgress = questProgress(active, def.metric, playedGames.length);
    const progress = Math.min(def.target, Math.max(0, rawProgress));
    const completed = rawProgress >= def.target;
    const claimed = claimedSet.has(def.id);
    const withinCap = earnedCents + def.rewardCredits * 100 <= DAILY_QUEST_MAX_CENTS;
    const claimable = canClaim && completed && !claimed && withinCap;
    return {
      ...def,
      progress,
      completed,
      claimed,
      claimable,
    };
  });

  const ready = quests.filter(q => q.claimable);
  return {
    day,
    resetAt: nextVietnamMidnightMs(now),
    serverNow: now,
    balanceCents,
    maxCredits,
    earnedCredits,
    earnedCents,
    remainingCredits,
    readyCount: ready.length,
    readyCredits: Math.min(remainingCredits, ready.reduce((sum, q) => sum + q.rewardCredits, rewardAdjustmentCents / 100)),
    rewardAdjustmentCents,
    completedCount: quests.filter(q => q.completed).length,
    totalCount: quests.length,
    playedGames,
    allGames: day >= retiredGamesFrom ? questGames.filter(game => !questGameUnavailable(game, day)) : DAILY_QUEST_GAMES,
    quests,
    canClaim,
  };
}

function questProgress(stored: StoredDailyQuestState | undefined, metric: DailyQuestMetric, playedGameCount: number) {
  return metric === "distinctGames" ? playedGameCount : stored?.counts[metric] ?? 0;
}

export function allDailyQuestsCompleted(stored: StoredDailyQuestState) {
  const playedGameCount = stored.playedGames.filter(game => validGames.has(game)).length;
  return dailyQuestsForDay(stored.day, stored).every(quest => questProgress(stored, quest.metric, playedGameCount) >= quest.target);
}

export function parseDailyQuestCommand(body: unknown): DailyQuestCommand {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new DailyQuestError("Thao tác nhiệm vụ không hợp lệ", 400);
  }
  const data = body as Record<string, unknown>;
  if (data.kind === "claimAll") {
    return { kind: "claimAll" };
  }
  if (data.kind === "claim") {
    if (typeof data.questId !== "string" || !data.questId || data.questId.length > 64) {
      throw new DailyQuestError("Mã nhiệm vụ không hợp lệ", 400);
    }
    return { kind: "claim", questId: data.questId };
  }
  throw new DailyQuestError("Thao tác nhiệm vụ không hợp lệ", 400);
}
