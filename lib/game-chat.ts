import type { Club } from "./club";
import { recordDailyQuestMetric, type StoredDailyQuestState } from "./daily-quests";
import type { GamesState } from "./games";

export const GAME_CHAT_MAX_LENGTH = 280;
export const GAME_CHAT_HISTORY_LIMIT = 80;
export const GAME_CHAT_QUICK_REACTIONS = ["🐧", "🐿️", "🔥", "🎉", "😂", "👏", "🃏", "🎲"] as const;
export const GAME_CHAT_GAMES = [
  "games",
  "nhip-pho",
  "co-ca-ngua",
  "tien-len",
  "baccarat",
  "blackjack",
  "mystery-box",
  "xo",
  "coinflip",
  "wheel",
  "plinko",
] as const;

export type GameChatGame = typeof GAME_CHAT_GAMES[number];

export class GameChatError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type GameChatMessage = {
  id: string;
  memberId: string;
  memberName: string;
  avatarId?: string;
  game?: string;
  text: string;
  at: number;
};

export type GameChatView = {
  messages: GameChatMessage[];
  serverNow: number;
};

export type GameChatCommand = {
  text: string;
  game?: string;
};

const validGameSet = new Set<string>(GAME_CHAT_GAMES);
const DUPLICATE_WINDOW_MS = 1_500;
const RATE_WINDOW_MS = 8_000;
const RATE_MAX_MESSAGES = 5;

function normalizeChatText(raw: string): string {
  // Remove non-printable ASCII control chars except whitespace, then collapse whitespace.
  let cleaned = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) {
      continue;
    }
    cleaned += raw[i];
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

export function parseGameChatCommand(body: unknown): GameChatCommand {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new GameChatError("Tin nhắn không hợp lệ", 400);
  }
  const data = body as Record<string, unknown>;
  if (typeof data.text !== "string") {
    throw new GameChatError("Nhập nội dung tin nhắn", 400);
  }
  const text = normalizeChatText(data.text);
  if (text.length < 1) {
    throw new GameChatError("Nhập nội dung tin nhắn", 400);
  }
  if (text.length > GAME_CHAT_MAX_LENGTH) {
    throw new GameChatError(`Tin nhắn tối đa ${GAME_CHAT_MAX_LENGTH} ký tự`, 400);
  }
  let game: string | undefined;
  if (data.game !== undefined) {
    if (typeof data.game !== "string") {
      throw new GameChatError("Mục trò chơi không hợp lệ", 400);
    }
    if (validGameSet.has(data.game)) {
      game = data.game;
    }
  }
  return { text, ...(game ? { game } : {}) };
}

export function applyGameChatMessage(
  club: Club,
  memberId: string,
  command: GameChatCommand,
  now = Date.now(),
): GameChatMessage {
  const member = club.members.find(item => item.id === memberId && item.active);
  if (!member) {
    throw new GameChatError("Tài khoản chưa thể nhắn tin trong Chat tổng", 403);
  }
  const text = normalizeChatText(command.text);
  if (text.length < 1) {
    throw new GameChatError("Nhập nội dung tin nhắn", 400);
  }
  if (text.length > GAME_CHAT_MAX_LENGTH) {
    throw new GameChatError(`Tin nhắn tối đa ${GAME_CHAT_MAX_LENGTH} ký tự`, 400);
  }
  const game = command.game && validGameSet.has(command.game) ? command.game : undefined;

  const games: GamesState = club.games ??= { wallets: Object.create(null) as GamesState["wallets"], rooms: [] };
  const chat = games.chat ??= [];

  // Duplicate consecutive text guard within 1500ms for the same member
  for (let i = chat.length - 1; i >= 0; i--) {
    if (chat[i].memberId === memberId) {
      if (chat[i].text === text && now - chat[i].at < DUPLICATE_WINDOW_MS) {
        throw new GameChatError("Bạn vừa gửi tin nhắn giống hệt, chờ một chút nhé", 429);
      }
      break;
    }
  }

  // Sliding-window rate limit: max 5 messages per 8000ms per member
  let recentCount = 0;
  for (let i = chat.length - 1; i >= 0; i--) {
    const msg = chat[i];
    if (now - msg.at >= RATE_WINDOW_MS) continue;
    if (msg.memberId === memberId) {
      recentCount += 1;
      if (recentCount >= RATE_MAX_MESSAGES) {
        throw new GameChatError("Bạn gửi hơi nhanh, nghỉ vài giây rồi nhắn tiếp nhé", 429);
      }
    }
  }

  const message: GameChatMessage = {
    id: crypto.randomUUID(),
    memberId: member.id,
    memberName: member.name,
    ...(member.avatarId ? { avatarId: member.avatarId } : {}),
    ...(game ? { game } : {}),
    text,
    at: now,
  };
  chat.push(message);
  if (chat.length > GAME_CHAT_HISTORY_LIMIT) {
    games.chat = chat.slice(-GAME_CHAT_HISTORY_LIMIT);
  }
  recordDailyQuestMetric(
    games.dailyQuests ??= Object.create(null) as Record<string, StoredDailyQuestState>,
    memberId,
    "chat",
    now,
  );
  return message;
}

export function gameChatView(club: Club, now = Date.now()): GameChatView {
  const membersById = new Map(club.members.map(member => [member.id, member]));
  const raw = club.games?.chat ?? [];
  const messages: GameChatMessage[] = raw.slice(-GAME_CHAT_HISTORY_LIMIT).map(msg => {
    const live = membersById.get(msg.memberId);
    const avatarId = live?.avatarId ?? msg.avatarId;
    return {
      id: msg.id,
      memberId: msg.memberId,
      memberName: live?.name ?? msg.memberName,
      ...(avatarId ? { avatarId } : {}),
      ...(msg.game ? { game: msg.game } : {}),
      text: msg.text,
      at: msg.at,
    };
  });
  return { messages, serverNow: now };
}
