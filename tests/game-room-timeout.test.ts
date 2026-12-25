import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { pendingCreditEntries } from "../lib/credit-history";
import { gameLobbyView } from "../lib/game-lobby";
import { OCCUPIED_WAITING_ROOM_TIMEOUT_MS, WAITING_ROOM_TIMEOUT_MS, updateWaitingRoomOccupancy, waitingRoomExpired, type WaitingRoomClock } from "../lib/game-room-timeout";
import {
  applyBlackjackRoomCommand, applyCityCreditsCommand, applyGameCommand, applyLudoCreditsCommand,
  applyMysteryBoxCommand, applyOffGameCommand, applyTienLenCreditsCommand, closeOffGameRooms, creditWalletBalance,
  gamesView, settleExpiredCityRooms, settleExpiredLudoRooms, settleExpiredMysteryTurns,
  settleExpiredTienLenRooms, settleExpiredWaitingBets,
} from "../lib/games";

const openedAt = 1_800_000_000_000;
const closesAt = openedAt + WAITING_ROOM_TIMEOUT_MS;
const openingBalance = 1_000_000;

function fixture() {
  const club = createClub("room-timeout-owner");
  const [host, guest, viewer] = ["host", "guest", "viewer"].map((id): Member => ({
    id, name: id, studentId: id, userId: `user-${id}`, role: "member", active: true,
    joined: "2020-01-01", availability: [], extraDuties: false,
  }));
  club.members = [host, guest, viewer];
  return { club, host, guest, viewer };
}

test("Idle wagered rooms close and return held stakes once, keeping a playing match and a recently joined room", () => {
  const { club, host, guest, viewer } = fixture();
  const xoId = crypto.randomUUID();
  const playingXoId = crypto.randomUUID();
  const offId = crypto.randomUUID();
  const blackjackId = crypto.randomUUID();
  const betweenRoundsId = crypto.randomUUID();
  const lastJoinAt = closesAt - 5_000;
  const wallet = (id: string) => gamesView(club, id, 0, false, openedAt).wallet;

  applyGameCommand(club, host.id, { kind: "create", id: xoId, stake: 20, walletVersion: wallet(host.id).version }, openedAt);
  applyGameCommand(club, guest.id, { kind: "create", id: playingXoId, stake: 30, walletVersion: wallet(guest.id).version }, openedAt);
  applyGameCommand(club, viewer.id, { kind: "join", id: playingXoId, stake: 30, walletVersion: wallet(viewer.id).version }, openedAt);
  applyOffGameCommand(club, host.id, { kind: "create", id: offId, title: "Phòng off",
    stakeCents: 10_000, walletVersion: wallet(host.id).version }, openedAt);
  applyBlackjackRoomCommand(club, host.id, { kind: "blackjackRoomCreate", id: blackjackId }, openedAt);
  applyBlackjackRoomCommand(club, guest.id, { kind: "blackjackRoomJoin", id: blackjackId }, openedAt);
  applyBlackjackRoomCommand(club, host.id, { kind: "blackjackRoomBet", id: blackjackId, round: 1,
    stake: 100, walletVersion: wallet(host.id).version }, openedAt);
  applyBlackjackRoomCommand(club, guest.id, { kind: "blackjackRoomBet", id: blackjackId, round: 1,
    stake: 200, walletVersion: wallet(guest.id).version }, openedAt);
  club.games!.blackjackRooms!.push({
    id: betweenRoundsId, state: "finished", creatorId: host.id, hostId: host.id,
    seats: [{ memberId: host.id, stake: 50 }], round: 1, turn: 1, updatedAt: openedAt,
  });
  applyOffGameCommand(club, guest.id, { kind: "join", id: offId, stakeCents: 10_000,
    walletVersion: wallet(guest.id).version }, lastJoinAt);

  const waitingRooms = (now: number) => gameLobbyView(club, viewer.id, 0, now).rooms.filter(room => room.status === "waiting");
  assert.equal(waitingRooms(closesAt - 1).length, 1);
  assert.equal(settleExpiredWaitingBets(club, closesAt - 1), false);
  assert.equal(wallet(host.id).balanceCents, openingBalance - 22_000);
  assert.equal(wallet(guest.id).balanceCents, openingBalance - 33_000);

  assert.deepEqual(waitingRooms(closesAt), []);
  assert.equal(settleExpiredWaitingBets(club, closesAt), true);
  assert.equal(club.games!.rooms.find(room => room.id === xoId)?.finishReason, "expired");
  assert.equal(club.games!.rooms.find(room => room.id === playingXoId)?.status, "playing");
  assert.deepEqual(club.games!.blackjackRooms?.map(room => room.id), [blackjackId, betweenRoundsId]);
  assert.equal(wallet(host.id).balanceCents, openingBalance - 20_000);
  assert.equal(wallet(guest.id).balanceCents, openingBalance - 33_000);
  assert.throws(() => applyGameCommand(club, viewer.id, {
    kind: "join", id: xoId, stake: 20, walletVersion: wallet(viewer.id).version,
  }, closesAt), /đã đóng/i);

  assert.equal(settleExpiredWaitingBets(club, openedAt + OCCUPIED_WAITING_ROOM_TIMEOUT_MS), true);
  assert.deepEqual(club.games!.blackjackRooms, []);
  assert.equal(wallet(host.id).balanceCents, openingBalance - 10_000);
  assert.equal(wallet(guest.id).balanceCents, openingBalance - 13_000);
  const offClosesAt = lastJoinAt + OCCUPIED_WAITING_ROOM_TIMEOUT_MS;
  assert.equal(settleExpiredWaitingBets(club, offClosesAt - 1), false);
  assert.equal(settleExpiredWaitingBets(club, offClosesAt), true);
  assert.equal(club.games!.offGameRooms![0].status, "cancelled");
  assert.equal(settleExpiredWaitingBets(club, offClosesAt + 1), false);
  assert.equal(wallet(host.id).balanceCents, openingBalance);
  assert.equal(wallet(guest.id).balanceCents, openingBalance - 3_000);
  assert.equal(wallet(viewer.id).balanceCents, openingBalance - 3_000);
  assert.equal(pendingCreditEntries(club.games)?.filter(entry => entry.changeCents > 0).length, 5);
});

