import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, type Identity } from "../lib/actions";
import { personKey } from "../lib/availability";
import { addDays, createClub, createDutyShiftSlots, shiftCapacity, weeklyScoreFor, type Club, type Shift } from "../lib/club";
import { clearRequestedDutyDraft, dutyDraftResetPreview, resetDutyDraft } from "../lib/duty-draft-clearance";
import { dutyRecapOpen, evidenceSubmissionOpen } from "../lib/duty-evidence";
import { completedDutyCounts, dutySwapCandidates, monthlyDutyCount, settleDutySwapRequests } from "../lib/duty-registration";
import { dutyAutofillAt, dutyRegistrationWeek, dutySignupOpensAt, dutyStaffingOptions, openDutySignupWeeks, prepareDutySignupWeek, settleDutySchedule } from "../lib/duty-scheduling";
import { settleMissedDutySubmissions } from "../lib/duty-submissions";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";

const owner = { userId: "qa-duty-owner", email: "", displayName: "Ban điều hành" };
const week = "2026-12-14";
const beforeDeadline = Date.parse("2026-12-10T18:00:00+07:00");

function fixture() {
  const club = createClub(owner.userId);
  club.days = [1, 2, 3, 4, 5];
  applyAction(club, owner, "profile", { studentId: "DUTY_OWNER", name: owner.displayName });
  const members = ["alfa", "beta", "gamma"].map((id): Identity & { memberId: string } => {
    const userId = "qa-duty-" + id;
    applyAction(club, owner, "member", { studentId: `QA_${id}`, name: `QA ${id}` });
    const member = club.members.find(row => row.studentId === `QA_${id}`)!;
    Object.assign(member, { userId, joined: "2026-11-01", availability: club.days.flatMap(day => [`${day}-am`, `${day}-pm`]) });
    return { userId, memberId: member.id, displayName: member.name, email: "" };
  });
  const claim = (actor: Identity, shift: Shift) => applyAction(club, actor, "claimDutyShift", { shiftId: shift.id });
  return { club, members, claim };
}

function shiftAt(club: Club, id: string) {
  const shift = club.schedules.flatMap(schedule => schedule.shifts).find(row => row.id === id);
  assert.ok(shift, id);
  return shift;
}

test("A member reserves one numbered seat before publication and the whole week remains locked after publication", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta], claim } = fixture();
  const legacy: Shift = { id: "2026-12-11-am", date: "2026-12-11", period: "am", assignments: [], capacity: 2 };
  club.schedules.push({ month: "2026-12", published: true, shifts: [legacy] });
  assert.equal(settleDutySchedule(club, beforeDeadline), true);
  const monday = club.schedules[0].shifts.filter(shift => shift.date === week);
  assert.deepEqual(monday.map(s => [s.startTime, s.endTime, shiftCapacity(s)]), [
    ["08:00", "09:45", 1], ["09:45", "11:30", 1], ["14:00", "15:45", 1], ["15:45", "17:30", 1],
  ]);
  assert.equal(shiftCapacity(legacy), 2);
  assert.ok(workspaceView(club, alfa, 1).club.schedules.some(s => s.shifts.some(shift => shift.id === monday[0].id)));
  claim(alfa, monday[0]);
  claim(alfa, monday[0]);
  assert.equal(monday[0].assignments.length, 1);
  assert.throws(() => claim(beta, monday[0]), /đã có người/);
  applyAction(club, beta, "releaseDutyShift", { shiftId: monday[0].id, memberId: alfa.memberId });
  assert.equal(monday[0].assignments[0].memberId, alfa.memberId);
  applyAction(club, alfa, "releaseDutyShift", { shiftId: monday[0].id });
  assert.deepEqual(monday[0].assignments, []);
  claim(beta, monday[0]);
  applyAction(club, owner, "publish", { week });
  assert.throws(() => applyAction(club, beta, "releaseDutyShift", { shiftId: monday[0].id }), /đã công bố/);
  assert.throws(() => claim(alfa, monday[1]), /đã công bố/);
  assert.equal(settleDutySchedule(club, dutyAutofillAt(week)), true);
  assert.deepEqual(monday[1].assignments, []);
  applyAction(club, owner, "withdrawDutyWeek", { week });
  assert.throws(() => claim(alfa, monday[1]), /đã công bố/);
  assert.ok(shiftAt(workspaceView(club, alfa, 2).club, monday[1].id).draft);
});

test("Assigned members are visible in the draft before registration opens, with private evidence still hidden", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma] } = fixture();
  const future = "2027-01-04";
  prepareDutySignupWeek(club, future);
  const target = shiftAt(club, future + "-ca1");
  target.assignments = [
    { memberId: alfa.memberId, result: "unverified", manual: true, note: "Ghi chú của BĐH" },
    { memberId: beta.memberId, result: "unverified", selfRegistered: true,
      recap: { text: "Recap riêng", updatedAt: future } },
  ];
  for (const viewer of [alfa, gamma]) {
    const view = workspaceView(club, viewer, 1).club;
    const shift = shiftAt(view, target.id);
    assert.ok(shift.draft);
    assert.deepEqual(shift.assignments.map(assignment => assignment.memberId), [alfa.memberId, beta.memberId]);
    assert.equal(shift.assignments[1].selfRegistered, true);
    assert.equal(shift.assignments[1].recap, undefined);
    assert.equal(openDutySignupWeeks(view, Date.now()).includes(future), false);
  }
  assert.equal(shiftAt(workspaceView(club, gamma, 1).club, target.id).assignments[0].note, undefined);
  const guest = workspaceView(club, { userId: "unregistered", displayName: "Guest", email: "" }, 1);
  assert.equal(guest.club.schedules.length, 0);
});

test("Completed counts include only verified duties from the selected month", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta] } = fixture();
  prepareDutySignupWeek(club, week);
  const first = shiftAt(club, week + "-ca1");
  const second = shiftAt(club, week + "-ca2");
  const third = shiftAt(club, week + "-ca3");
  applyAction(club, owner, "publish", { week });
  first.assignments = [{ memberId: alfa.memberId, result: "completed" }, { memberId: beta.memberId, result: "unverified" }];
  second.assignments = [{ memberId: alfa.memberId, result: "completed" }, { memberId: beta.memberId, result: "unexcused" }];
  third.assignments = [{ memberId: beta.memberId, result: "completed" }];
  third.cancelled = true;
  prepareDutySignupWeek(club, "2026-12-21");
  shiftAt(club, "2026-12-21-ca1").assignments = [{ memberId: beta.memberId, result: "completed" }];
  prepareDutySignupWeek(club, "2027-01-04");
  shiftAt(club, "2027-01-04-ca1").assignments = [{ memberId: beta.memberId, result: "completed" }];
  applyAction(club, owner, "publish", { week: "2027-01-04" });
  assert.deepEqual([...completedDutyCounts(club, "2026-12")], [[alfa.memberId, 2]]);
  assert.deepEqual([...completedDutyCounts(club, "2027-01")], [[beta.memberId, 1]]);
});

