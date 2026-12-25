import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { applyAction } from "../lib/actions";
import { closeWeek, createClub, meetingAutoCloseAt, meetingResultEntry, newEntry, reopenWeek, rulesFor, scoreFor,
  settleScheduledMeetings, syncWeeks, weeklyScoreFor, type Member, type Week } from "../lib/club";
import { classifyFirstAttendanceSlip, clubFormsFor, closeClubForm, deleteClubForm, formStoredKeys, gradeClubForm, publishClubForm, reopenClubForm,
  submitClubForm, syncMeetingFormRecipients, updateClubForm } from "../lib/club-forms";
import { assignClubWork } from "../lib/club-assignments";
import { regulationFormTemplate } from "./fixtures/regulation-form";
import { checkFormProgress, guestFormMember, saveFormProgress, settleExpiredFormAttempts, startFormAttempt } from "../lib/form-attempts";
import { formQuestionPages, shuffledIndices } from "../lib/form-settings";
import { formEntryView } from "../lib/form-entry";
import { resetDecemberCredits } from "../lib/december-credit-reset";
import { makeReport } from "../lib/excel";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";
import { deleteFormTemplates, formTemplateContent, formTemplateKey, recordFormTemplate, templateSummaries } from "../lib/form-templates";
import { workFileKey } from "../lib/work-files";
import { meetingWorkRecipients, type MeetingAudience } from "../lib/work-audience";

function fixture() {
  const [admin, present, excused, absent, none] = ["admin", "present", "excused", "absent", "none"].map((id, index): Member => ({
    id, name: id, userId: "u-" + id, studentId: "FORM-" + id, role: index === 0 ? "admin" : "member",
    active: true, joined: "2026-10-01", availability: [], extraDuties: false,
  }));
  const club = createClub(admin.userId!);
  club.members = [admin, present, excused, absent, none];
  const week: Week = {
    id: "2026-11-30", meetingDate: "2026-12-02", time: "18:30", location: "C1", cancelled: false, closed: true,
    entries: [
      { ...newEntry(present.id), status: "attending" },
      { ...newEntry(excused.id), status: "absent", absent: true, excused: true },
      { ...newEntry(absent.id), status: "absent", absent: true },
      { ...newEntry(none.id), status: "absent", absent: true, excused: true },
    ],
  };
  club.weeks = [week];
  const at = Date.parse("2026-12-02T20:00:00+07:00");
  resetDecemberCredits(club, at);
  const draft = {
    id: crypto.randomUUID(), title: "Phiếu họp", audience: "meeting", threshold: 2, week: week.id,
    questions: [
      { prompt: "Câu 1", options: ["Phương án 1", "Phương án 2"], correct: 0 },
      { prompt: "Câu 2", options: ["Phương án 1", "Phương án 2"], correct: 1 },
    ],
  };
  return { club, admin, present, excused, absent, none, week, at, draft };
}

test("Form sections survive templates and publication, shuffle within each part, and retain original answer order", () => {
  const { club, admin, present, at, draft } = fixture();
  const options = ["Một", "Hai"];
  const settings = { shuffle: "locked", lockFrom: 2, lockTo: 3 };
  const questions = [
    { prompt: "Câu A", options, correct: 0, section: "Phần A", sectionDescription: "Đọc tình huống trước." },
    { prompt: "Câu B", options, correct: 1 },
    { prompt: "Câu C", options, correct: 0, section: "Phần B" },
    { prompt: "Câu D", options, correct: 1 },
    { prompt: "Câu E", options, correct: 0 },
  ];
  const template = formTemplateContent(club, admin, { title: "Form theo phần", mode: "quiz", questions, settings });
  publishClubForm(club, admin, { ...draft, ...template, audience: "members", recipients: [present.id], threshold: undefined }, at);
  const form = club.forms![0];
  const entry = formEntryView(club, form, present, at);
  const pages = formQuestionPages(entry.questions, entry.settings, "attempt-sections");
  assert.deepEqual(pages.map(({ title, description }) => [title, description]), [
    ["Phần A", "Đọc tình huống trước."], ["Phần B", undefined],
  ]);
  assert.deepEqual(pages[0].indices, [0, 1]);
  assert.equal(pages[1].indices[0], 2);
  assert.deepEqual([...pages[1].indices].sort(), [2, 3, 4]);
  assert.equal(entry.questions[0].correct, undefined);
  submitClubForm(club, present, { id: form.id, answers: [0, 1, 0, 1, 0] }, at + 1);
  assert.equal(form.responses[0].correct, 5);
});

test("New attendance slips require a pass for registered attendees and excused absences", async () => {
  const { club, admin, present, excused, absent, none, week, draft } = fixture();
  const at = Date.parse("2026-12-23T18:00:00+07:00");
  Object.assign(week, { id: "2026-12-21", meetingDate: "2026-12-23", closed: false });
  week.entries[2] = { ...newEntry(absent.id), status: "attending", passed: true };
  club.rules = [{ month: "2026-12", A: 0.25, B: 1, C: 0.5, D: 0.5, E: 0.5, F: 0.25 }];
  publishClubForm(club, admin, { ...draft, kind: "attendance", audience: "all", week: week.id }, at);
  const form = club.forms![0];
  assert.equal(form.kind, "attendance");
  assert.equal(form.audience, "meeting");
  assert.deepEqual(form.recipients, [present.id, excused.id, absent.id, none.id]);
  assert.deepEqual(form.attendance, { week: week.id, threshold: 2 });
  const submitted = (member: Member, answers: number[], time = at + 1) => submitClubForm(club, member, { id: form.id, answers }, time);
  submitted(present, [0, 1]);
  submitted(excused, [0, 1]);
  submitted(absent, [1, 0]);
  closeWeek(week);
  assert.deepEqual(week.entries.map(entry => {
    const outcome = meetingResultEntry(week, entry);
    return [outcome.status, outcome.excused];
  }), [["attending", false], ["absent", true], ["absent", false], ["absent", false]]);
  assert.deepEqual([present, excused, absent, none].map(member => scoreFor(club, member.id, "2026-12").points),
    [0.5, 0, -0.5, -0.5]);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).passed, 0);
  const { buffer } = await makeReport(club, "2026-12");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const meeting = workbook.getWorksheet("Chi tiết họp")!;
  const labels = meeting.getRow(3).values as string[];
  const excusedRow = meeting.getRows(4, meeting.rowCount - 3)!
    .find(row => row.getCell(labels.indexOf("MSSV")).value === excused.studentId)!;
  assert.equal(excusedRow.getCell(labels.indexOf("Kết quả")).value, "Vắng");
  assert.equal(excusedRow.getCell(labels.indexOf("Có phép")).value, "Có");
  assert.equal(excusedRow.getCell(labels.indexOf("Tham gia họp")).value, "Không");
  assert.equal(week.entries[3].excused, true);
  submitted(none, [0, 1], at + 3600_000);
  assert.equal(meetingResultEntry(week, week.entries[3]).excused, true);
  assert.equal(scoreFor(club, none.id, "2026-12").points, 0);
});

