import assert from "node:assert/strict";
import test from "node:test";
import { applyAction } from "../lib/actions";
import { compareEventEnd, type ClubEvent } from "../lib/activity";
import { addDays, createClub, dateLabel, dutyLocationFor, dutyLocationLabel, makeSchedule, scoreFor, today, weeklyScoreFor, weekId, type Member, type Shift } from "../lib/club";
import { dutyRecapImageKeys } from "../lib/duty-recaps";
import { makeDutyWeekReport, makeReport, makeSemesterScoreReport } from "../lib/excel";
import { previewMonthlyScoreImport } from "../lib/monthly-score-import";
import { semesterScores } from "../lib/semester-scores";
import { loadWorkspaceAction } from "../lib/work-action-upload";
import { monthlyScoreboard, workspaceView } from "../lib/workspace-view";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";

function fixture() {
  const club = createClub("operator");
  const person = (id: string, name: string, role: Member["role"]): Member => ({
    id, userId: id, name, studentId: id, role, active: true, joined: "2020-01-01", availability: [], extraDuties: false,
  });
  const admin = person("operator", "Điều hành", "admin");
  const owner = person("owner", "Nguyễn Nhật Anh", "member");
  const peer = person("peer", "Lê Ngọc Hà", "member");
  club.members = [admin, owner, peer];
  const identity = (member: Member) => ({ userId: member.id, displayName: member.name, email: "" });
  return { club, admin, owner, peer, identity };
}

test("Month reconciliation is exact, atomic, absent from weekly scores and closes after 14 days", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2020-11-14T16:59:59Z") });
  const { club, admin, owner, peer, identity } = fixture();
  const month = "2020-10";
  const rows = monthlyScoreboard(club, month);
  const preview = previewMonthlyScoreImport("NGUYỄN NHẬT ANH\t4,25\nLê Ngọc Hà\t-0.5\nTên Khác\t2", rows);
  assert.deepEqual(preview.unmatched, ["Tên Khác"]);
  assert.throws(() => applyAction(club, identity(owner), "reconcileMonthlyScores", { month, rows: preview.rows }), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "reconcileMonthlyScores", { month, rows: [
    ...preview.rows, { memberId: admin.id, previous: 0, points: 1 },
  ] }), /không hợp lệ/);
  assert.equal(Object.hasOwn(club, "monthlyScoreAdjustments"), false);
  for (let i = 0; i < 2; i++) applyAction(club, identity(admin), "reconcileMonthlyScores", { month, rows: preview.rows });
  assert.equal(club.monthlyScoreAdjustments?.length, 2);
  assert.equal(scoreFor(club, owner.id, month).points, 4.25);
  assert.equal(scoreFor(club, peer.id, month).points, -0.5);
  assert.equal(weeklyScoreFor(club, owner.id, "2020-10-26").points, 0);
  assert.equal(semesterScores(club, "2020-10", "2020-11").rows[0].points, 4.25);
  t.mock.timers.tick(1000);
  assert.throws(() => applyAction(club, identity(admin), "reconcileMonthlyScores", { month, rows: preview.rows }), /14 ngày/);
});

test("Month reconciliation works mid-month and includes points recorded afterward", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-10T12:00:00+07:00") });
  const { club, admin, owner, identity } = fixture();
  const month = "2026-12";
  const { rows } = previewMonthlyScoreImport(owner.name + "\t2,75", monthlyScoreboard(club, month));
  applyAction(club, identity(admin), "reconcileMonthlyScores", { month, rows });
  assert.equal(scoreFor(club, owner.id, month).points, 2.75);
  assert.throws(() => applyAction(club, identity(admin), "reconcileMonthlyScores", { month: "2027-01", rows }), /chưa mở/);

  applyAction(club, identity(admin), "addPoints", {
    id: "post-reconciliation-award", memberId: owner.id, month, date: today(), points: 0.25, reason: "Điểm phát sinh",
  });
  assert.equal(scoreFor(club, owner.id, month).points, 3);
});

