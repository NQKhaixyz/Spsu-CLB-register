import assert from "node:assert/strict";
import test from "node:test";
import { createClub, newEntry, scoreFor, weeklyScoreFor, type Member, type Week } from "../lib/club";
import { clubFormsFor, closeClubForm, publishClubForm, submitClubForm } from "../lib/club-forms";
import { resetDecemberCredits } from "../lib/december-credit-reset";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";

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

test("Meeting Forms grade the threshold and apply the configured present and excused rates once", () => {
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
  submitClubForm(club, present, { id, answers: [0, 1] }, at + 2);
  assert.equal(weeklyScoreFor(club, present.id, week.id).points, 0);
  closeClubForm(club, admin, id, at + 3);
  assert.throws(() => submitClubForm(club, absent, { id, answers: [0, 1] }, at + 4), /đã đóng/);
  const meetingForm = { ...draft, id: crypto.randomUUID() };
  publishClubForm(club, admin, meetingForm, at + 4);
  const cutoff = Date.parse("2026-12-21T00:00:00+07:00");
  assert.throws(() => submitClubForm(club, present, { id: meetingForm.id, answers: [0, 1] }, cutoff), /đã đóng/);
});
