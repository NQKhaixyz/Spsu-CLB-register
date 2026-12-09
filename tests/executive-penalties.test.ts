import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { applyAction } from "../lib/actions";
import { eventLateRounds, eventMemberResultVersion, memberEventRegistrations } from "../lib/activity";
import { createClub, newEntry, rulesFor, scoreFor, scorePenaltyMultiplier, syncWeeks, weekId, weeklyScoreFor, type DutyResult, type Member } from "../lib/club";
import { makeReport } from "../lib/excel";
import { captureScoreItems, scoreItemNotices } from "../lib/score-notice-details";
import { semesterScores } from "../lib/semester-scores";

function rosterMember(id: string, fields: Partial<Member> = {}): Member {
  return {
    id, userId: id, name: id, studentId: id, role: "member", active: true,
    joined: "2026-10-01", availability: [], extraDuties: false, ...fields,
  };
}

test("Fixed duty penalties and executive adjustments agree across a split week", () => {
  const club = createClub("admin");
  const members = [rosterMember("executive", { committees: ["cs", "cm"] }), rosterMember("regular"),
    rosterMember("admin", { role: "admin", committee: "cs" })];
  club.members = members;
  club.rules = [
    { month: "2026-11", A: 0.5, B: 1, C: 0.5, D: 0.25, E: 0.25 },
    { month: "2026-12", A: 0.75, B: 1.25, C: 0.75, D: 0.5, E: 0.25 },
  ];
  const shift = (date: string, result: DutyResult, late?: boolean) => ({
    id: date + "-am", date, period: "am" as const,
    assignments: members.map(member => ({ memberId: member.id, result, late })),
  });
  club.schedules = [
    { month: "2026-11", published: true, shifts: [shift("2026-11-30", "unexcused")] },
    { month: "2026-12", published: true, shifts: [
      shift("2026-12-01", "unexcused"), shift("2026-12-02", "completed", true), shift("2026-12-03", "excused", true),
    ] },
  ];
  const meeting = (meetingDate: string, absent: boolean) => ({
    id: weekId(meetingDate), meetingDate, time: "18:00", location: "Phòng họp",
    closed: true, cancelled: false,
    entries: members.map(member => ({ ...newEntry(member.id), absent, passed: !absent })),
  });
  club.weeks = [meeting("2026-11-25", true), meeting("2026-12-03", true), meeting("2026-12-09", false)];
  club.pointDeductions = ["2026-11-30", "2026-12-01"].flatMap(date => members.map(member => ({
    id: `${date}-${member.id}`, memberId: member.id, week: weekId(date), date,
    points: 0.4, reason: "Vi phạm nội quy", createdAt: date + "T07:00:00+07:00", createdBy: "admin",
  })));
  club.pointDeductions.push({
    ...club.pointDeductions[3], id: "cancelled", cancelledAt: "2026-12-02T07:00:00+07:00", cancelReason: "Nhập nhầm",
  });
  club.monthlyCreditUses = [{ month: "2026-12", memberId: "executive", units: 1 }];
  assert.equal(scoreFor(club, "executive", "2026-11").points, -1.9);
  assert.equal(scoreFor(club, "regular", "2026-11").points, -1.9);

  const weekly = weeklyScoreFor(club, "executive", "2026-11-30");
  assert.deepEqual(weekly.attendancePoints, { completed: 0.75, dutyMissed: -2, meetingMissed: -1.5, lateCount: -0.5, passed: 0 });
  assert.equal(weekly.dutyMissed, 2);
  assert.equal(weekly.lateCount, 1);
  assert.equal(weekly.activityPoints.deduction, -1.2);
  assert.equal(weekly.activityCounts.deduction, 1.2);
  assert.equal(weekly.points, -4.45);
  assert.equal(weeklyScoreFor(club, "regular", "2026-11-30").points, -3.3);

  const monthly = scoreFor(club, "executive", "2026-12");
  assert.equal(monthly.attendancePoints.passed, 0.25);
  assert.equal(monthly.activityPoints.deduction, -0.8);
  assert.equal(monthly.attendancePointsSpent, 0.05);
  assert.equal(monthly.points, -2.85);
  assert.equal(scoreFor(club, "admin", "2026-12").points, 0);
  assert.equal(rulesFor(club, "2026-12").B, 1);
});

