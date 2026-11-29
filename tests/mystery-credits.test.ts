import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import {
  adjustGameCredits, applyMysteryBoxCommand, awardGameCredits, creditLoanStatus,
  creditWalletBalance, dropMemberFromGames, gamesView, settleExpiredMysteryTurns,
} from "../lib/games";
import { parseMysteryCommand, type MysteryCommand } from "../lib/mystery-box";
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
  const command = (kind: "join" | "ready" | "start" | "leave") => parseMysteryCommand({
    kind, roomId: id, version: room().version, requestId: crypto.randomUUID(), ...(kind === "ready" ? { ready: true } : {}),
  });
  const open = () => run(host, { kind: "create", requestId: id, traps: 2, stake });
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
