import type { Member } from "./club";

export const OFF_GAME_TITLE_LIMIT = 80;
export const DEFAULT_OFF_GAME_TITLE = "Trò chơi off";

export type OffGameAward = { memberId: string; amountCents: number };
export type OffGameRoom = {
  id: string;
  title: string;
  hostId: string;
  stakeCents: number;
  memberIds: string[];
  revision: number;
  status: "open" | "settled" | "cancelled";
  updatedAt: number;
  awards?: OffGameAward[];
};

export type OffGameCommand =
  | { kind: "create"; id: string; title: string; stakeCents: number; walletVersion: number }
  | { kind: "join"; id: string; stakeCents: number; walletVersion: number }
  | { kind: "settle"; id: string; roomRevision: number; recipientIds: string[] }
  | { kind: "cancel"; id: string; roomRevision: number };

export type OffGameView = {
  revision: number;
  balanceCents: number;
  walletVersion: number;
  rooms: OffGameRoom[];
  people: Pick<Member, "id" | "name" | "avatarId">[];
};

export class OffGameError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isInteger(value: unknown, minimum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

export function parseOffGameCommand(input: unknown): OffGameCommand {
  const invalid = () => new OffGameError("Thao tác Trò chơi off không hợp lệ");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const { kind, id, stakeCents, walletVersion, roomRevision, recipientIds, title } = input as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw invalid();
  if (kind === "create" || kind === "join") {
    if (!isInteger(stakeCents, 1) || !isInteger(walletVersion, 0)) throw invalid();
    if (kind === "join") return { kind, id, stakeCents, walletVersion };
    if (typeof title !== "string") throw invalid();
    const cleanTitle = title.normalize("NFC").trim().replace(/\s+/g, " ") || DEFAULT_OFF_GAME_TITLE;
    if (cleanTitle.length > OFF_GAME_TITLE_LIMIT) throw new OffGameError("Tên phòng tối đa " + OFF_GAME_TITLE_LIMIT + " ký tự");
    return { kind, id, title: cleanTitle, stakeCents, walletVersion };
  }
  if (!isInteger(roomRevision, 1)) throw invalid();
  if (kind === "cancel") return { kind, id, roomRevision };
  if (kind !== "settle" || !Array.isArray(recipientIds) || !recipientIds.length ||
    !recipientIds.every(recipient => typeof recipient === "string" && recipient.length > 0) ||
    new Set(recipientIds).size !== recipientIds.length) throw invalid();
  return { kind, id, roomRevision, recipientIds };
}

export function splitOffGamePot(potCents: number, recipientsInJoinOrder: readonly string[]): OffGameAward[] {
  if (recipientsInJoinOrder.length === 0) return [];
  const count = BigInt(recipientsInJoinOrder.length);
  const pot = BigInt(potCents);
  const share = Number(pot / count);
  const extra = Number(pot % count);
  return recipientsInJoinOrder.map((memberId, index) => ({ memberId, amountCents: share + (index < extra ? 1 : 0) }));
}
