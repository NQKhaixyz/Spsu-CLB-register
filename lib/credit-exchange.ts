import { addDays, dateLabel, monthLabel, monthlyCreditPointCents, reportMembers, scoreFor, today, type Club, type Member } from "./club";
import { awardGameCredits, creditLoanStatus, creditWalletBalance, cupidCreditPartnerId, formatCredits, GameRuleError, spendGameCredits } from "./games";
import { isNoticeId } from "./notification-types";
import { formatScore } from "./score-format";
import { canChangeMonthlyScore } from "./score-deadlines";
import { sharingScoreBook } from "./sharing-scores";
import { attendanceScorePoints, indexActivityScores } from "./activity";

export const POINTS_TO_CREDITS = "points-to-credits";
export const CREDITS_TO_POINTS = "credits-to-points";
export const POINT_EXCHANGE_UNIT_CENTS = 5;
export const CREDITS_PER_POINT_UNIT_CENTS = 90_000;
export const POINT_EXCHANGE_STEP_CENTS = 25;
const pointExchangeStepUnits = POINT_EXCHANGE_STEP_CENTS / POINT_EXCHANGE_UNIT_CENTS;
export const CREDITS_PER_POINT_STEP_CENTS = CREDITS_PER_POINT_UNIT_CENTS * pointExchangeStepUnits;
export const CREDIT_EXCHANGE_COST_CENTS = 555_500;
export const CREDIT_EXCHANGE_AWARD_CENTS = 25;
export const CREDIT_EXCHANGE_DAILY_LIMIT_CENTS = CREDIT_EXCHANGE_COST_CENTS;
export const CREDIT_EXCHANGE_MONTHLY_POINT_LIMIT_CENTS = 100;
export const CREDIT_EXCHANGE_START_DATE = "2026-12-01";
export const CREDIT_EXCHANGE_START_AT = Date.parse(CREDIT_EXCHANGE_START_DATE + "T00:00:00+07:00");
export const creditExchangeOpeningMessage =
  `Đổi điểm và hạt dẻ mở lúc 00:00 ngày ${dateLabel(CREDIT_EXCHANGE_START_DATE, true)} theo giờ Việt Nam`;
export const CREDIT_EXCHANGE_RATE = [
  CREDIT_EXCHANGE_COST_CENTS, CREDIT_EXCHANGE_AWARD_CENTS, CREDIT_EXCHANGE_DAILY_LIMIT_CENTS,
  POINT_EXCHANGE_UNIT_CENTS, CREDITS_PER_POINT_UNIT_CENTS, POINT_EXCHANGE_STEP_CENTS,
  CREDIT_EXCHANGE_MONTHLY_POINT_LIMIT_CENTS,
  "attendance",
].join("-");
export const creditExchangeUpdateMessage = "Quy tắc đổi hạt dẻ đã cập nhật. Tải lại trang để tiếp tục";
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const maxUnits = Math.floor(Number.MAX_SAFE_INTEGER / CREDITS_PER_POINT_UNIT_CENTS);

// Stored units have always meant 0.05 points, including historical exchanges.
export type MonthlyCreditUse = { memberId: string; month: string; units: number };
export type MonthlyCreditAward = { memberId: string; month: string; pointCents: number };
type ExchangeReceipt = { memberId: string; month: string; operationId: string; at: number; balanceChangeCents: number };
export type CreditExchangeReceipt = ExchangeReceipt & (
  | { units: number; earnedCents: number; refundedAt?: number }
  | { spentCents: number; pointCents: number; refundedAt?: number; resetAt?: number }
);
export type CreditExchangePointEntry = { memberId: string; month: string; at: number; points: number };
export function creditExchangePointEntries(club: Club): CreditExchangePointEntry[] {
  return (club.games?.exchangeReceipts ?? []).flatMap(row => {
    if (row.refundedAt !== undefined || ("pointCents" in row && row.resetAt !== undefined)) return [];
    const { memberId, month, at } = row;
    const points = "pointCents" in row ? row.pointCents / 100 : -row.units * POINT_EXCHANGE_UNIT_CENTS / 100;
    return [{ memberId, month, at, points }];
  });
}
export type CreditExchangeCommand = { month: string; operationId: string; rate?: string } & (
  | { direction: typeof POINTS_TO_CREDITS; units: number }
  | { direction: typeof CREDITS_TO_POINTS }
);

