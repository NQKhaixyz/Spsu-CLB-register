import test from "node:test";
import assert from "node:assert/strict";
import { applyAction } from "../lib/actions";
import { canEditWeeklyScore, createClub, syncWeeks, today, weekId, addDays, rulesFor, scoreFor, weeklyScoreFor, type Member } from "../lib/club";
import { activityName, activityScoreFor, ratedActivityKinds, visibleActivityKinds, activityUnitPoints, activityPointsFor, canChangeEventScores, eraseEventFromHistory, eventAbsenceDeduction, eventDescriptionLimit, eventEndsAt, eventEvidenceExpiry, eventEvidenceUploadExpiry, eventMemberResultVersion, isEventOpen, memberEventRegistrations, recordedEventQuantity, registrationStatusLabel, removeWithdrawnEventRegistrations, restorePeerSupportCriterion, reviewEventRegistration, settleEndedEventRegistrations, type ManualActivity } from "../lib/activity";
import type { BulletinRichDocument } from "../lib/bulletin-rich";
import { activeRatedActivities, activeScoreCriteria, retiredScoreCriteriaKey, retiredScoreCriteriaLabel, scoreCriteriaForRange } from "../lib/score-criteria";
import { removeEventNotices, workspaceNotificationsFor } from "../lib/workspace-notifications";
import { committeeKinds } from "../lib/committees";
import { detachExpiredEventPhotos, eventEvidenceLink, eventEvidenceTarget, eventEvidenceView } from "../lib/event-evidence";
import { eventPhotoKey, purgeExpiredEventPhotos } from "../lib/event-photo-storage";
import { monthlyScoreboard, workspaceView } from "../lib/workspace-view";
import { monthlyScoreTier, rankScoreRows } from "../lib/score-ranks";
import { formatBoardScore, formatScore, formatSignedBoardScore, parseScoreInput } from "../lib/score-format";
import { publishedSemesterScores, semesterScores } from "../lib/semester-scores";
import { makeReport } from "../lib/excel";
import { activityRate, criterionPointScope, monthlyPointsFor, type MonthlyPointScope } from "../lib/activity";
import { scoreDetails } from "../lib/score-details";
import ExcelJS from "exceljs";
const admin={userId:"owner-activity",displayName:"Admin",email:""};
const user={userId:"member-activity",displayName:"Member",email:""};
function fixture(){
 const club=createClub(admin.userId);
 club.members=[admin,user,{...user,userId:"other-activity",displayName:"Other"}].map((u,i):Member=>({id:"a"+i,name:u.displayName,studentId:"ACT00"+i,userId:u.userId,role:i===0?"admin":"member",active:true,joined:"2020-01-01",availability:[],extraDuties:false}));
 club.rules=[{month:"2000-01",A:10,B:10,C:5,D:5,activities:{lecture:3,c2:4,ddv:5,project:6,initiative:7,special:8}}];
 syncWeeks(club);return club;
}

const eventData=(id="event-test-1",points=6,startDate=today(),endDate=today())=>({id,name:"Ngày hội C2",points,startDate,endDate});

test("Batch point entry validates every monthly total before saving and supports retry without duplicate edits", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-12T20:00:00+07:00") });
  const club = fixture();
  const [, first, second] = club.members;
  const month = "2026-12";
  const scope = "tt";
  applyAction(club, admin, "saveMonthlyPoints", { memberId: first.id, month, scope, mode: "add", points: 1,
    reason: "Tổng cũ", expectedRevision: "[]", operationId: "monthly-before-batch" });
  const rows = [first, second].map((member, index) => ({ memberId: member.id, amount: index + 1.25,
    reason: `Tổng mới ${index + 1}`, expectedRevision: monthlyPointsFor(club, member.id, month, "add", scope).revision }));
  const batch = { month, scope, mode: "add", operationId: "monthly-batch-test", rows };
  const before = structuredClone(club);
  assert.throws(() => applyAction(club, user, "saveMonthlyPointsBatch", batch), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, admin, "saveMonthlyPointsBatch", { ...batch,
    rows: [rows[0], { ...rows[1], expectedRevision: "stale" }] }), /Other · Điểm tháng vừa thay đổi/);
  assert.throws(() => applyAction(club, admin, "saveMonthlyPointsBatch", { ...batch, rows: [rows[0], rows[0]] }), /bị lặp/);
  assert.deepEqual(club, before);

  applyAction(club, admin, "saveMonthlyPointsBatch", batch);
  applyAction(club, admin, "saveMonthlyPointsBatch", batch);
  assert.equal(club.manualActivities?.length, 2);
  assert.equal(monthlyPointsFor(club, first.id, month, "add", scope).statement?.monthlyPointEdits?.length, 2);
  assert.equal(monthlyPointsFor(club, second.id, month, "add", scope).statement?.monthlyPointEdits?.length, 1);
  assert.equal(scoreFor(club, first.id, month).committeePoints?.tt, 1.25);
  assert.equal(scoreFor(club, second.id, month).committeePoints?.tt, 2.25);
  assert.ok(scoreDetails(club, second, { month }).lines.some(line => line.reason === "Tổng mới 2" && line.date === "2026-12-12"));

  applyAction(club, admin, "saveMonthlyPointsBatch", { ...batch, mode: "deduct", scope: "", operationId: "batch-common-deduction",
    rows: rows.map(row => ({ ...row, amount: 0.5, expectedRevision: "[]" })) });
  assert.equal(scoreFor(club, first.id, month).activityPoints.deduction, -0.5);
  assert.equal(scoreFor(club, second.id, month).activityPoints.deduction, -0.5);
  applyAction(club, admin, "saveMonthlyPointsBatch", { ...batch, scope: "initiative", operationId: "batch-count-initiative",
    rows: rows.map(row => ({ ...row, amount: 2, reason: "", expectedRevision: "[]" })) });
  assert.equal(monthlyPointsFor(club, second.id, month, "add", "initiative").quantity, 2);
  const clear = { ...batch, operationId: "batch-clear-one-total", rows: [{ memberId: first.id, clear: true,
    expectedRevision: monthlyPointsFor(club, first.id, month, "add", scope).revision }] };
  applyAction(club, admin, "saveMonthlyPointsBatch", clear);
  applyAction(club, admin, "saveMonthlyPointsBatch", clear);
  assert.equal(monthlyPointsFor(club, first.id, month, "add", scope).hasSaved, false);
  assert.equal(monthlyPointsFor(club, second.id, month, "add", scope).points, 2.25);
  assert.ok(club.logs.some(log => log.text.includes("Xóa tổng điểm cộng tháng")));
  t.mock.timers.setTime(Date.parse("2027-01-15T00:00:01+07:00"));
  assert.throws(() => applyAction(club, admin, "saveMonthlyPointsBatch", batch), /đã khóa/);
});

test("Month and semester details expose editable manual records to BĐH and preserve each record's scope", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-12T20:00:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  const month = "2026-11", date = "2026-11-28", memberId = member.id;
  applyAction(club, admin, "saveManualActivity", { memberId, month, date, kind: "special", points: 2,
    entryId: "detail-manual-credit", previousEntryId: null, note: "Hỗ trợ nhóm" });
  applyAction(club, admin, "deductPoints", { memberId, month, date, points: 1, id: "detail-manual-deduction", reason: "Trừ chung" });
  applyAction(club, admin, "saveMonthlyPoints", { memberId, month: "2026-12", mode: "add", scope: "tt", points: 0.75,
    expectedRevision: "[]", operationId: "detail-monthly-entry", reason: "Điểm ban" });

  const details = scoreDetails(club, member, { month }, true);
  const edits = details.lines.flatMap(line => line.edits ?? []);
  const credit = edits.find(edit => edit.kind === "manual");
  const deduction = edits.find(edit => edit.kind === "deduction");
  assert.ok(credit && deduction);
  assert.equal(credit.amount, 2);
  assert.equal(deduction.amount, 1);
  assert.ok(scoreDetails(club, member, { month }).lines.every(line => line.edits === undefined));
  const semester = { from: month, through: "2026-12" };
  const report = scoreDetails(club, member, semester, true);
  assert.equal(report.points, semesterScores(club, semester.from, semester.through).rows.find(row => row.memberId === memberId)?.points);
  assert.ok(report.lines.some(line => line.month === "2026-12" && line.edits?.some(edit => edit.kind === "monthly" && edit.scope === "tt")));
  assert.ok(report.lines.some(line => line.month === month && line.edits?.some(edit => edit.kind === "deduction")));

  const update = { memberId, month, date, points: 0.5, replacesId: deduction.id, expectedCreatedAt: deduction.revision,
    reason: "Cập nhật khoản trừ chung", id: "detail-update-deduction" };
  assert.throws(() => applyAction(club, user, "deductPoints", update), /BĐH/);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...update, expectedCreatedAt: "stale" }), /đã thay đổi/);
  applyAction(club, admin, "deductPoints", update);
  applyAction(club, admin, "deductPoints", update);
  applyAction(club, admin, "saveManualActivity", { memberId, month, date, kind: "special", points: 3,
    previousEntryId: credit.id, expectedUpdatedAt: credit.revision, note: "Cập nhật hỗ trợ nhóm" });
  const revised = scoreDetails(club, member, { month }, true);
  assert.equal(revised.points, 2.5);
  assert.equal(club.pointDeductions?.length, 2);
  assert.ok(revised.lines.some(line => line.edits?.some(edit => edit.kind === "deduction" && edit.amount === 0.5 && edit.date === date)));
  t.mock.timers.setTime(Date.parse("2026-12-15T08:00:00+07:00"));
  assert.ok(scoreDetails(club, member, { month }, true).lines.every(line => line.edits === undefined));
});

test("Editing a common monthly total replaces dated entries while keeping the month and latest edit date", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T10:15:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  const month = "2026-11";
  for (const [i, date] of ["2026-11-03", "2026-11-24"].entries()) {
    const fields = { memberId: member.id, month, date, points: 0.5, reason: "Điểm ghi theo ngày" };
    applyAction(club, admin, "addPoints", { ...fields, id: `dated-add-${i}` });
    applyAction(club, admin, "deductPoints", { ...fields, id: `dated-deduct-${i}` });
  }
  const action = "saveMonthlyCommonPoints";
  const first = { memberId: member.id, month, mode: "add", points: 2.5, reason: "Điểm chung tháng",
    operationId: "monthly-add-1", expectedRevision: monthlyPointsFor(club, member.id, month, "add").revision };
  assert.throws(() => applyAction(club, user, action, first), /Chỉ BĐH/);
  applyAction(club, admin, action, first);
  applyAction(club, admin, action, first);
  const deduction = { ...first, mode: "deduct", points: 0.75, operationId: "monthly-deduct-1",
    expectedRevision: monthlyPointsFor(club, member.id, month, "deduct").revision };
  applyAction(club, admin, action, deduction);
  t.mock.timers.setTime(Date.parse("2026-12-10T12:30:00+07:00"));
  assert.throws(() => applyAction(club, admin, action, { ...first, operationId: "monthly-add-stale" }), /vừa thay đổi/);
  applyAction(club, admin, action, { ...first, points: 3, reason: "Tổng tháng đã sửa", operationId: "monthly-add-2",
    expectedRevision: monthlyPointsFor(club, member.id, month, "add").revision });
  applyAction(club, admin, action, first);
  assert.equal(club.manualActivities?.length, 3);
  assert.equal(club.pointDeductions?.length, 3);
  assert.equal(scoreFor(club, member.id, month).activityPoints.special, 3);
  assert.equal(scoreFor(club, member.id, month).activityPoints.deduction, -0.75);
  assert.equal(scoreFor(club, member.id, "2026-12").activityPoints.special, 0);
  assert.equal(weeklyScoreFor(club, member.id, weekId("2026-11-03")).activityPoints.special, 0.5);
  assert.deepEqual(scoreDetails(club, member, { month }).lines.filter(row => ["Điểm riêng", "Điểm trừ"].includes(row.label)),
    [{ label: "Điểm riêng", points: 3, date: "2026-12-10", reason: "Tổng tháng đã sửa" },
      { label: "Điểm trừ", points: -0.75, date: "2026-12-09", reason: "Điểm chung tháng" }]);
  const { buffer } = await makeReport(club, month);
  const excel = new ExcelJS.Workbook();
  await excel.xlsx.load(buffer as any);
  const details = excel.getWorksheet("Chi tiết hoạt động");
  assert.equal(details?.actualRowCount, 5);
  assert.match(JSON.stringify(details?.getSheetValues()), /10\/12\/2026 12:30/);
});

test("Monthly totals are independent for each committee and preserve the last edit in reports", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T10:15:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  member.committees = ["cm"];
  const month = "2026-11";
  const fields = { memberId: member.id, month, date: "2026-11-10", points: 0.5, reason: "Điểm tháng trước" };
  applyAction(club, admin, "addPoints", { ...fields, committee: "cm", id: "legacy-committee-cm" });
  applyAction(club, admin, "addPoints", { ...fields, committee: "tt", id: "legacy-committee-tt" });
  applyAction(club, admin, "addPoints", { ...fields, id: "legacy-common" });
  applyAction(club, admin, "deductPoints", { ...fields, committee: "tt", id: "legacy-deduction-tt" });
  const save = (mode: "add" | "deduct", points: number, reason: string, operationId: string) =>
    applyAction(club, admin, "saveMonthlyPoints", {
      memberId: member.id, month, committee: "tt", mode, points, reason, operationId,
      expectedRevision: monthlyPointsFor(club, member.id, month, mode, "tt").revision,
    });
  assert.equal(monthlyPointsFor(club, member.id, month, "add", "tt").points, 0.5);
  save("add", 2, "Cộng ban theo tháng", "monthly-committee-add");
  save("deduct", 0.75, "Trừ ban theo tháng", "monthly-committee-deduct");
  assert.deepEqual(scoreFor(club, member.id, month).committeePoints, { cm: 0.5, tt: 2 });
  assert.equal(scoreFor(club, member.id, month).activityPoints.deduction, -0.75);
  const original = monthlyPointsFor(club, member.id, month, "add", "tt").statement;
  t.mock.timers.setTime(Date.parse("2026-12-10T12:30:00+07:00"));
  save("add", 1.25, "Đã sửa tổng điểm ban", "monthly-committee-edit");
  save("deduct", 0, "Bỏ khoản điểm trừ", "monthly-committee-clear");
  const edited = monthlyPointsFor(club, member.id, month, "add", "tt");
  assert.equal(edited.statement?.id, original?.id);
  assert.equal(edited.statement?.monthlyPointEdits?.length, 2);
  assert.equal(edited.recordedAt, "2026-12-10T05:30:00.000Z");
  assert.deepEqual(scoreFor(club, member.id, month).committeePoints, { cm: 0.5, tt: 1.25 });
  assert.equal(scoreFor(club, member.id, month).activityPoints.special, 0.5);
  assert.equal(scoreFor(club, member.id, "2026-12").committeePoints, undefined);
  assert.throws(() => applyAction(club, admin, "addPoints", { ...fields, committee: "tt", id: "late-legacy-committee" }),
    /Cập nhật tổng điểm/);
  assert.deepEqual(scoreDetails(club, member, { month }).lines.filter(row => row.label === "Điểm theo ban · Truyền thông"),
    [{ label: "Điểm theo ban · Truyền thông", points: 1.25, date: "2026-12-10", reason: "Đã sửa tổng điểm ban" }]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  assert.match(JSON.stringify(book.getWorksheet("Chi tiết hoạt động")?.getSheetValues()), /Đã sửa tổng điểm ban.+10\/12\/2026 12:30/);
});

test("Monthly personal points keep the existing award total and have a separate deduction total", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T10:15:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  const month = "2026-11";
  const fields = { memberId: member.id, month, date: "2026-11-08", points: 0.5, reason: "Điểm riêng đã ghi" };
  applyAction(club, admin, "addPoints", { ...fields, id: "legacy-personal-extra" });
  assert.equal(monthlyPointsFor(club, member.id, month, "add", "personal").points, 0.5);
  const save = (scope: MonthlyPointScope, mode: "add" | "deduct", points: number, operationId: string, reason: string) =>
    applyAction(club, admin, "saveMonthlyPoints", {
      memberId: member.id, month, scope, mode, points, operationId, reason,
      expectedRevision: monthlyPointsFor(club, member.id, month, mode, scope).revision,
    });
  save("personal", "add", 1.25, "personal-extra-first", "Đã kiểm tra tổng điểm riêng");
  save("", "deduct", .25, "common-deduction", "Điểm trừ chung");
  save("tt", "deduct", .5, "committee-deduction", "Điểm trừ ban Truyền thông");
  save("personal", "deduct", .75, "personal-deduction", "Điểm trừ riêng tháng");
  t.mock.timers.setTime(Date.parse("2026-12-10T12:30:00+07:00"));
  save("personal", "deduct", 1, "personal-deduction-edited", "Sửa tổng điểm trừ riêng");
  assert.equal(monthlyPointsFor(club, member.id, month, "deduct").points, .25);
  assert.equal(monthlyPointsFor(club, member.id, month, "deduct", "tt").points, .5);
  const personal = monthlyPointsFor(club, member.id, month, "deduct", "personal");
  assert.equal(personal.points, 1);
  assert.equal(personal.statement?.monthlyPointEdits?.length, 2);
  assert.equal(scoreFor(club, member.id, month).activityPoints.special, 1.25);
  assert.equal(scoreFor(club, member.id, month).activityPoints.deduction, -1.75);
  assert.deepEqual(scoreDetails(club, member, { month }).lines.find(row => row.label === "Điểm trừ · Điểm riêng"),
    { label: "Điểm trừ · Điểm riêng", points: -1, date: "2026-12-10", reason: "Sửa tổng điểm trừ riêng" });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  assert.match(JSON.stringify(book.getWorksheet("Chi tiết hoạt động")?.getSheetValues()),
    /Điểm trừ · Điểm riêng.+Điểm riêng tháng.+Sửa tổng điểm trừ riêng.+10\/12\/2026 12:30/);
});

test("A monthly criterion total replaces dated counts while deductions use common or committee totals", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T10:15:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  member.committees = ["cm"];
  const month = "2026-11";
  const legacy = { memberId: member.id, month, kind: "initiative", date: "2026-11-10", quantity: 2, note: "Lượt cũ" };
  applyAction(club, admin, "saveManualActivity", legacy);
  applyAction(club, admin, "saveManualActivity", { ...legacy, date: "2026-11-25", quantity: 3 });
  assert.equal(monthlyPointsFor(club, member.id, month, "add", "initiative").quantity, 5);
  const add = (scope: MonthlyPointScope, mode: "add" | "deduct", amount: { points?: number; quantity?: number }, operationId: string) =>
    applyAction(club, admin, "saveMonthlyPoints", { memberId: member.id, month, mode, scope, reason: "Đã kiểm tra tiêu chí", operationId,
      expectedRevision: monthlyPointsFor(club, member.id, month, mode, scope).revision, ...amount });
  add("initiative", "add", { quantity: 4 }, "monthly-initiative-1");
  assert.throws(() => add("initiative", "deduct", { points: 0.5 }, "monthly-initiative-deduct"), /trừ điểm chung, theo ban hoặc điểm riêng/);
  add("", "deduct", { points: 0.5 }, "monthly-common-deduct");
  add("", "add", { points: 0.75 }, "monthly-direct-points");
  add("sk", "add", { points: 0.25 }, "monthly-scoped-other-committee");
  const criterion = { id: "test-monthly-criterion", name: "Viết tài liệu", startsOn: "2026-11-20", pointsPerOccurrence: 0.25 };
  club.scoreCriteria = [criterion];
  const custom = criterionPointScope(criterion.id);
  add(custom, "add", { quantity: 3 }, "monthly-custom-add");
  assert.throws(() => add(custom, "deduct", { points: 0.25 }, "monthly-custom-deduct"), /trừ điểm chung, theo ban hoặc điểm riêng/);
  add("sk", "deduct", { points: 0.25 }, "monthly-committee-deduct");
  const score = scoreFor(club, member.id, month);
  assert.equal(score.activityCounts.initiative, 4);
  assert.equal(score.activityPoints.initiative, 4 * activityRate(club, "initiative", legacy.date));
  assert.equal(score.activityPoints.deduction, -0.75);
  assert.equal(score.activityPoints.special, 0.75);
  assert.equal(score.committeePoints?.sk, 0.25);
  assert.equal(score.criterionCounts[criterion.id], 3);
  assert.equal(score.criterionPoints[criterion.id], 0.75);
  assert.equal(weeklyScoreFor(club, member.id, weekId(legacy.date)).activityCounts.initiative, 2);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", legacy), /Cập nhật tổng điểm/);
  assert.throws(() => add("criterion:missing-criterion", "deduct", { points: 0.5 }, "monthly-invalid-criterion"), /trừ điểm chung, theo ban hoặc điểm riêng/);
  t.mock.timers.setTime(Date.parse("2026-12-10T12:30:00+07:00"));
  add("initiative", "add", { quantity: 0 }, "monthly-initiative-reset");
  const corrected = scoreFor(club, member.id, month);
  assert.equal(corrected.activityCounts.initiative, 0);
  assert.equal(corrected.activityPoints.initiative, 0);
  assert.equal(scoreFor(club, member.id, "2026-12").activityPoints.initiative, 0);
  assert.equal(monthlyPointsFor(club, member.id, month, "add", "initiative").recordedAt, "2026-12-10T05:30:00.000Z");
  const details = scoreDetails(club, member, { month }).lines;
  assert.ok(details.some(line => line.label === "Điểm trừ" && line.points === -0.5));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  assert.match(JSON.stringify(book.getWorksheet("Chi tiết hoạt động")?.getSheetValues()), /Sáng kiến.+10\/12\/2026 12:30/);
});

