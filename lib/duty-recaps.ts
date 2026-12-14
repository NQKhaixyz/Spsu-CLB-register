import { isRosterMember, type Club, type Member } from "./club";
import { dutyRecapLimit, dutyRecapOpen, findEvidenceAssignment } from "./duty-evidence";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import { workFileKey, workFileLimit, type WorkFile } from "./work-files";

export function dutyRecapEdit(club: Club, member: Member | undefined, data: Record<string, unknown>, now: Date) {
  const { month, shiftId, text, expected, keepImageIds } = data;
  const denied = () => new AuthError("Chỉ người được phân công mới sửa được recap.", 403);
  if (!member?.active || !isRosterMember(member)) throw denied();
  if (typeof month !== "string" || typeof shiftId !== "string" || typeof text !== "string" ||
      text.length > dutyRecapLimit || (expected !== null && typeof expected !== "string")) {
    throw new AuthError("Nội dung recap không hợp lệ.");
  }
  const shift = findEvidenceAssignment(club, member, { month, shiftId, memberId: member.id });
  const assignment = shift?.assignments.find(row => row.memberId === member.id && row.result !== "cancelled");
  if (!shift || !assignment) throw denied();
  if (!dutyRecapOpen(shift, now)) {
    throw new AuthError("Chỉ được viết và sửa recap trong 24 giờ kể từ giờ bắt đầu kíp trực.", 409);
  }
  const previousImages = assignment.recap?.images ?? [];
  if (keepImageIds === undefined) return { assignment, text: text.trim(), images: previousImages };
  if (!Array.isArray(keepImageIds) || keepImageIds.length > workFileLimit || !keepImageIds.every(isNoticeId)) {
    throw new AuthError("Danh sách ảnh recap không hợp lệ.");
  }
  const retained = new Set(keepImageIds);
  const images = previousImages.filter(image => retained.has(image.id));
  if (images.length !== retained.size) throw new AuthError("Ảnh recap vừa thay đổi. Tải lại kíp trực để xem bản mới.", 409);
  return { assignment, text: text.trim(), images };
}

export function saveDutyRecap(club: Club, member: Member | undefined, data: Record<string, unknown>, uploads: WorkFile[] = []) {
  const now = new Date();
  const { assignment, text, images: retained } = dutyRecapEdit(club, member, data, now);
  const images = [...retained, ...uploads];
  if (images.length > workFileLimit) throw new AuthError(`Mỗi recap đính kèm tối đa ${workFileLimit} ảnh.`);
  if (images.length && !text) throw new AuthError("Nhập nội dung recap để lưu ảnh.");
  const previous = assignment.recap;
  const previousImages = previous?.images ?? [];
  if ((previous?.text ?? "") === text && images.length === previousImages.length &&
      images.every((image, index) => image.id === previousImages[index].id)) return;
  if ((previous?.updatedAt ?? null) !== data.expected) {
    throw new AuthError("Recap vừa thay đổi. Tải lại kíp trực để xem bản mới.", 409);
  }
  if (text) {
    const previousAt = previous ? Date.parse(previous.updatedAt) : NaN;
    const updatedAt = new Date(Number.isFinite(previousAt) ? Math.max(now.getTime(), previousAt + 1) : now.getTime()).toISOString();
    assignment.recap = { text, submittedAt: previous?.submittedAt ?? previous?.updatedAt ?? updatedAt, updatedAt,
      ...(images.length ? { images } : {}) };
  } else delete assignment.recap;
}

export function dutyRecapImageKeys(club: Club) {
  const keys = new Set<string>();
  for (const schedule of [...club.schedules, ...(club.demoArchive?.schedules ?? [])]) {
    for (const shift of schedule.shifts) {
      for (const assignment of [...shift.assignments, ...(shift.cancellationSnapshot ?? [])]) {
        for (const image of assignment.recap?.images ?? []) keys.add(workFileKey(image.id));
      }
    }
  }
  return keys;
}
