import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import {
  adjustGameCredits, applyCityCreditsCommand, awardGameCredits, cityCreditsView, creditLoanStatus,
  closeCityCreditRooms, creditWalletBalance, dropMemberFromGames, gamesView, settleExpiredCityRooms, tickCityCreditsRoom,
} from "../lib/games";
import { cityRank, parseCityCommand, type CityCommand, type CityRoom } from "../lib/nhip-pho";
import { cityRounds } from "../lib/nhip-pho-board";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";

const openingBalance = 1_000_000;
const creditUnit = 100;

function fixture() {
  const club = createClub("test-city-credits");
  const [host, guest, third] = ["host", "guest", "third"].map((id): Member => ({
    id, name: "Thành viên " + id, studentId: "CITY-" + id, userId: "city-player-" + id, role: "member",
    active: true, joined: "2020-01-01", availability: [], extraDuties: false,
  }));
  club.members = [host, guest, third];
  let at = 1_800_000_000_000;
  let roomSeq = 0;
  const run = (member: Member, command: CityCommand, draw?: (max: number) => number) =>
    applyCityCreditsCommand(club, member, command, at++, draw);
  const room = (): CityRoom => club.cityGame!.rooms[0];
  const view = (member = host) => cityCreditsView(club, member.id, at);
  const create = (options: { solo?: boolean; seats?: 2 | 3 | 4; stake?: number; member?: Member } = {}) => {
    const pick = roomSeq++;
    run(options.member ?? host, {
      kind: "create",
      seats: options.seats ?? 2,
      solo: options.solo ?? false,
      ...(options.stake !== undefined ? { stake: options.stake } : {}),
    }, max => pick % max);
    return room();
  };
  const join = (member = guest, id = room().id) => run(member, { kind: "join", id });
  const move = (
    member: Member,
    action: Omit<Extract<CityCommand, { version: number }>, "id" | "version">,
    options: { dice?: [number, number] } = {},
  ) => {
    const currentRoom = room();
    const dice = options.dice?.map(face => face - 1);
    run(member, { ...action, id: currentRoom.id, version: currentRoom.version }, dice ? () => dice.shift()! : undefined);
  };
  const balance = (member: Member) => creditWalletBalance(club, member.id);
  const setBalance = (member: Member, amountCents: number) => adjustGameCredits(club, {
    mode: "set", operationId: crypto.randomUUID(), memberId: member.id, amountCents,
    walletVersion: gamesView(club, member.id, 0).wallet.version,
  }, "credit-operator", at++);
  const pair = (one = host, two = guest) => {
    activateCreditSharing(club, at++);
    const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
    applySharingAction(club, one, "inviteCupid", { ...consent, memberId: two.id, cupidTag: "ViPhoMeo" }, at++);
    const invite = club.sharing!.invites[0];
    applySharingAction(club, two, "answerSharingInvite", { ...consent, id: invite.id, accept: true }, at++);
  };
  const advance = (ms: number) => { at += ms; return at; };
  return { club, host, guest, third, run, room, view, create, join, move, balance, setBalance, pair, now: () => at, advance };
}

test("Phố Mèo solo and free rooms force stake 0 and never touch credits", () => {
  const t = fixture();
  const parsed = parseCityCommand({ kind: "create", seats: 2, solo: true, stake: 500 });
  assert.deepEqual(parsed, { kind: "create", seats: 2, solo: true });

  const soloRoom = t.create({ solo: true, stake: 500 });
  assert.equal(soloRoom.stake, 0);
  assert.equal(soloRoom.potCents, undefined);
  assert.equal(soloRoom.players[1].bot, true);
  let seed = 7_919;
  const draw = (max: number) => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed % max;
  };
  for (let step = 0; step < 260 && soloRoom.phase.kind !== "finished"; step++) {
    tickCityCreditsRoom(t.club, t.host.id, soloRoom.deadline, draw);
  }
  assert.equal(soloRoom.phase.kind, "finished");
  assert.equal(soloRoom.settlement, undefined);
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(pendingCreditEntries(t.club.games), undefined);

  // Dismiss finished solo room and verify free multiplayer room (stake: 0)
  t.move(t.host, { kind: "leave" });
  const freeRoom = t.create({ solo: false, stake: 0 });
  assert.equal(freeRoom.stake, 0);
  assert.equal(t.view(t.guest).open[0]?.stake, undefined);
  assert.equal(t.view(t.host).balanceCents, openingBalance);
  assert.equal(t.view(t.host).maxStake, openingBalance / creditUnit);
  t.join(t.guest);
  t.move(t.host, { kind: "start" });
  assert.equal(freeRoom.potCents, undefined);
  t.move(t.guest, { kind: "leave" });
  assert.equal(freeRoom.phase.kind, "finished");
  assert.equal(freeRoom.settlement, undefined);
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(t.balance(t.guest), openingBalance);
});