test("BĐH can open a future kíp for multiple signups ahead of its week without opening neighboring kíp", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const futureWeek = "2027-01-04";
  const date = "2027-01-06";
  const setting = { date, slot: 2, capacity: 2, mode: "signup", expectedStaffing: null };
  assert.equal(club.schedules.length, 0);
  assert.ok(dutyStaffingOptions(club, futureWeek, new Date()).some(shift => shift.date === date && shift.slot === 2));
  assert.throws(() => applyAction(club, alfa, "setDutyStaffing", setting), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, owner, "setDutyStaffing", { ...setting, capacity: 2.5 }), /số nguyên/);
  assert.equal(club.schedules.length, 0);
  applyAction(club, owner, "setDutyStaffing", setting);
  const chosen = shiftAt(club, `${date}-ca2`);
  const neighbor = shiftAt(club, `${date}-ca1`);
  assert.deepEqual(chosen.staffing, { capacity: 2, mode: "signup" });
  assert.equal(shiftCapacity(neighbor), 1);
  const memberView = workspaceView(club, alfa, 1).club;
  assert.ok(openDutySignupWeeks(memberView, Date.now()).includes(futureWeek));
  assert.equal(shiftCapacity(shiftAt(memberView, chosen.id)), 2);
  assert.throws(() => claim(alfa, neighbor), /chưa mở đăng ký/);

  club.members.find(member => member.id === beta.memberId)!.availability = [];
  claim(alfa, chosen);
  claim(beta, chosen);
  assert.throws(() => claim(gamma, chosen), /hết chỗ/);
  assert.throws(() => applyAction(club, owner, "setDutyStaffing", { ...setting, capacity: 3 }), /vừa thay đổi/);
  assert.throws(() => applyAction(club, owner, "setDutyStaffing", { ...setting, capacity: 1, expectedStaffing: chosen.staffing }), /đã có 2 người/);
  assert.deepEqual(chosen.assignments.map(a => a.memberId), [alfa.memberId, beta.memberId]);
  applyAction(club, owner, "publish", { week: futureWeek });
  assert.throws(() => applyAction(club, beta, "releaseDutyShift", { shiftId: chosen.id }), /đã công bố/);
  assert.throws(() => applyAction(club, owner, "setDutyStaffing", { ...setting, expectedStaffing: chosen.staffing }), /bản nháp/);
});

test("Per-kíp autofill keeps signups, fills only that kíp, and the weekly planner respects both staffing modes", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const gammaMember = club.members.find(member => member.id === gamma.memberId)!;
  const ordinaryAvailability = gammaMember.availability;
  gammaMember.availability = [];
  prepareDutySignupWeek(club, week);
  const selected = shiftAt(club, `${week}-ca1`);
  const signupOnly = shiftAt(club, `${week}-ca2`);
  const other = shiftAt(club, `${week}-ca3`);
  claim(alfa, selected);
  claim(alfa, signupOnly);
  const original = selected.assignments[0];
  applyAction(club, owner, "setDutyStaffing", { date: week, slot: 2, capacity: 3, mode: "signup", expectedStaffing: null });
  applyAction(club, owner, "setDutyStaffing", { date: week, slot: 1, capacity: 3, mode: "auto", expectedStaffing: null });
  assert.equal(shiftCapacity(selected), 3);
  assert.equal(selected.assignments[0], original);
  assert.equal(selected.assignments[0].selfRegistered, true);
  assert.deepEqual(selected.assignments.map(a => a.memberId), [alfa.memberId, beta.memberId]);
  assert.equal(other.assignments.length, 0);
  assert.equal(shiftCapacity(other), 1);
  assert.throws(() => claim(gamma, selected), /hệ thống xếp lịch/);

  gammaMember.availability = ordinaryAvailability;
  applyAction(club, owner, "schedule", { week });
  assert.equal(selected.assignments.length, 3);
  assert.equal(selected.assignments[0], original);
  assert.equal(signupOnly.assignments.length, 1);
  assert.equal(other.assignments.length, 1);
  claim(gamma, signupOnly);
  assert.equal(signupOnly.assignments.length, 2);
});

test("The deadline opens a new draft, and manual planning fills empty seats without a monthly cap", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  club.members.find(member => member.id === gamma.memberId)!.availability = [];
  prepareDutySignupWeek(club, week);
  const selected = shiftAt(club, week + "-ca1");
  claim(alfa, selected);
  const deadline = dutyAutofillAt(week);
  assert.equal(dutySignupOpensAt(week), Date.parse("2026-12-03T19:00:00+07:00"));
  assert.equal(deadline, Date.parse("2026-12-10T19:00:00+07:00"));
  assert.equal(settleDutySchedule(club, deadline - 1), false);
  assert.equal(dutyRegistrationWeek(deadline - 1), week);
  assert.equal(monthlyDutyCount(club, beta.memberId, "2026-12"), 0);
  assert.equal(settleDutySchedule(club, deadline), true);
  assert.equal(dutyRegistrationWeek(deadline), "2026-12-21");
  assert.ok(shiftAt(club, "2026-12-21-ca1").draft);
  assert.ok(selected.assignments[0].selfRegistered);
  assert.equal(monthlyDutyCount(club, alfa.memberId, "2026-12"), 1);
  assert.equal(monthlyDutyCount(club, beta.memberId, "2026-12"), 0);
  const preassigned = shiftAt(club, week + "-ca2");
  preassigned.assignments.push({ memberId: beta.memberId, result: "unverified", note: "BĐH đã phân công" });
  const assignment = preassigned.assignments[0];
  t.mock.timers.setTime(deadline);
  assert.throws(() => applyAction(club, beta, "schedule", { week }), /BĐH/);
  applyAction(club, owner, "schedule", { week });
  assert.equal(preassigned.assignments[0], assignment);
  const alfaCount = monthlyDutyCount(club, alfa.memberId, "2026-12");
  const betaCount = monthlyDutyCount(club, beta.memberId, "2026-12");
  assert.equal(alfaCount + betaCount, 20);
  assert.ok(alfaCount > 8 && betaCount > 8);
  assert.equal(monthlyDutyCount(club, gamma.memberId, "2026-12"), 0);
  const vacant = shiftAt(club, "2026-12-21-ca1");
  assert.throws(() => claim(gamma, selected), /hết hạn/);
  assert.throws(() => applyAction(club, alfa, "releaseDutyShift", { shiftId: selected.id }), /hết hạn/);
  applyAction(club, owner, "addDutyMember", { month: "2026-12", shiftId: vacant.id, memberId: alfa.memberId });
  assert.equal(monthlyDutyCount(club, alfa.memberId, "2026-12"), alfaCount + 1);
  for (const viewer of [owner, beta]) {
    const draft = shiftAt(workspaceView(club, viewer, 2).club, selected.id);
    assert.ok(draft.draft);
    assert.equal(draft.assignments[0].memberId, alfa.memberId);
    assert.equal(draft.assignments[0].selfRegistered, true);
  }
  assert.equal(settleDutySchedule(club, deadline + 60_000), false);
  assert.equal(club.logs.filter(row => row.text.startsWith("Tự phân")).length, 0);
  prepareDutySignupWeek(club, "2026-12-28");
  const newMonth = shiftAt(club, "2027-01-01-ca1");
  const opening = dutySignupOpensAt("2026-12-28");
  t.mock.timers.setTime(opening - 1);
  assert.throws(() => claim(alfa, newMonth), /chưa mở đăng ký/);
  t.mock.timers.setTime(opening);
  claim(alfa, newMonth);
  assert.equal(monthlyDutyCount(club, alfa.memberId, "2027-01"), 1);
});

test("BĐH can pick or replace the assignee of a four-slot duty shift without availability", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta] } = fixture();
  club.members.filter(member => member.role === "member").forEach(member => { member.availability = []; });
  prepareDutySignupWeek(club, week);
  const shift = shiftAt(club, week + "-ca1");
  const target = { month: "2026-12", shiftId: shift.id };
  assert.throws(() => applyAction(club, alfa, "addDutyMember", { ...target, memberId: alfa.memberId }), /BĐH/);
  applyAction(club, owner, "addDutyMember", { ...target, memberId: alfa.memberId });
  assert.throws(() => applyAction(club, owner, "addDutyMember", { ...target, memberId: beta.memberId }), /đủ một người/);
  applyAction(club, owner, "shift", { ...target, position: 0, assignmentMemberId: alfa.memberId, replacementId: beta.memberId });
  assert.equal(shift.assignments.length, 1);
  assert.equal(shift.assignments[0].memberId, beta.memberId);
  assert.equal(shift.assignments[0].manual, true);
});

