import { activityLabels, activityName, activityPointsFor, attendanceScoreCapAdjustment, attendanceScoreLabel, attendanceScoreRange, fullMeetingAttendanceLabel,
  creditedActivitiesForMonth, eventLatePenalty, eventLateRounds, indexActivityScores, isMonthlyPointEntry,
  isRatedPointScope, monthlyPointScope, pointRecordedAt, type ActivityScoreIndex } from "./activity";
import { assignmentActivityInWeek, assignmentActivityReason } from "./assignment-activity";
import { dutyShiftLabel } from "./duty-slots";
import {
  addDays, dutyPointsFor, latePenaltyFor, meetingAbsence, meetingPassPoints, monthlyPointsSpentOnCredits,
  reportMembers, rulesFor, scoreDutyEntries, scoreFor, scoreMeetingEntries, scorePenaltyMultiplier, today, weekId, weeklyScoreFor,
  type Club, type Member,
} from "./club";
import { monthlyAdjustmentLabel } from "./monthly-score-import";
import { isCommitteeKind } from "./committees";
import { attendanceColumnLabels } from "./score-columns";
import { isRatedActivityKind } from "./score-criteria";
import { semesterMonths, type SemesterScoreRange } from "./semester-scores";
import { roundSharingScore, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels } from "./sharing-types";

type SingleScorePeriod = { month: string } | { week: string };
export type ScoreDetailPeriod = SingleScorePeriod | SemesterScoreRange;
export type ScoreDetailLine = { label: string; points: number; date?: string; reason?: string; month?: string };
export type ScoreDetail = { points: number; lines: ScoreDetailLine[] };

export function scoreDetails(club: Club, member: Member, period: ScoreDetailPeriod): ScoreDetail {
  const sharing = sharingScoreBook(club).index;
  const activities = indexActivityScores(club);
  if ("from" in period) {
    const months = semesterMonths(period.from, period.through).filter(month => reportMembers(club, month).some(row => row.id === member.id));
    const reports = months.map(month => ({ month, ...singleScoreDetails(club, member, { month }, sharing, activities) }));
    return { points: roundSharingScore(reports.reduce((total, report) => total + report.points, 0)),
      lines: reports.reverse().flatMap(report => report.lines.map(line => ({ ...line, month: report.month }))) };
  }
  return singleScoreDetails(club, member, period, sharing, activities);
}

