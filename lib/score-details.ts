import { activeScoreCommittee, activityLabels, activityName, activityPointsFor, attendanceScoreCapAdjustment, attendanceScoreLabel, attendanceScoreRange,
  creditedActivitiesForMonth, eventLatePenalty, eventLateRounds, indexActivityScores, isManualActivityKind, isMonthlyPointEntry,
  isRatedPointScope, monthlyPointScope, monthlyPointsFor, pointRecordedAt,
  type ActivityScoreIndex, type CreditedActivity, type ManualActivityKind, type MonthlyPointMode, type MonthlyPointScope } from "./activity";
import { assignmentActivityInWeek, assignmentActivityReason } from "./assignment-activity";
import { dutyShiftLabel } from "./duty-slots";
import {
  addDays, dutyPointsFor, latePenaltyFor, meetingAbsence, meetingPassPoints, monthlyPointsSpentOnCredits,
  isMemberOnDate, reportMembers, rulesFor, scoreDutyEntries, scoreFor, scoreMeetingEntries, scorePenaltyMultiplier, today, weekId, weeklyScoreFor,
  type Club, type Member,
} from "./club";
import { monthlyAdjustmentLabel } from "./monthly-score-import";
import { isCommitteeKind, type CommitteeKind } from "./committees";
import { attendanceColumnLabels } from "./score-columns";
import { activeScoreCriteria, isRatedActivityKind, isRetiredRatedActivity } from "./score-criteria";
import { canChangeMonthlyScore } from "./score-deadlines";
import { semesterMonths, type SemesterScoreRange } from "./semester-scores";
import { roundSharingScore, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels, sharingSourceKey } from "./sharing-types";

type SingleScorePeriod = { month: string } | { week: string };
export type ScoreDetailPeriod = SingleScorePeriod | SemesterScoreRange;
type ScorePointEditDraft = { id: string; month: string; date: string; amount: number; reason: string; countBased: boolean };
export type ScorePointEdit = ScorePointEditDraft & (
  { kind: "monthly"; mode: MonthlyPointMode; scope: MonthlyPointScope; revision: string } |
  { kind: "manual"; activityKind: ManualActivityKind; criterionId?: string; committee?: CommitteeKind; individual?: true; time?: string; revision: string } |
  { kind: "deduction"; committee?: CommitteeKind; individual?: true; time?: string; revision: string }
);
export type ScoreDetailLine = { label: string; points: number; date?: string; reason?: string; month?: string; edits?: ScorePointEdit[] };
export type ScoreDetail = { points: number; lines: ScoreDetailLine[] };

function editFor(club: Club, member: Member, row: CreditedActivity, scope: MonthlyPointScope | undefined, locked: ReadonlySet<string>): ScorePointEdit | undefined {
  if ("source" in row || row.kind === "event" || !isMemberOnDate(member, row.date)) return;
  const { id, date } = row;
  const month = date.slice(0, 7);
  const isManual = "updatedAt" in row;
  if (isManual && (isRetiredRatedActivity(club, row.kind) || (row.kind === "criterion" &&
      !activeScoreCriteria(club).some(criterion => criterion.id === row.criterionId && criterion.startsOn <= date)))) return;
  if (scope !== undefined && isMonthlyPointEntry(row)) {
    if (!isManual && isRatedPointScope(scope)) return;
    const mode = isManual ? "add" : "deduct";
    const saved = monthlyPointsFor(club, member.id, month, mode, scope);
    const countBased = isManual && isRatedPointScope(scope);
    return { kind: "monthly", id, month, date, mode, scope, amount: countBased ? saved.quantity : saved.points, reason: saved.reason,
      countBased, revision: saved.revision };
  }
  if (isManual && isManualActivityKind(row.kind) && !locked.has(sharingSourceKey("manual", id))) {
    const countBased = row.kind === "criterion" || isRatedActivityKind(row.kind);
    const committee = activeScoreCommittee(row.committee);
    if (row.kind === "committee" && !committee) return;
    return { kind: "manual", id, month, date, activityKind: row.kind, criterionId: row.criterionId, committee,
      individual: row.individual, time: row.time, amount: countBased ? row.quantity : row.points ?? activityPointsFor(club, row),
      reason: row.note, countBased, revision: row.updatedAt };
  }
  if (row.kind === "deduction" && !row.eventId && row.points > 0) {
    return { kind: "deduction", id, month, date, committee: activeScoreCommittee(row.committee), individual: row.individual,
      time: row.time, amount: row.points, reason: row.reason, countBased: false, revision: row.createdAt };
  }
}

export function scoreDetails(club: Club, member: Member, period: ScoreDetailPeriod, allowEdits = false): ScoreDetail {
  const sharing = sharingScoreBook(club).index;
  const activities = indexActivityScores(club);
  if ("from" in period) {
    const months = semesterMonths(period.from, period.through).filter(month => reportMembers(club, month).some(row => row.id === member.id));
    const reports = months.map(month => ({ month, ...singleScoreDetails(club, member, { month }, allowEdits, sharing, activities) }));
    return { points: roundSharingScore(reports.reduce((total, report) => total + report.points, 0)),
      lines: reports.reverse().flatMap(report => report.lines.map(line => ({ ...line, month: report.month }))) };
  }
  return singleScoreDetails(club, member, period, allowEdits, sharing, activities);
}