test("Semester Excel reports exact totals and a scored breakdown with reasons for each month", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-10T12:00:00+07:00") });
  const { club, admin, owner, peer, identity } = fixture();
  const range = { from: "2026-11", through: "2026-12" };
  owner.studentId = "00123456";
  peer.joined = "2026-12-02";
  club.rules[0].A = 0.25;
  club.schedules = [{ month: range.from, published: true, shifts: [
    { id: "semester-duty-am", date: "2026-11-24", period: "am", assignments: [
      { memberId: owner.id, result: "completed", note: "Hỗ trợ tại phòng trực" },
    ] },
  ] }];
  applyAction(club, identity(admin), "addPoints", { id: "semester-extra", memberId: owner.id, month: range.from,
    date: "2026-11-25", points: 0.5, reason: "Chuẩn bị tài liệu" });
  applyAction(club, identity(admin), "deductPoints", { id: "semester-deduction", memberId: owner.id, month: range.through,
    date: "2026-12-09", points: 0.75, reason: "Thiếu biên bản" });
  for (const [month, points] of [[range.from, 1.37], [range.through, 2.75]] as const) {
    const { rows } = previewMonthlyScoreImport(`${owner.name}\t${points}`, monthlyScoreboard(club, month));
    applyAction(club, identity(admin), "reconcileMonthlyScores", { month, rows });
  }
  applyAction(club, identity(admin), "setScoreColumnOrder", { period: "semester", order: ["month:2026-12", "total"] });
  const { default: Excel } = await import("exceljs");
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(await makeSemesterScoreReport(club, range));
  assert.deepEqual(workbook.worksheets.map(tab => tab.name), ["Điểm học kỳ", "Tháng 11, 2026", "Tháng 12, 2026"]);
  const sheet = workbook.getWorksheet("Điểm học kỳ")!;
  assert.deepEqual((sheet.getRow(2).values as string[]).slice(1), [
    "Hạng", "MSSV", "Họ và tên", "Ban", "Tháng 12, 2026", "Tổng điểm học kỳ", "Tháng 11, 2026",
  ]);
  assert.equal(sheet.rowCount, 4);
  assert.equal(sheet.getCell("B3").value, "00123456");
  assert.equal(sheet.getCell("C3").value, owner.name);
  assert.equal(sheet.getCell("E3").value, 2.75);
  assert.equal(sheet.getCell("F3").value, 4.12);
  assert.equal(sheet.getCell("G3").value, 1.37);
  assert.equal(sheet.getCell("G4").value, null);

  const monthCell = (name: string, label: string) => {
    const tab = workbook.getWorksheet(name)!;
    const headers = tab.getRow(3).values as string[];
    assert.ok(headers.includes(label), label);
    const row = tab.getRows(4, tab.rowCount - 3)!.find(entry => entry.getCell(2).value === owner.studentId)!;
    return row.getCell(headers.indexOf(label)).value;
  };
  const november = "Tháng 11, 2026", december = "Tháng 12, 2026";
  assert.equal(monthCell(november, "Tổng điểm"), 1.37);
  assert.equal(monthCell(december, "Tổng điểm"), 2.75);
  assert.equal(monthCell(november, "Điểm tham gia trực"), 0.25);
  assert.equal(monthCell(november, "Điểm riêng"), 0.5);
  assert.equal(monthCell(december, "Điểm trừ"), 0.75);
  assert.match(String(monthCell(november, "Lý do")), /24\/11\/2026 · Điểm tham gia trực · \+0.25 · Kíp sáng · Hỗ trợ tại phòng trực/);
  assert.match(String(monthCell(november, "Lý do")), /25\/11\/2026 · Điểm riêng · \+0.5 · Chuẩn bị tài liệu/);
  assert.match(String(monthCell(december, "Lý do")), /09\/12\/2026 · Điểm trừ · -0.75 · Thiếu biên bản/);
  assert.doesNotMatch(String(monthCell(december, "Lý do")), /Chuẩn bị tài liệu/);
});

