import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { applyAction } from "../lib/actions";
import { availabilityForDuty, personKey } from "../lib/availability";
import { createClub, createDutyShiftSlots, isShiftPublished, isUpcomingShift, newEntry, removeInactiveDutyAssignments, reportMembers, scoreFor, type Member, type Shift } from "../lib/club";
import { dutyRecapOpen, evidenceSubmissionOpen } from "../lib/duty-evidence";
import { applyHistoricalDutyMorningStartCorrection, dutyWeekTimesFor, initializeDutyTimeInheritance } from "../lib/duty-times";
import { makeReport } from "../lib/excel";
import { canDeleteMember, eraseMemberData, scrubWeekArchive } from "../lib/member-deletion";
import { workspaceView } from "../lib/workspace-view";

const owner = { userId: "owner", displayName: "Điều hành", email: "" };
const viewer = { userId: "viewer", displayName: "Người thử nghiệm", email: "" };
const applier = { userId: "someone-else", displayName: "Thành viên khác", email: "" };

function fixture() {
  const club = createClub(owner.userId);
  club.rules[0].A = 0.75;
  club.members = [owner, viewer, applier].map((user, index): Member => ({
    id: "profile-" + index, userId: user.userId, name: user.displayName, studentId: "QA000" + index,
    role: index ? "member" : "admin", active: true, joined: "2026-12-08", availability: [], extraDuties: false,
  }));
  const shift = (date: string): Shift => ({
    id: date + "-am", date, period: "am", capacity: 1, assignments: [{ memberId: club.members[0].id, result: "unverified" }],
  });
  club.schedules = [
    { month: "2026-11", published: false, shifts: [shift("2026-11-27"), shift("2026-11-30")] },
    { month: "2026-12", published: false, shifts: [shift("2026-12-01"), shift("2026-12-07")] },
  ];
  club.weeks = [{ id: "2026-11-30", meetingDate: "", time: "", location: "", cancelled: false, closed: false, entries: [] }];
  return club;
}

test("Publishing or withdrawing a selected duty week includes both months and preserves other weeks and points", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T07:00:00Z") });
  const club = fixture();
  const scope = { week: "2026-11-30" };
  const [admin, member] = club.members;
  const [nov, dec] = club.schedules;
  assert.throws(() => applyAction(club, owner, "publish", { month: nov.month }), /tuần cần công bố/);
  assert.throws(() => applyAction(club, viewer, "publish", scope), /BĐH/);
  applyAction(club, owner, "publish", scope);
  assert.deepEqual(nov.shifts.map(shift => isShiftPublished(nov, shift)), [false, true]);
  assert.deepEqual(dec.shifts.map(shift => isShiftPublished(dec, shift)), [true, false]);
  applyAction(club, owner, "publish", { week: "2026-12-07" });
  const shift = dec.shifts[0];
  applyAction(club, owner, "addDutyMember", { month: dec.month, shiftId: shift.id, memberId: member.id });
  assert.throws(() => applyAction(club, owner, "addDutyMember", { month: dec.month, shiftId: shift.id, memberId: member.id }), /đã có/);
  const update = { month: dec.month, shiftId: shift.id, position: 0, assignmentMemberId: member.id, result: "completed" };
  assert.throws(() => applyAction(club, owner, "shift", { ...update, assignmentMemberId: admin.id }), /vừa thay đổi/);
  applyAction(club, owner, "shift", update);
  const points = scoreFor(club, member.id, dec.month).points;
  assert.ok(points > 0);
  applyAction(club, owner, "withdrawDutyWeek", scope);
  assert.deepEqual(nov.shifts.map(shift => isShiftPublished(nov, shift)), [false, false]);
  assert.deepEqual(dec.shifts.map(shift => isShiftPublished(dec, shift)), [false, true]);
  const view = workspaceView(club, viewer, 1);
  const draftDates = view.club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => !isShiftPublished(schedule, shift)).map(shift => shift.date));
  assert.deepEqual(draftDates, ["2026-11-27", "2026-11-30", "2026-12-01"]);
  assert.equal(view.weeklyScores.find(score => score.memberId === member.id && score.week === scope.week)?.points, points);
  assert.equal(view.personalMonthlyScores?.[dec.month].points, points);
  assert.ok(reportMembers(club, nov.month).every(item => item.id !== member.id));
  applyAction(club, owner, "publish", scope);
  assert.equal(scoreFor(club, member.id, dec.month).completed, 1);
  assert.equal(scoreFor(club, member.id, dec.month).points, points);
});