test("A published duty shift accepts supplemental assignments and direct confirmation of completed duty", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma] } = fixture();
  club.members.filter(member => member.role === "member").forEach(member => { member.availability = []; });
  prepareDutySignupWeek(club, week);
  const shift = shiftAt(club, week + "-ca1");
  const target = { month: "2026-12", shiftId: shift.id };
  applyAction(club, owner, "addDutyMember", { ...target, memberId: alfa.memberId, expectedPublished: false });
  const verified = { ...target, memberId: beta.memberId, result: "completed" };
  assert.throws(() => applyAction(club, owner, "addDutyMember", verified), /Công bố kíp/);
  applyAction(club, owner, "publish", { week });
  t.mock.timers.setTime(Date.parse(week + "T11:00:00+07:00"));
  assert.throws(() => applyAction(club, owner, "addDutyMember", { ...verified, expectedPublished: false }), /công bố vừa thay đổi/);
  assert.throws(() => applyAction(club, beta, "addDutyMember", verified), /BĐH/);

  const original = shift.assignments[0];
  const submittedAt = week + "T01:05:00.000Z";
  Object.assign(original, { result: "completed", firstEvidenceSubmittedAt: Date.parse(submittedAt),
    recap: { text: "Bàn giao", submittedAt, updatedAt: submittedAt } });
  applyAction(club, owner, "addDutyMember", { ...verified, expectedPublished: true });
  applyAction(club, owner, "addDutyMember", {
    ...target, memberId: gamma.memberId, result: "unverified", expectedPublished: true,
  });
  assert.throws(() => applyAction(club, owner, "addDutyMember", verified), /đã có trong kíp/);
  assert.equal(shiftCapacity(shift), 1);
  assert.equal(shift.assignments.length, 3);
  assert.equal(shift.assignments[0], original);
  assert.deepEqual(shift.assignments[1], {
    memberId: beta.memberId, manual: true, result: "completed", attendanceVerifiedByAdmin: true,
  });
  assert.equal(shift.assignments[2].result, "unverified");
  assert.equal(weeklyScoreFor(club, beta.memberId, week).completed, 1);

  const afterDeadline = Date.parse("2026-12-15T09:45:00+07:00");
  t.mock.timers.setTime(afterDeadline);
  settleMissedDutySubmissions(club, afterDeadline);
  assert.equal(shift.assignments[0].result, "completed");
  assert.equal(shift.assignments[1].result, "completed");
  assert.equal(shift.assignments[1].missedDutySubmissions, undefined);
  assert.equal(shift.assignments[2].result, "unexcused");
  applyAction(club, owner, "shift", { ...target, position: 1, assignmentMemberId: beta.memberId, result: "unverified" });
  assert.equal(shift.assignments[1].attendanceVerifiedByAdmin, undefined);
});

test("Only the requested member can accept a draft transfer before the shift starts", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const from = shiftAt(club, week + "-ca1"), other = shiftAt(club, week + "-ca2");
  claim(alfa, from);
  claim(beta, other);
  const data = { fromShiftId: from.id, toMemberId: beta.memberId };
  assert.ok(dutySwapCandidates(club, alfa.memberId, from.id)?.some(row => row.memberId === beta.memberId && !row.unavailableReason));
  applyAction(club, alfa, "requestDutySwap", data);
  applyAction(club, alfa, "requestDutySwap", data);
  const [request] = club.dutySwapRequests!;
  assert.equal(club.dutySwapRequests!.length, 1);
  assert.equal(workspaceView(club, gamma, 1).club.dutySwapRequests?.length, 0);
  assert.ok(workspaceNotificationsFor(club, beta.memberId).some(notice => notice.kind === "activity" && notice.title === "Yêu cầu trực thay"));
  const reply = { id: request.id, decision: "accepted" };
  assert.throws(() => applyAction(club, alfa, "resolveDutySwap", reply), /không có quyền/);
  assert.throws(() => applyAction(club, gamma, "resolveDutySwap", reply), /không có quyền/);
  applyAction(club, beta, "resolveDutySwap", reply);
  applyAction(club, beta, "resolveDutySwap", reply);
  assert.equal(request.status, "accepted");
  assert.deepEqual([from.assignments[0].memberId, other.assignments[0].memberId], [beta.memberId, beta.memberId]);
  assert.ok(from.draft && from.assignments[0].selfRegistered);
  assert.equal(monthlyDutyCount(club, alfa.memberId, "2026-12"), 0);
  assert.equal(monthlyDutyCount(club, beta.memberId, "2026-12"), 2);

  applyAction(club, beta, "requestDutySwap", { ...data, toMemberId: alfa.memberId });
  const next = club.dutySwapRequests![0];
  const firstShiftStarts = Date.parse(week + "T08:00:00+07:00");
  t.mock.timers.setTime(firstShiftStarts);
  assert.throws(() => applyAction(club, beta, "requestDutySwap", { ...data, toMemberId: alfa.memberId }), /chưa bắt đầu/);
  assert.throws(() => applyAction(club, alfa, "resolveDutySwap", { id: next.id, decision: "accepted" }), /chưa bắt đầu/);
  assert.equal(from.assignments[0].memberId, beta.memberId);
  assert.equal(settleDutySwapRequests(club, firstShiftStarts), true);
  assert.equal(next.status, "expired");
});

test("Publishing expires draft requests and old reciprocal requests cannot modify assignments", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const first = shiftAt(club, week + "-ca1"), second = shiftAt(club, week + "-ca2");
  claim(alfa, first);
  claim(beta, second);

  applyAction(club, alfa, "requestDutySwap", { fromShiftId: first.id, toMemberId: gamma.memberId });
  const draft = club.dutySwapRequests![0];
  applyAction(club, owner, "publish", { week });
  assert.equal(draft.status, "expired");
  assert.throws(() => applyAction(club, gamma, "resolveDutySwap", { id: draft.id, decision: "accepted" }), /hết hiệu lực/);

  const oldPair = { fromShiftId: first.id, toShiftId: second.id, fromMemberId: alfa.memberId, toMemberId: beta.memberId };
  club.dutySwapRequests!.push(
    { ...oldPair, id: "old-pending", status: "awaitingAdmin", published: true, createdAt: beforeDeadline },
    { ...oldPair, id: "old-accepted", status: "accepted", published: true, createdAt: beforeDeadline, resolvedAt: beforeDeadline },
  );
  assert.equal(settleDutySwapRequests(club, beforeDeadline), true);
  assert.deepEqual(club.dutySwapRequests!.map(request => request.status), ["expired", "expired", "accepted"]);
  assert.throws(() => applyAction(club, owner, "resolveDutySwap", { id: "old-pending", decision: "approved" }), /đã hết hiệu lực/);
  assert.throws(() => applyAction(club, alfa, "requestDutySwap", oldPair), /đổi người trực/);
  assert.ok(dutySwapCandidates(club, alfa.memberId, first.id)?.some(row => row.memberId === gamma.memberId && !row.unavailableReason));
  assert.deepEqual([first.assignments[0].memberId, second.assignments[0].memberId], [alfa.memberId, beta.memberId]);
});