test("Wagered Phố Mèo validates stake affordability on create, join and start without partial debits", () => {
  const t = fixture();
  assert.throws(() => parseCityCommand({ kind: "create", seats: 2, solo: false, stake: -5 }), /Mức cược/);
  assert.throws(() => parseCityCommand({ kind: "create", seats: 2, solo: false, stake: 12.5 }), /Mức cược/);
  assert.deepEqual(parseCityCommand({ kind: "create", seats: 3, solo: false, stake: 250 }),
    { kind: "create", seats: 3, solo: false, stake: 250 });

  t.setBalance(t.host, 4_000);
  assert.throws(() => t.create({ stake: 50 }), /không đủ hạt dẻ/);
  assert.equal(t.club.cityGame?.rooms.length ?? 0, 0);

  t.setBalance(t.host, 50_000);
  t.setBalance(t.guest, 4_000);
  clearPendingCreditEntries(t.club.games);

  const created = t.create({ stake: 50 });
  assert.equal(created.stake, 50);
  assert.equal(t.balance(t.host), 50_000);
  assert.equal(t.view(t.third).open[0]?.stake, 50);
  assert.throws(() => t.join(t.guest), /không đủ hạt dẻ/);
  assert.equal(created.players.length, 1);

  t.setBalance(t.guest, 20_000);
  t.join(t.guest);
  assert.equal(created.players.length, 2);
  assert.equal(t.balance(t.host), 50_000);
  assert.equal(t.balance(t.guest), 20_000);

  // Guest spends credits before host presses start -> start fails atomically
  t.setBalance(t.guest, 3_000);
  clearPendingCreditEntries(t.club.games);
  assert.throws(() => t.move(t.host, { kind: "start" }), /không đủ hạt dẻ/);
  assert.equal(created.phase.kind, "waiting");
  assert.equal(created.potCents, undefined);
  assert.equal(t.balance(t.host), 50_000);
  assert.equal(t.balance(t.guest), 3_000);
  assert.equal(pendingCreditEntries(t.club.games), undefined);
});

test("Wagered Phố Mèo 12-round win pays full pot, auto-repays 50% net profit toward loan and strips private fields", () => {
  const t = fixture();
  t.setBalance(t.host, openingBalance);
  t.club.games!.wallets[t.host.id].loanDebtCents = "20000";
  clearPendingCreditEntries(t.club.games);

  const r = t.create({ stake: 100 });
  t.join(t.guest);
  t.move(t.host, { kind: "start" });

  assert.equal(r.potCents, 20_000);
  assert.equal(t.balance(t.host), openingBalance - 10_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);

  // Move to final round end phase with host ahead in net worth
  r.round = cityRounds;
  r.turn = 1;
  r.phase = { kind: "end" };
  r.players[0].cash = 2_400;
  r.players[1].cash = 1_100;
  t.move(t.guest, { kind: "end" });

  assert.equal(r.phase.kind, "finished");
  assert.equal(r.settled, true);
  assert.equal(cityRank(r)[0].id, t.host.id);
  // Net profit = 20_000 - 10_000 = 10_000 -> 50% auto loan repay = 5_000
  assert.deepEqual(r.settlement, {
    winnerId: t.host.id,
    potCents: 20_000,
    winnerLoanRepaymentCents: 5_000,
    walletChanges: { [t.host.id]: 5_000, [t.guest.id]: -10_000 },
  });
  assert.equal(t.balance(t.host), openingBalance + 5_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "15000");

  assert.deepEqual(pendingCreditEntries(t.club.games)?.map(entry => [entry.kind, entry.changeCents]), [
    ["nhipPho", -10_000],
    ["nhipPho", -10_000],
    ["nhipPho", 20_000],
    ["loanRepayment", -5_000],
  ]);

  const hostView = t.view(t.host);
  assert.equal(hostView.balanceCents, openingBalance + 5_000);
  assert.deepEqual(hostView.room?.settlement, r.settlement);
  assert.equal(Object.hasOwn(hostView.room!, "wageredBy"), false);
  assert.equal(Object.hasOwn(hostView.room!, "stakeDebits"), false);
  assert.equal(Object.hasOwn(hostView.room!, "decks"), false);
});