test("Classifying Phiếu điểm danh số 1 preserves its responses and earlier meeting points", () => {
  const { club, admin, excused, at, draft } = fixture();
  club.rules = [{ month: "2026-12", A: 0.25, B: 1, C: 0.5, D: 0.5, E: 0.5, F: 0.25 }];
  publishClubForm(club, admin, { ...draft, title: "Phiếu điểm danh số 1" }, at);
  const form = club.forms![0];
  submitClubForm(club, excused, { id: form.id, answers: [0, 1] }, at + 1);
  const previous = structuredClone(form);
  assert.equal(scoreFor(club, excused.id, "2026-12").points, 0.25);
  assert.equal(classifyFirstAttendanceSlip(club), true);
  assert.equal(classifyFirstAttendanceSlip(club), false);
  assert.deepEqual(form, { ...previous, kind: "attendance" });
  assert.equal(scoreFor(club, excused.id, "2026-12").points, 0.25);
});

test("The attendance Form follows registration and still credits an on-time submission after the automatic meeting close", () => {
  const { club, admin, present, excused, absent, none, week, draft } = fixture();
  const before = Date.parse("2026-12-02T17:00:00+07:00");
  const deadline = Date.parse("2026-12-02T19:00:00+07:00");
  week.closed = false;
  week.entries = [present, excused, absent, none].map(member => newEntry(member.id));
  publishClubForm(club, admin, { ...draft, audience: "meetingRegistered", useAttendance: true,
    opensAt: "2026-12-02T18:30", endsAt: "2026-12-02T20:00" }, before);
  const form = club.forms![0];
  assert.deepEqual(form.recipients, []);
  for (const entry of week.entries.slice(0, 3)) entry.status = "attending";
  assert.equal(syncMeetingFormRecipients(club, before + 1), true);
  assert.deepEqual(form.recipients, [present.id, excused.id, absent.id]);
  assert.equal(clubFormsFor(club, present, before + 1).length, 1);
  assert.equal(syncMeetingFormRecipients(club, before + 2), false);
  assert.equal(workspaceNotificationsFor(club, present.id, before + 2).filter(item => item.kind === "activity").length, 1);
  Object.assign(week.entries[1], { status: "absent", excused: true, absent: true });
  assert.equal(syncMeetingFormRecipients(club, before + 3), true);
  assert.deepEqual(form.recipients, [present.id, absent.id]);
  assert.equal(clubFormsFor(club, excused, before + 3).length, 0);
  assert.equal(workspaceNotificationsFor(club, excused.id, before + 3).some(item => item.kind === "activity"), false);
  submitClubForm(club, present, { id: form.id, answers: [0, 1] }, deadline - 1);

  assert.equal(meetingAutoCloseAt(week), deadline);
  assert.equal(settleScheduledMeetings(club, deadline - 1), false);
  assert.equal(settleScheduledMeetings(club, deadline), true);
  assert.equal(week.autoClosedAt, deadline);
  assert.equal(settleScheduledMeetings(club, deadline + 1), false);
  assert.equal(meetingResultEntry(week, week.entries[2]).absent, true);
  assert.equal(syncMeetingFormRecipients(club, deadline + 1), false);
  assert.equal(clubFormsFor(club, absent, deadline + 1)[0].closed, false);

  submitClubForm(club, absent, { id: form.id, answers: [0, 1] }, deadline + 15 * 60_000);
  assert.equal(meetingResultEntry(week, week.entries[2]).status, "attending");
  assert.equal(week.entries[2].formPassed, true);
  assert.equal(week.closed, true);
  assert.throws(() => submitClubForm(club, none, { id: form.id, answers: [0, 1] }, deadline + 1), /không có quyền/);
  reopenWeek(week);
  assert.equal(settleScheduledMeetings(club, deadline + 15 * 60_000 + 1), false);
  assert.equal(week.closed, false);
  assert.equal(week.entries[2].formPassed, true);
});