test("A published shift can be transferred to members with or without other shifts after both approvals", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const nextWeek = addDays(week, 7);
  applyAction(club, owner, "setDutySignupOverride", { week: nextWeek, mode: "open" });
  const from = shiftAt(club, nextWeek + "-ca1");
  const other = shiftAt(club, addDays(nextWeek, 1) + "-ca2");
  claim(alfa, from);
  claim(beta, other);
  applyAction(club, owner, "publish", { week: nextWeek });
  assert.deepEqual(dutySwapCandidates(club, alfa.memberId, from.id)?.filter(row => !row.unavailableReason).map(row => row.memberId),
    [beta.memberId, gamma.memberId]);
  const propose = (sender: typeof alfa, recipient: typeof beta) => {
    applyAction(club, sender, "requestDutySwap", { fromShiftId: from.id, toMemberId: recipient.memberId });
    return club.dutySwapRequests![0];
  };
  const current = () => [from.assignments[0].memberId, other.assignments[0].memberId];
  const request = propose(alfa, gamma);
  assert.equal(request.published, true);
  const approve = { id: request.id, decision: "approved" };
  assert.throws(() => applyAction(club, owner, "resolveDutySwap", approve), /Người nhận cần đồng ý/);
  assert.throws(() => applyAction(club, alfa, "resolveDutySwap", approve), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, beta, "resolveDutySwap", { id: request.id, decision: "accepted" }), /không có quyền/);
  applyAction(club, gamma, "resolveDutySwap", { id: request.id, decision: "accepted" });
  applyAction(club, gamma, "resolveDutySwap", { id: request.id, decision: "accepted" });
  assert.equal(request.status, "awaitingAdmin");
  assert.deepEqual(current(), [alfa.memberId, beta.memberId]);
  assert.ok(workspaceNotificationsFor(club, club.members[0].id).some(notice =>
    notice.kind === "activity" && notice.title === "Yêu cầu đổi người trực chờ duyệt"));
  assert.equal(workspaceView(club, beta, 1).club.dutySwapRequests?.length, 0);
  applyAction(club, owner, "resolveDutySwap", approve);
  applyAction(club, owner, "resolveDutySwap", approve);
  assert.equal(request.status, "accepted");
  assert.deepEqual(current(), [gamma.memberId, beta.memberId]);
  for (const member of [alfa, gamma])
    assert.ok(workspaceNotificationsFor(club, member.memberId).some(notice => notice.kind === "activity" && notice.title === "Đã đổi người trực"));

  const toBooked = propose(gamma, beta);
  applyAction(club, beta, "resolveDutySwap", { id: toBooked.id, decision: "accepted" });
  applyAction(club, owner, "resolveDutySwap", { id: toBooked.id, decision: "approved" });
  assert.deepEqual(current(), [beta.memberId, beta.memberId]);

  const rejected = propose(beta, alfa);
  applyAction(club, alfa, "resolveDutySwap", { id: rejected.id, decision: "accepted" });
  applyAction(club, owner, "resolveDutySwap", { id: rejected.id, decision: "rejected" });
  assert.equal(rejected.status, "rejected");

  const stale = propose(beta, alfa);
  applyAction(club, alfa, "resolveDutySwap", { id: stale.id, decision: "accepted" });
  const start = Date.parse(nextWeek + "T08:00:00+07:00");
  t.mock.timers.setTime(start);
  assert.equal(settleDutySwapRequests(club, start), true);
  assert.equal(stale.status, "expired");
  assert.throws(() => applyAction(club, owner, "resolveDutySwap", { id: stale.id, decision: "approved" }), /hết hiệu lực/);
  assert.deepEqual(current(), [beta.memberId, beta.memberId]);
});

test("BĐH can open and close signup outside the automatic window without losing draft reservations", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta], claim } = fixture();
  const future = "2027-01-04";
  const set = (actor: Identity, mode: "open" | "closed" | "auto") =>
    applyAction(club, actor, "setDutySignupOverride", { week: future, mode });
  assert.equal(openDutySignupWeeks(club, beforeDeadline).includes(future), false);
  assert.throws(() => set(alfa, "open"), /Chỉ BĐH/);
  set(owner, "open");
  assert.ok(openDutySignupWeeks(club, beforeDeadline).includes(future));
  const first = shiftAt(club, future + "-ca1");
  const second = shiftAt(club, future + "-ca2");
  claim(alfa, first);
  applyAction(club, owner, "setDutyStaffing", { date: future, slot: 2, capacity: 2, mode: "signup", expectedStaffing: null });
  set(owner, "closed");
  assert.equal(openDutySignupWeeks(club, beforeDeadline).includes(future), false);
  assert.throws(() => claim(beta, second), /đã đóng đăng ký/);
  assert.deepEqual(first.assignments.map(item => item.memberId), [alfa.memberId]);
  set(owner, "open");
  claim(beta, second);
  applyAction(club, owner, "publish", { week: future });
  assert.equal(club.dutySignupOverrides?.[future], undefined);
  assert.throws(() => set(owner, "open"), /Hủy công bố tuần/);
  applyAction(club, owner, "withdrawDutyWeek", { week: future });
  set(owner, "open");
  claim(alfa, second);
  assert.deepEqual(second.assignments.map(item => item.memberId), [beta.memberId, alfa.memberId]);
});

test("Day signup overrides can reopen a closed week for a single day and never remove bookings", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta], claim } = fixture();
  const future = "2027-01-04", tuesday = addDays(future, 1);
  const set = (actor: Identity, mode: "open" | "closed" | "auto", date?: string) =>
    applyAction(club, actor, "setDutySignupOverride", { week: future, mode, date });
  assert.throws(() => set(alfa, "open", tuesday), /Chỉ BĐH/);
  assert.throws(() => set(owner, "open", addDays(future, 7)), /trong tuần/);
  set(owner, "open");
  const mondayShift = shiftAt(club, future + "-ca1");
  const tuesdayShift = shiftAt(club, tuesday + "-ca1");
  claim(alfa, mondayShift);
  set(owner, "closed", tuesday);
  assert.throws(() => claim(beta, tuesdayShift), /đóng đăng ký kíp trực của ngày/);
  assert.ok(openDutySignupWeeks(club, beforeDeadline).includes(future));
  set(owner, "closed");
  assert.equal(openDutySignupWeeks(club, beforeDeadline).includes(future), false);
  set(owner, "open", tuesday);
  assert.ok(openDutySignupWeeks(club, beforeDeadline).includes(future));
  assert.throws(() => claim(beta, shiftAt(club, future + "-ca2")), /đóng đăng ký kíp trực của tuần/);
  claim(beta, tuesdayShift);
  set(owner, "closed");
  assert.equal(club.dutySignupDayOverrides?.[tuesday], undefined);
  assert.equal(openDutySignupWeeks(club, beforeDeadline).includes(future), false);
  set(owner, "open", tuesday);
  set(owner, "auto", tuesday);
  assert.equal(openDutySignupWeeks(club, beforeDeadline).includes(future), false);
  assert.deepEqual([mondayShift, tuesdayShift].map(shift => shift.assignments[0].memberId), [alfa.memberId, beta.memberId]);
  set(owner, "open", tuesday);
  applyAction(club, owner, "publish", { week: future });
  assert.equal(club.dutySignupDayOverrides?.[tuesday], undefined);
  assert.throws(() => set(owner, "open", tuesday), /Hủy công bố tuần/);
});

