import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, type Identity } from "../lib/actions";
import { createClub, weeklyScoreFor, type Assignment, type Member, type Shift } from "../lib/club";
import { dutyCheckInDeadline, dutyEvidenceUploadDeadline, dutyRecapDeadline, evidenceExpiry, evidenceSubmissionOpen, findEvidenceAssignment, recordDutyEvidenceSubmission } from "../lib/duty-evidence";
import { dutyPhotoKey, purgeExpiredDutyPhotos } from "../lib/duty-photo-storage";
import { workspaceView } from "../lib/workspace-view";

const adminIdentity: Identity = { userId: "admin", displayName: "BĐH", email: "" };
const memberIdentity: Identity = { userId: "member", displayName: "Thành viên", email: "" };
const admin: Member = { id: "a", userId: "admin", name: "BĐH", studentId: "ADMIN01", role: "admin", active: true, joined: "2026-01-01", availability: [], extraDuties: false };
const member: Member = { ...admin, id: "m", userId: "member", name: "Thành viên", studentId: "MEMBER01", role: "member" };

test("Minh chứng mở khi bắt đầu ca và hết hạn đúng đầu tuần theo giờ Việt Nam", () => {
  const shift: Shift = { id: "2026-11-15-am", date: "2026-11-15", period: "am", startTime: "08:00", assignments: [] };
  assert.equal(evidenceExpiry(shift.date), Date.parse("2026-11-15T17:00:00Z"));
  assert.equal(evidenceSubmissionOpen(shift, new Date("2026-11-15T00:59:59Z")), false);
  assert.equal(evidenceSubmissionOpen(shift, new Date("2026-11-15T01:00:00Z")), true);
  assert.equal(evidenceSubmissionOpen(shift, new Date("2026-11-15T16:59:59Z")), true);
  assert.equal(evidenceSubmissionOpen(shift, new Date("2026-11-15T17:00:00Z")), false);
});

test("Chỉ BĐH hoặc người trực được mở minh chứng của ca đã công bố", () => {
  const club = createClub(adminIdentity.userId);
  club.members = [admin, member];
  const shift: Shift = { id: "2026-11-14-am", date: "2026-11-14", period: "am", assignments: [{ memberId: member.id, result: "unverified" }] };
  club.schedules = [{ month: "2026-11", published: true, shifts: [shift] }];
  const target = { month: "2026-11", shiftId: shift.id, memberId: member.id };
  assert.equal(findEvidenceAssignment(club, admin, target), shift);
  assert.equal(findEvidenceAssignment(club, member, target), shift);
  assert.equal(findEvidenceAssignment(club, { ...member, id: "other" }, target), null);
  assert.equal(findEvidenceAssignment(club, { ...admin, active: false }, target), null);
  shift.assignments.push({ memberId: admin.id, result: "unverified" });
  assert.equal(findEvidenceAssignment(club, admin, { ...target, memberId: admin.id }), null);
  shift.draft = true;
  assert.equal(findEvidenceAssignment(club, admin, target), null);
  shift.draft = false;
  shift.cancelled = true;
  assert.equal(findEvidenceAssignment(club, member, target), null);
  shift.cancelled = false;
  shift.assignments[0].memberId = "replacement";
  assert.equal(findEvidenceAssignment(club, member, target), null);
});

test("Dọn ảnh qua nhiều trang chỉ xóa ảnh từ tuần trước", async () => {
  const expired = dutyPhotoKey("2026-11-15", "11111111-1111-4111-8111-111111111111");
  const current = dutyPhotoKey("2026-11-16", "22222222-2222-4222-8222-222222222222");
  const unrelated = "other-picture.jpg";
  const deleted: string[] = [];
  let cursorSeen: string | undefined;
  const bucket = {
    list: async ({ cursor }: { cursor?: string }) => {
      cursorSeen = cursor;
      return cursor
        ? { objects: [{ key: expired }], truncated: false }
        : { objects: [{ key: current }, { key: unrelated }], truncated: true, cursor: "next" };
    },
    delete: async (keys: string[]) => deleted.push(...keys),
  } as unknown as R2Bucket;
  let cutoff: number | undefined;
  const db = {
    prepare: (query: string) => {
      assert.match(query, /DELETE FROM duty_evidence.*status='pending'/);
      return { bind: (timestamp: number) => ({ run: async () => { cutoff = timestamp; } }) };
    },
  } as unknown as D1Database;
  const now = new Date("2026-11-15T17:00:00Z");
  assert.equal(await purgeExpiredDutyPhotos(bucket, db, now), true);
  assert.equal(cursorSeen, "next");
  assert.deepEqual(deleted, [expired]);
  assert.equal(cutoff, +now);
});

