import assert from "node:assert/strict";
import test from "node:test";
import { createClub, type Member } from "../lib/club";
import { clearPendingCreditEntries, pendingCreditEntries } from "../lib/credit-history";
import {
  BACCARAT_BET_MS,
  BACCARAT_CUT_CARD,
  BACCARAT_CYCLE_MS,
  BACCARAT_REVEAL_MS,
  BACCARAT_SHOE_SIZE,
  baccaratHandPoints,
  baccaratZoneSummary,
  buildBaccaratRoadmap,
  dealBaccaratHand,
  parseBaccaratCommand,
  parseBaccaratLiveCommand,
  resolveBaccaratBets,
  type BaccaratCard,
  type BaccaratRoadEntry,
} from "../lib/baccarat";
import {
  adjustGameCredits,
  applyBaccaratDeal,
  applyBaccaratLiveBets,
  awardGameCredits,
  baccaratLiveView,
  baccaratNeedsTick,
  baccaratView,
  creditLoanStatus,
  creditWalletBalance,
  dropMemberFromGames,
  gamesView,
  mergeCupidCredits,
  settleExpiredBaccaratTable,
  tickBaccaratTable,
} from "../lib/games";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { sharingConsentVersion } from "../lib/sharing-types";

const c = (rank: BaccaratCard["rank"], suit: BaccaratCard["suit"] = "spades"): BaccaratCard => ({ rank, suit });
const openingBalance = 1_000_000;

function fixture() {
  const club = createClub("test-baccarat");
  const [one, two] = ["one", "two"].map((id): Member => ({
    id,
    name: "Thành viên " + id,
    studentId: "BAC-" + id,
    userId: "bac-player-" + id,
    role: "member",
    active: true,
    joined: "2020-01-01",
    availability: [],
    extraDuties: false,
  }));
  club.members = [one, two];
  let at = 1_860_000_000_000;
  const setBalance = (member: Member, amountCents: number) => adjustGameCredits(club, {
    mode: "set",
    operationId: crypto.randomUUID(),
    memberId: member.id,
    amountCents,
    walletVersion: gamesView(club, member.id, 0).wallet.version,
  }, "credit-operator", at++);
  const pair = () => {
    activateCreditSharing(club, at++);
    const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
    applySharingAction(club, one, "inviteCupid", { ...consent, memberId: two.id, cupidTag: "ViBaccarat" }, at++);
    const invite = club.sharing!.invites[0];
    applySharingAction(club, two, "answerSharingInvite", { ...consent, id: invite.id, accept: true }, at++);
  };
  return { club, one, two, at: () => at++, setBalance, pair };
}

test("Baccarat Punto Banco 3rd-card tableau rules handle naturals, stands, and banker draw matrix", () => {
  assert.equal(baccaratHandPoints([c("10"), c("J"), c("9")]), 9);

  // Natural 8 beats 7 immediately without drawing 3rd cards
  const nat = dealBaccaratHand([c("4"), c("3"), c("4"), c("4"), c("9"), c("9")]);
  assert.equal(nat.natural, true);
  assert.equal(nat.playerCards.length, 2);
  assert.equal(nat.bankerCards.length, 2);
  assert.equal(nat.winner, "player");

  // Player stands on 6 -> Banker with 5 draws
  const standDraw = dealBaccaratHand([c("2"), c("2"), c("4"), c("3"), c("4")]);
  assert.equal(standDraw.natural, false);
  assert.equal(standDraw.playerCards.length, 2);
  assert.equal(standDraw.bankerCards.length, 3);
  assert.equal(standDraw.bankerPoints, 9);
  assert.equal(standDraw.winner, "banker");

  // Banker = 3: draws unless Player 3rd card = 8
  const b3Skip8 = dealBaccaratHand([c("2"), c("A"), c("3"), c("2"), c("8"), c("5")]);
  assert.equal(b3Skip8.playerCards.length, 3);
  assert.equal(b3Skip8.bankerCards.length, 2);

  const b3Draw5 = dealBaccaratHand([c("2"), c("A"), c("3"), c("2"), c("5"), c("6")]);
  assert.equal(b3Draw5.playerCards.length, 3);
  assert.equal(b3Draw5.bankerCards.length, 3);
  assert.equal(b3Draw5.bankerPoints, 9);

  // Banker = 6: draws only when Player 3rd card = 6 or 7
  const b6Skip5 = dealBaccaratHand([c("A"), c("4"), c("4"), c("2"), c("5"), c("3")]);
  assert.equal(b6Skip5.bankerCards.length, 2);

  const b6Draw7 = dealBaccaratHand([c("A"), c("4"), c("4"), c("2"), c("7"), c("3")]);
  assert.equal(b6Draw7.bankerCards.length, 3);
  assert.equal(b6Draw7.bankerPoints, 9);
});

