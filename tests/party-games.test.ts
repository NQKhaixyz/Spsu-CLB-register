import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { pendingCreditEntries } from "../lib/credit-history";
import { creditWalletBalance } from "../lib/games";
import { gameLobbyView } from "../lib/game-lobby";
import { WAITING_ROOM_TIMEOUT_MS } from "../lib/game-room-timeout";
import { applyPartyCommand, parsePartyCommand, partyView, settlePartyRooms, type PartyCommand } from "../lib/party-games";
import { partyBotId, type PartyGame } from "../lib/party-game-info";

const now = Date.parse("2026-12-09T20:00:00+07:00");

function fixture(game: PartyGame, count: number, stake = 0) {
  const club = createClub("site-owner");
  const ids = ["alfa", "beta", "charlie", "delta", "outsider"];
  club.members = ids.map(id => ({ id, role: "member", name: id, studentId: id, userId: "qa-" + id,
    active: true, joined: "2026-09-01", availability: [], extraDuties: false } satisfies Member));
  const roomId = applyPartyCommand(club, game, ids[0], { action: "create", stake }, now, () => 0);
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

test("Party lobby enforces host permissions, exclusive membership, handoff and expiry after the last guest leaves", () => {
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

test("Đấu thú keeps selections private and resolves every toy shot on the same round", () => {
  const { room, start, move, view, ids } = fixture("dau-thu", 3);
  start();
  const round = room.round;
  assert.ok(round?.kind === "dau-thu");
  const [a, b, c] = ids;
  const fighter = (id: string) => round.fighters.find(row => row.memberId === id)!;
  const play = (attacks: string[]) => attacks.forEach((attack, index) => move(ids[index], "duel", attack));
  assert.throws(() => move(a, "duel", `shoot:${b}`), /chưa dùng được/);
  move(a, "duel", "charge");
  const visible = view(b).room?.round;
  assert.ok(visible?.kind === "dau-thu");
  assert.deepEqual(visible.ready, [a]);
  assert.equal(visible.ownMove, undefined);
  assert.equal(Object.hasOwn(visible, "choices"), false);
  assert.throws(() => move(a, "duel", "guard"), /đã chọn thẻ/);
  move(b, "duel", "charge");
  move(c, "duel", "charge");
  assert.equal(round.number, 2);

  play(["charge", `shoot:${a}`, "charge"]);
  play(["charge", "charge", `shoot:${b}`]);
  play(["burst", "guard", `shoot:${a}`]);
  assert.deepEqual([a, b, c].map(id => fighter(id).lives), [1, 1, 1]);
  assert.equal(round.previous?.moves.find(row => row.memberId === b)?.blocked, 1);
  assert.equal(fighter(a).ammo, 0);
  play(["charge", "charge", "charge"]);
  play([`shoot:${b}`, `shoot:${a}`, "guard"]);
  assert.deepEqual(room.result?.winners, [c]);
});

test("Đấu thú practice reveals the bot's card and the round timer can fill in missing choices", () => {
  const { club, roomId, ids, act } = fixture("dau-thu", 1);
  act(ids[0], { action: "leave", roomId });
  const id = act(ids[0], { action: "create", practice: true })!;
  const room = club.games!.partyRooms![0];
  act(ids[0], { action: "duel", roomId: id, step: room.step, value: "charge" });
  const round = room.round;
  assert.ok(round?.kind === "dau-thu");
  assert.equal(round.previous?.moves.find(row => row.memberId === partyBotId)?.move.action, "charge");
  assert.equal(settlePartyRooms(club, room.deadline!, () => 0), true);
  assert.equal(round.previous?.moves.find(row => row.memberId === ids[0])?.move.action, "wait");
});

test("Mèo Nổ hides the deck and a burst clears the drawer and the indicated neighbor's open baskets", () => {
  const { room, start, move, view } = fixture("meo-no", 3);
  start();
  const round = room.round;
  assert.ok(round?.kind === "meo-no");
  const [first, second, third] = round.scores;
  round.deck = ["corn", "left", "butter"];
  second.basket = 1;
  third.basket = 5;
  const publicRound = view(first.memberId).room?.round;
  assert.ok(publicRound?.kind === "meo-no");
  assert.equal(Object.hasOwn(publicRound, "deck"), false);
  assert.equal(publicRound.bursts, 1);
  assert.throws(() => move(second.memberId, "draw"), /Chưa đến lượt bạn/);
  assert.throws(() => move(first.memberId, "bank"), /Giỏ đang trống/);

  move(first.memberId, "draw");
  assert.equal(first.basket, 3);
  move(second.memberId, "draw");
  assert.equal(round.last?.card, "left");
  assert.deepEqual([first.basket, second.basket, third.basket], [0, 0, 5]);
  move(third.memberId, "bank");
  assert.equal(third.basket, 0);
  assert.equal(third.saved, 5);
  move(first.memberId, "draw");
  assert.deepEqual(room.result?.winners, [third.memberId]);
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

test("Bếp Mèo shares stove heat, banks servings and clears unserved portions on overheat", () => {
  const { club, room, roomId, ids, view, start, move } = fixture("bep-meo", 2);
  assert.ok(gameLobbyView(club, ids[4], 1, now + 5).rooms.some(entry => entry.game === "bep-meo" && entry.id === roomId));
  start();
  const round = room.round;
  assert.ok(round?.kind === "bep-meo");
  round.deck = ["chili", "chili", "mushroom", "chili"];

  assert.throws(() => move(ids[1], "draw"), /Chưa đến lượt bạn/);
  assert.ok(!Object.hasOwn(view(ids[0]).room!.round!, "deck"));
  assert.equal(parsePartyCommand({ action: "cool", roomId, step: room.step }).action, "cool");
  const step = room.step;
  move(ids[0], "draw");
  assert.equal(round.portions, 4);
  assert.equal(round.heat, 3);
  assert.throws(() => move(ids[0], "cool", undefined, step), /Lượt chơi đã đổi/);
  move(ids[0], "cool");
  assert.equal(round.heat, 1);
  assert.throws(() => move(ids[0], "cool"), /một lần mỗi lượt/);
  move(ids[0], "draw");
  move(ids[0], "bank");
  assert.equal(round.scores[0].served, 6);
  assert.equal(round.heat, 1);
  assert.equal(round.turn, ids[1]);

  move(ids[1], "draw");
  move(ids[1], "draw");
  assert.equal(round.scores[1].served, 0);
  assert.equal(round.portions, 0);
  assert.equal(round.heat, 0);
  assert.equal(round.lap, 2);
  assert.match(room.notice!.text, /Món cháy/);

  round.deck = ["greens", "greens", "greens"];
  for (let draw = 0; draw < 3; draw++) move(ids[0], "draw");
  assert.equal(round.scores[0].served, 9);
  assert.equal(round.turn, ids[1]);
  settlePartyRooms(club, now + 150_000, () => 0);
  assert.equal(room.deadline, undefined);
  assert.deepEqual(room.result?.winners, [ids[0]]);
});

test("Bếp Mèo runs a private practice round and advances the bot through cooking and serving", () => {
  const { club, ids, roomId, act } = fixture("bep-meo", 1);
  act(ids[0], { action: "leave", roomId });
  const practiceId = act(ids[0], { action: "create", practice: true })!;
  const room = club.games!.partyRooms![0];
  const round = room.round;
  assert.ok(round?.kind === "bep-meo");
  assert.equal(partyView(club, "bep-meo", ids[0], 1, now + 5).room?.practice, true);
  assert.equal(partyView(club, "bep-meo", ids[1], 1, now + 5, practiceId).room, undefined);
  assert.deepEqual(gameLobbyView(club, ids[1], 1, now + 5).rooms, []);
  assert.throws(() => act(ids[1], { action: "join", roomId: practiceId }), /luyện tập riêng/);

  round.deck = ["greens", "chili", "greens"];
  act(ids[0], { action: "draw", roomId: practiceId, step: room.step });
  act(ids[0], { action: "bank", roomId: practiceId, step: room.step });
  assert.equal(round.turn, partyBotId);
  assert.equal(settlePartyRooms(club, now + 5_000, () => 0), true);
  assert.equal(round.turn, ids[0]);
  assert.equal(round.lap, 2);
  assert.equal(round.scores.find(score => score.memberId === partyBotId)?.served, 5);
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

test("Ma sói seats twenty players and resolves a full night and day of play", () => {
  const { club, room, roomId, ids, act, view, start, move } = fixture("ma-soi", 4);
  for (let index = 5; index <= 20; index++) {
    const id = "wolf-room-player-" + index;
    club.members.push({ ...club.members[0], id, name: id, studentId: id, userId: "qa-" + id });
    act(id, { action: "join", roomId });
  }
  assert.equal(room.seats.length, 20);
  const [listing] = view(ids[4]).open;
  assert.equal(listing.count, 20);
  assert.equal(listing.capacity, 20);
  assert.throws(() => act(ids[4], { action: "join", roomId }), /đã đủ người/);

  start();
  const round = room.round;
  assert.ok(round?.kind === "ma-soi");
  assert.equal(round.phase, "night");
  assert.equal(new Set(round.roles.map(entry => entry.memberId)).size, 20);
  const wolves = round.roles.filter(entry => entry.role === "wolf").map(entry => entry.memberId);
  const seers = round.roles.filter(entry => entry.role === "seer").map(entry => entry.memberId);
  const villagers = round.roles.filter(entry => entry.role === "villager").map(entry => entry.memberId);
  assert.equal(wolves.length, 5);
  assert.equal(seers.length, 1);
  assert.equal(villagers.length, 14);

  move(seers[0], "inspect", wolves[0]);
  for (const id of wolves) move(id, "vote", villagers[0]);
  assert.equal(round.phase, "day");
  assert.deepEqual(round.out, [villagers[0]]);

  const alive = round.roles.map(entry => entry.memberId).filter(id => id !== villagers[0]);
  for (const id of alive) move(id, "ready");
  assert.equal(round.phase, "vote");
  for (const id of alive) move(id, "vote", id === wolves[0] ? villagers[1] : wolves[0]);
  assert.equal(round.phase, "night");
  assert.equal(round.night, 2);
  assert.deepEqual(round.out, [villagers[0], wolves[0]]);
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

test("Nối từ accepts common phrases missing from the base dictionary and the alternate hoa hòe spelling", () => {
  for (const [source, answer, expected] of [
    ["bông hoa", "hoa hòe", "hoa hòe"],
    ["bông hoa", "HOA HOÈ", "hoa hòe"],
    ["với nhau", "nhau thai", "nhau thai"],
  ]) {
    const { ids, room, start, move } = fixture("noi-tu", 2);
    start();
    assert.ok(room.round?.kind === "noi-tu");
    room.round.chain[0].phrase = source;
    move(ids[0], "word", answer);
    assert.equal(room.round.chain.at(-1)?.phrase, expected);
  }
});

test("A Nối từ stake debits both players at start and pays or refunds the pot exactly once", () => {
  const stake = 50;
  const { club, ids: [host, guest, outsider], room, roomId, act, view, start } = fixture("noi-tu", 2, stake);
  assert.equal(view(outsider).open[0].stake, stake);
  assert.equal(gameLobbyView(club, outsider, 1, now).rooms[0].stake, stake);
  const initial = creditWalletBalance(club, host);
  assert.equal(creditWalletBalance(club, guest), initial);
  assert.equal(pendingCreditEntries(club.games), undefined);
  assert.throws(() => parsePartyCommand({ action: "create", stake: -1 }), /Mức cược/);
  assert.throws(() => parsePartyCommand({ action: "create", stake: 2.5 }), /Mức cược/);
  assert.throws(() => act(outsider, { action: "create", stake, practice: true }), /Cược hạt dẻ/);

  club.games!.wallets[guest] = { balanceCents: 0, version: 2, spins: [] };
  assert.throws(start, /không đủ hạt dẻ/);
  assert.equal(creditWalletBalance(club, host), initial);
  assert.equal(room.round, undefined);
  club.games!.wallets[guest].balanceCents = initial;
  start();
  assert.equal(creditWalletBalance(club, host), initial - 5_000);
  assert.equal(creditWalletBalance(club, guest), initial - 5_000);
  assert.equal(view(host).room?.potCents, 10_000);

  const deadline = room.deadline!;
  settlePartyRooms(club, deadline);
  assert.equal(creditWalletBalance(club, host), initial - 5_000);
  assert.equal(creditWalletBalance(club, guest), initial + 5_000);
  assert.deepEqual(view(guest).room?.result?.wager, { potCents: 10_000, refunded: false });
  assert.equal(settlePartyRooms(club, deadline + 1), false);
  assert.deepEqual(pendingCreditEntries(club.games)?.map(({ kind, changeCents }) => [kind, changeCents]),
    [["noiTu", -5_000], ["noiTu", -5_000], ["noiTu", 10_000]]);

  act(host, { action: "rematch", roomId }, deadline + 2);
  act(host, { action: "start", roomId }, deadline + 3);
  for (const player of club.members.filter(member => [host, guest].includes(member.id))) player.active = false;
  settlePartyRooms(club, deadline + 4);
  assert.equal(creditWalletBalance(club, host), initial - 5_000);
  assert.equal(creditWalletBalance(club, guest), initial + 5_000);
  assert.equal(club.games?.partyRooms?.length, 0);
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
