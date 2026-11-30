import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import { gameLobbyView } from "../lib/game-lobby";
import {
  applyLudoCreditsCommand,
  creditLoanStatus,
  creditWalletBalance,
  dropMemberFromGames,
  gamesView,
  ludoCreditsView,
  settleExpiredLudoRooms,
  tickLudoCreditsRoom,
  adjustGameCredits,
} from "../lib/games";
import {
  LUDO_BOT_PAYOUT_PERCENT,
  LUDO_HOME_COORDS,
  LUDO_MAX_STREAK,
  LUDO_START_INDEX,
  LUDO_TRACK_COORDS,
  LUDO_TRACK_LENGTH,
  LUDO_TURN_MS,
  ludoGlobalTrackIndex,
  ludoHorseCoord,
  ludoLegalMoves,
  ludoRoomPotCents,
  parseLudoCommand,
  type LudoCommand,
  type LudoRoom,
} from "../lib/co-ca-ngua";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";

const openingBalance = 1_000_000;

function fixture() {
  const club = createClub("test-co-ca-ngua");
  const [host, guest, third] = ["host", "guest", "third"].map((id): Member => ({
    id,
    name: "Thành viên " + id,
    studentId: "LUDO-" + id,
    userId: "ludo-player-" + id,
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  }));
  club.members = [host, guest, third];
  let at = 1_850_000_000_000;
  let seq = 0;

  const run = (member: Member, command: LudoCommand, draw?: (max: number) => number) =>
    applyLudoCreditsCommand(club, member, command, at++, draw);
  const room = (): LudoRoom => club.games!.ludoRooms![0];
  const view = (member = host) => ludoCreditsView(club, member.id, at);
  const create = (options: { solo?: boolean; seats?: 2 | 3 | 4; stake?: number; bots?: number; member?: Member } = {}) => {
    const pick = seq++;
    run(options.member ?? host, {
      kind: "create",
      seats: options.seats ?? 2,
      solo: options.solo ?? false,
      ...(options.stake !== undefined ? { stake: options.stake } : {}),
      ...(options.bots !== undefined ? { bots: options.bots } : {}),
    }, max => pick % max);
    return club.games!.ludoRooms!.at(-1)!;
  };
  const join = (member = guest, id = room().id) => run(member, { kind: "join", id });
  const balance = (member: Member) => creditWalletBalance(club, member.id);
  const setBalance = (member: Member, amountCents: number) => adjustGameCredits(club, {
    mode: "set",
    operationId: crypto.randomUUID(),
    memberId: member.id,
    amountCents,
    walletVersion: gamesView(club, member.id, 0).wallet.version,
  }, "credit-operator", at++);
  const pair = (one = host, two = guest) => {
    activateCreditSharing(club, at++);
    const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
    applySharingAction(club, one, "inviteCupid", { ...consent, memberId: two.id, cupidTag: "ViCaNgua" }, at++);
    const invite = club.sharing!.invites[0];
    applySharingAction(club, two, "answerSharingInvite", { ...consent, id: invite.id, accept: true }, at++);
  };
  return { club, host, guest, third, run, room, view, create, join, balance, setBalance, pair, now: () => at };
}

test("Cờ Cá Ngựa board coordinates are symmetric, unique, and never overlap center", () => {
  assert.equal(LUDO_TRACK_COORDS.length, LUDO_TRACK_LENGTH);
  const seen = new Set<string>();
  for (const [r, c] of LUDO_TRACK_COORDS) {
    assert.ok(r >= 0 && r < 15 && c >= 0 && c < 15);
    assert.ok(!(r === 7 && c === 7));
    const key = `${r},${c}`;
    assert.equal(seen.has(key), false, `Duplicate track cell ${key}`);
    seen.add(key);
  }
  for (const seat of [0, 1, 2, 3] as const) {
    assert.equal(LUDO_HOME_COORDS[seat].length, 6);
    for (const [r, c] of LUDO_HOME_COORDS[seat]) {
      assert.ok(!(r === 7 && c === 7));
      const key = `${r},${c}`;
      assert.equal(seen.has(key), false, `Overlapping home cell ${key}`);
      seen.add(key);
    }
    assert.equal(ludoGlobalTrackIndex(seat, 0), LUDO_START_INDEX[seat]);
  }
  assert.deepEqual(ludoHorseCoord(0, 52), { row: 7, col: 1 });
  assert.deepEqual(ludoHorseCoord(2, 57), { row: 7, col: 8 });
});