test("A late Sunday meeting waits until 30 minutes after start even when the next week becomes active", t => {
  const { club, week } = fixture();
  const before = Date.parse("2026-12-07T00:05:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: before });
  Object.assign(week, { meetingDate: "2026-12-06", time: "23:50", closed: false });
  syncWeeks(club);
  assert.equal(week.closed, false);
  assert.equal(settleScheduledMeetings(club, before + 14 * 60_000), false);
  assert.equal(settleScheduledMeetings(club, before + 15 * 60_000), true);
  assert.equal(week.closed, true);
});

test("Form emphasis survives trimming, template reuse, member and public entry, and can be cleared", () => {
  const { club, admin, present, at, draft } = fixture();
  const body = { ...draft, threshold: 1, mode: "quiz", audience: "members", recipients: [present.id],
    description: " Ban cán sự đọc kỹ ", descriptionEmphasis: [[0, 11, "bold"], [12, 19, "italic"]],
    questions: [{ ...draft.questions[0], prompt: "  Đọc 📖\nkỹ  ", promptEmphasis: [[2, 5, "bold"], [6, 8, "italic"], [9, 11, "both"]] }] };
  const saved = formTemplateContent(club, admin, body);
  const bands = [[0, 3, "bold"], [4, 6, "italic"], [7, 9, "both"]];
  assert.equal(saved.questions[0].prompt, "Đọc 📖\nkỹ");
  assert.deepEqual(saved.questions[0].promptEmphasis, bands);
  publishClubForm(club, admin, { ...body, ...saved }, at);
  const memberView = workspaceView(club, { userId: present.userId!, displayName: present.name, email: "" }, 1).forms?.[0];
  assert.ok(memberView);
  const form = club.forms![0];
  for (const view of [memberView, formEntryView(club, form, present, at)]) {
    assert.equal(view.description, saved.description);
    assert.deepEqual(view.descriptionEmphasis, saved.descriptionEmphasis);
    assert.deepEqual(view.questions[0].promptEmphasis, bands);
    assert.equal(view.questions[0].correct, undefined);
  }
  assert.throws(() => formTemplateContent(club, admin, { ...body, descriptionEmphasis: [[0, 3, "bold"], [2, 5, "italic"]] }), /Định dạng/);
  const plain = { ...body, description: "**Nguyên văn**", descriptionEmphasis: [],
    questions: [{ ...draft.questions[0], prompt: "<b>Nguyên văn</b>" }] };
  updateClubForm(club, admin, plain, at + 1);
  const cleared = formEntryView(club, form, present, at + 2);
  assert.equal(cleared.description, plain.description);
  assert.equal(cleared.descriptionEmphasis, undefined);
  assert.equal(cleared.questions[0].prompt, plain.questions[0].prompt);
  assert.equal(cleared.questions[0].promptEmphasis, undefined);
});

test("Saving a reusable Form preserves its definition without publishing or copying delivery or responses", () => {
  const { club, admin, present, at, draft } = fixture();
  const body = { ...draft, mode: "quiz", description: "Hướng dẫn", operationId: crypto.randomUUID(), version: 0,
    settings: { anyone: true, duration: 15, passRules: [{ minimum: 1 }] }, showResults: false, threshold: 1,
    responses: [{ memberId: present.id }], endsAt: at, recipients: [present.id] };
  const first = crypto.randomUUID(), changed = crypto.randomUUID();
  assert.throws(() => recordFormTemplate(club, present, body, first, at), /Chỉ BĐH/);
  assert.throws(() => recordFormTemplate(club, { ...admin, active: false }, body, first, at), /Chỉ BĐH/);
  const template = formTemplateContent(club, admin, body);
  assert.equal(template.questions[0].correct, 0);
  assert.equal(template.settings?.duration, 15);
  assert.deepEqual(template.settings?.passRules, [{ minimum: 1 }]);
  assert.equal(template.showResults, false);
  assert.equal(template.threshold, 1);
  assert.equal(template.settings?.anyone, undefined);
  for (const key of ["responses", "endsAt", "recipients", "week", "audience"]) assert.ok(!(key in template));
  assert.deepEqual(templateSummaries(club), []);
  recordFormTemplate(club, admin, body, first, at);
  recordFormTemplate(club, admin, body, changed, at + 1);
  assert.deepEqual(templateSummaries(club), [{ id: body.id, mode: "quiz", title: body.title, questionCount: 2, savedAt: at, version: 1 }]);
  assert.ok(formStoredKeys(club).has(formTemplateKey(first)));
  assert.ok(!formStoredKeys(club).has(formTemplateKey(changed)));
  const rename = { ...body, operationId: crypto.randomUUID(), title: "Mẫu mới" };
  assert.throws(() => recordFormTemplate(club, admin, rename, changed, at), /vừa được cập nhật/);
  recordFormTemplate(club, admin, { ...rename, version: 1 }, changed, at + 2);
  assert.equal(templateSummaries(club)[0].title, rename.title);
  assert.equal(club.formTemplates?.length, 1);
  assert.ok(!formStoredKeys(club).has(formTemplateKey(first)));
  assert.deepEqual(clubFormsFor(club, present, at), []);
  assert.deepEqual(workspaceNotificationsFor(club, present.id, at), []);
  assert.equal("formTemplates" in workspaceView(club, { userId: present.userId!, displayName: present.name, email: "" }, 1).club, false);
});

test("BĐH can edit and remove template records without changing a live Form or its images", () => {
  const { club, admin, present, at, draft } = fixture();
  const image = { id: crypto.randomUUID(), name: "anh.png", type: "image/png", bytes: 10 };
  const definition = { ...draft, threshold: 1, mode: "quiz", audience: "all", operationId: crypto.randomUUID(), version: 0,
    questions: [{ ...draft.questions[0], imageId: image.id, explanation: "Nội dung cũ" }], workImages: [image] };
  const before = crypto.randomUUID();
  recordFormTemplate(club, admin, definition, before, at);
  const live = { ...definition, id: crypto.randomUUID(), sourceTemplateId: draft.id, workImages: [] };
  publishClubForm(club, admin, live, at + 1);
  submitClubForm(club, present, { id: live.id, answers: [0] }, at + 2);
  const edit = { ...definition, version: 1, operationId: crypto.randomUUID(), title: "Mẫu đã sửa",
    sourceTemplateId: draft.id, workImages: [] };
  const after = crypto.randomUUID();
  recordFormTemplate(club, { ...admin, id: "another-admin" }, edit, after, at + 3);
  const templates = [{ id: draft.id, version: 2 }];
  assert.equal(templateSummaries(club).length, 1);
  assert.equal(templateSummaries(club)[0].title, edit.title);
  assert.equal(club.forms![0].title, "PHIẾU HỌP");
  assert.throws(() => deleteFormTemplates(club, present, { templates }), /Chỉ BĐH/);
  assert.throws(() => deleteFormTemplates(club, admin, { templates: [{ ...templates[0], version: 1 }] }), /đã thay đổi/);
  deleteFormTemplates(club, admin, { templates, all: true });
  assert.deepEqual(templateSummaries(club), []);
  assert.deepEqual([...formStoredKeys(club)], [workFileKey(image.id)]);
  assert.equal(club.forms![0].responses[0].correct, 1);
  assert.equal(clubFormsFor(club, admin, at + 3)[0].questions[0].explanation, undefined);
});

test("An explicit attendance Form deadline controls submission while late answers leave attendance locked", () => {
  const { club, admin, present, draft, at, week } = fixture();
  const before = Date.parse("2026-12-22T09:59:00+07:00");
  const end = Date.parse("2026-12-22T12:00:00+07:00");
  publishClubForm(club, admin, { ...draft, endsAt: "2026-12-22T12:00" }, at);
  const form = club.forms![0];
  const view = formEntryView(club, form, present, before);
  assert.equal(view.endsAt, end);
  assert.equal(view.closed, false);
  assert.equal(view.canStart, true);
  closeClubForm(club, admin, form.id, before - 1);
  assert.equal(formEntryView(club, form, present, before).closure, "manual");
  reopenClubForm(club, admin, form.id, before);
  submitClubForm(club, present, { id: form.id, answers: [0, 1] }, before);
  assert.equal(form.responses[0].correct, 2);
  assert.equal(week.entries.find(row => row.memberId === present.id)?.formPassed, undefined);
  assert.equal(formEntryView(club, form, present, end).closure, "deadline");
});

test("Active attempt retains progress when BĐH edits Form wording, with stale saves rejected", () => {
  const { club, admin, present, at, draft } = fixture();
  publishClubForm(club, admin, { ...draft, audience: "all" }, at);
  const form = club.forms![0];
  const session = startFormAttempt(club, form, present, crypto.randomUUID(), at);
  const progress = crypto.randomUUID();
  checkFormProgress(session, null);
  const saved = saveFormProgress(club, form, present, session, [0, null], "hash", at + 2, progress);
  assert.deepEqual(saved.answers, [0, null]);
  assert.throws(() => checkFormProgress(session, null), /Tiến độ đã thay đổi/);
  assert.equal(clubFormsFor(club, admin, at + 3)[0].questionsLocked, true);
  const data = { id: form.id, version: 0, title: "Đề đã sửa", description: "Mô tả",
    questionWording: [{ prompt: "Câu một", options: ["Một", "Hai"] }, { prompt: "Câu hai", options: ["Một", "Hai"] }] };
  assert.throws(() => updateClubForm(club, admin, { ...data, questions: [] }, at + 3), /Đã có người bắt đầu/);
  updateClubForm(club, admin, data, at + 4);
  assert.equal(form.version, 1);
  assert.equal(form.questions[0].prompt, "Câu một");
  assert.equal(form.questions[0].correct, 0);
  assert.throws(() => updateClubForm(club, admin, data, at + 5), /vừa được chỉnh sửa/);
  const view = formEntryView(club, form, present, at + 5, saved.answers);
  assert.deepEqual(view.session?.answers, [0, null]);
  assert.equal(view.session?.progressId, progress);
  submitClubForm(club, present, { id: form.id, version: 1, responseId: session.id, answers: [0, 1] }, at + 6);
  assert.equal(form.responses[0].correct, 2);
});

test("Question images survive source deletion and stay available when a saved template is reused independently", () => {
  const { club, admin, present, excused, at } = fixture();
  const image = { id: crypto.randomUUID(), name: "anh.png", type: "image/png", bytes: 10 };
  const question = { prompt: "Chọn A", options: ["A", "B"], correct: 0, imageId: image.id };
  const original = { id: crypto.randomUUID(), title: "Phiếu gốc", mode: "quiz", audience: "members", recipients: [present.id],
    questions: [question], workImages: [image] };
  publishClubForm(club, admin, original, at);
  const saved = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), sourceFormId: original.id,
    version: 0, title: "Trong thư viện", mode: "quiz", questions: [question] };
  recordFormTemplate(club, admin, saved, crypto.randomUUID(), at);
  deleteClubForm(club, admin, { id: original.id, confirm: original.id }, at);
  assert.ok(formStoredKeys(club).has(workFileKey(image.id)));
  const copy = { id: crypto.randomUUID(), title: "Bài từ mẫu", mode: "quiz", questions: [question], sourceTemplateId: saved.id,
    audience: "members", recipients: [excused.id] };
  assert.throws(() => publishClubForm(club, admin, { ...copy, questions: [{ ...question, imageId: crypto.randomUUID() }] }, at), /Ảnh minh họa/);
  publishClubForm(club, admin, copy, at);
  assert.deepEqual(club.forms![0].questions[0].image, image);
  submitClubForm(club, excused, { id: copy.id, answers: [0] }, at);
  assert.equal(clubFormsFor(club, excused, at)[0].result?.points, 1);
  assert.deepEqual(clubFormsFor(club, present, at), []);
  recordFormTemplate(club, admin, { ...saved, sourceFormId: undefined, mode: "survey", version: 1,
    operationId: crypto.randomUUID(), questions: [{ type: "text", prompt: "Ý kiến", options: [] }] }, crypto.randomUUID(), at + 2);
  assert.ok(formStoredKeys(club).has(workFileKey(image.id)));
  assert.equal(club.forms![0].questions[0].correct, 0);
  assert.equal(templateSummaries(club)[0].mode, "survey");
});