export function parseCreditExchange(input: unknown): CreditExchangeCommand {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new GameRuleError("Thông tin đổi điểm chưa hợp lệ");
  const { month, direction = POINTS_TO_CREDITS, operationId, units, rate } = input as Record<string, unknown>;
  if (!isNoticeId(operationId) || typeof month !== "string" || !monthPattern.test(month) ||
      (rate !== undefined && typeof rate !== "string"))
    throw new GameRuleError("Thông tin đổi điểm chưa hợp lệ");
  if (direction === CREDITS_TO_POINTS) return { month, operationId, direction, rate };
  if (direction !== POINTS_TO_CREDITS || typeof units !== "number" || !Number.isSafeInteger(units) || units < 1 || units > maxUnits)
    throw new GameRuleError(`Nhập số điểm dương theo bước ${formatScore(POINT_EXCHANGE_STEP_CENTS / 100)}`);
  return { month, operationId, direction, units, rate };
}

function creditableMember(member: Member) {
  return member.active && member.role === "member" && !!member.userId;
}

function exchangeUnits(points: number) {
  const units = Math.min(maxUnits, Math.floor((points + 1e-12) * 100 / POINT_EXCHANGE_UNIT_CENTS));
  return Math.max(0, units - units % pointExchangeStepUnits);
}

function creditsToPointsDay(club: Club, memberId: string, date: string) {
  const startedAt = Date.parse(date + "T00:00:00+07:00");
  const resetAt = Date.parse(addDays(date, 1) + "T00:00:00+07:00");
  let spentCents = 0;
  for (const receipt of club.games?.exchangeReceipts ?? []) {
    if ("spentCents" in receipt && receipt.refundedAt === undefined && receipt.resetAt === undefined &&
        receipt.memberId === memberId && receipt.at >= startedAt && receipt.at < resetAt) {
      spentCents += receipt.spentCents;
    }
  }
  return { spentCents, resetAt };
}

export function creditExchangeView(club: Club, member: Member, date = today()) {
  const month = date.slice(0, 7);
  const activityIndex = indexActivityScores(club, false);
  const dates = [...club.weeks.map(week => week.meetingDate), ...(club.manualActivities ?? []).map(row => row.date),
    ...(club.activityRegistrations ?? []).map(row => row.date), ...(club.pointDeductions ?? []).map(row => row.date)];
  const months = new Set([month, ...club.schedules.map(schedule => schedule.month), ...dates.map(day => day.slice(0, 7)),
    ...(activityIndex.get(member.id) ?? []).filter(row => "source" in row).map(row => row.date.slice(0, 7)),
    ...(club.assignmentActivityRecords ?? []).filter(record => record.memberId === member.id).map(record => record.month),
    ...(club.monthlyCreditUses ?? []).map(use => use.month), ...(club.monthlyCreditAwards ?? []).map(award => award.month)]);
  const { index } = sharingScoreBook(club);
  const availableMonths = creditableMember(member) ? [...months].sort().reverse().flatMap(candidate => {
    if (!canChangeMonthlyScore(candidate, date) || !reportMembers(club, candidate, date).some(row => row.id === member.id)) return [];
    const points = attendanceScorePoints(scoreFor(club, member.id, candidate, undefined, index, activityIndex), candidate);
    return [{ month: candidate, points, units: exchangeUnits(points) }];
  }) : [];
  return {
    open: date >= CREDIT_EXCHANGE_START_DATE,
    month, points: availableMonths.some(row => row.month === month)
      ? attendanceScorePoints(scoreFor(club, member.id, month, undefined, index), month) : 0,
    balanceCents: creditWalletBalance(club, member.id),
    cupid: !!cupidCreditPartnerId(club, member.id),
    loan: creditLoanStatus(club, member.id),
    creditsToPointsDay: creditsToPointsDay(club, member.id, date),
    creditsToPointsMonth: { pointCents: monthlyCreditPointCents(club, member.id, month),
      limitCents: CREDIT_EXCHANGE_MONTHLY_POINT_LIMIT_CENTS },
    months: availableMonths,
  };
}

