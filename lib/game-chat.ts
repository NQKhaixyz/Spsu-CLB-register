import type { Club, Member } from "./club";
import { trackDailyQuest, type GamesState } from "./games";

export const GAME_CHAT_MAX_LENGTH = 280;
export const GAME_CHAT_HISTORY_LIMIT = 80;
export const GAME_CHAT_RETENTION_MS = 48 * 60 * 60 * 1000;
export const GAME_CHAT_QUICK_REACTIONS = ["🐧", "🐿️", "🔥", "🎉", "😂", "👏", "🃏", "🎲"] as const;
export const GAME_CHAT_GAMES = [
  "games",
  "nhip-pho",
  "co-ca-ngua",
  "tien-len",
  "baccarat",
  "blackjack",
  "mystery-box",
  "meo-no",
  "dau-thu",
  "meo-xi-khoi",
  "xo",
  "co-vua",
  "coinflip",
  "wheel",
  "plinko",
  "off",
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
  mentions?: GameChatMention[];
};

export type GameChatMention = { start: number; end: number; memberId?: string; name?: string };
export type StoredGameChatMessage = GameChatMessage & { mentionReadBy?: string[] };
export type GameChatMentionOption = { token: string; label: string; memberId?: string };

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
  return cleaned.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function gameChatMentionKey(text: string) {
  return text.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

export function gameChatMentionOptions(members: readonly Pick<Member, "id" | "name" | "studentId" | "active">[], senderId: string) {
  const candidates = members.filter(member => member.active && member.id !== senderId)
    .map(member => ({ ...member, name: normalizeChatText(member.name) }));
  const nameCounts = new Map<string, number>();
  for (const member of candidates) {
    const key = gameChatMentionKey(member.name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const options: GameChatMentionOption[] = [{ token: "ALL", label: "Cả Đội" }];
  for (const member of candidates) {
    if (!member.name) continue;
    const key = gameChatMentionKey(member.name);
    const unique = key !== "all" && nameCounts.get(key) === 1;
    if (!unique && !member.studentId) continue;
    options.push({
      token: unique ? member.name : member.name + " (" + member.studentId + ")",
      label: member.name,
      memberId: member.id,
    });
  }
  return options;
}

export function gameChatMentionAtCaret(text: string, caret: number) {
  const match = /(^|[^\p{L}\p{M}\p{N}_@])@([\p{L}\p{M}\p{N}'’ .-]*)$/u.exec(text.slice(0, caret));
  if (!match) return;
  return { start: match.index + match[1].length, end: caret, query: match[2] };
}

export function findGameChatMentions(options: readonly GameChatMentionOption[], input: string) {
  const query = gameChatMentionKey(input.trim().replace(/\s+/g, " "));
  if (/\s$/.test(input) && options.some(option => gameChatMentionKey(option.label) === query || gameChatMentionKey(option.token) === query))
    return [];
  const words = query.split(" ");
  return options.filter(option => {
    const searchable = gameChatMentionKey(option.token + " " + option.label);
    return words.every(word => searchable.includes(word));
  });
}

export function isRetainedChatMessage(message: Pick<GameChatMessage, "at">, now: number) {
  return message.at > now - GAME_CHAT_RETENTION_MS;
}

export function pruneExpiredGameChat(club: Pick<Club, "games">, now: number) {
  const chat = club.games?.chat;
  if (!chat?.length) return false;
  const kept = chat.filter(message => isRetainedChatMessage(message, now));
  if (kept.length === chat.length) return false;
  club.games!.chat = kept;
  return true;
}

function parseGameChatMentions(text: string, club: Club, senderId: string): GameChatMention[] {
  if (!text.includes("@")) return [];
  const options = gameChatMentionOptions(club.members, senderId)
    .map(option => ({ ...option, key: gameChatMentionKey(option.token) }))
    .sort((a, b) => b.token.length - a.token.length);
  const mentions: GameChatMention[] = [];
  for (const marker of text.matchAll(/(^|[^\p{L}\p{M}\p{N}_@])@/gu)) {
    const start = marker.index + marker[1].length;
    if (start < (mentions.at(-1)?.end ?? 0)) continue;
    const option = options.find(item => {
      const end = start + 1 + item.token.length;
      return !/^[\p{L}\p{M}\p{N}_@]/u.test(text.slice(end)) &&
        gameChatMentionKey(text.slice(start + 1, end)) === item.key;
    });
    if (option) mentions.push({ start, end: start + 1 + option.token.length,
      ...(option.memberId ? { memberId: option.memberId, name: option.label } : {}) });
  }
  return mentions;
}

export function gameChatMentionsMember(message: GameChatMessage, memberId: string) {
  return message.memberId !== memberId &&
    !!message.mentions?.some(mention => !mention.memberId || mention.memberId === memberId);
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
    throw new GameChatError("Tài khoản chưa thể nhắn tin trong Chat", 403);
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
  pruneExpiredGameChat(club, now);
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

  const mentions = parseGameChatMentions(text, club, memberId);
  // Use message order even if two saves arrive in the same millisecond.
  const lastAt = games.chatLastMessageAt ?? chat.reduce((max, message) => Math.max(max, message.at), 0);
  const at = Math.max(now, lastAt + 1, (chat.at(-1)?.at ?? 0) + 1);
  const message: GameChatMessage = {
    id: crypto.randomUUID(),
    memberId: member.id,
    memberName: member.name,
    ...(member.avatarId ? { avatarId: member.avatarId } : {}),
    ...(game ? { game } : {}),
    ...(mentions.length ? { mentions } : {}),
    text,
    at,
  };
  chat.push(message);
  games.chatLastMessageAt = at;
  trackDailyQuest(club, memberId, "chat", now);
  return message;
}

export function gameChatUnreadCount(
  club: { games?: Pick<GamesState, "chat"> }, memberId: string, readThrough: number, now = Date.now(),
) {
  const cutoff = Math.max(readThrough, now - GAME_CHAT_RETENTION_MS);
  return (club.games?.chat ?? []).reduce((count, message) =>
    count + (message.at > cutoff && message.memberId !== memberId ? 1 : 0), 0);
}

export function gameChatView(club: Pick<Club, "members"> & { games?: Pick<GamesState, "chat"> }, now = Date.now()): GameChatView {
  const membersById = new Map(club.members.map(member => [member.id, member]));
  const raw = club.games?.chat ?? [];
  const messages: GameChatMessage[] = raw.filter(message => isRetainedChatMessage(message, now)).slice(-GAME_CHAT_HISTORY_LIMIT).map(msg => {
    const live = membersById.get(msg.memberId);
    const avatarId = live?.avatarId ?? msg.avatarId;
    return {
      id: msg.id,
      memberId: msg.memberId,
      memberName: live?.name ?? msg.memberName,
      ...(avatarId ? { avatarId } : {}),
      ...(msg.game ? { game: msg.game } : {}),
      ...(msg.mentions?.length ? { mentions: msg.mentions } : {}),
      text: msg.text,
      at: msg.at,
    };
  });
  return { messages, serverNow: now };
}