test("Clearing monthly points removes the active amount and note without bringing back dated entries", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T10:15:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  const month = "2026-11";
  const dated = { memberId: member.id, month, date: "2026-11-08", points: .5, reason: "Lý do trước khi ghi tổng" };
  applyAction(club, admin, "addPoints", { ...dated, id: "clear-dated-addition" });
  applyAction(club, admin, "deductPoints", { ...dated, id: "clear-dated-deduction" });
  applyAction(club, admin, "saveManualActivity", { ...dated, kind: "initiative", quantity: 2, note: "Lượt trước khi xóa" });

  const request = (mode: "add" | "deduct", scope: MonthlyPointScope, operationId: string) => ({
    memberId: member.id, month, mode, scope, operationId,
    expectedRevision: monthlyPointsFor(club, member.id, month, mode, scope).revision,
  });
  const save = (data: Record<string, unknown>) => applyAction(club, admin, "saveMonthlyPoints", data);
  save({ ...request("add", "personal", "clear-add-before"), points: 2.25, reason: "Tổng cộng cần xóa" });
  save({ ...request("deduct", "", "clear-deduct-before"), points: 0, reason: "Tạm hủy khoản trừ" });
  save({ ...request("deduct", "tt", "keep-other-scope"), points: .75, reason: "Trừ theo ban" });
  assert.equal(monthlyPointsFor(club, member.id, month, "deduct").hasSaved, true);

  const clearAward = { ...request("add", "personal", "clear-award-total"), clear: true };
  assert.throws(() => save({ ...clearAward, expectedRevision: "stale" }), /vừa thay đổi/);
  save(clearAward);
  save(clearAward);
  assert.throws(() => save({ ...clearAward, clear: false, points: 0, reason: "Tổng bằng không" }), /nội dung khác/);
  save({ ...request("deduct", "", "clear-common-total"), clear: true });
  save({ ...request("add", "initiative", "clear-count-total"), clear: true });

  const award = monthlyPointsFor(club, member.id, month, "add", "personal");
  const deduction = monthlyPointsFor(club, member.id, month, "deduct");
  for (const cleared of [award, deduction, monthlyPointsFor(club, member.id, month, "add", "initiative")]) {
    assert.equal(cleared.hasSaved, false);
    assert.equal(cleared.recordedAt, undefined);
    assert.equal(cleared.reason, "");
    assert.equal(cleared.points, 0);
  }
  assert.equal(award.statement?.monthlyPointEdits?.length, 2);
  assert.equal(scoreFor(club, member.id, month).activityPoints.special, 0);
  assert.equal(scoreFor(club, member.id, month).activityCounts.initiative, 0);
  assert.equal(scoreFor(club, member.id, month).activityPoints.deduction, -.75);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  const details = JSON.stringify(book.getWorksheet("Chi tiết hoạt động")?.getSheetValues());
  assert.doesNotMatch(details, /Tổng cộng cần xóa|Tạm hủy khoản trừ|Lý do trước khi ghi tổng|Lượt trước khi xóa/);
  assert.match(details, /Trừ theo ban/);

  save({ ...request("add", "personal", "award-after-clear"), points: 1.5, reason: "Ghi lại tổng điểm" });
  assert.equal(monthlyPointsFor(club, member.id, month, "add", "personal").hasSaved, true);
  assert.equal(scoreFor(club, member.id, month).activityPoints.special, 1.5);
});

test("Monthly point entry accepts dates in a closed week and exports each dated reason", async t => {
  const now = Date.parse("2026-12-08T10:15:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now });
  const club = fixture();
  const month = "2026-11";
  const first = { memberId: "a1", month, kind: "special", date: "2026-11-03", time: "08:45", points: 0.25,
    note: "Hỗ trợ buổi đầu", entryId: "november-add-01" };
  const second = { ...first, date: "2026-11-28", time: "16:30", points: 1.5, note: "Hỗ trợ buổi cuối", entryId: "november-add-02" };
  assert.equal(canEditWeeklyScore(weekId(first.date)), false);
  applyAction(club, admin, "saveManualActivity", first);
  applyAction(club, admin, "saveManualActivity", first);
  applyAction(club, admin, "saveManualActivity", second);
  assert.equal(club.manualActivities?.length, 2);
  assert.throws(() => applyAction(club, user, "saveManualActivity", first), /BĐH/);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...first, month: "2026-12" }), /nằm trong tháng/);
  const old = club.manualActivities![0];
  const edit = { ...first, points: 0.5, entryId: "november-edit-01", previousEntryId: old.id, expectedUpdatedAt: old.updatedAt };
  t.mock.timers.setTime(now + 1000);
  applyAction(club, admin, "saveManualActivity", edit);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...edit, points: 0.75 }), /vừa được cập nhật/);
  const deduction = { memberId: "a1", month, date: "2026-11-04", time: "18:00", id: "november-deduct-01",
    reason: "Khoản trừ tháng 11", points: 0.25 };
  applyAction(club, admin, "deductPoints", deduction);
  assert.equal(scoreFor(club, "a1", month).points, 1.75);

  const { buffer } = await makeReport(club, month);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as Parameters<typeof book.xlsx.load>[0]);
  const sheet = book.getWorksheet("Chi tiết hoạt động")!;
  const headings = sheet.getRow(3).values as string[];
  const detail = sheet.getRows(4, sheet.rowCount)!.find(row => row.getCell(headings.indexOf("Ghi chú / lý do trừ điểm")).value === first.note)!;
  assert.equal(detail.getCell(headings.indexOf("Ngày hoạt động / tính điểm")).value, "03/11/2026");
  assert.equal(detail.getCell(headings.indexOf("Giờ thực tế")).value, "08:45");
  assert.equal(detail.getCell(headings.indexOf("Ngày giờ nhập (giờ Việt Nam)")).value, "08/12/2026 10:15");
  applyAction(club, admin, "cancelPointDeduction", { month, id: deduction.id, reason: "Hủy khoản trừ thử" });
  assert.equal(scoreFor(club, "a1", month).points, 2);
  t.mock.timers.setTime(Date.parse("2026-12-15T00:00:00+07:00"));
  assert.throws(() => applyAction(club, admin, "deductPoints", deduction), /Tháng này đã khóa/);
});

test("Signed point entry routes each amount by sign and keeps the exact reason", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-08T10:15:00+07:00") });
  const club = fixture();
  const fields = { memberId: "a1", month: "2026-12", date: "2026-12-08", time: "08:50", reason: "Điều chỉnh ngoài bảng" };
  const add = { ...fields, id: "signed-adding-01", points: 0.5 };
  const deduct = { ...fields, id: "signed-deduct-01", points: -0.25 };
  applyAction(club, admin, "recordSignedPoints", add);
  applyAction(club, admin, "recordSignedPoints", add);
  applyAction(club, admin, "recordSignedPoints", deduct);
  assert.equal(club.manualActivities?.length, 1);
  assert.equal(club.manualActivities?.[0].note, fields.reason);
  assert.equal(club.pointDeductions?.[0].reason, fields.reason);
  assert.equal(scoreFor(club, "a1", fields.month).points, 0.25);
  assert.throws(() => applyAction(club, admin, "recordSignedPoints", { ...add, points: -0.5 }), /đã dùng mã/);
  assert.throws(() => applyAction(club, admin, "recordSignedPoints", { ...add, points: 0 }), /khác 0/);
  const newAddition = { ...add, id: "separate-adding-01" };
  assert.throws(() => applyAction(club, admin, "addPoints", { ...newAddition, points: -0.5 }), /điểm cộng lớn hơn 0/);
  applyAction(club, admin, "addPoints", newAddition);
  applyAction(club, admin, "addPoints", newAddition);
  assert.equal(club.pointDeductions?.length, 1);
  assert.equal(scoreFor(club, "a1", fields.month).points, 0.75);
});

test("Historical unapproved registrations score zero and recorded absences and late rounds still count", async t => {
  const before = Date.parse("2026-12-08T10:00:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const club = fixture();
  const another = { ...user, userId: "other-activity", displayName: "Other" };
  const eventId = "automatic-absence-rounds";
  applyAction(club, admin, "createEvent", { ...eventData(eventId, 1), name: "Điểm danh sự kiện", startTime: "08:00", endTime: "11:00",
    scoringMode: "perRound", absencePointsPerRound: 0.25 });
  for (const identity of [user, another]) applyAction(club, identity, "registerEvent", { eventId });
  applyAction(club, admin, "saveEventRounds", { eventId, memberId: "a1", quantity: 3, previousQuantity: 0 });
  const event = club.events![0];
  const row = memberEventRegistrations(club, event.id, "a1")[0];
  const details = { id: row.id, previousResult: eventMemberResultVersion(event, [row]), lateRounds: 2 };
  assert.throws(() => applyAction(club, user, "setEventAttendanceDetails", details), /Chỉ BĐH/);
  applyAction(club, admin, "setEventAttendanceDetails", details);
  assert.throws(() => applyAction(club, admin, "setEventAttendanceDetails", {
    ...details, previousResult: eventMemberResultVersion(event, [row]), lateRounds: 4,
  }), /0 đến 3/);
  assert.equal(scoreFor(club, "a1", "2026-12").attendancePoints.lateCount, -1);
  assert.equal(scoreFor(club, "a1", "2026-12").lateCount, 2);
  assert.equal(scoreFor(club, "a1", "2026-12").activityPoints.event, 3);
  applyAction(club, admin, "setEventAttendanceDetails", {
    id: row.id, absenceRounds: 1, reason: "Vắng một lượt riêng", previousResult: eventMemberResultVersion(event, [row]),
  });
  delete row.absenceRecordedAt;
  assert.equal(eventAbsenceDeduction(club, event.id, "a1")?.absenceRounds, 1);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 1);
  assert.equal(eventAbsenceDeduction(club, event.id, "a2"), undefined);
  const after = Date.parse("2026-12-08T11:01:00+07:00");
  t.mock.timers.setTime(after);
  settleEndedEventRegistrations(club, after);
  const absentRows = memberEventRegistrations(club, event.id, "a2");
  const absent = () => eventAbsenceDeduction(club, event.id, "a2");
  assert.equal(registrationStatusLabel(absentRows[0]), "Không duyệt");
  assert.equal(absent(), undefined);
  assert.equal(scoreFor(club, "a2", "2026-12").activityPoints.deduction, 0);
  const amend = (absenceRounds: number) => applyAction(club, admin, "setEventAttendanceDetails", {
    id: absentRows[0].id, absenceRounds, previousResult: eventMemberResultVersion(event, absentRows),
  });
  amend(3);
  assert.equal(absent()?.absenceRounds, 3);
  assert.equal(scoreFor(club, "a2", "2026-12").activityPoints.deduction, -3);
  amend(0);
  assert.equal(absent(), undefined);
  amend(2);
  assert.equal(scoreFor(club, "a2", "2026-12").activityPoints.deduction, -2);
  assert.equal(club.pointDeductions?.length ?? 0, 0);
  applyAction(club, admin, "saveEventRounds", { eventId, memberId: "a2", quantity: 1, previousQuantity: 0,
    previousResult: eventMemberResultVersion(event, absentRows), reason: "Xác nhận tham gia" });
  assert.equal(absent(), undefined);
  assert.equal(scoreFor(club, "a2", "2026-12").points, 1);
  const { buffer } = await makeReport(club, "2026-12");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as Parameters<typeof book.xlsx.load>[0]);
  const scores = book.getWorksheet("Điểm")!;
  const headings = scores.getRow(3).values as string[];
  const first = scores.getRows(4, scores.rowCount)!.find(row => row.getCell(2).value === "ACT001")!;
  assert.equal(first.getCell(headings.indexOf("Điểm trừ đi muộn")).value, 1);
  assert.match(String(first.getCell(headings.indexOf("Lý do")).value), /Đi muộn.*ĐIỂM DANH SỰ KIỆN/);
  applyAction(club, admin, "settings", { rule: { month: "2026-12", A: 10, B: 2, C: 5, D: 0.75 } });
  assert.equal(scoreFor(club, "a1", "2026-12").attendancePoints.lateCount, -1.5);
  assert.equal(scoreFor(club, "a1", "2026-12").activityPoints.deduction, -1);
});

test("An absence deduction override applies only to that member and event", async t => {
  const date = "2026-12-09";
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(date + "T12:00:00+07:00") });
  const club = fixture();
  const week = weekId(date);
  const at = new Date().toISOString();
  const [member, other] = club.members.slice(1);
  member.committees = ["cs"];
  other.committees = ["cs"];
  const event = createEvent(club, { ...eventData("event-absence-override", 0.25, date, date), scoringMode: "perRound" });
  const anotherEvent = createEvent(club, { ...eventData("different-event-absence", 0.25, date, date), name: "Sự kiện khác", scoringMode: "perRound" });
  club.activityRegistrations = ([
    { eventId: event.id, memberId: member.id, quantity: 2, status: "confirmed" },
    { eventId: event.id, memberId: other.id, quantity: 0, status: "declined" },
    { eventId: anotherEvent.id, memberId: member.id, quantity: 0, status: "declined" },
  ] as const).map((row, index) => ({
    ...row, id: "absence-override-" + index, kind: "event",
    date, week, note: "", submittedAt: at, absenceRounds: 1, absenceRecordedAt: at,
  }));
  const period = { month: "2026-12" };
  const points = (label: string, person = member) => scoreDetails(club, person, period).lines.find(line => line.label === label)?.points;
  const target = `Vắng sự kiện · ${event.name}`;
  const otherEvent = `Vắng sự kiện · ${anotherEvent.name}`;
  assert.equal(points(target), -2);
  club.pointDeductions = [{ ...eventAbsenceDeduction(club, event.id, member.id)!, eventAbsenceRateOverride: 1 }];
  assert.equal(points(target), -1);
  assert.equal(points(event.name), 0.5);
  assert.equal(points(target, other), -2);
  assert.equal(points(otherEvent), -2);

  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, period.month)).buffer);
  const details = book.getWorksheet("Chi tiết hoạt động")!;
  const row = details.getRows(2, details.rowCount)!.find(item =>
    item.getCell(3).value === member.studentId && item.getCell(9).value === "Vắng" && String(item.getCell(10).value).includes(event.name));
  assert.equal(row?.getCell(8).value, -1);
});

test("Peer support moves back to rates, restores November counts and preserves each recorded rate in reports", async () => {
  const club = fixture();
  const criterion = { id: "custom-peer-support", name: "Hỗ trợ đồng đẳng", pointsPerOccurrence: 0.5, startsOn: "2026-12-07" };
  club.scoreCriteria = [criterion, { id: "tech-support", name: "Hỗ trợ kỹ thuật", pointsPerOccurrence: 1, startsOn: "2026-12-07" }];
  club.retiredRatedActivities = { ddv: "2026-12-07" };
  const row = (date: string, fields: Partial<ManualActivity> = {}): ManualActivity => ({
    id: `peer-${date}`, memberId: "a1", kind: "ddv", date, week: weekId(date), quantity: 1,
    note: "Ghi nhận hỗ trợ", updatedAt: date, updatedBy: "a0", ...fields,
  });
  club.manualActivities = [
    row("2026-10-18"),
    row("2026-11-26", { quantity: 2, voidedByCriterionRetirement: true }),
    row("2026-12-02"),
    row("2026-12-07", { quantity: 3, kind: "criterion", criterionId: criterion.id }),
  ];
  const now = new Date("2026-12-07T20:00:00+07:00");
  assert.equal(restorePeerSupportCriterion(club, now), true);
  assert.equal(restorePeerSupportCriterion(club, now), false);
  assert.ok(activeRatedActivities(club).includes("ddv"));
  assert.deepEqual(activeScoreCriteria(club, "2026-12-07").map(item => item.id), ["tech-support"]);
  assert.equal(rulesFor(club, "2026-12").activities?.ddv, 0.5);
  assert.equal(scoreFor(club, "a1", "2026-10").criterionPoints[retiredScoreCriteriaKey], 5);
  assert.equal(scoreFor(club, "a1", "2026-11").activityPoints.ddv, 10);
  assert.equal(scoreFor(club, "a1", "2026-12").activityPoints.ddv, 6.5);
  assert.equal(scoreFor(club, "a1", "2026-12").activityCounts.ddv, 4);
  assert.equal(club.manualActivities[3].id, "peer-2026-12-07");
  assert.equal(club.manualActivities[3].note, "Ghi nhận hỗ trợ");

  for (const [month, count, points] of [["2026-11", 2, 10], ["2026-12", 4, 6.5]] as const) {
    const book = new ExcelJS.Workbook();
    const { buffer } = await makeReport(club, month, "2026-12-07");
    await book.xlsx.load(buffer);
    for (const [name, label, expected] of [
      ["Lượt", "Hỗ trợ đồng đẳng", count], ["Điểm", "Điểm hỗ trợ đồng đẳng", points],
    ] as const) {
      const sheet = book.getWorksheet(name)!;
      const headers = sheet.getRow(3).values as string[];
      const column = headers.indexOf(label);
      assert.ok(column > 0);
      assert.equal(sheet.getCell(4, column).value, expected);
    }
  }
});

const resultVersion = (club: ReturnType<typeof fixture>, eventId: string, memberId: string) =>
  eventMemberResultVersion(club.events!.find(event => event.id === eventId)!, memberEventRegistrations(club, eventId, memberId));

test("Event registration status is public to team members while other people's evidence remains private", () => {
  const club = fixture();
  const event = createEvent(club);
  const base = {
    memberId: "a2", date: event.endDate, week: weekId(event.endDate), kind: "event" as const, eventId: event.id,
    quantity: 1, note: "Private registration note", submittedAt: "2026-12-01T12:30:00Z",
    decision: "Private decision", evidence: { id: "secret-photo", linkUrl: "https://example.org/private", submittedAt: 1 },
  };
  club.activityRegistrations = [
    { ...base, id: "confirmed", status: "confirmed" },
    { ...base, id: "pending", status: "pending" },
    { ...base, id: "declined", status: "declined", memberId: "a1" },
    { ...base, id: "withdrawn", status: "withdrawn", memberId: "a1" },
    { ...base, id: "legacy", status: "confirmed", memberId: "a0" },
  ];
  const view = workspaceView(club, user, 1);
  assert.deepEqual(view.eventRoster?.[event.id], [
    { memberId: "a2", statuses: ["pending", "confirmed"] }, { memberId: "a1", statuses: ["declined"] },
  ]);
  assert.deepEqual(view.club.activityRegistrations?.map(row => row.memberId), ["a1", "a1"]);
});

test("Scoreboards display quarter-point increments and exact score formatting and inputs retain precision", () => {
  assert.deepEqual([1.25, -1.25, 0.125, 0.225, 1234.5, 0.1 + 0.2].map(formatScore),
    ["1.25", "-1.25", "0.125", "0.225", "1234.5", "0.3"]);
  assert.deepEqual([0, 0.124, 0.125, 0.225, 0.25, 0.374, 0.375, 0.5, 0.625, 0.75, 0.874, 0.875, 1, 1.25, 1.49].map(formatBoardScore),
    ["0", "0", "0.25", "0.25", "0.25", "0.25", "0.5", "0.5", "0.75", "0.75", "0.75", "1", "1", "1.25", "1.5"]);
  assert.deepEqual([0.124, -0.124, 0.225, -0.225, 0.25, -0.25, -0.75, 0.875].map(formatSignedBoardScore),
    ["0", "0", "+0.25", "-0.25", "+0.25", "-0.25", "-0.75", "+1"]);
  for (const value of ["1.25", "1,25", "  1,25  "]) assert.equal(parseScoreInput(value), 1.25);
  assert.equal(parseScoreInput(".25"), 0.25);
  assert.equal(parseScoreInput("1e-5"), 0.00001);
  for (const value of ["", "1,2.5", "-1.25", "0x10", null]) assert.ok(Number.isNaN(parseScoreInput(value)));
});

test("Score ranks are descending with deterministic ties and ten distinct monthly tiers", () => {
  const rows = [
    { memberId: "z", name: "Lan", points: -1 },
    { memberId: "c", name: "Bình", points: 2.75 },
    { memberId: "b", name: "An", points: 2.75 },
    { memberId: "a", name: "An", points: 2.75 },
    { memberId: "x", name: "Chi", points: 0 },
    { memberId: "top", name: "Vũ", points: 4 },
  ];
  const ranked = rankScoreRows(rows);
  assert.deepEqual(ranked.map(row => [row.memberId, row.rank]),
    [["top", 1], ["a", 2], ["b", 3], ["c", 4], ["x", 5], ["z", 6]]);
  assert.deepEqual(rows.map(row => row.memberId), ["z", "c", "b", "a", "x", "top"]);
  const tiers = Array.from({ length: 10 }, (_, i) => monthlyScoreTier(i + 1));
  assert.deepEqual(tiers.map(tier => tier?.label),
    ["Thách đấu", "Đại cao thủ", "Cao thủ", "Kim cương", "Lục bảo", "Bạch kim", "Vàng", "Bạc", "Đồng", "Sắt"]);
  assert.equal(new Set(tiers.map(tier => tier?.id)).size, 10);
  assert.equal(monthlyScoreTier(11), undefined);
});