test("Cupid shared wallet pair in Phố Mèo validates combined stake and computes net profit without self-repayment", () => {
  const t = fixture();
  t.setBalance(t.host, 25_000);
  t.setBalance(t.guest, 25_000);
  t.pair(t.host, t.guest);
  assert.equal(t.view(t.host).cupidPartnerId, t.guest.id);

  // Each sees 25_000 balanceCents (total 50_000); stake 500 (50_000 per seat) is rejected immediately
  assert.throws(() => t.create({ stake: 500 }), /không đủ hạt dẻ/);

  // Create & join at stake 200 (20_000/seat -> 40_000 combined), then reduce combined wallet before start
  const r = t.create({ stake: 200 });
  t.join(t.guest);
  t.setBalance(t.host, 15_000);
  assert.throws(() => t.move(t.host, { kind: "start" }), /Ví Cupid .*không đủ hạt dẻ/);
  assert.equal(r.phase.kind, "waiting");
  assert.equal(t.balance(t.host), 15_000);
  assert.equal(t.balance(t.guest), 15_000);

  // Restore to 70_000 each (140_000 total) with personal debt; 2-player Cupid-only win has 0 net profit
  t.setBalance(t.host, 70_000);
  t.club.games!.wallets[t.host.id].loanDebtCents = "10000";
  t.move(t.host, { kind: "start" });
  assert.equal(r.potCents, 40_000);
  assert.equal(t.balance(t.host), 50_000);
  assert.equal(t.balance(t.guest), 50_000);

  t.move(t.guest, { kind: "leave" });
  assert.equal(r.phase.kind, "finished");
  assert.equal(r.settled, true);
  assert.equal(t.balance(t.host), 70_000);
  assert.equal(t.balance(t.guest), 70_000);
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "10000");
  assert.deepEqual(r.settlement, {
    winnerId: t.host.id,
    potCents: 40_000,
    walletChanges: { [t.host.id]: 0, [t.guest.id]: 0 },
  });

  // Dismiss and test 3-player match: Cupid pair + third player (stake 100 -> pot 30_000 -> net profit 10_000 -> 5_000 loan repay)
  t.move(t.host, { kind: "leave" });
  const r3 = t.create({ seats: 3, stake: 100 });
  t.join(t.guest);
  t.join(t.third);
  t.move(t.host, { kind: "start" });
  assert.equal(r3.potCents, 30_000);
  // Cupid pair spent 20_000 total -> each down 10_000 (70_000 -> 60_000); third down 10_000
  assert.equal(t.balance(t.host), 60_000);
  assert.equal(t.balance(t.guest), 60_000);
  assert.equal(t.balance(t.third), openingBalance - 10_000);

  t.move(t.third, { kind: "leave" });
  t.move(t.guest, { kind: "leave" });
  assert.equal(r3.phase.kind, "finished");
  // Pot 30_000 - 2*10_000 = 10_000 net profit -> 5_000 repaid -> shared purse +25_000 from 120_000 = 145_000 (72_500 each)
  assert.equal(creditLoanStatus(t.club, t.host.id).debtCents, "5000");
  assert.equal(t.balance(t.host), 72_500);
  assert.equal(t.balance(t.guest), 72_500);
  assert.deepEqual(r3.settlement, {
    winnerId: t.host.id,
    potCents: 30_000,
    winnerLoanRepaymentCents: 5_000,
    walletChanges: { [t.host.id]: 2_500, [t.guest.id]: 2_500, [t.third.id]: -10_000 },
  });
});

