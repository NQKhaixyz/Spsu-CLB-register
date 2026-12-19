import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { applyAction } from "../lib/actions";
import { cbhtActivityRule } from "../lib/assignment-activity";
import { applyCurrentCbhtRule, applyDecemberAssignmentRates, assignClubWork, assignmentAnswer, assignmentStoredKeys, clubAssignmentsFor, getAssignmentSubmission, publishAssignmentSolution, recordAssignmentSubmission, removeDeletedAssignmentScores, requestAssignmentRevision, returnAssignmentActivityGrade, returnAssignmentGrade } from "../lib/club-assignments";
import { clubFormsFor, publishClubForm, submitClubForm, updateClubForm } from "../lib/club-forms";
import { closeWeek, createClub, newEntry, scoreFor, weeklyScoreFor, type Member, type Week } from "../lib/club";
import { makeReport } from "../lib/excel";
import { formEntryView } from "../lib/form-entry";
import { scoreDetails } from "../lib/score-details";
import { eraseMemberData } from "../lib/member-deletion";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";
import { assignedWorkList } from "../lib/work-list";
import { workFileKey } from "../lib/work-files";

const createdAt = Date.parse("2026-12-03T15:00:00+07:00");
const deadline = Date.parse("2026-12-05T00:00:00+07:00");
const identity = (member: Member) => ({ userId: member.userId!, displayName: member.name, email: "" });

function fixture() {
  const [admin, first, second, other] = ["admin", "first", "second", "other"].map((id, index): Member => ({
    id, name: id, userId: "assignment-" + id, studentId: "ST-" + id,
    role: index === 0 ? "admin" : "member", active: true, joined: "2026-11-01",
    availability: [], extraDuties: false,
  }));
  const club = createClub(admin.userId!);
  club.members = [admin, first, second, other];
  const draft = { id: crypto.randomUUID(), title: "Bài tập", instructions: "Đọc tài liệu", dueOn: "2026-12-04", recipients: [second.id, first.id, first.id] };
  return { club, admin, first, second, other, draft };
}

test("Deleting an assignment removes its recorded points and older deleted assignments leave no points", () => {
  const { club, admin, first, draft } = fixture();
  const kept = { ...draft, id: crypto.randomUUID(), title: "Bài còn hoạt động" };
  assignClubWork(club, admin, draft, createdAt);
  assignClubWork(club, admin, kept, createdAt);
  const month = "2026-12";
  club.assignmentActivityRecords = [draft.id, kept.id, crypto.randomUUID()].map((assignmentId, index) => ({
    assignmentId, memberId: first.id, month, title: "Bài chấm",
    history: [{ at: createdAt, reviewerId: admin.id, points: [0.75, 0.25, 0.5][index],
      delta: [0.75, 0.25, 0.5][index], feedback: "", errors: 0, reason: "reviewed" }],
  }));
  assert.equal(scoreFor(club, first.id, month).assignmentActivityPoints, 1.5);
  applyAction(club, identity(admin), "deleteClubAssignment", { id: draft.id, confirm: draft.id });
  assert.equal(scoreFor(club, first.id, month).assignmentActivityPoints, 0.75);
  assert.equal(removeDeletedAssignmentScores(club), true);
  assert.deepEqual(club.assignmentActivityRecords?.map(row => row.assignmentId), [kept.id]);
  assert.equal(scoreFor(club, first.id, month).assignmentActivityPoints, 0.25);
  assert.equal(removeDeletedAssignmentScores(club), false);
});

test("BĐH can publish and edit a regular assignment solution for its readers", () => {
  const { club, admin, first, other, draft } = fixture();
  const file = { id: crypto.randomUUID(), name: "Đáp án.pdf", type: "application/pdf", bytes: 1000 };
  assignClubWork(club, admin, draft, createdAt);
  const publish = { id: draft.id, text: "Đáp án mẫu", workFiles: [file], keepFiles: [], version: 0 };
  assert.equal(clubAssignmentsFor(club, first, createdAt)[0].solution, undefined);
  assert.throws(() => publishAssignmentSolution(club, first, publish, createdAt), /Chỉ BĐH/);
  assert.throws(() => publishAssignmentSolution(club, admin, { id: draft.id, version: 0 }, createdAt), /Nhập đáp án/);
  publishAssignmentSolution(club, admin, publish, createdAt);
  publishAssignmentSolution(club, admin, publish, createdAt);
  assert.deepEqual(clubAssignmentsFor(club, first, createdAt)[0].solution?.files, [file]);
  assert.equal(clubAssignmentsFor(club, other, createdAt).length, 0);
  assert.ok(assignmentStoredKeys(club).has(workFileKey(file.id)));
  const edit = { id: draft.id, text: "Đáp án đã sửa", keepFiles: [], version: 1 };
  publishAssignmentSolution(club, admin, edit, createdAt + 1000);
  assert.throws(() => publishAssignmentSolution(club, admin, { ...edit, text: "Bản cũ" }, createdAt + 2000), /vừa được cập nhật/);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 1000)[0].solution?.text, edit.text);
  assert.ok(!assignmentStoredKeys(club).has(workFileKey(file.id)));
  club.clubAssignments![0].formId = crypto.randomUUID();
  assert.throws(() => publishAssignmentSolution(club, admin, edit, createdAt), /bài tập thường/);
  assert.equal(clubAssignmentsFor(club, first, createdAt)[0].solution, undefined);
});

