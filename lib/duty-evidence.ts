import { addDays, isRosterMember, isShiftPublished, weekId, type Assignment, type Club, type Member, type Shift } from "./club";
import { dutySlots } from "./duty-slots";
import type { PhotoEvidence, PhotoEvidenceView } from "./photo-evidence";
import { canChangeScoreThrough } from "./score-deadlines";
export { maxPhotoBytes as maxDutyPhotoBytes, type PhotoEvidence as DutyEvidence } from "./photo-evidence";
export type DutyEvidenceView = PhotoEvidenceView & {
  firstSubmittedAt?: number; checkInDeadline: number; uploadExpiresAt: number; late: boolean;
};

export type EvidenceAssignment = { month: string; shiftId: string; memberId: string };
export const dutyRecapLimit = 1200;
export const dutyCheckInGraceMinutes = 30;
export type DutyEvidenceSummary = {
  week: string;
  rows: (EvidenceAssignment & Pick<PhotoEvidence, "status" | "submittedAt">)[];
};
export function evidenceExpiry(date: string) {
  return Date.parse(addDays(weekId(date), 7) + "T00:00:00+07:00");
}

export function evidenceSubmissionOpen(shift: DutyRecapShift, now = new Date()) {
  const timestamp = now.getTime();
  return !shift.cancelled && timestamp >= dutyShiftStart(shift) && timestamp < dutyEvidenceUploadDeadline(shift);
}

export type DutyRecapShift = Pick<Shift, "id" | "date" | "period" | "slot" | "startTime" | "endTime" | "cancelled">;

export function dutyShiftStart(shift: Pick<DutyRecapShift, "date" | "period" | "slot" | "startTime">) {
  const slot = shift.slot && dutySlots[shift.slot - 1];
  const startTime = shift.startTime || slot?.startTime || (shift.period === "am" ? "08:30" : "14:00");
  return Date.parse(`${shift.date}T${startTime}:00+07:00`);
}

export function dutyCheckInDeadline(shift: DutyRecapShift, graceMinutes = dutyCheckInGraceMinutes) {
  return Math.min(dutyShiftStart(shift) + graceMinutes * 60_000, dutyEvidenceUploadDeadline(shift));
}

export function dutyRecapDeadline(shift: DutyRecapShift) {
  const slot = shift.slot && dutySlots[shift.slot - 1];
  const endTime = shift.endTime || slot?.endTime || (shift.period === "am" ? "11:30" : "17:30");
  return Date.parse(`${shift.date}T${endTime}:00+07:00`) + 24 * 60 * 60 * 1_000;
}

export function dutyEvidenceUploadDeadline(shift: DutyRecapShift) {
  return Math.min(evidenceExpiry(shift.date), dutyRecapDeadline(shift));
}

export function dutyRecapOpen(shift: DutyRecapShift, now = new Date()) {
  const timestamp = now.getTime();
  return !shift.cancelled && timestamp >= dutyShiftStart(shift) && timestamp < dutyRecapDeadline(shift);
}

export function findEvidenceAssignment(club: Club, viewer: Member, target: EvidenceAssignment) {
  if (!viewer.active || (viewer.role !== "admin" && viewer.id !== target.memberId)) return null;
  const member = club.members.find(item => item.id === target.memberId);
  if (!member || !isRosterMember(member)) return null;
  const schedule = club.schedules.find(item => item.month === target.month);
  const shift = schedule?.shifts.find(item => item.id === target.shiftId);
  if (!schedule || !shift || !isShiftPublished(schedule, shift) || shift.cancelled ||
      !shift.assignments.some(assignment => assignment.memberId === target.memberId && assignment.result !== "cancelled")) {
    return null;
  }
  return shift;
}

export function recordDutyEvidenceSubmission(shift: Shift, assignment: Assignment, submittedAt: number,
  previousSubmittedAt?: number, graceMinutes = dutyCheckInGraceMinutes) {
  if (assignment.firstEvidenceSubmittedAt !== undefined) return;
  assignment.firstEvidenceSubmittedAt = previousSubmittedAt ?? submittedAt;
  if (previousSubmittedAt !== undefined || assignment.lateSetByAdmin || shift.cancelled ||
      ["unexcused", "excused", "cancelled"].includes(assignment.result) ||
      !canChangeScoreThrough(addDays(weekId(shift.date), 6), new Date(submittedAt))) return;
  if (submittedAt > dutyCheckInDeadline(shift, graceMinutes)) assignment.late = true;
}
