import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { dutyEvidence } from "../../../db/schema";
import { addDutyEvidenceNotice } from "../../../lib/activity-notifications";
import { isChargeableLate } from "../../../lib/club";
import { dutyCheckInDeadline, dutyEvidenceUploadDeadline, evidenceExpiry, evidenceSubmissionOpen, findEvidenceAssignment, recordDutyEvidenceSubmission, type DutyEvidence, type DutyEvidenceView } from "../../../lib/duty-evidence";
import { dutyPhotoKey } from "../../../lib/duty-photo-storage";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { AuthError } from "../../../lib/password";
import { photoResponse, privatePhotoHeaders, readBody, readPhoto, verifyOrigin } from "../../../lib/photo-upload";
import { readState } from "../../../lib/store";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privatePhotoHeaders });
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const imageIdPattern = /^[0-9a-f-]{36}$/i;

async function context(request: Request) {
  const user = await getNativeUserWithClub(request);
  if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") ?? "";
  const shiftId = searchParams.get("shiftId") ?? "";
  const memberId = searchParams.get("memberId") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !idPattern.test(shiftId) || !idPattern.test(memberId)) {
    throw new AuthError("Kíp trực hoặc thành viên không hợp lệ.", 400);
  }
  const { club, member, revision } = user;
  const shift = findEvidenceAssignment(club, member, { month, shiftId, memberId });
  if (!shift) throw new AuthError("Bạn không có quyền xem minh chứng kíp này.", 403);
  const bucket = env.BUCKET;
  if (!bucket) throw new AuthError("Kho ảnh chưa được kết nối. Vui lòng thử lại sau.", 503);

  const db = getDb();
  const now = new Date();
  const expiresAt = evidenceExpiry(shift.date);
  const expired = now.getTime() >= expiresAt;
  const evidence = await db.select({
    id: dutyEvidence.id, status: dutyEvidence.status, submittedAt: dutyEvidence.submittedAt,
    expiresAt: dutyEvidence.expiresAt, reviewedAt: dutyEvidence.reviewedAt, reviewNote: dutyEvidence.reviewNote,
  }).from(dutyEvidence).where(and(
    eq(dutyEvidence.shiftId, shift.id), eq(dutyEvidence.memberId, memberId),
  )).get() ?? null;
  const assignment = shift.assignments.find(item => item.memberId === memberId);
  const view: DutyEvidenceView = {
    evidence, expiresAt, expired, firstSubmittedAt: assignment?.firstEvidenceSubmittedAt ?? evidence?.submittedAt,
    checkInDeadline: dutyCheckInDeadline(shift, club.dutyCheckInGraceMinutes), uploadExpiresAt: dutyEvidenceUploadDeadline(shift),
    late: !!assignment && isChargeableLate(assignment),
    canUpload: member.id === memberId && evidence?.status !== "approved" && evidenceSubmissionOpen(shift, now),
    canReview: member.role === "admin" && !expired && evidence?.status === "pending",
  };
  return { club, member, revision, userId: user.userId, target: { month, shiftId, memberId }, shift, expiresAt, view, bucket, searchParams };
}

function errorResponse(error: unknown) {
  if (error instanceof AuthError) return json({ error: error.message }, error.status);
  console.error("duty-evidence", error);
  return json({ error: "Chưa xử lý được minh chứng. Vui lòng thử lại." }, 500);
}

async function removePhoto(bucket: R2Bucket, key: string) {
  try {
    await bucket.delete(key);
  } catch (error) {
    // The weekly cleanup also removes unreferenced uploads.
    console.error("duty-evidence:delete", error);
  }
}