test("Ảnh đầu tiên chỉ tự tích đi muộn sau đúng 30 phút theo giờ Việt Nam", () => {
  const shift: Shift = { id: "duty-late", date: "2026-11-23", period: "pm", startTime: "14:30", assignments: [] };
  const threshold = Date.parse("2026-11-23T08:00:00.000Z");
  assert.equal(dutyCheckInDeadline(shift), threshold);
  const onTime: Assignment = { memberId: member.id, result: "unverified", late: false };
  recordDutyEvidenceSubmission(shift, onTime, threshold);
  assert.equal(onTime.firstEvidenceSubmittedAt, threshold);
  assert.equal(onTime.late, false);
  recordDutyEvidenceSubmission(shift, onTime, threshold + 1, threshold);
  assert.equal(onTime.firstEvidenceSubmittedAt, threshold);
  assert.equal(onTime.late, false);

  const late: Assignment = { memberId: member.id, result: "unverified", late: false };
  recordDutyEvidenceSubmission(shift, late, threshold + 1);
  assert.equal(late.firstEvidenceSubmittedAt, threshold + 1);
  assert.equal(late.late, true);
  assert.equal(late.result, "unverified");
  const club = createClub(adminIdentity.userId);
  club.members = [admin, member];
  club.schedules = [{ month: "2026-11", published: true, shifts: [{ ...shift, assignments: [late] }] }];
  assert.equal(weeklyScoreFor(club, member.id, shift.date).lateCount, 1);
});

test("Changing the grace period applies to new evidence and still permits late check-in until the submission cutoff", () => {
  const club = createClub(adminIdentity.userId);
  club.members = [admin, member];
  const shift: Shift = { id: "2026-12-14-ca1", date: "2026-12-14", period: "am", slot: 1, assignments: [] };
  const setting = { minutes: 15, expectedMinutes: 30 };
  assert.throws(() => applyAction(club, memberIdentity, "setDutyCheckInGrace", setting), /BĐH/);
  assert.throws(() => applyAction(club, adminIdentity, "setDutyCheckInGrace", { ...setting, minutes: -1 }), /số phút/);
  applyAction(club, adminIdentity, "setDutyCheckInGrace", setting);
  assert.throws(() => applyAction(club, adminIdentity, "setDutyCheckInGrace", { ...setting, minutes: 20 }), /vừa thay đổi/);
  const deadline = dutyCheckInDeadline(shift, club.dutyCheckInGraceMinutes);
  assert.equal(deadline, Date.parse("2026-12-14T08:15:00+07:00"));
  const late = deadline + 1;
  assert.equal(evidenceSubmissionOpen(shift, new Date(late)), true);
  assert.equal(dutyEvidenceUploadDeadline(shift), Date.parse("2026-12-15T09:45:00+07:00"));
  assert.equal(evidenceSubmissionOpen(shift, new Date(dutyEvidenceUploadDeadline(shift))), false);
  const assignment: Assignment = { memberId: member.id, result: "unverified" };
  recordDutyEvidenceSubmission(shift, assignment, late, undefined, club.dutyCheckInGraceMinutes);
  assert.equal(assignment.late, true);
  applyAction(club, adminIdentity, "setDutyCheckInGrace", { minutes: 30, expectedMinutes: 15 });
  recordDutyEvidenceSubmission(shift, assignment, late + 1000, late, club.dutyCheckInGraceMinutes);
  assert.deepEqual([assignment.firstEvidenceSubmittedAt, assignment.late], [late, true]);
});

