import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import {
  applyGameChatMessage,
  GAME_CHAT_GAMES,
  GAME_CHAT_HISTORY_LIMIT,
  GAME_CHAT_MAX_LENGTH,
  GAME_CHAT_RETENTION_MS,
  GAME_CHAT_QUICK_REACTIONS,
  GameChatError,
  gameChatUnreadCount,
  gameChatView,
  gameChatMentionOptions,
  findGameChatMentions,
  gameChatMentionAtCaret,
  pruneExpiredGameChat,
  parseGameChatCommand,
} from "../lib/game-chat";
import { dropMemberFromGames } from "../lib/games";
import { markWorkspaceNotificationRead, workspaceNotificationsFor } from "../lib/workspace-notifications";

function chatFixture() {
  const club = createClub("test-game-chat");
  const alice: Member = {
    id: "alice",
    name: "Bé Cánh Cụt",
    studentId: "CHAT-1",
    userId: "user-alice",
    role: "member",
    avatarId: "penguin-1",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  const bob: Member = {
    id: "bob",
    name: "Chị Sóc Nâu",
    studentId: "CHAT-2",
    userId: "user-bob",
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  const paused: Member = {
    id: "paused",
    name: "Thành viên tạm nghỉ",
    studentId: "CHAT-3",
    userId: "user-paused",
    role: "member",
    active: false,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  };
  club.members = [alice, bob, paused];
  return { club, alice, bob, paused };
}

test("Chat mentions resolve names and @ALL, with private read state", () => {
  const { club, alice, bob, paused } = chatFixture();
  const other: Member = { ...bob, id: "other", studentId: "CHAT-4", name: "Người khác" };
  club.members.push(other);
  const now = Date.parse("2026-12-01T13:00:00Z");
  const privateMessage = applyGameChatMessage(club, alice.id, { text: "Gửi @chi soc nau! Thử @ALLabc và a@ALL nhé." }, now);
  assert.deepEqual(privateMessage.mentions?.map(mention => ({
    member: mention.memberId,
    text: privateMessage.text.slice(mention.start, mention.end),
  })), [{ member: bob.id, text: "@chi soc nau" }]);
  assert.equal(workspaceNotificationsFor(club, bob.id, now).length, 1);
  assert.equal(markWorkspaceNotificationRead(club, other.id, privateMessage.id, now), false);
  assert.equal(markWorkspaceNotificationRead(club, bob.id, privateMessage.id, now), true);
  assert.equal(workspaceNotificationsFor(club, bob.id, now)[0].read, true);
  assert.equal(Object.hasOwn(gameChatView(club, now).messages[0], "mentionReadBy"), false);

  const broadcast = applyGameChatMessage(club, alice.id, { text: "@all @Chị Sóc Nâu vào chơi nhé" }, now + 10);
  const notices = (member: Member) => workspaceNotificationsFor(club, member.id, now + 10).filter(notice => notice.id === broadcast.id);
  assert.equal(notices(alice).length, 0);
  assert.equal(notices(paused).length, 0);
  assert.equal(notices(bob).length, 1);
  assert.equal(notices(other).length, 1);
  assert.equal(markWorkspaceNotificationRead(club, bob.id, broadcast.id, now + 10), true);
  assert.equal(notices(bob)[0].read, true);
  assert.equal(notices(other)[0].read, undefined);

  other.name = bob.name;
  const selection = gameChatMentionOptions(club.members, alice.id).find(option => option.memberId === other.id);
  assert.equal(selection?.token, "Chị Sóc Nâu (CHAT-4)");
  const duplicateName = applyGameChatMessage(club, alice.id, { text: "Mời @" + selection!.token }, now + 20);
  assert.deepEqual(duplicateName.mentions?.map(mention => mention.memberId), [other.id]);
});

test("Global Games Chat validates commands, trims text, and records messages with game tag & avatar", () => {
  assert.equal(GAME_CHAT_MAX_LENGTH, 280);
  assert.equal(GAME_CHAT_HISTORY_LIMIT, 80);
  assert.ok(GAME_CHAT_QUICK_REACTIONS.includes("🐧"));
  assert.ok(GAME_CHAT_GAMES.includes("tien-len"));

  // Command parsing & normalization
  assert.deepEqual(
    parseGameChatCommand({ text: "  Chào   cả\nđội!\u0007  ", game: "tien-len" }),
    { text: "Chào cả đội!", game: "tien-len" },
  );
  // Unknown game tab string is safely omitted (never stores arbitrary values)
  assert.deepEqual(
    parseGameChatCommand({ text: "Xin chào", game: "unknown-tab" }),
    { text: "Xin chào" },
  );
  assert.throws(() => parseGameChatCommand(null), err => err instanceof GameChatError && err.status === 400);
  assert.throws(() => parseGameChatCommand({ text: "   \n\t  " }), err => err instanceof GameChatError && err.status === 400);
  assert.throws(() => parseGameChatCommand({ text: "a".repeat(GAME_CHAT_MAX_LENGTH + 1) }), err => err instanceof GameChatError && err.status === 400);
  assert.throws(() => parseGameChatCommand({ text: "ok", game: 123 }), err => err instanceof GameChatError && err.status === 400);

  // Exact max length is accepted
  const maxText = "x".repeat(GAME_CHAT_MAX_LENGTH);
  assert.equal(parseGameChatCommand({ text: maxText }).text.length, GAME_CHAT_MAX_LENGTH);

  const { club, alice, bob } = chatFixture();
  const t0 = 1_860_000_000_000;
  const msg1 = applyGameChatMessage(club, alice.id, { text: "  Vào Tiến Lên nào!  ", game: "tien-len" }, t0);
  assert.equal(msg1.memberId, alice.id);
  assert.equal(msg1.memberName, alice.name);
  assert.equal(msg1.avatarId, "penguin-1");
  assert.equal(msg1.game, "tien-len");
  assert.equal(msg1.text, "Vào Tiến Lên nào!");
  assert.equal(msg1.at, t0);

  const msg2 = applyGameChatMessage(club, bob.id, { text: "Tới liền 🐿️", game: "co-ca-ngua" }, t0 + 100);
  const view = gameChatView(club, t0 + 500);
  assert.equal(view.serverNow, t0 + 500);
  assert.equal(view.messages.length, 2);
  assert.equal(view.messages[0].id, msg1.id);
  assert.equal(view.messages[1].id, msg2.id);
  assert.equal(view.messages[1].avatarId, undefined);
});

test("Global Games Chat enforces duplicate guard (1500ms), rate limit (>5 in 8000ms), and active member check", () => {
  const { club, alice, bob, paused } = chatFixture();
  const t0 = 1_860_000_010_000;

  // Inactive & unknown members rejected with 403
  assert.throws(
    () => applyGameChatMessage(club, paused.id, { text: "Hello" }, t0),
    err => err instanceof GameChatError && err.status === 403,
  );
  assert.throws(
    () => applyGameChatMessage(club, "ghost", { text: "Hello" }, t0),
    err => err instanceof GameChatError && err.status === 403,
  );

  // Duplicate consecutive text within 1500ms -> 429
  applyGameChatMessage(club, alice.id, { text: "Chơi thôi!" }, t0);
  assert.throws(
    () => applyGameChatMessage(club, alice.id, { text: "  Chơi   thôi! " }, t0 + 1_499),
    err => err instanceof GameChatError && err.status === 429,
  );
  // Another member can send the same text immediately
  applyGameChatMessage(club, bob.id, { text: "Chơi thôi!" }, t0 + 200);
  // After 1500ms alice can repeat it
  applyGameChatMessage(club, alice.id, { text: "Chơi thôi!" }, t0 + 1_500);

  // Rate limit: 5 messages within 8000ms allowed, 6th rejected with 429
  applyGameChatMessage(club, alice.id, { text: "Tin 3" }, t0 + 2_000);
  applyGameChatMessage(club, alice.id, { text: "Tin 4" }, t0 + 3_000);
  applyGameChatMessage(club, alice.id, { text: "Tin 5" }, t0 + 4_000);
  assert.throws(
    () => applyGameChatMessage(club, alice.id, { text: "Tin 6 quá nhanh" }, t0 + 5_000),
    err => err instanceof GameChatError && err.status === 429,
  );
  // Once the oldest message leaves the 8000ms window, alice can send again
  const allowed = applyGameChatMessage(club, alice.id, { text: "Tin 6 hợp lệ" }, t0 + 8_000);
  assert.equal(allowed.text, "Tin 6 hợp lệ");
});

test("Chat search keeps @ suggestions with spaces and matches Vietnamese names without accents", () => {
  const { club, alice, bob } = chatFixture();
  const options = gameChatMentionOptions(club.members, alice.id);
  assert.ok(findGameChatMentions(options, "").some(option => option.memberId === bob.id));
  const input = "Mời @soc chi ";
  assert.deepEqual(findGameChatMentions(options, gameChatMentionAtCaret(input, input.length)!.query).map(item => item.memberId), [bob.id]);
  assert.equal(gameChatMentionAtCaret("mail@abc", 8), undefined);
  assert.deepEqual(findGameChatMentions(options, "Chị Sóc Nâu "), []);
});

test("Chat expires at 48 hours, prunes stored messages and stops producing expired mention notices", () => {
  const { club, alice, bob } = chatFixture();
  const sentAt = Date.parse("2026-12-02T13:00:00Z");
  const deadline = sentAt + GAME_CHAT_RETENTION_MS;
  const expired = applyGameChatMessage(club, alice.id, { text: "@chi soc nau đọc nhé" }, sentAt);
  const recent = applyGameChatMessage(club, bob.id, { text: "Tin còn hạn" }, sentAt + 1);
  assert.equal(expired.mentions?.[0].name, bob.name);
  assert.ok(workspaceNotificationsFor(club, bob.id, deadline - 1).some(notice => notice.id === expired.id));
  assert.ok(!workspaceNotificationsFor(club, bob.id, deadline).some(notice => notice.id === expired.id));
  assert.deepEqual(gameChatView(club, deadline).messages.map(message => message.id), [recent.id]);
  assert.equal(gameChatUnreadCount(club, alice.id, 0, deadline), 1);
  assert.equal(gameChatUnreadCount(club, bob.id, 0, deadline), 0);
  assert.equal(pruneExpiredGameChat(club, deadline), true);
  assert.deepEqual(club.games?.chat?.map(message => message.id), [recent.id]);
  assert.equal(pruneExpiredGameChat(club, deadline), false);
});

test("Chat unread counts exclude the sender and advance through the displayed message in write order", () => {
  const { club, alice, bob } = chatFixture();
  const now = Date.parse("2026-12-07T10:00:00Z");
  const first = applyGameChatMessage(club, alice.id, { text: "Tin thứ nhất" }, now);
  const second = applyGameChatMessage(club, bob.id, { text: "Tin thứ hai" }, now);
  const third = applyGameChatMessage(club, alice.id, { text: "Tin thứ ba" }, now);
  assert.ok(first.at < second.at && second.at < third.at);
  assert.equal(gameChatUnreadCount(club, alice.id, first.at, now), 1);
  assert.equal(gameChatUnreadCount(club, alice.id, second.at, now), 0);
  assert.equal(gameChatUnreadCount(club, bob.id, second.at, now), 1);
  assert.equal(gameChatUnreadCount(club, bob.id, third.at, now), 0);
});

test("Global Games Chat displays the most recent 80 messages and purges erased member messages", () => {
  const { club, alice, bob } = chatFixture();
  let at = 1_860_000_100_000;
  for (let i = 1; i <= GAME_CHAT_HISTORY_LIMIT + 15; i++) {
    const sender = i % 2 === 0 ? alice.id : bob.id;
    applyGameChatMessage(club, sender, { text: `Tin nhắn #${i}`, game: "games" }, at);
    at += 2_000;
  }
  const view = gameChatView(club, at);
  assert.equal(view.messages.length, GAME_CHAT_HISTORY_LIMIT);
  assert.equal(club.games?.chat?.length, GAME_CHAT_HISTORY_LIMIT + 15);
  assert.equal(gameChatUnreadCount(club, "observer", 0, at), GAME_CHAT_HISTORY_LIMIT + 15);
  assert.equal(view.messages[0].text, "Tin nhắn #16");
  assert.equal(view.messages.at(-1)!.text, `Tin nhắn #${GAME_CHAT_HISTORY_LIMIT + 15}`);

  // Non-erase drop preserves chat messages
  dropMemberFromGames(club, alice.id, false, at);
  assert.equal(gameChatView(club, at).messages.length, GAME_CHAT_HISTORY_LIMIT);

  // Erase drop purges all messages by alice while retaining bob's messages
  dropMemberFromGames(club, alice.id, true, at);
  const afterErase = gameChatView(club, at);
  assert.ok(afterErase.messages.length > 0);
  assert.equal(afterErase.messages.some(msg => msg.memberId === alice.id), false);
  assert.equal(afterErase.messages.every(msg => msg.memberId === bob.id), true);
});