function singleScoreDetails(club: Club, member: Member, period: SingleScorePeriod, allowEdits: boolean,
  sharing: SharingScoreIndex, activities: ActivityScoreIndex): ScoreDetail {
  const week = "week" in period ? period.week : undefined;
  const months = "month" in period ? [period.month] : [...new Set([period.week.slice(0, 7), addDays(period.week, 6).slice(0, 7)])];
  const editable = allowEdits && "month" in period && canChangeMonthlyScore(period.month);
  const locked = editable ? new Set(club.sharing?.locked.flatMap(row => row.sourceKey ? [row.sourceKey] : [])) : undefined;
  const score = week ? weeklyScoreFor(club, member.id, week, sharing, activities)
    : scoreFor(club, member.id, months[0], undefined, sharing, activities);
  const lines: ScoreDetailLine[] = [];
  const add = (label: string, points: number, date?: string, reason?: string, edits?: ScorePointEdit[]) => {
    if (points || reason || edits?.length) lines.push({ label, points: roundSharingScore(points), date, reason: reason?.trim() || undefined,
      ...(edits?.length ? { edits } : {}) });
  };
  const groups = new Map<string, { label: string; points: number; date?: string; quantity: number; notes: Set<string>; edits: ScorePointEdit[] }>();
  function group(key: string, label: string, points: number, quantity: number, date?: string, note?: string, edit?: ScorePointEdit) {
    const entry = groups.get(key) ?? { label, points: 0, quantity: 0, notes: new Set<string>(), edits: [] };
    entry.points += points;
    entry.quantity += quantity;
    if (date && (!entry.date || date > entry.date)) entry.date = date;
    if (note?.trim()) entry.notes.add(note.trim());
    if (edit) entry.edits.push(edit);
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
    const edit = locked && editFor(club, member, row, scope, locked);
    if ("source" in row) {
      add(`${attendanceScoreLabel} · ${label}`, points, row.date, row.reason);
    } else if (scope !== undefined && ("reason" in row || "updatedAt" in row)) {
      const reason = "reason" in row ? row.reason : row.note;
      const title = scope && row.kind === "deduction" ? `Điểm trừ · ${label}` : isCommitteeKind(scope) ? `Điểm theo ban · ${label}` : label;
      const quantity = "updatedAt" in row && isRatedPointScope(scope) ? row.quantity : 0;
      group(`monthly:${row.kind}:${scope}`, title, points, quantity, today(new Date(pointRecordedAt(row))), reason, edit);
    } else if (row.kind === "event") {
      const date = row.reviewedAt ? today(new Date(row.reviewedAt)) : row.date;
      if (row.quantity > 0) group(`event:${row.eventId}`, label, points, row.quantity, date);
      const lateRounds = eventLateRounds(row);
      if (lateRounds > 0) group(`late:${row.eventId}`, `Đi muộn · ${label}`, -eventLatePenalty(club, row), lateRounds, date);
    } else if (row.kind === "deduction" && "reason" in row) {
      const event = row.eventId && club.events?.find(item => item.id === row.eventId);
      add(event ? `Vắng sự kiện · ${event.name}` : `Điểm trừ${label === activityLabels.deduction ? "" : ` · ${label}`}`, points, row.date, row.reason, edit && [edit]);
    } else if ("updatedAt" in row) {
      const title = row.kind === "committee" && label !== activityLabels.committee ? `Điểm theo ban · ${label}` : label;
      if (row.kind === "criterion" || isRatedActivityKind(row.kind)) {
        const date = row.updatedAt ? today(new Date(row.updatedAt)) : row.date;
        group(`criterion:${row.criterionId ?? row.kind}`, title, points, row.quantity, date, row.note, edit);
      } else {
        add(title, points, row.date, row.note, edit && [edit]);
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
    const undatedSpent = roundSharingScore(monthlyPointsSpentOnCredits(club, member.id, months[0]) - datedSpent);
    if (undatedSpent) group("credits-spent", creditUseLabel, -undatedSpent, 0);
    const capAdjustment = attendanceScoreCapAdjustment(score, months[0]);
    if (capAdjustment) add(`${attendanceScoreLabel} · Giới hạn tháng`, capAdjustment, undefined, attendanceScoreRange);
    add(monthlyAdjustmentLabel, "monthlyAdjustment" in score ? score.monthlyAdjustment ?? 0 : 0);
  }
  for (const [key, entry] of groups) {
    const count = entry.quantity ? `${key.startsWith("event:") ? "Đã duyệt " : ""}${entry.quantity} lượt` : "";
    add(entry.label, entry.points, entry.date, [count, ...entry.notes].filter(Boolean).join(" · "), entry.edits);
  }
  for (const kind of sharingKinds) add(sharingScoreLabels[kind], score.sharingAdjustment?.[kind] ?? 0);
  return { points: score.points, lines: lines.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) };
}
