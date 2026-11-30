import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import {
  adjustGameCredits, applyMysteryBoxCommand, awardGameCredits, creditLoanStatus,
  creditWalletBalance, dropMemberFromGames, gamesView, mysteryBoxView, settleExpiredMysteryTurns,
} from "../lib/games";
import { MYSTERY_BOT_TURN_MS, mysteryRoomPotCents, parseMysteryCommand, type MysteryCommand } from "../lib/mystery-box";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";

const openingBalance = 1_000_000;
const creditUnit = 100;

function fixture(stake = 100) {
  const club = createClub("test-mystery-credits");
  const [host, guest, other] = ["host", "guest", "other"].map((id): Member => ({
    id, name: "Thành viên " + id, studentId: "MYSTERY-" + id, userId: "mystery-player-" + id, role: "member",
    active: true, joined: "2020-01-01", availability: [], extraDuties: false,
  }));
  club.members = [host, guest, other];
  const id = crypto.randomUUID();
  let at = 1_800_000_000_000;
  const run = (member: Member, command: MysteryCommand) => applyMysteryBoxCommand(club, member.id, command, at++, () => 0);
  const room = () => club.games!.mysteryRooms!.find(item => item.id === id)!;
  const command = (kind: "join" | "ready" | "start" | "leave" | "draw" | "pass" | "addBot" | "removeBot") => parseMysteryCommand({
    kind, roomId: id, version: room().version, requestId: crypto.randomUUID(), ...(kind === "ready" ? { ready: true } : {}),
  });
  const open = (bots?: number, traps = 2) => run(host, {
    kind: "create", requestId: id, traps, stake, ...(bots ? { bots } : {}),
  });
  const ready = (member = guest) => {
    run(member, command("join"));
    run(host, command("ready"));
    run(member, command("ready"));
  };
  const balance = (member: Member) => creditWalletBalance(club, member.id);
  const setBalance = (member: Member, amountCents: number) => adjustGameCredits(club, {
    mode: "set", operationId: crypto.randomUUID(), memberId: member.id, amountCents,
    walletVersion: gamesView(club, member.id, 0).wallet.version,
  }, "credit-operator", at++);
  const pair = (one = host, two = guest) => {
    activateCreditSharing(club, at++);
    const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
    applySharingAction(club, one, "inviteCupid", { ...consent, memberId: two.id, cupidTag: "ViChung" }, at++);
    const invite = club.sharing!.invites[0];
    applySharingAction(club, two, "answerSharingInvite", { ...consent, id: invite.id, accept: true }, at++);
    return invite.id;
  };
  return { club, host, guest, other, run, room, command, open, ready, balance, setBalance, pair, now: () => at };
}

test("Mystery room charges only when every player is ready and pays a whole pot exactly once", () => {
  const t = fixture();
  t.open();
  t.run(t.guest, t.command("join"));
  t.run(t.guest, t.command("ready"));
  assert.throws(() => t.run(t.host, t.command("start")));
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(t.balance(t.guest), openingBalance);
  t.run(t.host, t.command("ready"));
  const start = t.command("start");
  t.run(t.host, start);
  t.run(t.host, start);
  assert.equal(t.balance(t.host), 990_000);
  assert.equal(t.balance(t.guest), 990_000);
  const giveUp = t.command("leave");
  t.run(t.guest, giveUp);
  t.run(t.guest, giveUp);
  assert.equal(t.room().winnerId, t.host.id);
  assert.equal(t.balance(t.host), 1_010_000);
  assert.equal(t.balance(t.guest), 990_000);
  assert.deepEqual(pendingCreditEntries(t.club.games)?.map(row => [row.kind, row.changeCents]),
    [["mysteryBox", -10_000], ["mysteryBox", -10_000], ["mysteryBox", 20_000]]);
});

test("A guest with insufficient credits leaves every stake untouched and the room waiting", () => {
  const t = fixture(500);
  t.open();
  t.ready();
  t.setBalance(t.guest, 40_000);
  clearPendingCreditEntries(t.club.games);
  assert.throws(() => t.run(t.host, t.command("start")), /không đủ credits/);
  assert.equal(t.room().status, "waiting");
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(t.balance(t.guest), 40_000);
  assert.equal(pendingCreditEntries(t.club.games), undefined);
});

