import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { attendanceScorePoints } from "../lib/activity";
import { createClub, scoreFor, today, weekId, weeklyScoreFor, type Member } from "../lib/club";
import { CREDITS_TO_POINTS, CREDIT_EXCHANGE_RATE, CREDIT_EXCHANGE_START_AT, POINTS_TO_CREDITS,
  creditExchangeView, exchangeMonthlyCredits, parseCreditExchange } from "../lib/credit-exchange";
import { pendingCreditEntries } from "../lib/credit-history";
import { makeReport } from "../lib/excel";
import { workspaceView } from "../lib/workspace-view";
import { adjustGameCredits, applyCoinFlip, creditWalletBalance, gamesView } from "../lib/games";
import { semesterScores } from "../lib/semester-scores";
import { activateCreditSharing, applySharingAction } from "../lib/sharing";
import { activeSharingPeriod, sharingConsentVersion } from "../lib/sharing-types";
import { resetDecemberCredits } from "../lib/december-credit-reset";
import { isHiddenGameRequest } from "../lib/games-availability";
import { scoreDetails } from "../lib/score-details";

test("Pausing gameplay blocks the entire exchange endpoint and allows access to loan repayment and credit history", () => {
  assert.equal(isHiddenGameRequest("/api/games/exchange", false), true);
  assert.equal(isHiddenGameRequest("/api/games/exchange/", false), true);
  assert.equal(isHiddenGameRequest("/api/games/exchange", true), false);
  assert.equal(isHiddenGameRequest("/api/games/loans", false), false);
  assert.equal(isHiddenGameRequest("/api/games/history", false), false);
});

function fixture(at = Date.now()) {
  const [admin, a, b] = ["admin", "a", "b"].map((id, index): Member => ({
    id, name: id, userId: "account-" + id, studentId: "EXCHANGE-" + id, role: index ? "member" : "admin",
    joined: "2020-01-01", active: true, availability: [], extraDuties: false,
  }));
  const club = createClub(admin.userId!);
  club.members = [admin, a, b];
  const date = today(new Date(at));
  const week = weekId(date);
  const month = date.slice(0, 7);
  const addPoint = (kind: "special" | "committee", points: number, memberId = a.id) => {
    (club.manualActivities ??= []).push({ id: crypto.randomUUID(), kind, memberId, week, date, time: "00:00",
      quantity: 1, points, note: "", updatedAt: "", updatedBy: admin.id });
  };
  return { admin, a, b, club, date, week, month, at, addPoint };
}

test("Existing Cupid score allocations are frozen and Bang hội closes during the credits migration", () => {
  const { club, a, b, at, month, addPoint } = fixture();
  addPoint("special", 4);
  club.sharing = { groups: [
    { id: "old-cupid", kind: "cupid", name: "Cupid", hashtag: "CuCai",
      periods: [{ id: "old-period", memberIds: [a.id, b.id], startedAt: at - 172_800_000 }] },
    { id: "retired", kind: "guild", name: "Bang cũ", leaderId: a.id, code: "QA",
      periods: [{ id: "old-guild-period", memberIds: [a.id], startedAt: at - 172_800_000 }] },
  ], invites: [], locked: [], notices: [] };
  assert.equal(activateCreditSharing(club, at), true);
  assert.equal(activateCreditSharing(club, at + 1), false);
  assert.equal(activeSharingPeriod(club.sharing.groups[0])?.asset, "credits");
  assert.equal(activeSharingPeriod(club.sharing.groups[1]), undefined);
  assert.equal(club.sharing.groups[0].hashtag, "CuCai");
  assert.equal(scoreFor(club, a.id, month).points, 2);
  assert.equal(scoreFor(club, b.id, month).points, 2);
  addPoint("committee", 1.25);
  assert.equal(scoreFor(club, a.id, month).points, 3.25);
  assert.equal(scoreFor(club, b.id, month).points, 2);
  assert.throws(() => applySharingAction(club, a, "createGuild", {}, at + 2), /đã ngừng/);
});