test("Baccarat 5-zone payouts resolve Player, Banker 0.95:1, Tie 8:1 + Push, and Pairs 11:1", () => {
  // Banker win + Banker Pair
  const bWin = resolveBaccaratBets(
    { player: 10, banker: 100, tie: 20, playerPair: 5, bankerPair: 10 },
    { winner: "banker", playerPair: false, bankerPair: true },
  );
  // Stake: 145 cr = 14_500 cents. Return: 100*195 + 10*1200 = 19_500 + 12_000 = 31_500 cents. Net: +17_000.
  assert.equal(bWin.totalStakeCents, 14_500);
  assert.equal(bWin.totalPayoutCents, 31_500);
  assert.equal(bWin.netCents, 17_000);

  // Tie pushes Player & Banker while paying Tie 8:1
  const tieRes = resolveBaccaratBets(
    { player: 50, banker: 50, tie: 10, playerPair: 0, bankerPair: 0 },
    { winner: "tie", playerPair: false, bankerPair: false },
  );
  // Stake: 110 cr (11_000). Return: 5_000 + 5_000 + 9_000 = 19_000. Net: +8_000.
  assert.equal(tieRes.totalPayoutCents, 19_000);
  assert.equal(tieRes.netCents, 8_000);
});

test("Baccarat Big Road computes streak columns, Tie slashes, Dragon Tails, and hot streaks", () => {
  const entries: BaccaratRoadEntry[] = [
    // 7 consecutive Banker wins -> bends at row 5 col 0 -> col 1!
    ...Array.from({ length: 7 }, (_, idx): BaccaratRoadEntry => ({
      round: idx + 1, winner: "banker", playerPoints: 2, bankerPoints: 8, natural: true, playerPair: false, bankerPair: false,
    })),
    { round: 8, winner: "tie", playerPoints: 5, bankerPoints: 5, natural: false, playerPair: false, bankerPair: false },
    { round: 9, winner: "player", playerPoints: 9, bankerPoints: 1, natural: true, playerPair: true, bankerPair: false },
  ];
  const road = buildBaccaratRoadmap(entries);
  assert.equal(road.bigRoad[5].row, 5);
  assert.equal(road.bigRoad[5].col, 0);
  assert.equal(road.bigRoad[6].row, 5);
  assert.equal(road.bigRoad[6].col, 1); // Dragon Tail!
  assert.equal(road.bigRoad[6].ties, 1); // Tie attached cleanly
  assert.equal(road.bigRoad[7].col, 1);
  assert.equal(road.bigRoad[7].row, 0);
  assert.equal(road.counts.naturals, 8);
  assert.equal(road.counts.pairs, 1);
});