test("The regulation template can be sent to overlapping committees again with independent answers and notices", () => {
  const { club, admin, present, excused, absent, at } = fixture();
  present.committees = ["tt", "cm"];
  excused.committee = "cm";
  absent.committees = ["sk"];
  const form = { ...regulationFormTemplate, id: crypto.randomUUID(), audience: "committees", committees: ["cm", "tt"] };
  const answers = Array.from("AAAAAABBBBBBCCCCCCDDDDD", letter => "ABCD".indexOf(letter));
  assert.equal(form.questions.length, 23);
  assert.deepEqual(form.questions.map(q => q.correct), answers);
  assert.ok(form.questions.every(q => q.options.length === 4 && q.explanation));
  publishClubForm(club, admin, { ...form, draft: true }, at);
  assert.deepEqual(clubFormsFor(club, present, at), []);
  assert.deepEqual(workspaceNotificationsFor(club, present.id, at), []);
  updateClubForm(club, admin, form, at + 1);
  publishClubForm(club, admin, form, at + 2);
  assert.deepEqual(club.forms![0].recipients, [present.id, excused.id]);
  assert.equal(workspaceNotificationsFor(club, present.id, at + 2).length, 1);
  assert.deepEqual(clubFormsFor(club, absent, at + 2), []);
  assert.ok(clubFormsFor(club, present, at + 2)[0].questions.every(q => q.correct === undefined && !q.explanation));
  submitClubForm(club, present, { id: form.id, answers, version: club.forms![0].version }, at + 3);
  const nextWeek = at + 7 * 86_400_000;
  publishClubForm(club, admin, { ...form, id: crypto.randomUUID() }, nextWeek);
  const copies = clubFormsFor(club, present, nextWeek);
  assert.equal(copies.length, 2);
  assert.equal(copies[0].result, undefined);
  assert.equal(copies[1].result?.points, 23);
  assert.equal(copies[1].maxPoints, 23);
});

test("A Form for excused members can be sent without recording attendance", () => {
  const { club, admin, present, absent, excused, none, week, at, draft } = fixture();
  const data = { ...draft, audience: "meetingAbsent", recipients: [present.id], useAttendance: false };
  const newForm = (extra: Record<string, unknown>) => ({ ...data, id: crypto.randomUUID(), ...extra });
  assert.throws(() => publishClubForm(club, admin, newForm({ settings: { anyone: true } }), at), /chỉ gửi/);
  const pending = week.entries.find(entry => entry.memberId === none.id)!;
  pending.status = "pending";
  publishClubForm(club, admin, { ...data, draft: true }, at);
  assert.deepEqual(clubFormsFor(club, excused, at), []);
  updateClubForm(club, admin, data, at);
  const form = club.forms![0];
  assert.deepEqual(form.recipients, [excused.id]);
  assert.equal(form.recipientWeek, week.id);
  assert.equal(form.attendance, undefined);
  for (const member of [present, absent, none]) {
    assert.deepEqual(clubFormsFor(club, member, at), []);
    assert.deepEqual(workspaceNotificationsFor(club, member.id, at), []);
    assert.throws(() => submitClubForm(club, member, { id: form.id, answers: [0, 1] }, at), /quyền/);
  }
  pending.status = "absent";
  updateClubForm(club, admin, { ...data, version: form.version, title: "Đổi tiêu đề Form" }, at);
  assert.deepEqual(form.recipients, [excused.id]);
  submitClubForm(club, excused, { id: form.id, answers: [0, 1], version: form.version }, at);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0);
  assert.throws(() => updateClubForm(club, admin, { ...data, version: form.version, settings: { anyone: true } }, at), /chỉ gửi/);
  const slip = newForm({ useAttendance: true });
  publishClubForm(club, admin, slip, at);
  submitClubForm(club, excused, { id: slip.id, answers: [0, 1] }, at);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).attended, 1);
  assert.equal(workspaceNotificationsFor(club, excused.id, at).length, 2);
  const afterCutoff = at + 25 * 86_400_000;
  assert.throws(() => publishClubForm(club, admin, newForm({ useAttendance: true }), afterCutoff), /hạn ghi điểm/);
  publishClubForm(club, admin, newForm({}), afterCutoff);
  week.cancelled = true;
  assert.throws(() => publishClubForm(club, admin, newForm({}), at), /Chọn buổi họp/);
});