test("Cupid consent shares all credits, keeps both views equal and conserves the odd cent on separation", () => {
  const { club, a, b, at } = fixture();
  activateCreditSharing(club, at);
  const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
  adjustGameCredits(club, { memberId: a.id, operationId: crypto.randomUUID(), mode: "set", amountCents: 700_001, walletVersion: 0 }, "issuer", at);
  assert.throws(() => applySharingAction(club, a, "inviteCupid", { memberId: b.id, cupidTag: "CungChoi" }, at), /Đọc hướng dẫn/);
  applySharingAction(club, a, "inviteCupid", { ...consent, memberId: b.id, cupidTag: "CungChoi" }, at);
  const id = club.sharing!.invites[0].id;
  applySharingAction(club, b, "answerSharingInvite", { ...consent, id, accept: true }, at + 1);
  assert.equal(creditWalletBalance(club, a.id), 850_000);
  assert.equal(creditWalletBalance(club, b.id), 850_000);
  const aWallet = gamesView(club, a.id, 0).wallet;
  const bWallet = gamesView(club, b.id, 0).wallet;
  const flip = applyCoinFlip(club, a.id, { kind: "flip", id: crypto.randomUUID(), pick: "one", stake: 1, walletVersion: aWallet.version }, "one", at + 2);
  assert.equal(flip.walletChangeCents, 45);
  assert.throws(() => applyCoinFlip(club, b.id, { kind: "flip", id: crypto.randomUUID(), pick: "one", stake: 1, walletVersion: bWallet.version }, "one", at + 3), /đã thay đổi/);
  assert.equal(creditWalletBalance(club, a.id), 850_045);
  assert.equal(creditWalletBalance(club, b.id), 850_045);
  assert.deepEqual(pendingCreditEntries(club.games)?.filter(row => row.kind === "coinflip").map(row => row.changeCents), [45, 45]);
  applySharingAction(club, b, "leaveSharingGroup", { groupId: id, confirm: id }, at + 4);
  assert.equal(creditWalletBalance(club, a.id), 850_046);
  assert.equal(creditWalletBalance(club, b.id), 850_045);
  assert.equal(gamesView(club, a.id, 0).cupidPartnerId, undefined);
});

test("A monthly exchange debits once and reconciles the monthly, semester and Excel official totals", async () => {
  const { club, admin, a, b, date, week, month, at, addPoint } = fixture(CREDIT_EXCHANGE_START_AT);
  addPoint("special", 0.26);
  const draft = { month, units: 5, operationId: crypto.randomUUID() };
  assert.throws(() => exchangeMonthlyCredits(club, a, parseCreditExchange(draft), at), /Quy tắc đổi hạt dẻ đã cập nhật/);
  const command = parseCreditExchange({ ...draft, rate: CREDIT_EXCHANGE_RATE });
  assert.throws(() => exchangeMonthlyCredits(club, a, command, at), /Điểm chuyên cần không đủ/);
  club.monthlyCreditAwards = [{ memberId: a.id, month, pointCents: 26 }];
  assert.equal(creditExchangeView(club, a, date).months.find(row => row.month === month)?.units, 5);
  assert.equal(command.direction, "points-to-credits");
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, units: 2 }, at), /bội của 0,25/);
  assert.throws(() => exchangeMonthlyCredits(club, admin, command, at), /thành viên/);
  const receipt = exchangeMonthlyCredits(club, a, command, at);
  assert.ok("earnedCents" in receipt);
  assert.equal(receipt.earnedCents, 450_000);
  assert.equal(creditWalletBalance(club, a.id), 1_450_000);
  assert.deepEqual(exchangeMonthlyCredits(club, a, command, at + 1), receipt);
  assert.throws(() => exchangeMonthlyCredits(club, b, command, at), /đã được sử dụng/);
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, operationId: crypto.randomUUID() }, at), /không đủ/);
  const score = scoreFor(club, a.id, month);
  assert.equal(score.points, 0.27);
  assert.equal(attendanceScorePoints(score), 0.01);
  assert.equal(score.activityPoints.deduction, 0);
  assert.equal(weeklyScoreFor(club, a.id, week).points, 0.26);
  assert.equal(semesterScores(club, month, month).rows.find(row => row.memberId === a.id)?.points, 0.27);
  const { buffer } = await makeReport(club, month);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as any);
  const sheet = book.worksheets[0];
  const headers = sheet.getRow(3).values as (string | undefined)[];
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Tổng điểm")).value, 0.27);
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Điểm chuyên cần")).value, 0.01);
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Điểm trừ")).value, 0);

  receipt.refundedAt = at + 2;
  club.monthlyCreditUses = [];
  assert.equal(scoreFor(club, a.id, month).points, 0.52);
  assert.equal(scoreDetails(club, a, { month }).lines.some(row => row.label.includes("Đổi điểm lấy hạt dẻ")), false);
  assert.throws(() => exchangeMonthlyCredits(club, a, command, at + 4), /đã được hoàn điểm/);
});