test("Filling a draft for one committee preserves reservations and uses available members of that committee", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const [alfaMember, betaMember, gammaMember] = [alfa, beta, gamma].map(identity =>
    club.members.find(member => member.id === identity.memberId)!);
  alfaMember.committees = ["tt"];
  betaMember.committees = ["cm"];
  gammaMember.committees = ["cm"];
  gammaMember.availability = [];
  prepareDutySignupWeek(club, week);
  const reserved = shiftAt(club, week + "-ca1");
  claim(alfa, reserved);
  assert.throws(() => applyAction(club, owner, "schedule", { week, committee: "unknown" }), /ban xếp lịch/);
  applyAction(club, owner, "schedule", { week, committee: "cm" });
  const allocated = club.schedules.flatMap(schedule => schedule.shifts).filter(shift => shift !== reserved && shift.assignments.length);
  assert.ok(allocated.length > 0);
  assert.ok(allocated.every(shift => shift.assignments.every(item => item.memberId === beta.memberId)));
  assert.deepEqual(reserved.assignments.map(item => [item.memberId, item.selfRegistered]), [[alfa.memberId, true]]);
});

test("Transfers list free members and recheck actual overlaps on acceptance", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const from = shiftAt(club, week + "-ca1");
  const other = shiftAt(club, week + "-ca2");
  claim(alfa, from);
  claim(beta, other);
  other.startTime = "09:15";
  const unassigned = club.members.find(member => member.id === gamma.memberId)!;
  unassigned.availability = [];
  applyAction(club, owner, "member", { name: "QA Chưa có tài khoản", studentId: "QA_NO_ACCOUNT" });
  const withoutAccount = club.members.find(member => member.studentId === "QA_NO_ACCOUNT")!;
  Object.assign(withoutAccount, { availability: ["1-am"], joined: "2026-11-01" });
  const find = () => dutySwapCandidates(club, alfa.memberId, from.id)!;
  assert.equal(dutySwapCandidates(club, gamma.memberId, from.id), undefined);
  assert.deepEqual(find().map(row => row.memberId), [withoutAccount.id]);
  assert.match(find()[0].unavailableReason!, /Chưa có tài khoản/);
  const proposal = { fromShiftId: from.id, toMemberId: gamma.memberId };
  assert.throws(() => applyAction(club, alfa, "requestDutySwap", { ...proposal, toMemberId: beta.memberId }), /trùng giờ/);
  assert.throws(() => applyAction(club, alfa, "requestDutySwap", proposal), /không rảnh/);
  unassigned.availability = ["1-am"];
  assert.ok(find().some(row => row.memberId === gamma.memberId && !row.unavailableReason));
  applyAction(club, alfa, "requestDutySwap", proposal);
  const [request] = club.dutySwapRequests!;
  const response = { id: request.id, decision: "accepted" };
  other.assignments.push({ memberId: gamma.memberId, result: "unverified" });
  assert.throws(() => applyAction(club, gamma, "resolveDutySwap", response), /trùng giờ/);
  assert.equal(from.assignments[0].memberId, alfa.memberId);
  other.assignments.pop();
  applyAction(club, gamma, "resolveDutySwap", response);
  assert.deepEqual(from.assignments.map(row => [row.memberId, row.originalId]), [[gamma.memberId, alfa.memberId]]);
  assert.equal(other.assignments[0].memberId, beta.memberId);
  assert.equal(request.status, "accepted");
});

test("Published transfers use the whole shift window and recheck it at BĐH confirmation", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const from = shiftAt(club, week + "-ca1");
  claim(alfa, from);
  applyAction(club, owner, "publish", { week });
  const people = [beta, gamma].map(actor => club.members.find(member => member.id === actor.memberId)!);
  const rows = people.map((member, i) => ({ sourceRow: i + 2, name: member.name, day: "Thứ 2",
    period: i === 0 ? "08:00–09:45" : "08:15–11:30", weeks: "16", note: "" }));
  club.availabilityDataset = {
    filename: "Lịch rảnh.xlsx", importedAt: new Date().toISOString(), importedBy: owner.displayName,
    memberLinks: Object.fromEntries(people.map(member => [personKey(member.name), member.id])), rows,
    settings: { startDate: week, anchorDate: week, anchorWeek: 16, amStart: "08:00", amEnd: "11:30",
      pmStart: "14:00", pmEnd: "17:30", allowedLateMinutes: 30, ignoreSourceNotes: true },
  };
  const candidates = () => dutySwapCandidates(club, alfa.memberId, from.id)?.map(row => row.memberId);
  assert.deepEqual(candidates(), [beta.memberId]);
  applyAction(club, alfa, "requestDutySwap", { fromShiftId: from.id, toMemberId: beta.memberId });
  const [request] = club.dutySwapRequests!;
  applyAction(club, beta, "resolveDutySwap", { id: request.id, decision: "accepted" });
  from.startTime = "08:15";
  from.endTime = "10:00";
  assert.deepEqual(candidates(), [gamma.memberId]);
  assert.throws(() => applyAction(club, owner, "resolveDutySwap", { id: request.id, decision: "approved" }), /không rảnh/);
  assert.equal(from.assignments[0].memberId, alfa.memberId);
});

test("A cancelled date blocks signup before scheduling and restoring it prepares missing upcoming kíp", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa], claim } = fixture();
  const date = addDays(week, 1);
  const scope = { scope: "day", date };
  assert.throws(() => applyAction(club, alfa, "setDutyPeriodCancellation", { ...scope, cancelled: true }), /BĐH/);
  applyAction(club, owner, "setDutyPeriodCancellation", { ...scope, cancelled: true });
  assert.equal(dutyStaffingOptions(club, week, new Date()).some(shift => shift.date === date), false);
  prepareDutySignupWeek(club, week);
  assert.equal(club.schedules.flatMap(schedule => schedule.shifts).some(shift => shift.date === date), false);
  claim(alfa, shiftAt(club, week + "-ca1"));
  applyAction(club, owner, "setDutyPeriodCancellation", { ...scope, cancelled: false });
  const restored = shiftAt(club, date + "-ca1");
  claim(alfa, restored);
  assert.equal(restored.assignments[0].memberId, alfa.memberId);
});

test("Cancelling a week spans both months, preserves bookings on restore, and leaves individually cancelled kíp closed", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-22T11:00:00+07:00") });
  const { club, members: [alfa, beta], claim } = fixture();
  const following = "2026-12-28";
  const january = "2027-01-01";
  prepareDutySignupWeek(club, following);
  const monday = shiftAt(club, following + "-ca1");
  const individual = shiftAt(club, following + "-ca2");
  const friday = shiftAt(club, january + "-ca1");
  claim(alfa, monday);
  claim(beta, friday);
  applyAction(club, owner, "cancelShift", { shiftId: individual.id, month: "2026-12" });
  const day = { scope: "day", date: january };
  const whole = { scope: "week", date: following };
  applyAction(club, owner, "setDutyPeriodCancellation", { ...day, cancelled: true });
  applyAction(club, owner, "setDutyPeriodCancellation", { ...whole, cancelled: true });
  assert.equal(openDutySignupWeeks(club, Date.now()).includes(following), false);
  assert.equal(dutyStaffingOptions(club, following, new Date()).length, 0);
  assert.deepEqual([monday, individual, friday].map(shift => shift.cancelled), [true, true, true]);
  assert.throws(() => claim(beta, monday), /đã hủy/);
  assert.throws(() => applyAction(club, owner, "restoreShift", { month: "2026-12", shiftId: monday.id }), /Khôi phục lịch trực/);
  assert.throws(() => applyAction(club, owner, "publish", { week: following }), /Khôi phục lịch trực/);
  applyAction(club, owner, "setDutyPeriodCancellation", { ...whole, cancelled: false });
  assert.equal(monday.cancelled, undefined);
  assert.equal(monday.assignments[0].result, "unverified");
  assert.equal(monday.assignments[0].selfRegistered, true);
  assert.equal(individual.cancelled, true);
  assert.equal(friday.cancelled, true);
  applyAction(club, owner, "setDutyPeriodCancellation", { ...day, cancelled: false });
  assert.equal(friday.cancelled, undefined);
  assert.equal(friday.assignments[0].memberId, beta.memberId);
  assert.equal(friday.assignments[0].result, "unverified");
});