test("Duty result edits lock on the same Vietnamese cutoff across both months in a split week", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T16:59:59Z") });
  const club = fixture();
  const week = "2026-11-30";
  const [, member, other] = club.members;
  member.joined = other.joined = "2026-11-01";
  const shifts = [
    { month: "2026-11", shiftId: "2026-11-30-am" },
    { month: "2026-12", shiftId: "2026-12-01-am" },
  ];
  const update = { position: 0, assignmentMemberId: member.id };
  applyAction(club, owner, "publish", { week });
  for (const target of shifts) {
    applyAction(club, owner, "addDutyMember", { ...target, memberId: member.id });
    applyAction(club, owner, "shift", { ...target, ...update, result: "completed" });
    assert.ok(scoreFor(club, member.id, target.month).points > 0);
  }
  applyAction(club, owner, "cancelShift", shifts[0]);
  applyAction(club, owner, "restoreShift", shifts[0]);

  t.mock.timers.tick(1_000);
  const totals = shifts.map(({ month }) => scoreFor(club, member.id, month).points);
  for (const target of shifts) {
    for (const change of [{ result: "unexcused" }, { late: true }, { replacementId: other.id }]) {
      assert.throws(() => applyAction(club, owner, "shift", { ...target, ...update, ...change }), /hết hạn chỉnh kết quả trực/);
    }
    assert.throws(() => applyAction(club, owner, "addDutyMember", { ...target, memberId: other.id }), /hết hạn chỉnh kết quả trực/);
    assert.throws(() => applyAction(club, owner, "cancelShift", target), /hết hạn chỉnh kết quả trực/);
    assert.throws(() => applyAction(club, owner, "restoreShift", target), /hết hạn chỉnh kết quả trực/);
    applyAction(club, owner, "shift", { ...target, ...update, note: "Ghi chú báo cáo" });
  }
  applyAction(club, owner, "withdrawDutyWeek", { week });
  applyAction(club, owner, "publish", { week });
  assert.deepEqual(shifts.map(({ month }) => scoreFor(club, member.id, month).points), totals);

  const legacyDraft: Shift = {
    id: "2026-12-05-pm", date: "2026-12-05", period: "pm", draft: true,
    assignments: [{ memberId: member.id, result: "completed" }],
  };
  club.schedules[1].shifts.push(legacyDraft);
  assert.throws(() => applyAction(club, owner, "publish", { week }), /hết hạn chỉnh kết quả trực/);
  assert.equal(isShiftPublished(club.schedules[1], legacyDraft), false);
  assert.deepEqual(shifts.map(({ month }) => scoreFor(club, member.id, month).points), totals);
});