test("Duty recap is private and stays editable until 24 hours after the shift ends", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T06:59:59.999Z") });
  const { club, admin, owner, peer, identity } = fixture();
  const date = "2026-11-30";
  const month = date.slice(0, 7);
  const shift: Shift = {
    id: "recap-assignment", date, period: "pm", startTime: "14:00", endTime: "15:45", assignments: [
      { memberId: owner.id, result: "completed" }, { memberId: peer.id, result: "completed" },
    ],
  };
  club.schedules = [{ month, shifts: [shift], published: true }];
  const draft = { month, shiftId: shift.id, text: "  Hỗ trợ tra cứu\nBàn giao hồ sơ  ", expected: null };
  assert.throws(() => applyAction(club, identity(admin), "saveDutyRecap", draft), /người được phân công/);
  assert.throws(() => applyAction(club, identity(owner), "saveDutyRecap", draft), /24 giờ/);
  t.mock.timers.tick(1);
  applyAction(club, identity(owner), "saveDutyRecap", draft);
  const submittedAt = "2026-11-30T07:00:00.000Z";
  assert.deepEqual(shift.assignments[0].recap, { text: "Hỗ trợ tra cứu\nBàn giao hồ sơ", submittedAt, updatedAt: submittedAt });
  assert.throws(() => applyAction(club, identity(owner), "saveDutyRecap", { ...draft, text: "Bản khác" }), /vừa thay đổi/);
  const updatedAt = "2026-12-01T08:44:59.999Z";
  t.mock.timers.setTime(Date.parse(updatedAt));
  applyAction(club, identity(owner), "saveDutyRecap", { ...draft, text: "Đã bàn giao", expected: submittedAt });
  assert.deepEqual(shift.assignments[0].recap, { text: "Đã bàn giao", submittedAt, updatedAt });
  t.mock.timers.tick(1);
  assert.throws(() => applyAction(club, identity(owner), "saveDutyRecap", { ...draft, expected: updatedAt }), /24 giờ/);
  assert.throws(() => applyAction(club, identity(peer), "saveDutyRecap", draft), /24 giờ/);
  const readRecap = (member: Member) => workspaceView(club, identity(member), 0).club.schedules
    .flatMap(schedule => schedule.shifts).find(row => row.id === shift.id)?.assignments.find(row => row.memberId === owner.id)?.recap;
  assert.deepEqual(readRecap(owner), { text: "Đã bàn giao", submittedAt, updatedAt });
  assert.deepEqual(readRecap(admin), readRecap(owner));
  assert.equal(readRecap(peer), undefined);
  assert.equal(weeklyScoreFor(club, owner.id, weekId(date)).completed, 1);
});

test("Editing a legacy recap retains its earliest known save time and respects the default shift time", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T01:29:59.999Z") });
  const { club, owner, identity } = fixture();
  const updatedAt = "2026-11-30T01:00:00.000Z";
  const shift: Shift = {
    id: "legacy-recap", date: "2026-11-30", period: "am",
    assignments: [{ memberId: owner.id, result: "unverified", recap: { text: "Bản cũ", updatedAt } }],
  };
  club.schedules = [{ month: "2026-11", shifts: [shift], published: true }];
  const draft = { month: "2026-11", shiftId: shift.id, expected: updatedAt, text: "Bản sửa" };
  assert.throws(() => applyAction(club, identity(owner), "saveDutyRecap", draft), /24 giờ/);
  t.mock.timers.tick(1);
  applyAction(club, identity(owner), "saveDutyRecap", draft);
  assert.deepEqual(shift.assignments[0].recap, {
    text: "Bản sửa", submittedAt: updatedAt, updatedAt: "2026-11-30T01:30:00.000Z",
  });
});