test("Cờ Cá Ngựa exit rules, blocking, enemy kick, bonus turn cap, and 4-horse win", () => {
  const t = fixture();
  const r = t.create({ seats: 2, solo: false, stake: 0 });
  t.join(t.guest);
  t.run(t.host, { kind: "start", id: r.id, version: r.version });

  // Roll 4 with all horses in stable -> auto-skip to guest
  t.run(t.host, { kind: "roll", id: r.id, version: r.version }, () => 3); // 3+1 = 4
  assert.equal(r.turn, 1);
  assert.equal(r.step, "roll");

  // Guest rolls 1 -> can exit stable
  t.run(t.guest, { kind: "roll", id: r.id, version: r.version }, () => 0); // 0+1 = 1
  assert.equal(r.step, "move");
  const guestMoves = ludoLegalMoves(r, 1, 1);
  assert.equal(guestMoves.length, 4);
  assert.equal(guestMoves[0].kind, "exit");
  t.run(t.guest, { kind: "move", id: r.id, version: r.version, horseIndex: 0 });
  assert.equal(r.players[1].horses[0], 0);
  assert.equal(r.turn, 0);

  // Place host horse #0 at progress 23 and guest horse #0 at progress 1 (global 27)
  // From host progress 23, rolling 4 lands on global 27 -> KICK!
  r.players[0].horses = [23, -1, -1, -1];
  r.players[1].horses = [1, -1, -1, -1];
  r.turn = 0;
  r.step = "roll";
  r.streak = 0;
  t.run(t.host, { kind: "roll", id: r.id, version: r.version }, () => 3); // 4
  const kickOption = ludoLegalMoves(r, 0, 4).find(m => m.horseIndex === 0);
  assert.equal(kickOption?.kind, "kick");
  t.run(t.host, { kind: "move", id: r.id, version: r.version, horseIndex: 0 });
  assert.equal(r.players[0].horses[0], 27);
  assert.equal(r.players[1].horses[0], -1);
  assert.equal(r.players[0].kicks, 1);
  // Bonus turn granted on kick!
  assert.equal(r.turn, 0);
  assert.equal(r.streak, 1);

  // Blocking check: enemy horse at global 29 prevents host at 27 from rolling 5 to pass over 29
  r.players[1].horses = [3, -1, -1, -1]; // seat 2 progress 3 -> global 29
  const blockedMoves = ludoLegalMoves(r, 0, 5);
  assert.equal(blockedMoves.some(m => m.horseIndex === 0), false);

  // Streak cap: when streak hits LUDO_MAX_STREAK, another 6 passes turn after move
  r.streak = LUDO_MAX_STREAK;
  r.players[1].horses = [-1, -1, -1, -1];
  t.run(t.host, { kind: "roll", id: r.id, version: r.version }, () => 5); // 6
  t.run(t.host, { kind: "move", id: r.id, version: r.version, horseIndex: 0 });
  assert.equal(r.turn, 1);
  assert.equal(r.streak, 0);

  // Win check: 3 horses in home (57, 56, 55), 4th horse at 50 rolls 2 -> 52 -> wins!
  r.turn = 0;
  r.step = "roll";
  r.players[0].horses = [57, 56, 55, 50];
  t.run(t.host, { kind: "roll", id: r.id, version: r.version }, () => 1); // 2
  t.run(t.host, { kind: "move", id: r.id, version: r.version, horseIndex: 3 });
  assert.equal(r.status, "finished");
  assert.equal(r.winnerId, t.host.id);
});

test("Cờ Cá Ngựa solo vs bots forces stake 0 and progresses smoothly on ticks", () => {
  const t = fixture();
  const parsed = parseLudoCommand({ kind: "create", seats: 4, solo: true, stake: 500 });
  assert.deepEqual(parsed, { kind: "create", seats: 4, solo: true });

  const soloRoom = t.create({ solo: true, seats: 4, stake: 500 });
  assert.equal(soloRoom.stake, 0);
  assert.equal(soloRoom.status, "playing");
  assert.equal(soloRoom.players.length, 4);
  assert.equal(soloRoom.players.filter(p => p.bot).length, 3);

  // Human rolls 4 -> no legal exit -> advances to Bot 1
  t.run(t.host, { kind: "roll", id: soloRoom.id, version: soloRoom.version }, () => 3);
  assert.equal(soloRoom.turn, 1);
  assert.equal(soloRoom.players[soloRoom.turn].bot, true);

  // Tick bot roll & move
  let seed = 42;
  const draw = (max: number) => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed % max;
  };
  assert.equal(tickLudoCreditsRoom(t.club, t.host.id, soloRoom.deadline!, draw), true);
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(pendingCreditEntries(t.club.games), undefined);
});