test("Weekly participation combines redemptions and corrected homework once, and peer details omit private grading feedback", async () => {
  const { club, admin, first, draft } = fixture();
  const memberId = first.id;
  const month = "2026-12";
  const week = "2026-11-30";
  club.assignmentActivityRecords = [{ assignmentId: draft.id, memberId, month, title: "Bài ôn tập",
    history: [
      { at: createdAt, reviewerId: admin.id, points: 0.25, delta: 0.25, errors: 0, feedback: "Nhận xét riêng tư", reason: "reviewed" },
      { at: createdAt + 7 * 86400000, reviewerId: admin.id, points: -0.5, delta: -0.75, errors: 2, feedback: "Trao đổi riêng tư", reason: "reviewed" },
    ] }];
  club.monthlyCreditAwards = [{ memberId, month, pointCents: 25 }];
  club.games = { wallets: {}, rooms: [], exchangeReceipts: [{ memberId, month, operationId: "office-credit", at: createdAt,
    pointCents: 25, spentCents: 555500, balanceChangeCents: -555500 }] };
  club.manualActivities = [{ memberId, id: "manual-score", week, date: "2026-12-04", kind: "special", quantity: 1,
    points: 0.125, note: "Chuẩn bị hoạt động", updatedAt: new Date(createdAt).toISOString(), updatedBy: admin.id }];
  const weekly = weeklyScoreFor(club, memberId, week);
  assert.equal(weekly.assignmentActivityPoints, -0.5);
  assert.equal(weekly.points, -0.125);
  assert.equal(weeklyScoreFor(club, memberId, "2026-12-07").points, 0);
  assert.equal(scoreFor(club, memberId, month).points, weekly.points);
  for (const period of [{ month }, { week }]) {
    const details = scoreDetails(club, first, period);
    assert.equal(details.lines.reduce((sum, item) => sum + item.points, 0), weekly.points);
    assert.match(JSON.stringify(details), /Bài ôn tập.*2 lỗi/);
    assert.match(JSON.stringify(details), /Chuẩn bị hoạt động/);
    assert.doesNotMatch(JSON.stringify(details), /riêng tư/);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await makeReport(club, month, "2026-12-14")).buffer);
  const sheet = workbook.getWorksheet("Điểm")!;
  const headers = sheet.getRow(3).values as unknown[];
  const row = sheet.getRows(4, sheet.rowCount - 3)!.find(row => row.getCell(2).value === first.studentId)!;
  assert.ok(!headers.includes("Điểm bài tập"));
  assert.equal(row.getCell(headers.indexOf("Điểm chuyên cần")).value, -0.25);
  assert.match(String(row.getCell(headers.indexOf("Lý do")).value), /Bài ôn tập/);
});

test("The existing CBHT assignment receives the December rule once and retains its published work", () => {
  const { club, admin, first, second, draft } = fixture();
  first.studentId = "202612345";
  second.studentId = "202512345";
  const id = "299671bd-3e7e-4722-81d8-7e254571626e";
  assignClubWork(club, admin, { ...draft, id, allowResubmit: true }, createdAt);
  const submission = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt + 1 };
  recordAssignmentSubmission(club, first, id, submission);
  const work = club.clubAssignments![0];
  assert.equal(applyCurrentCbhtRule(club), true);
  assert.equal(applyCurrentCbhtRule(club), false);
  assert.equal(work.dueOn, draft.dueOn);
  assert.deepEqual(work.submissions, [submission]);
  assert.deepEqual(work.activityRule, { ...cbhtActivityRule, lateExempt: [], missingExempt: [], resubmit: [first.id] });
  assert.equal(club.assignmentActivityRecords, undefined);
});

test("Assigned graders can open and return work only for their assignment and cannot grade themselves", () => {
  const { club, admin, first, second, other, draft } = fixture();
  assignClubWork(club, admin, { ...draft, graders: [second.id] }, createdAt);
  const submission = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt + 1 };
  recordAssignmentSubmission(club, first, draft.id, submission);
  const grade = { id: draft.id, memberId: first.id, submissionId: submission.id, points: 8, version: 0 };
  assert.deepEqual(clubAssignmentsFor(club, second, createdAt + 2)[0].recipients, [first.id]);
  assert.equal(getAssignmentSubmission(club, second, draft.id, first.id), submission);
  assert.equal(getAssignmentSubmission(club, other, draft.id, first.id), undefined);
  assert.throws(() => returnAssignmentGrade(club, other, grade, createdAt + 3), /người được phân công/);
  assert.throws(() => returnAssignmentGrade(club, second, { ...grade, memberId: second.id }, createdAt + 3), /người được phân công/);
  returnAssignmentGrade(club, second, grade, createdAt + 3);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 4)[0].submitted?.grade?.points, 8);
  assert.equal(clubAssignmentsFor(club, second, createdAt + 4)[0].canGrade, true);
  assert.equal(workspaceView(club, identity(second), 1).isAdmin, false);
  assignClubWork(club, admin, { ...draft, graders: [], version: 0 }, createdAt + 5, true);
  assert.equal(getAssignmentSubmission(club, second, draft.id, first.id), undefined);
  assert.equal(clubAssignmentsFor(club, second, createdAt + 6)[0].canGrade, undefined);
});

test("Replacing materials on a published assignment preserves submissions", () => {
  const { club, admin, first, draft } = fixture();
  const pdf = { id: crypto.randomUUID(), name: "Tài liệu.pdf", bytes: 5, type: "application/pdf" };
  const png = { id: crypto.randomUUID(), name: "Tài liệu.png", bytes: 8, type: "image/png" };
  assignClubWork(club, admin, { ...draft, workFiles: [pdf] }, createdAt);
  const submission = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt + 1 };
  recordAssignmentSubmission(club, first, draft.id, submission);
  assignClubWork(club, admin, { ...draft, version: 0, keepMaterials: [], workFiles: [png] }, createdAt + 2, true);
  assert.deepEqual(clubAssignmentsFor(club, first, createdAt + 3)[0].materials, [png]);
  assert.equal(getAssignmentSubmission(club, first, draft.id, first.id), submission);
});