test("A recap keeps its photos on text edits, accepts deliberate removals and rejects foreign photo IDs", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-14T01:30:00Z") });
  const { club, owner, peer, identity } = fixture();
  const month = "2026-12";
  const shift: Shift = { id: "2026-12-14-ca1", date: "2026-12-14", period: "am", slot: 1, startTime: "08:00",
    assignments: [{ memberId: owner.id, result: "unverified" }] };
  club.schedules = [{ month, published: true, shifts: [shift] }];
  const action = "saveDutyRecap";
  const draft = { month, shiftId: shift.id, text: "Đã bàn giao", expected: null };
  const pending = new Set<string>();
  const stored = new Map<string, ArrayBuffer>();
  const bucket = { put: async (key: string, bytes: ArrayBuffer) => { stored.set(key, bytes); } } as unknown as R2Bucket;
  const multipart = () => {
    const form = new FormData();
    form.set("command", JSON.stringify({ action, data: draft }));
    form.append("file", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=", "base64")],
      { type: "image/png" }), "recap.png");
    return new Request("https://local.test/api/workspace", { method: "POST", body: form });
  };
  await assert.rejects(loadWorkspaceAction(multipart(), club, peer, bucket, pending), /người được phân công/);
  assert.equal(pending.size, 0);
  const upload = await loadWorkspaceAction(multipart(), club, owner, bucket, pending);
  applyAction(club, identity(owner), upload.action, upload.data);
  const saved = shift.assignments[0].recap!;
  assert.equal(saved.text, draft.text);
  assert.equal(saved.images?.[0].name, "recap.png");
  assert.deepEqual(dutyRecapImageKeys(club), new Set(stored.keys()));
  const forged = new Request("https://local.test/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, data: { ...draft, recapImages: saved.images } }) });
  assert.equal((await loadWorkspaceAction(forged, club, owner, bucket, pending)).data.recapImages, undefined);
  const edited = { ...draft, expected: saved.updatedAt, text: "Đã bàn giao tài liệu" };
  assert.throws(() => applyAction(club, identity(owner), action, { ...edited, keepImageIds: [crypto.randomUUID()] }), /Ảnh recap vừa thay đổi/);
  applyAction(club, identity(owner), action, edited);
  assert.deepEqual(shift.assignments[0].recap?.images, saved.images);
  assert.throws(() => applyAction(club, identity(owner), action, { ...edited, keepImageIds: [] }), /Recap vừa thay đổi/);
  applyAction(club, identity(owner), action, {
    ...edited, expected: shift.assignments[0].recap?.updatedAt, keepImageIds: [],
  });
  assert.equal(shift.assignments[0].recap?.images, undefined);
  assert.equal(shift.assignments[0].recap?.submittedAt, saved.submittedAt);
  assert.equal(dutyRecapImageKeys(club).size, 0);
});

