import assert from "node:assert/strict";
import test from "node:test";
import { applyAction } from "../lib/actions";
import { createClub, newEntry, rulesFor, scoreFor, scorePenaltyMultiplier, syncWeeks, weekId, weeklyScoreFor, type DutyResult, type Member } from "../lib/club";
import { captureScoreItems, scoreItemNotices } from "../lib/score-notice-details";

function rosterMember(id: string, fields: Partial<Member> = {}): Member {
  return {
    id, userId: id, name: id, studentId: id, role: "member", active: true,
    joined: "2026-10-01", availability: [], extraDuties: false, ...fields,
  };
}

test("Điều hành penalties double per attendance or deduction date from December, including a split week", () => {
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
  assert.deepEqual(weekly.attendancePoints, { completed: 0.75, dutyMissed: -3.5, meetingMissed: -1.5, lateCount: -1, passed: 0 });
  assert.equal(weekly.dutyMissed, 2);
  assert.equal(weekly.lateCount, 1);
  assert.equal(weekly.activityPoints.deduction, -1.2);
  assert.equal(weekly.activityCounts.deduction, 1.2);
  assert.equal(weekly.points, -6.45);
  assert.equal(weeklyScoreFor(club, "regular", "2026-11-30").points, -3.55);

  const monthly = scoreFor(club, "executive", "2026-12");
  assert.equal(monthly.attendancePoints.passed, 0.25);
  assert.equal(monthly.activityPoints.deduction, -0.85);
  assert.equal(monthly.points, -4.85);
  assert.equal(scoreFor(club, "admin", "2026-12").points, 0);
  assert.equal(rulesFor(club, "2026-12").B, 1.25);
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