test("CBHT grading previews exact deductions, confirms once and retains monthly point history on correction", () => {
  const { club, admin, first, second, other, draft } = fixture();
  const config = { ...draft, graders: [other.id], allowLate: true, activityRule: { ...cbhtActivityRule, lateExempt: [first.id], resubmit: [first.id] } };
  assignClubWork(club, admin, config, createdAt);
  const firstAttempt = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: deadline };
  recordAssignmentSubmission(club, first, draft.id, firstAttempt);
  const target = { id: draft.id, memberId: first.id, submissionId: firstAttempt.id, version: 0, assignmentVersion: 0, deduct: true };
  assert.throws(() => returnAssignmentActivityGrade(club, second, { ...target, errors: 0 }, deadline + 1), /không được chấm/);
  assert.throws(() => returnAssignmentActivityGrade(club, other, { ...target, memberId: second.id, submissionId: null }, createdAt + 1), /Chờ đến hạn/);
  returnAssignmentActivityGrade(club, other, { ...target, errors: 0, feedback: "Đủ yêu cầu" }, deadline + 1);
  returnAssignmentActivityGrade(club, other, { ...target, errors: 0, feedback: "Đủ yêu cầu" }, deadline + 2);
  assert.equal(scoreFor(club, first.id, "2026-12").assignmentActivityPoints, 0.5);
  assert.equal(scoreFor(club, first.id, "2026-11").assignmentActivityPoints, undefined);
  assert.equal(club.assignmentActivityRecords?.[0].history.length, 1);
  assert.throws(() => returnAssignmentActivityGrade(club, other, { ...target, errors: 3 }, deadline + 3), /vừa được người khác cập nhật/);
  returnAssignmentActivityGrade(club, other, { ...target, errors: 11, version: 1 }, deadline + 3);
  assert.equal(scoreFor(club, first.id, "2026-12").assignmentActivityPoints, -2.5);
  assert.deepEqual(club.assignmentActivityRecords?.[0].history.map(row => row.delta), [0.5, -3]);
  returnAssignmentActivityGrade(club, other, { ...target, memberId: second.id, submissionId: null }, deadline + 4);
  assert.equal(scoreFor(club, second.id, "2026-12").assignmentActivityPoints, -2.5);
  const secondAttempt = { ...firstAttempt, id: crypto.randomUUID(), operationId: crypto.randomUUID(), submittedAt: deadline + 5 };
  recordAssignmentSubmission(club, first, draft.id, secondAttempt, { previousSubmission: firstAttempt.id });
  assert.throws(() => returnAssignmentActivityGrade(club, other, { ...target, errors: 0, version: 2 }, deadline + 6), /Bài nộp vừa thay đổi/);
  returnAssignmentActivityGrade(club, other, { ...target, submissionId: secondAttempt.id, errors: 1, version: 2 }, deadline + 6);
  assert.equal(scoreFor(club, first.id, "2026-12").assignmentActivityPoints, -0.25);
  const secondLate = { ...firstAttempt, id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: second.id, submittedAt: deadline + 7 };
  recordAssignmentSubmission(club, second, draft.id, secondLate);
  assert.throws(() => recordAssignmentSubmission(club, second, draft.id, { ...secondLate, id: crypto.randomUUID(), operationId: crypto.randomUUID() }),
    /đã nộp bài tập/);
  returnAssignmentActivityGrade(club, other, { ...target, memberId: second.id, submissionId: secondLate.id, errors: 0, version: 1 }, deadline + 8);
  assert.equal(scoreFor(club, second.id, "2026-12").assignmentActivityPoints, -2.5);
  const visible = clubAssignmentsFor(club, first, deadline + 9)[0];
  assert.equal(visible.ownActivityScore?.points, -0.25);
  assert.equal(visible.ownActivityScore?.history, undefined);
  assert.equal(visible.activityScores?.length, 1);
  assert.equal(workspaceView(club, identity(first), 1).club.assignmentActivityRecords, undefined);
  assert.throws(() => returnAssignmentActivityGrade(club, other, { ...target, submissionId: secondAttempt.id, errors: 2, version: 3 },
    Date.parse("2027-01-15T00:00:00+07:00")), /đã khóa/);
});