test("An excused absence followed by a passing Form confirms attendance after the meeting closes", t => {
  const { club, admin, excused, none, week, draft } = fixture();
  const before = Date.parse("2026-12-02T17:00:00+07:00");
  t.mock.timers.enable({ apis: ["Date"], now: before });
  week.closed = false;
  week.entries = [excused, none].map(member => newEntry(member.id));
  publishClubForm(club, admin, { ...draft, audience: "meetingAbsent", endsAt: "2026-12-02T21:00" }, before);
  const form = club.forms![0];
  assert.deepEqual(form.attendance, { week: week.id, threshold: 2 });
  assert.deepEqual(form.recipients, []);
  for (const member of [excused, none]) {
    applyAction(club, { userId: member.userId!, displayName: member.name, email: "" }, "register", {
      status: "absent", reason: "Trùng giờ học",
    });
  }
  assert.equal(syncMeetingFormRecipients(club, before), true);
  assert.deepEqual(form.recipients, [excused.id, none.id]);
  const afterClose = meetingAutoCloseAt(week)! + 60_000;
  settleScheduledMeetings(club, afterClose);
  assert.equal(week.closed, true);
  submitClubForm(club, excused, { id: form.id, answers: [0, 1] }, afterClose);
  submitClubForm(club, none, { id: form.id, answers: [0, 0] }, afterClose);
  const passed = meetingResultEntry(week, week.entries[0]);
  assert.equal(passed.status, "attending");
  assert.equal(passed.absent, false);
  assert.equal(week.entries[0].excused, true);
  assert.equal(formEntryView(club, form, excused, afterClose).official?.attendancePassed, true);
  assert.equal(scoreFor(club, excused.id, "2026-12").attendancePoints.passed, 0.25);
  assert.equal(meetingResultEntry(week, week.entries[1]).excused, true);
  assert.equal(scoreFor(club, none.id, "2026-12").points, 0);
});

test("BĐH can link an already submitted Form for excused members and credit only passing answers in the open period", () => {
  const { club, admin, excused, none, week, draft, at } = fixture();
  publishClubForm(club, admin, { ...draft, audience: "meetingExcused", useAttendance: false }, at);
  const form = club.forms![0];
  submitClubForm(club, excused, { id: form.id, answers: [0, 1] }, at + 1);
  submitClubForm(club, none, { id: form.id, answers: [0, 0] }, at + 1);
  assert.equal(scoreFor(club, excused.id, "2026-12").points, 0);
  const link = { id: form.id, title: form.title, useAttendance: true, threshold: 2 };
  assert.throws(() => updateClubForm(club, admin, { ...link, threshold: 3 }, at + 2), /số câu đúng/);
  assert.throws(() => updateClubForm(club, admin, link, Date.parse("2026-12-21T00:00:00+07:00")), /hạn ghi điểm/);
  assert.equal(form.attendance, undefined);
  updateClubForm(club, admin, link, at + 3);
  assert.deepEqual(form.attendance, { week: week.id, threshold: 2 });
  assert.equal(form.responses.length, 2);
  assert.equal(scoreFor(club, excused.id, "2026-12").attendancePoints.passed, 0.25);
  assert.equal(scoreFor(club, none.id, "2026-12").points, 0);
});

test("Meeting recipient groups use the selected meeting and a passing Form confirms presence immediately", () => {
  const { club, admin, present, excused, absent, none, week, at, draft } = fixture();
  const pending = { ...none, id: "pending", userId: "u-pending" };
  club.members.push(pending);
  week.closed = false;
  week.entries[0].passed = true;
  week.entries[3] = newEntry(none.id);
  week.entries.push({ ...newEntry(pending.id), status: "pending" });
  const recipients = (audience: MeetingAudience) => meetingWorkRecipients(club.members, club.weeks, audience, week.id);
  const expected: Record<MeetingAudience, string[]> = {
    meetingAll: [present.id, excused.id, absent.id, none.id, pending.id],
    meeting: [present.id, excused.id],
    meetingRegistered: [present.id],
    meetingPresent: [present.id],
    meetingAbsent: [excused.id],
    meetingAllAbsent: [excused.id, absent.id],
    meetingExcused: [excused.id],
    meetingUnexcused: [absent.id],
    meetingUnregistered: [none.id],
    meetingPending: [pending.id],
  };
  for (const [group, people] of Object.entries(expected)) assert.deepEqual(recipients(group as MeetingAudience), people);
  const data = { ...draft, audience: "meetingUnexcused", useAttendance: true };
  publishClubForm(club, admin, data, at);
  const form = club.forms![0];
  assert.deepEqual(form.recipients, [absent.id]);
  assert.throws(() => submitClubForm(club, excused, { id: form.id, answers: [0, 1] }, at), /quyền/);
  const entry = week.entries.find(item => item.memberId === absent.id)!;
  submitClubForm(club, absent, { id: form.id, answers: [0, 1] }, at);
  assert.equal(entry.status, "absent");
  assert.equal(meetingResultEntry(week, entry).absent, false);
  assert.equal(weeklyScoreFor(club, absent.id, week.id).attended, 1);
  assert.equal(weeklyScoreFor(club, absent.id, week.id).points, 0.5);
  assert.deepEqual(recipients("meetingPresent"), [present.id, absent.id]);
  assert.deepEqual(recipients("meetingUnexcused"), []);
  assert.deepEqual(form.recipients, [absent.id]);
  closeWeek(week);
  assert.deepEqual(recipients("meetingUnregistered"), [none.id]);
  assert.deepEqual(recipients("meetingPending"), [pending.id]);
  assert.deepEqual(recipients("meetingUnexcused"), [none.id, pending.id]);
});

test("Weekly regulation slips use each meeting's roster, threshold and independent responses", () => {
  const { club, admin, present, excused, week, at } = fixture();
  const next = { ...structuredClone(week), id: "2026-12-07", meetingDate: "2026-12-09" };
  next.entries = next.entries.filter(entry => entry.memberId === excused.id);
  club.weeks.push(next);
  const first = { ...regulationFormTemplate, id: crypto.randomUUID(), audience: "meeting", week: week.id, threshold: 22 };
  const second = { ...first, id: crypto.randomUUID(), week: next.id, threshold: 23 };
  publishClubForm(club, admin, first, at);
  const answers = regulationFormTemplate.questions.map(q => q.correct);
  answers[0] = 1;
  submitClubForm(club, excused, { id: first.id, answers }, at);
  const nextDate = at + 7 * 86_400_000;
  publishClubForm(club, admin, second, nextDate);
  submitClubForm(club, excused, { id: second.id, answers }, nextDate);
  assert.equal(clubFormsFor(club, present, nextDate).some(form => form.id === second.id), false);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
  assert.equal(weeklyScoreFor(club, excused.id, next.id).points, 0);
});