test("Swapping the Điều hành committee preserves prior penalties and notifies the actual deducted points", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-07T16:59:59Z") });
  const club = createClub("admin");
  const admin = rosterMember("admin", { role: "admin" });
  const target = rosterMember("executive", { committee: "cs" });
  const identity = { userId: admin.id, email: "", displayName: admin.name };
  club.members = [admin, target];
  syncWeeks(club);
  const before = captureScoreItems(club, target.id);
  applyAction(club, identity, "deductPoints", {
    id: "exec-20261207", memberId: target.id, week: "2026-12-07", date: "2026-12-07",
    points: 0.25, reason: "Vi phạm nội quy",
  });
  const initial = scoreItemNotices(before, captureScoreItems(club, target.id));
  assert.equal(initial[0].change, -0.5);
  assert.equal(initial[0].changes?.[0]?.change, -0.5);
  assert.equal(weeklyScoreFor(club, target.id, "2026-12-07").points, -0.5);

  t.mock.timers.setTime(Date.parse("2026-12-07T17:00:00Z"));
  applyAction(club, identity, "member", { memberId: target.id, committees: ["tt"] });
  assert.equal(scorePenaltyMultiplier(target, "2026-12-07"), 2);
  assert.equal(scorePenaltyMultiplier(target, "2026-12-08"), 1);
  assert.equal(weeklyScoreFor(club, target.id, "2026-12-07").points, -0.5);
  applyAction(club, identity, "deductPoints", {
    id: "exec-20261208", memberId: target.id, week: "2026-12-07", date: "2026-12-08",
    points: 0.25, reason: "Vi phạm nội quy",
  });
  assert.equal(weeklyScoreFor(club, target.id, "2026-12-07").points, -0.75);

  t.mock.timers.setTime(Date.parse("2026-12-10T17:00:00Z"));
  applyAction(club, identity, "member", { memberId: target.id, committees: ["tt", "cs"] });
  assert.equal(scorePenaltyMultiplier(target, "2026-12-08"), 1);
  assert.equal(scorePenaltyMultiplier(target, "2026-12-11"), 2);
  assert.equal(scoreFor(club, target.id, "2026-12").points, -0.75);
});

test("One-click event lateness and recorded event absences use the saved Điều hành penalty multiplier", t => {
  const date = "2026-12-09";
  t.mock.timers.enable({ apis: ["Date"], now: new Date(date + "T18:00:00+07:00") });
  const club = createClub("admin");
  const identity = (id: string) => ({ userId: id, email: "", displayName: id });
  const executive = rosterMember("executive", { committee: "cs" });
  const regular = rosterMember("regular");
  club.members = [rosterMember("admin", { role: "admin" }), executive, regular];
  const admin = identity("admin");
  for (const scoringMode of ["single", "perRound"] as const) {
    const eventId = "attendance-" + scoringMode;
    applyAction(club, admin, "createEvent", { id: eventId, name: "Điểm danh", startDate: date, endDate: date, points: .25, scoringMode });
    const event = club.events!.find(event => event.id === eventId)!;
    for (const member of [executive, regular]) {
      applyAction(club, identity(member.id), "registerEvent", { eventId });
      const rows = memberEventRegistrations(club, eventId, member.id);
      const details = scoringMode === "single" ? { late: true } : { absenceRounds: 2 };
      applyAction(club, admin, "setEventAttendanceDetails", { id: rows[0].id, ...details,
        previousResult: eventMemberResultVersion(event, rows) });
      if (scoringMode === "single") assert.equal(eventLateRounds(rows[0]), 1);
    }
  }
  const score = (member: Member) => scoreFor(club, member.id, "2026-12");
  assert.equal(score(executive).activityPoints.event, .25);
  assert.equal(score(executive).attendancePoints.lateCount, -1);
  assert.equal(score(executive).activityPoints.deduction, -4);
  assert.equal(score(regular).attendancePoints.lateCount, -.5);
  assert.equal(score(regular).activityPoints.deduction, -2);

  const rule = { ...rulesFor(club, "2026-12"), month: "2026-12", executivePenaltyMultiplier: 1.5 };
  applyAction(club, admin, "settings", { rule });
  assert.equal(score(executive).attendancePoints.lateCount, -.75);
  assert.equal(score(executive).activityPoints.deduction, -3);
  assert.equal(score(regular).attendancePoints.lateCount, -.5);
  assert.equal(score(regular).activityPoints.deduction, -2);
});