test("Semester totals sum each monthly report across years and include members only for their eligible months", () => {
  const club = fixture();
  const [, member, newcomer] = club.members;
  newcomer.joined = "2027-01-01";
  const paused = { ...member, id: "paused", name: "Paused", active: false, left: "2026-12-31" };
  club.members.push(paused);
  club.rules = [
    { month: "2026-12", A: 1.25, B: 0, C: 0, D: 0 },
    { month: "2027-01", A: 2.75, B: 0, C: 0, D: 0 },
  ];
  club.schedules = [
    { month: "2026-12", published: true, shifts: [{
      id: "dec-duty", date: "2026-12-22", period: "am",
      assignments: [member, paused].map(person => ({ memberId: person.id, result: "completed" as const })),
    }] },
    { month: "2027-01", published: true, shifts: [{
      id: "jan-duty", date: "2027-01-05", period: "am",
      assignments: [member, newcomer].map(person => ({ memberId: person.id, result: "completed" as const })),
    }] },
  ];
  club.pointDeductions = [{
    id: "semester-deduction", memberId: member.id, week: "2027-01-04", date: "2027-01-05", points: 0.25,
    reason: "Điểm trừ thử", createdAt: "", createdBy: "a0",
  }];
  const result = semesterScores(club, "2026-12", "2027-01", "2027-01-31");
  assert.deepEqual(result.months, ["2026-12", "2027-01"]);
  assert.deepEqual(result.rows.map(row => [row.memberId, row.points, row.rank, row.byMonth]), [
    [member.id, 3.75, 1, { "2026-12": 1.25, "2027-01": 2.5 }],
    [newcomer.id, 2.75, 2, { "2027-01": 2.75 }],
    [paused.id, 1.25, 3, { "2026-12": 1.25 }],
  ]);
  assert.deepEqual(semesterScores(club, "2027-01", "2026-12").months, []);
  assert.equal(publishedSemesterScores(club), null);
  const range = { from: "2026-12", through: "2027-01" };
  assert.throws(() => applyAction(club, user, "setSemesterScoreRange", range), /BĐH/);
  assert.throws(() => applyAction(club, admin, "setSemesterScoreRange", { ...range, through: "2026-10" }), /khoảng tháng/);
  assert.throws(() => applyAction(club, admin, "setSemesterScoreRange", { ...range, through: "2032-01" }), /khoảng tháng/);
  applyAction(club, admin, "setSemesterScoreRange", range);
  assert.deepEqual(workspaceView(club, user, 2).club.semesterScoreRange, range);
  assert.deepEqual(publishedSemesterScores(club, "2027-01-31"), { range, ...result });
  assert.throws(() => applyAction(club, user, "unpublishSemesterScoreRange", range), /BĐH/);
  assert.throws(() => applyAction(club, admin, "unpublishSemesterScoreRange", { ...range, through: "2027-02" }), /vừa thay đổi/);
  applyAction(club, admin, "unpublishSemesterScoreRange", range);
  applyAction(club, admin, "unpublishSemesterScoreRange", range);
  assert.equal(publishedSemesterScores(club, "2027-01-31"), null);
  const hiddenForMember = workspaceView(club, user, 3).club;
  assert.equal(hiddenForMember.semesterScoreRange, undefined);
  assert.equal(hiddenForMember.semesterScoreDraft, undefined);
  assert.deepEqual(workspaceView(club, admin, 3).club.semesterScoreDraft, range);
  applyAction(club, admin, "setSemesterScoreRange", range);
  assert.equal(club.semesterScoreDraft, undefined);
  assert.deepEqual(publishedSemesterScores(club, "2027-01-31"), { range, ...result });
});

test("Multi-round events use the per-event multiplier for each approved round and keep reviews, photos and Excel aligned", async () => {
  const c = fixture();
  const data = { ...eventData("event-multiple", 1.75), participationMultiplier: 1.5, requiresEvidence: true };
  applyAction(c, admin, "createEvent", data);
  const event = c.events![0];
  for (const registrationId of ["first-round", "second-round", "second-round"]) {
    applyAction(c, user, "registerEvent", { eventId: event.id, registrationId });
  }
  const [first, second] = c.activityRegistrations!;
  assert.equal(c.activityRegistrations!.length, 2);
  const viewer = { ...user, userId: "other-activity" };
  assert.throws(() => applyAction(c, viewer, "registerEvent", { eventId: event.id, registrationId: first.id }), /đã được sử dụng/);
  first.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  second.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  const confirm = (id: string, photoId?: string) =>
    reviewEventRegistration(c, c.members[0], { id, confirmed: true }, () => {}, photoId);
  assert.throws(() => confirm(first.id, second.evidence!.id), /minh chứng/);
  confirm(second.id, second.evidence.id);
  assert.equal(activityPointsFor(c, second), 1.75);
  confirm(first.id, first.evidence.id);
  const direct = { eventId: event.id, registrationId: "third-round", memberId: first.memberId };
  applyAction(c, admin, "addEventParticipant", direct);
  applyAction(c, admin, "addEventParticipant", direct);
  const rounds = c.activityRegistrations!;
  assert.equal(rounds.length, 3);
  assert.equal(rounds[2].confirmedDirectly, true);
  assert.equal(rounds[2].evidence, undefined);
  assert.deepEqual(rounds.map(round => activityPointsFor(c, round)), [1.75, 2.63, 3.94]);
  const month = today().slice(0, 7);
  const weekScore = weeklyScoreFor(c, first.memberId, weekId());
  const monthScore = monthlyScoreboard(c, month).find(row => row.memberId === first.memberId);
  assert.equal(weekScore.points, 8.32);
  assert.equal(weekScore.activityPoints.event, 8.32);
  assert.equal(monthScore?.points, 8.32);
  assert.equal(monthScore?.activityPoints.event, 8.32);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(c, month)).buffer);
  assert.deepEqual([4, 5, 6].map(row => book.getWorksheet("Chi tiết hoạt động")!.getCell(row, 8).value), [1.75, 2.63, 3.94]);
  assert.equal(book.getWorksheet("Điểm")!.getCell("E4").value, 8.32);
  assert.throws(() => applyAction(c, admin, "editEvent", { ...data, participationMultiplier: null }), /nhiều lượt/);
  assert.throws(() => applyAction(c, admin, "editEvent", { ...data, points: 100000, participationMultiplier: 100000 }), /giới hạn/);
  applyAction(c, admin, "editEvent", { ...data, participationMultiplier: 2 });
  assert.equal(weeklyScoreFor(c, first.memberId, weekId()).points, 12.25);
  applyAction(c, admin, "reviewActivity", { id: rounds[2].id, confirmed: false, reason: "Ghi dư một lượt",
    previousResult: resultVersion(c, event.id, rounds[2].memberId) });
  assert.equal(weeklyScoreFor(c, first.memberId, weekId()).points, 5.25);
  applyAction(c, admin, "cancelEvent", { id: event.id });
  assert.equal(weeklyScoreFor(c, first.memberId, weekId()).points, 0);
});

test("The event's configured points are used once or multiplied by the recorded quantity in reports", async () => {
  const club = fixture();
  const single = { ...eventData("event-fixed-one", 0.45), scoringMode: "single", participationMultiplier: 10 };
  const perRound = { ...eventData("event-fixed-many", 0.3), scoringMode: "perRound" };
  assert.throws(() => applyAction(club, admin, "createEvent", { ...perRound, points: 0.333 }), /2 chữ số thập phân/);
  applyAction(club, admin, "createEvent", single);
  applyAction(club, admin, "createEvent", perRound);
  applyAction(club, user, "registerEvent", { eventId: single.id });
  applyAction(club, user, "registerEvent", { eventId: single.id });
  for (const registrationId of ["fixed-round-1", "fixed-round-2", "fixed-round-2", "fixed-round-3"]) {
    applyAction(club, user, "registerEvent", { eventId: perRound.id, registrationId });
  }
  const [one, rounds] = club.activityRegistrations!;
  assert.equal(club.activityRegistrations!.length, 2);
  applyAction(club, admin, "reviewActivity", { id: one.id, confirmed: true });
  assert.throws(() => applyAction(club, admin, "reviewActivity", { id: rounds.id, confirmed: true }), /tổng số lượt/);
  const count = { eventId: perRound.id, memberId: "a1", quantity: 3, previousQuantity: 0 };
  assert.throws(() => applyAction(club, user, "saveEventRounds", count), /Chỉ BĐH/);
  for (const quantity of [-1, 2.5, 10001]) {
    assert.throws(() => applyAction(club, admin, "saveEventRounds", { ...count, quantity }), /Số lượt/);
  }
  applyAction(club, admin, "saveEventRounds", count);
  applyAction(club, admin, "saveEventRounds", count);
  assert.throws(() => applyAction(club, admin, "saveEventRounds", { ...count, quantity: 8 }), /Số lượt đã thay đổi/);
  assert.equal(rounds.quantity, 3);
  assert.equal(club.events![0].participationMultiplier, undefined);
  assert.deepEqual([one, rounds].map(row => activityPointsFor(club, row)), [0.45, 0.9]);
  assert.throws(() => applyAction(club, admin, "editEvent", { ...perRound, scoringMode: "single" }), /nhiều lượt/);
  applyAction(club, admin, "editEvent", { ...perRound, points: undefined, location: "C1" });
  const month = today().slice(0, 7);
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityCounts.event, 4);
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityPoints.event, 1.35);
  assert.equal(monthlyScoreboard(club, month).find(row => row.memberId === "a1")?.points, 1.35);
  const direct = { eventId: perRound.id, memberId: "a2", quantity: 4, previousQuantity: 0 };
  applyAction(club, admin, "addEventParticipant", direct);
  applyAction(club, admin, "addEventParticipant", direct);
  assert.deepEqual(club.activityRegistrations!.filter(row => row.memberId === "a2").map(row => row.quantity), [4]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  const detail = book.getWorksheet("Chi tiết hoạt động")!;
  assert.deepEqual([4, 5, 6].map(row => [detail.getCell(row, 6).value, detail.getCell(row, 7).value, detail.getCell(row, 8).value]),
    [[1, 0.45, 0.45], [3, 0.3, 0.9], [4, 0.3, 1.2]]);
  applyAction(club, admin, "editEvent", { ...perRound, points: 0.4 });
  assert.equal(rounds.quantity, 3);
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityPoints.event, 1.65);
  applyAction(club, admin, "saveEventRounds", { ...count, previousQuantity: 3, quantity: 0, reason: "Nhập nhầm số lượt",
    previousResult: resultVersion(club, perRound.id, rounds.memberId) });
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityPoints.event, 0.45);
});

test("Older visit registrations keep their points until the total is reviewed once with an eligible photo", async () => {
  const club = fixture();
  const data = { ...eventData("event-batch-photo"), points: undefined, scoringMode: "perRound", requiresEvidence: true };
  applyAction(club, admin, "createEvent", data);
  const event = club.events![0];
  applyAction(club, user, "registerEvent", { eventId: event.id });
  const pending = club.activityRegistrations![0];
  pending.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  const count = { eventId: event.id, memberId: pending.memberId, quantity: 5, previousQuantity: 0 };
  assert.throws(() => applyAction(club, admin, "saveEventRounds", count), /duyệt minh chứng/);
  const approved = { ...pending, id: "old-visit-approved", status: "confirmed" as const, evidence: undefined };
  const secondPhoto = { ...pending, id: "old-visit-with-photo", evidence: { ...pending.evidence, id: crypto.randomUUID() } };
  club.activityRegistrations!.push(approved, secondPhoto);
  assert.equal(weeklyScoreFor(club, pending.memberId, weekId()).activityPoints.event, 0.25);
  assert.throws(() => reviewEventRegistration(club, club.members[0], { ...count, id: pending.id, confirmed: true }, () => {}, pending.evidence!.id), /đã thay đổi/);
  reviewEventRegistration(club, club.members[0], { ...count, id: pending.id, confirmed: true, previousQuantity: 1 }, () => {}, pending.evidence.id);
  assert.equal(pending.quantity, 5);
  assert.deepEqual(club.activityRegistrations!.slice(1).map(row => row.supersededBy), [pending.id, pending.id]);
  assert.equal(eventEvidenceView(secondPhoto, event, club.members[0]).canReview, false);
  assert.equal(eventEvidenceView(secondPhoto, event, club.members[0]).evidence?.id, secondPhoto.evidence.id);
  assert.equal(weeklyScoreFor(club, pending.memberId, weekId()).activityCounts.event, 5);
  assert.equal(weeklyScoreFor(club, pending.memberId, weekId()).activityPoints.event, 1.25);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, today().slice(0, 7))).buffer);
  const detail = book.getWorksheet("Chi tiết hoạt động")!;
  assert.equal(detail.actualRowCount, 4);
  assert.deepEqual([detail.getCell(4, 6).value, detail.getCell(4, 8).value], [5, 1.25]);
});

test("Correcting a per-round result declines every active visit for that member and retains proof for reapproval", () => {
  const club = fixture();
  const event = createEvent(club, { ...eventData("correct-event-rounds", 0.25), scoringMode: "perRound", requiresEvidence: true });
  const primary = register(club, event.id);
  primary.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  const memberId = primary.memberId;
  const rounds = { eventId: event.id, memberId };
  const previous = () => resultVersion(club, event.id, memberId);
  reviewEventRegistration(club, club.members[0], { id: primary.id, confirmed: true, quantity: 3, previousQuantity: 0 },
    () => {}, primary.evidence.id);
  const approved = { ...structuredClone(primary), id: "old-approved-round", quantity: 2 };
  const pending = { ...structuredClone(primary), id: "old-pending-round", status: "pending" as const, quantity: 1,
    evidence: { id: crypto.randomUUID(), submittedAt: Date.now() } };
  const other = register(club, event.id, { ...user, userId: "other-activity" });
  club.activityRegistrations!.push(approved, pending);
  const previousResult = previous();
  const action = { ...rounds, previousResult, reason: "Ghi nhận nhầm người tham gia" };
  assert.throws(() => applyAction(club, user, "declineEventParticipant", action), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, admin, "declineEventParticipant", { ...action, reason: {} }), /Lý do/);
  assert.throws(() => applyAction(club, admin, "declineEventParticipant", { ...action, previousResult: "stale" }), /vừa thay đổi/);
  assert.equal(recordedEventQuantity(memberEventRegistrations(club, event.id, memberId)), 5);
  applyAction(club, admin, "declineEventParticipant", action);
  applyAction(club, admin, "declineEventParticipant", action);
  assert.equal(primary.status, "declined");
  assert.equal(primary.decision, action.reason);
  assert.equal(recordedEventQuantity(memberEventRegistrations(club, event.id, memberId)), 0);
  assert.deepEqual([approved.supersededBy, pending.supersededBy, other.status], [primary.id, primary.id, "pending"]);
  assert.equal(eventEvidenceView(primary, event, club.members[0]).evidence?.status, "approved");
  assert.equal(eventEvidenceView(pending, event, club.members[0]).evidence?.id, pending.evidence.id);

  const reapprove = { ...rounds, quantity: 4, previousQuantity: 0, previousResult: previous() };
  assert.throws(() => applyAction(club, admin, "saveEventRounds", { ...reapprove, previousResult }), /vừa thay đổi/);
  applyAction(club, admin, "saveEventRounds", reapprove);
  assert.equal(primary.status, "confirmed");
  assert.equal(weeklyScoreFor(club, memberId, weekId()).activityPoints.event, 1);
  assert.equal(club.activityRegistrations!.length, 4);
  const edit = { ...rounds, quantity: 5, previousQuantity: 4, previousResult: previous(), reason: "Bổ sung số lượt đã kiểm tra" };
  applyAction(club, admin, "saveEventRounds", edit);
  applyAction(club, admin, "saveEventRounds", { ...edit, quantity: 4, previousQuantity: 5, previousResult: previous() });
  assert.throws(() => applyAction(club, admin, "saveEventRounds", edit), /vừa thay đổi/);
});

test("A finalized evidence result can be reopened with retained proof or an earlier direct confirmation", () => {
  const club = fixture();
  const event = createEvent(club, { ...eventData("correct-proof-result"), requiresEvidence: true });
  const row = register(club, event.id);
  const correction = () => ({ id: row.id, confirmed: true,
    previousResult: resultVersion(club, event.id, row.memberId) });
  assert.throws(() => applyAction(club, admin, "reviewActivity", correction()), /duyệt minh chứng/);
  row.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  reviewEventRegistration(club, club.members[0], { id: row.id, confirmed: false, reason: "Ảnh khó đọc" }, () => {}, row.evidence.id);
  applyAction(club, admin, "reviewActivity", correction());
  assert.equal(row.status, "confirmed");
  assert.equal(eventEvidenceView(row, event, club.members[0]).evidence?.status, "rejected");
  assert.equal(eventEvidenceView(row, event, club.members[0]).evidence?.reviewNote, "Ảnh khó đọc");

  applyAction(club, admin, "addEventParticipant", { eventId: event.id, memberId: "a2" });
  const direct = memberEventRegistrations(club, event.id, "a2")[0];
  const reviseDirect = (confirmed: boolean) => applyAction(club, admin, "reviewActivity", {
    id: direct.id, confirmed, previousResult: resultVersion(club, event.id, direct.memberId), reason: "Xác minh lại kết quả",
  });
  reviseDirect(false);
  assert.equal(direct.status, "declined");
  assert.equal(direct.evidence, undefined);
  assert.equal(direct.confirmedDirectly, true);
  reviseDirect(true);
  assert.equal(direct.status, "confirmed");
  assert.equal(weeklyScoreFor(club, "a2", weekId()).activityPoints.event, event.points);
});

test("Contribution events require an individual award on approval or direct addition and allow later adjustments", async () => {
  const club = fixture();
  const data = { ...eventData("event-contributions"), scoringMode: "contribution", requiresEvidence: true };
  applyAction(club, admin, "createEvent", data);
  const event = club.events![0];
  applyAction(club, user, "registerEvent", { eventId: event.id });
  const registration = club.activityRegistrations![0];
  const photoId = crypto.randomUUID();
  registration.evidence = { id: photoId, submittedAt: Date.now() };
  const review = { id: registration.id, confirmed: true };
  assert.throws(() => reviewEventRegistration(club, club.members[0], review, () => {}, photoId), /Nhập điểm đóng góp/);
  assert.throws(() => reviewEventRegistration(club, club.members[0], { ...review, contributionPoints: 1.234 }, () => {}, photoId), /Nhập điểm đóng góp/);
  const direct = { eventId: event.id, memberId: "a2" };
  assert.throws(() => applyAction(club, admin, "addEventParticipant", direct), /Nhập điểm đóng góp/);
  reviewEventRegistration(club, club.members[0], { ...review, contributionPoints: 0 }, () => {}, photoId);
  applyAction(club, admin, "addEventParticipant", { ...direct, contributionPoints: 2.15 });
  const edit = { id: registration.id, contributionPoints: 1.37, reason: "Đối chiếu lại đóng góp",
    previousResult: resultVersion(club, event.id, registration.memberId) };
  assert.throws(() => applyAction(club, user, "saveEventContribution", edit), /Chỉ BĐH/);
  applyAction(club, admin, "saveEventContribution", edit);
  const month = today().slice(0, 7);
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityPoints.event, 1.37);
  assert.equal(monthlyScoreboard(club, month).find(row => row.memberId === "a2")?.points, 2.15);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month)).buffer);
  const detail = book.getWorksheet("Chi tiết hoạt động")!;
  assert.deepEqual([4, 5].map(row => [detail.getCell(row, 7).value, detail.getCell(row, 8).value]), [["", 1.37], ["", 2.15]]);
  applyAction(club, admin, "cancelEvent", { id: event.id });
  assert.equal(weeklyScoreFor(club, "a1", weekId()).activityPoints.event, 0);
  assert.throws(() => applyAction(club, admin, "saveEventContribution", edit), /Chỉ chỉnh điểm/);
});

test("BĐH accounts can manage the workspace and are excluded from both scoreboards and all Excel sheets", async () => {
  const c = fixture();
  const event = createEvent(c);
  assert.throws(() => applyAction(c, admin, "registerEvent", { eventId: event.id }), /tài khoản thành viên/);
  assert.throws(() => applyAction(c, admin, "register", { status: "attending" }), /tài khoản thành viên/);
  applyAction(c, user, "registerEvent", { eventId: event.id });
  const row = c.activityRegistrations![0];
  applyAction(c, admin, "reviewActivity", { id: row.id, confirmed: true });
  const month = today().slice(0, 7), week = weekId();
  const owner = c.members[0];
  const legacy = { ...row, id: "old-admin-registration", memberId: owner.id };
  c.activityRegistrations!.push(legacy);
  assert.throws(() => applyAction(c, admin, "reviewActivity", { id: legacy.id, confirmed: true }), /tài khoản thành viên/);
  assert.ok(workspaceView(c, admin, 1).club.activityRegistrations?.every(item => item.memberId !== owner.id));
  c.schedules = [{ month, published: true, shifts: [{ id: "shift-admin", date: today(), period: "pm",
    assignments: [{ memberId: owner.id, result: "completed" }] }] }];
  const args = { memberId: owner.id, week, date: today(), kind: "special", points: 2 };
  assert.throws(() => applyAction(c, admin, "saveManualActivity", args), /tài khoản thành viên/);
  assert.throws(() => applyAction(c, admin, "deductPoints", { ...args, id: "exclude-admin", reason: "Điểm trừ" }), /tài khoản thành viên/);
  assert.equal(scoreFor(c, owner.id, month).points, 0);
  assert.ok(monthlyScoreboard(c, month).every(item => item.memberId !== owner.id));
  assert.ok(workspaceView(c, admin, 1).weeklyScores.every(item => item.memberId !== owner.id));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(c, month)).buffer);
  for (const sheet of book.worksheets) {
    assert.ok(!JSON.stringify(sheet.getSheetValues()).includes(owner.name));
    assert.ok(!JSON.stringify(sheet.getSheetValues()).includes(owner.studentId));
  }
  assert.equal(workspaceView(c, admin, 1).isAdmin, true);
});