test("Confirming participation after closure counts as presence and a later absence correction restores the penalty", t => {
  const { club, admin, present, excused, absent, week, at } = fixture();
  t.mock.timers.enable({ apis: ["Date"], now: at });
  const actor = { userId: admin.userId!, displayName: admin.name, email: "" };
  const entry = week.entries.find(row => row.memberId === excused.id)!;
  entry.reason = "Lịch học trùng";
  const tick = { memberId: excused.id, week: week.id, passed: true };
  applyAction(club, actor, "entry", tick);
  assert.equal(entry.reason, "Lịch học trùng");
  assert.ok(entry.excused && entry.absent && entry.passed);
  assert.equal(meetingResultEntry(week, entry).status, "attending");
  assert.equal(meetingResultEntry(week, entry).excused, false);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
  assert.match(club.logs[0].text, /Xác nhận tham gia họp/);
  assert.throws(() => applyAction(club, actor, "entry", { ...tick, passed: false }), /lý do/);
  assert.throws(() => applyAction(club, actor, "entry", { ...tick, memberId: absent.id, excused: true }), /lý do/);
  applyAction(club, actor, "entry", { ...tick, memberId: absent.id });
  assert.equal(weeklyScoreFor(club, absent.id, week.id).points, 0.5);
  applyAction(club, actor, "entry", { memberId: absent.id, week: week.id, absent: true, note: "Sửa lại kết quả" });
  assert.equal(weeklyScoreFor(club, absent.id, week.id).points, -0.5);
  applyAction(club, actor, "entry", { memberId: absent.id, week: week.id, excused: true });
  assert.match(club.logs[0].text, /vắng có phép/);
  applyAction(club, actor, "entry", { ...tick, memberId: absent.id });
  applyAction(club, actor, "entry", { ...tick, memberId: present.id });
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, 0.5);
  t.mock.timers.setTime(Date.parse("2026-12-21T00:00:00+07:00"));
  assert.throws(() => applyAction(club, actor, "entry", tick), /hết hạn/);
});

test("Deleting a meeting Form recomputes only its open period and retains manual and other passing slips", () => {
  const { club, admin, present, excused, none, at, week, draft } = fixture();
  const other = { ...draft, id: crypto.randomUUID() };
  publishClubForm(club, admin, draft, at);
  publishClubForm(club, admin, other, at);
  for (const member of [present, excused, none]) submitClubForm(club, member, { id: draft.id, answers: [0, 1] }, at);
  submitClubForm(club, excused, { id: other.id, answers: [0, 1] }, at);
  week.entries.find(row => row.memberId === none.id)!.passed = true;
  const request = { id: draft.id, confirm: draft.id };
  assert.throws(() => deleteClubForm(club, present, request, at), /Chỉ BĐH/);
  assert.throws(() => deleteClubForm(club, admin, { id: draft.id }, at), /Xác nhận/);
  deleteClubForm(club, admin, request, at);
  assert.deepEqual(club.forms!.map(item => item.id), [other.id]);
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, -0.5);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
  assert.equal(weeklyScoreFor(club, none.id, week.id).points, 0.25);
  assert.ok(workspaceNotificationsFor(club, excused.id, at).every(item =>
    item.kind !== "activity" || item.target.area !== "form" || item.target.formId !== draft.id));
  deleteClubForm(club, admin, { id: other.id, confirm: other.id }, Date.parse("2026-12-21T00:00:00+07:00"));
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
});

test("Form removal detaches unused homework and requires explicit consent for homework with submissions", () => {
  const { club, admin, present, at, draft } = fixture();
  const createPair = () => {
    const form = { ...draft, audience: "all", id: crypto.randomUUID() };
    publishClubForm(club, admin, form, at);
    const id = crypto.randomUUID();
    assignClubWork(club, admin, { id, title: "Nộp qua Form", recipients: [present.id], formId: form.id }, at);
    return { id, request: { id: form.id, confirm: form.id, confirmAssignment: id } };
  };
  const empty = createPair();
  assert.throws(() => deleteClubForm(club, admin, { ...empty.request, confirmAssignment: undefined }, at), /Liên kết/);
  deleteClubForm(club, admin, empty.request, at);
  assert.equal(club.clubAssignments![0].formId, undefined);
  assert.equal(club.clubAssignments![0].id, empty.id);
  const submitted = createPair();
  submitClubForm(club, present, { id: submitted.request.id, answers: [0, 1] }, at);
  assert.throws(() => deleteClubForm(club, admin, submitted.request, at), /đã có bài nộp/);
  assert.ok(club.forms?.some(form => form.id === submitted.request.id));
  deleteClubForm(club, admin, { ...submitted.request, deleteLinkedAssignment: true }, at);
  assert.deepEqual(club.clubAssignments?.map(work => work.id), [empty.id]);
});

test("Meeting Forms confirm presence and apply the configured present and excused rates once", () => {
  const { club, admin, present, excused, absent, none, week, at, draft } = fixture();
  publishClubForm(club, admin, draft, at);
  publishClubForm(club, admin, draft, at + 1);
  assert.deepEqual(club.forms?.[0].recipients, [present.id, excused.id, none.id]);
  for (const member of [present, excused, none]) {
    const notice = workspaceNotificationsFor(club, member.id, at + 1);
    assert.equal(notice.length, 1);
    assert.ok(notice[0].kind === "activity" && notice[0].target.area === "form" && notice[0].target.formId === draft.id);
  }
  assert.equal(workspaceNotificationsFor(club, absent.id, at + 1).length, 0);
  assert.throws(() => submitClubForm(club, absent, { id: draft.id, answers: [0, 1] }, at), /không có quyền/);
  assert.throws(() => submitClubForm(club, present, { id: draft.id, answers: [0, 2] }, at), /Chọn đáp án/);
  submitClubForm(club, present, { id: draft.id, answers: [0, 1] }, at);
  submitClubForm(club, present, { id: draft.id, answers: [0, 1] }, at + 1);
  assert.throws(() => submitClubForm(club, present, { id: draft.id, answers: [1, 1] }, at), /đã nộp/);
  submitClubForm(club, excused, { id: draft.id, answers: [0, 1] }, at);
  submitClubForm(club, none, { id: draft.id, answers: [1, 1] }, at);
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, 0.5);
  assert.equal(weeklyScoreFor(club, excused.id, week.id).points, 0.25);
  assert.equal(scoreFor(club, none.id, "2026-12").points, 0);
  assert.equal(scoreFor(club, absent.id, "2026-12").points, -0.5);
  assert.equal(clubFormsFor(club, admin, at)[0].results?.length, 3);
  const memberView = workspaceView(club, { userId: present.userId!, displayName: present.name, email: "" }, 1);
  assert.equal("forms" in memberView.club, false);
  assert.equal(memberView.forms?.[0].questions[0].correct, undefined);
  assert.equal(memberView.forms?.[0].recipients, undefined);
  assert.equal(memberView.forms?.[0].results, undefined);
  assert.equal(memberView.forms?.[0].result?.correct, 2);
});

test("Whole-team and selected Forms grade privately and do not affect attendance", () => {
  const { club, admin, present, excused, absent, at, draft, week } = fixture();
  assert.throws(() => publishClubForm(club, present, { ...draft, audience: "all" }, at), /Chỉ BĐH/);
  publishClubForm(club, admin, { ...draft, audience: "all" }, at);
  assert.equal(clubFormsFor(club, absent, at).length, 1);
  assert.equal(clubFormsFor(club, present, at)[0].attendance, undefined);
  const id = crypto.randomUUID();
  publishClubForm(club, admin, { ...draft, id, audience: "members", recipients: [present.id, absent.id] }, at + 1);
  assert.equal(clubFormsFor(club, excused, at + 1).length, 1);
  const pointsBefore = weeklyScoreFor(club, present.id, week.id).points;
  submitClubForm(club, present, { id, answers: [0, 1] }, at + 2);
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, pointsBefore);
  closeClubForm(club, admin, id, at + 3);
  assert.throws(() => submitClubForm(club, absent, { id, answers: [0, 1] }, at + 4), /đã đóng/);
  const meetingForm = { ...draft, id: crypto.randomUUID() };
  publishClubForm(club, admin, meetingForm, at + 4);
  const cutoff = Date.parse("2026-12-21T00:00:00+07:00");
  assert.throws(() => submitClubForm(club, present, { id: meetingForm.id, answers: [0, 1] }, cutoff), /đã đóng/);
});

