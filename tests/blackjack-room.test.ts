import assert from "node:assert/strict";
import test from "node:test";
import { type BlackjackCard } from "../lib/blackjack";
import { BLACKJACK_ROOM_CAPACITY, BLACKJACK_ROOM_TURN_MS, type BlackjackRoomCommand } from "../lib/blackjack-room";
import { createClub, type Member } from "../lib/club";
import {
  applyBlackjackCommand, applyBlackjackRoomCommand, drawBlackjackDeck, dropMemberFromGames,
  gamesView, parseGameCommand, settleExpiredBlackjackTurns,
} from "../lib/games";
import { pendingCreditEntries } from "../lib/credit-history";
import { applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";

const at = 1_800_000_000_000;
function ordered(...ranks: BlackjackCard["rank"][]): BlackjackCard[] {
  return ranks.map(rank => ({ rank, suit: "hearts" }));
}

function fixture() {
  const club = createClub("room-owner");
  const members = Array.from({ length: 7 }, (_, index): Member => ({
    id: "seat-" + index, name: "Người chơi " + index, userId: "room-user-" + index,
    studentId: "ROOM" + index, role: "member", active: true, joined: "2020-01-01",
    availability: [], extraDuties: false,
  }));
  club.members = members;
  let now = at;
  const host = members[0], guest = members[1], id = crypto.randomUUID();
  const view = (member = host) => gamesView(club, member.id, 1, false, now);
  const run = (member: Member, command: BlackjackRoomCommand, deck?: BlackjackCard[]) =>
    applyBlackjackRoomCommand(club, member.id, command, now++, deck);
  const bet = (member: Member, stake: number, round = 1) =>
    run(member, { kind: "blackjackRoomBet", id, round, stake, walletVersion: view(member).wallet.version });
  const create = (stake = 100) => {
    const command = { kind: "blackjackRoomCreate", id } as const;
    run(host, command);
    if (stake) bet(host, stake);
    return command;
  };
  const join = (member = guest, stake = 200) => {
    const command = { kind: "blackjackRoomJoin", id } as const;
    run(member, command);
    if (stake) bet(member, stake);
    return command;
  };
  const start = (deck: BlackjackCard[], round = 1) => run(host, { kind: "blackjackRoomStart", id, round }, deck);
  const stand = (member: Member) => {
    const current = view(member).blackjackRooms.own!;
    const command = { kind: "blackjackRoomMove", id, round: current.round, turn: current.turn,
      move: "stand", walletVersion: view(member).wallet.version } as const;
    run(member, command);
    return command;
  };
  return { club, host, guest, members, id, view, run, create, join, start, stand, bet };
}

test("Blackjack rooms are free to enter, limit per-round bets to six and refund each reservation once", () => {
  const { club, host, guest, members, id, view, run, create, join, bet } = fixture();
  const created = create(0);
  assert.deepEqual(parseGameCommand(created), created);
  run(host, created);
  assert.equal(view().wallet.balanceCents, 1_000_000);
  bet(host, 100);
  assert.equal(view().wallet.balanceCents, 990_000);
  assert.equal(view(guest).blackjackRooms.open[0].count, 1);
  assert.equal(view(guest).blackjackRooms.own, undefined);
  const joined = join(guest, 0);
  run(guest, joined);
  assert.equal(view(guest).wallet.balanceCents, 1_000_000);
  bet(guest, 200);
  assert.equal(view(guest).wallet.balanceCents, 980_000);
  for (const member of members.slice(2, BLACKJACK_ROOM_CAPACITY)) join(member, 1);
  assert.equal(view().blackjackRooms.own?.seats.length, BLACKJACK_ROOM_CAPACITY);
  join(members[6], 0);
  assert.equal(view(members[6]).blackjackRooms.own?.seats.length, 7);
  assert.throws(() => bet(members[6], 100), /đủ 6 người/);
  assert.equal(view(members[6]).wallet.balanceCents, 1_000_000);
  const leave = { kind: "blackjackRoomLeave", id, round: 1 } as const;
  run(host, leave);
  run(host, leave);
  assert.equal(view().wallet.balanceCents, 1_000_000);
  assert.equal(view().blackjackRooms.open[0].hostId, guest.id);
  bet(members[6], 100);
  assert.equal(view(guest).blackjackRooms.own?.seats.length, 6);
  assert.equal(pendingCreditEntries(club.games)?.filter(entry => entry.memberId === host.id).length, 2);
});

test("A Blackjack solo room keeps its ID and reuses the wager for the next round", () => {
  const { host, guest, id, view, run, create, start, stand, bet } = fixture();
  create(0);
  assert.throws(() => run(guest, { kind: "blackjackRoomStart", id, round: 1 }, ordered("10", "9", "10", "8")), /chưa có mặt/);
  assert.throws(() => start(ordered("10", "9", "10", "8")), /Cần ít nhất một người đặt cược/);
  bet(host, 100);
  start(ordered("10", "9", "10", "8"));
  assert.equal(view().blackjackRooms.own?.activeMemberId, host.id);
  assert.equal(view(guest).blackjackRooms.open[0].state, "playing");
  stand(host);
  assert.equal(view().blackjackRooms.own?.result?.netCents, 10_000);
  assert.equal(view().wallet.balanceCents, 1_010_000);
  run(host, { kind: "blackjackRoomNext", id, round: 1 });
  assert.equal(view().blackjackRooms.own?.round, 2);
  assert.equal(view().blackjackRooms.own?.state, "waiting");
  assert.equal(view().blackjackRooms.own?.seats[0].stake, 100);
  assert.equal(view().wallet.balanceCents, 1_000_000);
  run(host, { kind: "blackjackRoomBet", id, round: 2, stake: 15, walletVersion: view().wallet.version });
  start(ordered("10", "9", "10", "8"), 2);
  assert.equal(view().blackjackRooms.own?.seats[0].stake, 15);
  assert.equal(view().wallet.balanceCents, 1_008_500);
});

test("Room bet changes reserve only the difference and future wagers are applied once after settlement", () => {
  const { host, guest, id, view, run, create, join, start, stand, bet } = fixture();
  create();
  join();
  const raise = { kind: "blackjackRoomBet", id, round: 1, stake: 150, walletVersion: view().wallet.version } as const;
  run(host, raise);
  run(host, raise);
  assert.equal(view().wallet.balanceCents, 985_000);
  bet(host, 60);
  assert.equal(view().wallet.balanceCents, 994_000);
  start(ordered("A", "9", "8", "K", "7", "8", "2"));
  const future = { kind: "blackjackRoomBet", id, round: 1, stake: 75, next: true, walletVersion: view().wallet.version } as const;
  assert.deepEqual(parseGameCommand(future), future);
  run(host, future);
  run(host, future);
  assert.equal(view().wallet.balanceCents, 994_000);
  assert.equal(view().blackjackRooms.own?.seats[0].stake, 60);
  assert.equal(view().blackjackRooms.own?.nextStake, 75);
  assert.equal(view(guest).blackjackRooms.own?.nextStake, 200);
  stand(guest);
  assert.equal(view().blackjackRooms.own?.result?.walletChangeCents, 9_000);
  const open = { kind: "blackjackRoomNext", id, round: 1 } as const;
  run(host, open);
  run(host, open);
  assert.equal(view().wallet.balanceCents, 1_001_500);
  assert.equal(view(guest).wallet.balanceCents, 960_000);
  assert.deepEqual(view().blackjackRooms.own?.seats.map(seat => seat.stake), [75, 200]);
  bet(host, 0, 2);
  assert.equal(view().wallet.balanceCents, 1_009_000);
  assert.equal(view().blackjackRooms.own?.nextStake, 0);
  assert.equal(view().blackjackRooms.own?.seats[0].stake, undefined);
});

test("An unaffordable carry-over stays selected without charging or blocking the other players", () => {
  const { host, guest, members, id, view, run, create, join, start, stand } = fixture();
  const watcher = members[2];
  create(100);
  join(guest, 0);
  start(ordered("10", "9", "10", "8"));
  join(watcher, 0);
  run(watcher, { kind: "blackjackRoomBet", id, round: 1, stake: 10_001, next: true, walletVersion: 0 });
  run(guest, { kind: "blackjackRoomBet", id, round: 1, stake: 50, next: true, walletVersion: 0 });
  stand(host);
  run(host, { kind: "blackjackRoomNext", id, round: 1 });
  assert.deepEqual(view().blackjackRooms.own?.seats.map(seat => seat.stake), [100, 50, undefined]);
  assert.equal(view(watcher).blackjackRooms.own?.nextStake, 10_001);
  assert.equal(view(watcher).wallet.balanceCents, 1_000_000);
  assert.equal(view(guest).wallet.balanceCents, 995_000);
});

test("Late watchers see only the up-card, keep their balance intact, and can bet for the next round", () => {
  const { host, guest, members, id, view, run, create, join, start, stand, bet } = fixture();
  const watcher = members[2];
  create(0);
  join();
  start(ordered("10", "9", "10", "8"));
  const turn = view(guest).blackjackRooms.own!.turn;
  join(watcher, 0);
  const table = view(watcher).blackjackRooms.own!;
  assert.equal(table.turn, turn);
  assert.equal(table.state, "playing");
  assert.deepEqual(table.dealer, ordered("9"));
  assert.equal(table.seats.find(seat => seat.memberId === watcher.id)?.hands.length, 0);
  assert.throws(() => bet(watcher, 1), /Ván đã bắt đầu/);
  assert.throws(() => stand(watcher), /Đã đổi lượt/);
  stand(guest);
  assert.equal(view(watcher).blackjackRooms.own?.result, undefined);
  assert.equal(view(watcher).wallet.balanceCents, 1_000_000);
  run(host, { kind: "blackjackRoomNext", id, round: 1 });
  bet(watcher, 35, 2);
  assert.equal(view(watcher).wallet.balanceCents, 996_500);
  assert.equal(view(watcher).blackjackRooms.own?.state, "waiting");
  start(ordered("A", "9", "8", "K", "7", "8", "2"), 2);
  assert.equal(view(watcher).blackjackRooms.own?.activeMemberId, watcher.id);
});

test("A shared dealer keeps the deck private, enforces turns and pays independent stakes against one outcome", () => {
  const { club, host, guest, members, id, run, create, join, start, view, stand } = fixture();
  create();
  join();
  assert.throws(() => run(guest, { kind: "blackjackRoomStart", id, round: 1 }, ordered()), /Chỉ chủ phòng/);
  const shoe = drawBlackjackDeck(2);
  assert.equal(shoe.length, 104);
  assert.equal(new Set(shoe.map(card => card.rank + card.suit)).size, 52);
  start(ordered("A", "9", "8", "K", "7", "8", "2"));
  const room = view().blackjackRooms.own!;
  assert.equal(room.activeMemberId, guest.id);
  assert.deepEqual(room.dealer, ordered("8"));
  assert.equal("deck" in room, false);
  assert.equal("player" in room.seats[0], false);
  assert.equal(view(members[2]).blackjackRooms.own, undefined);
  assert.throws(() => stand(host), /Đã đổi lượt/);
  const moved = stand(guest);
  run(guest, moved);
  assert.throws(() => run(guest, { ...moved, move: "hit" }), /Đã đổi lượt/);
  assert.equal(view().wallet.balanceCents, 1_015_000);
  assert.equal(view(guest).wallet.balanceCents, 980_000);
  assert.equal(view().blackjackRooms.own?.result?.payoutCents, 25_000);
  assert.deepEqual(view(guest).blackjackRooms.own?.dealer, ordered("8", "8", "2"));
  assert.equal(club.games?.blackjackRooms?.[0].deck, undefined);
});

test("An expired turn stands only the current player and a wager cannot overlap another Blackjack table", () => {
  const { club, host, guest, members, id, run, create, join, start, view } = fixture();
  create();
  join();
  assert.throws(() => applyBlackjackCommand(club, host.id, { kind: "blackjackStart", id: crypto.randomUUID(),
    stake: 1, walletVersion: view().wallet.version }, at, ordered("10", "9", "10", "8")), /đang có mặt/);
  applyBlackjackCommand(club, members[2].id, { kind: "blackjackStart", id: crypto.randomUUID(), stake: 10, walletVersion: 0 },
    at, ordered("10", "9", "10", "8"));
  assert.throws(() => join(members[2]), /Hoàn tất|hoàn tất/);
  start(ordered("10", "9", "6", "7", "9", "K", "2"));
  const deadline = view().blackjackRooms.own!.deadline!;
  assert.equal(settleExpiredBlackjackTurns(club, deadline - 1), false);
  assert.equal(settleExpiredBlackjackTurns(club, deadline), true);
  assert.equal(view(guest).blackjackRooms.own?.activeMemberId, guest.id);
  assert.equal(view().wallet.balanceCents, 990_000);
  assert.equal(settleExpiredBlackjackTurns(club, deadline + BLACKJACK_ROOM_TURN_MS), true);
  assert.equal(view().blackjackRooms.own?.result?.autoStood, true);
  assert.equal(view(guest).blackjackRooms.own?.result?.netCents, 0);
  assert.equal(view(guest).wallet.balanceCents, 1_000_000);
  assert.equal(settleExpiredBlackjackTurns(club, deadline + 9 * BLACKJACK_ROOM_TURN_MS), false);
  assert.throws(() => run(host, { kind: "blackjackRoomMove", id, round: 1, turn: 1, move: "double",
    walletVersion: view().wallet.version }), /Đã đổi lượt/);
});

test("Cupid wallet closure settles a shared table before separating credits and paused hosts pass the room on", () => {
  const { club, host, guest, id, view, create, join, start, run } = fixture();
  club.creditSharingSince = at - 1;
  const consent = { acceptedGuide: true, consentVersion: sharingConsentVersion };
  applySharingAction(club, host, "inviteCupid", { ...consent, memberId: guest.id, cupidTag: "MotBan" }, at);
  const invitation = club.sharing!.invites[0];
  applySharingAction(club, guest, "answerSharingInvite", { ...consent, id: invitation.id, accept: true }, at);
  create(100);
  join(guest, 200);
  assert.equal(view().wallet.balanceCents, 985_000);
  assert.equal(view(guest).wallet.balanceCents, 985_000);
  start(ordered("A", "9", "8", "K", "7", "8", "2"));
  applySharingAction(club, host, "leaveSharingGroup", { groupId: invitation.id, confirm: invitation.id }, at + 6);
  assert.equal(view().blackjackRooms.own?.state, "finished");
  assert.equal(view().wallet.balanceCents, 997_500);
  assert.equal(view(guest).wallet.balanceCents, 997_500);
  dropMemberFromGames(club, host.id, false, at + 7);
  host.active = false;
  assert.equal(view(guest).blackjackRooms.own?.hostId, guest.id);
  run(guest, { kind: "blackjackRoomNext", id, round: 1 });
  assert.deepEqual(view(guest).blackjackRooms.own?.seats.map(seat => seat.memberId), [guest.id]);
});