test("Members see the same monthly totals as the admin report across a split week without receiving private records", () => {
  const club = fixture();
  const week = "2026-08-31";
  const note = "ghi chú nội bộ của người khác";
  const base = { week, kind: "committee" as const, committee: "cs" as const, quantity: 1, note, updatedAt: "", updatedBy: "a0" };
  club.manualActivities = [
    { ...base, id: "aug-peer", memberId: "a2", date: week, points: 5.25 },
    { ...base, id: "sep-mine", memberId: "a1", date: "2026-09-01", points: 3.5 },
    { ...base, id: "sep-peer", kind: "special", memberId: "a2", date: "2026-09-02", points: 6.75 },
  ];
  club.members[0].joined = "2026-09-01";
  club.members[2].committee = "cs";
  const oldBoardLabels = ["Cán sự", "Ban điều hành", "Ban ĐH"];
  for (const label of oldBoardLabels)
    club.logs.push({ at: "", actor: "BĐH", text: `Nhập Điểm theo ban: Other, ${label} · 5.25 điểm, ngày 2026-08-31 (tuần 2026-08-31)` });
  const stored = JSON.stringify(club);
  const august = monthlyScoreboard(club, "2026-08");
  const september = monthlyScoreboard(club, "2026-09");
  assert.deepEqual(august.map(r => [r.memberId, r.points, r.committeeNames]), [
    ["a1", 0, "Chưa phân ban"], ["a2", 5.25, "Điều hành"],
  ]);
  assert.deepEqual(september.map(r => [r.memberId, r.points]), [["a1", 3.5], ["a2", 6.75]]);
  assert.equal(weeklyScoreFor(club, "a2", week).points, 12);
  for (const row of september) {
    const report = scoreFor(club, row.memberId, "2026-09");
    assert.equal(row.points, report.points);
    assert.deepEqual(row.activityCounts, report.activityCounts);
    assert.deepEqual(row.activityPoints, report.activityPoints);
    assert.deepEqual(row.committeePoints, report.committeePoints);
    assert.deepEqual(row.criterionCounts, report.criterionCounts);
    assert.deepEqual(row.criterionPoints, report.criterionPoints);
    assert.deepEqual(row.attendancePoints, report.attendancePoints);
    assert.deepEqual(Object.keys(row).sort(), [
      "memberId", "name", "committeeNames", "points", "completed", "dutyMissed", "meetingMissed",
      "attended", "passed", "lateCount", "activityCounts", "activityPoints", "criterionCounts", "criterionPoints", "creditPoints", "attendancePoints",
      ...(report.committeePoints ? ["committeePoints"] : []),
    ].sort());
  }
  const published = JSON.stringify([...august, ...september]);
  for (const privateValue of [note, "ACT002", "other-activity", "aug-peer"]) assert.ok(!published.includes(privateValue));
  assert.equal(activityName(club, club.manualActivities[0]), "Điều hành");
  assert.equal(activityName(club, { kind: "committee", committee: "dh" }), "Điều hành");
  const boardLogs = workspaceView(club, admin, 1).club.logs.filter(log => log.text.startsWith("Nhập Điểm theo ban: Other,"));
  assert.equal(boardLogs.length, oldBoardLabels.length);
  assert.ok(boardLogs.every(log => log.text.includes("Other, Điều hành · 5.25 điểm")));
  assert.equal(workspaceView(club, { ...user, userId: "other-activity" }, 1).isAdmin, false);
  assert.equal(JSON.stringify(club), stored);
});

test("Weekly score details use each month's attendance rules and add up to the recorded total", () => {
  const club = fixture();
  const week = "2026-08-31";
  const memberId = "a1";
  club.rules = [
    { month: "2026-08", A: 1.25, B: 0, C: 0, D: 0.25 },
    { month: "2026-09", A: 2.25, B: 0.5, C: 0, D: 0.5, E: 0.5 },
  ];
  club.schedules = [
    { month: "2026-08", published: true, shifts: [{
      id: "aug-last", date: week, period: "am", assignments: [{ memberId, result: "completed", late: true }],
    }] },
    { month: "2026-09", published: true, shifts: [
      { id: "sep-first", date: "2026-09-01", period: "am", assignments: [{ memberId, result: "completed", late: true }] },
      { id: "sep-second", date: "2026-09-02", period: "am", assignments: [{ memberId, result: "unexcused" }] },
    ] },
  ];
  club.weeks = [{
    id: week, meetingDate: "2026-09-02", location: "Phòng họp", time: "18:00", cancelled: false, closed: true,
    entries: [{ memberId, status: "attending", reason: "", excused: false, absent: false, passed: true }],
  }];
  const score = weeklyScoreFor(club, memberId, week);
  assert.deepEqual(score.attendancePoints, {
    completed: 3.5, dutyMissed: -0.5, meetingMissed: 0, lateCount: -0.75, passed: 0.5,
  });
  assert.equal(score.attended, 1);
  assert.equal(score.points, 2.75);
  assert.equal(Object.values(score.attendancePoints).reduce((total, value) => total + value, 0), score.points);
});

test("Event location persists when older clients omit it and clears when the form sends an empty string", () => {
  const club = fixture();
  const data = eventData();
  applyAction(club, admin, "createEvent", { ...data, location: "  Hội trường C1  " });
  const event = club.events![0];
  assert.equal(event.location, "Hội trường C1");
  applyAction(club, admin, "editEvent", { ...data, name: "Ngày hội của Đội" });
  assert.equal(event.location, "Hội trường C1");
  applyAction(club, admin, "editEvent", { ...data, location: "" });
  assert.equal(event.location, "");
});

test("Event hours can be added to a date-only event, preserved by older forms and cleared independently", () => {
  const club = fixture();
  const data = eventData();
  applyAction(club, admin, "createEvent", data);
  const event = club.events![0];
  assert.equal(event.startTime, undefined);
  const expiresAt = eventEvidenceExpiry(event);
  applyAction(club, admin, "editEvent", { ...data, startTime: "08:30", endTime: "10:45" });
  applyAction(club, admin, "editEvent", { ...data, location: "Hội trường" });
  assert.deepEqual([event.startTime, event.endTime], ["08:30", "10:45"]);
  assert.equal(eventEvidenceExpiry(event), expiresAt);
  assert.ok(isEventOpen(event, data.endDate));
  applyAction(club, admin, "editEvent", { ...data, endTime: "" });
  assert.deepEqual([event.startTime, event.endTime], ["08:30", undefined]);
});

test("Event hours require a valid clock range and support events that run overnight", () => {
  const club = fixture();
  const data = eventData();
  assert.throws(() => applyAction(club, admin, "createEvent", { ...data, startTime: "24:00" }), /HH:mm/);
  assert.throws(() => applyAction(club, admin, "createEvent", { ...data, endTime: null }), /HH:mm/);
  const hours = { startTime: "23:45", endTime: "00:15" };
  assert.throws(() => applyAction(club, admin, "createEvent", { ...data, ...hours }), /giờ kết thúc phải từ giờ bắt đầu/);
  const nextDay = addDays(data.endDate, 1);
  applyAction(club, admin, "createEvent", { ...data, ...hours, endDate: nextDay });
  const event = club.events![0];
  assert.equal(event.endDate, nextDay);
  assert.deepEqual([event.startTime, event.endTime], ["23:45", "00:15"]);
  assert.throws(() => applyAction(club, admin, "editEvent", data), /giờ kết thúc phải từ giờ bắt đầu/);
  assert.equal(event.endDate, nextDay);
});

function createEvent(c:ReturnType<typeof fixture>, data: ReturnType<typeof eventData> & { requiresEvidence?: boolean; scoringMode?: "single" | "perRound" | "contribution" } = eventData()) {
 applyAction(c,admin,"createEvent",data);return c.events!.find(e=>e.id===data.id)!;
}

test("Event absences apply only to member registrations and can be corrected separately from points", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-07T03:00:00Z") });
  const club = fixture();
  const event = createEvent(club, { ...eventData("event-absence-01", .25), scoringMode: "perRound" });
  const other = { ...user, userId: "other-activity" };
  club.members.push({ ...club.members[2], id: "a3", userId: "direct-activity", studentId: "ACT003" });
  club.members.push({ ...club.members[2], id: "a4", userId: "unregistered-activity", studentId: "ACT004" });
  applyAction(club, user, "registerEvent", { eventId: event.id });
  applyAction(club, other, "registerEvent", { eventId: event.id });
  const registration = memberEventRegistrations(club, event.id, "a1")[0];
  assert.equal(registration.registeredByMember, true);
  delete registration.registeredByMember; // An existing member registration predates the origin field.
  applyAction(club, other, "withdrawActivity", { id: memberEventRegistrations(club, event.id, "a2")[0].id });
  applyAction(club, admin, "addEventParticipant", { eventId: event.id, memberId: "a3", quantity: 1, previousQuantity: 0 });
  applyAction(club, admin, "saveEventRounds", { eventId: event.id, memberId: "a3", quantity: 0, previousQuantity: 1,
    previousResult: resultVersion(club, event.id, "a3"), reason: "Sửa lại số lượt có mặt" });
  event.supportMemberIds = ["a3"];
  assert.equal(workspaceView(club, admin, 1).club.events?.[0].supportMemberIds, undefined);
  assert.equal(workspaceView(club, user, 1).club.events?.[0].supportMemberIds, undefined);
  const pick = { eventId: event.id, memberId: "a1" };
  const penalty = { ...pick, id: "event-absence-first", points: .5 };
  assert.throws(() => applyAction(club, admin, "deductPoints", penalty), /sau khi sự kiện kết thúc/);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0);

  t.mock.timers.setTime(Date.parse("2026-12-08T02:00:00Z"));
  assert.throws(() => applyAction(club, user, "withdrawActivity", {
    id: memberEventRegistrations(club, event.id, "a1")[0].id,
  }), /đã kết thúc|đang chờ xác nhận/);
  settleEndedEventRegistrations(club);
  for (const memberId of ["a2", "a3", "a4"])
    assert.throws(() => applyAction(club, admin, "deductPoints", { ...penalty, memberId }), /đã đăng ký/);
  assert.throws(() => applyAction(club, user, "deductPoints", penalty), /Chỉ BĐH/);
  const unscored = { ...pick, id: "event-absence-no-points", points: 0 };
  applyAction(club, admin, "deductPoints", unscored);
  assert.equal(eventAbsenceDeduction(club, event.id, "a1")?.id, unscored.id);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0);
  assert.ok(!workspaceView(club, other, 1).club.pointDeductions?.some(row => row.eventId === event.id));
  const scoring = { ...penalty, replacesId: unscored.id };
  applyAction(club, admin, "deductPoints", scoring);
  applyAction(club, admin, "deductPoints", scoring);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...scoring, id: "event-absence-duplicate" }), /đã thay đổi/);
  assert.equal(weeklyScoreFor(club, "a1", weekId(event.endDate)).activityPoints.deduction, -1);
  assert.equal(scoreFor(club, "a1", "2026-12").points, -1);
  assert.equal(scoreFor(club, "a2", "2026-12").points, 0);
  const personal = workspaceNotificationsFor(club, "a1").find(row => row.kind === "score" && row.eventId === event.id);
  assert.ok(personal?.kind === "score" && personal.change === -1);
  assert.equal(personal.changes?.[0].detail, event.name);
  assert.ok(!workspaceNotificationsFor(club, "a2").some(row => row.kind === "score" && row.eventId === event.id));

  const revision = { ...penalty, id: "event-absence-adjusted", replacesId: penalty.id, points: .75 };
  applyAction(club, admin, "deductPoints", revision);
  assert.equal(scoreFor(club, "a1", "2026-12").points, -1);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, "2026-12")).buffer);
  const summary = book.getWorksheet("Điểm")!;
  const row = summary.getRows(1, summary.rowCount)?.find(item => item.values.toString().includes("ACT001"));
  assert.ok(row?.values.toString().includes("Vắng sự kiện NGÀY HỘI C2"));
  applyAction(club, admin, "cancelEvent", { id: event.id });
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0);
  applyAction(club, admin, "restoreEvent", { id: event.id, cancelledAt: event.cancelledAt });
  assert.equal(scoreFor(club, "a1", "2026-12").points, -1);
  applyAction(club, admin, "cancelPointDeduction", { id: revision.id, reason: "Kiểm tra lại kết quả" });
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0);
  applyAction(club, admin, "deductPoints", { ...penalty, id: "event-absence-review" });

  applyAction(club, admin, "saveEventRounds", { ...pick, quantity: 2, previousQuantity: 0,
    previousResult: resultVersion(club, event.id, "a1"), reason: "Đã kiểm tra lại danh sách" });
  assert.equal(eventAbsenceDeduction(club, event.id, "a1"), undefined);
  assert.equal(scoreFor(club, "a1", "2026-12").points, .5);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...penalty, id: "event-attended-reject" }), /đã có lượt/);
  eraseEventFromHistory(club, event.id);
  removeEventNotices(club, event.id);
  assert.equal(club.pointDeductions?.length, 0);
  assert.ok(!workspaceNotificationsFor(club, "a1").some(row => row.kind === "score" && row.eventId === event.id));
});

test("A registered member with a recorded zero can be marked absent during a multi-day event", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-07T07:59:00+07:00") });
  const club = fixture();
  const schedule = { ...eventData("ongoing-absence-01", .25, "2026-12-07", "2026-12-09"), startTime: "08:00" };
  const event = createEvent(club, { ...schedule, scoringMode: "perRound" });
  const target = { eventId: event.id, memberId: "a1" };
  const absence = { ...target, id: "ongoing-absence-deduction", points: .25 };
  applyAction(club, user, "registerEvent", { eventId: event.id });
  const pendingResult = resultVersion(club, event.id, "a1");
  applyAction(club, admin, "saveEventRounds", { ...target, quantity: 0, previousQuantity: 0 });
  assert.throws(() => applyAction(club, admin, "deductPoints", absence), /sự kiện đang diễn ra/);

  t.mock.timers.setTime(Date.parse("2026-12-07T08:00:00+07:00"));
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...absence, previousResult: pendingResult }), /vừa thay đổi/);
  applyAction(club, admin, "deductPoints", { ...absence, previousResult: resultVersion(club, event.id, "a1") });
  assert.equal(eventAbsenceDeduction(club, event.id, "a1")?.id, absence.id);
  assert.equal(scoreFor(club, "a1", "2026-12").points, -1);

  applyAction(club, admin, "editEvent", { ...event, endDate: "2026-12-10" });
  assert.equal(eventAbsenceDeduction(club, event.id, "a1")?.date, "2026-12-10");
  applyAction(club, admin, "editEvent", { ...event, startDate: "2026-12-08" });
  assert.equal(eventAbsenceDeduction(club, event.id, "a1"), undefined);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0);
});

test("A 0.5-point support criterion records two people as two occurrences", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-07T03:00:00Z") });
  const club = fixture();
  const criterion = { id: "criterion-support-people", name: "Hỗ trợ", pointsPerOccurrence: .5 };
  applyAction(club, admin, "addScoreCriterion", criterion);
  applyAction(club, admin, "saveManualActivity", {
    memberId: "a1", week: weekId(), date: today(), kind: "criterion", criterionId: criterion.id, quantity: 2,
    entryId: "support-criterion-entry", previousEntryId: null,
  });
  const month = scoreFor(club, "a1", "2026-12");
  assert.equal(month.criterionCounts[criterion.id], 2);
  assert.equal(month.criterionPoints[criterion.id], 1);
  assert.equal(weeklyScoreFor(club, "a1", weekId()).criterionPoints[criterion.id], 1);
});
function register(c:ReturnType<typeof fixture>,eventId="event-test-1",identity=user) {
 applyAction(c,identity,"registerEvent",{eventId});return c.activityRegistrations!.find(r=>r.eventId===eventId&&r.memberId===c.members.find(m=>m.userId===identity.userId)!.id)!;
}
test("Self registrations for evidence events require review of the current photo", () => {
  const c = fixture();
  const event = createEvent(c, { ...eventData(), requiresEvidence: true });
  const row = register(c);
  const [reviewer, owner, other] = c.members;
  const approve = { id: row.id, confirmed: true };
  const review = (confirmed: boolean, photo: string, reason = "") =>
    reviewEventRegistration(c, reviewer, { ...approve, confirmed, reason }, () => {}, photo);
  assert.equal(eventEvidenceView(row, event, owner).canUpload, true);
  assert.equal(eventEvidenceView(row, event, reviewer).canReview, false);
  assert.equal(eventEvidenceTarget(c, other, row.id), null);
  assert.equal(eventEvidenceTarget(c, owner, "no registration"), null);
  assert.throws(() => applyAction(c, admin, "reviewActivity", approve), /minh chứng/);
  row.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  assert.throws(() => applyAction(c, admin, "reviewActivity", { ...approve, checkedPhoto: row.evidence!.id }), /minh chứng/);
  assert.throws(() => review(true, "replaced-id"), /minh chứng/);
  assert.throws(() => reviewEventRegistration(c, owner, approve, () => {}, row.evidence!.id), /Chỉ BĐH/);
  review(false, row.evidence.id, "Ảnh bị mờ");
  assert.equal(weeklyScoreFor(c, owner.id, row.week).activityCounts.event, 0);
  assert.equal(eventEvidenceView(row, event, owner).canUpload, true);
  assert.equal(eventEvidenceView(row, event, owner).evidence?.reviewNote, "Ảnh bị mờ");
  const rejectedId = row.evidence.id;
  // In production this transition is performed by the new photo upload route.
  row.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  row.status = "pending";
  assert.throws(() => review(true, rejectedId), /minh chứng/);
  review(true, row.evidence.id);
  assert.equal(eventEvidenceView(row, event, owner).canUpload, false);
  assert.equal(activityScoreFor(c, owner.id, row.week, true).activityPoints.event, 6);
  assert.equal(activityScoreFor(c, owner.id, row.date.slice(0, 7)).activityCounts.event, 1);
});

test("Event evidence links are validated, scoped to the registration and expire without removing earned points", () => {
  const linkUrl = eventEvidenceLink("  https://example.org/minh-chung?q=thu%20nghiem  ");
  assert.equal(linkUrl, "https://example.org/minh-chung?q=thu%20nghiem");
  assert.equal(eventEvidenceLink("javascript:alert(1)"), null);
  assert.equal(eventEvidenceLink("https://user:secret@example.org/"), null);
  assert.equal(eventEvidenceLink("https://example.org/" + "x".repeat(2048)), null);
  const c = fixture();
  const event = createEvent(c, { ...eventData(), requiresEvidence: true });
  const row = register(c);
  const [reviewer, owner, other] = c.members;
  const evidenceId = crypto.randomUUID();
  row.evidence = { id: evidenceId, submittedAt: Date.now(), linkUrl: linkUrl! };
  assert.equal(eventEvidenceTarget(c, other, row.id), null);
  assert.equal(eventEvidenceView(row, event, owner).evidence?.linkUrl, linkUrl);
  assert.equal(workspaceView(c, admin, 1).club.activityRegistrations?.[0].evidence?.linkUrl, undefined);
  assert.equal(eventEvidenceView(row, event, reviewer).evidence?.linkUrl, linkUrl);
  assert.equal(eventEvidenceView(row, event, reviewer).canReview, true);
  reviewEventRegistration(c, reviewer, { id: row.id, confirmed: true }, () => {}, evidenceId);
  const expires = eventEvidenceExpiry(event);
  assert.equal(eventEvidenceView(row, event, owner, expires).evidence, null);
  const pruned = detachExpiredEventPhotos(c, expires);
  assert.equal(pruned.changed, true);
  assert.deepEqual([...pruned.detached], []);
  assert.equal(row.evidence, undefined);
  assert.equal(activityScoreFor(c, owner.id, row.week, true).activityPoints.event, 6);
});

test("Formatted event descriptions survive editing by clients without the format field", () => {
  const c = fixture();
  const data = { ...eventData(), description: "**Thông báo** _quan trọng_", descriptionFormat: "emphasis" };
  applyAction(c, admin, "createEvent", data);
  const event = c.events![0];
  assert.equal(event.descriptionFormat, "emphasis");
  applyAction(c, admin, "editEvent", { ...data, descriptionFormat: undefined, name: "Tên đã sửa" });
  assert.equal(event.description, data.description);
  assert.equal(event.descriptionFormat, "emphasis");
  assert.throws(() => applyAction(c, admin, "editEvent", { ...data, descriptionFormat: "html" }), /Định dạng mô tả/);
});

test("Rich event descriptions share bulletin formatting and preserve it when only event metadata changes", () => {
  const club = fixture();
  const event = eventData();
  const body: BulletinRichDocument = {
    type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "Đến đúng giờ", marks: [
        { type: "bold" }, { type: "italic" }, { type: "highlight" },
      ] }] },
      { type: "bulletList", content: [{ type: "listItem", content: [
        { type: "paragraph", content: [{ type: "text", text: "Mang thẻ sinh viên" }] },
      ] }] },
    ],
  };
  applyAction(club, admin, "createEvent", { ...event, richDescription: body, description: "Plain fallback" });
  const saved = club.events![0];
  assert.equal(saved.description, "Đến đúng giờ\nMang thẻ sinh viên");
  assert.equal(saved.descriptionFormat, undefined);
  assert.deepEqual(workspaceView(club, user, 1).club.events?.[0].richDescription, body);

  applyAction(club, admin, "editEvent", { ...event, name: "Tên mới", location: "Phòng 3" });
  assert.deepEqual(saved.richDescription, body);
  const updated = { ...event, description: saved.description };
  applyAction(club, admin, "editEvent", updated);
  assert.deepEqual(saved.richDescription, body);

  for (const richDescription of [
    { type: "unknown" },
    { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a".repeat(eventDescriptionLimit + 1) }] }] },
  ]) {
    assert.throws(() => applyAction(club, admin, "editEvent", { ...updated, richDescription }), /Mô tả sự kiện/);
    assert.deepEqual(saved.richDescription, body);
  }
  applyAction(club, admin, "editEvent", { ...updated, description: "Thông tin mới" });
  assert.equal(saved.description, "Thông tin mới");
  assert.equal(saved.richDescription, undefined);
  applyAction(club, admin, "editEvent", { ...updated, description: "", richDescription: null });
  assert.equal(saved.description, "");
  assert.equal(saved.richDescription, undefined);
});