test("A shared Cupid wallet must cover both confirmed seats and credits move only as a single purse", () => {
  const t = fixture(500);
  t.setBalance(t.host, 25_000);
  t.setBalance(t.guest, 25_000);
  t.pair();
  t.open();
  t.ready();
  assert.throws(() => t.run(t.host, t.command("start")), /Ví Cupid .*không đủ credits/);
  assert.equal(t.balance(t.host), 25_000);
  assert.equal(t.balance(t.guest), 25_000);
  t.setBalance(t.host, 70_000);
  // An existing personal loan is repaid from net game income only, so play
  // between two seats of the same wallet does not generate loan repayments.
  t.club.games!.wallets[t.host.id].loanDebtCents = "10000";
  t.run(t.host, t.command("start"));
  assert.equal(t.balance(t.host), 20_000);
  assert.equal(t.balance(t.guest), 20_000);
  t.run(t.guest, t.command("leave"));
  assert.equal(t.balance(t.host), 70_000);
  assert.equal(t.balance(t.guest), 70_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "10000");
});

test("The remaining pot reserves capacity under other wallet changes and net winnings repay debt", () => {
  const t = fixture();
  const max = Number.MAX_SAFE_INTEGER;
  t.setBalance(t.host, max - 25_000);
  t.club.games!.wallets[t.host.id].loanDebtCents = "20000";
  t.open();
  t.ready();
  t.run(t.host, t.command("start"));
  const notReserved = max - t.balance(t.host);
  assert.throws(() => awardGameCredits(t.club, t.host.id, notReserved - 19_999, "QA intake", t.now()), /vượt giới hạn/);
  t.run(t.guest, t.command("leave"));
  assert.equal(t.room().winnerId, t.host.id);
  assert.equal(t.balance(t.host), max - 20_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "15000");
});

test("Deleting an account in a live Mystery room refunds each prior stake once and erases the room", () => {
  const t = fixture(250);
  t.open();
  t.ready();
  t.run(t.host, t.command("start"));
  dropMemberFromGames(t.club, t.guest.id, true, t.now());
  dropMemberFromGames(t.club, t.guest.id, true, t.now() + 1);
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(t.club.games!.mysteryRooms!.length, 0);
  assert.equal(Object.hasOwn(t.club.games!.wallets, t.guest.id), false);
  const refunds = pendingCreditEntries(t.club.games)?.filter(row => row.changeCents === 250 * creditUnit);
  assert.equal(refunds?.length, 2);
});

test("An expired turn settles once and pays the remaining player across repeated reads", () => {
  const t = fixture();
  t.open();
  t.ready();
  t.run(t.host, t.command("start"));
  const next = t.now() + 120_000;
  assert.equal(settleExpiredMysteryTurns(t.club, next), true);
  assert.equal(settleExpiredMysteryTurns(t.club, next), false);
  assert.equal(t.room().status, "finished");
  assert.equal(t.balance(t.host) + t.balance(t.guest), openingBalance * 2);
  assert.equal(pendingCreditEntries(t.club.games)?.filter(row => row.changeCents === 20_000).length, 1);
});

