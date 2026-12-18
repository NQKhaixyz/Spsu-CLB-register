import { addDays, isMemberOnDate, isRosterMember, isShiftPublished, weekId, type Club } from "./club";
import { dutyEvidenceUploadDeadline, dutyRecapDeadline } from "./duty-evidence";
import { canChangeScoreThrough } from "./score-deadlines";

const firstCheckedDutyDate = "2026-11-30";
type SavedPhotoTime = { shiftId: string; memberId: string; submittedAt: number };
const assignmentKey = (shiftId: string, memberId: string) => JSON.stringify([shiftId, memberId]);
export const missedDutySubmissionLabels = {
  photo: "Thiếu ảnh minh chứng khi hết hạn",
  recap: "Thiếu recap khi hết hạn",
  both: "Thiếu ảnh minh chứng và recap khi hết hạn",
};

export function retainLegacyDutyPhotoTimes(club: Club, savedPhotos: readonly SavedPhotoTime[]) {
  const stamps = new Map(savedPhotos.map(row => [assignmentKey(row.shiftId, row.memberId), row.submittedAt]));
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      for (const assignment of [...shift.assignments, ...(shift.cancellationSnapshot ?? [])]) {
        const uploaded = stamps.get(assignmentKey(shift.id, assignment.memberId));
        if (assignment.firstEvidenceSubmittedAt === undefined && uploaded !== undefined && Number.isFinite(uploaded)) {
          assignment.firstEvidenceSubmittedAt = uploaded;
        }
      }
    }
  }
  club.dutyPhotoTimestampsMigrated = true;
}

export function settleMissedDutySubmissions(club: Club, now = Date.now()) {
  const members = new Map(club.members.filter(isRosterMember).map(member => [member.id, member]));
  const currentTime = new Date(now);
  let changed = false;
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      if (shift.date < firstCheckedDutyDate || shift.cancelled || !isShiftPublished(schedule, shift)) continue;
      const deadline = dutyRecapDeadline(shift);
      if (!Number.isFinite(deadline) || now < deadline || !canChangeScoreThrough(addDays(weekId(shift.date), 6), currentTime)) continue;
      const photoDeadline = dutyEvidenceUploadDeadline(shift);
      for (const assignment of shift.assignments) {
        if (assignment.missedDutySubmissions || (assignment.result !== "unverified" && assignment.result !== "completed")) continue;
        // BĐH can add someone after verifying that they already worked the shift.
        if (assignment.result === "completed" && assignment.attendanceVerifiedByAdmin) continue;
        const member = members.get(assignment.memberId);
        if (!member || !isMemberOnDate(member, shift.date)) continue;
        const photoAt = assignment.firstEvidenceSubmittedAt;
        const hasPhoto = photoAt !== undefined && Number.isFinite(photoAt) && photoAt < photoDeadline;
        const recap = assignment.recap;
        const recapAt = recap && Date.parse(recap.submittedAt ?? recap.updatedAt);
        const hasRecap = !!recap?.text.trim() && recapAt !== undefined && Number.isFinite(recapAt) && recapAt < deadline;
        if (hasPhoto && hasRecap) continue;
        assignment.result = "unexcused";
        assignment.missedDutySubmissions = hasPhoto ? "recap" : hasRecap ? "photo" : "both";
        changed = true;
      }
    }
  }
  return changed;
}