test("5555-credit exchanges award exactly 0.25 points, preserving historical 0.225 awards in Excel", async () => {
  const { club, admin, a, b, week, month, at, addPoint } = fixture(CREDIT_EXCHANGE_START_AT);
  addPoint("special", 0.3);
  // Archived redemptions keep their original deduction in the same month.
  club.monthlyCreditUses = [{ memberId: a.id, month, units: 1 }];
  const previousAwards = [{ memberId: a.id, month, count: 1, pointCents: 22.5 }];
  club.monthlyCreditAwards = previousAwards;
  adjustGameCredits(club, { memberId: a.id, walletVersion: 0, operationId: crypto.randomUUID(), mode: "set", amountCents: 1_200_000 }, "issuer", at);
  assert.equal(scoreFor(club, a.id, month).points, 0.475);
  const command = parseCreditExchange({ month, direction: CREDITS_TO_POINTS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID(), units: 500 });
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, rate: "500000-25-10-500000" }, at), /Quy tắc đổi hạt dẻ đã cập nhật/);
  assert.throws(() => exchangeMonthlyCredits(club, admin, command, at), /thành viên/);
  const receipt = exchangeMonthlyCredits(club, a, command, at);
  assert.ok("spentCents" in receipt);
  assert.equal(receipt.spentCents, 555_500);
  assert.equal(receipt.pointCents, 25);
  assert.equal(creditWalletBalance(club, a.id), 644_500);
  assert.deepEqual(exchangeMonthlyCredits(structuredClone(club), a, command, at + 1), receipt);
  assert.throws(() => exchangeMonthlyCredits(club, b, command, at), /đã được sử dụng/);
  exchangeMonthlyCredits(club, a, { ...command, operationId: crypto.randomUUID() }, at + 86_400_000);
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, operationId: crypto.randomUUID() }, at + 2 * 86_400_000), /không đủ hạt dẻ/);
  assert.equal(creditWalletBalance(club, a.id), 89_000);
  assert.equal(scoreFor(club, a.id, month).activityPoints.special, 0.3);
  assert.equal(scoreFor(club, a.id, month).creditPoints, 0.725);
  assert.equal(scoreFor(club, a.id, month).points, 0.975);
  assert.equal(weeklyScoreFor(club, a.id, week).points, 0.8);
  assert.equal(weeklyScoreFor(club, a.id, week).creditPoints, 0.5);
  assert.equal(semesterScores(club, month, month).rows.find(row => row.memberId === a.id)?.points, 0.975);
  const reported = workspaceView(club, { userId: admin.userId!, displayName: admin.name, email: "" }, 1);
  const { buffer } = await makeReport(reported.club, month, undefined, undefined, reported.creditExchangePoints);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as any);
  const sheet = book.worksheets[0];
  const headers = sheet.getRow(3).values as (string | undefined)[];
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Điểm riêng")).value, 0.3);
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Điểm chuyên cần")).value, 0.675);
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Tổng điểm")).value, 0.975);
  assert.equal(sheet.getRow(4).getCell(headers.indexOf("Điểm trừ")).value, 0);
  const reasons = String(sheet.getRow(4).getCell(headers.indexOf("Lý do")).value);
  assert.match(reasons, /02\/12\/2026 00:00 · Điểm chuyên cần · \+0\.25 · Đổi hạt dẻ lấy điểm/);
  assert.match(reasons, /Điểm chuyên cần · -0\.05 · Đổi điểm lấy hạt dẻ/);
  const exchangeLines = scoreDetails(club, a, { month }).lines.filter(row => row.label.includes("Đổi"));
  assert.deepEqual(exchangeLines.map(row => [row.points, row.date, row.reason]), [[0.725, "2026-12-02", "2 lượt"], [-0.05, undefined, undefined]]);
  const next = new Date(month + "-01T12:00:00+07:00");
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = today(next).slice(0, 7);
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, operationId: crypto.randomUUID() }, next.getTime()), /tháng hiện tại/);
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, month: nextMonth, operationId: crypto.randomUUID() }, next.getTime()), /không đủ hạt dẻ/);
});