test("A saved Điều hành penalty multiplier applies by month across score reports and respects locked weeks", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T05:00:00Z") });
  const club = createClub("admin");
  const admin = { userId: "admin", email: "", displayName: "BĐH" };
  const target = { userId: "executive", email: "", displayName: "Điều hành QA" };
  const regular = rosterMember("regular");
  const executive = rosterMember(target.userId, { committee: "cs" });
  club.members = [rosterMember(admin.userId, { role: "admin" }), executive, regular];
  const rates = { A: 0.5, B: 1, C: 0.5, D: 0.25, E: 0.25 };
  club.rules = [{ ...rates, month: "2026-11" }, { ...rates, month: "2027-01" }];
  const shift = (date: string, period: "am" | "pm", result: DutyResult, late = false) => ({
    id: `${date}-${period}`, date, period,
    assignments: [executive, regular].map(member => ({ memberId: member.id, result, late })),
  });
  club.schedules = [
    { month: "2026-11", published: true, shifts: [shift("2026-11-30", "am", "unexcused")] },
    { month: "2026-12", published: true, shifts: [
      shift("2026-12-01", "am", "unexcused"), shift("2026-12-01", "pm", "completed", true),
    ] },
  ];
  const week = "2026-11-30";
  club.weeks = [{
    id: week, meetingDate: "2026-12-01", location: "Phòng QA", time: "08:00", closed: true, cancelled: false,
    entries: [executive, regular].map(member => ({ ...newEntry(member.id), absent: true })),
  }];
  const rule = { ...rates, month: "2026-12", executivePenaltyMultiplier: 1.5 };
  assert.equal(rulesFor(club, "2026-12").executivePenaltyMultiplier, 2);
  assert.throws(() => applyAction(club, target, "settings", { rule }), /Chỉ BĐH/);
  for (const invalid of [-1, Infinity, 100001, "1.5", null]) {
    assert.throws(() => applyAction(club, admin, "settings", {
      rule: { ...rule, executivePenaltyMultiplier: invalid },
    }), /Hệ số trừ điểm ban Điều hành/);
  }
  applyAction(club, admin, "settings", { rule });
  applyAction(club, admin, "settings", { rule: { ...rates, month: "2026-12" } });
  assert.equal(rulesFor(club, "2027-01").executivePenaltyMultiplier, 1.5);
  const before = captureScoreItems(club, executive.id);
  applyAction(club, admin, "deductPoints", {
    id: "configured-exec-penalty", memberId: executive.id, week, date: "2026-12-01",
    points: 0.25, reason: "Vi phạm nội quy",
  });
  assert.equal(scoreItemNotices(before, captureScoreItems(club, executive.id))[0].change, -0.375);
  const december = scoreFor(club, executive.id, "2026-12");
  assert.deepEqual(december.attendancePoints, { completed: 0.5, dutyMissed: -1, meetingMissed: -0.75, lateCount: -0.25, passed: 0 });
  assert.equal(december.points, -1.875);
  assert.equal(scoreFor(club, regular.id, "2026-12").points, -1.25);
  assert.equal(weeklyScoreFor(club, executive.id, week).points, -2.875);
  assert.equal(semesterScores(club, "2026-11", "2026-12").rows.find(row => row.memberId === executive.id)?.points, -2.875);

  const report = new ExcelJS.Workbook();
  await report.xlsx.load((await makeReport(club, "2026-12")).buffer);
  const ruleSheet = report.getWorksheet("Quy tắc điểm")!;
  assert.equal(ruleSheet.getCell(ruleSheet.getColumn(1).values.indexOf("Điều hành"), 2).value, 1.5);
  const meetingSheet = report.getWorksheet("Chi tiết họp")!;
  const meetingRow = meetingSheet.getColumn(3).values.indexOf(executive.studentId);
  assert.equal(meetingSheet.getCell(meetingRow, 13).value, 0.75);
  assert.equal(report.getWorksheet("Chi tiết hoạt động")!.getCell("H4").value, -0.375);

  t.mock.timers.setTime(Date.parse("2026-12-20T17:00:00Z"));
  assert.throws(() => applyAction(club, admin, "settings", {
    rule: { ...rule, executivePenaltyMultiplier: 1 },
  }), /tuần đã hết hạn 14 ngày/);
  applyAction(club, admin, "settings", { rule: { ...rule, month: "2027-01", executivePenaltyMultiplier: 1 } });
  assert.equal(rulesFor(club, "2027-01").executivePenaltyMultiplier, 1);
  assert.equal(scoreFor(club, executive.id, "2026-12").points, -1.875);
});