test("Weeks 16 and 17 accept self-selection until publication without rerunning draft autofill", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, , gamma], claim } = fixture();
  club.members.find(member => member.id === gamma.memberId)!.availability = [];
  prepareDutySignupWeek(club, week);
  const chosen = shiftAt(club, week + "-ca1");
  claim(alfa, chosen);
  const oldDeadline = dutyAutofillAt(week);
  applyAction(club, owner, "schedule", { week });
  (club.dutySignupWeeks ??= {})[week] = { autoFilledAt: oldDeadline };
  const generated = club.schedules.flatMap(schedule => schedule.shifts)
    .filter(shift => shift.id !== chosen.id && shift.date < "2026-12-21" && shift.assignments.length);
  assert.ok(generated.length > 2);
  const [manual, noted, ...released] = generated;
  manual.assignments[0].manual = true;
  noted.assignments[0].note = "BĐH đã xác nhận người trực";

  t.mock.timers.setTime(Date.parse("2026-12-12T20:30:00+07:00"));
  assert.equal(settleDutySchedule(club), true);
  assert.deepEqual(openDutySignupWeeks(club, Date.now()), [week, "2026-12-21"]);
  assert.ok(chosen.assignments[0].selfRegistered);
  assert.equal(manual.assignments.length, 1);
  assert.ok(noted.assignments[0].note);
  assert.ok(released.every(shift => shift.assignments.length === 0));
  const reopenedAt = club.dutySignupWeeks?.[week]?.reopenedAt;
  assert.equal(reopenedAt, Date.now());
  assert.equal(settleDutySchedule(club), false);
  assert.equal(club.dutySignupWeeks?.[week]?.reopenedAt, reopenedAt);

  // No availability data is required to choose an empty future slot.
  claim(gamma, released[0]);
  assert.equal(released[0].assignments[0].memberId, gamma.memberId);
  applyAction(club, owner, "publish", { week });
  assert.throws(() => claim(gamma, released[1]), /đã công bố/);
  assert.deepEqual(openDutySignupWeeks(club, Date.now()), ["2026-12-21"]);

  const followingWeek = "2026-12-21";
  t.mock.timers.setTime(dutyAutofillAt(followingWeek));
  settleDutySchedule(club);
  assert.equal(club.dutySignupWeeks?.[followingWeek]?.autoFilledAt, undefined);
  const nextSlot = shiftAt(club, followingWeek + "-ca4");
  assert.equal(nextSlot.assignments.length, 0);
  claim(gamma, nextSlot);
  t.mock.timers.setTime(Date.parse(followingWeek + "T14:00:00+07:00"));
  assert.throws(() => claim(alfa, shiftAt(club, followingWeek + "-ca3")), /đã bắt đầu/);
  applyAction(club, owner, "publish", { week: followingWeek });
  assert.throws(() => applyAction(club, gamma, "releaseDutyShift", { shiftId: nextSlot.id }), /đã công bố/);
});

test("A withdrawn two-shift draft is split into four slots without losing assignments or reopening a published week", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-12T20:30:00+07:00") });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const morning: Shift = { id: week + "-am", date: week, period: "am", startTime: "08:00", endTime: "11:30",
    capacity: 1, draft: true, wasPublished: true, assignments: [{ memberId: alfa.memberId, result: "unverified", note: "Giữ người phụ trách" }] };
  const afternoon: Shift = { id: week + "-pm", date: week, period: "pm", startTime: "14:00", endTime: "17:30",
    capacity: 1, draft: true, wasPublished: true, assignments: [{ memberId: beta.memberId, result: "unverified" }] };
  club.schedules.push({ month: "2026-12", published: true, shifts: [morning, afternoon] });
  club.dutySignupWeeks = { [week]: { published: true, autoFilledAt: dutyAutofillAt(week) } };

  assert.equal(settleDutySchedule(club), true);
  assert.deepEqual(openDutySignupWeeks(club, Date.now()), [week, "2026-12-21"]);
  assert.equal(morning.slot, 1);
  assert.equal(afternoon.slot, 3);
  assert.equal(morning.assignments[0].memberId, alfa.memberId);
  assert.equal(morning.assignments[0].note, "Giữ người phụ trách");
  assert.equal(afternoon.assignments[0].memberId, beta.memberId);
  const view = workspaceView(club, gamma, 1);
  const visible = view.club.schedules.flatMap(schedule => schedule.shifts.filter(shift => shift.date === week))
    .sort((a, b) => a.slot! - b.slot!);
  assert.deepEqual(visible.map(shift => [shift.id, shift.startTime, shift.endTime]), [
    [week + "-am", "08:00", "09:45"], [week + "-ca2", "09:45", "11:30"],
    [week + "-pm", "14:00", "15:45"], [week + "-ca4", "15:45", "17:30"],
  ]);
  claim(gamma, shiftAt(club, week + "-ca4"));
  assert.equal(settleDutySchedule(club), false);
  applyAction(club, owner, "publish", { week });
  applyAction(club, owner, "withdrawDutyWeek", { week });
  assert.equal(settleDutySchedule(club), false);
  assert.throws(() => claim(beta, shiftAt(club, week + "-ca2")), /đã công bố/);
  assert.equal(shiftAt(club, week + "-ca4").assignments[0].memberId, gamma.memberId);
});

test("An existing cross-year draft gets four shifts per day and keeps its bookings and signup window", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-14T12:00:00+07:00") });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  const monday = "2026-12-28";
  const dates = Array.from({ length: 5 }, (_, index) => addDays(monday, index));
  club.dutyTimes = { "2026-12-21": { default: { amStart: "08:20", amEnd: "11:30", pmStart: "14:00", pmEnd: "17:30" } } };
  const december: Shift[] = dates.slice(0, 4).flatMap(date => (["am", "pm"] as const).map(period => ({
    id: `${date}-${period}`, date, period, draft: true, capacity: 2, assignments: [],
  })));
  const morning = december[0];
  morning.assignments.push({ memberId: alfa.memberId, result: "unverified", selfRegistered: true },
    { memberId: beta.memberId, result: "unverified", manual: true });
  const friday = createDutyShiftSlots(club, "2027-01", 1).filter(shift => shift.date === dates[4]);
  club.schedules = [
    { month: "2026-12", published: false, shifts: december },
    { month: "2027-01", published: false, shifts: friday },
  ];
  club.dutySignupWeeks = { [monday]: {} };

  assert.equal(settleDutySchedule(club), true);
  for (const date of dates) {
    const shifts = club.schedules.flatMap(schedule => schedule.shifts.filter(shift => shift.date === date))
      .sort((a, b) => a.slot! - b.slot!);
    assert.deepEqual(shifts.map(shift => [shift.slot, shiftCapacity(shift), shift.startTime, shift.endTime]), [
      [1, 1, "08:20", "09:55"], [2, 1, "09:55", "11:30"], [3, 1, "14:00", "15:45"], [4, 1, "15:45", "17:30"],
    ]);
  }
  assert.equal(shiftAt(club, `${monday}-am`), morning);
  assert.equal(morning.assignments[0].selfRegistered, true);
  assert.equal(shiftAt(club, `${monday}-ca2`).assignments[0].memberId, beta.memberId);
  assert.equal(shiftAt(club, `${monday}-ca2`).assignments[0].manual, true);
  const vacancy = shiftAt(club, `${monday}-pm`);
  assert.throws(() => claim(gamma, vacancy), /chưa mở đăng ký/);
  t.mock.timers.setTime(dutySignupOpensAt(monday));
  claim(gamma, vacancy);
  assert.equal(vacancy.assignments[0].memberId, gamma.memberId);
  assert.equal(settleDutySchedule(club), false);
});

