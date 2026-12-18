import { addDays, meetingSlipPolicyApplies, type Club } from "./club";
import type { ClubForm } from "./club-forms";
import { canChangeScoreThrough, scoreChangeCutoff } from "./score-deadlines";

export function meetingEligible(club: Club, form: ClubForm, at: number) {
  if (!form.attendance) return true;
  const meeting = club.weeks.find(week => week.id === form.attendance?.week);
  return !!meeting && meetingSlipPolicyApplies(meeting.meetingDate) && !meeting.cancelled &&
    canChangeScoreThrough(addDays(meeting.id, 6), new Date(at));
}

export type FormClosure = "manual" | "deadline" | "assignment";

export function formClosure(form: ClubForm, at: number, assignmentClose?: number): FormClosure | undefined {
  const due = formDueAt(form);
  const scheduledEnd = Math.min(due ?? Infinity, assignmentClose ?? Infinity);
  if (form.closedAt !== undefined && form.closedAt <= at && form.closedAt < scheduledEnd) return "manual";
  if (scheduledEnd > at) return;
  return assignmentClose !== undefined && assignmentClose <= (due ?? Infinity) ? "assignment" : "deadline";
}

// Attendance slips without a configured submission deadline use the meeting's scoring window.
export const formDueAt = (form: ClubForm) => form.endsAt ?? (form.attendance ? scoreChangeCutoff(addDays(form.attendance.week, 6)) : undefined);

export const effectiveFormEnd = (form: ClubForm, assignmentClose?: number) =>
  assignmentClose === undefined ? formDueAt(form) : Math.min(formDueAt(form) ?? Infinity, assignmentClose);

export function formClosureLabel(reason?: FormClosure) {
  if (reason === "manual") return "BĐH đã đóng nhận bài";
  if (reason === "assignment") return "Bài tập liên kết đã đóng nhận bài";
  return "Form đã hết hạn nộp";
}