test("Duty week and day hours synchronize existing shifts, notices, proof timing and Excel", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T02:15:00Z") });
  const club = fixture();
  const [, member] = club.members;
  member.joined = "2026-11-01";
  member.availability = ["1-am", "2-am"];
  const [nov, dec] = club.schedules;
  nov.published = dec.published = true;
  const [unrelated, monday] = nov.shifts;
  const [tuesday] = dec.shifts;
  monday.startTime = "08:30";
  monday.endTime = "11:30";
  monday.assignments = [{ memberId: member.id, result: "completed",
    recap: { text: "Biên bản trước khi đổi giờ", updatedAt: new Date().toISOString() } }];
  tuesday.assignments = [{ memberId: member.id, result: "unverified" }];
  const week = "2026-11-30";
  const times = { amStart: "09:30", amEnd: "12:00", pmStart: "14:30", pmEnd: "17:30" };
  const weeklySave = { week, times, expectedTimes: null };
  assert.throws(() => applyAction(club, viewer, "setDutyWeekTimes", weeklySave), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, owner, "setDutyWeekTimes", { ...weeklySave, times: { ...times, amEnd: "16:00" } }), /không được trùng/);
  assert.throws(() => applyAction(club, owner, "setDutyWeekTimes", { ...weeklySave, week: "2026-10-26" }), /hết hạn chỉnh giờ trực/);
  assert.ok(evidenceSubmissionOpen(monday));
  applyAction(club, owner, "setDutyWeekTimes", weeklySave);
  assert.equal(monday.startTime, "09:30");
  assert.equal(tuesday.endTime, "12:00");
  assert.equal(unrelated.startTime, undefined);
  assert.equal(monday.assignments[0].result, "completed");
  assert.equal(monday.assignments[0].recap?.text, "Biên bản trước khi đổi giờ");
  assert.equal(evidenceSubmissionOpen(monday), false);
  assert.equal(dutyRecapOpen(monday), false);
  assert.ok(isUpcomingShift(monday));

  const override = { ...times, amStart: "09:00", amEnd: "11:15" };
  applyAction(club, owner, "setDutyDayTimes", { date: monday.date, times: override, expectedTimes: null });
  assert.equal(monday.startTime, "09:00");
  assert.equal(tuesday.startTime, "09:30");
  assert.ok(evidenceSubmissionOpen(monday));
  assert.ok(dutyRecapOpen(monday));
  assert.equal(isUpcomingShift(monday), false);
  assert.throws(() => applyAction(club, owner, "setDutyDayTimes", { date: monday.date, times, expectedTimes: null }), /vừa thay đổi/);
  const notice = club.activityNotices?.find(item => item.kind === "duty" && item.dutyChange === "updated");
  assert.ok(notice?.kind === "duty");
  assert.equal(notice.hours?.startTime, "09:00");

  const projected = workspaceView(club, viewer, 1).club;
  assert.equal(projected.schedules[0].shifts.find(shift => shift.id === monday.id)?.endTime, "11:15");
  const { buffer } = await makeReport(workspaceView(club, owner, 1).club, "2026-11");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const detail = workbook.getWorksheet("Chi tiết trực")!;
  assert.equal(detail.getCell("H4").value, "09:00–11:15");

  applyAction(club, owner, "setDutyDayTimes", { date: monday.date, times: null, expectedTimes: override });
  assert.equal(monday.startTime, "09:30");
  applyAction(club, owner, "setDutyWeekTimes", { week, times: null, expectedTimes: times });
  assert.equal(monday.startTime, "08:30");
  assert.equal(tuesday.startTime, undefined);
  assert.equal(monday.originalTimes, undefined);
  assert.equal(club.dutyTimes, undefined);
});

test("Legacy shifts inherit weekly duty hours and numbered shifts split the inherited hours", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T02:15:00Z") });
  const club = fixture();
  club.days = [1];
  const [nov, dec] = club.schedules;
  nov.published = dec.published = true;
  const [, member] = club.members;
  member.joined = "2026-11-01";
  const future = dec.shifts[1];
  const anotherFuture: Shift = { id: "2026-12-21-am", date: "2026-12-21", period: "am", assignments: [] };
  dec.shifts.push(anotherFuture);
  future.assignments = [{ memberId: member.id, result: "unverified" }];
  const week = "2026-11-30";
  const defaultHours = { amStart: "08:00", amEnd: "11:30", pmStart: "14:00", pmEnd: "17:30" };
  const next = { ...defaultHours, amStart: "09:00" };
  const daily = { ...defaultHours, amStart: "10:00" };
  applyAction(club, owner, "setDutyWeekTimes", { week, times: defaultHours, expectedTimes: null });
  assert.deepEqual(dutyWeekTimesFor(club, "2026-12-07"), { week, times: defaultHours });
  assert.equal(future.startTime, "08:00");
  const notice = club.activityNotices?.find(item => item.kind === "duty" && item.shiftId === future.id);
  assert.ok(notice?.kind === "duty");
  assert.equal(notice.hours?.startTime, "08:00");

  applyAction(club, owner, "setDutyWeekTimes", { week: "2026-12-14", times: next, expectedTimes: null });
  assert.equal(anotherFuture.startTime, "09:00");
  applyAction(club, owner, "setDutyDayTimes", { date: future.date, times: daily, expectedTimes: null });
  assert.equal(future.startTime, "10:00");
  const amended = { ...defaultHours, amStart: "08:15" };
  applyAction(club, owner, "setDutyWeekTimes", { week, times: amended, expectedTimes: defaultHours });
  assert.equal(future.startTime, "10:00");
  assert.equal(anotherFuture.startTime, "09:00");
  const firstNumberedShift = createDutyShiftSlots(club, "2027-01", 2)[0];
  assert.equal(firstNumberedShift.slot, 1);
  assert.equal(firstNumberedShift.startTime, "09:00");
  assert.equal(firstNumberedShift.endTime, "10:15");

  applyAction(club, owner, "setDutyWeekTimes", { week: "2026-12-14", times: null, expectedTimes: next });
  assert.equal(anotherFuture.startTime, "08:15");
  applyAction(club, owner, "setDutyDayTimes", { date: future.date, times: null, expectedTimes: daily });
  assert.equal(future.startTime, "08:15");
});