test("BĐH can update a published or draft shift location without modifying the assignment", async () => {
  const { club, admin, owner, peer, identity } = fixture();
  const date = addDays(today(), -2);
  const month = date.slice(0, 7);
  const shift: Shift = {
    id: "duty-place", date, period: "am", assignments: [{ memberId: owner.id, result: "completed" }],
  };
  club.schedules = [{ month, shifts: [shift], published: true }];
  const location = "Nhà văn hóa · Tầng 2";
  const draft = { month, shiftId: shift.id, expectedLocation: "", location: " " + location + " " };
  assert.equal(dutyLocationLabel(shift), "Chưa cập nhật địa điểm");
  assert.throws(() => applyAction(club, identity(owner), "setDutyLocation", draft), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyLocation", { ...draft, location: "Nơi\ntrực" }), /một dòng/);
  applyAction(club, identity(admin), "setDutyLocation", draft);
  applyAction(club, identity(admin), "setDutyLocation", draft);
  assert.equal(shift.location, location);
  assert.deepEqual(shift.assignments, [{ memberId: owner.id, result: "completed" }]);
  const findNotice = (member: Member) => workspaceNotificationsFor(club, member.id)
    .filter(notice => notice.kind === "duty" && notice.shiftId === shift.id);
  const [notice] = findNotice(owner);
  assert.equal(findNotice(owner).length, 1);
  assert.equal(notice?.kind === "duty" && notice.dutyChange, "updated");
  assert.equal(notice?.kind === "duty" && notice.location, location);
  assert.equal(findNotice(peer).length, 0);
  assert.equal(workspaceView(club, identity(owner), 0).club.schedules[0].shifts[0].location, location);
  assert.throws(() => applyAction(club, identity(admin), "setDutyLocation", { ...draft, location: "Phòng khác" }), /vừa thay đổi/);
  const { default: Excel } = await import("exceljs");
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load((await makeReport(club, month)).buffer);
  const details = workbook.getWorksheet("Chi tiết trực")!;
  const column = details.getRow(3).values as unknown[];
  assert.equal(details.getRow(4).getCell(column.indexOf("Địa điểm trực")).value, location);

  const draftSchedule = makeSchedule(club, month);
  const draftShift = draftSchedule.shifts[0];
  club.schedules = [draftSchedule];
  applyAction(club, identity(admin), "setDutyLocation", {
    ...draft, shiftId: draftShift.id,
  });
  assert.equal(makeSchedule(club, month).shifts.find(item => item.id === draftShift.id)?.location, location);
  applyAction(club, identity(admin), "setDutyLocation", { ...draft, shiftId: draftShift.id, location: "", expectedLocation: location });
  assert.equal(draftShift.location, undefined);
});

test("Events are ordered by end date and end time, with untimed events last on their day", () => {
  const event = (id: string, endDate: string, endTime?: string) =>
    ({ id, name: id, startDate: "2026-11-01", endDate, endTime }) as ClubEvent;
  assert.deepEqual([
    event("unset", "2026-11-30"), event("late", "2026-12-01", "09:00"),
    event("evening", "2026-11-30", "19:00"), event("morning", "2026-11-30", "08:00"),
  ].sort(compareEventEnd).map(item => item.id), ["morning", "evening", "unset", "late"]);
});

test("Duty locations carry across weeks until the next saved default and keep individual overrides", () => {
  const { club, admin, owner, identity } = fixture();
  const week = "2026-11-30";
  const date = "2026-12-01";
  const assignment = { memberId: owner.id, result: "completed" } as const;
  const first: Shift = { id: "november-am", date: week, period: "am", assignments: [assignment] };
  const morning: Shift = { id: "december-am", date, period: "am", assignments: [assignment] };
  const afternoon: Shift = { id: "december-pm", date, period: "pm", assignments: [assignment], location: "Phòng cũ" };
  const later: Shift = { id: "next-week", date: "2026-12-07", period: "pm", assignments: [] };
  const setWeek = (location: string, expectedLocation = "") => applyAction(
    club, identity(admin), "setDutyWeekLocation", { week, location, expectedLocation },
  );
  const setDay = (location: string, expectedLocation = "") => applyAction(
    club, identity(admin), "setDutyDayLocation", { date, location, expectedLocation },
  );

  // A BĐH can plan these locations even before assigning shifts.
  setWeek("  Nhà B  ");
  setDay("Phòng 204");
  club.schedules = [
    { month: "2026-11", shifts: [first], published: true },
    { month: "2026-12", shifts: [morning, afternoon, later], published: true },
  ];
  assert.deepEqual([first, morning, afternoon, later].map(shift => dutyLocationFor(club, shift)),
    ["Nhà B", "Phòng 204", "Phòng cũ", "Nhà B"]);
  assert.equal(dutyLocationLabel(later, club), "Nhà B");
  const nextWeek = { week: later.date, expectedLocation: "" };
  applyAction(club, identity(admin), "setDutyWeekLocation", { ...nextWeek, location: "Nhà B" });
  assert.equal(club.dutyLocations?.[later.date], undefined);
  const memberClub = workspaceView(club, identity(owner), 0).club;
  const publishedMorning = memberClub.schedules[1].shifts[0];
  assert.equal(dutyLocationFor(memberClub, publishedMorning), "Phòng 204");
  applyAction(club, identity(admin), "setDutyLocation", {
    month: "2026-12", shiftId: afternoon.id, location: "", expectedLocation: "Phòng cũ",
  });
  assert.equal(dutyLocationFor(club, afternoon), dutyLocationFor(club, morning));
  setWeek("Nhà C", "Nhà B");
  assert.equal(dutyLocationFor(club, morning), "Phòng 204");
  assert.equal(dutyLocationFor(club, first), "Nhà C");
  assert.equal(dutyLocationFor(club, later), "Nhà C");
  applyAction(club, identity(admin), "setDutyWeekLocation", { ...nextWeek, location: "Nhà D" });
  assert.equal(dutyLocationFor(club, later), "Nhà D");
  assert.equal(dutyLocationFor(club, { date: "2026-12-14" }), "Nhà D");
  assert.equal(dutyLocationFor(club, first), "Nhà C");
  applyAction(club, identity(admin), "setDutyWeekLocation", { ...nextWeek, expectedLocation: "Nhà D", location: "" });
  assert.equal(dutyLocationFor(club, later), "Nhà C");
  setDay("", "Phòng 204");
  assert.equal(dutyLocationFor(club, morning), "Nhà C");
  setWeek("", "Nhà C");
  assert.equal(club.dutyLocations, undefined);
  assert.deepEqual(morning.assignments, [assignment]);
});

test("Week and day location updates require BĐH, valid dates, and the current value", () => {
  const { club, admin, owner, identity } = fixture();
  const week = "2026-11-30";
  const date = "2026-12-01";
  const weekData = { week, location: "Nhà A", expectedLocation: "" };
  const dayData = { date, location: "Phòng 204", expectedLocation: "" };
  assert.throws(() => applyAction(club, identity(owner), "setDutyWeekLocation", { ...weekData, role: "admin" }), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(owner), "setDutyDayLocation", dayData), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyWeekLocation", { ...weekData, week: date }), /tuần trực hợp lệ/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyDayLocation", { ...dayData, date: "2026-11-31" }), /ngày trực hợp lệ/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyDayLocation", { ...dayData, location: "Nhà A\nNhà B" }), /một dòng/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyWeekLocation", { ...weekData, location: "A".repeat(161) }), /160 ký tự/);
  assert.equal(club.dutyLocations, undefined);
  applyAction(club, identity(admin), "setDutyWeekLocation", weekData);
  applyAction(club, identity(admin), "setDutyDayLocation", dayData);
  const logCount = club.logs.length;
  applyAction(club, identity(admin), "setDutyWeekLocation", weekData);
  applyAction(club, identity(admin), "setDutyDayLocation", dayData);
  assert.equal(club.logs.length, logCount);
  assert.throws(() => applyAction(club, identity(admin), "setDutyWeekLocation", { ...weekData, location: "Nhà B" }), /vừa thay đổi/);
  assert.throws(() => applyAction(club, identity(admin), "setDutyDayLocation", { ...dayData, location: "" }), /vừa thay đổi/);
  applyAction(club, identity(admin), "setDutyWeekLocation", { ...weekData, location: "", expectedLocation: "Nhà A" });
  assert.deepEqual(club.dutyLocations, { [week]: { days: { [date]: "Phòng 204" } } });
});