test("BĐH can directly credit a roster member without an account, registration or photo after an event ends", async () => {
  const c = fixture();
  const event = createEvent(c, { ...eventData("manual-past", 2.75), requiresEvidence: true });
  const endDate = addDays(weekId(), -5);
  applyAction(c, admin, "editEvent", { ...event, startDate: endDate, endDate });
  const member = c.members[2];
  delete member.userId;
  member.studentId = "";
  member.needsStudentId = true;
  const args = { eventId: event.id, memberId: member.id };
  applyAction(c, admin, "addEventParticipant", args);
  const row = c.activityRegistrations![0];
  const logged = c.logs.length;
  applyAction(c, admin, "addEventParticipant", args);
  assert.equal(c.logs.length, logged);
  assert.equal(c.activityRegistrations!.length, 1);
  assert.deepEqual([row.status, row.confirmedDirectly, row.reviewedBy, row.date, row.week, row.quantity],
    ["confirmed", true, c.members[0].id, endDate, weekId(endDate), 1]);
  assert.ok(row.reviewedAt);
  assert.equal(row.evidence, undefined);
  assert.equal(eventEvidenceView(row, event, member).canUpload, false);
  assert.equal(weeklyScoreFor(c, member.id, row.week).activityCounts.event, 1);
  assert.equal(scoreFor(c, member.id, endDate.slice(0, 7)).activityPoints.event, 2.75);
  const { buffer } = await makeReport(c, endDate.slice(0, 7));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const detail = workbook.getWorksheet("Chi tiết hoạt động")!.getRow(4);
  assert.equal(detail.getCell(8).value, 2.75);
  assert.equal(detail.getCell(9).value, "Tham gia");
  assert.equal(detail.getCell(11).text, "");
  applyAction(c, admin, "cancelEvent", { id: event.id });
  assert.equal(weeklyScoreFor(c, member.id, row.week).activityTotal, 0);
  applyAction(c, admin, "restoreEvent", { id: event.id, cancelledAt: event.cancelledAt });
  assert.equal(weeklyScoreFor(c, member.id, row.week).activityTotal, 2.75);
});

test("A direct confirmation reuses a pending registration and leaves its existing photo as an attachment", () => {
  const c = fixture();
  const event = createEvent(c, { ...eventData(), requiresEvidence: true });
  const row = register(c);
  const submittedAt = row.submittedAt, photoId = crypto.randomUUID();
  row.quantity = 2;
  row.date = addDays(event.endDate, -7);
  row.week = weekId(row.date);
  row.evidence = { id: photoId, submittedAt: Date.now() };
  const args = { eventId: event.id, memberId: row.memberId };
  applyAction(c, admin, "addEventParticipant", args);
  applyAction(c, user, "registerEvent", { eventId: event.id });
  assert.equal(c.activityRegistrations!.length, 1);
  assert.equal(row.submittedAt, submittedAt);
  assert.deepEqual([row.quantity, row.date, row.week], [1, event.endDate, weekId(event.endDate)]);
  assert.equal(weeklyScoreFor(c, row.memberId, row.week).activityTotal, event.points);
  const proof = eventEvidenceView(row, event, c.members[0]);
  assert.equal(proof.evidence?.id, photoId);
  assert.equal(proof.evidence?.status, "attached");
  assert.equal(proof.evidence?.reviewedAt, null);
  assert.equal(proof.canReview, false);
  applyAction(c, admin, "reviewActivity", { id: row.id, confirmed: false, reason: "Nhầm người",
    previousResult: resultVersion(c, event.id, row.memberId) });
  assert.equal(weeklyScoreFor(c, row.memberId, row.week).activityTotal, 0);
  assert.throws(() => applyAction(c, admin, "addEventParticipant", args), /thay đổi/);
});

test("Direct confirmation creates a fresh result after withdrawal and preserves an actual photo rejection", () => {
  const c = fixture();
  const event = createEvent(c, { ...eventData(), requiresEvidence: true });
  const row = register(c);
  const args = { eventId: event.id, memberId: row.memberId };
  const previousResult = resultVersion(c, event.id, row.memberId);
  applyAction(c, user, "withdrawActivity", { id: row.id });
  assert.throws(() => applyAction(c, admin, "addEventParticipant", { ...args, previousResult }), /vừa thay đổi/);
  applyAction(c, admin, "addEventParticipant", args);
  const replacement = c.activityRegistrations![0];
  assert.equal(replacement.status, "confirmed");
  assert.notEqual(replacement.id, row.id);
  const other = register(c, event.id, { ...user, userId: "other-activity" });
  other.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
  reviewEventRegistration(c, c.members[0], { id: other.id, confirmed: false, reason: "Ảnh mờ" }, () => {}, other.evidence.id);
  const correction = { eventId: event.id, memberId: other.memberId, previousStatus: "declined", previousDecisionAt: other.reviewedAt };
  assert.throws(() => applyAction(c, admin, "addEventParticipant", { ...correction, previousDecisionAt: "stale" }), /Đăng ký đã thay đổi/);
  applyAction(c, admin, "addEventParticipant", correction);
  assert.equal(other.status, "confirmed");
  assert.equal(other.decision, "");
  const proof = eventEvidenceView(other, event, c.members[0]);
  assert.equal(proof.evidence?.status, "rejected");
  assert.equal(proof.evidence?.reviewNote, "Ảnh mờ");
  assert.equal(c.activityRegistrations!.length, 2);
  assert.equal(weeklyScoreFor(c, other.memberId, other.week).activityTotal, event.points);
});

test("Direct attendance is restricted to BĐH, eligible members and non-cancelled events", () => {
  const c = fixture(), event = createEvent(c);
  const args = { eventId: event.id, memberId: c.members[1].id };
  assert.throws(() => applyAction(c, user, "addEventParticipant", args), /BĐH/);
  assert.throws(() => applyAction(c, admin, "addEventParticipant", { ...args, memberId: "missing" }), /thành viên/);
  assert.throws(() => applyAction(c, admin, "addEventParticipant", { ...args, eventId: "missing" }), /sự kiện/);
  c.members[1].joined = addDays(event.endDate, 1);
  assert.throws(() => applyAction(c, admin, "addEventParticipant", args), /không hoạt động/);
  c.members[1].joined = "2020-01-01";
  const row = register(c);
  applyAction(c, admin, "reviewActivity", { id: row.id, confirmed: true });
  const before = structuredClone(row);
  applyAction(c, admin, "addEventParticipant", args);
  assert.deepEqual(row, before);
  applyAction(c, admin, "cancelEvent", { id: event.id });
  assert.throws(() => applyAction(c, admin, "addEventParticipant", { ...args, memberId: "a2" }), /đã hủy/);
  assert.equal(c.activityRegistrations!.length, 1);
});

test("Event evidence uploads stop after two days and reviews stop after fourteen days in Vietnam", () => {
  const c = fixture();
  const event = createEvent(c, { ...eventData(), requiresEvidence: true });
  const row = register(c);
  event.endDate = "2026-12-30";
  row.evidence = { id: crypto.randomUUID(), submittedAt: 100 };
  const uploadExpires = Date.parse("2027-01-02T00:00:00+07:00");
  const expires = Date.parse("2027-01-14T00:00:00+07:00");
  assert.equal(eventEvidenceUploadExpiry(event), uploadExpires);
  assert.equal(eventEvidenceExpiry(event), expires);
  assert.equal(eventEvidenceView(row, event, c.members[1], uploadExpires - 1).canUpload, true);
  assert.equal(eventEvidenceView(row, event, c.members[1], uploadExpires).canUpload, false);
  assert.equal(eventEvidenceView(row, event, c.members[1], uploadExpires).evidence?.id, row.evidence.id);
  assert.ok(detachExpiredEventPhotos(c, uploadExpires).retained.has(row.evidence.id));
  assert.equal(eventEvidenceView(row, event, c.members[0], expires - 1).canReview, true);
  assert.deepEqual(eventEvidenceView(row, event, c.members[1], expires), {
    evidence: null, expiresAt: expires, uploadExpiresAt: uploadExpires, expired: true, canUpload: false, canReview: false,
  });
});

test("Photo cleanup deletes expired and orphaned files, preserving scores and extended events", async () => {
  let state = fixture();
  const expires = createEvent(state, { ...eventData("event-expiry"), requiresEvidence: true });
  const expiredRow = register(state, expires.id);
  const extended = createEvent(state, { ...eventData("event-extended", 3), requiresEvidence: true });
  const activeRow = register(state, extended.id);
  const expiredId = crypto.randomUUID(), activeId = crypto.randomUUID();
  expiredRow.evidence = { id: expiredId, submittedAt: Date.now() };
  activeRow.evidence = { id: activeId, submittedAt: Date.now() };
  reviewEventRegistration(state, state.members[0], { id: expiredRow.id, confirmed: true }, () => {}, expiredId);
  applyAction(state, admin, "editEvent", { ...extended, endDate: addDays(today(), 5) });
  const now = eventEvidenceExpiry(expires);
  const expiredKey = eventPhotoKey(expiredId), activeKey = eventPhotoKey(activeId);
  const orphanKey = eventPhotoKey(crypto.randomUUID()), stagingKey = eventPhotoKey(crypto.randomUUID());
  const objects = new Map([[expiredKey, now - 1000], [activeKey, now - 86400000],
    [orphanKey, now - 86400000], [stagingKey, now - 1000], ["duty-evidence/existing.jpg", now - 86400000]]);
  const db = {
    prepare(sql: string) {
      if (sql.startsWith("SELECT")) return { first: async () => ({ payload: JSON.stringify(state), revision: 1 }) };
      return { bind(payload: string) { return { async run() {
        state = JSON.parse(payload);
        return { meta: { changes: 1 } };
      } }; } };
    },
  } as unknown as D1Database;
  const bucket = {
    async list({ prefix }: { prefix: string }) {
      return { truncated: false, objects: [...objects].filter(([key]) => key.startsWith(prefix))
        .map(([key, timestamp]) => ({ key, uploaded: new Date(timestamp) })) };
    },
    async delete(keys: string[]) { for (const key of keys) objects.delete(key); },
  } as unknown as R2Bucket;
  assert.equal(await purgeExpiredEventPhotos(bucket, db, now), true);
  assert.deepEqual([...objects.keys()], [activeKey, stagingKey, "duty-evidence/existing.jpg"]);
  assert.equal(state.activityRegistrations?.find(r => r.id === expiredRow.id)?.evidence, undefined);
  assert.equal(state.activityRegistrations?.find(r => r.id === activeRow.id)?.evidence?.id, activeId);
  assert.equal(activityScoreFor(state, expiredRow.memberId, expiredRow.week, true).activityPoints.event, 6);
});
test("Only BĐH creates events with explicit name, points, ordered valid dates; create is idempotent",()=>{
 const c=fixture();assert.throws(()=>applyAction(c,user,"createEvent",eventData()),/BĐH/);
 for(const points of [-1,NaN,Infinity,100001,1.123,"5"]){assert.throws(()=>applyAction(c,admin,"createEvent",{...eventData(),points}),/Điểm sự kiện/);}
 for(const changes of [{name:" "},{startDate:"2026-02-30"},{startDate:addDays(today(),1)},{endDate:addDays(today(),-1)}])assert.throws(()=>applyAction(c,admin,"createEvent",{...eventData(),...changes}));
 createEvent(c);createEvent(c);assert.equal(c.events?.length,1);assert.equal(c.events![0].createdBy,"a0");
 assert.throws(()=>createEvent(c,eventData("event-test-1",7)),/nội dung khác/);
 createEvent(c,eventData("event-test-2",0));createEvent(c,eventData("event-test-3",2.25));assert.equal(c.events?.length,3);
});
test("An event description is visible to members and can be edited or cleared", () => {
  const club = fixture();
  const data = eventData();
  const description = "Có mặt lúc 8 giờ.\nMang theo thẻ sinh viên.";
  const create = { ...data, description: ` ${description}\n` };
  applyAction(club, admin, "createEvent", create);
  applyAction(club, admin, "createEvent", create);
  assert.equal(club.events?.length, 1);
  assert.equal(workspaceView(club, user, 1).club.events?.[0].description, description);
  assert.throws(() => applyAction(club, admin, "createEvent", { ...create, description: "Khác" }), /nội dung khác/);

  const updatedDescription = "Có mặt lúc 9 giờ.";
  applyAction(club, admin, "editEvent", { ...data, description: updatedDescription });
  applyAction(club, admin, "editEvent", { ...data, name: "Ngày hội cập nhật" });
  assert.equal(club.events?.[0].description, updatedDescription);
  applyAction(club, admin, "editEvent", { ...data, description: " " });
  assert.equal(workspaceView(club, user, 2).club.events?.[0].description, "");

  delete club.events![0].description;
  applyAction(club, admin, "editEvent", { ...data, description });
  assert.equal(club.events?.[0].description, description);
});
test("One registration per member/event, approved once at event points, ignoring spoofed score/owner/date/count",()=>{
 const c=fixture();createEvent(c);
 applyAction(c,user,"registerEvent",{eventId:"event-test-1",memberId:"a2",status:"confirmed",points:999,quantity:999,date:"2099-12-31"});
 const r=register(c);assert.equal(c.activityRegistrations?.length,1);assert.equal(r.memberId,"a1");assert.equal(r.status,"pending");assert.equal(r.quantity,1);assert.equal(r.date,today());
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,0);
 applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true});applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true});register(c);
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,6);assert.equal(scoreFor(c,"a2",today().slice(0,7)).points,0);
 const correction={id:r.id,confirmed:false,previousResult:resultVersion(c,"event-test-1","a1")};
 applyAction(c,admin,"reviewActivity",correction);
 assert.equal(registrationStatusLabel(r),"Không duyệt");
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,0);
 applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true,previousResult:resultVersion(c,"event-test-1","a1")});
 assert.equal(registrationStatusLabel(r),"Tham gia");
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,6);
});
test("Only the owner can withdraw a pending registration; the row and its proof are deleted",()=>{
 const c=fixture();createEvent(c);const r=register(c);
 assert.throws(()=>applyAction(c,user,"reviewActivity",{id:r.id,confirmed:true}),/BĐH/);
 assert.throws(()=>applyAction(c,user,"saveManualActivity",{memberId:"a1"}),/BĐH/);
 assert.throws(()=>applyAction(c,user,"registerActivity",{kind:"lecture",quantity:1000}),/sự kiện do BĐH/);
 assert.throws(()=>applyAction(c,{...user,userId:"other-activity"},"withdrawActivity",{id:r.id}),/của bạn/);
 r.evidence = { id: crypto.randomUUID(), submittedAt: Date.now() };
 applyAction(c,user,"withdrawActivity",{id:r.id});
 assert.deepEqual(c.activityRegistrations, []);
 assert.equal(eventEvidenceTarget(c,c.members[0],r.id),null);
 assert.throws(()=>applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true}),/Không tìm thấy đăng ký/);
 const fresh = register(c);
 assert.notEqual(fresh.id,r.id);assert.equal(c.activityRegistrations?.length,1);assert.equal(fresh.status,"pending");
 assert.equal(fresh.evidence,undefined);
 assert.throws(()=>applyAction(c,user,"registerEvent",{eventId:"missing"}),/Không tìm thấy/);
 c.members[1].needsStudentId=true;assert.throws(()=>register(c),/MSSV/);
});
test("New events close pending results at zero and only deduct for an explicit absence", t => {
  const day = "2026-12-09";
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(day + "T18:30:00+07:00") });
  const club = fixture();
  const schedule = { ...eventData("new-event-close", 1, day, day), startTime: "18:00", endTime: "19:00" };
  const event = createEvent(club, schedule);
  const pending = register(club, event.id);
  const absent = register(club, event.id, { ...user, userId: "other-activity" });

  applyAction(club, admin, "setEventAttendanceDetails", { id: absent.id, absenceRounds: 1,
    previousResult: resultVersion(club, event.id, absent.memberId), reason: "Đã xác nhận vắng" });
  assert.equal(registrationStatusLabel(absent), "Vắng");
  assert.equal(eventAbsenceDeduction(club, event.id, absent.memberId)?.points, 1);
  assert.equal(settleEndedEventRegistrations(club, eventEndsAt(event) - 1), false);
  t.mock.timers.setTime(eventEndsAt(event));
  assert.equal(settleEndedEventRegistrations(club), true);
  assert.equal(settleEndedEventRegistrations(club), false);
  assert.equal(registrationStatusLabel(pending), "Không duyệt");
  assert.equal(scoreFor(club, pending.memberId, day.slice(0, 7)).activityTotal, 0);
  assert.equal(scoreFor(club, absent.memberId, day.slice(0, 7)).activityTotal, -1);

  applyAction(club, admin, "reviewActivity", { id: absent.id, confirmed: false,
    previousResult: resultVersion(club, event.id, absent.memberId), reason: "Đổi kết quả duyệt" });
  assert.equal(registrationStatusLabel(absent), "Không duyệt");
  assert.equal(eventAbsenceDeduction(club, event.id, absent.memberId), undefined);
});
test("Withdrawal removes just the pending rounds and clears legacy withdrawn registrations", () => {
  const club = fixture();
  const event = createEvent(club, { ...eventData(), scoringMode: "perRound" });
  const confirmed = { ...register(club, event.id), status: "confirmed" as const };
  const pending = { ...confirmed, id: "pending-round", status: "pending" as const };
  const legacy = { ...confirmed, id: "legacy-withdrawn", status: "withdrawn" as const };
  const other = { ...pending, id: "other-round", memberId: club.members[2].id };
  const extra = { ...pending, id: "extra-pending-round" };
  club.activityRegistrations = [confirmed, pending, legacy, other, extra];
  assert.equal(removeWithdrawnEventRegistrations(club), true);
  assert.equal(removeWithdrawnEventRegistrations(club), false);
  applyAction(club, user, "withdrawActivity", { id: pending.id });
  assert.deepEqual(club.activityRegistrations, [confirmed, other]);
});
test("Registration closes after end date in Vietnam; future events are available; no registration means no absence",()=>{
 const c=fixture();const future=createEvent(c,eventData("event-future",5,addDays(today(),5),addDays(today(),10)));
 assert.equal(register(c,future.id).status,"pending");
 c.events!.push({...future,id:"event-ended",startDate:addDays(today(),-3),endDate:addDays(today(),-1)});
 assert.throws(()=>register(c,"event-ended"),/đã kết thúc/);
 assert.equal(activityScoreFor(c,"a2",weekId(),true).activityTotal,0);
});
test("Multiweek, cross-month event is credited once to end-date week/month and independent of settings rates",()=>{
 const c=fixture();const start=today();const nextMonth=new Date(start.slice(0,7)+"-10T12:00:00Z");nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);const end=nextMonth.toISOString().slice(0,10);
 const e=createEvent(c,eventData("event-multiweek",12.5,start,end));const r=register(c,e.id);
 applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true});
 c.rules.push({month:end.slice(0,7),A:99,B:99,C:99,D:99,activities:{event:9999,lecture:999}});
 assert.equal(activityScoreFor(c,"a1",weekId(start),true).activityTotal,0);assert.equal(activityScoreFor(c,"a1",weekId(end),true).activityTotal,12.5);
 assert.equal(scoreFor(c,"a1",start.slice(0,7)).activityTotal,0);assert.equal(scoreFor(c,"a1",end.slice(0,7)).activityTotal,12.5);
 assert.equal(weeklyScoreFor(c,"a1",weekId(end)).activityCounts.event,1);
 const before=structuredClone(c.activityRegistrations);syncWeeks(c,addDays(weekId(end),7));assert.deepEqual(c.activityRegistrations,before);
 assert.equal(activityScoreFor(c,"a1",addDays(weekId(end),7),true).activityTotal,0);
});
test("Editing an event moves existing registrations and updates the credited week, month, and points", () => {
  const c = fixture();
  const event = createEvent(c);
  const confirmed = register(c, event.id);
  const pending = register(c, event.id, { ...user, userId: "other-activity" });
  applyAction(c, admin, "reviewActivity", { id: confirmed.id, confirmed: true });
  const previousDate = event.endDate;
  const endDate = addDays(previousDate, 35);
  const edit = { id: event.id, name: "Ngày hội đổi lịch", startDate: addDays(endDate, -2), endDate, points: 14.25 };

  assert.throws(() => applyAction(c, user, "editEvent", edit), /BĐH/);
  assert.throws(() => applyAction(c, admin, "editEvent", { ...edit, endDate: previousDate }), /Ngày bắt đầu/);
  assert.equal(scoreFor(c, "a1", previousDate.slice(0, 7)).activityTotal, 6);
  applyAction(c, admin, "editEvent", edit);
  applyAction(c, admin, "editEvent", edit);

  assert.equal(c.events?.length, 1);
  assert.equal(event.name, "NGÀY HỘI ĐỔI LỊCH");
  assert.equal(c.activityRegistrations?.length, 2);
  assert.deepEqual([confirmed.status, pending.status], ["confirmed", "pending"]);
  for (const row of [confirmed, pending]) assert.deepEqual([row.date, row.week], [endDate, weekId(endDate)]);
  assert.equal(weeklyScoreFor(c, "a1", weekId(previousDate)).activityTotal, 0);
  assert.equal(weeklyScoreFor(c, "a1", weekId(endDate)).activityTotal, 14.25);
  assert.equal(scoreFor(c, "a1", previousDate.slice(0, 7)).activityTotal, 0);
  assert.equal(scoreFor(c, "a1", endDate.slice(0, 7)).activityTotal, 14.25);
  assert.equal(scoreFor(c, "a2", endDate.slice(0, 7)).activityTotal, 0);
});
test("Cancelling an event preserves registrations and removes its count and points from reports", async () => {
  const c = fixture();
  const event = createEvent(c);
  const confirmed = register(c, event.id);
  const other = { ...user, userId: "other-activity" };
  const pending = register(c, event.id, other);
  applyAction(c, admin, "reviewActivity", { id: confirmed.id, confirmed: true });
  const registrationHistory = structuredClone(c.activityRegistrations);

  assert.throws(() => applyAction(c, user, "cancelEvent", { id: event.id }), /BĐH/);
  assert.equal(weeklyScoreFor(c, "a1", weekId()).activityTotal, 6);
  applyAction(c, admin, "cancelEvent", { id: event.id });
  const cancelledAt = event.cancelledAt;
  applyAction(c, admin, "cancelEvent", { id: event.id });

  assert.ok(cancelledAt);
  assert.equal(event.cancelledAt, cancelledAt);
  assert.deepEqual(c.activityRegistrations, registrationHistory);
  assert.throws(() => register(c, event.id, user), /đã hủy/);
  assert.throws(() => applyAction(c, admin, "reviewActivity", { id: pending.id, confirmed: true }), /đã hủy/);
  assert.throws(() => applyAction(c, other, "withdrawActivity", { id: pending.id }), /đã hủy/);
  assert.throws(() => applyAction(c, admin, "editEvent", { ...event, points: 8 }), /đã hủy/);
  assert.equal(weeklyScoreFor(c, "a1", weekId()).activityCounts.event, 0);
  assert.equal(weeklyScoreFor(c, "a1", weekId()).activityTotal, 0);
  assert.equal(workspaceView(c, user, 1).club.events?.[0].cancelledAt, cancelledAt);

  const { buffer, warnings } = await makeReport(c, event.endDate.slice(0, 7));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as any);
  const detail = book.getWorksheet("Chi tiết hoạt động")!;
  assert.ok(!warnings.some(w => w.includes("đăng ký hoạt động")));
  assert.equal(detail.rowCount, 3);
});