test("Existing weekly hours propagate on first upgrade without rewriting earlier unconfigured weeks", () => {
  const club = fixture();
  const [nov, dec] = club.schedules;
  const hours = { amStart: "09:00", amEnd: "11:30", pmStart: "14:00", pmEnd: "17:30" };
  club.dutyTimes = { "2026-11-16": { default: hours } };
  assert.equal(initializeDutyTimeInheritance(club, "2026-11-30"), true);
  assert.equal(nov.shifts[0].startTime, undefined);
  assert.equal(nov.shifts[1].startTime, "09:00");
  assert.equal(dec.shifts[1].startTime, "09:00");
  assert.equal(dutyWeekTimesFor(club, "2026-11-23"), undefined);
  assert.equal(initializeDutyTimeInheritance(club, "2026-11-30"), false);
});

test("The historical 08:00 correction preserves end times and late flags and does not replay over later edits", () => {
  const club = fixture();
  const [nov] = club.schedules;
  const earlier = nov.shifts[0];
  earlier.startTime = "08:30";
  earlier.endTime = "11:45";
  earlier.originalTimes = { startTime: "08:35", endTime: "11:45" };
  earlier.assignments[0].late = true;
  earlier.assignments[0].result = "completed";
  const assignments = structuredClone(earlier.assignments);
  const extraShifts = [
    { id: "earlier-pm", date: "2026-11-27", period: "pm", startTime: "14:00", endTime: "17:00", assignments: [] },
    { id: "legacy-no-end", date: "2026-11-26", period: "am", assignments: [] },
    { id: "legacy-invalid-end", date: "2026-11-28", period: "am", startTime: "07:00", endTime: "07:55", assignments: [] },
  ] satisfies Shift[];
  nov.shifts.push(...extraShifts);
  const common = { amStart: "08:30", amEnd: "11:45", pmStart: "14:00", pmEnd: "17:30" };
  const daily = { ...common, amStart: "08:25" };
  club.dutyTimes = { "2026-11-23": { default: common, days: { [earlier.date]: daily } } };
  assert.deepEqual(applyHistoricalDutyMorningStartCorrection(club), {
    changed: true, shiftCount: 2, skippedShiftIds: ["legacy-invalid-end"],
  });
  assert.equal(earlier.startTime, "08:00");
  assert.equal(earlier.endTime, "11:45");
  assert.equal(earlier.originalTimes.startTime, "08:00");
  assert.deepEqual(club.dutyTimes["2026-11-23"].default, { ...common, amStart: "08:00" });
  assert.deepEqual(club.dutyTimes["2026-11-23"].days![earlier.date], { ...daily, amStart: "08:00" });
  assert.deepEqual(dutyWeekTimesFor(club, "2026-12-07")?.times, common);
  assert.deepEqual(earlier.assignments, assignments);
  assert.equal(nov.shifts[1].startTime, undefined, "The week starting 30 November belongs outside the correction");
  assert.equal(nov.shifts.find(shift => shift.id === "earlier-pm")?.startTime, "14:00");
  assert.equal(nov.shifts.find(shift => shift.id === "legacy-no-end")?.startTime, "08:00");
  assert.equal(nov.shifts.find(shift => shift.id === "legacy-no-end")?.endTime, undefined);
  assert.equal(nov.shifts.find(shift => shift.id === "legacy-invalid-end")?.startTime, "07:00");
  earlier.startTime = "08:10";
  assert.equal(applyHistoricalDutyMorningStartCorrection(club).changed, false);
  assert.equal(earlier.startTime, "08:10");
});

test("New shifts use configured hours and evaluate detailed availability against the new window", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T02:15:00Z") });
  const club = fixture();
  const [, member] = club.members;
  member.joined = "2026-11-01";
  club.days = [1];
  club.availabilityDataset = {
    filename: "Lịch giờ.xlsx", importedAt: new Date().toISOString(), importedBy: owner.displayName,
    memberLinks: { [personKey(member.name)]: member.id },
    rows: [{ sourceRow: 2, name: member.name, day: "Thứ 2", period: "10:00–11:00", weeks: "15", note: "" }],
    settings: { startDate: "2026-11-30", anchorDate: "2026-11-30", anchorWeek: 14,
      amStart: "08:30", amEnd: "11:30", pmStart: "14:00", pmEnd: "17:30", allowedLateMinutes: 30, ignoreSourceNotes: true },
  };
  const date = "2026-12-07";
  const before = createDutyShiftSlots(club, "2026-12", 2).find(shift => shift.date === date && shift.period === "am")!;
  assert.equal(availabilityForDuty(club, member, date, "am", before).available, false);
  const times = { amStart: "09:45", amEnd: "11:00", pmStart: "14:30", pmEnd: "17:30" };
  applyAction(club, owner, "setDutyWeekTimes", { week: date, times, expectedTimes: null });
  const created = createDutyShiftSlots(club, "2026-12", 2).find(shift => shift.date === date && shift.period === "am")!;
  assert.equal(created.startTime, "09:45");
  assert.equal(availabilityForDuty(club, member, date, "am", created).lateMinutes, 15);
  assert.equal(availabilityForDuty(club, member, date, "am", { ...created, startTime: "09:29" }).available, false);
});