test("Cờ Cá Ngựa times out a manual command and advances the automatic move at the original deadline", () => {
  const t = fixture();
  const r = t.create();
  t.join();
  t.run(t.host, { kind: "start", id: r.id, version: r.version });
  const deadline = r.deadline!;
  const version = r.version;
  assert.throws(() => applyLudoCreditsCommand(t.club, t.host, { kind: "roll", id: r.id, version }, deadline), /hết giờ/);
  assert.equal(r.version, version);
  assert.equal(tickLudoCreditsRoom(t.club, t.host.id, deadline, () => 0), true);
  assert.equal(r.players[0].horses[0], 0);
  assert.equal(r.turn, 1);
  assert.equal(r.step, "roll");
  assert.equal(r.lastEvent?.at, deadline);
  assert.equal(r.deadline, deadline + LUDO_TURN_MS);
  assert.equal(r.version, version + 1);
});

test("Cờ Cá Ngựa only allows rematches from the player's current result and one active room at a time", () => {
  const t = fixture();
  const r = t.create({ stake: 100 });
  t.join();
  t.run(t.host, { kind: "start", id: r.id, version: r.version });
  t.run(t.guest, { kind: "leave", id: r.id, version: r.version });
  assert.equal(t.view(t.guest).room, null);
  assert.equal(t.view(t.host).room?.status, "finished");
  const rematch = { kind: "rematch", id: r.id, version: r.version } as const;
  t.run(t.host, rematch, () => 1);
  const next = t.view(t.host).room!;
  assert.notEqual(next.id, r.id);
  assert.equal(next.status, "waiting");
  assert.throws(() => t.run(t.host, rematch, () => 2), /vừa thay đổi/);
  assert.throws(() => t.run(t.guest, rematch), /vừa thay đổi/);
  assert.equal(t.club.games!.ludoRooms!.filter(room => room.status !== "finished").length, 1);
  assert.throws(() => t.run(t.third, { kind: "leave", id: next.id, version: next.version }), /không nằm/);
  assert.throws(() => t.run(t.third, { kind: "create", seats: 2, solo: false }, () => 1), /mã phòng/);
  assert.equal(t.club.games!.ludoRooms!.length, 2);
  assert.throws(() => t.join(t.guest, r.id), /đã bắt đầu/);
});

test("Hard-deleting a player removes live room identity and preserves the settled pot", () => {
  const t = fixture();
  const r = t.create({ seats: 3, stake: 100 });
  t.join(t.guest);
  t.join(t.third);
  t.run(t.host, { kind: "start", id: r.id, version: r.version });
  assert.equal(r.potCents, 30_000);
  dropMemberFromGames(t.club, t.host.id, true, t.now());
  assert.equal(r.status, "playing");
  assert.equal(r.players[r.turn].id, t.guest.id);
  assert.equal(r.host, t.guest.id);
  assert.deepEqual(r.wageredBy, [t.guest.id, t.third.id]);
  assert.equal(r.stakeDebits?.[t.host.id], undefined);
  assert.equal(r.players.some(p => p.id === t.host.id), false);
  assert.equal(r.lastEvent?.actorId, undefined);
  assert.ok(r.log.every(line => !line.includes(t.host.name)));
  t.club.members = t.club.members.filter(person => person.id !== t.host.id);
  t.run(t.third, { kind: "leave", id: r.id, version: r.version });
  assert.equal(r.winnerId, t.guest.id);
  assert.equal(r.settlement?.walletChanges[t.host.id], undefined);
  assert.equal(t.balance(t.guest), openingBalance + 20_000);
});