test("Grading can record errors without a deduction and rate changes immediately recalculate posted scores", () => {
  const { club, admin, first, second, draft } = fixture();
  const config = { ...draft, activityRule: { ...cbhtActivityRule, bonus: 0.25, perError: 0.5 } };
  assignClubWork(club, admin, config, createdAt);
  const gradeOne = (memberId: string, errors: number, deduct: boolean) => {
    const submission = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId, submittedAt: createdAt + 1 };
    recordAssignmentSubmission(club, club.members.find(member => member.id === memberId)!, draft.id, submission);
    const payload = { id: draft.id, memberId, submissionId: submission.id, errors, deduct, version: 0, assignmentVersion: 0 };
    returnAssignmentActivityGrade(club, admin, payload, createdAt + 2);
    return { ...payload, version: 1 };
  };
  const clean = gradeOne(first.id, 0, false);
  const withErrors = gradeOne(second.id, 3, false);
  const latest = (memberId: string) => club.assignmentActivityRecords!.find(record => record.memberId === memberId)!.history.at(-1)!;
  assert.equal(latest(first.id).points, 0.25);
  assert.equal(latest(second.id).points, 0);
  assert.equal(latest(second.id).errors, 3);
  const rollout = Date.parse("2026-12-08T10:00:00+07:00");
  assert.equal(applyDecemberAssignmentRates(club, rollout), true);
  assert.equal(applyDecemberAssignmentRates(club, rollout + 1), false);
  assert.equal(latest(first.id).points, 0.5);
  assert.equal(latest(first.id).rateChange, true);
  assert.equal(latest(second.id).deduct, false);
  returnAssignmentActivityGrade(club, admin, { ...withErrors, deduct: true, assignmentVersion: 1 }, rollout + 2);
  assert.equal(latest(second.id).points, -0.75);
  assignClubWork(club, admin, { ...config, version: 1, activityRule: { ...config.activityRule, bonus: 1, perError: 0.1 } }, rollout + 3, true);
  assert.equal(latest(first.id).points, 1);
  assert.equal(latest(second.id).points, -0.3);
  assert.equal(latest(second.id).submissionId, withErrors.submissionId);
  assert.equal(latest(first.id).submissionId, clean.submissionId);
});

test("Assignment formatting is preserved for recipients, survives a retry and can be removed on edit", () => {
  const { club, admin, first, draft } = fixture();
  const formatted = { ...draft, instructions: "  Đọc kỹ  ", instructionsEmphasis: [[0, 5, "both"], [6, 10, "italic"]] };
  assignClubWork(club, admin, formatted, createdAt);
  assignClubWork(club, admin, formatted, createdAt);
  const view = clubAssignmentsFor(club, first, createdAt);
  assert.equal(view.length, 1);
  assert.equal(view[0].instructions, "Đọc kỹ");
  assert.deepEqual(view[0].instructionsEmphasis, [[0, 3, "both"], [4, 6, "italic"]]);
  assert.throws(() => assignClubWork(club, admin, { ...formatted, instructionsEmphasis: [] }, createdAt), /Mã bài tập/);
  assignClubWork(club, admin, { ...formatted, instructionsEmphasis: [], version: view[0].version ?? 0 }, createdAt + 1, true);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 1)[0].instructionsEmphasis, undefined);
});

test("The shared homework list includes standalone Forms and merges linked work for its own recipients", () => {
  const { club, admin, first, second, other, draft } = fixture();
  const form = { id: crypto.randomUUID(), title: "Phiếu", audience: "members", recipients: [first.id, second.id],
    questions: [{ prompt: "Chọn A", options: ["A", "B"], correct: 0 }] };
  const standalone = { ...form, id: crypto.randomUUID(), title: "Form độc lập" };
  const linked = { ...draft, id: crypto.randomUUID(), formId: form.id, recipients: [first.id] };
  const now = createdAt + 10;
  const rows = (viewer: Member) => assignedWorkList(clubAssignmentsFor(club, viewer, now), clubFormsFor(club, viewer, now))
    .map(entry => [entry.area, entry.item.id]);
  publishClubForm(club, admin, form, createdAt);
  assignClubWork(club, admin, draft, createdAt + 1);
  assignClubWork(club, admin, { ...linked, draft: true }, createdAt + 2);
  publishClubForm(club, admin, standalone, createdAt + 3);
  const ordinaryRow = ["assignment", draft.id], linkedRow = ["assignment", linked.id];
  const formRow = ["form", form.id], standaloneRow = ["form", standalone.id];
  assert.deepEqual(rows(admin), [standaloneRow, linkedRow, ordinaryRow]);
  assert.deepEqual(rows(first), [standaloneRow, ordinaryRow, formRow]);
  assignClubWork(club, admin, { ...linked, version: 0 }, createdAt + 4, true);
  assert.deepEqual(rows(first), [standaloneRow, linkedRow, ordinaryRow]);
  assert.deepEqual(rows(second), [standaloneRow, ordinaryRow, formRow]);
  assert.deepEqual(rows(other), []);
});

test("Assignment audiences resolve one active roster snapshot across overlapping and legacy committees", () => {
  const { club, admin, first, second, other, draft } = fixture();
  first.committees = ["tt", "cm"];
  second.committee = "cm";
  other.committees = ["sk"];
  admin.committees = ["cm"];
  club.members.push({ ...first, id: "paused", active: false }, { ...second, id: "no-login", userId: undefined });
  const group = { ...draft, audience: "committees", committees: ["tt", "cm", "cm"], recipients: [other.id] };
  assignClubWork(club, admin, group, createdAt);
  const work = club.clubAssignments![0];
  assert.deepEqual(work.recipients, [first.id, second.id]);
  assert.deepEqual(workspaceNotificationsFor(club, other.id, createdAt), []);
  first.committees = ["sk"];
  other.committees = ["cm"];
  assignClubWork(club, admin, group, createdAt);
  assignClubWork(club, admin, { ...group, title: "Sửa hướng dẫn", version: 0 }, createdAt, true);
  assert.deepEqual(work.recipients, [first.id, second.id]);
  assert.equal(workspaceNotificationsFor(club, first.id, createdAt).length, 1);
  assert.throws(() => assignClubWork(club, admin, { ...group, id: crypto.randomUUID(), committees: [] }, createdAt), /Chọn ít nhất một ban/);
  assert.throws(() => assignClubWork(club, admin, { ...group, id: crypto.randomUUID(), committees: ["bad"] }, createdAt), /ban hợp lệ/);
  assignClubWork(club, admin, { ...draft, id: crypto.randomUUID(), audience: "all", recipients: [] }, createdAt);
  assert.deepEqual(club.clubAssignments![1].recipients, [first.id, other.id, second.id]);
});