test("Baccarat deal updates atomic Credits, shoe, idempotency, loan repayment, and Cupid shared purse", () => {
  const t = fixture();
  t.club.games ??= { wallets: Object.create(null), rooms: [] };
  t.setBalance(t.one, openingBalance);
  t.club.games.wallets[t.one.id].loanDebtCents = "10000";
  clearPendingCreditEntries(t.club.games);

  // Pick the first remaining card each time to give Banker a natural 9.
  t.club.games.baccaratShoe = {
    shoeNumber: 1,
    cards: [c("2"), c("4"), c("3"), c("5"), ...Array.from({ length: 60 }, () => c("A"))],
    history: [],
    roundSeq: 0,
  };

  const v0 = baccaratView(t.club, t.one.id, 1);
  assert.equal(v0.shoe.remaining, 64);

  const cmd = parseBaccaratCommand({
    kind: "baccaratDeal",
    id: crypto.randomUUID(),
    walletVersion: v0.walletVersion,
    bets: { banker: 100 },
  });
  const round = applyBaccaratDeal(t.club, t.one.id, cmd, t.at(), () => 0);
  assert.equal(round.winner, "banker");
  assert.equal(round.natural, true);
  assert.equal(round.netCents, 9_500);
  assert.equal(round.loanRepaymentCents, 4_750); // 50% of 9_500
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance + 4_750);
  assert.equal(creditLoanStatus(t.club, t.one.id).debtCents, "5250");
  assert.equal(pendingCreditEntries(t.club.games)?.map(e => `${e.kind}:${e.changeCents}`).join(","),
    "baccarat:9500,loanRepayment:-4750");

  // Idempotent replay with same ID returns identical result without re-dealing
  const replay = applyBaccaratDeal(t.club, t.one.id, cmd, t.at());
  assert.equal(replay.round, round.round);
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance + 4_750);

  // Stale walletVersion rejected with 409
  assert.throws(() => applyBaccaratDeal(t.club, t.one.id, { ...cmd, id: crypto.randomUUID(), walletVersion: 0 }, t.at()), /Số dư đã thay đổi/);

  // Cut card auto-reshuffle when < BACCARAT_CUT_CARD
  t.club.games.baccaratShoe!.cards = [c("9"), c("2"), c("A"), c("3")];
  const vNow = baccaratView(t.club, t.one.id, 2);
  const cmd2 = parseBaccaratCommand({
    kind: "baccaratDeal",
    id: crypto.randomUUID(),
    walletVersion: vNow.walletVersion,
    bets: { player: 10 },
  });
  const r2 = applyBaccaratDeal(t.club, t.one.id, cmd2, t.at());
  assert.equal(r2.shoeNumber, 2);
  assert.ok(baccaratView(t.club, t.one.id, 3).shoe.remaining <= BACCARAT_SHOE_SIZE - 4);
  assert.ok(BACCARAT_CUT_CARD < BACCARAT_SHOE_SIZE);

  // Cupid pair shares balance and blocks oversized stake
  t.setBalance(t.one, 5_000);
  t.setBalance(t.two, 5_000);
  t.pair();
  const vCupid = baccaratView(t.club, t.one.id, 4);
  assert.equal(vCupid.cupidPartnerId, t.two.id);
  assert.throws(() => applyBaccaratDeal(t.club, t.one.id, {
    kind: "baccaratDeal",
    id: crypto.randomUUID(),
    walletVersion: vCupid.walletVersion,
    bets: { player: 60, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 },
  }, t.at()), /không đủ hạt dẻ/);
});

