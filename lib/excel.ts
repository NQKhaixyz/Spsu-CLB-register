import {
  activityLabels,
  activityName,
  activityPointsFor,
  activityUnitPoints,
  creditedActivitiesForMonth,
  attendanceScoreFormula,
  attendanceCreditPolicy,
  attendanceCreditSpendPolicy,
  attendanceAssignmentPolicy,
  attendanceScoreLabel,
  attendanceScorePoints,
  attendanceScoreCapAdjustment,
  attendanceScoreRange,
  fullMeetingAttendanceLabel,
  eventForActivity,
  eventLatePenalty,
  eventLateRounds,
  indexActivityScores,
  isMonthlyPointEntry,
  monthlyPointScope,
  pointRecordedAt,
  registrationStatusLabel,
  type ActivityScoreIndex,
} from "./activity";
import { bulletinScoreLabel, bulletinScorePolicy } from "./bulletin-score";
import { creditExchangePointEntries, type CreditExchangePointEntry } from "./credit-exchange";
import { vietnamInputTime } from "./vietnam-date-time";
import { dutyShiftLabel } from "./duty-slots";
import {
  addDays,
  dateLabel,
  dutyLocationFor,
  dutyNames,
  isDutyReportShift,
  isShiftPublished,
  isMemberOnDate,
  meetingAbsence,
  meetingParticipationConfirmed,
  meetingPassPoints,
  meetingResultEntry,
  isMeetingPresent,
  monthDays,
  monthLabel,
  monthlyPointsSpentOnCredits,
  monthlyReportRoster,
  rulesFor,
  scoreDutyEntries,
  scoreFor,
  scoreMeetingEntries,
  scorePenaltyMultiplier,
  dutyPointsFor,
  latePenaltyFor,
  statusNames,
  today,
  usesFixedAttendancePenalties,
  type Assignment,
  type Club,
  type AvailabilityDetail,
  type Member,
  type Shift,
} from "./club";
import { committeeScoreLabel, committeesInScores, executivePenaltyStartDate, memberCommitteeNames } from "./committees";
import { monthlyAdjustmentLabel } from "./monthly-score-import";
import { assignmentActivityReason, assignmentActivityScoreLabel } from "./assignment-activity";
import { activeRatedActivities, isPeerSupportBeforeRestoration, retiredScoreCriteriaKey, retiredScoreCriteriaLabel, visibleScoreCriteriaForRange } from "./score-criteria";
import { scoreCriterionColumnLabels } from "./score-criterion-labels";
import { attendanceColumnLabels, orderedScoreColumns } from "./score-columns";
import { formatScore } from "./score-format";
import { semesterScoreColumns, semesterScores, validSemesterScoreRange, type SemesterScoreRange } from "./semester-scores";
import { dutyAcademicWeek } from "./availability";
import type { Row, Workbook, Worksheet } from "exceljs";
import { roundSharingScore, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels } from "./sharing-types";

const dutyDetailColumns = [
  "Ngày", "Kíp trực", "MSSV", "Người được phân ban đầu", "Người thực tế phụ trách", "Kết quả",
  "Điểm", "Khung giờ kíp", "Tuần học", "Ghi chú", "Đến muộn", "Điểm trừ đi muộn", "Trạng thái kíp",
  "Lý do hủy kíp", "Ban của người được phân ban đầu", "Ban của người thực tế phụ trách",
  "Địa điểm trực", "Điểm tham gia trực", "Điểm trừ vắng trực", "Recap",
];

const dutyHours = (shift: Shift) => shift.startTime ? [shift.startTime, shift.endTime].filter(Boolean).join("–") : "";

function styleExcelHeader(row: Row) {
  row.height = 30;
  row.eachCell(cell => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17674A" } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
}

function dutyDetailRow(club: Club, shift: Shift, assignment: Assignment | undefined,
  member: (id: string) => Member | undefined, rule: ReturnType<typeof rulesFor>,
  status = shift.cancelled ? "Đã hủy" : "Hoạt động", scored = !shift.cancelled) {
  const person = assignment && member(assignment.memberId);
  const original = assignment && member(assignment.originalId ?? assignment.memberId);
  const points = scored && assignment ? dutyPointsFor(assignment, rule, person, shift.date) : 0;
  return [
    dateLabel(shift.date, true), dutyShiftLabel(shift), person?.studentId ?? "", original?.name ?? "", person?.name ?? "",
    assignment ? dutyNames[assignment.result] : "Chưa phân công", points, dutyHours(shift), dutyAcademicWeek(club, shift) ?? "",
    [assignment?.availabilityNote, assignment?.note].filter(Boolean).join(" · "),
    assignment ? (assignment.late ? "Có" : "Không") : "",
    scored && assignment ? latePenaltyFor(assignment, rule, person, shift.date) : 0, status, shift.cancelReason ?? "",
    memberCommitteeNames(original), memberCommitteeNames(person), dutyLocationFor(club, shift) ?? "",
    scored && assignment?.result === "completed" ? rule.A : 0, assignment?.result === "unexcused" ? -points || 0 : 0,
    assignment?.recap?.text ?? "",
  ];
}

export async function makeReport(club: Club, month: string, asOf = today(),
  sharingIndex: SharingScoreIndex = sharingScoreBook(club).index, exchangePoints = creditExchangePointEntries(club)) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Nhịp Đội";
  book.created = new Date();
  const warnings = addMonthlyReport({ book, club, asOf, sharingIndex, exchangePoints, activityIndex: indexActivityScores(club) }, month);
  return { buffer: await book.xlsx.writeBuffer(), warnings };
}