test("Restoring an event reinstates approved points and unexpired evidence without changing the end date", () => {
  const club = fixture();
  const event = createEvent(club, { ...eventData(), requiresEvidence: true });
  const row = register(club, event.id);
  const photo = crypto.randomUUID();
  row.evidence = { id: photo, submittedAt: Date.now() };
  reviewEventRegistration(club, club.members[0], { id: row.id, confirmed: true }, () => {}, photo);
  const approved = structuredClone(row);
  const score = () => weeklyScoreFor(club, row.memberId, row.week).activityTotal;
  applyAction(club, admin, "cancelEvent", { id: event.id });
  const restore = { id: event.id, cancelledAt: event.cancelledAt };
  assert.equal(score(), 0);
  assert.equal(eventEvidenceTarget(club, club.members[0], row.id), null);
  assert.ok(detachExpiredEventPhotos(club, Date.now()).retained.has(photo));
  assert.throws(() => applyAction(club, user, "restoreEvent", restore), /BĐH/);
  assert.throws(() => applyAction(club, admin, "restoreEvent", { ...restore, cancelledAt: "stale" }), /vừa thay đổi/);
  applyAction(club, admin, "restoreEvent", restore);
  applyAction(club, admin, "restoreEvent", restore);
  assert.deepEqual(row, approved);
  assert.equal(eventEvidenceTarget(club, club.members[1], row.id)?.row.evidence?.id, photo);
  assert.equal(score(), event.points);
  assert.equal(isEventOpen(event, today()), true);
  assert.equal(isEventOpen(event, addDays(event.endDate, 1)), false);

  // Existing events may have already had evidence removed by the older retention rule.
  applyAction(club, admin, "cancelEvent", { id: event.id });
  delete row.evidence;
  applyAction(club, admin, "restoreEvent", { id: event.id, cancelledAt: event.cancelledAt });
  assert.equal(row.evidence, undefined);
  assert.equal(score(), event.points);
});
test("Scheduled event end declines pending rows, retains proof review and reopens unresolved rows on reschedule", t => {
  const start = Date.parse("2026-12-03T08:00:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const club = fixture();
  const scheduled = { ...eventData("automatic-expiry-proof", 0.5), endTime: "15:00", requiresEvidence: true, scoringMode: "perRound" as const };
  const event = createEvent(club, scheduled);
  const ordinary = createEvent(club, eventData("automatic-expiry-plain", 1.5));
  const pending = register(club, event.id);
  const alreadyApproved = register(club, ordinary.id);
  const unconfirmed = register(club, ordinary.id, { ...user, userId: "other-activity" });
  const evidenceId = crypto.randomUUID();
  pending.evidence = { id: evidenceId, submittedAt: start, linkUrl: "https://example.com/proof" };
  applyAction(club, admin, "reviewActivity", { id: alreadyApproved.id, confirmed: true });
  const eventEnd = eventEndsAt(event);
  assert.equal(eventEnd, Date.parse("2026-12-03T15:00:00+07:00"));
  assert.equal(settleEndedEventRegistrations(club, eventEnd - 1), false);
  t.mock.timers.setTime(eventEnd);
  assert.equal(settleEndedEventRegistrations(club), true);
  assert.equal(settleEndedEventRegistrations(club), false);
  assert.equal(isEventOpen(event, new Date()), false);
  assert.equal(registrationStatusLabel(pending), "Không duyệt");
  assert.equal(pending.autoDeclinedAt, eventEnd);
  assert.equal(eventEvidenceView(pending, event, club.members[0]).canReview, true);
  assert.equal(eventEvidenceView(pending, event, club.members[0]).evidence?.status, "pending");
  assert.equal(alreadyApproved.status, "confirmed");
  assert.equal(registrationStatusLabel(alreadyApproved), "Tham gia");
  assert.equal(unconfirmed.status, "pending");
  assert.throws(() => register(club, event.id, { ...user, userId: "other-activity" }), /đã kết thúc đăng ký/);
  assert.throws(() => applyAction(club, admin, "saveEventRounds", {
    eventId: event.id, memberId: pending.memberId, quantity: 2, previousQuantity: 0,
    previousResult: resultVersion(club, event.id, pending.memberId), reason: "Kiểm tra",
  }), /duyệt minh chứng/);
  reviewEventRegistration(club, club.members[0], { id: pending.id, confirmed: true, quantity: 2, previousQuantity: 0 }, () => {}, evidenceId);
  assert.equal(pending.status, "confirmed");
  assert.equal(pending.autoDeclinedAt, undefined);
  assert.equal(pending.quantity, 2);
  t.mock.timers.setTime(Date.parse("2026-12-04T00:00:00+07:00"));
  assert.equal(settleEndedEventRegistrations(club), true);
  assert.equal(unconfirmed.status, "declined");
  applyAction(club, admin, "editEvent", { id: ordinary.id, name: ordinary.name, endDate: "2026-12-05" });
  assert.equal(unconfirmed.status, "pending");
  assert.equal(unconfirmed.autoDeclinedAt, undefined);
  assert.equal(alreadyApproved.status, "confirmed");
});

test("Event scores can change until Vietnam midnight at the end of day fourteen", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-30T08:00:00+07:00") });
  const club = fixture(), endDate = today();
  const ordinary = createEvent(club, eventData("deadline-single", 1.25));
  const rounds = createEvent(club, { ...eventData("deadline-rounds", 0.5), scoringMode: "perRound" });
  const contribution = createEvent(club, { ...eventData("deadline-contributions"), scoringMode: "contribution" });
  const evidenced = createEvent(club, { ...eventData("deadline-evidence", 2), requiresEvidence: true });
  const cancelled = createEvent(club, eventData("deadline-cancelled", 3));
  applyAction(club, admin, "cancelEvent", { id: cancelled.id });
  const single = register(club, ordinary.id);
  const round = register(club, rounds.id);
  const proof = register(club, evidenced.id);
  const photo = crypto.randomUUID();
  proof.evidence = { id: photo, submittedAt: Date.now() };
  const other = { ...user, userId: "other-activity" };
  const pending = register(club, evidenced.id, other);
  const otherPhoto = crypto.randomUUID();
  pending.evidence = { id: otherPhoto, submittedAt: Date.now() };
  assert.throws(() => applyAction(club, admin, "editEvent", { id: ordinary.id, name: ordinary.name,
    startDate: "2026-12-01", endDate: "2026-12-02", points: 4 }), /đã chốt điểm/);

  t.mock.timers.setTime(Date.parse("2027-01-13T23:59:59.999+07:00"));
  assert.equal(isEventOpen(ordinary, today()), false);
  assert.equal(canChangeEventScores(ordinary), true);
  assert.throws(() => register(club, ordinary.id, other), /đã kết thúc đăng ký/);
  applyAction(club, admin, "reviewActivity", { id: single.id, confirmed: true });
  applyAction(club, admin, "saveEventRounds", { eventId: rounds.id, memberId: round.memberId, quantity: 4, previousQuantity: 0 });
  applyAction(club, admin, "addEventParticipant", { eventId: contribution.id, memberId: "a1", contributionPoints: 2.5 });
  const contributionRow = club.activityRegistrations!.find(row => row.eventId === contribution.id)!;
  applyAction(club, admin, "saveEventContribution", { id: contributionRow.id, contributionPoints: 3, reason: "Đối chiếu số liệu",
    previousResult: resultVersion(club, contribution.id, contributionRow.memberId) });
  assert.equal(eventEvidenceView(proof, evidenced, club.members[0]).canReview, true);
  reviewEventRegistration(club, club.members[0], { id: proof.id, confirmed: true }, () => {}, photo);
  assert.equal(weeklyScoreFor(club, "a1", weekId(endDate)).activityPoints.event, 8.25);

  t.mock.timers.tick(1);
  assert.equal(today(), "2027-01-14");
  assert.equal(canChangeEventScores(ordinary), false);
  assert.equal(eventEvidenceView(pending, evidenced, club.members[0]).canReview, false);
  assert.throws(() => reviewEventRegistration(club, club.members[0], { id: pending.id, confirmed: true }, () => {}, otherPhoto),
    /đã chốt điểm/);
  for (const [action, data] of [
    ["reviewActivity", { id: single.id, confirmed: false, reason: "Điều chỉnh sau hạn" }],
    ["addEventParticipant", { eventId: ordinary.id, memberId: "a2" }],
    ["saveEventRounds", { eventId: rounds.id, memberId: round.memberId, quantity: 5, previousQuantity: 4 }],
    ["saveEventContribution", { id: contributionRow.id, contributionPoints: 4 }],
    ["cancelEvent", { id: ordinary.id }],
    ["restoreEvent", { id: cancelled.id, cancelledAt: cancelled.cancelledAt }],
    ["editEvent", { id: ordinary.id, name: ordinary.name, points: 5 }],
    ["declineEventParticipant", { eventId: rounds.id, memberId: round.memberId }],
  ] as const) assert.throws(() => applyAction(club, admin, action, data), /đã chốt điểm/);
  assert.throws(() => applyAction(club, other, "withdrawActivity", { id: pending.id }), /đã chốt điểm/);
  applyAction(club, admin, "editEvent", { id: ordinary.id, name: "Tên đã cập nhật", description: "Thông tin mới", location: "C1" });
  assert.deepEqual([ordinary.name, ordinary.description, ordinary.location, ordinary.endDate, ordinary.points],
    ["TÊN ĐÃ CẬP NHẬT", "Thông tin mới", "C1", endDate, 1.25]);
  assert.equal(weeklyScoreFor(club, "a1", weekId(endDate)).activityPoints.event, 8.25);
  applyAction(club, admin, "editEvent", { id: ordinary.id, name: ordinary.name, startDate: "2026-12-29", endDate: "2026-12-29" });
  assert.equal(canChangeEventScores(ordinary), false);
  assert.equal(single.date, "2026-12-29");
  const staleResult = resultVersion(club, ordinary.id, single.memberId);
  const revisedDate = "2027-01-05";
  applyAction(club, admin, "editEvent", { id: ordinary.id, name: ordinary.name, endDate: revisedDate, endTime: "14:00" });
  assert.equal(canChangeEventScores(ordinary), true);
  assert.deepEqual([single.date, single.week], [revisedDate, weekId(revisedDate)]);
  assert.equal(weeklyScoreFor(club, "a1", weekId(endDate)).activityPoints.event, 7);
  assert.equal(weeklyScoreFor(club, "a1", weekId(revisedDate)).activityPoints.event, 1.25);
  const correction = { id: single.id, confirmed: false, reason: "Đối chiếu lại sau khi đổi ngày" };
  assert.throws(() => applyAction(club, admin, "reviewActivity", { ...correction, previousResult: staleResult }), /vừa thay đổi/);
  applyAction(club, admin, "reviewActivity", { ...correction, previousResult: resultVersion(club, ordinary.id, single.memberId) });
  assert.ok(detachExpiredEventPhotos(club, Date.now()).detached.has(otherPhoto));
  applyAction(club, admin, "editEvent", { id: evidenced.id, name: evidenced.name, endDate: revisedDate });
  assert.equal(canChangeEventScores(evidenced), true);
  assert.equal(eventEvidenceView(pending, evidenced, club.members[0]).evidence, null);
  assert.equal(eventEvidenceView(pending, evidenced, club.members[0]).canReview, false);
});
test("Published event details are visible to members while others' registrations and review notes stay private",()=>{
 const c=fixture();createEvent(c);const r=register(c,"event-test-1",{...user,userId:"other-activity"});applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true,reason:"private decision"});
 const v=workspaceView(c,user,1);assert.equal(v.club.events?.[0].name,"NGÀY HỘI C2");assert.equal(v.club.activityRegistrations?.length,0);assert.ok(!JSON.stringify(v).includes("private decision"));
 assert.equal(v.weeklyScores.find(s=>s.week===weekId()&&s.memberId==="a2")?.points,6);
 assert.equal(workspaceView(c,admin,1).club.activityRegistrations?.length,1);
});
test("Fractional event scores add without binary decimal artifacts",()=>{
 const c=fixture();for(const [id,points] of [["event-decimal-1",0.1],["event-decimal-2",0.2]] as const){createEvent(c,eventData(id,points));const r=register(c,id);applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true});}
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,0.3);assert.equal(weeklyScoreFor(c,"a1",weekId()).points,0.3);
});
test("Legacy activity registrations stay stored and cannot be reviewed or scored as events",()=>{
 const c=fixture();c.activityRegistrations=[{id:"legacy-1",memberId:"a1",kind:"lecture",quantity:2,week:weekId(),date:today(),note:"old activity",status:"pending",submittedAt:new Date().toISOString()}];
 const original=structuredClone(c.activityRegistrations);
 assert.throws(()=>applyAction(c,admin,"reviewActivity",{id:"legacy-1",confirmed:true}),/Tạo sự kiện/);
 assert.deepEqual(c.activityRegistrations,original);
 c.activityRegistrations[0].status="confirmed";
 assert.equal(activityScoreFor(c,"a1",weekId(),true).activityTotal,0);
});
test("Initiative counts replace the same week value and clear independently from direct points",()=>{
 const c=fixture();const data={week:weekId(),date:today(),memberId:"a1",kind:"initiative",quantity:2};
 applyAction(c,admin,"saveManualActivity",data);applyAction(c,admin,"saveManualActivity",data);
 applyAction(c,admin,"saveManualActivity",{...data,kind:"special",points:3});
 assert.equal(c.manualActivities?.length,2);assert.equal(activityScoreFor(c,"a1",weekId(),true).activityTotal,17);
 applyAction(c,admin,"saveManualActivity",{...data,quantity:0});assert.equal(activityScoreFor(c,"a1",weekId(),true).activityTotal,3);
 assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...data,quantity:1.2}),/số nguyên/);
});
test("BĐH adds score criteria by effective date and rejects reserved names, duplicates and invalid rates", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T17:00:00Z") });
  const club = fixture();
  const item = { id: "criterion-support", name: "  Hỗ trợ   học nhóm  ", pointsPerOccurrence: 0.25 };
  assert.throws(() => applyAction(club, user, "addScoreCriterion", item), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, admin, "addScoreCriterion", { ...item, id: "__proto__" }), /Mã tiêu chí/);
  assert.throws(() => applyAction(club, admin, "addScoreCriterion", { ...item, name: "sang kien" }), /trùng/);
  assert.throws(() => applyAction(club, admin, "addScoreCriterion", { ...item, name: "Điểm trừ" }), /trùng/);
  for (const pointsPerOccurrence of [-1, 1.125, Infinity, "1.25"]) {
    assert.throws(() => applyAction(club, admin, "addScoreCriterion", { ...item, pointsPerOccurrence }), /Điểm mỗi lượt/);
  }
  applyAction(club, admin, "addScoreCriterion", { ...item, startsOn: "2026-01-01" });
  applyAction(club, admin, "addScoreCriterion", item);
  assert.deepEqual(activeScoreCriteria(club), [{
    id: item.id, name: "Hỗ trợ học nhóm", pointsPerOccurrence: 0.25, startsOn: "2026-12-01",
  }]);
  assert.throws(() => applyAction(club, admin, "addScoreCriterion",
    { ...item, id: "criterion-duplicate", name: "ho tro HOC NHOM" }), /trùng/);
  assert.throws(() => applyAction(club, user, "retireScoreCriterion", { id: item.id }), /Chỉ BĐH/);
});

test("Custom criteria stay independent and deleting one removes points from an open week", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T17:00:00Z") });
  const club = fixture();
  const first = { id: "criterion-support", name: "Hỗ trợ học nhóm", pointsPerOccurrence: 0.3 };
  const second = { id: "criterion-tutoring", name: "Kèm bạn học", pointsPerOccurrence: 0.45 };
  const week = weekId();
  applyAction(club, admin, "addScoreCriterion", first);
  applyAction(club, admin, "addScoreCriterion", second);
  const row = { memberId: "a1", week, date: today(), kind: "criterion", criterionId: first.id, quantity: 3,
    entryId: "criterion-entry-01", previousEntryId: null };
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...row, date: "2026-11-30" }), /chưa có hiệu lực/);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...row, date: "2026-12-02" }), /sau hôm nay/);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...row, criterionId: "missing-criterion" }), /chưa có hiệu lực/);
  applyAction(club, admin, "saveManualActivity", { ...row, points: 100 });
  applyAction(club, admin, "saveManualActivity", row);
  applyAction(club, admin, "saveManualActivity", { ...row, criterionId: second.id, quantity: 2, entryId: "criterion-entry-02" });
  applyAction(club, admin, "saveManualActivity", { ...row, quantity: 4, entryId: "criterion-edit-01", previousEntryId: row.entryId, individual: true });
  assert.equal(club.manualActivities!.length, 2);
  assert.equal(activityName(club, club.manualActivities![0]), first.name);
  assert.equal(activityUnitPoints(club, club.manualActivities![0]), 0.3);
  assert.equal(activityPointsFor(club, club.manualActivities![0]), 1.2);
  assert.deepEqual(weeklyScoreFor(club, "a1", week).criterionPoints, { [first.id]: 1.2, [second.id]: 0.9 });
  assert.deepEqual(weeklyScoreFor(club, "a1", week).criterionCounts, { [first.id]: 4, [second.id]: 2 });
  assert.equal(weeklyScoreFor(club, "a1", week).points, 2.1);
  assert.equal(scoreFor(club, "a1", "2026-11").points, 0);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 2.1);
  assert.equal(workspaceNotificationsFor(club, "a1").filter(item => item.kind === "score").length, 0);

  applyAction(club, admin, "retireScoreCriterion", { id: first.id });
  assert.equal(activeScoreCriteria(club).some(item => item.id === first.id), false);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...row, quantity: 0 }), /ngừng sử dụng/);
  assert.equal(weeklyScoreFor(club, "a1", week).points, 0.9);
  assert.equal(club.manualActivities![0].voidedByCriterionRetirement, true);
  assert.equal(scoreCriteriaForRange(club, "2026-12-01", "2026-12-01")[0].id, first.id);
  assert.deepEqual(scoreCriteriaForRange(club, "2026-11-01", "2026-11-30"), []);

  t.mock.timers.setTime(Date.parse("2026-12-01T17:00:00Z"));
  const replacement = { ...first, id: "criterion-replacement", pointsPerOccurrence: 0.15 };
  applyAction(club, admin, "addScoreCriterion", replacement);
  applyAction(club, admin, "saveManualActivity", { ...row, date: "2026-12-02", criterionId: replacement.id, entryId: "criterion-entry-03" });
  const monthly = monthlyScoreboard(club, "2026-12").find(item => item.memberId === "a1");
  assert.deepEqual(monthly?.criterionPoints, { [second.id]: 0.9, [replacement.id]: 0.45 });
  assert.equal(monthly?.points, 1.35);

  t.mock.timers.setTime(Date.parse("2026-12-20T17:00:00Z"));
  assert.throws(() => applyAction(club, admin, "saveManualActivity",
    { ...row, date: "2026-12-02", criterionId: replacement.id, entryId: "criterion-entry-04" }), /đã khóa/);
  assert.equal(weeklyScoreFor(club, "a1", week).points, 1.35);
});

test("Deleting a criterion discards open points and keeps locked points without the deleted name", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T05:00:00Z") });
  const club = fixture();
  const id = "criterion-remove-history";
  applyAction(club, admin, "addScoreCriterion", { id, name: "Hỗ trợ trực tuyến", pointsPerOccurrence: 0.3 });
  const row = { memberId: "a1", week: weekId(), date: today(), kind: "criterion", criterionId: id, quantity: 3 };
  applyAction(club, admin, "saveManualActivity", { ...row, entryId: "criterion-locked-row" });
  t.mock.timers.setTime(Date.parse("2026-12-07T05:00:00Z"));
  syncWeeks(club);
  const openWeek = weekId();
  applyAction(club, admin, "saveManualActivity", { ...row, week: openWeek, date: today(), entryId: "criterion-open-row" });
  t.mock.timers.setTime(Date.parse("2026-12-20T17:00:00Z"));
  applyAction(club, admin, "retireScoreCriterion", { id });
  assert.deepEqual(weeklyScoreFor(club, "a1", row.week).criterionPoints, { "retired-score-criteria": 0.9 });
  assert.equal(weeklyScoreFor(club, "a1", row.week).points, 0.9);
  assert.equal(weeklyScoreFor(club, "a1", openWeek).points, 0);
  assert.equal(scoreFor(club, "a1", "2026-12").points, 0.9);
  assert.equal(activityName(club, club.manualActivities![0]), "Điểm đã chốt từ tiêu chí đã xóa");
});