test("Bankrupt, debt timeout and repeated ticks settle wagered Phố Mèo exactly once", () => {
  const t = fixture();
  const r = t.create({ stake: 150 });
  t.join(t.guest);
  t.move(t.host, { kind: "start" });
  clearPendingCreditEntries(t.club.games);

  // Force host into unpayable debt and trigger timeout via tickCityCreditsRoom (GET path)
  r.players[0].cash = 10;
  r.players[0].position = 2;
  r.holdings[4] = { owner: t.guest.id, level: 0 };
  t.move(t.host, { kind: "roll" }, { dice: [1, 1] });
  assert.equal(r.phase.kind, "debt");

  assert.equal(tickCityCreditsRoom(t.club, t.guest.id, r.deadline), true);
  assert.equal(r.phase.kind, "finished");
  assert.equal(r.settled, true);
  assert.equal(r.settlement?.winnerId, t.guest.id);
  assert.equal(t.balance(t.guest), openingBalance + 15_000);
  assert.equal(t.balance(t.host), openingBalance - 15_000);

  // Repeated ticks and leaves must never double-settle
  assert.equal(tickCityCreditsRoom(t.club, t.guest.id, r.deadline + 1_000), false);
  assert.equal(settleExpiredCityRooms(t.club, r.deadline + 2_000), false);
  t.move(t.host, { kind: "leave" });
  t.move(t.guest, { kind: "leave" });
  assert.equal(t.balance(t.guest), openingBalance + 15_000);
  assert.equal(t.balance(t.host), openingBalance - 15_000);
  assert.equal(pendingCreditEntries(t.club.games)?.filter(row => row.kind === "nhipPho" && row.changeCents === 30_000).length, 1);

  // Also verify explicit bankrupt command
  const r2 = t.create({ stake: 50 });
  t.join(t.guest);
  t.move(t.host, { kind: "start" });
  r2.players[0].cash = 5;
  r2.players[0].position = 2;
  r2.holdings[4] = { owner: t.guest.id, level: 0 };
  t.move(t.host, { kind: "roll" }, { dice: [1, 1] });
  t.move(t.host, { kind: "bankrupt" });
  assert.equal(r2.phase.kind, "finished");
  assert.equal(r2.settlement?.winnerId, t.guest.id);
  assert.equal(t.balance(t.guest), openingBalance + 20_000);
  assert.equal(t.balance(t.host), openingBalance - 20_000);
});

test("Retiring Phố Mèo closes waiting rooms and returns each running room's stakes once", () => {
  const t = fixture();
  const playing = t.create({ stake: 100 });
  t.join();
  t.move(t.host, { kind: "start" });
  const waiting = t.create({ member: t.third, stake: 100 });
  assert.equal(t.balance(t.host), openingBalance - 10_000);
  assert.equal(t.balance(t.guest), openingBalance - 10_000);
  clearPendingCreditEntries(t.club.games);

  assert.equal(closeCityCreditRooms(t.club, t.now()), true);
  assert.equal(closeCityCreditRooms(t.club, t.now() + 1), false);
  assert.equal(playing.phase.kind, "finished");
  assert.equal(playing.settlement?.refunded, true);
  assert.equal(waiting.phase.kind, "finished");
  assert.deepEqual([t.balance(t.host), t.balance(t.guest), t.balance(t.third)], Array(3).fill(openingBalance));
  assert.equal(pendingCreditEntries(t.club.games)?.filter(entry => entry.changeCents === 10_000).length, 2);
});

test("Expired 24h wagered Phố Mèo rooms and erased players refund stakes once and reserve headroom", () => {
  const t = fixture();
  const max = Number.MAX_SAFE_INTEGER;
  t.setBalance(t.host, max - 25_000);
  const r = t.create({ stake: 100 });
  t.join(t.guest);
  t.move(t.host, { kind: "start" });

  // Headroom reserves the potential 20_000 pot while the match is live
  const notReserved = max - t.balance(t.host);
  assert.throws(() => awardGameCredits(t.club, t.host.id, notReserved - 19_999, "QA intake", t.now()), /vượt giới hạn/);

  // 24h idle expiry refunds both players once via settleExpiredCityRooms
  const expiredAt = t.advance(25 * 60 * 60_000);
  assert.equal(settleExpiredCityRooms(t.club, expiredAt), true);
  assert.equal(settleExpiredCityRooms(t.club, expiredAt + 1_000), false);
  assert.equal(r.phase.kind, "finished");
  assert.equal(r.settled, true);
  assert.equal(r.settlement?.refunded, true);
  assert.equal(r.settlement?.winnerId, undefined);
  assert.equal(t.balance(t.host), max - 25_000);
  assert.equal(t.balance(t.guest), openingBalance);

  // Member deletion mid-match refunds remaining player once and scrubs erased member
  t.setBalance(t.host, openingBalance);
  t.move(t.host, { kind: "leave" });
  const r2 = t.create({ stake: 200 });
  t.join(t.guest);
  t.move(t.host, { kind: "start" });
  clearPendingCreditEntries(t.club.games);
  dropMemberFromGames(t.club, t.guest.id, true, t.now());
  dropMemberFromGames(t.club, t.guest.id, true, t.now() + 1);
  assert.equal(r2.phase.kind, "finished");
  assert.equal(r2.settled, true);
  assert.equal(r2.settlement?.refunded, true);
  assert.equal(t.balance(t.host), openingBalance);
  assert.equal(r2.players.some(player => player.id === t.guest.id), false);
  assert.equal(Object.hasOwn(r2.settlement?.walletChanges ?? {}, t.guest.id), false);
  assert.equal(pendingCreditEntries(t.club.games)?.filter(row => row.kind === "nhipPho" && row.changeCents === 20_000).length, 2);
});