test("Replanning a full ca keeps a manual assignment even without compatible availability", () => {
  const club = fixture();
  const [admin, member, other] = club.members;
  admin.joined = member.joined = other.joined = "2026-11-01";
  admin.availability = other.availability = ["1-am"];
  const [schedule] = club.schedules;
  const shift = schedule.shifts[1];
  applyAction(club, owner, "addDutyMember", { month: schedule.month, shiftId: shift.id, memberId: member.id });
  assert.equal(shift.assignments.length, 2);
  applyAction(club, owner, "schedule", { week: "2026-11-30", peoplePerShift: 2 });
  assert.equal(shift.assignments.filter(a => a.memberId === member.id && a.manual).length, 1);
  assert.equal(shift.assignments.length, 2);
});

test("Pausing a member clears upcoming duties and cancelled shift snapshots while keeping recorded results", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-14T10:00:00+07:00") });
  const club = fixture();
  const [, member, other] = club.members;
  member.availability = other.availability = ["1-pm", "2-am", "3-am"];
  const pending = { memberId: member.id, result: "unverified" as const, manual: true };
  const before: Shift = { id: "started", date: "2026-12-14", period: "am", startTime: "08:00", assignments: [{ ...pending }] };
  const today: Shift = { id: "afternoon", date: "2026-12-14", period: "pm", startTime: "14:00", assignments: [{ ...pending }] };
  const draft: Shift = { id: "draft", date: "2026-12-15", period: "am", draft: true, assignments: [{ ...pending }] };
  const cancelled: Shift = { id: "cancelled", date: "2026-12-16", period: "am", cancelled: true,
    assignments: [{ ...pending, result: "cancelled" }], cancellationSnapshot: [{ ...pending }] };
  const recorded: Shift = { id: "recorded", date: "2026-12-17", period: "am", assignments: [{ ...pending, result: "completed" }] };
  club.schedules = [{ month: "2026-12", published: true, shifts: [before, today, draft, cancelled, recorded] }];
  applyAction(club, owner, "member", { memberId: member.id, active: false });
  assert.equal(before.assignments[0].memberId, member.id);
  assert.equal(recorded.assignments[0].result, "completed");
  for (const shift of [today, draft, cancelled]) assert.deepEqual(shift.assignments, []);
  assert.deepEqual(cancelled.cancellationSnapshot, []);
  assert.equal(removeInactiveDutyAssignments(club), false);
  assert.throws(() => applyAction(club, owner, "addDutyMember", { month: "2026-12", shiftId: today.id, memberId: member.id }), /đang hoạt động/);
  applyAction(club, owner, "schedule", { week: "2026-12-14", peoplePerShift: 1 });
  assert.deepEqual(draft.assignments.map(item => item.memberId), [other.id]);
  applyAction(club, owner, "restoreShift", { month: "2026-12", shiftId: cancelled.id });
  assert.deepEqual(cancelled.assignments, []);
});