test("Absence homework uses the selected meeting at publication and keeps that roster on retries and edits", () => {
  const { club, admin, first, second, other, draft } = fixture();
  const week: Week = { id: "2026-11-30", meetingDate: "2026-12-02", time: "18:00", location: "C1", cancelled: false, closed: false,
    entries: [newEntry(first.id), newEntry(second.id), { ...newEntry(other.id), status: "attending" }] };
  const next = { ...week, id: "2026-12-07", meetingDate: "2026-12-09", entries: [] };
  club.weeks = [week, next];
  const data = { ...draft, audience: "meetingAbsent", week: week.id, recipients: [other.id] };
  assert.throws(() => assignClubWork(club, admin, data, createdAt), /chưa có người nhận/);
  assert.throws(() => assignClubWork(club, admin, { ...data, week: "missing" }, createdAt), /Chọn buổi họp/);
  assignClubWork(club, admin, { ...data, draft: true }, createdAt);
  const work = club.clubAssignments![0];
  assert.deepEqual(work.recipients, []);
  assert.deepEqual(clubAssignmentsFor(club, other, createdAt), []);
  Object.assign(week.entries[0], { status: "absent", excused: true, reason: "Trùng lịch" });
  for (const member of [admin, { ...first, id: "paused", active: false }, { ...first, id: "late-join", joined: "2026-12-03" },
    { ...first, id: "no-login", userId: undefined }]) {
    if (member !== admin) club.members.push(member);
    week.entries.push({ ...newEntry(member.id), status: "absent", excused: true });
  }
  closeWeek(week);
  assert.equal(week.entries[1].status, "absent");
  assignClubWork(club, admin, { ...data, version: 0 }, createdAt, true);
  assert.deepEqual(work.recipients, [first.id]);
  assert.equal(work.recipientWeek, week.id);
  assert.equal(workspaceNotificationsFor(club, first.id, createdAt).length, 1);
  assert.deepEqual(workspaceNotificationsFor(club, second.id, createdAt), []);
  assert.deepEqual(clubAssignmentsFor(club, other, createdAt), []);
  Object.assign(week.entries[0], { status: "attending", excused: false });
  Object.assign(week.entries[1], { status: "absent", excused: true });
  week.cancelled = true;
  assignClubWork(club, admin, data, createdAt);
  assignClubWork(club, admin, { ...data, version: 1, title: "Đổi tiêu đề" }, createdAt, true);
  assert.deepEqual(work.recipients, [first.id]);
  assert.equal(workspaceNotificationsFor(club, first.id, createdAt).length, 1);
  assert.throws(() => assignClubWork(club, admin, { ...data, id: crypto.randomUUID() }, createdAt), /Chọn buổi họp/);
  assert.throws(() => assignClubWork(club, admin, { ...data, week: next.id, version: 2 }, createdAt, true), /chưa có người nhận/);
});

test("BĐH assigns work to selected members and only they receive the task and notification", t => {
  t.mock.timers.enable({ apis: ["Date"], now: createdAt });
  const { club, admin, first, second, other, draft } = fixture();
  assert.throws(() => applyAction(club, identity(first), "assignClubWork", draft), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "assignClubWork", { ...draft, recipients: [other.id, "missing"] }), /không còn hoạt động/);
  assert.throws(() => applyAction(club, identity(admin), "assignClubWork", { ...draft, dueOn: "2026-12-02" }), /từ hôm nay/);
  applyAction(club, identity(admin), "assignClubWork", draft);
  applyAction(club, identity(admin), "assignClubWork", draft);
  for (const member of [first, second]) {
    const view = workspaceView(club, identity(member), 1);
    assert.equal("clubAssignments" in view.club, false);
    assert.equal(view.assignments?.[0].id, draft.id);
    assert.equal(view.assignments?.[0].recipients, undefined);
    assert.equal(view.assignments?.[0].submissions, undefined);
    const inbox = workspaceNotificationsFor(club, member.id, createdAt);
    assert.equal(inbox.length, 1);
    assert.ok(inbox[0].kind === "activity" && inbox[0].target.area === "assignment" && inbox[0].target.assignmentId === draft.id);
  }
  assert.deepEqual(workspaceView(club, identity(other), 1).assignments, []);
  assert.deepEqual(workspaceNotificationsFor(club, other.id, createdAt), []);
  assert.deepEqual(clubAssignmentsFor(club, admin, createdAt)[0].recipients, [first.id, second.id]);
});