test("Each built-in per-round criterion can be removed from current inputs and reports while locked points survive", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T05:00:00Z") });
  const club = fixture();
  const closed = { memberId: "a1", date: today(), week: weekId(), quantity: 2 };
  const add = { id: "custom-replacement", name: "Sáng kiến", pointsPerOccurrence: 0.25 };
  assert.throws(() => applyAction(club, admin, "addScoreCriterion", add), /trùng/);
  assert.throws(() => applyAction(club, admin, "addScoreCriterion", { ...add, id: "initiative", name: "Mục khác" }), /Mã tiêu chí/);
  for (const kind of ratedActivityKinds) applyAction(club, admin, "saveManualActivity", { ...closed, kind });

  t.mock.timers.setTime(Date.parse("2026-12-07T05:00:00Z"));
  syncWeeks(club);
  const open = { ...closed, date: today(), week: weekId(), quantity: 3 };
  for (const kind of ratedActivityKinds) applyAction(club, admin, "saveManualActivity", { ...open, kind });
  t.mock.timers.setTime(Date.parse("2026-12-20T17:00:00Z"));

  assert.throws(() => applyAction(club, user, "retireScoreCriterion", { id: "initiative" }), /Chỉ BĐH/);
  applyAction(club, admin, "retireScoreCriterion", { id: "initiative" });
  applyAction(club, admin, "retireScoreCriterion", { id: "initiative" });
  assert.deepEqual(activeRatedActivities(club), ["ddv"]);
  assert.equal(weeklyScoreFor(club, "a1", open.week).points, 15);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...open, kind: "initiative" }), /ngừng sử dụng/);
  applyAction(club, admin, "settings", {
    rule: { month: "2026-12", A: 10, B: 10, C: 5, D: 5, activities: { initiative: 100, ddv: 5 } },
  });
  assert.deepEqual(weeklyScoreFor(club, "a1", closed.week).criterionPoints, { [retiredScoreCriteriaKey]: 14 });

  applyAction(club, admin, "retireScoreCriterion", { id: "ddv" });
  assert.deepEqual(activeRatedActivities(club), []);
  assert.throws(() => applyAction(club, admin, "saveManualActivity", { ...open, kind: "ddv" }), /ngừng sử dụng/);
  assert.equal(weeklyScoreFor(club, "a1", open.week).points, 0);
  const historical = weeklyScoreFor(club, "a1", closed.week);
  assert.deepEqual(historical.criterionPoints, { [retiredScoreCriteriaKey]: 24 });
  assert.deepEqual(historical.criterionCounts, { [retiredScoreCriteriaKey]: 4 });
  assert.equal(historical.activityPoints.initiative, 0);
  assert.equal(historical.activityPoints.ddv, 0);
  assert.equal(historical.points, 24);
  assert.equal(monthlyScoreboard(club, "2026-12").find(row => row.memberId === "a1")!.points, 24);
  assert.equal(semesterScores(club, "2026-12", "2027-01").rows.find(row => row.memberId === "a1")!.points, 24);

  const { buffer } = await makeReport(club, "2026-12");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const summary = workbook.getWorksheet("Điểm")!;
  const headers = summary.getRow(3).values as string[];
  assert.equal(headers.some(label => /sáng kiến|hỗ trợ đồng đẳng/i.test(label ?? "")), false);
  assert.equal(summary.getCell(4, headers.indexOf(retiredScoreCriteriaLabel)).value, 24);
  const detail = workbook.getWorksheet("Chi tiết hoạt động")!;
  assert.deepEqual([detail.getCell("E4").value, detail.getCell("E5").value], [retiredScoreCriteriaLabel, retiredScoreCriteriaLabel]);
  assert.equal(detail.rowCount, 5);
  const rules = workbook.getWorksheet("Quy tắc điểm")!;
  assert.equal(rules.getColumn(1).values.some(label => /sáng kiến|hỗ trợ đồng đẳng/i.test(String(label ?? ""))), false);

  applyAction(club, admin, "addScoreCriterion", add);
  assert.equal(activeScoreCriteria(club)[0].pointsPerOccurrence, 0.25);
});

test("Manual points for 23–29 November accept writes through the 14th day in Vietnam", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-29T16:59:59Z") });
  const c = fixture();
  const previousWeek = "2026-11-23";
  const manual = { memberId: "a1", week: previousWeek, date: today(), kind: "special",
    entryId: "test-week-lock", points: 2.25 };
  const deduction = { memberId: "a1", week: previousWeek, date: today(), id: "lock-old-deduction",
    points: 0.5, reason: "Điều chỉnh tuần" };
  const event = eventData("lock-ended-event", 1);
  createEvent(c, event);
  const registration = register(c, event.id);
  applyAction(c, admin, "saveManualActivity", manual);
  applyAction(c, admin, "deductPoints", deduction);
  assert.equal(weeklyScoreFor(c, "a1", previousWeek).points, 1.75);

  t.mock.timers.setTime(Date.parse("2026-12-13T16:59:59Z"));
  syncWeeks(c);
  assert.equal(today(), "2026-12-13");
  assert.equal(canEditWeeklyScore(previousWeek), true);
  assert.equal(canEditWeeklyScore("2026-11-16"), false);
  assert.equal(canEditWeeklyScore("2026-11-30"), true);
  applyAction(c, admin, "saveManualActivity", {
    ...manual, entryId: "lock-grace-edit", previousEntryId: manual.entryId, points: 2.75,
  });
  const graceDeduction = { ...deduction, id: "lock-grace-deduction", points: 0.25 };
  applyAction(c, admin, "deductPoints", graceDeduction);
  assert.equal(weeklyScoreFor(c, "a1", previousWeek).points, 2);
  applyAction(c, admin, "cancelPointDeduction", { id: graceDeduction.id, reason: "Nhập nhầm" });
  assert.equal(weeklyScoreFor(c, "a1", previousWeek).points, 2.25);
  applyAction(c, admin, "reviewActivity", { id: registration.id, confirmed: true });
  assert.equal(weeklyScoreFor(c, "a1", previousWeek).points, 3.25);

  t.mock.timers.tick(1000);
  syncWeeks(c);
  assert.equal(today(), "2026-12-14");
  assert.equal(canEditWeeklyScore(previousWeek), false);
  const change = /đã khóa/;
  assert.throws(() => applyAction(c, admin, "saveManualActivity", {
    ...manual, entryId: "lock-after-grace", previousEntryId: manual.entryId, points: 5,
  }), change);
  assert.throws(() => applyAction(c, admin, "deductPoints", { ...deduction, id: "lock-new-old" }), change);
  assert.throws(() => applyAction(c, admin, "cancelPointDeduction", { id: deduction.id, reason: "Nhập nhầm" }), change);
  assert.throws(() => applyAction(c, admin, "saveManualActivity", { ...manual, week: weekId() }), /Ngày hoạt động phải nằm trong tuần/);
  const next = { ...manual, week: weekId(), date: today() };
  assert.throws(() => applyAction(c, admin, "saveManualActivity", { ...next, date: next.date + "T12:00Z" }), /Ngày hoạt động phải nằm trong tuần/);
  assert.throws(() => applyAction(c, admin, "saveManualActivity", next), /Khoản điểm đã được lưu với nội dung khác/);
  assert.throws(() => applyAction(c, admin, "saveManualActivity", { ...next,
    entryId: "lock-move-old-entry", previousEntryId: manual.entryId }), /Khoản điểm vừa thay đổi/);
  assert.equal(workspaceView(c, user, 1).weeklyScores.find(row => row.memberId === "a1" &&
    row.week === previousWeek)?.points, 3.25);
  assert.equal(c.pointDeductions?.[0].cancelledAt, undefined);
  applyAction(c, admin, "saveManualActivity", { ...next, entryId: "lock-new-entry" });
  assert.equal(weeklyScoreFor(c, "a1", weekId()).points, 2.25);
});
test("A week spanning two months locks at midnight after its 14th day", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T16:59:59Z") });
  const c = fixture();
  const week = "2026-11-30";
  syncWeeks(c, week);
  const data = { memberId: "a1", week, date: "2026-12-06" };
  const manual = { ...data, kind: "special", entryId: "normal-lock-manual", points: 3 };
  const deduction = { ...data, id: "normal-lock-deduction", points: 0.5, reason: "Điều chỉnh tuần" };
  assert.equal(today(), "2026-12-20");
  assert.equal(canEditWeeklyScore(week), true);
  applyAction(c, admin, "saveManualActivity", manual);
  applyAction(c, admin, "deductPoints", deduction);
  const corrected = { ...deduction, id: "normal-cancel-deduction", points: 0.25 };
  applyAction(c, admin, "deductPoints", corrected);
  applyAction(c, admin, "cancelPointDeduction", { id: corrected.id, reason: "Nhập nhầm" });
  assert.equal(weeklyScoreFor(c, "a1", week).points, 2.5);

  t.mock.timers.tick(1000);
  syncWeeks(c);
  assert.equal(today(), "2026-12-21");
  assert.equal(canEditWeeklyScore(week), false);
  assert.equal(canEditWeeklyScore("2026-12-21"), true);
  assert.equal(canEditWeeklyScore("2026-12-28"), false);
  const change = /đã khóa/;
  assert.throws(() => applyAction(c, admin, "saveManualActivity", {
    ...manual, entryId: "normal-lock-edit", previousEntryId: manual.entryId, points: 5,
  }), change);
  assert.throws(() => applyAction(c, admin, "deductPoints", { ...deduction, id: "normal-lock-new-deduction" }), change);
  assert.throws(() => applyAction(c, admin, "cancelPointDeduction", { id: deduction.id, reason: "Nhập nhầm" }), change);
  assert.equal(weeklyScoreFor(c, "a1", week).points, 2.5);
  assert.equal(weeklyScoreFor(c, "a1", weekId()).points, 0);
});

test("Changing the current month's rates cannot reprice points from a locked week", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T05:00:00Z") });
  const club = fixture();
  club.manualActivities = [{ id: "closed-rate-row", memberId: "a1", week: "2026-11-02",
    date: "2026-11-06", kind: "initiative", quantity: 2, note: "", updatedBy: "admin", updatedAt: "2026-11-06" }];
  const before = weeklyScoreFor(club, "a1", "2026-11-02").points;
  assert.notEqual(before, 0);
  const rule = { month: "2026-11", A: 0, B: 0, C: 0, D: 0, E: 0, activities: { initiative: 25 } };
  assert.throws(() => applyAction(club, admin, "settings", { rule }), /tuần đã hết hạn 14 ngày/);
  assert.equal(weeklyScoreFor(club, "a1", "2026-11-02").points, before);
  applyAction(club, admin, "settings", { rule: { ...rule, month: "2026-12" } });
  assert.equal(weeklyScoreFor(club, "a1", "2026-11-02").points, before);
});
test("Weekly public totals cover both months without double counting and do not expose private activity notes", t => {
 t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-01T05:00:00Z") });
 const c=fixture();const old="2026-10-26";syncWeeks(c,old);if(!c.weeks.some(w=>w.id===old))c.weeks.push({...c.weeks[0],id:old,meetingDate:"",entries:[]});
 c.rules.push({month:"2026-11",A:10,B:10,C:5,D:5,activities:{initiative:10,special:20}});
 applyAction(c,admin,"saveManualActivity",{week:old,date:"2026-10-31",memberId:"a2",kind:"initiative",quantity:2,note:"private note"});
 c.manualActivities!.push({id:"legacy-special",week:old,date:"2026-11-01",memberId:"a2",kind:"special",quantity:3,note:"private special",updatedAt:new Date().toISOString(),updatedBy:"a0"});
 assert.equal(scoreFor(c,"a2","2026-10").activityTotal,14);assert.equal(scoreFor(c,"a2","2026-11").activityTotal,60);assert.equal(weeklyScoreFor(c,"a2",old).points,74);
 const v=workspaceView(c,user,1);assert.equal(v.weeklyScores.find(s=>s.week===old&&s.memberId==="a2")?.points,74);
 assert.equal(v.club.manualActivities?.length,0);assert.ok(!JSON.stringify(v).includes("private note"));assert.ok(!JSON.stringify(v).includes("private special"));
});

test("Settings update initiative and peer educator rates and retain stored legacy rates and event points",()=>{
 const c=fixture(),month=today().slice(0,7);createEvent(c);applyAction(c,admin,"settings",{rule:{month,A:10,B:10,C:5,D:5}});assert.equal(c.rules.at(-1)?.activities?.lecture,3);
 applyAction(c,admin,"settings",{rule:{month,A:10,B:10,C:5,D:5,activities:{...Object.fromEntries(ratedActivityKinds.map(k=>[k,2])),lecture:999,c2:999,project:999,special:999}}});
 assert.deepEqual(c.rules.at(-1)?.activities,{lecture:3,c2:4,ddv:2,project:6,initiative:2,special:8});assert.equal(c.events![0].points,6);
 for(const kind of ratedActivityKinds) assert.throws(()=>applyAction(c,admin,"settings",{rule:{month,A:10,B:10,C:5,D:5,activities:{[kind]:-1}}}),/không âm/);
});
test("Excel and weekly scores agree across all active point kinds and keep private points just before deductions",async()=>{
 const c=fixture();createEvent(c);createEvent(c,eventData("event-pending-2",100));const r=register(c);applyAction(c,admin,"reviewActivity",{id:r.id,confirmed:true});register(c,"event-pending-2");
 const data={week:weekId(),date:today(),memberId:"a1"};
 c.rules[0].E=2.75;
 c.weeks.find(w=>w.id===data.week)!.meetingDate=data.date;
 applyAction(c,admin,"entry",{...data,status:"attending",passed:true});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"initiative",quantity:3,note:"Đề xuất mẫu mới"});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"ddv",quantity:2,note:"Tư vấn thành viên"});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"committee",committee:"cm",points:3.25,note:"Soạn tài liệu"});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"special",points:9.5,note:"Bản cũ"});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"special",points:2.5,note:"Hỗ trợ ngoài lịch"});
 applyAction(c,admin,"deductPoints",{...data,id:"excel-all-kinds",points:1.5,reason:"Điều chỉnh điểm"});
 const {buffer,warnings}=await makeReport(c,today().slice(0,7));const book=new ExcelJS.Workbook();await book.xlsx.load(buffer as any);
 assert.equal(book.worksheets.length,6);assert.ok(warnings.some(w=>w.includes("hoạt động")));
 const sheet=book.getWorksheet("Chi tiết hoạt động")!;assert.equal(sheet.rowCount,9);
 const points=[4,5,6,7,8,9].map(r=>Number(sheet.getCell(r,8).value));assert.equal(points.reduce((n,v)=>n+v,0),41.25);
 assert.ok(!JSON.stringify(sheet.getSheetValues()).includes("Bản cũ"));
 assert.equal(sheet.getCell(4,5).value,"NGÀY HỘI C2");assert.equal(sheet.getCell(4,13).value,today());assert.equal(sheet.getCell(4,14).value,today());
 const summary=book.getWorksheet("Điểm")!;
 const headers=summary.getRow(3).values as string[];
 assert.deepEqual(headers.slice(-9),["Điểm sáng kiến","Điểm hỗ trợ đồng đẳng","Điểm sự kiện","Điểm theo ban","Điểm ban Chuyên môn","Điểm chuyên cần","Điểm riêng","Điểm trừ","Lý do"]);
 assert.deepEqual(["Điểm tham gia họp","Điểm sáng kiến","Điểm hỗ trợ đồng đẳng","Điểm sự kiện","Điểm theo ban","Điểm riêng","Điểm trừ"]
   .map(label => summary.getCell(4,headers.indexOf(label)).value),[2.75,21,10,6,3.25,2.5,1.5]);
 const counts = book.getWorksheet("Lượt")!;
 const countHeaders = counts.getRow(3).values as string[];
 assert.equal(counts.getCell(4, countHeaders.indexOf("Tham gia họp")).value, 1);
 assert.deepEqual(["Sáng kiến", "Hỗ trợ đồng đẳng", "Sự kiện"]
   .map(label => counts.getCell(4, countHeaders.indexOf(label)).value),
   [3, 2, 1]);
 assert.equal(countHeaders.includes("Tổng điểm"), false);
 assert.equal(summary.getCell(4, headers.indexOf("Tổng điểm")).value, 44);
 const reason = (label: string) => String(summary.getCell(4,headers.indexOf(label)).value);
 const reasons = reason("Lý do");
 assert.match(reasons, /Điểm riêng · \+2\.5 · Hỗ trợ ngoài lịch/);
 assert.doesNotMatch(reasons, /Bản cũ/);
 assert.match(reasons, /Sáng kiến · \+21 · Đề xuất mẫu mới/);
 assert.match(reasons, /Hỗ trợ đồng đẳng · \+10 · Tư vấn thành viên/);
 assert.match(reasons, /Chuyên môn · \+3\.25 · Soạn tài liệu/);
 assert.match(reasons, /-1\.5 · Điều chỉnh điểm/);
 assert.equal(weeklyScoreFor(c,"a1",weekId()).points,44);
 assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,44);
});
test("Public weekly total uses actual meeting/duty dates, both monthly rates, and excludes drafts/outside week",()=>{
 const c=fixture(),week="2026-10-26";
 c.rules.push({month:"2026-11",A:20,B:15,C:7,D:2,activities:{}});
 c.schedules=[{month:"2026-10",published:true,shifts:[{id:"oct",date:"2026-10-31",period:"am",assignments:[{memberId:"a1",result:"completed"}]}]},
 {month:"2026-11",published:true,shifts:[{id:"nov",date:"2026-11-01",period:"am",assignments:[{memberId:"a1",result:"completed",late:true}]},{id:"draft",date:"2026-11-01",period:"pm",draft:true,assignments:[{memberId:"a1",result:"completed"}]},{id:"next",date:"2026-11-02",period:"am",assignments:[{memberId:"a1",result:"completed"}]}]}];
 c.weeks=[{id:week,meetingDate:"2026-11-01",time:"18:30",location:"C1",closed:true,cancelled:false,entries:[{memberId:"a1",status:"absent",absent:true,excused:false,reason:"",passed:false}]}];
 const score=weeklyScoreFor(c,"a1",week);assert.equal(score.completed,2);assert.equal(score.lateCount,1);assert.equal(score.meetingMissed,1);assert.equal(score.points,21);
 assert.equal(workspaceView(c,user,1).weeklyScores.find(s=>s.memberId==="a1")?.points,21);
});

test("Only BĐH deducts direct points with mandatory reason; same save is idempotent and ignores weights",()=>{
 const c=fixture();const data={id:'deduction-test-1',memberId:'a1',week:weekId(),date:today(),points:3.5,reason:'Không hoàn thành nhiệm vụ'};
 assert.throws(()=>applyAction(c,user,'deductPoints',data),/BĐH/);
 for(const points of [0,-1,NaN,Infinity,100001,1.123,'3'])assert.throws(()=>applyAction(c,admin,'deductPoints',{...data,points}),/Số điểm trừ/);
 assert.throws(()=>applyAction(c,admin,'deductPoints',{...data,reason:' '}),/lý do trừ/);
 assert.throws(()=>applyAction(c,admin,'deductPoints',{...data,date:addDays(weekId(),7)}),/trong tuần/);
 createEvent(c,eventData('event-with-deduction',13.5));const r=register(c,'event-with-deduction');applyAction(c,admin,'reviewActivity',{id:r.id,confirmed:true});
 applyAction(c,admin,'deductPoints',data);applyAction(c,admin,'deductPoints',data);
 assert.equal(c.pointDeductions?.length,1);assert.equal(c.pointDeductions![0].createdBy,'a0');assert.equal(c.pointDeductions![0].reason,data.reason);
 assert.equal(scoreFor(c,'a1',today().slice(0,7)).points,10);assert.equal(weeklyScoreFor(c,'a1',weekId()).activityCounts.deduction,3.5);
 assert.throws(()=>applyAction(c,admin,'deductPoints',{...data,points:9}),/nội dung khác/);
});
test("Multiple deductions accumulate, new week starts at zero, cancellation restores only its own points and retains audit",()=>{
 const c=fixture();const data={id:'deduction-first',memberId:'a1',week:weekId(),date:today(),points:3,reason:'Lý do khoản thứ nhất'};
 applyAction(c,admin,'deductPoints',data);applyAction(c,admin,'deductPoints',{...data,id:'deduction-second',points:2.25,reason:'Lý do khoản thứ hai'});
 assert.equal(activityScoreFor(c,'a1',weekId(),true).activityTotal,-5.25);
 assert.throws(()=>applyAction(c,user,'cancelPointDeduction',{id:data.id,reason:'Nhập nhầm'}),/BĐH/);
 assert.throws(()=>applyAction(c,admin,'cancelPointDeduction',{id:data.id}),/lý do hủy/);
 applyAction(c,admin,'cancelPointDeduction',{id:data.id,reason:'Nhập nhầm khoản này'});applyAction(c,admin,'cancelPointDeduction',{id:data.id,reason:'Nhập nhầm khoản này'});
 assert.equal(activityScoreFor(c,'a1',weekId(),true).activityTotal,-2.25);assert.equal(c.pointDeductions?.length,2);assert.equal(c.pointDeductions![0].reason,data.reason);assert.equal(c.pointDeductions![0].cancelledBy,'a0');
 const before=structuredClone(c.pointDeductions),old=weekId();syncWeeks(c,addDays(old,7));assert.deepEqual(c.pointDeductions,before);assert.equal(activityScoreFor(c,'a1',addDays(old,7),true).activityTotal,0);assert.equal(activityScoreFor(c,'a1',old,true).activityTotal,-2.25);
});
test("Deduction reason is visible only to BĐH and involved member; aggregate weekly deduction is public",()=>{
 const c=fixture();applyAction(c,admin,'deductPoints',{id:'deduction-private',memberId:'a2',week:weekId(),date:today(),points:7,reason:'private deduction reason'});
 const v=workspaceView(c,user,1);assert.equal(v.club.pointDeductions?.length,0);assert.ok(!JSON.stringify(v).includes('private deduction reason'));assert.equal(v.weeklyScores.find(r=>r.memberId==='a2'&&r.week===weekId())?.points,-7);
 assert.equal(workspaceView(c,{...user,userId:'other-activity'},1).club.pointDeductions?.[0].reason,'private deduction reason');assert.equal(workspaceView(c,admin,1).club.pointDeductions?.length,1);
});
test("Monthly Excel exports final effective deductions with reasons and net total",async()=>{
 const c=fixture();const data={id:'deduction-excel-1',memberId:'a1',week:weekId(),date:today(),points:4,reason:'Lý do xuất Excel'};
 applyAction(c,admin,'deductPoints',data);applyAction(c,admin,'deductPoints',{...data,id:'deduction-excel-2',points:2,reason:'Khoản đã hủy'});applyAction(c,admin,'cancelPointDeduction',{id:'deduction-excel-2',reason:'Điều chỉnh nhập nhầm'});
 const {buffer}=await makeReport(c,today().slice(0,7));const book=new ExcelJS.Workbook();await book.xlsx.load(buffer as any);const detail=book.getWorksheet('Chi tiết hoạt động')!;
 assert.equal(detail.getCell('H4').value,-4);assert.equal(detail.getCell('J4').value,data.reason);assert.equal(detail.rowCount,4);
 assert.ok(!JSON.stringify(detail.getSheetValues()).includes('Điều chỉnh nhập nhầm'));
 const summary = book.getWorksheet('Điểm')!;
 const headers = summary.getRow(3).values as string[];
 assert.equal(summary.getCell(4, headers.indexOf("Tổng điểm")).value, -4);
 const reasons = String(summary.getCell(4,headers.indexOf('Lý do')).value);
 assert.match(reasons, /-4 · Lý do xuất Excel/);
 assert.doesNotMatch(reasons, /Khoản đã hủy|Điều chỉnh nhập nhầm/);
});

