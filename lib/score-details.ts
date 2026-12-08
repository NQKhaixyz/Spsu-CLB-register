import { activityLabels, activityName, activityPointsFor, attendanceScoreCapAdjustment, attendanceScoreLabel, attendanceScoreMonthlyLimit, eventForActivity, eventLatePenalty, indexActivityScores } from "./activity";
import { assignmentActivityInWeek, assignmentActivityReason } from "./assignment-activity";
import {
  addDays, latePenaltyFor, meetingAbsence, meetingPassPoints, monthlyPointsSpentOnCredits,
  rulesFor, scoreDutyEntries, scoreFor, scoreMeetingEntries, scorePenaltyMultiplier, today, weekId, weeklyScoreFor,
  type Club, type Member,
} from "./club";
import { monthlyAdjustmentLabel } from "./monthly-score-import";
import { attendanceColumnLabels } from "./score-columns";
import { roundSharingScore, sharingScoreBook } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels } from "./sharing-types";

export type ScoreDetailPeriod = { month: string } | { week: string };
export type ScoreDetailLine = { label: string; points: number; date?: string; reason?: string };
export type ScoreDetail = { points: number; lines: ScoreDetailLine[] };

export function scoreDetails(club: Club, member: Member, period: ScoreDetailPeriod): ScoreDetail {
  const week = "week" in period ? period.week : undefined;
  const months = "month" in period ? [period.month] : [...new Set([period.week.slice(0, 7), addDays(period.week, 6).slice(0, 7)])];
  const sharing = sharingScoreBook(club).index;
  const activities = indexActivityScores(club);
  const score = week ? weeklyScoreFor(club, member.id, week, sharing, activities)
    : scoreFor(club, member.id, months[0], undefined, sharing, activities);
  const lines: ScoreDetailLine[] = [];
  const add = (label: string, points: number, date?: string, reason?: string) => {
    if (points || reason) lines.push({ label, points: roundSharingScore(points), date, reason: reason?.trim() || undefined });
  };
  for (const month of months) {
    const rule = rulesFor(club, month);
    for (const { assignment, shift, date } of scoreDutyEntries(club, member, month, week)) {
      const session = shift.period === "am" ? "Ca sáng" : "Ca chiều";
      if (assignment.result === "completed") add(attendanceColumnLabels.completed, rule.A, date, session);
      if (assignment.result === "unexcused") add("Vắng trực không phép", -rule.B * scorePenaltyMultiplier(member, date, rule.executivePenaltyMultiplier), date, session);
      const late = latePenaltyFor(assignment, rule, member, date);
      if (late) add("Đi muộn", -late, date, session);
    }
    for (const { week: meeting, entry, outcome } of scoreMeetingEntries(club, member, month, week)) {
      add("Tham gia họp", meetingPassPoints(entry, rule, meeting.meetingDate), meeting.meetingDate);
      if (meetingAbsence(meeting.closed, outcome)) add("Vắng họp không phép", -rule.C *
        scorePenaltyMultiplier(member, meeting.meetingDate, rule.executivePenaltyMultiplier), meeting.meetingDate);
    }
  }
  for (const row of activities.get(member.id) ?? []) {
    if (!months.includes(row.date.slice(0, 7)) || (week && row.week !== week)) continue;
    const label = activityName(club, row);
    const points = activityPointsFor(club, row);
    if ("source" in row) {
      add(`${attendanceScoreLabel} · ${label}`, points, row.date, row.reason);
    } else if (row.kind === "event") {
      if (row.quantity > 0) add(label, points, row.date, `Đã duyệt ${row.quantity} lượt`);
      if ("late" in row && row.late) add(`Đi muộn · ${label}`, -eventLatePenalty(club, row), row.date);
    } else if (row.kind === "deduction" && "reason" in row) {
      const event = row.eventId && club.events?.find(item => item.id === row.eventId);
      add(event ? `Vắng sự kiện · ${event.name}` : `Điểm trừ${label === activityLabels.deduction ? "" : ` · ${label}`}`, points, row.date, row.reason);
    } else if ("note" in row) {
      const title = row.kind === "committee" && label !== activityLabels.committee ? `Điểm theo ban · ${label}` : label;
      add(title, points, row.date, row.note);
    }
  }
  for (const row of club.assignmentActivityRecords ?? []) {
    if (row.memberId !== member.id || (week ? !assignmentActivityInWeek(row, week) : row.month !== months[0])) continue;
    const result = row.history.at(-1);
    if (!result) continue;
    const reason = result.errors === undefined ? assignmentActivityReason[result.reason] :
      `${assignmentActivityReason[result.reason]} · ${result.errors} lỗi`;
    add(`${attendanceScoreLabel} · ${row.title}`, result.points, today(new Date(row.history[0].at)), reason);
  }
  let datedCredit = 0;
  for (const row of club.games?.exchangeReceipts ?? []) {
    if (!("pointCents" in row) || row.memberId !== member.id || row.resetAt !== undefined || row.refundedAt !== undefined || !months.includes(row.month)) continue;
    const date = today(new Date(row.at));
    if (week && weekId(date) !== week) continue;
    const points = row.pointCents / 100;
    datedCredit += points;
    add(`${attendanceScoreLabel} · Đổi hạt dẻ`, points, date);
  }
  add(`${attendanceScoreLabel} · Đổi hạt dẻ`, roundSharingScore(score.creditPoints - datedCredit));
  if (!week) {
    const capAdjustment = attendanceScoreCapAdjustment(score);
    if (capAdjustment) add(`${attendanceScoreLabel} · Giới hạn tháng`, capAdjustment, undefined, `Tối đa ${attendanceScoreMonthlyLimit} điểm`);
    add("Đổi điểm tháng sang hạt dẻ", -monthlyPointsSpentOnCredits(club, member.id, months[0]));
    add(monthlyAdjustmentLabel, "monthlyAdjustment" in score ? score.monthlyAdjustment ?? 0 : 0);
  }
  for (const kind of sharingKinds) add(sharingScoreLabels[kind], score.sharingAdjustment?.[kind] ?? 0);
  return { points: score.points, lines: lines.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) };
}