test("Members see resolved places on both published and draft shifts", () => {
  const { club, admin, owner, identity } = fixture();
  const week = "2026-11-30";
  club.dutyLocations = { [week]: { default: "Phòng CLB 101", days: { "2026-12-02": "Địa điểm nháp" } } };
  club.schedules = [
    { month: "2026-11", published: true, shifts: [{ id: "published", date: week, period: "am", assignments: [] },
      { id: "specific", date: week, period: "pm", location: "Nhà CLB", assignments: [] }] },
    { month: "2026-12", published: false, shifts: [{ id: "draft", date: "2026-12-02", period: "pm", assignments: [] }] },
  ];
  const member = workspaceView(club, identity(owner), 0).club;
  assert.equal(member.dutyLocations, undefined);
  assert.deepEqual(member.schedules[0].shifts.map(shift => shift.location), ["Phòng CLB 101", "Nhà CLB"]);
  assert.equal(member.schedules[1].shifts[0].location, "Địa điểm nháp");
  const adminView = workspaceView(club, identity(admin), 0).club;
  assert.equal(adminView.schedules[0].shifts[1].location, "Nhà CLB");
  applyAction(club, identity(admin), "setDutyLocation", {
    month: "2026-11", shiftId: "specific", location: "", expectedLocation: adminView.schedules[0].shifts[1].location,
  });
  assert.equal(dutyLocationFor(club, club.schedules[0].shifts[1]), "Phòng CLB 101");
});

