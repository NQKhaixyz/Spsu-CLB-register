import {
  activityLabels,
  activityName,
  activityPointsFor,
  activityUnitPoints,
  creditedActivities,
  creditScoreLabel,
  eventForActivity,
  registrationStatusLabel,
} from "./activity";
import {
  addDays,
  dateLabel,
  dutyLocationFor,
  dutyNames,
  isDutyReportShift,
  isMemberOnDate,
  meetingAbsence,
  meetingPass,
  meetingPassPoints,
  meetingResultEntry,
  isMeetingPresent,
  monthDays,
  monthLabel,
  monthlyPointsSpentOnCredits,
  monthlyReportRoster,
  rulesFor,
  scoreFor,
  scorePenaltyMultiplier,
  dutyPointsFor,
  latePenaltyFor,
  statusNames,
  today,
  type Club,
  type AvailabilityDetail,
} from "./club";
import { committeeScoreLabel, committeesInScores, executivePenaltyStartDate, memberCommitteeNames } from "./committees";
import { monthlyAdjustmentLabel } from "./monthly-score-import";
import { assignmentActivityReason, assignmentActivityScoreLabel } from "./assignment-activity";
import { activeRatedActivities, retiredScoreCriteriaKey, retiredScoreCriteriaLabel, visibleScoreCriteriaForRange } from "./score-criteria";
import { scoreCriterionColumnLabels } from "./score-criterion-labels";
import { formatScore } from "./score-format";
import { dutyAcademicWeek } from "./availability";
import type { Worksheet } from "exceljs";
import { roundSharingScore, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels } from "./sharing-types";