test("Monthly Excel shows fixed duty penalties and the separate Điều hành multiplier for meetings and infractions", async () => {
  const club = fixture();
  const month = "2026-12", date = "2026-12-01", week = "2026-11-30";
  const member = club.members[1];
  member.committee = "cs";
  club.schedules = [{ month, published: true, shifts: [
    { id: "dec-absent", date, period: "am", assignments: [{ memberId: member.id, result: "unexcused" }] },
    { id: "dec-late", date, period: "pm", assignments: [{ memberId: member.id, result: "completed", late: true }] },
  ] }];
  club.weeks = [{ id: week, meetingDate: date, time: "18:00", location: "", closed: true, cancelled: false,
    entries: [{ memberId: member.id, status: "absent", absent: true, excused: false, reason: "", passed: false }] }];
  club.pointDeductions = [{ id: "dec-penalty", memberId: member.id, date, week, points: 1.25,
    reason: "Vi phạm quy định", createdAt: "", createdBy: club.members[0].id }];
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, month, "2026-12-06")).buffer);
  const values = (sheet: string, row: number, ...labels: string[]) => {
    const report = book.getWorksheet(sheet)!;
    const headers = report.getRow(3).values as string[];
    return labels.map(label => report.getCell(row, headers.indexOf(label)).value);
  };
  assert.deepEqual(values("Điểm", 4, "Điểm tham gia trực", "Điểm trừ vắng trực", "Điểm trừ đi muộn",
    "Điểm trừ vắng họp", "Điểm trừ", "Tổng điểm"), [10, 1, 0.5, 10, 2.5, -4]);
  assert.equal(scoreFor(club, member.id, month).points, -4);
  assert.deepEqual(values("Chi tiết trực", 4, "Điểm trừ vắng trực", "Điểm"), [1, -1]);
  assert.deepEqual(values("Chi tiết trực", 5, "Điểm tham gia trực", "Điểm trừ đi muộn", "Điểm"), [10, 0.5, 9.5]);
  assert.deepEqual(values("Chi tiết họp", 4, "Điểm trừ vắng họp"), [10]);
  assert.deepEqual(values("Chi tiết hoạt động", 4, "Số lượt", "Điểm cuối cùng"), ["", -2.5]);
});

test("Direct special points ignore quantities and historical rate, replace on retry, clear at zero, and reject invalid inputs",()=>{
 const c=fixture(),data={week:weekId(),date:today(),memberId:"a1",kind:"special",points:7.5,quantity:999};
 assert.throws(()=>applyAction(c,user,"saveManualActivity",data),/BĐH/);
 for(const points of [-1,NaN,Infinity,100001,1.123,"5",undefined])assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...data,points}),/Điểm riêng/);
 applyAction(c,admin,"saveManualActivity",data);applyAction(c,admin,"saveManualActivity",data);
 assert.equal(c.manualActivities?.length,1);assert.equal(c.manualActivities![0].quantity,1);
 assert.equal(activityScoreFor(c,"a1",weekId(),true).activityCounts.special,7.5);
 assert.equal(weeklyScoreFor(c,"a1",weekId()).points,7.5);
 applyAction(c,admin,"saveManualActivity",{...data,points:2.25});assert.equal(scoreFor(c,"a1",today().slice(0,7)).points,2.25);
 applyAction(c,admin,"saveManualActivity",{...data,points:0});assert.equal(weeklyScoreFor(c,"a1",weekId()).points,0);
});
test("Legacy special points keep old value until explicitly replaced with direct points",()=>{
 const c=fixture();c.manualActivities=[{id:"old-special",memberId:"a1",week:weekId(),date:today(),kind:"special",quantity:3,note:"",updatedAt:"",updatedBy:"a0"}];
 assert.equal(activityScoreFor(c,"a1",weekId(),true).activityCounts.special,24);
 const row=c.manualActivities[0];assert.equal(row.quantity*activityUnitPoints(c,row),24);
 applyAction(c,admin,"settings",{rule:{month:today().slice(0,7),A:10,B:10,C:5,D:5}});
 assert.equal(weeklyScoreFor(c,"a1",weekId()).points,24);
 applyAction(c,admin,"saveManualActivity",{memberId:"a1",week:weekId(),date:today(),kind:"special",points:11});
 assert.equal(c.manualActivities.length,1);assert.equal(c.manualActivities[0].id,"old-special");assert.equal(weeklyScoreFor(c,"a1",weekId()).points,11);
});
test("Settings preserve old committee rates without accepting new committee coefficients",()=>{
 const c=fixture(),month=today().slice(0,7),committees={dh:10,cm:8.5,tt:6,sk:4,hc:2};
 c.rules[0].committees=committees;
 const data={rule:{month,A:10,B:10,C:5,D:5,committees}};
 assert.throws(()=>applyAction(c,user,"settings",data));
 applyAction(c,admin,"settings",{rule:{month,A:10,B:10,C:5,D:5,committees:{cm:9}}});
 assert.deepEqual(c.rules.at(-1)?.committees,committees);
 applyAction(c,admin,"settings",{rule:{month:"2099-12",A:10,B:10,C:5,D:5}});
 assert.deepEqual(c.rules.at(-1)?.committees,committees);
});
test("Committee scoring allows any active committee and preserves safe edits, audit, and exact Excel totals", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T09:00:00+07:00") });
  const club = fixture();
  const member = club.members[1];
  member.committees = ["cm"];
  const week = weekId();
  const date = "2026-12-02";
  const identity = { memberId: member.id, month: "2026-12", date };
  const deduction = { ...identity, id: "committee-deduction", committee: "tt", time: "09:05", points: 0.5, reason: "Bàn giao trễ" };
  for (const committee of ["tt", "cm"]) {
    applyAction(club, admin, "addPoints", { ...identity, id: `committee-add-${committee}`, committee, points: 1.5, reason: "Hỗ trợ công việc" });
  }
  assert.throws(() => applyAction(club, user, "deductPoints", deduction), /BĐH/);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...deduction, committee: "hc" }), /ban trừ điểm hợp lệ/);
  applyAction(club, admin, "deductPoints", { ...identity, id: "deduction-team-general", points: 0.25, reason: "Điểm trừ chung" });
  applyAction(club, admin, "deductPoints", deduction);
  applyAction(club, admin, "deductPoints", deduction);
  assert.equal(club.pointDeductions!.length, 2);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...deduction, committee: "cm" }), /nội dung khác/);
  const before = weeklyScoreFor(club, member.id, week);
  assert.deepEqual(before.committeePoints, { tt: 1.5, cm: 1.5 });
  assert.equal(before.activityPoints.committee, 3);
  assert.equal(before.activityPoints.deduction, -0.75);
  const notice = workspaceNotificationsFor(club, member.id, Date.now()).findLast(item =>
    item.kind === "score" && item.changes?.some(change => change.reason === deduction.reason));
  assert.equal(notice?.kind, "score");
  if (notice?.kind === "score") assert.deepEqual(notice.changes?.map(change => [change.category, change.detail, change.change]),
    [["Điểm trừ", "Truyền thông", -0.5]]);

  const correction = { ...deduction, id: "committee-deduction-edited", replacesId: deduction.id, points: 0.75, time: "09:15", reason: "Sửa số điểm trừ" };
  applyAction(club, admin, "deductPoints", correction);
  applyAction(club, admin, "deductPoints", correction);
  assert.throws(() => applyAction(club, admin, "deductPoints", { ...correction, id: "stale-committee-correction" }), /đã thay đổi/);
  const original = club.pointDeductions!.find(row => row.id === deduction.id)!;
  assert.equal(original.points, 0.5);
  assert.equal(original.reason, deduction.reason);
  assert.ok(original.cancelledAt);
  assert.equal(club.pointDeductions!.at(-1)?.time, "09:15");
  const score = scoreFor(club, member.id, "2026-12");
  assert.deepEqual(score.committeePoints, { tt: 1.5, cm: 1.5 });
  assert.deepEqual(monthlyScoreboard(club, "2026-12").find(row => row.memberId === member.id)?.committeePoints, score.committeePoints);
  assert.equal(score.activityPoints.deduction, -1);
  assert.equal(score.points, 2);

  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await makeReport(club, "2026-12")).buffer);
  const summary = book.getWorksheet("Điểm")!;
  const headings = summary.getRow(3).values as string[];
  const cell = (label: string) => summary.getCell(4, headings.indexOf(label)).value;
  assert.equal(cell("Điểm ban Truyền thông"), 1.5);
  assert.equal(cell("Điểm ban Chuyên môn"), 1.5);
  assert.equal(cell("Điểm trừ"), 1);
  assert.match(String(cell("Lý do")), /Truyền thông · -0.75 · Sửa số điểm trừ/);
  assert.doesNotMatch(String(cell("Lý do")), /Bàn giao trễ/);

  applyAction(club, admin, "cancelPointDeduction", { id: correction.id, reason: "Nhập nhầm khoản trừ" });
  const restored = weeklyScoreFor(club, member.id, week);
  assert.deepEqual(restored.committeePoints, { tt: 1.5, cm: 1.5 });
  assert.equal(restored.activityPoints.deduction, -0.25);
});

test("BĐH saves equal points independently per committee and edits only the selected weekly score",()=>{
 const c=fixture(),old=weekId();c.rules[0].committees={dh:10,cm:8.5,tt:6,sk:4,hc:2};
 const data={week:old,date:today(),memberId:"a1",kind:"committee",committee:"cm",points:12.75,quantity:999};
 c.members[1].committees = [...committeeKinds];
 assert.throws(()=>applyAction(c,user,"saveManualActivity",data),/BĐH/);
 for(const committee of ["unknown","hc","dh",null,undefined,7])assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...data,committee}),/Chọn một trong/);
 for(const points of [undefined,-1,NaN,Infinity,100001,1.123,"5"])assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...data,points}),/Điểm theo ban/);
 const first={...data,entryId:"committee-cm-equal",previousEntryId:null};
 const second={...data,committee:"tt",entryId:"committee-tt-equal",previousEntryId:null};
 applyAction(c,admin,"saveManualActivity", first);
 assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...second,previousEntryId:first.entryId}),/vừa thay đổi/);
 applyAction(c,admin,"saveManualActivity",second);
 applyAction(c,admin,"saveManualActivity",second);
 assert.deepEqual(c.manualActivities?.map(row=>[row.id,row.committee,row.points]), [
   [first.entryId,"cm",12.75], [second.entryId,"tt",12.75],
 ]);
 assert.equal(weeklyScoreFor(c,"a1",old).activityCounts.committee,25.5);
 assert.equal(scoreFor(c,"a1",data.date.slice(0,7)).activityPoints.committee,25.5);
 applyAction(c,admin,"saveManualActivity",{...data,entryId:"committee-edit-cm",previousEntryId:first.entryId,points:4.5});
 assert.equal(weeklyScoreFor(c,"a1",old).points,17.25);
 assert.throws(()=>applyAction(c,admin,"saveManualActivity",{...data,committee:""}),/Chọn ban và nhập 0/);
 applyAction(c,admin,"saveManualActivity",{...data,entryId:"committee-clear-cm",previousEntryId:first.entryId,points:0});
 assert.equal(weeklyScoreFor(c,"a1",old).points,12.75);
 assert.equal(c.manualActivities?.find(row=>row.id===second.entryId)?.points,12.75);
 const before=structuredClone(c.manualActivities);syncWeeks(c,addDays(old,7));assert.deepEqual(c.manualActivities,before);assert.equal(activityScoreFor(c,"a1",addDays(old,7),true).activityTotal,0);
});
test("Legacy committee scores keep their original monthly rates until explicitly updated", t => {
 t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-01T05:00:00Z") });
 const c=fixture(),week="2026-10-26";syncWeeks(c,week);if(!c.weeks.some(w=>w.id===week))c.weeks.push({...c.weeks[0],id:week,meetingDate:"",entries:[]});
 c.rules[0].committees={cm:3};c.rules.push({month:"2026-11",A:10,B:10,C:5,D:5,committees:{cm:9}});
 const note="private committee note";
 c.manualActivities=[
   {id:"old-october",week,date:"2026-10-31",memberId:"a1",kind:"committee",committee:"cm",quantity:1,note,updatedAt:"",updatedBy:"a0"},
   {id:"old-november",week,date:"2026-11-01",memberId:"a2",kind:"committee",committee:"cm",quantity:1,note,updatedAt:"",updatedBy:"a0"},
 ];
 assert.equal(scoreFor(c,"a1","2026-10").activityTotal,3);
 assert.equal(scoreFor(c,"a2","2026-11").activityTotal,9);
 applyAction(c,admin,"saveManualActivity",{week,date:"2026-11-01",memberId:"a2",kind:"committee",committee:"cm",points:5.5,note});
 assert.equal(c.manualActivities[1].id,"old-november");
 assert.equal(scoreFor(c,"a1","2026-10").activityTotal,3);
 assert.equal(scoreFor(c,"a2","2026-11").activityTotal,5.5);
 const v=workspaceView(c,user,1);assert.ok(!JSON.stringify(v).includes("old-november"));assert.equal(v.weeklyScores.find(s=>s.week===week&&s.memberId==="a2")?.points,5.5);
});
test("Equal committee scores across a month boundary keep their own dates and count in the semester", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-01T05:00:00Z") });
  const c = fixture(), week = "2026-10-26";
  if (!c.weeks.some(row => row.id === week)) c.weeks.push({ ...c.weeks[0], id: week, meetingDate: "", entries: [] });
  c.rules[0].committees = { dh: 2.25 };
  c.manualActivities = [{ id: "old-operations-score", memberId: "a1", kind: "committee", committee: "dh",
    week, date: "2026-10-31", quantity: 1, note: "", updatedAt: "", updatedBy: "a0" }];
  const data = { memberId: "a1", kind: "committee", points: 2.25, week };
  applyAction(c,admin,"saveManualActivity",{ ...data, date: "2026-11-01", committee: "sk", previousEntryId: null });
  assert.equal(weeklyScoreFor(c,"a1",week).activityPoints.committee,4.5);
  assert.equal(scoreFor(c,"a1","2026-10").activityPoints.committee,2.25);
  assert.equal(scoreFor(c,"a1","2026-11").activityPoints.committee,2.25);
  assert.deepEqual(semesterScores(c,"2026-10","2026-11").rows.find(row=>row.memberId==="a1")?.byMonth,
    { "2026-10": 2.25, "2026-11": 2.25 });
  applyAction(c,admin,"saveManualActivity",{ ...data, date: "2026-10-31", committee: "cs", points: 3,
    previousEntryId: "old-operations-score" });
  assert.equal(c.manualActivities.length,2);
  assert.equal(c.manualActivities[0].points,3);
  assert.equal(weeklyScoreFor(c,"a1",week).activityPoints.committee,5.25);
});
test("Retired activity rows are preserved in storage and excluded from weekly scores and Excel",async()=>{
 const c=fixture(),date=today(),week=weekId();
 for(const kind of ["lecture","c2","project"])assert.throws(()=>applyAction(c,admin,"saveManualActivity",{memberId:"a1",kind,quantity:1,date,week}),/hợp lệ/);
 assert.throws(()=>applyAction(c,user,"registerActivity",{kind:"c2",quantity:1,date,week}),/sự kiện do BĐH/);
 c.manualActivities=[{id:"old-project",memberId:"a1",kind:"project",quantity:2,date,week,note:"old entry",updatedAt:"",updatedBy:"a0"}];
 c.activityRegistrations=(["c2","lecture"] as const).map(kind=>({id:"old-"+kind,memberId:"a1",kind,quantity:3,date,week,note:"old registration",status:"confirmed",submittedAt:""}));
 const oldRows=structuredClone([c.manualActivities,c.activityRegistrations]);
 assert.equal(weeklyScoreFor(c,"a1",week).points,0);
 applyAction(c,admin,"settings",{rule:{month:date.slice(0,7),A:10,B:10,C:5,D:5,activities:{c2:0,project:0,lecture:0}}});
 const {buffer}=await makeReport(c,date.slice(0,7)),book=new ExcelJS.Workbook();await book.xlsx.load(buffer as any);
 assert.equal(book.getWorksheet("Chi tiết hoạt động")!.rowCount,3);
 assert.equal(book.getWorksheet("Điểm")!.getCell("E5").value,0);
 assert.deepEqual([c.manualActivities,c.activityRegistrations],oldRows);
 assert.deepEqual(visibleActivityKinds,["initiative","ddv","event","committee","special","deduction"]);
});
test("Retiring a committee keeps its awarded points in weekly, monthly and Excel totals", async () => {
  const c = fixture(), date = today(), week = weekId(), month = date.slice(0, 7);
  c.rules[0].committees = { hc: 2.75 };
  c.manualActivities = [{ id: "historical-award", memberId: "a1", kind: "committee", committee: "hc", week, date, quantity: 1, note: "", updatedAt: "", updatedBy: "a0" }];
  c.logs = [{ at: date, actor: "Admin", text: "Nhập Điểm theo ban: Member, Ban HC · 2.75 điểm, ngày " + date }];
  assert.equal(weeklyScoreFor(c, "a1", week).points, 2.75);
  assert.equal(scoreFor(c, "a1", month).points, 2.75);
  assert.match(workspaceView(c, admin, 1).club.logs[0].text, /Member, 2.75 điểm/);
  const { buffer } = await makeReport(c, month);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as any);
  const row = book.getWorksheet("Chi tiết hoạt động")!.getRow(4);
  assert.equal(row.getCell(5).value, "Điểm theo ban");
  assert.equal(row.getCell(8).value, 2.75);
  assert.equal(c.manualActivities[0].committee, "hc");
});
test("Excel reports direct special and committee points, with the selected ban and no per-visit figures for committee points",async()=>{
 const c=fixture();c.rules[0].committees={dh:10,cm:8.5,tt:6,sk:4,hc:2};const data={memberId:"a1",week:weekId(),date:today()};
 applyAction(c,admin,"saveManualActivity",{...data,kind:"special",points:7.5});applyAction(c,admin,"saveManualActivity",{...data,kind:"committee",committee:"cm",points:13.25});
 applyAction(c,admin,"saveManualActivity",{...data,kind:"committee",committee:"tt",points:13.25});
 const {buffer}=await makeReport(c,today().slice(0,7)),book=new ExcelJS.Workbook();await book.xlsx.load(buffer as any);
 const summary=book.getWorksheet("Điểm")!,detail=book.getWorksheet("Chi tiết hoạt động")!,rules=book.getWorksheet("Quy tắc điểm")!;
 const headers=summary.getRow(3).values as string[];
 assert.equal(summary.getCell(4,headers.indexOf("Điểm riêng")).value,7.5);assert.equal(summary.getCell(4,headers.indexOf("Điểm theo ban")).value,26.5);assert.equal(summary.getCell(4,headers.indexOf("Tổng điểm")).value,34);
 assert.ok(!headers.some(h=>h?.includes("Hoạt động C2")||h?.includes("Hoạt động dự án")));
 const rows:number[]=[];detail.eachRow((r,i)=>{if(i>3)rows.push(Number(r.getCell(8).value));});assert.deepEqual(rows,[7.5,13.25,13.25]);
 assert.equal(detail.getCell("E5").value,"Chuyên môn");assert.equal(detail.getCell("E6").value,"Truyền thông");
 assert.equal(detail.getCell("F5").text,"");assert.equal(detail.getCell("G5").text,"");
 const ruleLabels:string[]=[];rules.eachRow((r,i)=>{if(i>3)ruleLabels.push(String(r.getCell(1).value));});
 assert.ok(ruleLabels.includes("Điểm theo ban"));assert.ok(!ruleLabels.includes("Hoạt động C2"));assert.ok(!ruleLabels.includes("Hoạt động dự án"));
});