test("Duty location updates notify assigned members only when the published location changes and Excel uses the same location", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T08:00:00+07:00") });
  const { club, admin, owner, peer, identity } = fixture();
  const week = "2026-11-30";
  const tuesday = "2026-12-01";
  club.schedules = [
    { month: "2026-11", published: true, shifts: [
      { id: "monday", date: week, period: "am", assignments: [{ memberId: owner.id, result: "completed" }] },
    ] },
    { month: "2026-12", published: true, shifts: [
      { id: "tuesday-am", date: tuesday, period: "am", assignments: [{ memberId: owner.id, result: "completed" }] },
      { id: "tuesday-pm", date: tuesday, period: "pm", location: "Tòa C", assignments: [{ memberId: peer.id, result: "unverified" }] },
      { id: "draft", date: "2026-12-02", period: "am", draft: true, assignments: [{ memberId: peer.id, result: "unverified" }] },
      { id: "cancelled", date: "2026-12-03", period: "am", cancelled: true, assignments: [{ memberId: peer.id, result: "cancelled" }] },
      { id: "outside", date: "2026-12-07", period: "am", assignments: [{ memberId: owner.id, result: "unverified" }] },
    ] },
  ];
  const save = (action: string, data: Record<string, string>) => applyAction(club, identity(admin), action, data);
  const notices = (count: number) => (club.activityNotices ?? []).slice(0, count)
    .filter(notice => notice.kind === "duty")
    .sort((a, b) => a.shiftId.localeCompare(b.shiftId))
    .map(notice => [notice.memberId, notice.shiftId, notice.dutyChange, notice.hours?.location]);
  const weekDraft = { week, location: "Nhà A", expectedLocation: "" };
  save("setDutyWeekLocation", weekDraft);
  save("setDutyWeekLocation", weekDraft);
  assert.equal(club.activityNotices?.length, 3);
  assert.deepEqual(notices(3), [[owner.id, "monday", "updated", "Nhà A"], [owner.id, "outside", "updated", "Nhà A"],
    [owner.id, "tuesday-am", "updated", "Nhà A"]]);
  const dayDraft = { date: tuesday, location: "Phòng B", expectedLocation: "" };
  save("setDutyDayLocation", dayDraft);
  save("setDutyDayLocation", dayDraft);
  assert.equal(club.activityNotices?.length, 4);
  assert.deepEqual(notices(1), [[owner.id, "tuesday-am", "updated", "Phòng B"]]);
  save("setDutyWeekLocation", { ...weekDraft, location: "Nhà D", expectedLocation: "Nhà A" });
  assert.deepEqual(notices(2), [[owner.id, "monday", "updated", "Nhà D"], [owner.id, "outside", "updated", "Nhà D"]]);
  save("setDutyDayLocation", { ...dayDraft, location: "", expectedLocation: "Phòng B" });
  assert.deepEqual(notices(1), [[owner.id, "tuesday-am", "updated", "Nhà D"]]);
  assert.equal(club.activityNotices?.length, 7);
  assert.deepEqual(workspaceNotificationsFor(club, peer.id), []);

  const legacyId = "historical-duty-location";
  club.activityNotices!.push({ id: legacyId, kind: "duty", memberId: owner.id, month: "2026-12",
    shiftId: "tuesday-am", dutyChange: "assigned", createdAt: 0 });
  const legacy = workspaceNotificationsFor(club, owner.id).find(notice => notice.id === legacyId);
  assert.equal(legacy?.kind === "duty" && legacy.location, "Nhà D");

  const { default: Excel } = await import("exceljs");
  const reportLocations = async (date: string) => {
    const workbook = new Excel.Workbook();
    await workbook.xlsx.load((await makeReport(club, date.slice(0, 7))).buffer);
    const details = workbook.getWorksheet("Chi tiết trực")!;
    const headers = details.getRow(3).values as unknown[];
    const values: unknown[] = [];
    details.eachRow((row, n) => {
      if (n > 3 && row.getCell(1).text === dateLabel(date, true)) values.push(row.getCell(headers.indexOf("Địa điểm trực")).value);
    });
    return values;
  };
  assert.deepEqual(await reportLocations(week), ["Nhà D"]);
  assert.deepEqual(await reportLocations(tuesday), ["Nhà D", "Tòa C"]);
});