export async function makeReport(club: Club, month: string, asOf = today(),
  sharingIndex: SharingScoreIndex = sharingScoreBook(club).index) {
  const rated = activeRatedActivities(club);
  const countedActivities = [...rated, "event"] as const;
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Nhịp Đội";
  book.created = new Date();
  const rule = rulesFor(club, month);
  const { hidden, members: participants } = monthlyReportRoster(club, month, asOf);
  const scores = participants.map(member => scoreFor(club, member.id, month, undefined, sharingIndex));
  const sharingColumns = sharingKinds.filter(kind => scores.some(score => score.sharingAdjustment[kind]));
  const imported = scores.some(score => score.monthlyAdjustment !== undefined);
  const includesAssignmentPoints = scores.some(score => score.assignmentActivityPoints !== undefined);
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
    pendingDuties ? `${pendingDuties} lượt trực chưa xác minh` : "",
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
  const summaryColumns = [
    "STT",
    "MSSV",
    "Họ tên",
    "Trực hoàn thành",
    "Trực vắng không phép",
    "Họp có mặt",
    "Họp vắng không phép",
    "Tham gia họp",
    "Tổng điểm",
    "Lượt đi muộn trừ điểm",
    "Điểm trừ đi muộn",
    "Ban trực thuộc",
    "Điểm trực đủ",
    "Điểm trừ vắng trực",
    "Điểm trừ vắng họp",
    "Điểm tham gia họp",
    ...countedActivities.flatMap(kind => {
      const label = activityLabels[kind];
      return [`${label} (lượt)`, `Điểm ${label.toLocaleLowerCase("vi")}`];
    }),
    activityLabels.committee,
    ...committeeColumns.map(committeeScoreLabel),
  ];
  const finalColumns = [
    creditScoreLabel,
    activityLabels.special,
    activityLabels.deduction,
    ...sharingColumns.map(kind => sharingScoreLabels[kind]),
    ...(includesAssignmentPoints ? [assignmentActivityScoreLabel] : []),
    ...(imported ? [monthlyAdjustmentLabel] : []),
  ];
  const reasonColumn = "Lý do";
  const dates = monthDays(month);
  const applicableCriteria = visibleScoreCriteriaForRange(club, dates[0], dates.at(-1)!);
  const criterionLabels = scoreCriterionColumnLabels(applicableCriteria, [...summaryColumns, ...finalColumns, reasonColumn, retiredScoreCriteriaLabel]);
  const criteria = applicableCriteria.map(criterion => ({
    ...criterion,
    label: criterionLabels.get(criterion.id) ?? criterion.name,
  }));
  const includeRetired = scores.some(score => !!score.criterionPoints[retiredScoreCriteriaKey]);
  const criterionColumns = includeRetired ? [...criteria, { id: retiredScoreCriteriaKey, label: retiredScoreCriteriaLabel }] : criteria;
  const activityRows = creditedActivities(club)
    .filter(row => row.date.slice(0, 7) === month && !hidden.has(row.memberId) &&
      (row.kind !== "criterion" || includeRetired || criterionLabels.has(row.criterionId ?? "")))
    .sort((a, b) => a.date.localeCompare(b.date) || a.memberId.localeCompare(b.memberId));
  const activityHeading = (row: (typeof activityRows)[number]) =>
    ("criterionId" in row && row.criterionId ? criterionLabels.get(row.criterionId) : undefined) ?? activityName(club, row);
  const reasonsByMember = new Map<string, string[]>();
  function addReason(memberId: string, label: string, points: number, reason?: string, date?: string) {
    if (!points || !reason) return;
    const reasons = reasonsByMember.get(memberId) ?? [];
    const amount = (points > 0 ? "+" : "") + formatScore(points);
    reasons.push([date && dateLabel(date, true), label, amount, reason].filter(Boolean).join(" · "));
    reasonsByMember.set(memberId, reasons);
  }
  for (const row of activityRows) {
    const reason = ("reason" in row ? row.reason : "updatedBy" in row ? row.note :
      row.kind === "event" && row.contributionPoints !== undefined ? row.decision : undefined)?.trim();
    addReason(row.memberId, activityHeading(row), activityPointsFor(club, row), reason, row.date);
  }
  for (const record of club.assignmentActivityRecords ?? []) {
    if (record.month !== month || hidden.has(record.memberId)) continue;
    const result = record.history.at(-1);
    if (!result?.points) continue;
    const explanation = [assignmentActivityReason[result.reason], result.feedback.trim()].filter(Boolean).join(" · ");
    addReason(record.memberId, `${assignmentActivityScoreLabel} · ${record.title}`, result.points, explanation);
  }
  const overflowReasons: string[][] = [];
  const summary = addSheet(
    "Tổng hợp tháng",
    [
      ...summaryColumns,
      ...criterionColumns.map(criterion => criterion.label),
      ...finalColumns,
      reasonColumn,
    ],
    participants.map((m, i) => {
      const s = scores[i];
      addReason(m.id, creditScoreLabel, s.creditPoints, "Đổi hạt dẻ sang điểm tháng");
      addReason(m.id, activityLabels.deduction, -monthlyPointsSpentOnCredits(club, m.id, month), "Đổi điểm tháng sang hạt dẻ");
      addReason(m.id, monthlyAdjustmentLabel, s.monthlyAdjustment ?? 0, "Đối chiếu điểm tháng từ bảng Excel");
      const entries = reasonsByMember.get(m.id) ?? [];
      const reasons = entries.join("\n");
      const overflow = reasons.length > 32767;
      if (overflow) overflowReasons.push(...entries.map(reason => [m.studentId, m.name, reason]));
      return [
        i + 1,
        m.studentId,
        m.name,
        s.completed,
        s.dutyMissed,
        s.attended,
        s.meetingMissed,
        s.passed,
        s.points,
        s.lateCount,
        s.lateDeduction,
        memberCommitteeNames(m),
        s.attendancePoints.completed,
        -s.attendancePoints.dutyMissed || 0,
        -s.attendancePoints.meetingMissed || 0,
        s.attendancePoints.passed,
        ...countedActivities.flatMap(kind => [s.activityCounts[kind], s.activityPoints[kind]]),
        s.activityPoints.committee,
        ...committeeColumns.map(committee => s.committeePoints?.[committee] ?? 0),
        ...criterionColumns.map(criterion => s.criterionPoints[criterion.id] ?? 0),
        s.creditPoints,
        s.activityPoints.special,
        -s.activityPoints.deduction || 0,
        ...sharingColumns.map(kind => roundSharingScore(s.sharingAdjustment[kind])),
        ...(includesAssignmentPoints ? [s.assignmentActivityPoints ?? ""] : []),
        ...(imported ? [s.monthlyAdjustment ?? ""] : []),
        overflow ? "Xem đầy đủ trong Chi tiết lý do" : reasons,
      ];
    }),
  );
  criterionColumns.forEach((_, index) => {
    const heading = summary.getCell(3, summaryColumns.length + index + 1);
    heading.alignment = { ...heading.alignment, wrapText: true };
  });
  const reasonCells = summary.getColumn(summaryColumns.length + criterionColumns.length + finalColumns.length + 1);
  reasonCells.width = 60;
  reasonCells.eachCell((cell, row) => {
    if (row >= 3) cell.alignment = { ...cell.alignment, vertical: row === 3 ? "middle" : "top", wrapText: true };
  });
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
          meetingPass(e, w.meetingDate) ? "Có" : "Không",
          w.closed ? "Có" : "Không",
          memberCommitteeNames(person),
          eligible ? meetingPassPoints(registration, rule, w.meetingDate) : 0,
          eligible && meetingAbsence(w.closed, e) ? rule.C * scorePenaltyMultiplier(person, w.meetingDate, rule.executivePenaltyMultiplier) : 0,
        ];
      }),
    ),
  );
  addSheet(
    "Chi tiết trực",
    [
      "Ngày",
      "Ca",
      "MSSV",
      "Người được phân ban đầu",
      "Người thực tế phụ trách",
      "Kết quả",
      "Điểm",
      "Khung giờ ca",
      "Tuần học",
      "Ghi chú",
      "Đến muộn",
      "Điểm trừ đi muộn",
      "Trạng thái ca",
      "Lý do hủy ca",
      "Ban của người được phân ban đầu",
      "Ban của người thực tế phụ trách",
      "Địa điểm trực",
      "Điểm trực đủ",
      "Điểm trừ vắng trực",
    ],
    schedules.flatMap((s) =>
      s.shifts.flatMap((t) =>
        t.assignments.map((a) => {
          const person = member(a.memberId);
          const original = member(a.originalId ?? a.memberId);
          const points = t.cancelled ? 0 : dutyPointsFor(a, rule, person, t.date);
          return [
            dateLabel(t.date, true),
            t.period === "am" ? "Sáng" : "Chiều",
            person?.studentId ?? "",
            original?.name ?? "",
            person?.name ?? "",
            dutyNames[a.result],
            points,
            t.startTime ? [t.startTime, t.endTime].filter(Boolean).join("–") : "",
            dutyAcademicWeek(club, t) ?? "",
            [a.availabilityNote, a.note].filter(Boolean).join(" · "),
            a.late ? "Có" : "Không",
            t.cancelled ? 0 : latePenaltyFor(a, rule, person, t.date),
            t.cancelled ? "Đã hủy" : "Hoạt động",
            t.cancelReason ?? "",
            memberCommitteeNames(original),
            memberCommitteeNames(person),
            dutyLocationFor(club, t) ?? "",
            !t.cancelled && a.result === "completed" ? rule.A : 0,
            a.result === "unexcused" ? -points || 0 : 0,
          ];
        }),
      ),
    ),
  );
  addSheet("Chi tiết hoạt động",
    ["Tuần", "Ngày hoạt động / tính điểm", "MSSV", "Họ tên", "Hoạt động / tên sự kiện", "Số lượt", "Điểm/lượt", "Điểm cuối cùng", "Trạng thái", "Ghi chú / lý do trừ điểm", "Người xác nhận / nhập", "Lý do điều chỉnh kết quả", "Sự kiện từ ngày", "Sự kiện đến hết ngày", "Ban trực thuộc"],
    activityRows.map(r => {
      const event = eventForActivity(club, r);
      const fixedPoints = r.kind === "committee" || r.kind === "deduction" ||
        (r.kind === "special" && r.points !== undefined);
      const state = event?.dailyQuestEvent ? "Hoàn thành nhiệm vụ hằng ngày"
        : r.kind === "deduction" ? "BĐH trừ điểm" : "status" in r ? registrationStatusLabel(r) : "BĐH nhập";
      const actor = "reviewedBy" in r ? r.reviewedBy : "updatedBy" in r ? r.updatedBy : "createdBy" in r ? r.createdBy : undefined;
      return [
        r.week, dateLabel(r.date, true), member(r.memberId)?.studentId ?? "", member(r.memberId)?.name ?? "",
        activityHeading(r), fixedPoints ? "" : r.quantity,
        fixedPoints || event?.scoringMode === "contribution" ? "" : activityUnitPoints(club, r),
        activityPointsFor(club, r), state, "reason" in r ? r.reason : r.note,
        actor ? member(actor)?.name ?? "" : "", "decision" in r ? r.decision ?? "" : "",
        event?.startDate ?? "", event?.endDate ?? "", memberCommitteeNames(member(r.memberId)),
      ];
    }),
  );
  addSheet(
    "Quy tắc điểm",
    ["Mục", "Giá trị", "Diễn giải"],
    [
      ["A", rule.A, "Cộng cho mỗi ca đã trực và được xác minh"],
      ["B", rule.B, "Trừ cho mỗi ca trực vắng không phép"],
      ["C", rule.C, "Trừ cho mỗi buổi họp vắng không phép đã chốt"],
      ["D", rule.D ?? 0, "Trừ mỗi lượt BĐH tích Đến muộn trên lịch đã công bố"],
      ["Tham gia họp", rule.E, "Cộng theo ngày họp"],
      ...(rule.F === undefined ? [] : [["Tham gia họp sau khi xin vắng có phép", rule.F, "Cộng theo ngày họp"]]),
      ...rated.map(k => [activityLabels[k], rule.activities?.[k] ?? 0, "Nhân số lượt do BĐH nhập với mức điểm mỗi lượt"]),
      ["Sự kiện", "Điểm theo từng lượt được duyệt", "Ghi vào ngày kết thúc. Với sự kiện nhiều lượt, điểm lượt đầu nhân với hệ số qua từng lượt được duyệt và làm tròn đến hai chữ số thập phân"],
      ["Điểm theo ban", "Nhập trực tiếp", "Điểm theo ban là tổng điểm ròng của các ban. Các cột từng ban giải thích tổng này"],
      ...criteria.map(criterion => [
        criterion.label,
        criterion.pointsPerOccurrence,
        `Điểm mỗi lượt · Áp dụng từ ${dateLabel(criterion.startsOn, true)}`,
      ]),
      ...(includeRetired ? [[retiredScoreCriteriaLabel, "Giữ điểm đã chốt", "Tổng các khoản đã khóa trước khi xóa tiêu chí"]] : []),
      ["Điểm riêng", "Nhập trực tiếp", "BĐH nhập số điểm cho từng thành viên trong tuần, không nhân số lượt; dữ liệu cũ giữ cách tính đã lưu"],
      [creditScoreLabel, "Đổi hạt dẻ", "Điểm cộng từ các lượt đổi hạt dẻ của thành viên trong tháng"],
      ["Điểm trừ", "Nhập trực tiếp", "BĐH nhập số điểm trừ và lý do. Khoản đang có hiệu lực được tính vào tuần và tháng của ngày ghi nhận"],
      ...(month >= executivePenaltyStartDate.slice(0, 7) ? [[
        "Điều hành", rule.executivePenaltyMultiplier,
        "Hệ số nhân điểm trừ khi thành viên ban Điều hành vắng trực, vắng họp, đi muộn hoặc được ghi nhận lỗi",
      ]] : []),
      ...(includesAssignmentPoints ? [[assignmentActivityScoreLabel, "Điểm hoạt động đã xác nhận", "Tính theo kết quả mới nhất của từng bài tập trong tháng"]] : []),
      ...(imported ? [[monthlyAdjustmentLabel, "Điểm đối chiếu từ bảng tháng", "Tính vào tổng điểm tháng và học kỳ"]] : []),
      [
        "Công thức",
        "Tổng điểm cộng và các khoản đối chiếu, trừ các cột Điểm trừ",
        "BĐH tích đạt để cộng E theo ngày họp. Các cột Điểm trừ trong tổng hợp là độ lớn của khoản trừ",
      ],
      [
        "Lịch trực",
        "2 ca/người/tháng là mức ưu tiên",
        "Cho phép hơn 2 ca, ưu tiên người muốn trực thêm",
      ],
      [
        "Ngày bắt đầu áp dụng hệ số",
        rule.month,
        "Theo ngày họp/ngày trực/ngày hoạt động thực tế; số lượt hoạt động bắt đầu lại ở mỗi tuần mới, giữ lịch sử",
      ],
    ],
  );
  if (overflowReasons.length) {
    const detail = addSheet("Chi tiết lý do", ["MSSV", "Họ tên", reasonColumn], overflowReasons);
    const column = detail.getColumn(3);
    column.width = 75;
    column.alignment = { vertical: "top", wrapText: true };
  }
  return { buffer: await book.xlsx.writeBuffer(), warnings };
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
      ? [...days.flatMap((d) => [`${d} sáng`, `${d} chiều`]), "Muốn trực thêm"]
      : []),
  ]);
  s.addRow([
    "20241001",
    "Nguyễn Minh Anh",
    "minhanh@example.com",
    ...(kind === "availability" ? [...Array(14).fill(1), 0] : []),
  ]);
  s.columns.forEach((c) => (c.width = 22));
  s.getRow(1).font = { bold: true };
  await saveFile(
    await b.xlsx.writeBuffer(),
    `mau-${kind === "members" ? "thanh-vien" : "lich-ranh"}.xlsx`,
  );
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