export function exchangeMonthlyCredits(club: Club, member: Member, command: CreditExchangeCommand, at: number): CreditExchangeReceipt {
  if (!creditableMember(member)) throw new GameRuleError("Đổi điểm dành cho thành viên đang hoạt động", 403);
  const { operationId, month } = command;
  const existing = club.games?.exchangeReceipts?.find(receipt => receipt.operationId === operationId);
  if (existing) {
    const matchesDirection = command.direction === CREDITS_TO_POINTS ? "spentCents" in existing :
      "units" in existing && existing.units === command.units;
    if (!matchesDirection || existing.month !== month || existing.memberId !== member.id)
      throw new GameRuleError("Mã đổi điểm đã được sử dụng", 409);
    if ("units" in existing && existing.refundedAt !== undefined)
      throw new GameRuleError("Lượt đổi này đã được hoàn điểm", 409);
    if ("spentCents" in existing && existing.refundedAt !== undefined)
      throw new GameRuleError("Lượt đổi này đã được hoàn hạt dẻ", 409);
    if ("spentCents" in existing && existing.resetAt !== undefined)
      throw new GameRuleError("Lượt đổi này đã được đặt lại", 409);
    return existing;
  }
  if (command.rate !== CREDIT_EXCHANGE_RATE) throw new GameRuleError(creditExchangeUpdateMessage, 409);
  const date = today(new Date(at));
  if (date < CREDIT_EXCHANGE_START_DATE) throw new GameRuleError(creditExchangeOpeningMessage, 409);
  const before = creditWalletBalance(club, member.id);
  const label = monthLabel(month).toLocaleLowerCase("vi");
  let receipt: CreditExchangeReceipt;
  if (command.direction === CREDITS_TO_POINTS) {
    if (month !== date.slice(0, 7)) throw new GameRuleError("Chỉ cộng điểm đổi từ hạt dẻ vào tháng hiện tại", 409);
    if (creditLoanStatus(club, member.id).exchangeBlocked)
      throw new GameRuleError("Trả hết dư nợ hạt dẻ trước khi đổi sang điểm", 409);
    const spentCents = CREDIT_EXCHANGE_COST_CENTS;
    if (creditsToPointsDay(club, member.id, date).spentCents + spentCents > CREDIT_EXCHANGE_DAILY_LIMIT_CENTS)
      throw new GameRuleError(`Hôm nay đã dùng hết hạn mức đổi ${formatCredits(CREDIT_EXCHANGE_DAILY_LIMIT_CENTS)} hạt dẻ sang điểm`, 409);
    const pointCents = CREDIT_EXCHANGE_AWARD_CENTS;
    if (monthlyCreditPointCents(club, member.id, month) + pointCents > CREDIT_EXCHANGE_MONTHLY_POINT_LIMIT_CENTS)
      throw new GameRuleError(`Tháng này đã dùng hết hạn mức đổi ${formatScore(CREDIT_EXCHANGE_MONTHLY_POINT_LIMIT_CENTS / 100)} điểm chuyên cần`, 409);
    const awards = club.monthlyCreditAwards ??= [];
    const previous = awards.find(row => row.memberId === member.id && row.month === month);
    const wallet = spendGameCredits(club, member.id, spentCents, "Đổi credits lấy điểm " + label, at);
    if (previous) previous.pointCents += pointCents;
    else awards.push({ memberId: member.id, month, pointCents });
    receipt = { operationId, memberId: member.id, month, at, pointCents, spentCents, balanceChangeCents: wallet.balanceCents - before };
  } else {
    const { units } = command;
    if (units % pointExchangeStepUnits !== 0) throw new GameRuleError("Số điểm muốn đổi phải là bội của 0,25.");
    if (month <= date.slice(0, 7) && !canChangeMonthlyScore(month, date))
      throw new GameRuleError("Đã hết hạn 14 ngày để đổi điểm của tháng này", 409);
    const available = creditExchangeView(club, member, date).months.find(row => row.month === month);
    if (!available || units > available.units) throw new GameRuleError("Điểm chuyên cần không đủ cho số điểm muốn đổi", 409);
    const earnedCents = units * CREDITS_PER_POINT_UNIT_CENTS;
    const wallet = awardGameCredits(club, member.id, earnedCents, "Đổi điểm chuyên cần " + label + " lấy hạt dẻ", at);
    const uses = club.monthlyCreditUses ??= [];
    const previous = uses.find(row => row.memberId === member.id && row.month === month);
    if (previous) previous.units += units;
    else uses.push({ memberId: member.id, month, units });
    receipt = { operationId, memberId: member.id, month, at, units, earnedCents, balanceChangeCents: wallet.balanceCents - before };
  }
  (club.games!.exchangeReceipts ??= []).push(receipt);
  return receipt;
}