test("Mốc ảnh lưu riêng khỏi ảnh và không ghi đè xác minh BĐH hay kíp đã chốt", t => {
  const now = new Date("2026-11-23T08:11:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  const at = now.getTime();
  const shift: Shift = { id: "duty-photo-time", date: "2026-11-23", period: "pm",
    startTime: "14:30", assignments: [] };
  const fresh = (result: Assignment["result"] = "unverified"): Assignment => ({ memberId: member.id, result, late: false });
  const club = createClub(adminIdentity.userId);
  const peer: Member = { ...member, id: "replacement", userId: "replacement", studentId: "MEMBER02", availability: ["1-pm"] };
  club.members = [admin, member, peer];
  club.schedules = [{ month: "2026-11", published: true, shifts: [shift] }];
  const target = { month: "2026-11", shiftId: shift.id, position: 0, assignmentMemberId: member.id };
  const late = fresh();
  shift.assignments = [late];
  applyAction(club, adminIdentity, "shift", { ...target, result: "completed", note: "Đã xác minh" });
  assert.equal(late.lateSetByAdmin, undefined);
  recordDutyEvidenceSubmission(shift, late, at);
  assert.equal(late.late, true);
  applyAction(club, adminIdentity, "shift", { ...target, late: false });
  recordDutyEvidenceSubmission(shift, late, at + 60_000, at);
  assert.deepEqual([late.firstEvidenceSubmittedAt, late.late, late.lateSetByAdmin], [at, false, true]);
  const readStamp = (identity: Identity) => workspaceView(club, identity, 0)
    .club.schedules[0].shifts[0].assignments[0].firstEvidenceSubmittedAt;
  assert.equal(readStamp(adminIdentity), at);
  assert.equal(readStamp(memberIdentity), at);
  assert.equal(readStamp({ userId: peer.userId!, displayName: peer.name, email: "" }), undefined);
  applyAction(club, adminIdentity, "shift", { ...target, replacementId: peer.id });
  assert.equal(late.memberId, peer.id);
  assert.equal(late.firstEvidenceSubmittedAt, undefined);
  assert.equal(late.lateSetByAdmin, undefined);

  const reviewed = fresh();
  shift.assignments = [reviewed];
  applyAction(club, adminIdentity, "shift", { ...target, late: false });
  recordDutyEvidenceSubmission(shift, reviewed, at);
  assert.deepEqual([reviewed.firstEvidenceSubmittedAt, reviewed.late], [at, false]);
  const old = fresh();
  recordDutyEvidenceSubmission(shift, old, at, at - 1_000);
  assert.deepEqual([old.firstEvidenceSubmittedAt, old.late], [at - 1_000, false]);
  for (const [candidate, assignment, submittedAt] of [
    [shift, fresh("excused"), at],
    [shift, fresh(), Date.parse("2026-12-13T17:00:00Z")],
  ] as const) {
    recordDutyEvidenceSubmission(candidate, assignment, submittedAt);
    assert.deepEqual([assignment.firstEvidenceSubmittedAt, assignment.late], [submittedAt, false]);
  }
});

test("Kíp chưa lưu giờ riêng dùng giờ mặc định tương ứng cho check-in và recap", () => {
  const shift: Shift = { id: "default-slot-time", date: "2026-12-14", period: "am", slot: 2, assignments: [] };
  const since = Date.parse("2026-12-14T09:45:00+07:00");
  assert.equal(evidenceSubmissionOpen(shift, new Date(since - 1)), false);
  assert.equal(evidenceSubmissionOpen(shift, new Date(since)), true);
  assert.equal(dutyCheckInDeadline(shift), Date.parse("2026-12-14T10:15:00+07:00"));
  assert.equal(dutyRecapDeadline(shift), Date.parse("2026-12-15T11:30:00+07:00"));
  const assignment: Assignment = { memberId: member.id, result: "unverified" };
  recordDutyEvidenceSubmission(shift, assignment, dutyCheckInDeadline(shift) + 1);
  assert.equal(assignment.late, true);
});

test("BĐH quản lý link và tự động viết hoa tiêu đề link", () => {
  const club = createClub(adminIdentity.userId);
  club.members = [admin, member];
  const data = { title: "Tài liệu", description: "Mô tả gốc", url: "https://example.org/tailieu" };
  assert.throws(() => applyAction(club, memberIdentity, "saveSharedLink", data), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, adminIdentity, "saveSharedLink", { ...data, url: "javascript:alert(1)" }), /https/);
  applyAction(club, adminIdentity, "saveSharedLink", data);
  const link = { ...club.links![0] };
  const published = workspaceView(club, memberIdentity, 1).club.links![0];
  assert.equal(published.title, "TÀI LIỆU");
  assert.equal(published.description, data.description);
  assert.equal(published.url, data.url);
  assert.throws(() => applyAction(club, memberIdentity, "deleteSharedLink", link), /Chỉ BĐH/);
  assert.throws(() => applyAction(club, adminIdentity, "deleteSharedLink", { ...link, updatedAt: "stale" }), /vừa được cập nhật/);
  applyAction(club, adminIdentity, "saveSharedLink", { ...link, description: "Đã sửa" });
  assert.equal(club.links![0].description, "Đã sửa");
  applyAction(club, adminIdentity, "deleteSharedLink", club.links![0]);
  assert.deepEqual(club.links, []);
});

test("Xếp lại ca nháp giữ mốc gửi ảnh và xác minh đến muộn khi người trực vẫn như cũ", t => {
  const now = new Date("2026-11-23T07:35:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  for (const weekly of [true, false]) {
    const club = createClub(adminIdentity.userId);
    club.members = [admin, { ...member, availability: ["1-pm"] }];
    const shift: Shift = { id: "duty-photo-replan", date: "2026-11-23", period: "pm", startTime: "14:30",
      draft: true, wasPublished: true, withdrawnOn: "2026-11-23",
      assignments: [{ memberId: member.id, result: "unverified", late: false, lateSetByAdmin: true, firstEvidenceSubmittedAt: +now,
        missedDutySubmissions: "recap" }] };
    club.schedules = [{ month: "2026-11", published: true, shifts: [shift] }];
    applyAction(club, adminIdentity, "schedule", { week: "2026-11-23", ...(weekly ? {} : { month: "2026-11" }) });
    const assignment = shift.assignments.find(item => item.memberId === member.id);
    assert.equal(assignment?.firstEvidenceSubmittedAt, +now);
    assert.equal(assignment?.lateSetByAdmin, true);
    assert.equal(assignment?.missedDutySubmissions, "recap");
  }
});
