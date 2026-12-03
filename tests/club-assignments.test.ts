import assert from "node:assert/strict";
import test from "node:test";
import { applyAction } from "../lib/actions";
import { assignmentAnswer, clubAssignmentsFor, getAssignmentSubmission, recordAssignmentSubmission } from "../lib/club-assignments";
import { createClub, type Member } from "../lib/club";
import { eraseMemberData } from "../lib/member-deletion";
import { workspaceNotificationsFor } from "../lib/workspace-notifications";
import { workspaceView } from "../lib/workspace-view";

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

test("Each eligible member can submit once through the end of the deadline in Vietnam", t => {
  t.mock.timers.enable({ apis: ["Date"], now: createdAt });
  const { club, admin, first, second, other, draft } = fixture();
  applyAction(club, identity(admin), "assignClubWork", draft);
  const receipt = { id: crypto.randomUUID(), operationId: crypto.randomUUID(), memberId: first.id, submittedAt: deadline - 1 };
  assert.throws(() => recordAssignmentSubmission(club, other, draft.id, { ...receipt, memberId: other.id }), /không được giao/);
  assert.equal(recordAssignmentSubmission(club, first, draft.id, receipt), receipt);
  assert.equal(recordAssignmentSubmission(club, first, draft.id, { ...receipt, id: crypto.randomUUID(), submittedAt: deadline }), receipt);
  assert.throws(() => recordAssignmentSubmission(club, first, draft.id, { ...receipt, operationId: crypto.randomUUID() }), /đã nộp/);
  assert.throws(() => recordAssignmentSubmission(club, second, draft.id, { ...receipt, memberId: second.id, submittedAt: deadline }), /hết hạn/);
  assert.equal(getAssignmentSubmission(club, first, draft.id, first.id), receipt);
  assert.equal(getAssignmentSubmission(club, admin, draft.id, first.id), receipt);
  assert.equal(getAssignmentSubmission(club, second, draft.id, first.id), undefined);
  assert.equal(clubAssignmentsFor(club, first, deadline)[0].submitted?.submittedAt, deadline - 1);
  assert.equal(clubAssignmentsFor(club, second, deadline)[0].pastDue, true);
  assert.equal(clubAssignmentsFor(club, second, deadline)[0].submitted, undefined);
  assert.equal(clubAssignmentsFor(club, admin, deadline)[0].submissions?.length, 1);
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