test("mysteryBoxView exposes cupidPartnerId and accurate settlement receipts across win, loan repay, Cupid, cancel and refund", () => {
  // 1. Normal win with 50% automatic loan repayment
  const t = fixture(100);
  t.setBalance(t.host, openingBalance);
  t.club.games!.wallets[t.host.id].loanDebtCents = "20000";
  t.open();
  t.ready();
  assert.equal(mysteryBoxView(t.club, t.host.id, 1, t.now()).settlement, undefined);
  t.run(t.host, t.command("start"));
  assert.equal(mysteryBoxView(t.club, t.host.id, 2, t.now()).settlement, undefined);
  t.run(t.guest, t.command("leave"));
  const hostWin = mysteryBoxView(t.club, t.host.id, 3, t.now());
  assert.equal(hostWin.cupidPartnerId, undefined);
  assert.deepEqual(hostWin.settlement, {
    stakeCents: 10_000,
    potCents: 20_000,
    payoutCents: 20_000,
    netCents: 10_000,
    loanRepaymentCents: 5_000,
    walletChangeCents: 5_000,
  });
  const guestLoss = mysteryBoxView(t.club, t.guest.id, 3, t.now());
  assert.equal(guestLoss.room, null);

  // 2. Cupid pair playing together -> cupidPartnerId exposed and walletChangeCents reflects shared purse
  const c = fixture(200);
  c.setBalance(c.host, 70_000);
  c.setBalance(c.guest, 70_000);
  c.pair(c.host, c.guest);
  c.open();
  c.ready();
  c.run(c.host, c.command("start"));
  c.run(c.guest, c.command("leave"));
  const cupidView = mysteryBoxView(c.club, c.host.id, 4, c.now());
  assert.equal(cupidView.cupidPartnerId, c.guest.id);
  assert.deepEqual(cupidView.settlement, {
    stakeCents: 20_000,
    potCents: 40_000,
    payoutCents: 40_000,
    netCents: 0,
    walletChangeCents: 0,
  });

  // 3. Cancelled waiting room -> zero amounts receipt
  const cancelled = fixture(100);
  cancelled.open();
  cancelled.run(cancelled.guest, cancelled.command("join"));
  cancelled.run(cancelled.host, cancelled.command("leave"));
  const cancelledView = mysteryBoxView(cancelled.club, cancelled.guest.id, 5, cancelled.now());
  assert.equal(cancelledView.room?.status, "cancelled");
  assert.deepEqual(cancelledView.settlement, {
    stakeCents: 0,
    potCents: 0,
    payoutCents: 0,
    netCents: 0,
    walletChangeCents: 0,
  });

  // 4. Simultaneous deactivation -> no-winner refund receipt
  const refunded = fixture(150);
  refunded.open();
  refunded.ready();
  refunded.run(refunded.host, refunded.command("start"));
  refunded.host.active = false;
  refunded.guest.active = false;
  assert.equal(settleExpiredMysteryTurns(refunded.club, refunded.now() + 1_000), true);
  const refundedView = mysteryBoxView(refunded.club, refunded.host.id, 6, refunded.now() + 1_000);
  assert.equal(refundedView.room?.status, "finished");
  assert.equal(refundedView.room?.finishReason, "no-winner");
  assert.deepEqual(refundedView.settlement, {
    stakeCents: 15_000,
    potCents: 30_000,
    payoutCents: 15_000,
    netCents: 0,
    walletChangeCents: 0,
    refunded: true,
  });
});

test("Russian Roulette Bots contribute 80% stake: 1 human + 1 bot human win, bot win, and reserve headroom", () => {
  // 1a. 1 human + 1 bot @ 100cr -> reserve headroom = 18_000 (not 20_000) & human wins pot 180cr (+80cr net)
  const t = fixture(100);
  const max = Number.MAX_SAFE_INTEGER;
  t.setBalance(t.host, max - 20_000);
  t.open(1, 11);
  t.run(t.host, t.command("ready"));
  clearPendingCreditEntries(t.club.games);
  t.run(t.host, t.command("start"));
  assert.equal(mysteryRoomPotCents(100, t.room().seats), 18_000);
  assert.equal(t.balance(t.host), max - 30_000);
  // Only 1 human debit recorded (bot never debited)
  assert.deepEqual(pendingCreditEntries(t.club.games)?.map(row => [row.memberId, row.changeCents]), [[t.host.id, -10_000]]);
  // Reserved headroom is 18_000 (not 20_000): awarding 12_001 fails, awarding 12_000 succeeds
  assert.throws(() => awardGameCredits(t.club, t.host.id, 12_001, "QA bot reserve", t.now()), /vượt giới hạn/);

  // Make tile 0 the sole safe tile and 1..11 traps: host draws safe tile 0 -> passes -> bot MUST hit a trap on tick!
  t.room().trapTiles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  t.run(t.host, t.command("draw")); // draws tile 0 (safe)
  assert.equal(t.room().turnShots, 1);
  const beforePass = t.now();
  t.run(t.host, t.command("pass")); // hands turn to bot:1 with MYSTERY_BOT_TURN_MS deadline
  assert.equal(t.room().turnMemberId, "bot:1");
  assert.equal(t.room().turnDeadline, beforePass + MYSTERY_BOT_TURN_MS);
  assert.equal(settleExpiredMysteryTurns(t.club, t.room().turnDeadline!), true);
  assert.equal(t.room().status, "finished");
  assert.equal(t.room().winnerId, t.host.id);
  assert.equal(t.balance(t.host), max - 12_000);
  assert.deepEqual(mysteryBoxView(t.club, t.host.id, 1, t.now()).settlement, {
    stakeCents: 10_000,
    potCents: 18_000,
    payoutCents: 18_000,
    netCents: 8_000,
    walletChangeCents: 8_000,
  });

  // 1b. 1 human + 1 bot @ 100cr -> bot wins -> 0 paid to human, -100cr net receipt
  const l = fixture(100);
  l.open(1, 2);
  l.run(l.host, l.command("ready"));
  clearPendingCreditEntries(l.club.games);
  l.run(l.host, l.command("start"));
  // With random () => 0, trapTiles = [0, 1] and host goes first and draws tile 0 (trap!)
  l.run(l.host, l.command("draw"));
  assert.equal(l.room().status, "finished");
  assert.equal(l.room().winnerId, "bot:1");
  assert.equal(l.balance(l.host), openingBalance - 10_000);
  assert.deepEqual(pendingCreditEntries(l.club.games)?.map(row => [row.memberId, row.changeCents]), [[l.host.id, -10_000]]);
  assert.deepEqual(mysteryBoxView(l.club, l.host.id, 2, l.now()).settlement, {
    stakeCents: 10_000,
    potCents: 18_000,
    payoutCents: 0,
    netCents: -10_000,
    walletChangeCents: -10_000,
  });
});