test("Each eligible member can submit once, with submissions at the deadline in Vietnam marked late", t => {
  t.mock.timers.enable({ apis: ["Date"], now: createdAt });
  const { club, admin, first, second, other, draft } = fixture();
  applyAction(club, identity(admin), "assignClubWork", draft);
  const receipt = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: deadline - 1 };
  assert.throws(() => recordAssignmentSubmission(club, other, draft.id, { ...receipt, memberId: other.id }), /không được giao/);
  assert.equal(recordAssignmentSubmission(club, first, draft.id, receipt), receipt);
  assert.equal(recordAssignmentSubmission(club, first, draft.id, { ...receipt, id: crypto.randomUUID(), submittedAt: deadline }), receipt);
  assert.throws(() => recordAssignmentSubmission(club, first, draft.id, { ...receipt, operationId: crypto.randomUUID() }), /đã nộp/);
  assert.throws(() => requestAssignmentRevision(club, admin, { id: draft.id, memberId: first.id, submissionId: receipt.id }, deadline),
    /Bật Cho phép nộp lại/);
  recordAssignmentSubmission(club, second, draft.id, { id: crypto.randomUUID(), operationId: crypto.randomUUID(),
    memberId: second.id, submittedAt: deadline });
  assert.equal(getAssignmentSubmission(club, first, draft.id, first.id), receipt);
  assert.equal(getAssignmentSubmission(club, admin, draft.id, first.id), receipt);
  assert.equal(getAssignmentSubmission(club, second, draft.id, first.id), undefined);
  assert.equal(clubAssignmentsFor(club, first, deadline)[0].submitted?.submittedAt, deadline - 1);
  assert.equal(clubAssignmentsFor(club, second, deadline)[0].pastDue, true);
  assert.equal(clubAssignmentsFor(club, second, deadline)[0].submitted?.late, true);
  assert.equal(clubAssignmentsFor(club, admin, deadline)[0].submissions?.length, 2);
  eraseMemberData(club, admin, first);
  assert.deepEqual(clubAssignmentsFor(club, admin, deadline)[0].recipients, [second.id]);
  assert.equal(getAssignmentSubmission(club, admin, draft.id, first.id), undefined);
});

test("A submission can contain a text answer, web link or file", () => {
  assert.deepEqual(assignmentAnswer({ text: " Câu trả lời ", link: "" }), { text: "Câu trả lời", link: "" });
  assert.deepEqual(assignmentAnswer({ text: "", link: "https://example.com/work" }), { text: "", link: "https://example.com/work" });
  const file = { name: "bai.pdf", type: "application/pdf", bytes: 10 };
  assert.equal(assignmentAnswer({ text: "", link: "" }, file).file, file);
  assert.throws(() => assignmentAnswer({ text: "", link: "" }), /Nhập bài làm/);
  assert.throws(() => assignmentAnswer({ text: "", link: "ftp://example.com/work" }), /http/);
});

test("BĐH returns a private assignment score and edits use the last returned grade version", t => {
  t.mock.timers.enable({ apis: ["Date"], now: createdAt });
  const { club, admin, first, second, other, draft } = fixture();
  applyAction(club, identity(admin), "assignClubWork", { ...draft, maxPoints: 10 });
  const grade = { id: draft.id, memberId: first.id, version: 0, points: 8.75, feedback: "Bổ sung nguồn tham khảo" };
  assert.throws(() => applyAction(club, identity(admin), "returnAssignmentGrade", grade), /chưa nộp/);
  recordAssignmentSubmission(club, first, draft.id, {
    id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt,
  });
  assert.throws(() => applyAction(club, identity(first), "returnAssignmentGrade", grade), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, identity(admin), "returnAssignmentGrade", { ...grade, points: 10.01 }), /từ 0 đến 10/);
  applyAction(club, identity(admin), "returnAssignmentGrade", grade);
  applyAction(club, identity(admin), "returnAssignmentGrade", grade);
  const own = workspaceView(club, identity(first), 1).assignments?.[0];
  assert.equal(own?.maxPoints, 10);
  assert.deepEqual(own?.submitted?.grade, { version: 1, points: 8.75, feedback: grade.feedback, returnedAt: createdAt });
  assert.equal(own?.submissions, undefined);
  assert.equal(workspaceView(club, identity(second), 1).assignments?.[0]?.submitted, undefined);
  assert.deepEqual(workspaceView(club, identity(other), 1).assignments, []);
  assert.equal(workspaceNotificationsFor(club, first.id, createdAt).filter(notice =>
    notice.kind === "activity" && notice.title.startsWith("Đã trả bài")).length, 1);
  assert.equal(workspaceNotificationsFor(club, second.id, createdAt).length, 1);
  assert.throws(() => applyAction(club, identity(admin), "returnAssignmentGrade", { ...grade, points: 9 }), /vừa được cập nhật/);
  applyAction(club, identity(admin), "returnAssignmentGrade", { ...grade, points: 0, version: 1 });
  assert.equal(clubAssignmentsFor(club, first, createdAt)[0].submitted?.grade?.points, 0);
  eraseMemberData(club, admin, first);
  assert.deepEqual(club.clubAssignments?.[0].grades, []);
});

test("Late submissions are accepted between the due time and closing time", () => {
  const { club, admin, first, second, draft } = fixture();
  const due = Date.parse("2026-12-03T15:10:00+07:00");
  const close = Date.parse("2026-12-03T15:20:00+07:00");
  const data = { ...draft, dueOn: undefined, dueAt: "2026-12-03T15:10", closesAt: "2026-12-03T15:20" };
  assert.throws(() => assignClubWork(club, admin, { ...data, closesAt: "2026-12-03T15:08" }, createdAt), /từ hạn nộp/);
  assignClubWork(club, admin, data, createdAt);
  const receipt = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: due + 1 };
  recordAssignmentSubmission(club, first, draft.id, receipt);
  assert.equal(clubAssignmentsFor(club, first, due + 2)[0].submitted?.late, true);
  assert.equal(clubAssignmentsFor(club, second, due + 2)[0].closed, false);
  assert.equal(clubAssignmentsFor(club, second, close)[0].closed, true);
  assert.equal(clubAssignmentsFor(club, second, close)[0].canSubmit, false);
  const attempted = {
    id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: second.id, submittedAt: close,
  };
  assert.throws(() => recordAssignmentSubmission(club, second, draft.id, attempted), /đã đóng nhận bài/);
  assert.equal(recordAssignmentSubmission(club, first, draft.id, { ...receipt, submittedAt: close }), receipt);
  const { closesAt: _close, ...unchanged } = data;
  assignClubWork(club, admin, { ...unchanged, version: 0, instructions: "Đọc lại tài liệu" }, close, true);
  assert.equal(clubAssignmentsFor(club, second, close)[0].closesAt, close);
  assignClubWork(club, admin, { ...unchanged, version: 1, closesAt: "" }, close, true);
  recordAssignmentSubmission(club, second, draft.id, attempted);
  assert.equal(clubAssignmentsFor(club, second, close)[0].submitted?.late, true);
});