test("Closing a December meeting requires a passing slip, including when the week starts in November", async t => {
  const { club, admin, present, excused, none, week, at, draft } = fixture();
  t.mock.timers.enable({ apis: ["Date"], now: at });
  const adminIdentity = { userId: admin.userId!, displayName: admin.name, email: "" };
  week.closed = false;
  const failed = week.entries.find(entry => entry.memberId === none.id)!;
  Object.assign(failed, { status: "attending", absent: false, excused: false });
  publishClubForm(club, admin, draft, at - 1_000);
  submitClubForm(club, none, { id: draft.id, answers: [1, 1] }, at - 1);
  const registered = week.entries.find(entry => entry.memberId === present.id)!;
  assert.equal(meetingResultEntry(week, registered).status, "attending");
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, 0);
  applyAction(club, adminIdentity, "close", { week: week.id });
  for (const entry of [registered, failed]) {
    const outcome = meetingResultEntry(week, entry);
    assert.equal(outcome.status, "absent");
    assert.equal(outcome.excused, false);
    assert.equal(outcome.reason, "Chưa xác nhận tham gia họp");
    const score = weeklyScoreFor(club, entry.memberId, week.id);
    assert.equal(score.attended, 0);
    assert.equal(score.attendancePoints.meetingMissed, -0.5);
    assert.equal(scoreFor(club, entry.memberId, "2026-11").meetingMissed, 0);
  }
  const notice = workspaceNotificationsFor(club, present.id, at).find(item => item.kind === "activity" && item.target.area === "meeting");
  assert.ok(notice?.kind === "activity");
  assert.match(notice.body, /Vắng không phép/);
  assert.equal(scoreFor(club, excused.id, "2026-12").points, 0);

  const { buffer } = await makeReport(club, "2026-12");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const meeting = workbook.getWorksheet("Chi tiết họp")!;
  const labels = meeting.getRow(3).values as string[];
  const failedRow = meeting.getRows(4, meeting.rowCount - 3)!
    .find(row => row.getCell(labels.indexOf("MSSV")).value === none.studentId)!;
  assert.equal(failedRow.getCell(labels.indexOf("Đăng ký")).value, "Tham gia");
  assert.equal(failedRow.getCell(labels.indexOf("Kết quả")).value, "Vắng");
  assert.equal(failedRow.getCell(labels.indexOf("Điểm trừ vắng họp")).value, 0.5);

  // A valid submission to a still-open Form can clear an automatic absence.
  submitClubForm(club, present, { id: draft.id, answers: [0, 1] }, at + 1);
  const corrected = weeklyScoreFor(club, present.id, week.id);
  assert.equal(corrected.attended, 1);
  assert.equal(corrected.meetingMissed, 0);
  assert.equal(corrected.points, 0.5);
  applyAction(club, adminIdentity, "entry", { week: week.id, memberId: none.id, excused: true, note: "Đã xác minh lý do" });
  assert.equal(meetingResultEntry(week, failed).excused, true);
  assert.equal(scoreFor(club, none.id, "2026-12").points, 0);
});

test("October and November meetings use each month's own historical rates and ignore the new Form attendance flag", t => {
  const { club, admin, present, excused, absent, none, at, draft } = fixture();
  t.mock.timers.enable({ apis: ["Date"], now: at });
  club.rules.push(
    { month: "2026-10", A: 0, B: 0, C: 0.75, D: 0, E: 0.125, F: 4 },
    { month: "2026-11", A: 0, B: 0, C: 0.4, D: 0, E: 0.25 },
  );
  const weeks: Week[] = [
    { ...club.weeks[0], id: "2026-10-26", meetingDate: "2026-10-28", entries: [] },
    { ...club.weeks[0], id: "2026-11-23", meetingDate: "2026-11-25", entries: [] },
  ];
  for (const week of weeks) {
    week.entries = [
      { ...newEntry(present.id), status: "attending", passed: true },
      { ...newEntry(none.id), status: "attending", formPassed: true },
      { ...newEntry(excused.id), status: "absent", absent: true, excused: true, passed: true },
      { ...newEntry(absent.id), status: "absent", absent: true },
    ];
    club.weeks.push(week);
  }
  for (const [month, slipPoints, penalty] of [["2026-10", 0.125, 0.75], ["2026-11", 0.25, 0.4]] as const) {
    assert.equal(rulesFor(club, month).F, undefined);
    assert.equal(scoreFor(club, present.id, month).points, slipPoints);
    assert.equal(scoreFor(club, none.id, month).attended, 1);
    assert.equal(scoreFor(club, none.id, month).passed, 0);
    assert.equal(scoreFor(club, excused.id, month).points, 0);
    assert.equal(scoreFor(club, absent.id, month).points, -penalty);
  }
  assert.throws(() => publishClubForm(club, admin, { ...draft, week: weeks[1].id }, at), /từ tháng 12/);
  assert.throws(() => applyAction(club, { userId: admin.userId!, displayName: admin.name, email: "" },
    "settings", { rule: { ...rulesFor(club, "2026-12"), month: "2026-11" } }), /tháng hiện tại/);
  assert.equal(rulesFor(club, "2026-11").E, 0.25);
});