test("Credits-to-points can be used every day of a full VN week across month boundaries", () => {
  const first = Date.parse("2026-12-28T10:00:00+07:00");
  const { club, a } = fixture(first);
  adjustGameCredits(club, { memberId: a.id, walletVersion: 0, operationId: crypto.randomUUID(),
    mode: "set", amountCents: 4_000_000 }, "issuer", first);
  for (let day = 0; day < 7; day++) {
    const at = first + day * 86_400_000;
    const date = today(new Date(at));
    const command = parseCreditExchange({ month: date.slice(0, 7), direction: CREDITS_TO_POINTS,
      rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
    assert.equal(creditExchangeView(club, a, date).creditsToPointsDay.spentCents, 0);
    exchangeMonthlyCredits(club, a, command, at);
    assert.equal(creditExchangeView(club, a, date).creditsToPointsDay.spentCents, 555_500);
  }
  assert.equal(creditWalletBalance(club, a.id), 111_500);
  assert.equal(scoreFor(club, a.id, "2026-12").points, 1);
  assert.equal(scoreFor(club, a.id, "2027-01").points, 0.75);
});

test("The daily credits quota counts successful purchases per member and resets at Vietnamese midnight", () => {
  const first = Date.parse("2026-12-01T23:59:59.999+07:00");
  const midnight = first + 1;
  const { club, a, b, month } = fixture(first);
  adjustGameCredits(club, { memberId: a.id, walletVersion: 0, operationId: crypto.randomUUID(),
    mode: "set", amountCents: 1_100_000 }, "issuer", first);
  const buyPoints = () => parseCreditExchange({
    month, direction: CREDITS_TO_POINTS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID(),
  });
  const dayState = (at: number, member = a) => creditExchangeView(club, member, today(new Date(at))).creditsToPointsDay;
  const firstPurchase = buyPoints();
  const receipt = exchangeMonthlyCredits(club, a, firstPurchase, first);
  assert.deepEqual(dayState(first), { spentCents: 555_500, resetAt: midnight });
  assert.equal(dayState(first, b).spentCents, 0);
  exchangeMonthlyCredits(club, b, buyPoints(), first);
  assert.equal(dayState(first, b).spentCents, 555_500);
  const balance = creditWalletBalance(club, a.id);
  assert.throws(() => exchangeMonthlyCredits(club, a, buyPoints(), first), /Hôm nay đã dùng hết hạn mức/);
  assert.equal(creditWalletBalance(club, a.id), balance);
  assert.equal(scoreFor(club, a.id, month).points, 0.25);
  exchangeMonthlyCredits(club, a, parseCreditExchange({
    month, direction: POINTS_TO_CREDITS, units: 5, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID(),
  }), first);
  assert.equal(dayState(first).spentCents, 555_500);

  assert.deepEqual(dayState(midnight), { spentCents: 0, resetAt: midnight + 86_400_000 });
  assert.deepEqual(exchangeMonthlyCredits(club, a, firstPurchase, midnight), receipt);
  assert.equal(dayState(midnight).spentCents, 0);
  exchangeMonthlyCredits(club, a, buyPoints(), midnight);
  assert.equal(dayState(midnight).spentCents, 555_500);
  assert.equal(scoreFor(club, a.id, month).points, 0.25);

  const stored = club.games?.exchangeReceipts?.find(item => item.operationId === firstPurchase.operationId);
  assert.ok(stored && "spentCents" in stored);
  stored.refundedAt = midnight;
  assert.equal(dayState(first).spentCents, 0);
  assert.throws(() => exchangeMonthlyCredits(club, a, firstPurchase, midnight), /đã được hoàn hạt dẻ/);
});

test("At most one point can be bought per month while the daily limit still applies", () => {
  const day = 86_400_000;
  const { club, a } = fixture(CREDIT_EXCHANGE_START_AT);
  adjustGameCredits(club, { memberId: a.id, walletVersion: 0, operationId: crypto.randomUUID(),
    mode: "set", amountCents: 4_000_000 }, "issuer", CREDIT_EXCHANGE_START_AT);
  const order = (month = "2026-12") => parseCreditExchange({ month, direction: CREDITS_TO_POINTS,
    rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  for (let offset = 0; offset < 4; offset++) {
    exchangeMonthlyCredits(club, a, order(), CREDIT_EXCHANGE_START_AT + offset * day);
  }
  const fifth = CREDIT_EXCHANGE_START_AT + 4 * day;
  const balance = creditWalletBalance(club, a.id);
  assert.equal(creditExchangeView(club, a, "2026-12-05").creditsToPointsMonth.pointCents, 100);
  assert.throws(() => exchangeMonthlyCredits(club, a, order(), fifth), /hết hạn mức đổi 1 điểm chuyên cần/);
  assert.equal(creditWalletBalance(club, a.id), balance);
  exchangeMonthlyCredits(club, a, order("2027-01"), Date.parse("2027-01-01T00:00:00+07:00"));
  assert.equal(scoreFor(club, a.id, "2027-01").creditPoints, 0.25);
});

test("The December reset is scoped, keeps loan debt and lets members begin a new daily allowance", () => {
  const { club, a, b, month, week, at, addPoint } = fixture(CREDIT_EXCHANGE_START_AT);
  addPoint("special", 0.5);
  club.monthlyCreditAwards = [{ memberId: a.id, month: "2026-11", pointCents: 25 }];
  const order = () => parseCreditExchange({ month, direction: CREDITS_TO_POINTS,
    rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  const old = order();
  exchangeMonthlyCredits(club, a, old, at);
  adjustGameCredits(club, { memberId: b.id, walletVersion: 0, operationId: crypto.randomUUID(),
    mode: "set", amountCents: 2_000_000 }, "issuer", at);
  club.games!.wallets[b.id].loanDebtCents = "50000";
  const receipt = resetDecemberCredits(club, at + 1);
  assert.equal(receipt.wallets, 2);
  assert.equal(receipt.awards.length, 1);
  assert.equal(creditWalletBalance(club, a.id), 1_000_000);
  assert.equal(creditWalletBalance(club, b.id), 1_000_000);
  assert.equal(club.games!.wallets[b.id].loanDebtCents, "50000");
  assert.equal(scoreFor(club, a.id, "2026-11").creditPoints, 0.25);
  assert.equal(scoreFor(club, a.id, month).activityPoints.special, 0.5);
  assert.equal(weeklyScoreFor(club, a.id, week).creditPoints, 0);
  assert.throws(() => exchangeMonthlyCredits(club, a, old, at + 2), /đã được đặt lại/);
  exchangeMonthlyCredits(club, a, order(), at + 2);
  assert.equal(resetDecemberCredits(club, at + 3), receipt);
  assert.equal(creditWalletBalance(club, a.id), 444_500);
  assert.equal(scoreFor(club, a.id, month).creditPoints, 0.25);
});

test("An exchange at the old rate still uses that day's quota", () => {
  const at = Date.parse("2026-12-02T18:00:00+07:00");
  const { club, a, month, date } = fixture(at);
  adjustGameCredits(club, { memberId: a.id, walletVersion: 0, operationId: crypto.randomUUID(),
    mode: "set", amountCents: 1_000_000 }, "issuer", at);
  const oldReceipt = { month, memberId: a.id, at: at - 10_000, operationId: crypto.randomUUID(),
    spentCents: 500_000, pointCents: 22.5, balanceChangeCents: -500_000 };
  club.games!.exchangeReceipts = [oldReceipt];
  club.monthlyCreditAwards = [{ memberId: a.id, month, pointCents: 22.5 }];
  const command = parseCreditExchange({ month, direction: CREDITS_TO_POINTS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  assert.equal(creditExchangeView(club, a, date).creditsToPointsDay.spentCents, 500_000);
  assert.throws(() => exchangeMonthlyCredits(club, a, command, at), /Hôm nay đã dùng hết hạn mức/);
  assert.equal(scoreFor(club, a.id, month).points, 0.225);
  exchangeMonthlyCredits(club, a, command, at + 86_400_000);
  assert.equal(scoreFor(club, a.id, month).points, 0.475);
});

test("Buying points from a Cupid wallet charges the shared balance once and awards points to the purchaser", () => {
  const { club, a, b, at, month } = fixture(CREDIT_EXCHANGE_START_AT);
  activateCreditSharing(club, at);
  const consent = { consentVersion: sharingConsentVersion, acceptedGuide: true };
  applySharingAction(club, a, "inviteCupid", { ...consent, memberId: b.id, cupidTag: "CungChoi" }, at);
  applySharingAction(club, b, "answerSharingInvite", { ...consent, id: club.sharing!.invites[0].id, accept: true }, at + 1);
  const command = parseCreditExchange({ month, direction: CREDITS_TO_POINTS, rate: CREDIT_EXCHANGE_RATE, operationId: crypto.randomUUID() });
  const receipt = exchangeMonthlyCredits(club, a, command, at + 2);
  assert.equal(creditWalletBalance(club, a.id), 722_250);
  assert.equal(creditWalletBalance(club, b.id), 722_250);
  assert.equal(scoreFor(club, a.id, month).creditPoints, 0.25);
  assert.equal(scoreFor(club, b.id, month).creditPoints, 0);
  assert.deepEqual(exchangeMonthlyCredits(club, a, command, at + 3), receipt);
  assert.equal(creditWalletBalance(club, a.id), 722_250);
});

test("A month can be exchanged through the 14th day and remains fixed after midnight", () => {
  const { club, a, month } = fixture(CREDIT_EXCHANGE_START_AT);
  club.monthlyCreditAwards = [{ memberId: a.id, month, pointCents: 100 }];
  const last = Date.parse("2027-01-14T23:59:59+07:00");
  const command = parseCreditExchange({
    month, direction: POINTS_TO_CREDITS, units: 5, operationId: crypto.randomUUID(), rate: CREDIT_EXCHANGE_RATE,
  });
  const receipt = exchangeMonthlyCredits(club, a, command, last);
  assert.equal(creditExchangeView(club, a, "2027-01-15").months.some(row => row.month === month), false);
  assert.throws(() => exchangeMonthlyCredits(club, a, { ...command, operationId: crypto.randomUUID() }, last + 1000), /14 ngày/);
  assert.deepEqual(exchangeMonthlyCredits(club, a, command, last + 1000), receipt);
  assert.equal(scoreFor(club, a.id, month).points, 0.75);
});

test("Both directions open exactly at midnight on December 1 in Vietnam", () => {
  const { club, a, date, month, at } = fixture(CREDIT_EXCHANGE_START_AT);
  const previousDate = today(new Date(at - 1));
  assert.equal(previousDate, "2026-11-30");
  assert.equal(date, "2026-12-01");
  club.monthlyCreditAwards = [{ memberId: a.id, month, pointCents: 25 }];
  const base = { month, rate: CREDIT_EXCHANGE_RATE };
  const forward = parseCreditExchange({ ...base, direction: POINTS_TO_CREDITS, units: 5, operationId: crypto.randomUUID() });
  const reverse = parseCreditExchange({ ...base, direction: CREDITS_TO_POINTS, operationId: crypto.randomUUID() });
  assert.equal(creditExchangeView(club, a, previousDate).open, false);
  for (const command of [forward, reverse]) {
    assert.throws(() => exchangeMonthlyCredits(club, a, command, at - 1), /00:00 ngày 01\/12\/2026/);
  }
  assert.equal(club.games, undefined);
  assert.equal(creditWalletBalance(club, a.id), 1_000_000);
  assert.equal(scoreFor(club, a.id, month).points, 0.25);

  assert.equal(creditExchangeView(club, a, date).open, true);
  exchangeMonthlyCredits(club, a, forward, at);
  exchangeMonthlyCredits(club, a, reverse, at);
  assert.equal(creditWalletBalance(club, a.id), 894_500);
  assert.equal(scoreFor(club, a.id, month).points, 0.25);
});