test("A previous attempt limit is honored until BĐH saves the assignment-wide setting", () => {
  const { club, admin, first, draft } = fixture();
  const work = { ...draft, resubmissionLimit: 1 };
  assignClubWork(club, admin, work, createdAt);
  const receipt = (offset: number) => ({ id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: deadline + offset });
  const send = (data: ReturnType<typeof receipt>, previousSubmission?: string) =>
    recordAssignmentSubmission(club, first, draft.id, data, { previousSubmission });
  const firstReceipt = send(receipt(-1));
  assert.equal(clubAssignmentsFor(club, first, deadline)[0].canSubmit, true);
  const secondReceipt = send(receipt(0), firstReceipt.id);
  const thirdReceipt = receipt(1);
  assert.equal(send(secondReceipt, firstReceipt.id), secondReceipt);
  assert.equal(clubAssignmentsFor(club, first, deadline + 1)[0].canSubmit, false);
  assert.throws(() => send(thirdReceipt, secondReceipt.id), /hết lượt/);
  assignClubWork(club, admin, { ...draft, allowResubmit: true, version: 0 }, createdAt + 1, true);
  send(thirdReceipt, secondReceipt.id);
  const view = clubAssignmentsFor(club, first, deadline + 1)[0];
  assert.deepEqual(view.history?.map(item => item.attempt), [1, 2, 3]);
  assert.equal(view.canSubmit, true);
  assert.equal(club.clubAssignments?.[0].resubmissionLimit, undefined);
});

test("Activity assignments display custom rules and apply one retake setting across recipients", () => {
  const { club, admin, first, second, other, draft } = fixture();
  const activityRule = { ...cbhtActivityRule, bonus: 0.75, perError: 0.3, maxDeduction: 1.2,
    missingPenalty: 1.5, latePenalty: 1, lateExempt: [first.id], missingExempt: [second.id], resubmit: [first.id] };
  const work = { ...draft, activityRule };
  const get = (member = first) => clubAssignmentsFor(club, member, createdAt + 10)[0];
  assignClubWork(club, admin, work, createdAt);
  assert.equal(get(first).resubmissionAllowed, true);
  assert.equal(get(second).resubmissionAllowed, false);
  assert.equal(get(other), undefined);
  assert.deepEqual(get(first).gradingPolicy, {
    mode: "activity", month: "2026-12", bonus: 0.75, perError: 0.3, maxDeduction: 1.2,
    missingPenalty: 1.5, latePenalty: 1, lateExempt: true, missingExempt: false, firstSubmissionCounts: false,
  });
  const secondPolicy = get(second).gradingPolicy;
  assert.ok(secondPolicy?.mode === "activity");
  assert.equal(secondPolicy.lateExempt, false);
  assert.equal(secondPolicy.missingExempt, true);
  assert.equal(secondPolicy.firstSubmissionCounts, true);
  assert.deepEqual(get(second).activityRule?.lateExempt, []);

  assignClubWork(club, admin, { ...work, version: 0, allowResubmit: true }, createdAt + 1, true);
  assert.equal(club.clubAssignments?.[0].activityRule?.resubmit, undefined);
  const send = (member: Member, offset: number, previousSubmission?: string) =>
    recordAssignmentSubmission(club, member, draft.id, { id: crypto.randomUUID(), operationId: crypto.randomUUID(),
      memberId: member.id, submittedAt: createdAt + offset }, { previousSubmission });
  const latest: string[] = [];
  for (const member of [first, second]) {
    const initial = send(member, 2);
    const secondReceipt = send(member, 3, initial.id);
    const thirdReceipt = send(member, 4, secondReceipt.id);
    assert.equal(get(member).canSubmit, true);
    latest.push(thirdReceipt.id);
  }
  assignClubWork(club, admin, { ...work, version: 1, allowResubmit: false }, createdAt + 5, true);
  assert.equal(get(first).canSubmit, false);
  assert.throws(() => send(first, 6, latest[0]), /hết lượt/);
  assert.throws(() => send(second, 6, latest[1]), /hết lượt/);
  assert.deepEqual(get(admin).submissions?.map(row => row.id), latest);
  assert.ok([first, second].every(member => get(member).history?.length === 3));
});