function singleScoreDetails(club: Club, member: Member, period: SingleScorePeriod,
  sharing: SharingScoreIndex, activities: ActivityScoreIndex): ScoreDetail {
  const week = "week" in period ? period.week : undefined;
  const months = "month" in period ? [period.month] : [...new Set([period.week.slice(0, 7), addDays(period.week, 6).slice(0, 7)])];
  const score = week ? weeklyScoreFor(club, member.id, week, sharing, activities)
    : scoreFor(club, member.id, months[0], undefined, sharing, activities);
  const lines: ScoreDetailLine[] = [];
  const add = (label: string, points: number, date?: string, reason?: string) => {
    if (points || reason) lines.push({ label, points: roundSharingScore(points), date, reason: reason?.trim() || undefined });
  };
  const groups = new Map<string, { label: string; points: number; date?: string; quantity: number; notes: Set<string> }>();
  function group(key: string, label: string, points: number, quantity: number, date?: string, note?: string) {
    const entry = groups.get(key) ?? { label, points: 0, quantity: 0, notes: new Set<string>() };
    entry.points += points;
    entry.quantity += quantity;
    if (date && (!entry.date || date > entry.date)) entry.date = date;
    if (note?.trim()) entry.notes.add(note.trim());
    groups.set(key, entry);
  }
  for (const month of months) {
    const rule = rulesFor(club, month);
    for (const { assignment, shift, date } of scoreDutyEntries(club, member, month, week)) {
      const session = dutyShiftLabel(shift);
      if (assignment.result === "completed") add(attendanceColumnLabels.completed, rule.A, date, session);
      if (assignment.result === "unexcused") add("Vắng trực không phép", dutyPointsFor(assignment, rule, member, date), date, session);
      const late = latePenaltyFor(assignment, rule, member, date);
      if (late) add("Đi muộn", -late, date, session);
    }
    for (const { week: meeting, entry, outcome } of scoreMeetingEntries(club, member, month, week)) {
      add("Tham gia họp", meetingPassPoints(entry, rule, meeting.meetingDate), meeting.meetingDate);
      if (meetingAbsence(meeting.closed, outcome)) add("Vắng họp không phép", -rule.C *
        scorePenaltyMultiplier(member, meeting.meetingDate, rule.executivePenaltyMultiplier), meeting.meetingDate);
    }
  }
  const entries = activities.get(member.id) ?? [];
  const rows = week ? entries.filter(row => row.week === week && !isMonthlyPointEntry(row)) : creditedActivitiesForMonth(entries, months[0]);
  for (const row of rows) {
    const label = activityName(club, row);
    const points = activityPointsFor(club, row);
    const scope = week ? undefined : monthlyPointScope(row);
    if ("source" in row) {
      add(`${attendanceScoreLabel} · ${label}`, points, row.date, row.reason);
    } else if (scope !== undefined && ("reason" in row || "updatedAt" in row)) {
      const reason = "reason" in row ? row.reason : row.note;
      const title = scope && row.kind === "deduction" ? `Điểm trừ · ${label}` : isCommitteeKind(scope) ? `Điểm theo ban · ${label}` : label;
      const quantity = "updatedAt" in row && isRatedPointScope(scope) ? row.quantity : 0;
      group(`monthly:${row.kind}:${scope}`, title, points, quantity, today(new Date(pointRecordedAt(row))), reason);
    } else if (row.kind === "event") {
      const date = row.reviewedAt ? today(new Date(row.reviewedAt)) : row.date;
      if (row.quantity > 0) group(`event:${row.eventId}`, label, points, row.quantity, date);
      const lateRounds = eventLateRounds(row);
      if (lateRounds > 0) group(`late:${row.eventId}`, `Đi muộn · ${label}`, -eventLatePenalty(club, row), lateRounds, date);
    } else if (row.kind === "deduction" && "reason" in row) {
      const event = row.eventId && club.events?.find(item => item.id === row.eventId);
      add(event ? `Vắng sự kiện · ${event.name}` : `Điểm trừ${label === activityLabels.deduction ? "" : ` · ${label}`}`, points, row.date, row.reason);
    } else if ("updatedAt" in row) {
      const title = row.kind === "committee" && label !== activityLabels.committee ? `Điểm theo ban · ${label}` : label;
      if (row.kind === "criterion" || isRatedActivityKind(row.kind)) {
        const date = row.updatedAt ? today(new Date(row.updatedAt)) : row.date;
        group(`criterion:${row.criterionId ?? row.kind}`, title, points, row.quantity, date, row.note);
      } else {
        add(title, points, row.date, row.note);
      }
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
  const creditAwardLabel = `${attendanceScoreLabel} · Đổi hạt dẻ lấy điểm`;
  const creditUseLabel = `${attendanceScoreLabel} · Đổi điểm lấy hạt dẻ`;
  let datedCredit = 0, datedSpent = 0;
  for (const row of club.games?.exchangeReceipts ?? []) {
    if (row.memberId !== member.id || row.refundedAt !== undefined || !months.includes(row.month)) continue;
    const date = today(new Date(row.at));
    if (week && weekId(date) !== week) continue;
    if ("pointCents" in row && row.resetAt === undefined) {
      datedCredit += row.pointCents / 100;
      group("credits-earned", creditAwardLabel, row.pointCents / 100, 1, date);
    }
    if (!week && "units" in row) {
      datedSpent += row.units / 20;
      group("credits-spent", creditUseLabel, -row.units / 20, 1, date);
    }
  }
  const undatedCredit = roundSharingScore(score.creditPoints - datedCredit);
  if (undatedCredit) group("credits-earned", creditAwardLabel, undatedCredit, 0);
  if (!week) {
    if ("monthlyMeetingBonus" in score && score.monthlyMeetingBonus) {
      add(`${attendanceScoreLabel} · ${fullMeetingAttendanceLabel}`, score.monthlyMeetingBonus);
    }
    const undatedSpent = roundSharingScore(monthlyPointsSpentOnCredits(club, member.id, months[0]) - datedSpent);
    if (undatedSpent) group("credits-spent", creditUseLabel, -undatedSpent, 0);
    const capAdjustment = attendanceScoreCapAdjustment(score, months[0]);
    if (capAdjustment) add(`${attendanceScoreLabel} · Giới hạn tháng`, capAdjustment, undefined, attendanceScoreRange);
    add(monthlyAdjustmentLabel, "monthlyAdjustment" in score ? score.monthlyAdjustment ?? 0 : 0);
  }
  for (const [key, entry] of groups) {
    const count = entry.quantity ? `${key.startsWith("event:") ? "Đã duyệt " : ""}${entry.quantity} lượt` : "";
    add(entry.label, entry.points, entry.date, [count, ...entry.notes].filter(Boolean).join(" · "));
  }
  for (const kind of sharingKinds) add(sharingScoreLabels[kind], score.sharingAdjustment?.[kind] ?? 0);
  return { points: score.points, lines: lines.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) };
}