test("Russian Roulette 2 humans + 2 bots pays 360cr pot, supports Cupid + loan repayment, and refunds only humans on erasure", () => {
  // 2 humans + 2 bots @ 100cr -> pot = 36_000 cents (360 cr)
  const t = fixture(100);
  t.open(2, 2);
  t.ready(t.guest);
  clearPendingCreditEntries(t.club.games);
  t.run(t.host, t.command("start"));
  assert.equal(mysteryRoomPotCents(100, t.room().seats), 36_000);
  assert.equal(t.balance(t.host), openingBalance - 10_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);
  // Eliminate both bots directly, then guest leaves -> host wins full 360cr pot (+260cr net)
  for (const seat of t.room().seats) {
    if (seat.bot) seat.status = "trap";
  }
  t.run(t.guest, t.command("leave"));
  assert.equal(t.room().status, "finished");
  assert.equal(t.room().winnerId, t.host.id);
  assert.equal(t.balance(t.host), openingBalance + 26_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);
  assert.deepEqual(mysteryBoxView(t.club, t.host.id, 1, t.now()).settlement, {
    stakeCents: 10_000,
    potCents: 36_000,
    payoutCents: 36_000,
    netCents: 26_000,
    walletChangeCents: 26_000,
  });

  // Cupid pair (host + guest) + 2 bots @ 100cr with 20_000 personal loan debt
  const c = fixture(100);
  c.setBalance(c.host, 70_000);
  c.setBalance(c.guest, 70_000);
  c.pair(c.host, c.guest);
  c.club.games!.wallets[c.host.id].loanDebtCents = "20000";
  c.open(2, 2);
  c.ready(c.guest);
  c.run(c.host, c.command("start"));
  assert.equal(c.balance(c.host), 60_000);
  assert.equal(c.balance(c.guest), 60_000);
  for (const seat of c.room().seats) {
    if (seat.bot) seat.status = "trap";
  }
  c.run(c.guest, c.command("leave"));
  // Pot = 36_000, betsPaid by Cupid purse = 2 * 10_000 = 20_000 -> netProfit = 16_000 -> 50% loan repay = 8_000
  // Shared purse receives +36_000 - 8_000 = +28_000 (from 120_000 -> 148_000 -> 74_000 each -> walletChangeCents +4_000)
  assert.equal(creditLoanStatus(c.club, c.host.id).debtCents, "12000");
  assert.equal(c.balance(c.host), 74_000);
  assert.equal(c.balance(c.guest), 74_000);
  assert.deepEqual(mysteryBoxView(c.club, c.host.id, 2, c.now()).settlement, {
    stakeCents: 10_000,
    potCents: 36_000,
    payoutCents: 36_000,
    netCents: 16_000,
    loanRepaymentCents: 8_000,
    walletChangeCents: 4_000,
  });

  // Erasing a human in a 2 humans + 2 bots live room refunds ONLY the 2 human seats
  const e = fixture(100);
  e.open(2, 2);
  e.ready(e.guest);
  e.run(e.host, e.command("start"));
  clearPendingCreditEntries(e.club.games);
  dropMemberFromGames(e.club, e.guest.id, true, e.now());
  assert.equal(e.balance(e.host), openingBalance);
  const refunds = pendingCreditEntries(e.club.games)?.filter(row => row.changeCents === 10_000);
  assert.equal(refunds?.length, 2);
});