test("Live 24/7 Baccarat table rotates continuously with 0 players, migrates legacy shoe, and fast-forwards idle gaps", () => {
  const t = fixture();
  const t0 = 1_900_000_000_000;
  t.club.games = {
    wallets: Object.create(null),
    rooms: [],
    baccaratShoe: {
      shoeNumber: 2,
      cards: Array.from({ length: 64 }, () => c("5")),
      history: [{ round: 5, winner: "banker", playerPoints: 3, bankerPoints: 7, natural: false, playerPair: false, bankerPair: false }],
      roundSeq: 5,
    },
  };

  assert.equal(baccaratNeedsTick(t.club.games, t0, true), false);
  assert.equal(baccaratNeedsTick(t.club.games, t0, false), true);
  assert.equal(tickBaccaratTable(t.club, t0, () => 0), true);

  const table = t.club.games.baccaratTable!;
  assert.equal(table.shoeNumber, 2);
  assert.equal(table.roundNumber, 6);
  assert.equal(table.phase, "betting");
  assert.equal(table.phaseStartedAt, t0);
  assert.equal(table.phaseEndsAt, t0 + BACCARAT_BET_MS);
  assert.equal(table.history.length, 1);

  // Mid-betting does not tick
  assert.equal(baccaratNeedsTick(t.club.games, t0 + BACCARAT_BET_MS - 1, false), false);
  assert.equal(tickBaccaratTable(t.club, t0 + BACCARAT_BET_MS - 1, () => 0), false);

  // At 20s with 0 players: settleExpiredBaccaratTable skips (onlyIfBets=true), while live GET tick advances to revealing
  assert.equal(settleExpiredBaccaratTable(t.club, t0 + BACCARAT_BET_MS, () => 0), false);
  assert.equal(tickBaccaratTable(t.club, t0 + BACCARAT_BET_MS, () => 0), true);
  assert.equal(table.phase, "revealing");
  assert.equal(table.phaseStartedAt, t0 + BACCARAT_BET_MS);
  assert.equal(table.phaseEndsAt, t0 + BACCARAT_CYCLE_MS);
  assert.equal(table.currentResult?.round, 6);
  assert.equal(table.currentResult?.bettorCount, 0);
  assert.equal(table.lastResult?.round, 6);
  assert.equal(table.history.length, 2);

  // At 28s: transitions to round 7 betting, clearing currentResult while keeping lastResult
  assert.equal(tickBaccaratTable(t.club, t0 + BACCARAT_CYCLE_MS, () => 0), true);
  assert.equal(table.phase, "betting");
  assert.equal(table.roundNumber, 7);
  assert.equal(table.currentResult, undefined);
  assert.equal(table.lastResult?.round, 6);

  // Fast-forward 24 hours idle -> skips bulk cycles and simulates at most ~18 recent empty hands
  const dayLater = t0 + 86_400_000;
  assert.equal(tickBaccaratTable(t.club, dayLater, () => 0), true);
  assert.ok(table.phaseStartedAt <= dayLater && dayLater < table.phaseEndsAt);
  assert.ok(table.roundNumber > 3_000);
  assert.ok(table.history.length > 0 && table.history.length <= 72);
});