type MonthlyReportContext = {
  book: Workbook;
  club: Club;
  asOf: string;
  sharingIndex: SharingScoreIndex;
  exchangePoints: readonly CreditExchangePointEntry[];
  activityIndex: ActivityScoreIndex;
};

function addMonthlyReport({ book, club, asOf, sharingIndex, exchangePoints, activityIndex }: MonthlyReportContext,
  month: string, monthSheetName?: string) {
  const rated = activeRatedActivities(club).filter(kind => !isPeerSupportBeforeRestoration(club, kind, month));
  const countedActivities = [...rated, "event"] as const;
  const rule = rulesFor(club, month);
  const { hidden, members: participants } = monthlyReportRoster(club, month, asOf);
  const scores = participants.map(member => scoreFor(club, member.id, month, undefined, sharingIndex, activityIndex));
  const sharingColumns = sharingKinds.filter(kind => scores.some(score => score.sharingAdjustment[kind]));
  const imported = scores.some(score => score.monthlyAdjustment !== undefined);
  const committeeColumns = committeesInScores(scores);
  const membersById = new Map(club.members.filter(m => !hidden.has(m.id)).map(m => [m.id, m]));
  const member = (id: string) => membersById.get(id);
  const weeks = club.weeks.filter(
    (w) => !w.cancelled && w.meetingDate.slice(0, 7) === month,
  ).map(w => ({ ...w, entries: w.entries.filter(e => !hidden.has(e.memberId)) }));
  const schedules = club.schedules.filter(
    (s) => s.month === month,
  ).map(s => ({ ...s, shifts: s.shifts.filter(shift => isDutyReportShift(s, shift))
    .map(shift => ({ ...shift, assignments: shift.assignments.filter(a => !hidden.has(a.memberId)) })) }));
  const pendingActivity = (club.activityRegistrations ?? []).some(row => {
    if (row.kind !== "event" || row.status !== "pending" || row.supersededBy ||
        hidden.has(row.memberId) || row.date.slice(0, 7) !== month) return false;
    const event = eventForActivity(club, row);
    return !!event && !event.cancelledAt;
  });
  const pendingDuties = schedules
    .flatMap((s) => s.shifts.flatMap((t) => t.assignments))
    .filter((a) => a.result === "unverified").length;
  const warnings = [
    weeks.some((w) => !w.closed) ? "Có tuần chưa chốt" : "",
    pendingDuties ? `${pendingDuties} kíp trực chưa xác minh` : "",
    club.weeks.some(
      (w) =>
        !w.meetingDate &&
        !w.cancelled &&
        (w.id.slice(0, 7) === month || addDays(w.id, 6).slice(0, 7) === month),
    )
      ? "Có tuần chưa đặt ngày họp; chưa tính vào điểm"
      : "",
    pendingActivity ? "Có đăng ký hoạt động chưa xác nhận" : "",
    club.demo ? "DỮ LIỆU MẪU" : "",
  ].filter(Boolean);
  const addSheet = (
    name: string,
    columns: string[],
    rows: (string | number | boolean)[][],
  ) => {
    const sheet = book.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 3 }],
    });
    sheet.addRow([`${club.name} · ${monthLabel(month)}`]);
    sheet.addRow([
      warnings.length
        ? `BẢN TẠM · ${warnings.join("; ")}`
        : "Báo cáo theo dữ liệu đã ghi nhận",
      `Xuất lúc: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    ]);
    sheet.addRow(columns);
    rows.forEach((r) => sheet.addRow(r));
    sheet.columns.forEach((col, i) => {
      col.width = columns[i]?.startsWith("Ban ") ? 52 : Math.min(48, Math.max(16, columns[i]?.length + 5 || 16));
    });
    sheet.getRow(1).font = {
      bold: true,
      size: 16,
      color: { argb: "FF17674A" },
    };
    sheet.getRow(2).font = {
      italic: true,
      size: 10,
      color: { argb: warnings.length ? "FF9A6817" : "FF65736A" },
    };
    sheet.getRow(3).height = 30;
    sheet.getRow(3).eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF17674A" },
      };
      cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
      cell.alignment = { vertical: "middle" };
    });
    sheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: Math.max(3, sheet.rowCount), column: columns.length },
    };
    sheet.eachRow((r, n) => {
      if (n > 3 && n % 2 === 0)
        r.eachCell((c) => {
          c.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF1F6F3" },
          };
        });
    });
    return sheet;
  };
  type Score = (typeof scores)[number];
  type SummaryColumn = { key: string; label: string; value: (score: Score) => number | string };
  const identityColumns = ["STT", "MSSV", "Họ tên", "Ban trực thuộc"];
  const countColumns: SummaryColumn[] = [
    { key: "completed", label: attendanceColumnLabels.completed, value: score => score.completed },
    { key: "dutyMissed", label: attendanceColumnLabels.dutyMissed, value: score => score.dutyMissed },
    { key: "attended", label: "Có mặt tại họp", value: score => score.attended },
    { key: "passed", label: attendanceColumnLabels.passed, value: score => score.passed },
    { key: "meetingMissed", label: attendanceColumnLabels.meetingMissed, value: score => score.meetingMissed },
    { key: "lateCount", label: attendanceColumnLabels.lateCount, value: score => score.lateCount },
    ...countedActivities.map(kind => ({
      key: kind, label: activityLabels[kind], value: (score: Score) => score.activityCounts[kind],
    })),
  ];
  const basePointColumns: SummaryColumn[] = [
    { key: "total", label: "Tổng điểm", value: score => score.points },
    { key: "completed", label: "Điểm tham gia trực", value: score => score.attendancePoints.completed },
    { key: "dutyMissed", label: "Điểm trừ vắng trực", value: score => -score.attendancePoints.dutyMissed || 0 },
    { key: "passed", label: "Điểm tham gia họp", value: score => score.attendancePoints.passed },
    { key: "meetingMissed", label: "Điểm trừ vắng họp", value: score => -score.attendancePoints.meetingMissed || 0 },
    { key: "lateCount", label: "Điểm trừ đi muộn", value: score => score.lateDeduction },
    ...countedActivities.map(kind => ({
      key: kind, label: `Điểm ${activityLabels[kind].toLocaleLowerCase("vi")}`, value: (score: Score) => score.activityPoints[kind],
    })),
    { key: "committee", label: activityLabels.committee, value: score => score.activityPoints.committee },
    ...committeeColumns.map(committee => ({
      key: `committee:${committee}`, label: committeeScoreLabel(committee), value: (score: Score) => score.committeePoints?.[committee] ?? 0,
    })),
  ];
  const finalColumns: SummaryColumn[] = [
    { key: "attendance", label: attendanceScoreLabel, value: score => attendanceScorePoints(score, month) },
    { key: "special", label: activityLabels.special, value: score => score.activityPoints.special },
    { key: "deduction", label: activityLabels.deduction, value: score => -score.activityPoints.deduction || 0 },
    ...sharingColumns.map(kind => ({
      key: kind, label: sharingScoreLabels[kind], value: (score: Score) => roundSharingScore(score.sharingAdjustment[kind]),
    })),
    ...(imported ? [{ key: "monthlyAdjustment", label: monthlyAdjustmentLabel, value: (score: Score) => score.monthlyAdjustment ?? "" }] : []),
  ];
  const reasonColumn = "Lý do";
  const dates = monthDays(month);
  const applicableCriteria = visibleScoreCriteriaForRange(club, dates[0], dates.at(-1)!);
  const criterionLabels = scoreCriterionColumnLabels(applicableCriteria, [
    ...identityColumns, ...[...countColumns, ...basePointColumns, ...finalColumns].map(column => column.label),
    reasonColumn, retiredScoreCriteriaLabel,
  ]);
  const criteria = applicableCriteria.map(criterion => ({
    ...criterion,
    label: criterionLabels.get(criterion.id) ?? criterion.name,
  }));
  const includeRetired = scores.some(score => !!score.criterionPoints[retiredScoreCriteriaKey]);
  const criterionColumns = includeRetired ? [...criteria, { id: retiredScoreCriteriaKey, label: retiredScoreCriteriaLabel }] : criteria;
  const order = club.scoreColumnOrders?.monthly;
  const points = orderedScoreColumns<SummaryColumn>([
    ...basePointColumns,
    ...criterionColumns.map(criterion => ({ key: `criterion:${criterion.id}`, label: criterion.label,
      value: (score: Score) => score.criterionPoints[criterion.id] ?? 0 })),
    ...finalColumns,
  ], order);
  const counts = orderedScoreColumns<SummaryColumn>([
    ...countColumns,
    ...criteria.map(criterion => ({ key: `criterion:${criterion.id}`, label: criterion.label,
      value: (score: Score) => score.criterionCounts[criterion.id] ?? 0 })),
  ], order);
  const activityRows = creditedActivitiesForMonth([...activityIndex.values()].flat(), month)
    .filter(row => !hidden.has(row.memberId) &&
      (row.kind !== "criterion" || includeRetired || criterionLabels.has(row.criterionId ?? "")))
    .sort((a, b) => a.date.localeCompare(b.date) || a.memberId.localeCompare(b.memberId));
  const activityHeading = (row: (typeof activityRows)[number]) =>
    row.kind === "deduction" && (("committee" in row && row.committee) || ("personal" in row && row.personal))
      ? `Điểm trừ · ${activityName(club, row)}`
      : ("criterionId" in row && row.criterionId ? criterionLabels.get(row.criterionId) : undefined) ?? activityName(club, row);
  const reasonsByMember = new Map<string, string[]>();
  function addReason(memberId: string, label: string, points: number, reason?: string, date?: string, time?: string) {
    if (!points || !reason) return;
    const reasons = reasonsByMember.get(memberId) ?? [];
    const amount = (points > 0 ? "+" : "") + formatScore(points);
    const when = date && [dateLabel(date, true), time].filter(Boolean).join(" ");
    reasons.push([when, label, amount, reason].filter(Boolean).join(" · "));
    reasonsByMember.set(memberId, reasons);
  }
  for (const row of activityRows) {
    const reason = ("reason" in row ? row.reason : "updatedBy" in row ? row.note :
      row.kind === "event" && (row.contributionPoints !== undefined || monthSheetName) ? row.decision : undefined)?.trim();
    const eventReason = monthSheetName && row.kind === "event" && row.quantity > 0 ? `Đã duyệt ${row.quantity} lượt` : undefined;
    const editTime = isMonthlyPointEntry(row) ? vietnamInputTime(Date.parse(pointRecordedAt(row))) : undefined;
    addReason(row.memberId, activityHeading(row), activityPointsFor(club, row), reason || eventReason, editTime?.slice(0, 10) ?? row.date,
      editTime?.slice(11) ?? ("time" in row ? row.time : undefined));
    if (row.kind === "event" && "status" in row && eventLateRounds(row) > 0) {
      addReason(row.memberId, `Đi muộn ${eventLateRounds(row)} lượt`, -eventLatePenalty(club, row), activityHeading(row), row.date);
    }
  }
  for (const record of club.assignmentActivityRecords ?? []) {
    if (record.month !== month || hidden.has(record.memberId)) continue;
    const result = record.history.at(-1);
    if (!result?.points) continue;
    const explanation = [assignmentActivityReason[result.reason], result.feedback.trim()].filter(Boolean).join(" · ");
    addReason(record.memberId, `${assignmentActivityScoreLabel} · ${record.title}`, result.points, explanation);
  }
  const datedExchanges = new Map<string, { creditsEarned: number; pointsSpent: number }>();
  for (const { memberId, month: creditedMonth, at, points } of exchangePoints) {
    if (creditedMonth !== month || hidden.has(memberId)) continue;
    const entry = datedExchanges.get(memberId) ?? { creditsEarned: 0, pointsSpent: 0 };
    const reason = points > 0 ? "Đổi hạt dẻ lấy điểm" : "Đổi điểm lấy hạt dẻ";
    if (points > 0) entry.creditsEarned += points;
    else entry.pointsSpent -= points;
    addReason(memberId, attendanceScoreLabel, points, reason, today(new Date(at)), vietnamInputTime(at).slice(11));
    datedExchanges.set(memberId, entry);
  }
  const overflowReasons: string[][] = [];
  const overflowSheetName = monthSheetName ? `Lý do ${month}` : "Chi tiết lý do";
  const identityRows = participants.map((member, index) => [index + 1, member.studentId, member.name, memberCommitteeNames(member)]);
  const pointsSheet = addSheet(
    monthSheetName ?? "Điểm",
    [...identityColumns, ...points.map(column => column.label), reasonColumn],
    participants.map((member, index) => {
      const score = scores[index];
      if (monthSheetName) {
        for (const { assignment, shift, date } of scoreDutyEntries(club, member, month)) {
          const note = [dutyShiftLabel(shift), assignment.note].filter(Boolean).join(" · ");
          if (assignment.result === "completed") addReason(member.id, "Điểm tham gia trực", rule.A, note, date);
          if (assignment.result === "unexcused") addReason(member.id, "Điểm trừ vắng trực",
            dutyPointsFor(assignment, rule, member, date), note, date);
          addReason(member.id, "Điểm trừ đi muộn", -latePenaltyFor(assignment, rule, member, date), note, date);
        }
        for (const { week, entry, outcome } of scoreMeetingEntries(club, member, month)) {
          addReason(member.id, "Điểm tham gia họp", meetingPassPoints(entry, rule, week.meetingDate), "Đã ghi nhận tham gia", week.meetingDate);
          if (meetingAbsence(week.closed, outcome)) addReason(member.id, "Điểm trừ vắng họp",
            -rule.C * scorePenaltyMultiplier(member, week.meetingDate, rule.executivePenaltyMultiplier),
            outcome.reason || "Vắng họp không phép", week.meetingDate);
        }
      }
      const dated = datedExchanges.get(member.id);
      addReason(member.id, attendanceScoreLabel, roundSharingScore(score.creditPoints - (dated?.creditsEarned ?? 0)), "Đổi hạt dẻ lấy điểm");
      addReason(member.id, attendanceScoreLabel, roundSharingScore((dated?.pointsSpent ?? 0) - monthlyPointsSpentOnCredits(club, member.id, month)), "Đổi điểm lấy hạt dẻ");
      addReason(member.id, attendanceScoreLabel, score.monthlyMeetingBonus ?? 0, fullMeetingAttendanceLabel);
      addReason(member.id, attendanceScoreLabel, attendanceScoreCapAdjustment(score, month), `Giới hạn chuyên cần · ${attendanceScoreRange}`);
      addReason(member.id, monthlyAdjustmentLabel, score.monthlyAdjustment ?? 0, "Đối chiếu điểm tháng từ bảng Excel");
      const entries = reasonsByMember.get(member.id) ?? [];
      const reasons = entries.join("\n");
      const overflow = reasons.length > 32767;
      if (overflow) overflowReasons.push(...entries.map(reason => [member.studentId, member.name, reason]));
      return [
        ...identityRows[index],
        ...points.map(column => column.value(score)),
        overflow ? `Xem đầy đủ trong ${overflowSheetName}` : reasons,
      ];
    }),
  );
  const wrapCriterionHeadings = (sheet: Worksheet, columns: SummaryColumn[]) => {
    columns.forEach((column, index) => {
      if (!column.key.startsWith("criterion:")) return;
      const heading = sheet.getCell(3, identityColumns.length + index + 1);
      heading.alignment = { ...heading.alignment, wrapText: true };
    });
  };
  wrapCriterionHeadings(pointsSheet, points);
  const reasonCells = pointsSheet.getColumn(identityColumns.length + points.length + 1);
  reasonCells.width = 60;
  reasonCells.eachCell((cell, row) => {
    if (row >= 3) cell.alignment = { ...cell.alignment, vertical: row === 3 ? "middle" : "top", wrapText: true };
  });
  const addOverflowReasons = () => {
    if (!overflowReasons.length) return;
    const detail = addSheet(overflowSheetName, ["MSSV", "Họ tên", reasonColumn], overflowReasons);
    const column = detail.getColumn(3);
    column.width = 75;
    column.alignment = { vertical: "top", wrapText: true };
  };
  if (monthSheetName) {
    addOverflowReasons();
    return warnings;
  }
  const countsSheet = addSheet("Lượt", [...identityColumns, ...counts.map(column => column.label)],
    scores.map((score, index) => [...identityRows[index], ...counts.map(column => column.value(score))]));
  wrapCriterionHeadings(countsSheet, counts);
  addSheet(
    "Chi tiết họp",
    [
      "Ngày họp",
      "Tuần",
      "MSSV",
      "Họ tên",
      "Đăng ký",
      "Kết quả",
      "Có phép",
      "Lý do",
      "Tham gia họp",
      "Đã chốt",
      "Ban trực thuộc",
      "Điểm tham gia họp",
      "Điểm trừ vắng họp",
    ],
    weeks.flatMap((w) =>
      w.entries.map((registration) => {
        const e = meetingResultEntry(w, registration);
        const person = member(e.memberId);
        const eligible = person && isMemberOnDate(person, w.meetingDate);
        return [
          dateLabel(w.meetingDate, true),
          w.id,
          person?.studentId ?? "",
          person?.name ?? "",
          statusNames[registration.status],
          e.absent
            ? "Vắng"
            : isMeetingPresent(w, registration)
              ? "Có mặt"
              : "Chưa ghi nhận",
          e.excused ? "Có" : "Không",
          e.reason || registration.reason,
          meetingParticipationConfirmed(w, e) ? "Có" : "Không",
          w.closed ? "Có" : "Không",
          memberCommitteeNames(person),
          eligible ? meetingPassPoints(registration, rule, w.meetingDate) : 0,
          eligible && meetingAbsence(w.closed, e) ? rule.C * scorePenaltyMultiplier(person, w.meetingDate, rule.executivePenaltyMultiplier) : 0,
        ];
      }),
    ),
  );
  const dutySheet = addSheet(
    "Chi tiết trực",
    dutyDetailColumns,
    schedules.flatMap(schedule => schedule.shifts.flatMap(shift =>
      shift.assignments.map(assignment => dutyDetailRow(club, shift, assignment, member, rule)))),
  );
  const recapColumn = dutySheet.getColumn(dutySheet.columnCount);
  recapColumn.width = 64;
  recapColumn.alignment = { vertical: "top", wrapText: true };
  addSheet("Chi tiết hoạt động",
    ["Tuần", "Ngày hoạt động / tính điểm", "MSSV", "Họ tên", "Hoạt động / tên sự kiện", "Số lượt", "Điểm/lượt", "Điểm cuối cùng", "Trạng thái", "Ghi chú / lý do trừ điểm", "Người xác nhận / nhập", "Lý do điều chỉnh kết quả", "Sự kiện từ ngày", "Sự kiện đến hết ngày", "Ban trực thuộc", "Giờ thực tế", "Ngày giờ nhập (giờ Việt Nam)"],
    activityRows.map(r => {
      const event = eventForActivity(club, r);
      const fixedPoints = r.kind === "committee" || r.kind === "deduction" ||
        (r.kind === "special" && r.points !== undefined);
      const monthlyEdit = isMonthlyPointEntry(r) ? r.monthlyPointEdits.at(-1) : undefined;
      const state = monthlyEdit ? (monthlyPointScope(r) === "personal" ? "Điểm riêng tháng"
        : "committee" in r && r.committee ? "Điểm theo ban tháng" : "Điểm chung tháng")
        : "source" in r && r.source === "bulletin" ? r.provisional ? "Điểm bảng tin tạm tính" : "Chốt xác nhận cuối tháng"
        : event?.dailyQuestEvent ? "Hoàn thành nhiệm vụ hằng ngày"
        : r.kind === "deduction" ? "eventId" in r && r.eventId ? "Vắng" : "BĐH trừ điểm"
        : "status" in r ? registrationStatusLabel(r) + (eventLateRounds(r) ? ` · Đi muộn ${eventLateRounds(r)} lượt` : "") : "BĐH nhập";
      const actor = monthlyEdit?.actorId ?? ("reviewedBy" in r ? r.reviewedBy : "updatedBy" in r ? r.updatedBy : "createdBy" in r ? r.createdBy : undefined);
      const enteredAt = monthlyEdit ? Date.parse(monthlyEdit.at)
        : "updatedAt" in r ? Date.parse(r.updatedAt) : "createdAt" in r ? Date.parse(r.createdAt) : NaN;
      const enteredLocal = Number.isFinite(enteredAt) ? vietnamInputTime(enteredAt) : "";
      return [
        monthlyEdit ? "" : r.week, dateLabel(monthlyEdit ? enteredLocal.slice(0, 10) : r.date, true),
        member(r.memberId)?.studentId ?? "", member(r.memberId)?.name ?? "",
        activityHeading(r), "absenceRounds" in r && r.kind === "deduction" ? r.absenceRounds ?? "" : fixedPoints ? "" : r.quantity,
        fixedPoints || event?.scoringMode === "contribution" ? "" : activityUnitPoints(club, r),
        activityPointsFor(club, r), state, "reason" in r ? r.reason : r.note,
        actor ? member(actor)?.name ?? "" : "", "decision" in r ? r.decision ?? "" : "",
        event?.startDate ?? "", event?.endDate ?? "", memberCommitteeNames(member(r.memberId)),
        "time" in r ? r.time ?? "" : "", enteredLocal ? `${dateLabel(enteredLocal.slice(0, 10), true)} ${enteredLocal.slice(11)}` : "",
      ];
    }),
  );
  addSheet(
    "Quy tắc điểm",
    ["Mục", "Giá trị", "Diễn giải"],
    [
      ["A", rule.A, "Cộng cho mỗi kíp đã trực và được xác minh"],
      ["B", rule.B, "Trừ cho mỗi kíp trực hoặc buổi hỗ trợ vắng không phép"],
      ["C", rule.C, "Trừ cho mỗi buổi họp vắng không phép đã chốt"],
      ["D", rule.D ?? 0, usesFixedAttendancePenalties(month)
        ? "Trừ mỗi kíp trực hoặc hỗ trợ muộn quá 30 phút theo kết quả BĐH ghi nhận."
        : "Trừ mỗi kíp trực được tích Đến muộn. Đi muộn sự kiện tính theo hệ số của sự kiện."],
      ["Tham gia họp", rule.E, "Cộng theo ngày họp"],
      ...(rule.F === undefined ? [] : [["Tham gia họp sau khi xin vắng có phép", rule.F, "Cộng theo ngày họp"]]),
      ...rated.map(k => [activityLabels[k], rule.activities?.[k] ?? 0, "Nhân số lượt do BĐH nhập với mức điểm mỗi lượt"]),
      ["Sự kiện", "Điểm theo từng lượt được duyệt", "Ghi vào ngày kết thúc. Với sự kiện nhiều lượt, điểm lượt đầu nhân với hệ số qua từng lượt được duyệt và làm tròn đến hai chữ số thập phân"],
      ["Điểm theo ban", "Nhập tổng theo tháng", "Tổng điểm cộng theo từng ban. Ngày ghi nhận là ngày cập nhật gần nhất."],
      ...criteria.map(criterion => [
        criterion.label,
        criterion.pointsPerOccurrence,
        `Điểm mỗi lượt · Áp dụng từ ${dateLabel(criterion.startsOn, true)}`,
      ]),
      ...(includeRetired ? [[retiredScoreCriteriaLabel, "Giữ điểm đã chốt", "Tổng các khoản đã khóa trước khi xóa tiêu chí"]] : []),
      ["Điểm riêng", "Nhập tổng theo tháng", "Ghi điểm cộng và điểm trừ riêng cho từng thành viên. Ngày ghi nhận là ngày cập nhật gần nhất."],
      [bulletinScoreLabel, "Chốt cuối tháng", bulletinScorePolicy],
      ["Điểm đổi từ hạt dẻ", "Tối đa 1 điểm/tháng", attendanceCreditPolicy],
      ["Điểm đã đổi lấy hạt dẻ", "Theo bội số của 0,25 điểm", attendanceCreditSpendPolicy],
      [assignmentActivityScoreLabel, "Theo kết quả chấm", attendanceAssignmentPolicy],
      [attendanceScoreLabel, attendanceScoreFormula, attendanceScoreRange],
      ["Điểm trừ", "Nhập tổng theo tháng", "Điểm trừ chung, theo ban và điểm trừ riêng nhập theo tháng. Điểm vắng sự kiện ghi theo ngày hoạt động."],
      ...(month >= executivePenaltyStartDate.slice(0, 7) ? [[
        "Điều hành", rule.executivePenaltyMultiplier,
        usesFixedAttendancePenalties(month) ? "Hệ số áp dụng cho vắng họp không phép, đi muộn hoặc vắng sự kiện và các khoản trừ vi phạm"
          : "Hệ số nhân điểm trừ khi thành viên ban Điều hành vắng trực, vắng họp, đi muộn hoặc được ghi nhận lỗi",
      ]] : []),
      ...(imported ? [[monthlyAdjustmentLabel, "Điểm đối chiếu từ bảng tháng", "Tính vào tổng điểm tháng và học kỳ"]] : []),
      [
        "Công thức",
        "Tổng điểm cộng và các khoản đối chiếu, trừ các cột Điểm trừ",
        "BĐH tích đạt để cộng E theo ngày họp. Các cột Điểm trừ trong tổng hợp là độ lớn của khoản trừ",
      ],
      [
        "Lịch trực",
        "2 kíp/người/tháng là mức ưu tiên",
        "Cho phép hơn 2 kíp, ưu tiên người muốn trực thêm",
      ],
      [
        "Ngày bắt đầu áp dụng hệ số",
        rule.month,
        "Theo ngày họp/ngày trực/ngày hoạt động thực tế; số lượt hoạt động bắt đầu lại ở mỗi tuần mới, giữ lịch sử",
      ],
    ],
  );
  addOverflowReasons();
  return warnings;
}
export async function makeDutyWeekReport(club: Club, week: string) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Nhịp Đội";
  const end = addDays(week, 6);
  const dates = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const byMember = new Map(club.members.map(member => [member.id, member]));
  const member = (id: string) => byMember.get(id);
  const entries = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= week && shift.date <= end).map(shift => ({ schedule, shift })))
    .sort((a, b) => a.shift.date.localeCompare(b.shift.date) ||
      (a.shift.slot ?? 0) - (b.shift.slot ?? 0) || a.shift.period.localeCompare(b.shift.period) || a.shift.id.localeCompare(b.shift.id));
  const days = dates.map(date => entries.filter(({ shift }) => shift.date === date));

  const calendar = book.addWorksheet("Lịch trực", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });
  calendar.mergeCells("A1:G1");
  calendar.getCell("A1").value = `Lịch trực · ${dateLabel(week, true)} – ${dateLabel(end, true)}`;
  calendar.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF17674A" } };
  calendar.getRow(1).height = 28;
  calendar.addRow(["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"]);
  calendar.addRow(dates.map(date => dateLabel(date)));
  for (let index = 0; index < Math.max(...days.map(day => day.length)); index++) {
    const shifts = days.map(day => day[index]?.shift);
    const labels = shifts.map(shift => {
      if (!shift) return "";
      const names = shift.assignments.map(assignment => member(assignment.memberId)?.name).filter(Boolean);
      return [shift.cancelled ? "Đã hủy" : names.join("\n") || "Chưa phân công", dutyHours(shift)].filter(Boolean).join("\n");
    });
    const row = calendar.addRow(labels);
    row.height = Math.min(240, Math.max(45, ...labels.map(label => 12 + label.split("\n")
      .reduce((lines, value) => lines + Math.max(1, Math.ceil(value.length / 23)), 0) * 15)));
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const shift = shifts[col - 1];
      cell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
      if (shift) cell.fill = { type: "pattern", pattern: "solid",
        fgColor: { argb: shift.cancelled ? "FFF0F0F0" : shift.period === "am" ? "FFEAF3E8" : "FFFFF1E8" } };
    });
  }
  calendar.columns.forEach(column => { column.width = 25; });
  for (const index of [2, 3]) {
    calendar.getRow(index).height = 23;
    calendar.getRow(index).eachCell(cell => {
      cell.font = { bold: true, color: { argb: "FF345A48" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F6F3" } };
    });
  }

  const data = book.addWorksheet("Dữ liệu kíp trực", { views: [{ state: "frozen", ySplit: 1 }] });
  const columns = dutyDetailColumns.map((label, index) => index === 4 ? "Họ tên" : label);
  styleExcelHeader(data.addRow(columns));
  for (const { schedule, shift } of entries) {
    const state = shift.cancelled ? "Đã hủy" : isShiftPublished(schedule, shift) ? "Đã công bố" : "Bản nháp";
    const scored = !shift.cancelled && isDutyReportShift(schedule, shift);
    const rule = rulesFor(club, shift.date.slice(0, 7));
    for (const assignment of shift.assignments.length ? shift.assignments : [undefined]) {
      data.addRow(dutyDetailRow(club, shift, assignment, member, rule, state, scored));
    }
  }
  data.columns.forEach((column, index) => {
    column.width = columns[index] === "Recap" ? 64 : Math.min(42, Math.max(15, columns[index].length + 6));
    column.alignment = { vertical: "top", wrapText: true };
  });
  data.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, data.rowCount), column: columns.length } };
  return book.xlsx.writeBuffer();
}

export async function makeSemesterScoreReport(club: Club, { from, through }: SemesterScoreRange, asOf = today(),
  sharingIndex: SharingScoreIndex = sharingScoreBook(club).index, exchangePoints = creditExchangePointEntries(club)) {
  if (!validSemesterScoreRange(from, through)) throw new Error("Khoảng tháng tổng kết không hợp lệ");
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Nhịp Đội";
  const activityIndex = indexActivityScores(club);
  const result = semesterScores(club, from, through, asOf, sharingIndex, activityIndex);
  const columns = semesterScoreColumns(result, club.scoreColumnOrders?.semester);
  const students = new Map(club.members.map(member => [member.id, member.studentId]));
  const sheet = book.addWorksheet("Điểm học kỳ", { views: [{ state: "frozen", xSplit: 3, ySplit: 2 }] });
  const headers = ["Hạng", "MSSV", "Họ và tên", "Ban", ...columns.map(column => column.label)];
  sheet.mergeCells(1, 1, 1, headers.length);
  const title = sheet.getCell(1, 1);
  title.value = `${club.name} · Tổng kết học kỳ · ${monthLabel(from)} – ${monthLabel(through)}`;
  title.font = { bold: true, size: 16, color: { argb: "FF17674A" } };
  sheet.getRow(1).height = 28;
  styleExcelHeader(sheet.addRow(headers));
  for (const row of result.rows) {
    sheet.addRow([row.rank, students.get(row.memberId) ?? "", row.name, row.committeeNames,
      ...columns.map(column => column.value(row) ?? null)]);
  }
  const widths = [9, 17, 32, 27];
  sheet.columns.forEach((column, index) => {
    column.width = widths[index] ?? Math.max(16, headers[index].length + 4);
    if (index === 3) column.alignment = { wrapText: true, vertical: "middle" };
  });
  sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: sheet.rowCount, column: headers.length } };
  for (const month of result.months) {
    addMonthlyReport({ book, club, asOf, sharingIndex, exchangePoints, activityIndex }, month, monthLabel(month));
  }
  return book.xlsx.writeBuffer();
}

export async function saveFile(buffer: ArrayBuffer | Uint8Array, filename: string) {
  const blob = new Blob([new Uint8Array(buffer as ArrayBuffer)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const androidSave = (window as Window & {
    nhipAndroidSaveWorkbook?: (file: Blob, name: string) => Promise<void>;
  }).nhipAndroidSaveWorkbook;
  if (androidSave) {
    await androidSave(blob, filename);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function downloadTemplate(kind: "members" | "availability") {
  const { default: ExcelJS } = await import("exceljs");
  const b = new ExcelJS.Workbook();
  const s = b.addWorksheet("Dữ liệu");
  const days = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  s.addRow([
    "MSSV",
    "Họ tên",
    "Email",
    ...(kind === "availability"
      ? days.flatMap((d) => [`${d} sáng`, `${d} chiều`])
      : []),
  ]);
  s.addRow([
    "20241001",
    "Nguyễn Minh Anh",
    "minhanh@example.com",
    ...(kind === "availability" ? Array(14).fill(1) : []),
  ]);
  s.columns.forEach((c) => (c.width = 22));
  s.getRow(1).font = { bold: true };
  await saveFile(
    await b.xlsx.writeBuffer(),
    `mau-${kind === "members" ? "thanh-vien" : "lich-ranh"}.xlsx`,
  );
}

export async function makeAvailabilityTemplate() {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Nhịp Đội";
  const data = book.addWorksheet("Lịch rảnh", { views: [{ state: "frozen", ySplit: 1 }] });
  styleExcelHeader(data.addRow(["Họ và tên", "Thứ", "Buổi", "Tuần học", "Ghi chú"]));
  [32, 18, 22, 24, 50].forEach((width, index) => {
    const column = data.getColumn(index + 1);
    column.width = width;
    column.numFmt = "@";
  });

  const guide = book.addWorksheet("Hướng dẫn");
  styleExcelHeader(guide.addRow(["Cột", "Cách điền"]));
  guide.addRows([
    ["Họ và tên", "Điền đúng tên trong danh sách thành viên. Mỗi dòng là một khung giờ rảnh."],
    ["Thứ", "Nhập Thứ 2 đến Thứ 7 hoặc Chủ nhật."],
    ["Buổi", "Nhập Sáng, Chiều, Cả ngày hoặc khung giờ như 08:00–09:45."],
    ["Tuần học", "Nhập số tuần như 16,18 hoặc khoảng như 16-19. Để áp dụng mọi tuần, nhập 1-53."],
    ["Ghi chú", "Có thể để trống."],
    ["Nhập lên web", "Điền dữ liệu từ dòng 2 của sheet Lịch rảnh. Lưu file .xlsx rồi chọn Nhập lịch rảnh trong mục Lịch rảnh."],
  ]);
  guide.getColumn(1).width = 19;
  guide.getColumn(2).width = 70;
  guide.getColumn(2).alignment = { wrapText: true, vertical: "middle" };
  for (let row = 2; row <= guide.rowCount; row++) guide.getRow(row).height = 33;
  return book.xlsx.writeBuffer();
}

async function loadImportSheet(file: File) {
  if (file.size > 3_000_000) throw new Error("File cần nhỏ hơn 3 MB");
  const { default: ExcelJS } = await import("exceljs");
  const b = new ExcelJS.Workbook();
  await b.xlsx.load(await file.arrayBuffer());
  const s = b.worksheets[0];
  if (!s) throw new Error("File không có trang dữ liệu");
  return s;
}
function parseTemplate(s: Worksheet, kind: "members" | "availability") {
  const text = (row: number, col: number) => s.getCell(row, col).text.trim();
  if (
    text(1, 1).toUpperCase() !== "MSSV" ||
    text(1, 2).toLowerCase() !== "họ tên"
  )
    throw new Error("Dùng file mẫu với hai cột đầu là MSSV, Họ tên");
  if (kind === "availability") {
    const expected = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"].flatMap((d) => [
      `${d} sáng`,
      `${d} chiều`,
    ]);
    expected.forEach((name, i) => {
      if (text(1, 4 + i).toLowerCase() !== name.toLowerCase())
        throw new Error("Các cột lịch rảnh cần theo thứ tự trong file mẫu");
    });
  }
  const truthy = (v: string) =>
    ["1", "x", "có", "rảnh", "true", "yes"].includes(v.toLowerCase());
  const rows = [];
  for (let r = 2; r <= Math.min(s.rowCount, 1502); r++) {
    if (!text(r, 1) && !text(r, 2)) continue;
    const availability = [1, 2, 3, 4, 5, 6, 0].flatMap((d, i) =>
      ["am", "pm"]
        .filter((_, p) => truthy(text(r, 4 + i * 2 + p)))
        .map((p) => `${d}-${p}`),
    );
    rows.push({
      studentId: text(r, 1),
      name: text(r, 2),
      email: text(r, 3),
      availability,
      extraDuties: truthy(text(r, 18)),
    });
  }
  return rows;
}
export async function readImport(file: File, kind: "members" | "availability") {
  return parseTemplate(await loadImportSheet(file), kind);
}
export async function readAvailabilityUpload(file: File) {
  const s = await loadImportSheet(file);
  const text = (row: number, col: number) => s.getCell(row, col).text.trim();
  const header = (col: number) =>
    text(1, col).normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  if (
    ["họ và tên", "họ tên"].includes(header(1)) &&
    header(2) === "thứ" &&
    header(3) === "buổi" &&
    header(4) === "tuần học"
  ) {
    if (s.rowCount > 5001)
      throw new Error("File chi tiết cần có tối đa 5.000 dòng lịch rảnh");
    const rows: AvailabilityDetail[] = [];
    for (let r = 2; r <= s.rowCount; r++) {
      if (![1, 2, 3, 4, 5].some((c) => text(r, c))) continue;
      const name = text(r, 1),
        day = text(r, 2),
        period = text(r, 3),
        weeks = text(r, 4),
        note = text(r, 5);
      if (!name || !day || !period || !weeks)
        throw new Error(`Dòng ${r} thiếu họ tên, thứ, buổi hoặc tuần học`);
      if (
        name.length > 100 ||
        day.length > 30 ||
        period.length > 100 ||
        weeks.length > 200 ||
        note.length > 1000
      )
        throw new Error(`Nội dung dòng ${r} quá dài, kiểm tra lại các cột`);
      rows.push({ sourceRow: r, name, day, period, weeks, note });
    }
    if (!rows.length) throw new Error("File không có dòng lịch rảnh nào");
    return { format: "details" as const, filename: file.name, rows };
  }
  return {
    format: "template" as const,
    filename: file.name,
    rows: parseTemplate(s, "availability"),
  };
}