export async function GET(request: Request) {
  try {
    const { view, searchParams, bucket, shift } = await context(request);
    const photo = searchParams.get("photo");
    if (photo === null) return json(view);
    if (view.expired || view.evidence?.id !== photo) return json({ error: "Ảnh không còn khả dụng." }, 404);
    const object = await bucket.get(dutyPhotoKey(shift.date, photo));
    if (!object || Date.now() >= view.evidence.expiresAt) return json({ error: "Ảnh không còn khả dụng." }, 404);
    return photoResponse(object.body);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const { view, userId, target, shift, expiresAt, bucket, searchParams } = await context(request);
    if (!view.canUpload) throw new AuthError("Kíp này đã hết hạn, đã được duyệt hoặc chưa đến lúc gửi ảnh.", 409);
    const expected = searchParams.get("replace");
    if (expected !== (view.evidence?.id ?? null)) {
      throw new AuthError("Minh chứng vừa thay đổi. Mở lại để xem bản mới.", 409);
    }
    const db = env.DB;
    if (!db) throw new AuthError("Chưa kết nối được cơ sở dữ liệu.", 503);
    const bytes = await readPhoto(request);
    const submittedAt = Date.now();
    const id = crypto.randomUUID();
    const key = dutyPhotoKey(shift.date, id);
    if (submittedAt >= view.uploadExpiresAt) throw new AuthError("Kíp này đã hết hạn gửi ảnh.", 410);
    const stored = await bucket.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
    if (!stored) throw new AuthError("Chưa lưu được ảnh. Vui lòng thử lại.", 503);
    const { club, revision } = await readState(userId, false);
    const currentMember = club.members.find(item => item.userId === userId);
    const currentShift = currentMember && findEvidenceAssignment(club, currentMember, target);
    const currentAssignment = currentShift?.assignments.find(item => item.memberId === target.memberId);
    const expired = Date.now() >= expiresAt;
    if (expired || !currentAssignment || !currentShift || currentShift.date !== shift.date ||
        !evidenceSubmissionOpen(currentShift, new Date(submittedAt))) {
      await removePhoto(bucket, key);
      if (expired) throw new AuthError("Kíp này đã hết hạn gửi ảnh.", 410);
      throw new AuthError("Lịch phân công đã thay đổi. Mở lại kíp trực để kiểm tra.", 409);
    }
    const evidence: DutyEvidence = {
      id, status: "pending", submittedAt, expiresAt, reviewedAt: null, reviewNote: "",
    };
    const prior = view.evidence;
    const recordsFirstSubmission = currentAssignment.firstEvidenceSubmittedAt === undefined;
    recordDutyEvidenceSubmission(currentShift, currentAssignment, submittedAt, prior?.submittedAt, club.dutyCheckInGraceMinutes);
    // Replacements of an already recorded photo must not rewrite the assignment.
    const payload = recordsFirstSubmission ? JSON.stringify(club) : undefined;
    const stateGate = `EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=?${payload === undefined ? "" : " AND payload=?"})`;
    const stateVersion = payload === undefined ? [revision] : [revision + 1, payload];
    const matchingPhoto = "id=? AND shift_id=? AND member_id=? AND status=? AND expires_at>?";
    const photoIdentity = [shift.id, target.memberId] as const;
    const photoUpdate = prior
      ? db.prepare(`UPDATE duty_evidence SET id=?, status='pending', submitted_at=?, expires_at=?, reviewed_at=NULL, reviewed_by=NULL, review_note=''
          WHERE ${matchingPhoto} AND ${stateGate}`)
        .bind(id, submittedAt, expiresAt, prior.id, ...photoIdentity, prior.status, submittedAt, ...stateVersion)
      : db.prepare(`INSERT INTO duty_evidence (id,shift_id,member_id,status,submitted_at,expires_at)
          SELECT ?,?,?,'pending',?,? WHERE ${stateGate} ON CONFLICT(shift_id,member_id) DO NOTHING`)
        .bind(id, ...photoIdentity, submittedAt, expiresAt, ...stateVersion);
    const written = payload === undefined ? [await photoUpdate.run()] : await db.batch([
      prior
        ? db.prepare(`UPDATE club_state SET payload=?, revision=revision+1 WHERE id='main' AND revision=?
            AND EXISTS (SELECT 1 FROM duty_evidence WHERE ${matchingPhoto})`)
          .bind(payload, revision, prior.id, ...photoIdentity, prior.status, submittedAt)
        : db.prepare(`UPDATE club_state SET payload=?, revision=revision+1 WHERE id='main' AND revision=?
            AND NOT EXISTS (SELECT 1 FROM duty_evidence WHERE shift_id=? AND member_id=?)`)
          .bind(payload, revision, ...photoIdentity),
      photoUpdate,
    ]);
    if (written.some(result => !result.meta.changes)) {
      await removePhoto(bucket, key);
      throw new AuthError("Minh chứng vừa thay đổi. Mở lại để xem bản mới.", 409);
    }
    if (prior) await removePhoto(bucket, dutyPhotoKey(shift.date, prior.id));
    return json({ ...view, evidence, firstSubmittedAt: currentAssignment.firstEvidenceSubmittedAt,
      checkInDeadline: dutyCheckInDeadline(currentShift, club.dutyCheckInGraceMinutes),
      uploadExpiresAt: dutyEvidenceUploadDeadline(currentShift), late: isChargeableLate(currentAssignment), canReview: false } satisfies DutyEvidenceView);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    verifyOrigin(request);
    const { view, club, member, revision, expiresAt, shift, target } = await context(request);
    if (member.role !== "admin") throw new AuthError("Chỉ BĐH được duyệt minh chứng.", 403);
    const bytes = await readBody(request, "application/json", 8192, "Ghi chú quá dài.");
    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new AuthError("Kết quả duyệt không hợp lệ.", 400);
    }
    const { id, status, note } = (input ?? {}) as { id?: unknown; status?: unknown; note?: unknown };
    if (typeof id !== "string" || !imageIdPattern.test(id) || (status !== "approved" && status !== "rejected")) {
      throw new AuthError("Kết quả duyệt không hợp lệ.", 400);
    }
    if (!view.canReview || view.evidence?.id !== id) {
      throw new AuthError("Minh chứng đã được xử lý hoặc vừa thay đổi. Mở lại để xem bản mới.", 409);
    }
    const reviewNote = typeof note === "string" ? note.trim().slice(0, 500) : "";
    if (status === "rejected" && !reviewNote) throw new AuthError("Nhập lý do từ chối.", 400);
    const reviewedAt = Date.now();
    if (reviewedAt >= expiresAt) throw new AuthError("Ảnh đã hết hạn lưu.", 410);
    const db = env.DB;
    if (!db) throw new AuthError("Chưa kết nối được cơ sở dữ liệu.", 503);
    addDutyEvidenceNotice(club, member, target.memberId, shift, status === "approved", reviewedAt);
    const payload = JSON.stringify(club);
    const [state, updated] = await db.batch([
      db.prepare(`UPDATE club_state SET payload=?, revision=revision+1 WHERE id='main' AND revision=?
        AND EXISTS (SELECT 1 FROM duty_evidence WHERE id=? AND status='pending' AND expires_at>?)`)
        .bind(payload, revision, id, reviewedAt),
      db.prepare(`UPDATE duty_evidence SET status=?, reviewed_at=?, reviewed_by=?, review_note=?
        WHERE id=? AND status='pending' AND expires_at>?
        AND EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)`)
        .bind(status, reviewedAt, member.id, reviewNote, id, reviewedAt, revision + 1, payload),
    ]);
    if (!state.meta.changes || !updated.meta.changes) throw new AuthError("Minh chứng vừa thay đổi. Mở lại để xem bản mới.", 409);
    const evidence: DutyEvidence = { ...view.evidence, status, reviewedAt, reviewNote };
    return json({ ...view, evidence, canUpload: view.canUpload && status !== "approved", canReview: false } satisfies DutyEvidenceView);
  } catch (error) {
    return errorResponse(error);
  }
}