test("Live Baccarat escrow supports multi-player public pools, delta add/reduce/clear refunds, atomic settlement and loan repay", () => {
  const t = fixture();
  const t0 = 1_910_000_000_000;
  t.setBalance(t.one, openingBalance);
  t.setBalance(t.two, openingBalance);
  t.club.games!.wallets[t.one.id].loanDebtCents = "10000";
  tickBaccaratTable(t.club, t0, () => 0);

  // Stack top of shoe: P=[2,3]=5, B=[4,5]=9 (Banker Natural 9, no pairs)
  const table = t.club.games!.baccaratTable!;
  table.cards = [c("2"), c("4"), c("3"), c("5"), ...Array.from({ length: 80 }, () => c("A"))];
  clearPendingCreditEntries(t.club.games);

  // parseBaccaratLiveCommand allows sum 0 to clear and rejects bad inputs
  assert.deepEqual(
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { player: 0 } }),
    { kind: "setBets", roundNumber: 1, bets: { player: 0, banker: 0, tie: 0, playerPair: 0, bankerPair: 0 } },
  );
  assert.throws(() => parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 0, bets: {} }), /Số ván/);
  assert.throws(() => parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { banker: -5 } }), /không âm/);

  // Player 1 places 100 Banker + 10 PlayerPair (= 11_000 cents escrowed)
  applyBaccaratLiveBets(
    t.club,
    t.one,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { banker: 100, playerPair: 10 } }),
    t0 + 1_000,
  );
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance - 11_000);

  // Player 2 places 80 Player + 20 Banker (= 10_000 cents escrowed)
  applyBaccaratLiveBets(
    t.club,
    t.two,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { player: 80, banker: 20 } }),
    t0 + 2_000,
  );
  const pool1 = baccaratZoneSummary(table.bets);
  assert.deepEqual(pool1.totals, { player: 80, banker: 120, tie: 0, playerPair: 10, bankerPair: 0 });
  assert.deepEqual(pool1.counts, { player: 1, banker: 2, tie: 0, playerPair: 1, bankerPair: 0 });
  assert.equal(pool1.bettorCount, 2);
  assert.equal(pool1.totalCredits, 210);

  // Player 1 adds +50 Banker (delta -5_000), then reduces back to 100 Banker only (delta +6_000 refund)
  applyBaccaratLiveBets(
    t.club,
    t.one,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { banker: 150, playerPair: 10 } }),
    t0 + 3_000,
  );
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance - 16_000);

  applyBaccaratLiveBets(
    t.club,
    t.one,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { banker: 100 } }),
    t0 + 4_000,
  );
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance - 10_000);

  // Player 2 clears all bets (full refund) then re-places 80 Player only
  applyBaccaratLiveBets(
    t.club,
    t.two,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: {} }),
    t0 + 5_000,
  );
  assert.equal(creditWalletBalance(t.club, t.two.id), openingBalance);
  assert.equal(baccaratLiveView(t.club, t.two.id, 1, t0 + 5_000).table.publicPool.bettorCount, 1);

  applyBaccaratLiveBets(
    t.club,
    t.two,
    parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { player: 80 } }),
    t0 + 6_000,
  );
  const viewDuringBet = baccaratLiveView(t.club, t.one.id, 2, t0 + 6_000);
  assert.equal(viewDuringBet.table.myEscrowedCents, 10_000);
  assert.equal(viewDuringBet.table.myBets.banker, 100);
  assert.equal(viewDuringBet.maxStake, openingBalance / 100); // includes escrowed stake on current round

  // Wrong roundNumber rejected with 409
  assert.throws(
    () => applyBaccaratLiveBets(t.club, t.one, parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 99, bets: { banker: 50 } }), t0 + 7_000),
    /đã khóa cược/,
  );

  // Timer expires at t0 + 20s -> settleExpiredBaccaratTable settles BOTH players atomically!
  clearPendingCreditEntries(t.club.games);
  assert.equal(settleExpiredBaccaratTable(t.club, t0 + BACCARAT_BET_MS, () => 0), true);
  assert.equal(table.phase, "revealing");
  assert.equal(Object.keys(table.bets).length, 0);

  // Player 1 won Banker (100 * 195 = 19_500 gross, net +9_500 -> 50% loan repay = 4_750)
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance + 4_750);
  assert.equal(creditLoanStatus(t.club, t.one.id).debtCents, "5250");
  // Player 2 lost 80 Player -> -8_000
  assert.equal(creditWalletBalance(t.club, t.two.id), openingBalance - 8_000);

  const revealView = baccaratLiveView(t.club, t.one.id, 3, t0 + BACCARAT_BET_MS + 500);
  assert.equal(revealView.table.phase, "revealing");
  assert.equal(revealView.table.betDurationMs, BACCARAT_BET_MS);
  assert.equal(revealView.table.revealDurationMs, BACCARAT_REVEAL_MS);
  assert.equal(revealView.table.currentResult?.winner, "banker");
  assert.equal(revealView.table.currentResult?.bettorCount, 2);
  assert.deepEqual(revealView.table.currentResult?.zoneTotals, { player: 80, banker: 100, tie: 0, playerPair: 0, bankerPair: 0 });
  assert.equal(revealView.table.currentResult?.settledBets[t.one.id]?.loanRepaymentCents, 4_750);
  assert.equal(revealView.table.currentResult?.settledBets[t.one.id]?.walletChangeCents, 4_750);
  assert.equal(revealView.table.currentResult?.settledBets[t.two.id]?.netCents, -8_000);
  assert.equal(revealView.table.currentResult?.settledBets[t.two.id]?.walletChangeCents, -8_000);
  assert.equal(revealView.table.recentWinners[0]?.name, t.one.name);
  assert.equal(revealView.table.recentWinners[0]?.netCents, 9_500);
  assert.equal(revealView.recent[0]?.round, 1);
  assert.equal(baccaratLiveView(t.club, t.two.id, 3, t0 + BACCARAT_BET_MS + 500).recent[0]?.netCents, -8_000);

  // Betting during revealing phase rejected with 409
  assert.throws(
    () => applyBaccaratLiveBets(t.club, t.one, parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { banker: 10 } }), t0 + BACCARAT_BET_MS + 1_000),
    /đã khóa cược/,
  );

  // Next round: Tie hand pushes Player bet with 0 loan repayment and "Hoàn cược (Hòa)" label
  const r2Start = t0 + BACCARAT_CYCLE_MS;
  tickBaccaratTable(t.club, r2Start, () => 0);
  table.cards = [c("4"), c("4"), c("5"), c("5"), ...Array.from({ length: 80 }, () => c("A"))]; // Natural 9-9 Tie
  applyBaccaratLiveBets(t.club, t.one, parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 2, bets: { player: 50 } }), r2Start + 500);
  clearPendingCreditEntries(t.club.games);
  assert.equal(settleExpiredBaccaratTable(t.club, r2Start + BACCARAT_BET_MS, () => 0), true);
  assert.equal(creditWalletBalance(t.club, t.one.id), openingBalance + 4_750);
  assert.equal(creditLoanStatus(t.club, t.one.id).debtCents, "5250");
  assert.deepEqual(
    pendingCreditEntries(t.club.games)?.map(entry => [entry.kind, entry.label, entry.changeCents]),
    [["baccarat", "Baccarat VIP · Hoàn cược (Hòa)", 5_000]],
  );
});