test("Meeting and duty views exclude legacy admin entries without changing regular role holders or history", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-12T12:00:00+07:00") });
  const club = fixture();
  const [admin, member] = club.members;
  const [schedule] = club.schedules;
  const [shift] = schedule.shifts;
  const [week] = club.weeks;
  member.position = "captain";
  member.committee = "cs";
  week.entries = [newEntry(admin.id), newEntry(member.id)];
  week.cancelled = true;
  schedule.published = true;
  shift.assignments.push({ memberId: member.id, originalId: admin.id, result: "unverified" });
  const view = workspaceView(club, owner, 1);
  assert.deepEqual(view.club.weeks[0].entries.map(row => row.memberId), [member.id]);
  assert.equal(view.club.schedules[0].shifts[0].assignments.length, 1);
  assert.equal(view.club.schedules[0].shifts[0].assignments[0].originalId, undefined);
  assert.equal(club.weeks[0].entries.length, 2);
  assert.equal(club.schedules[0].shifts[0].assignments.length, 2);
  assert.throws(() => applyAction(club, owner, "register", { status: "attending" }), /tài khoản thành viên/);
  assert.throws(() => applyAction(club, owner, "entry", { week: week.id, memberId: admin.id, status: "attending" }), /tài khoản thành viên/);
  assert.throws(() => applyAction(club, owner, "addDutyMember", { month: schedule.month, shiftId: shift.id, memberId: admin.id }), /thành viên/);
  applyAction(club, owner, "close", { week: week.id });
  assert.equal(week.entries[0].status, "unregistered");
  assert.equal(week.entries[1].status, "absent");
  const closed = workspaceView(club, owner, 2).club.weeks[0];
  assert.deepEqual(closed.closingSnapshot?.after.map(row => row.memberId), [member.id]);
});

test("The order changed by BĐH is used for members, and a stale neighbor cannot move the wrong link", () => {
  const club = fixture();
  for (const title of ["Một", "Hai", "Ba"]) {
    applyAction(club, owner, "saveSharedLink", { title, url: "https://example.org" });
  }
  const [top, next] = club.links!;
  const move = { id: top.id, offset: 1, neighborId: next.id };
  assert.throws(() => applyAction(club, viewer, "moveSharedLink", move), /BĐH/);
  applyAction(club, owner, "moveSharedLink", move);
  assert.deepEqual(workspaceView(club, viewer, 1).club.links?.map(link => link.title), ["Hai", "Ba", "Một"]);
  assert.throws(() => applyAction(club, owner, "moveSharedLink", move), /vừa thay đổi/);
});

test("Member deletion scrubs current and archived participation, preserves other members, and removes photo references", () => {
  const club = fixture();
  const [admin, removed, other] = club.members;
  assert.equal(canDeleteMember(club, removed, other), false);
  assert.equal(canDeleteMember(club, admin, admin), false);
  assert.equal(canDeleteMember(club, admin, removed), true);
  const week = club.weeks[0];
  week.entries = [newEntry(removed.id), newEntry(other.id)];
  week.closingSnapshot = { before: structuredClone(week.entries), after: structuredClone(week.entries) };
  const shift = club.schedules[0].shifts[1];
  shift.assignments = [{ memberId: removed.id, result: "completed" }, { memberId: other.id, originalId: removed.id, result: "completed" }];
  shift.cancellationSnapshot = structuredClone(shift.assignments);
  const photo = crypto.randomUUID();
  club.activityRegistrations = [{
    id: "test-registration", memberId: removed.id, kind: "event", eventId: "test-event", date: week.id, week: week.id,
    status: "confirmed", quantity: 1, note: "", submittedAt: "", evidence: { id: photo, submittedAt: 1234 },
  }];
  club.availabilityDataset = {
    filename: "QA.xlsx", importedAt: "", importedBy: admin.name,
    rows: [removed, other].map((member, index) => ({ sourceRow: index, name: member.name, day: "Thứ hai", period: "Sáng", weeks: "", note: "" })),
    memberLinks: { [personKey(removed.name)]: removed.id, [personKey(other.name)]: other.id },
  };
  club.logs = [
    { at: "", actor: admin.name, text: `Cập nhật thành viên ${removed.name}` },
    { at: "", actor: other.name, text: "Ghi nhận ca trực", actorId: other.id },
  ];
  club.demoArchive = {
    archivedAt: "", members: [structuredClone(removed)], weeks: structuredClone([week]), schedules: structuredClone(club.schedules),
  };
  const archive = { active: { weeks: structuredClone([week]) }, shifts: [structuredClone(shift)], registrations: structuredClone(club.activityRegistrations) };
  const photos = eraseMemberData(club, admin, removed);
  scrubWeekArchive(archive, removed.id, photos);
  assert.deepEqual([...photos], [photo]);
  assert.doesNotMatch(JSON.stringify({ club, archive }), /profile-1|Người thử nghiệm/);
  assert.deepEqual(week.entries.map(entry => entry.memberId), [other.id]);
  assert.deepEqual(shift.assignments.map(assignment => assignment.memberId), [other.id]);
  assert.equal(club.availabilityDataset.rows[0].name, other.name);
  assert.ok(club.logs.some(log => log.actorId === other.id));
});