test("Week 16 applies shared hours to existing slots, with a separate override for one day", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const first = shiftAt(club, week + "-ca1");
  first.originalTimes = { startTime: "08:30", endTime: "11:30" };
  claim(alfa, first);
  const booking = first.assignments[0];
  const times = { amStart: "08:30", amFirstEnd: "09:40", amSecondStart: "10:00", amEnd: "11:30",
    pmStart: "13:00", pmFirstEnd: "14:45", pmSecondStart: "15:00", pmEnd: "17:00" };
  assert.throws(() => applyAction(club, owner, "setDutyWeekTimes", {
    week, times: { ...times, amSecondStart: "09:30" }, expectedTimes: null,
  }), /không được trùng/);
  applyAction(club, owner, "setDutyWeekTimes", { week, times, expectedTimes: null });
  assert.deepEqual([1, 2, 3, 4].map(n => {
    const shift = shiftAt(club, week + "-ca" + n);
    return [shift.startTime, shift.endTime];
  }), [["08:30", "09:40"], ["10:00", "11:30"], ["13:00", "14:45"], ["15:00", "17:00"]]);
  assert.equal(first.assignments[0], booking);
  const nextWeek = "2026-12-21";
  prepareDutySignupWeek(club, nextWeek);
  const nextFirst = shiftAt(club, nextWeek + "-ca1");
  assert.equal(nextFirst.startTime, "08:30");
  assert.equal(shiftAt(club, nextWeek + "-ca2").startTime, "10:00");
  applyAction(club, owner, "setDutyWeekTimes", { week: nextWeek, times, expectedTimes: null });
  assert.equal(club.dutyTimes?.[nextWeek], undefined);

  const updated = { ...times, amStart: "08:10" };
  applyAction(club, owner, "setDutyWeekTimes", { week, times: updated, expectedTimes: times });
  assert.equal(nextFirst.startTime, "08:10");
  const nextTimes = { ...updated, amStart: "09:00", amSecondStart: "10:20" };
  applyAction(club, owner, "setDutyWeekTimes", { week: nextWeek, times: nextTimes, expectedTimes: null });
  prepareDutySignupWeek(club, "2026-12-28");
  assert.equal(first.startTime, "08:10");
  assert.equal(nextFirst.startTime, "09:00");
  assert.equal(shiftAt(club, "2026-12-28-ca2").startTime, "10:20");

  const date = "2026-12-15";
  const override = { ...times, pmStart: "14:00", pmSecondStart: "15:30" };
  applyAction(club, owner, "setDutyDayTimes", { date, times: override, expectedTimes: null });
  assert.equal(shiftAt(club, date + "-ca4").startTime, "15:30");
  assert.equal(shiftAt(club, "2026-12-16-ca4").startTime, "15:00");
  applyAction(club, owner, "setDutyDayTimes", { date, times: null, expectedTimes: override });
  assert.equal(shiftAt(club, date + "-ca4").startTime, "15:00");
  applyAction(club, owner, "setDutyWeekTimes", { week, times: null, expectedTimes: updated });
  assert.deepEqual([first.startTime, first.endTime], ["08:00", "09:45"]);
  assert.equal(nextFirst.startTime, "09:00");
});

test("BĐH can edit one slot's hours while keeping the assignments and their evidence", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const shift = shiftAt(club, week + "-ca1");
  const neighbor = shiftAt(club, week + "-ca2");
  claim(alfa, shift);
  const booking = shift.assignments[0];
  const change = { month: "2026-12", shiftId: shift.id, expectedStartTime: "08:00", expectedEndTime: "09:45",
    times: { startTime: "08:30", endTime: "09:45" } };
  assert.throws(() => applyAction(club, alfa, "setDutySlotTimes", change), /BĐH/);
  assert.throws(() => applyAction(club, owner, "setDutySlotTimes", { ...change, times: { startTime: "10:00", endTime: "08:30" } }), /phải sau/);
  assert.throws(() => applyAction(club, owner, "setDutySlotTimes", { ...change, times: { startTime: "08:30", endTime: "10:00" } }), /trùng/);
  applyAction(club, owner, "setDutySlotTimes", change);
  assert.equal(shift.assignments[0], booking);
  assert.deepEqual([shift.startTime, shift.endTime, neighbor.startTime], ["08:30", "09:45", "09:45"]);
  assert.throws(() => applyAction(club, owner, "setDutySlotTimes", { ...change, times: { startTime: "08:15", endTime: "09:45" } }), /vừa thay đổi/);
  applyAction(club, owner, "publish", { week });
  for (const isOpen of [evidenceSubmissionOpen, dutyRecapOpen]) {
    assert.equal(isOpen(shift, new Date(`${week}T08:15:00+07:00`)), false);
    assert.equal(isOpen(shift, new Date(`${week}T08:30:00+07:00`)), true);
  }
  assert.equal(dutyRecapOpen(shift, new Date("2026-12-15T08:30:00+07:00")), true);
  assert.equal(dutyRecapOpen(shift, new Date("2026-12-15T09:44:59.999+07:00")), true);
  assert.equal(dutyRecapOpen(shift, new Date("2026-12-15T09:45:00+07:00")), false);
});

test("Shared day hours and resets only affect the chosen dates, including when one date has a stale edit", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club } = fixture();
  prepareDutySignupWeek(club, week);
  const other = addDays(week, 2);
  const dates = [week, addDays(week, 1)];
  const targets = dates.map(date => ({ date, expectedTimes: null }));
  const times = { amStart: "08:30", amEnd: "11:30", pmStart: "14:00", pmEnd: "17:30" };
  const startHours = () => [...dates, other].map(date => shiftAt(club, date + "-ca1").startTime);
  applyAction(club, owner, "setDutyDayTimes", { ...targets[1], times });
  assert.throws(() => applyAction(club, owner, "setDutyDayTimes", {
    targets, times: { ...times, amStart: "09:00" },
  }), /vừa thay đổi/);
  assert.deepEqual(startHours(), ["08:00", "08:30", "08:00"]);
  const revised = [targets[0], { ...targets[1], expectedTimes: times }];
  applyAction(club, owner, "setDutyDayTimes", { targets: revised, times });
  assert.deepEqual(startHours(), ["08:30", "08:30", "08:00"]);
  applyAction(club, owner, "setDutyDayTimes", {
    targets: dates.map(date => ({ date, expectedTimes: times })), times: null,
  });
  assert.deepEqual(startHours(), ["08:00", "08:00", "08:00"]);
});

test("Batch slot hours move a shared boundary and reject a conflict without applying either edit", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club } = fixture();
  prepareDutySignupWeek(club, week);
  const first = shiftAt(club, week + "-ca1");
  const second = shiftAt(club, week + "-ca2");
  const target = (shift: Shift, startTime: string, endTime: string) => ({
    month: "2026-12", shiftId: shift.id, expectedStartTime: shift.startTime, expectedEndTime: shift.endTime, times: { startTime, endTime },
  });
  const save = (...targets: ReturnType<typeof target>[]) => applyAction(club, owner, "setDutySlotTimes", { targets });
  assert.throws(() => save(target(first, "08:00", "10:00"), target(second, "09:55", "11:30")), /trùng/);
  assert.deepEqual([first.endTime, second.startTime], ["09:45", "09:45"]);
  save(target(first, "08:00", "10:00"), target(second, "10:00", "11:30"));
  assert.deepEqual([first.endTime, second.startTime], ["10:00", "10:00"]);
});