test("A linked Form automatically records the assignment submission for the selected members", () => {
  const { club, admin, first, second, other, draft } = fixture();
  const due = Date.parse("2026-12-03T15:10:00+07:00");
  const close = Date.parse("2026-12-03T15:20:00+07:00");
  const formId = crypto.randomUUID();
  const form = { id: formId, title: "Bài trắc nghiệm", audience: "members", recipients: [first.id, second.id, other.id],
    questions: [{ prompt: "Chọn A", options: ["A", "B"], correct: 0 }] };
  publishClubForm(club, admin, form, createdAt);
  const work = { ...draft, dueOn: undefined, dueAt: "2026-12-03T15:10", closesAt: "2026-12-03T15:20", resubmissionLimit: 1, formId };
  assignClubWork(club, admin, work, createdAt);
  assert.throws(() => assignClubWork(club, admin, { ...work, id: crypto.randomUUID() }, createdAt), /đã được gắn/);
  assert.throws(() => updateClubForm(club, admin, { ...form, version: 0, recipients: [first.id, other.id] }, createdAt), /Giữ người nhận/);
  assert.throws(() => updateClubForm(club, admin, { ...form, version: 0, opensAt: "2026-12-03T15:20" }, createdAt), /Giờ mở Form/);
  updateClubForm(club, admin, { ...form, version: 0, opensAt: "2026-12-03T15:10" }, createdAt);
  assert.throws(() => recordAssignmentSubmission(club, first, draft.id, {
    id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt,
  }), /Mở Form/);
  assert.equal(clubFormsFor(club, first, close - 1)[0].closed, false);
  assert.equal(clubFormsFor(club, first, close)[0].closure, "assignment");
  assert.equal(clubFormsFor(club, other, close)[0].closed, false);
  const answer = { id: formId, version: 1, answers: [0] };
  assert.throws(() => submitClubForm(club, second, answer, close), /Bài tập liên kết đã đóng/);
  submitClubForm(club, second, answer, close - 1);
  submitClubForm(club, other, answer, close);
  submitClubForm(club, first, { ...answer, responseId: crypto.randomUUID() }, due);
  submitClubForm(club, first, { ...answer, responseId: crypto.randomUUID() }, due + 1);
  assert.throws(() => submitClubForm(club, first, { ...answer, responseId: crypto.randomUUID() }, due + 2), /hết lượt/);
  assert.equal(clubAssignmentsFor(club, first, close)[0].submitted?.submittedAt, due + 1);
  assert.equal(clubAssignmentsFor(club, first, close)[0].submitted?.late, true);
  assert.equal(clubAssignmentsFor(club, admin, close)[0].submissions?.length, 2);
  const view = formEntryView(club, club.forms![0], first, close);
  assert.equal(view.closure, "assignment");
  assert.equal(view.canStart, false);
  assert.ok(view.results.every(result => result.late));
  assert.deepEqual(view.assignmentGradingPolicy, { mode: "numeric", maxPoints: 100 });
  assert.equal(formEntryView(club, club.forms![0], other, close).assignmentGradingPolicy, undefined);
  assignClubWork(club, admin, { ...work, allowResubmit: true, version: 0 }, due + 2, true);
  assert.equal(formEntryView(club, club.forms![0], first, due + 2).canStart, true);
  submitClubForm(club, first, { ...answer, responseId: crypto.randomUUID() }, due + 2);
  assignClubWork(club, admin, { ...work, allowResubmit: false, version: 1 }, due + 3, true);
  assert.equal(formEntryView(club, club.forms![0], first, due + 3).canStart, false);
  assert.throws(() => submitClubForm(club, first, { ...answer, responseId: crypto.randomUUID() }, due + 3), /hết lượt/);
  assert.equal(club.clubAssignments?.[0].submissions.length, 0);
  applyAction(club, identity(admin), "returnAssignmentGrade", { id: draft.id, memberId: first.id, version: 0, points: 90 });
  assert.equal(clubAssignmentsFor(club, first, close)[0].submitted?.grade?.points, 90);
  assert.equal(clubFormsFor(club, first, close)[0].result?.points, 1);
});

test("Assignments separate unpublished work, a saved draft, a grade draft and the next submitted version", () => {
  const { club, admin, first, second, draft } = fixture();
  assignClubWork(club, admin, { ...draft, draft: true, allowResubmit: true }, createdAt);
  assert.deepEqual(clubAssignmentsFor(club, first, createdAt), []);
  assignClubWork(club, admin, { ...draft, version: 0 }, createdAt, true);
  const saved = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: createdAt + 10 };
  recordAssignmentSubmission(club, first, draft.id, saved, { draft: true });
  assert.equal(clubAssignmentsFor(club, first, createdAt + 20)[0].savedDraft?.id, saved.id);
  assert.equal(clubAssignmentsFor(club, admin, createdAt + 20)[0].submissions?.length, 0);
  const submitted = { ...saved, id: crypto.randomUUID(), operationId: crypto.randomUUID(), submittedAt: createdAt + 20 };
  recordAssignmentSubmission(club, first, draft.id, submitted, { previousDraft: saved.id });
  const grade = { id: draft.id, memberId: first.id, submissionId: submitted.id, version: 0, points: 80 };
  returnAssignmentGrade(club, admin, grade, createdAt + 30, true);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 30)[0].submitted?.grade, undefined);
  assert.equal(clubAssignmentsFor(club, admin, createdAt + 30)[0].submissions?.[0].status, "graded");
  returnAssignmentGrade(club, admin, { ...grade, draftVersion: 1 }, createdAt + 40);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 40)[0].submitted?.grade?.points, 80);
  assert.equal(clubAssignmentsFor(club, second, createdAt + 40)[0].history, undefined);
  requestAssignmentRevision(club, admin, { ...grade, note: "Bổ sung tài liệu" }, createdAt + 50);
  assert.equal(clubAssignmentsFor(club, first, createdAt + 50)[0].submitted?.status, "revision");
  const again = { ...submitted, id: crypto.randomUUID(), operationId: crypto.randomUUID(), submittedAt: createdAt + 60 };
  recordAssignmentSubmission(club, first, draft.id, again, { previousSubmission: submitted.id });
  assert.equal(clubAssignmentsFor(club, first, createdAt + 60)[0].submitted?.status, "resubmitted");
  assert.deepEqual(clubAssignmentsFor(club, first, createdAt + 60)[0].history?.map(row => row.grade?.points), [80, undefined]);
  assert.throws(() => returnAssignmentGrade(club, admin, grade, createdAt + 60), /vừa nộp lại/);
});
