import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { gameLobbyView } from "../lib/game-lobby";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import { applyPartyCommand, parsePartyCommand, partyView, settlePartyRooms, type PartyCommand } from "../lib/party-games";
import { partyBotId, type PartyGame } from "../lib/party-game-info";

const now = Date.parse("2026-12-09T20:00:00+07:00");

function fixture(game: PartyGame, count: number) {
  const club = createClub("site-owner");
  const ids = ["alfa", "beta", "charlie", "delta", "outsider"];
  club.members = ids.map(id => ({ id, role: "member", name: id, studentId: id, userId: "qa-" + id,
    active: true, joined: "2026-09-01", availability: [], extraDuties: false } satisfies Member));
  const roomId = applyPartyCommand(club, game, ids[0], { action: "create" }, now, () => 0);
  assert.ok(roomId);
  const act = (id: string, command: PartyCommand, at = now + 1) => applyPartyCommand(club, game, id, command, at, () => 0);
  for (const id of ids.slice(1, count)) act(id, { action: "join", roomId });
  const room = club.games!.partyRooms![0];
  const view = (id: string) => partyView(club, game, id, 1, now + 5, roomId);
  const start = () => act(ids[0], { action: "start", roomId });
  const move = (id: string, action: Extract<PartyCommand, { step: number }>["action"], value?: string, step = room.step) =>
    act(id, { action, value, step, roomId });
  return { club, roomId, room, ids, act, view, start, move };
}

test("Party lobby enforces host permissions, exclusive room membership, handoff and 12-hour expiry", () => {
  const { club, roomId, room, ids, act, view } = fixture("ma-soi", 2);
  assert.throws(() => act(ids[0], { action: "start", roomId }), /ít nhất 4/);
  assert.throws(() => act(ids[1], { action: "start", roomId }), /Chủ phòng/);
  assert.equal(act(ids[1], { action: "create" }), roomId);
  assert.equal(view(ids[4]).room, undefined);
  assert.equal(view(ids[4]).open[0].count, 2);
  assert.ok(gameLobbyView(club, ids[4], 1, now + 5).rooms.some(row => row.id === roomId && row.game === "ma-soi"));
  act(ids[0], { action: "leave", roomId });
  assert.equal(room.hostId, ids[1]);
  const expiry = room.updatedAt + WAITING_ROOM_TIMEOUT_MS;
  assert.equal(settlePartyRooms(club, expiry - 1), false);
  assert.equal(settlePartyRooms(club, expiry), true);
  assert.deepEqual(view(ids[1]).open, []);
  assert.throws(() => act(ids[4], { action: "join", roomId }, expiry), /đã đóng/);
  assert.throws(() => parsePartyCommand({ action: "draw", roomId, step: 0 }), /không hợp lệ/);
});

test("Mèo săn cá practice rooms stay private and run the bot turn without another account", () => {
  const { club, ids, roomId, act } = fixture("meo-san-ca", 1);
  act(ids[0], { action: "leave", roomId });
  const id = act(ids[0], { action: "create", practice: true })!;
  const room = club.games!.partyRooms![0];
  assert.equal(partyView(club, "meo-san-ca", ids[0], 1, now + 1).room?.practice, true);
  assert.equal(partyView(club, "meo-san-ca", ids[1], 1, now + 1, id).room, undefined);
  assert.deepEqual(gameLobbyView(club, ids[0], 1, now + 1).rooms, []);
  assert.throws(() => act(ids[1], { action: "join", roomId: id }), /luyện tập riêng/);
  const round = room.round;
  assert.ok(round?.kind === "meo-san-ca");
  round.deck = [1, 1, 3];
  act(ids[0], { action: "draw", roomId: id, step: room.step });
  act(ids[0], { action: "bank", roomId: id, step: room.step });
  assert.equal(round.turn, partyBotId);
  assert.equal(settlePartyRooms(club, room.deadline!, () => 0), true);
  assert.equal(round.draws, 1);
  assert.equal(round.catch, 1);
  settlePartyRooms(club, room.deadline! + 900, () => 0);
  assert.equal(round.turn, ids[0]);
  assert.equal(round.scores.find(score => score.memberId === partyBotId)?.fish, 2);
});