test("The 30-minute clock continues through lobby edits and restarts after the last guest leaves", () => {
  const room: WaitingRoomClock = { updatedAt: openedAt, waitingAloneSince: openedAt };
  room.updatedAt = openedAt + 10_000;
  updateWaitingRoomOccupancy(room, false, room.updatedAt);
  assert.equal(waitingRoomExpired(room, closesAt), true);

  const joinedAt = closesAt - 1_000;
  room.updatedAt = joinedAt;
  updateWaitingRoomOccupancy(room, true, joinedAt);
  assert.equal(waitingRoomExpired(room, closesAt, true), false);
  const leftAt = closesAt + 20_000;
  room.updatedAt = leftAt;
  updateWaitingRoomOccupancy(room, false, leftAt);
  assert.equal(waitingRoomExpired(room, leftAt + WAITING_ROOM_TIMEOUT_MS - 1), false);
  assert.equal(waitingRoomExpired(room, leftAt + WAITING_ROOM_TIMEOUT_MS), true);
});

test("Retiring Off Game refunds each open stake once and preserves settled results", () => {
  const { club, host, guest } = fixture();
  const wallet = (id: string) => gamesView(club, id, 0, false, openedAt).wallet;
  const stakeCents = 100_000;
  const create = (at: number) => {
    const id = crypto.randomUUID();
    applyOffGameCommand(club, host.id, { kind: "create", id, title: "Phòng thử", stakeCents,
      walletVersion: wallet(host.id).version }, at);
    applyOffGameCommand(club, guest.id, { kind: "join", id, stakeCents, walletVersion: wallet(guest.id).version }, at);
    return id;
  };
  const settledId = create(openedAt);
  applyOffGameCommand(club, host.id, { kind: "settle", id: settledId, roomRevision: 2, recipientIds: [host.id] }, openedAt + 1);
  const original = [wallet(host.id).balanceCents, wallet(guest.id).balanceCents];
  const openId = create(openedAt + 2);
  assert.equal(gameLobbyView(club, host.id, 0, openedAt + 2).rooms.some(room => room.id === openId), false);
  assert.deepEqual([wallet(host.id).balanceCents, wallet(guest.id).balanceCents], original.map(amount => amount - stakeCents));
  assert.equal(closeOffGameRooms(club, openedAt + 3, "all"), true);
  assert.equal(closeOffGameRooms(club, openedAt + 4, "all"), false);
  assert.equal(club.games?.offGameRooms?.find(room => room.id === openId)?.status, "cancelled");
  assert.deepEqual(club.games?.offGameRooms?.find(room => room.id === settledId)?.awards, [{ memberId: host.id, amountCents: 200_000 }]);
  assert.deepEqual([wallet(host.id).balanceCents, wallet(guest.id).balanceCents], original);
  assert.equal(pendingCreditEntries(club.games)?.filter(entry => entry.label === "Trò chơi off · Hoàn cược").length, 2);
});

test("Idle rooms in games that collect stakes at start close without changing wallets", () => {
  const { club, host, viewer } = fixture();
  const create = { kind: "create", solo: false, seats: 2, stake: 20 } as const;
  applyCityCreditsCommand(club, host, create, openedAt);
  applyLudoCreditsCommand(club, host, create, openedAt);
  applyTienLenCreditsCommand(club, host, create, openedAt);
  applyMysteryBoxCommand(club, host.id, { kind: "create", requestId: crypto.randomUUID(), traps: 2, stake: 20 }, openedAt);

  assert.deepEqual(gameLobbyView(club, viewer.id, 0, closesAt - 1).rooms.map(room => room.game).sort(),
    ["co-ca-ngua", "mystery-box", "nhip-pho", "tien-len"]);
  assert.deepEqual(gameLobbyView(club, viewer.id, 0, closesAt).rooms, []);
  for (const settle of [settleExpiredCityRooms, settleExpiredLudoRooms, settleExpiredTienLenRooms, settleExpiredMysteryTurns]) {
    assert.equal(settle(club, closesAt - 1), false);
    assert.equal(settle(club, closesAt), true);
    assert.equal(settle(club, closesAt + 1), false);
  }
  assert.deepEqual(club.cityGame!.rooms, []);
  assert.deepEqual(club.games!.ludoRooms, []);
  assert.deepEqual(club.games!.tienLenRooms, []);
  assert.equal(club.games!.mysteryRooms![0].finishReason, "expired");
  assert.equal(creditWalletBalance(club, host.id), openingBalance);
  assert.equal(pendingCreditEntries(club.games), undefined);
});
