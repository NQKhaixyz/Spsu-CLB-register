import assert from "node:assert/strict";
import test from "node:test";
import { applyAction } from "../lib/actions";
import { compareEventEnd, type ClubEvent } from "../lib/activity";
import { addDays, createClub, dutyLocationLabel, makeSchedule, scoreFor, today, weeklyScoreFor, weekId, type Member, type Shift } from "../lib/club";
import { makeReport } from "../lib/excel";
import { previewMonthlyScoreImport } from "../lib/monthly-score-import";
import { semesterScores } from "../lib/semester-scores";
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

test("Month reconciliation is exact, atomic, idempotent, and absent from weekly scores", () => {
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
});

test("Recap can be saved by a past shift's owner, is visible only to the owner and BĐH, and rejects stale edits", () => {
  const { club, admin, owner, peer, identity } = fixture();
  const date = addDays(today(), -9);
  const month = date.slice(0, 7);
  const shift: Shift = {
    id: "past-assignment", date, period: "am", assignments: [
      { memberId: owner.id, result: "completed" }, { memberId: peer.id, result: "completed" },
    ],
  };
  club.schedules = [{ month, shifts: [shift], published: true }];
  const draft = { month, shiftId: shift.id, text: "  Hỗ trợ tra cứu\nBàn giao hồ sơ  ", expected: null };
  assert.throws(() => applyAction(club, identity(admin), "saveDutyRecap", draft), /người được phân công/);
  applyAction(club, identity(owner), "saveDutyRecap", draft);
  assert.throws(() => applyAction(club, identity(owner), "saveDutyRecap", { ...draft, text: "Bản khác" }), /vừa thay đổi/);
  const readRecap = (member: Member) => workspaceView(club, identity(member), 0).club.schedules
    .flatMap(schedule => schedule.shifts).find(row => row.id === shift.id)?.assignments.find(row => row.memberId === owner.id)?.recap?.text;
  assert.equal(readRecap(owner), "Hỗ trợ tra cứu\nBàn giao hồ sơ");
  assert.equal(readRecap(admin), readRecap(owner));
  assert.equal(readRecap(peer), undefined);
  assert.equal(weeklyScoreFor(club, owner.id, weekId(date)).completed, 1);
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