test("A batch staffing edit keeps reservations and rejects the whole batch if one kíp is already fuller", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta], claim } = fixture();
  const date = addDays(week, 1);
  const settings = { date, slot: 2, capacity: 2, mode: "signup", expectedStaffing: null };
  applyAction(club, owner, "setDutyStaffing", settings);
  const first = shiftAt(club, week + "-ca1");
  const second = shiftAt(club, date + "-ca2");
  claim(alfa, second);
  claim(beta, second);
  const targets = [
    { date: week, slot: 1, expectedStaffing: null },
    { date, slot: 2, expectedStaffing: second.staffing },
  ];
  assert.throws(() => applyAction(club, owner, "setDutyStaffing", { targets, capacity: 1, mode: "signup" }), /đã có 2 người/);
  assert.equal(first.staffing, undefined);
  applyAction(club, owner, "setDutyStaffing", { targets, capacity: 3, mode: "signup" });
  assert.deepEqual([shiftCapacity(first), shiftCapacity(second), shiftCapacity(shiftAt(club, date + "-ca3"))], [3, 3, 1]);
  assert.deepEqual(second.assignments.map(assignment => assignment.memberId), [alfa.memberId, beta.memberId]);
});

test("The week 16 cleanup archives preassignments once and keeps self-bookings, evidence and other weeks", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-12T20:30:00+07:00") });
  const { club, members: [alfa, beta, gamma], claim } = fixture();
  settleDutySchedule(club);
  const reserved = shiftAt(club, week + "-ca1");
  const preassigned = shiftAt(club, week + "-ca2");
  const evidenced = shiftAt(club, week + "-ca3");
  const otherWeek = shiftAt(club, "2026-12-21-ca1");
  claim(alfa, reserved);
  preassigned.assignments.push({ memberId: beta.memberId, result: "unverified", manual: true });
  evidenced.assignments.push({ memberId: gamma.memberId, result: "unverified", firstEvidenceSubmittedAt: Date.now() });
  otherWeek.assignments.push({ memberId: beta.memberId, result: "unverified" });

  const closed = structuredClone(club);
  applyAction(closed, owner, "publish", { week });
  assert.equal(clearRequestedDutyDraft(closed), undefined);
  assert.equal(shiftAt(closed, preassigned.id).assignments.length, 1);

  const archive = clearRequestedDutyDraft(club);
  assert.equal(archive?.count, 1);
  assert.deepEqual(archive?.shifts.map(shift => [shift.id, shift.assignments[0].memberId]), [[preassigned.id, beta.memberId]]);
  assert.equal(preassigned.assignments.length, 0);
  assert.ok(reserved.assignments[0].selfRegistered);
  assert.equal(evidenced.assignments[0].memberId, gamma.memberId);
  assert.equal(otherWeek.assignments[0].memberId, beta.memberId);
  claim(beta, preassigned);
  assert.equal(clearRequestedDutyDraft(club), undefined);
  assert.equal(preassigned.assignments[0].memberId, beta.memberId);
});

test("Signup saves nine choices across several days and a newly occupied slot cannot leave a partial booking", t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeDeadline });
  const { club, members: [alfa, beta], claim } = fixture();
  prepareDutySignupWeek(club, week);
  const slots = [1, 2, 3, 4].map(slot => shiftAt(club, `${week}-ca${slot}`));
  const select = (shift: Shift, book = true) => ({ shiftId: shift.id, book });
  const update = (...choices: ReturnType<typeof select>[]) => applyAction(club, alfa, "saveDutySignup", { choices });
  const otherDays = club.schedules[0].shifts.filter(shift => shift.date > week && shift.date <= "2026-12-20").slice(0, 7);
  update(select(slots[0]), select(slots[1]), ...otherDays.map(shift => select(shift)));
  assert.equal(monthlyDutyCount(club, alfa.memberId, "2026-12"), 9);
  assert.deepEqual(slots.map(shift => shift.assignments[0]?.memberId), [alfa.memberId, alfa.memberId, undefined, undefined]);
  claim(beta, slots[3]);
  const changes = [select(slots[0], false), select(slots[2]), select(slots[3])];
  assert.throws(() => update(...changes), /đã có người/);
  assert.deepEqual(slots.map(shift => shift.assignments[0]?.memberId), [alfa.memberId, alfa.memberId, undefined, beta.memberId]);
  update(...changes.slice(0, 2));
  assert.deepEqual(slots.map(shift => shift.assignments[0]?.memberId), [undefined, alfa.memberId, alfa.memberId, beta.memberId]);
  applyAction(club, owner, "publish", { week });
  assert.throws(() => update(select(slots[0])), /đã công bố/);
});

test("Draft reset can clear only automatic assignments or all unrecorded assignments with a matching preview", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-12T22:00:00+07:00") });
  const { club, members: [alfa, beta], claim } = fixture();
  settleDutySchedule(club);
  const reserved = shiftAt(club, week + "-ca1"), manual = shiftAt(club, week + "-ca2"), recorded = shiftAt(club, week + "-ca3");
  const automatic = shiftAt(club, week + "-ca4");
  reserved.wasPublished = true;
  claim(alfa, reserved);
  const data = { week, operationId: "reset-test-123", expected: dutyDraftResetPreview(club, week)!.expected };
  manual.assignments.push({ memberId: beta.memberId, result: "unverified", manual: true });
  recorded.assignments.push({ memberId: beta.memberId, result: "completed" });
  automatic.assignments.push({ memberId: beta.memberId, result: "unverified", availabilityNote: "Rảnh kíp chiều" });
  const actor = { id: "admin", name: "BĐH" };
  assert.throws(() => resetDutyDraft(club, actor, data), /vừa|thay đổi/);
  assert.equal(reserved.assignments.length, 1);
  const automaticPreview = dutyDraftResetPreview(club, week, new Date(), "automatic")!;
  assert.equal(automaticPreview.count, 1);
  assert.throws(() => resetDutyDraft(club, actor, { ...data, expected: automaticPreview.expected }), /thay đổi/);
  const automaticArchive = resetDutyDraft(club, actor, { ...data, operationId: "reset-auto-test", scope: "automatic", expected: automaticPreview.expected });
  assert.deepEqual(automaticArchive.shifts.map(shift => shift.id), [automatic.id]);
  assert.deepEqual([reserved.assignments.length, manual.assignments.length, recorded.assignments.length, automatic.assignments.length], [1, 1, 1, 0]);
  data.expected = dutyDraftResetPreview(club, week)!.expected;
  const archive = resetDutyDraft(club, actor, data);
  assert.equal(archive.count, 2);
  assert.deepEqual(archive.shifts.map(shift => shift.id), [reserved.id, manual.id]);
  assert.deepEqual([reserved.assignments.length, manual.assignments.length, recorded.assignments.length], [0, 0, 1]);
  assert.equal(reserved.startTime, "08:00");
  assert.equal(dutyDraftResetPreview(club, week)?.count, 0);
  applyAction(club, owner, "publish", { week });
  applyAction(club, owner, "withdrawDutyWeek", { week });
  assert.equal(dutyDraftResetPreview(club, week), undefined);
});