test("Live Baccarat reserves headroom, blocks risky Cupid merges, and refunds on dropMemberFromGames", () => {
  const t = fixture();
  const t0 = 1_920_000_000_000;
  const max = Number.MAX_SAFE_INTEGER;
  t.setBalance(t.one, max - 150_000);
  t.setBalance(t.two, max - 150_000);
  tickBaccaratTable(t.club, t0, () => 0);

  // 100 cr on Player Pair => max gross return = 120_000 cents reserved!
  applyBaccaratLiveBets(t.club, t.one, parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { playerPair: 100 } }), t0 + 1_000);
  const notReserved = max - creditWalletBalance(t.club, t.one.id);
  assert.throws(() => awardGameCredits(t.club, t.one.id, notReserved - 119_999, "QA headroom", t0 + 2_000), /vượt giới hạn/);

  // Merging Cupid wallets near MAX_SAFE_INTEGER while active Baccarat bet exists throws 409
  const period = { id: "p1", asset: "credits" as const, memberIds: [t.one.id, t.two.id], startsAt: t0, endsAt: t0 + 86_400_000, startedAt: t0 };
  t.setBalance(t.two, max - 10_000);
  assert.throws(() => mergeCupidCredits(t.club, period, t0 + 3_000), /Baccarat VIP/);

  // Pausing (dropMemberFromGames erase=false) refunds escrowed bet and clears seat
  const balanceBeforeDrop = creditWalletBalance(t.club, t.one.id);
  dropMemberFromGames(t.club, t.one.id, false, t0 + 4_000);
  assert.equal(creditWalletBalance(t.club, t.one.id), balanceBeforeDrop + 10_000);
  assert.equal(Object.hasOwn(t.club.games!.baccaratTable!.bets, t.one.id), false);

  // Re-bet, settle so one is in settledBets + recentWinners, then erase (dropMemberFromGames erase=true) scrubs PII
  t.setBalance(t.one, openingBalance);
  t.club.games!.baccaratTable!.cards = [c("4"), c("2"), c("5"), c("3"), ...Array.from({ length: 80 }, () => c("A"))];
  applyBaccaratLiveBets(t.club, t.one, parseBaccaratLiveCommand({ kind: "setBets", roundNumber: 1, bets: { player: 50 } }), t0 + 5_000);
  tickBaccaratTable(t.club, t0 + BACCARAT_BET_MS, () => 0);
  assert.ok(t.club.games!.baccaratTable!.currentResult?.settledBets[t.one.id]);
  assert.equal(t.club.games!.baccaratTable!.recentWinners.length, 1);

  dropMemberFromGames(t.club, t.one.id, true, t0 + BACCARAT_BET_MS + 1_000);
  assert.equal(t.club.games!.baccaratTable!.currentResult?.settledBets[t.one.id], undefined);
  assert.equal(t.club.games!.baccaratTable!.recentWinners.length, 0);
  assert.equal(Object.hasOwn(t.club.games!.wallets, t.one.id), false);
});