test("Ma sói reveals only the viewer's role and resolves night, discussion and voting", () => {
  const { room, roomId, ids, act, view, start, move } = fixture("ma-soi", 4);
  start();
  const round = room.round;
  assert.equal(round?.kind, "ma-soi");
  if (round.kind !== "ma-soi") return;
  const wolf = round.roles.find(entry => entry.role === "wolf")!.memberId;
  const seer = round.roles.find(entry => entry.role === "seer")!.memberId;
  const villagers = round.roles.filter(entry => entry.role === "villager").map(entry => entry.memberId);
  assert.equal(view(ids[4]).room, undefined);
  assert.deepEqual(view(ids[4]).open, []);
  const villager = view(villagers[0]).room?.round;
  assert.ok(villager?.kind === "ma-soi");
  assert.equal(villager.role, "villager");
  assert.equal(villager.roles, undefined);
  assert.deepEqual(villager.allies, []);
  assert.throws(() => move(villagers[0], "vote", villagers[1]), /phe Làng/);
  assert.throws(() => act(wolf, { action: "say", roomId, value: "đêm" }), /thảo luận/);
  move(seer, "inspect", wolf);
  const seerView = view(seer).room?.round;
  assert.ok(seerView?.kind === "ma-soi" && seerView.inspected?.wolf);
  const wolfView = view(wolf).room?.round;
  assert.ok(wolfView?.kind === "ma-soi" && wolfView.inspected === undefined);
  move(wolf, "vote", villagers[0]);
  assert.equal(round.phase, "day");
  assert.deepEqual(round.out, [villagers[0]]);
  act(villagers[1], { action: "say", roomId, value: "Tôi muốn nghe Tiên tri." });
  assert.equal(view(ids[4]).room, undefined);
  assert.equal(view(wolf).room?.chat.at(-1)?.text, "Tôi muốn nghe Tiên tri.");
  for (const id of [wolf, seer, villagers[1]]) move(id, "ready");
  assert.equal(round.phase, "vote");
  const step = room.step;
  move(wolf, "vote", seer);
  move(seer, "vote", wolf);
  move(villagers[1], "vote", wolf);
  assert.equal(view(seer).room?.result?.text, "Phe Làng thắng");
  assert.throws(() => move(villagers[1], "vote", wolf, step), /Lượt chơi đã đổi/);
});

test("Ai là gián điệp? keeps the other word and votes private until the result", () => {
  const { room, roomId, ids, start, view, move, act } = fixture("gian-diep", 3);
  start();
  const round = room.round;
  assert.equal(round?.kind, "gian-diep");
  if (round.kind !== "gian-diep") return;
  const { spy, words } = round;
  const regular = ids.slice(0, 3).filter(id => id !== spy);
  const projected = view(regular[0]).room?.round;
  assert.ok(projected?.kind === "gian-diep");
  assert.equal(projected.word, words[0]);
  assert.equal(projected.reveal, undefined);
  assert.doesNotMatch(JSON.stringify(projected), new RegExp(words[1], "u"));
  assert.throws(() => move(spy, "clue", "Từ của mình là " + words[1]), /Giữ kín/);
  move(spy, "clue", "Có thể dùng mỗi ngày");
  move(regular[0], "clue", "Mình hay mua sau giờ học");
  move(regular[1], "clue", "Có nhiều cách chuẩn bị");
  assert.equal(round.phase, "vote");
  move(regular[0], "vote", spy);
  const otherView = view(regular[1]).room?.round;
  assert.ok(otherView?.kind === "gian-diep" && otherView.chosen === undefined);
  move(spy, "vote", regular[0]);
  move(regular[1], "vote", spy);
  assert.deepEqual(room.result?.winners, regular);
  const done = view(spy).room?.round;
  assert.ok(done?.kind === "gian-diep" && done.reveal?.spy === spy);
  act(ids[0], { action: "rematch", roomId });
  assert.equal(view(ids[1]).room?.status, "waiting");
});

test("Nối từ checks the two-syllable dictionary, rotates turns, and resolves timeouts", () => {
  const { club, room, ids, view, start, move } = fixture("noi-tu", 2);
  start();
  const round = room.round;
  assert.equal(round?.kind, "noi-tu");
  if (round.kind !== "noi-tu") return;
  assert.equal(round.chain[0].phrase, "học sinh");
  assert.throws(() => move(ids[1], "word", "sinh viên"), /Chưa đến lượt/);
  assert.throws(() => move(ids[0], "word", "bạn bè"), /bắt đầu/);
  assert.throws(() => move(ids[0], "word", "sinh zqx"), /bộ từ/);
  move(ids[0], "word", "SINH  VIÊN");
  assert.equal(round.chain.at(-1)?.phrase, "sinh viên");
  assert.equal(round.turn, ids[1]);
  assert.equal(settlePartyRooms(club, room.deadline!), true);
  assert.deepEqual(view(ids[0]).room?.result?.winners, [ids[0]]);
});

test("Mèo săn cá keeps its deck private and rejects a repeated draw for the same step", () => {
  const { room, ids, start, move, view } = fixture("meo-san-ca", 2);
  start();
  const round = room.round;
  assert.equal(round?.kind, "meo-san-ca");
  if (round.kind !== "meo-san-ca") return;
  round.deck = [2, "wave", 3];
  const initialStep = room.step;
  assert.doesNotMatch(JSON.stringify(view(ids[0]).room?.round), /"deck"/);
  move(ids[0], "draw");
  assert.equal(round.catch, 3);
  assert.throws(() => move(ids[0], "draw", undefined, initialStep), /Lượt chơi đã đổi/);
  move(ids[0], "bank");
  assert.equal(round.scores[0].fish, 3);
  move(ids[1], "draw");
  assert.equal(round.scores[1].fish, 0);
  assert.equal(round.lap, 2);
  assert.equal(round.catch, 0);
  for (let index = 0; index < 4; index++) {
    round.deck = [1];
    const id = round.turn;
    move(id, "draw");
    move(id, "bank");
  }
  assert.equal(room.result?.text, "Giỏ cá lớn nhất có 5 cá");
  assert.deepEqual(room.result?.winners, [ids[0]]);
});