test("Quizzes score multi-select and short answers and let BĐH grade a written response privately", () => {
  const { club, admin, present, excused, at, draft } = fixture();
  const mixed = { ...draft, audience: "all", mode: "quiz", showResults: true, questions: [
    { type: "multiple", prompt: "Chọn A và C", options: ["A", "B", "C"], score: "auto", points: 3, correctOptions: [0, 2] },
    { type: "text", prompt: "Tên Đội", options: [], score: "auto", points: 2, acceptedAnswers: ["Nhịp Đội"] },
    { type: "text", prompt: "Giải thích", options: [], score: "manual", points: 4, longAnswer: true },
    { type: "date", prompt: "Ngày tùy chọn", options: [], required: false },
  ] };
  publishClubForm(club, admin, mixed, at);
  const publicQuestions = clubFormsFor(club, present, at)[0].questions;
  assert.equal(publicQuestions[0].correctOptions, undefined);
  assert.equal(publicQuestions[1].acceptedAnswers, undefined);
  const entry = { id: mixed.id, answers: [[2, 0], "  NHỊP   ĐỘI  ", "Bài làm", null] };
  const written = submitClubForm(club, present, entry, at + 1, "receipt-one");
  assert.deepEqual(written?.answers, [[0, 2], "NHỊP   ĐỘI", "Bài làm", null]);
  assert.equal(club.forms?.[0].responses[0].answers, undefined);
  assert.equal(submitClubForm(club, present, entry, at + 2, "receipt-one"), undefined);
  assert.throws(() => submitClubForm(club, present, entry, at + 2, "other-receipt"), /đã nộp/);
  assert.equal(clubFormsFor(club, present, at + 1)[0].result?.points, 5);
  assert.equal(clubFormsFor(club, present, at + 1)[0].result?.pending, 1);
  assert.equal(clubFormsFor(club, excused, at + 1)[0].result, undefined);
  assert.throws(() => gradeClubForm(club, excused, { id: mixed.id, memberId: present.id, marks: { 2: 3 } }), /Chỉ BĐH/);
  assert.throws(() => gradeClubForm(club, admin, { id: mixed.id, memberId: present.id, marks: { 2: 5 } }), /mức của câu/);
  gradeClubForm(club, admin, { id: mixed.id, memberId: present.id, marks: { 2: 3 }, feedback: "Làm rõ ví dụ" });
  assert.equal(clubFormsFor(club, present, at + 1)[0].result?.points, 8);
  assert.equal(clubFormsFor(club, present, at + 1)[0].result?.pending, 0);
  updateClubForm(club, admin, { id: mixed.id, title: "Kết quả riêng", showResults: false }, at + 2);
  assert.equal(clubFormsFor(club, present, at + 2)[0].result?.points, undefined);
  assert.equal(clubFormsFor(club, present, at + 2)[0].result?.feedback, undefined);
  assert.equal(clubFormsFor(club, admin, at + 2)[0].results?.[0].points, 8);
  assert.equal(clubFormsFor(club, admin, at + 2)[0].results?.[0].feedback, "Làm rõ ví dụ");
});

test("Surveys validate rating, date and ranking and enforce the scheduled window in Vietnam", () => {
  const { club, admin, present, at, draft } = fixture();
  const definition = { ...draft, audience: "all", mode: "survey", opensAt: "2026-12-02T20:10", endsAt: "2026-12-02T20:30", questions: [
    { type: "rating", prompt: "Đánh giá", scale: 5 },
    { type: "date", prompt: "Ngày dự kiến" },
    { type: "ranking", prompt: "Ưu tiên", options: ["A", "B", "C"] },
    { type: "text", prompt: "Góp ý", required: false },
  ] };
  publishClubForm(club, admin, definition, at);
  const input = { id: draft.id, answers: [5, "2026-12-05", [2, 0, 1], null] };
  assert.equal(clubFormsFor(club, present, at)[0].scheduled, true);
  assert.throws(() => submitClubForm(club, present, input, at), /chưa mở/);
  assert.throws(() => submitClubForm(club, present, { ...input, answers: [5, "2026-02-30", [2, 0, 1], null] }, at + 660_000), /ngày hợp lệ/);
  assert.throws(() => submitClubForm(club, present, { ...input, answers: [5, "2026-12-05", [2, 2, 1], null] }, at + 660_000), /phương án/);
  updateClubForm(club, admin, { ...definition, title: "Ưu tiên tháng 12" }, at + 600_001);
  assert.throws(() => submitClubForm(club, present, input, at + 660_000), /vừa được chỉnh sửa/);
  assert.throws(() => submitClubForm(club, present, { ...input, version: 1 }, at + 1_800_000), /đã đóng/);
  submitClubForm(club, present, { ...input, version: 1 }, at + 660_000);
  assert.equal(clubFormsFor(club, present, at + 660_000)[0].result?.correct, undefined);
  assert.equal(clubFormsFor(club, present, at + 660_000)[0].maxPoints, 0);
  assert.equal(scoreFor(club, present.id, "2026-12").passed, 0);
});

test("Advanced Forms preserve separate attempts, withhold draft grades and apply question-level passing rules", () => {
  const { club, admin, present, absent, at, draft } = fixture();
  publishClubForm(club, admin, { ...draft, audience: "all", showResults: false,
    settings: { oneResponse: false, method: "highest", recordName: false,
      passRules: [{ minimum: 2, questions: [0] }, { minimum: 1, questions: [1] }] },
    questions: [{ type: "choice", prompt: "Chọn", options: ["Đúng", "Sai"], score: "auto", points: 2, correct: 0 },
      { type: "text", prompt: "Trình bày", score: "manual", points: 1 }],
  }, at);
  const first = crypto.randomUUID(), second = crypto.randomUUID();
  submitClubForm(club, present, { id: draft.id, responseId: first, answers: [1, "Lần đầu"] }, at + 1);
  submitClubForm(club, present, { id: draft.id, responseId: second, answers: [0, "Lần sau"] }, at + 2);
  delete club.forms![0].responses[0].attempt;
  assert.deepEqual(clubFormsFor(club, present, at)[0].history?.map(result => result.attempt), [1, 2]);
  assert.equal(clubFormsFor(club, admin, at)[0].results?.[0].memberId, "");
  assert.equal(clubFormsFor(club, admin, at)[0].results?.[0].attempt, undefined);
  assert.equal(clubFormsFor(club, absent, at)[0].history, undefined);
  assert.equal(clubFormsFor(club, admin, at)[0].officialResults?.[0].pass, "pending");
  gradeClubForm(club, admin, { id: draft.id, responseId: second, marks: { 1: 1 }, feedback: "Đã chấm" });
  assert.equal(clubFormsFor(club, present, at)[0].history?.[1].points, undefined);
  gradeClubForm(club, admin, { id: draft.id, responseId: first, marks: { 1: 1 } }, true);
  gradeClubForm(club, admin, { id: draft.id, responseId: second }, true);
  assert.equal(clubFormsFor(club, present, at)[0].official?.points, 3);
  assert.equal(clubFormsFor(club, present, at)[0].official?.pass, "pass");
});

test("An expired public timed attempt submits its saved snapshot under the same stable question order", async () => {
  const { club, admin, at, draft } = fixture();
  publishClubForm(club, admin, { ...draft, audience: "all", settings: { anyone: true, duration: 1, shuffle: "locked", lockFrom: 1, lockTo: 1 } }, at);
  const form = club.forms![0];
  const visitor = guestFormMember("guest:local");
  const id = crypto.randomUUID();
  const started = startFormAttempt(club, form, visitor, id, at);
  started.answerHash = "persisted";
  const database = { prepare: () => ({ bind: () => ({ first: async () => ({ answers: "[0,1]" }) }) }) } as unknown as D1Database;
  assert.equal(shuffledIndices(5, id, { from: 1, to: 1 })[0], 0);
  assert.throws(() => submitClubForm(club, visitor, { id: form.id, responseId: id, answers: [1, 1] }, at + 60_000), /hết giờ/);
  assert.equal(await settleExpiredFormAttempts(database, club, at + 60_000), true);
  assert.equal(await settleExpiredFormAttempts(database, club, at + 120_000), false);
  assert.equal(clubFormsFor(club, admin, at)[0].results?.[0].points, 2);
  assert.equal(clubFormsFor(club, admin, at)[0].results?.[0].memberId, "");
});