test("Wagered Cờ Cá Ngựa debits atomically, repays 50% net profit toward loan, supports Cupid & lobby", () => {
  const t = fixture();
  t.club.games ??= { wallets: Object.create(null), rooms: [] };
  t.setBalance(t.host, openingBalance);
  t.club.games.wallets[t.host.id].loanDebtCents = "10000";
  clearPendingCreditEntries(t.club.games);

  const r = t.create({ seats: 2, solo: false, stake: 100 });
  // Waiting room appears in GameLobby for other members before filling
  const lobby = gameLobbyView(t.club, t.third.id, 1, t.now());
  assert.ok(lobby.rooms.some(item => item.game === "co-ca-ngua" && item.id === r.id && item.stake === 100));

  t.join(t.guest);
  const memberLobby = gameLobbyView(t.club, t.guest.id, 1, t.now());
  assert.ok(memberLobby.rooms.some(item => item.game === "co-ca-ngua" && item.id === r.id && item.member));

  // No debit while waiting
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(t.balance(t.guest), openingBalance);

  // Start debits 10_000 cents per player -> pot 20_000
  t.run(t.host, { kind: "start", id: r.id, version: r.version });
  assert.equal(r.potCents, 20_000);
  assert.equal(t.balance(t.host), openingBalance - 10_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);

  // Win via putting 4th horse into home -> +20_000 pot, 5_000 loan repayment (50% of 10_000 net profit)
  r.turn = 0;
  r.step = "roll";
  r.players[0].horses = [57, 56, 55, 50];
  t.run(t.host, { kind: "roll", id: r.id, version: r.version }, () => 1);
  t.run(t.host, { kind: "move", id: r.id, version: r.version, horseIndex: 3 });

  assert.equal(r.status, "finished");
  assert.equal(r.settled, true);
  assert.deepEqual(r.settlement, {
    winnerId: t.host.id,
    potCents: 20_000,
    winnerLoanRepaymentCents: 5_000,
    walletChanges: { [t.host.id]: 5_000, [t.guest.id]: -10_000 },
  });
  assert.equal(t.balance(t.host), openingBalance + 5_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "5000");
  const winnerView = t.view(t.host).room!.settlement!;
  const guestView = t.view(t.guest).room!.settlement!;
  assert.deepEqual(winnerView.walletChanges, { [t.host.id]: 5_000 });
  assert.equal(winnerView.winnerLoanRepaymentCents, 5_000);
  assert.deepEqual(guestView.walletChanges, { [t.guest.id]: -10_000 });
  assert.equal(guestView.winnerLoanRepaymentCents, undefined);
  assert.equal(t.view(t.third).room, null);

  assert.deepEqual(pendingCreditEntries(t.club.games)?.map(entry => [entry.kind, entry.changeCents]), [
    ["coCaNgua", -10_000],
    ["coCaNgua", -10_000],
    ["coCaNgua", 20_000],
    ["loanRepayment", -5_000],
  ]);

  // Cupid shared wallet check + expiry refund + dropMember cleanup
  t.run(t.host, { kind: "leave", id: r.id, version: r.version });
  t.run(t.guest, { kind: "leave", id: r.id, version: r.version });
  t.setBalance(t.host, 20_000);
  t.setBalance(t.guest, 20_000);
  t.pair(t.host, t.guest);
  assert.throws(() => t.create({ stake: 500 }), /không đủ credits/);

  const r2 = t.create({ stake: 100 });
  t.join(t.guest);
  t.run(t.host, { kind: "start", id: r2.id, version: r2.version });
  const expiredAt = r2.updatedAt + 25 * 60 * 60_000;
  assert.equal(settleExpiredLudoRooms(t.club, expiredAt), true);
  assert.equal(r2.status, "finished");
  assert.equal(r2.settlement?.refunded, true);
  assert.equal(ludoCreditsView(t.club, t.host.id, expiredAt).room?.settlement?.refunded, true);
  assert.equal(t.balance(t.host), 20_000);
  assert.equal(t.balance(t.guest), 20_000);

  dropMemberFromGames(t.club, t.host.id, true, t.now());
  assert.equal(r2.players.some(p => p.id === t.host.id), false);
});