test("Weekly Excel arranges dates across months and exports assigned members and recap text", async () => {
  const { club, owner } = fixture();
  const week = "2026-12-28";
  owner.studentId = "00123456";
  club.schedules = [
    { month: "2026-12", published: true, shifts: [
      { id: "mon1", date: week, period: "am", slot: 1, startTime: "08:00", endTime: "09:45", assignments: [
        { memberId: owner.id, result: "completed", recap: { text: "Đã bàn giao tài liệu.", updatedAt: "2026-12-28T02:30:00Z" } },
      ] },
    ] },
    { month: "2027-01", published: false, shifts: [
      { id: "fri1", date: "2027-01-01", period: "am", slot: 1, startTime: "08:30", endTime: "10:00", assignments: [] },
      { id: "outside", date: "2027-01-04", period: "am", slot: 1, assignments: [] },
    ] },
  ];
  const { default: Excel } = await import("exceljs");
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(await makeDutyWeekReport(club, week));
  const calendar = workbook.getWorksheet("Lịch trực")!;
  assert.equal(calendar.getCell("A2").value, "Thứ Hai");
  assert.equal(calendar.getCell("E2").value, "Thứ Sáu");
  assert.equal(calendar.getCell("A3").value, "28-12");
  assert.equal(calendar.getCell("E3").value, "01-01");
  assert.equal(calendar.getCell("A4").value, `${owner.name}\n08:00–09:45`);
  assert.equal(calendar.getCell("E4").value, "Chưa phân công\n08:30–10:00");

  const details = workbook.getWorksheet("Dữ liệu kíp trực")!;
  const headers = details.getRow(1).values as string[];
  const cell = (row: number, header: string) => details.getRow(row).getCell(headers.indexOf(header)).value;
  assert.equal(details.rowCount, 3);
  assert.equal(cell(2, "MSSV"), "00123456");
  assert.equal(cell(2, "Họ tên"), owner.name);
  assert.equal(cell(2, "Recap"), "Đã bàn giao tài liệu.");
  assert.equal(cell(2, "Trạng thái kíp"), "Đã công bố");
  assert.equal(cell(3, "Ngày"), "01/01/2027");
  assert.equal(cell(3, "Trạng thái kíp"), "Bản nháp");
  assert.equal(calendar.getImages().length + details.getImages().length, 0);
});
