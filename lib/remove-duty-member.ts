import { env } from "cloudflare:workers";
import type { Identity } from "./actions";
import { captureWorkspaceNotifications } from "./activity-notifications";
import { addDays, isDutyReportShift, syncWeeks, weekId } from "./club";
import { queueDutyPhotoDeletions } from "./duty-photo-storage";
import { AuthError } from "./password";
import { deleteQueuedPhotos, queuePhotoDeletions } from "./photo-deletion";
import { dutyRecapImageKeys } from "./duty-recaps";
import { canChangeScoreThrough } from "./score-deadlines";
import { readState } from "./store";

export async function removeDutyMember(identity: Identity, data: Record<string, unknown>) {
  const { DB: db, BUCKET: bucket } = env;
  if (!db) throw new AuthError("Chưa kết nối được cơ sở dữ liệu.", 503);
  const { month, shiftId, memberId } = data;
  if (typeof month !== "string" || typeof shiftId !== "string" || !shiftId ||
      typeof memberId !== "string" || !memberId || data.confirm !== memberId) {
    throw new AuthError("Hãy xác nhận đúng người cần gỡ khỏi kíp.");
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { club, revision } = await readState(identity.userId, false);
    const admin = club.members.find(member => member.userId === identity.userId);
    if (!admin?.active || admin.role !== "admin") throw new AuthError("Chỉ BĐH được gỡ người khỏi kíp trực.", 403);
    const schedule = club.schedules.find(schedule => schedule.month === month);
    const shift = schedule?.shifts.find(item => item.id === shiftId);
    if (!schedule || !shift) throw new AuthError("Không tìm thấy kíp trực.", 404);
    if (!shift.assignments.some(assignment => assignment.memberId === memberId)) {
      return { club, revision, photoDeleted: true };
    }
    if (isDutyReportShift(schedule, shift) && !canChangeScoreThrough(addDays(weekId(shift.date), 6))) {
      throw new AuthError("Đã hết hạn chỉnh kết quả trực của tuần này.", 409);
    }
    const notify = captureWorkspaceNotifications(club, admin, "removeDutyMember", data);
    const recapPhotos = dutyRecapImageKeys(club);
    shift.assignments = shift.assignments.filter(assignment => assignment.memberId !== memberId);
    if (shift.cancellationSnapshot) {
      shift.cancellationSnapshot = shift.cancellationSnapshot.filter(assignment => assignment.memberId !== memberId);
    }
    const name = club.members.find(member => member.id === memberId)?.name ?? "Thành viên";
    club.logs.unshift({
      at: new Date().toISOString(),
      actor: admin.name,
      actorId: admin.id,
      text: `Gỡ ${name} khỏi kíp ${shift.id}`,
    });
    club.logs = club.logs.slice(0, 2000);
    syncWeeks(club);
    notify?.();

    const payload = JSON.stringify(club);
    const updated = revision + 1;
    const remainingRecapPhotos = dutyRecapImageKeys(club);
    const removedRecapPhotos = [...recapPhotos].filter(key => !remainingRecapPhotos.has(key));
    const [changed, , removedEvidence] = await db.batch([
      db.prepare("UPDATE club_state SET payload=?,revision=revision+1 WHERE id='main' AND revision=?").bind(payload, revision),
      queueDutyPhotoDeletions(db, { memberId, shiftId }, updated, payload),
      db.prepare(`DELETE FROM duty_evidence WHERE shift_id=? AND member_id=?
        AND EXISTS (SELECT 1 FROM club_state WHERE id='main' AND revision=? AND payload=?)`)
        .bind(shiftId, memberId, updated, payload),
      ...(removedRecapPhotos.length ? [queuePhotoDeletions(db, removedRecapPhotos, updated, payload)] : []),
    ]);
    if (!changed.meta.changes) continue;
    let photoDeleted = !removedEvidence.meta.changes && !removedRecapPhotos.length;
    if (!photoDeleted && bucket) {
      try {
        photoDeleted = await deleteQueuedPhotos(bucket, db);
      } catch (error) {
        console.error("remove-duty-member:photo", error);
      }
    }
    return { club, revision: updated, photoDeleted };
  }
  throw new AuthError("Dữ liệu vừa thay đổi. Vui lòng thử lại.", 409);
}