test("Cờ Cá Ngựa wagered bots (80% payout): pot math, addBot/removeBot, human win + loan repay, bot win & forfeit", () => {
  assert.equal(LUDO_BOT_PAYOUT_PERCENT, 80);
  assert.equal(ludoRoomPotCents(50, [{}, { bot: true }]), 9_000);
  assert.equal(ludoRoomPotCents(50, [{}, { bot: true }, { bot: true }]), 13_000);
  assert.equal(ludoRoomPotCents(50, [{}, { bot: true }, { bot: true }, { bot: true }]), 17_000);
  assert.equal(ludoRoomPotCents(50, [{}, {}, { bot: true }]), 14_000);

  // Command parsing for create.bots / addBot / removeBot
  assert.deepEqual(
    parseLudoCommand({ kind: "create", seats: 4, solo: false, stake: 50, bots: 2 }),
    { kind: "create", seats: 4, solo: false, stake: 50, bots: 2 },
  );
  assert.deepEqual(
    parseLudoCommand({ kind: "addBot", id: "ABCDEF", version: 1 }),
    { kind: "addBot", id: "ABCDEF", version: 1 },
  );
  assert.deepEqual(
    parseLudoCommand({ kind: "removeBot", id: "ABCDEF", version: 2 }),
    { kind: "removeBot", id: "ABCDEF", version: 2 },
  );
  assert.throws(() => parseLudoCommand({ kind: "create", seats: 2, solo: false, stake: 50, bots: 2 }), /Số lượng máy/);
  assert.throws(() => parseLudoCommand({ kind: "create", seats: 4, solo: false, stake: 50, bots: -1 }), /Số lượng máy/);

  const t = fixture();
  t.setBalance(t.host, openingBalance);
  t.club.games!.wallets[t.host.id].loanDebtCents = "10000";
  clearPendingCreditEntries(t.club.games);

  // 1. Create 4-seat wagered room with 1 bot, add/remove bots, check non-host rejection & open room botCount
  const r = t.create({ seats: 4, solo: false, stake: 50, bots: 1 });
  assert.equal(r.status, "waiting");
  assert.equal(r.players.length, 2);
  assert.equal(r.players.filter(p => p.bot).length, 1);
  assert.equal(t.view(t.third).open.find(item => item.id === r.id)?.botCount, 1);

  t.join(t.guest, r.id);
  // Non-host cannot addBot or removeBot
  assert.throws(() => t.run(t.guest, { kind: "addBot", id: r.id, version: r.version }), /Chỉ chủ phòng/);
  assert.throws(() => t.run(t.guest, { kind: "removeBot", id: r.id, version: r.version }), /Chỉ chủ phòng/);

  // Host adds 1 more bot (fills seat 3 -> 4/4) and cannot exceed capacity
  t.run(t.host, { kind: "addBot", id: r.id, version: r.version });
  assert.equal(r.players.length, 4);
  assert.equal(new Set(r.players.map(p => p.seat)).size, 4);
  assert.throws(() => t.run(t.host, { kind: "addBot", id: r.id, version: r.version }), /đủ chỗ/);

  // Host leaves waiting room -> host transfers to guest (human), NOT a bot!
  t.run(t.host, { kind: "leave", id: r.id, version: r.version });
  assert.equal(r.host, t.guest.id);
  // Guest removes both bots -> cannot remove when 0 bots left
  t.run(t.guest, { kind: "removeBot", id: r.id, version: r.version });
  t.run(t.guest, { kind: "removeBot", id: r.id, version: r.version });
  assert.equal(r.players.filter(p => p.bot).length, 0);
  assert.throws(() => t.run(t.guest, { kind: "removeBot", id: r.id, version: r.version }), /chưa có máy/);
  t.run(t.guest, { kind: "leave", id: r.id, version: r.version });

  // 2. 1 human + 1 bot at stake 50 -> pot 9_000 (90 cr); human wins -> +4_000 net, 2_000 loan auto-repay
  const r1 = t.create({ seats: 2, solo: false, stake: 50, bots: 1 });
  t.run(t.host, { kind: "start", id: r1.id, version: r1.version });
  assert.equal(r1.potCents, 9_000);
  assert.equal(t.balance(t.host), openingBalance - 5_000);
  r1.turn = 0;
  r1.step = "roll";
  r1.players[0].horses = [57, 56, 55, 50];
  t.run(t.host, { kind: "roll", id: r1.id, version: r1.version }, () => 1);
  t.run(t.host, { kind: "move", id: r1.id, version: r1.version, horseIndex: 3 });
  assert.equal(r1.status, "finished");
  assert.equal(r1.winnerId, t.host.id);
  assert.deepEqual(r1.settlement, {
    winnerId: t.host.id,
    potCents: 9_000,
    winnerLoanRepaymentCents: 2_000,
    walletChanges: { [t.host.id]: 2_000 },
  });
  assert.equal(t.balance(t.host), openingBalance + 2_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "8000");

  // Rematch preserves bot count, seats, and stake in a fresh waiting room
  t.run(t.host, { kind: "rematch", id: r1.id, version: r1.version }, () => 2);
  const rematchRoom = t.view(t.host).room!;
  assert.equal(rematchRoom.status, "waiting");
  assert.equal(rematchRoom.seats, 2);
  assert.equal(rematchRoom.stake, 50);
  assert.equal(rematchRoom.players.filter(p => p.bot).length, 1);
  t.run(t.host, { kind: "leave", id: rematchRoom.id, version: rematchRoom.version });

  // 3. 1 human + 3 bots at stake 50 -> pot 17_000 (170 cr); bot wins -> NO refund!
  const beforeBotWin = t.balance(t.host);
  const r2 = t.create({ seats: 4, solo: false, stake: 50, bots: 3 });
  t.run(t.host, { kind: "start", id: r2.id, version: r2.version });
  assert.equal(r2.potCents, 17_000);
  assert.equal(t.balance(t.host), beforeBotWin - 5_000);
  const botIdx = r2.players.findIndex(p => p.bot);
  const botId = r2.players[botIdx].id;
  r2.turn = botIdx;
  r2.step = "move";
  r2.dice = 2;
  r2.players[botIdx].horses = [57, 56, 55, 50];
  r2.deadline = t.now();
  assert.equal(tickLudoCreditsRoom(t.club, t.host.id, t.now()), true);
  assert.equal(r2.status, "finished");
  assert.equal(r2.winnerId, botId);
  assert.equal(r2.settlement?.refunded, undefined);
  assert.deepEqual(r2.settlement, {
    winnerId: botId,
    potCents: 17_000,
    walletChanges: { [t.host.id]: -5_000 },
  });
  assert.equal(t.balance(t.host), beforeBotWin - 5_000);
  t.run(t.host, { kind: "leave", id: r2.id, version: r2.version });

  // 4. 1 human + 2 bots at stake 50 -> pot 13_000 (130 cr); human forfeits mid-game -> bot wins, NO refund!
  const beforeForfeit = t.balance(t.host);
  const r3 = t.create({ seats: 3, solo: false, stake: 50, bots: 2 });
  t.run(t.host, { kind: "start", id: r3.id, version: r3.version });
  assert.equal(r3.potCents, 13_000);
  t.run(t.host, { kind: "leave", id: r3.id, version: r3.version });
  assert.equal(r3.status, "finished");
  assert.equal(r3.players.find(p => p.id === r3.winnerId)?.bot, true);
  assert.equal(r3.settlement?.refunded, undefined);
  assert.equal(t.balance(t.host), beforeForfeit - 5_000);

  // 5. Mixed 2 humans + 1 bot at stake 50 -> pot 14_000 (140 cr); 1 human leaves -> game continues -> other human wins pot
  const beforeGuest = t.balance(t.guest);
  const r4 = t.create({ seats: 3, solo: false, stake: 50, bots: 1 });
  t.join(t.guest, r4.id);
  t.run(t.host, { kind: "start", id: r4.id, version: r4.version });
  assert.equal(r4.potCents, 14_000);
  t.run(t.host, { kind: "leave", id: r4.id, version: r4.version });
  assert.equal(r4.status, "playing");
  const guestIdx = r4.players.findIndex(p => p.id === t.guest.id);
  r4.turn = guestIdx;
  r4.step = "roll";
  r4.players[guestIdx].horses = [57, 56, 55, 50];
  t.run(t.guest, { kind: "roll", id: r4.id, version: r4.version }, () => 1);
  t.run(t.guest, { kind: "move", id: r4.id, version: r4.version, horseIndex: 3 });
  assert.equal(r4.status, "finished");
  assert.equal(r4.winnerId, t.guest.id);
  assert.equal(r4.settlement?.potCents, 14_000);
  assert.equal(t.balance(t.guest), beforeGuest + 9_000);
});
