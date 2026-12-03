import { addDays, meetingSlipPolicyApplies, type Club } from "./club";
import type { ClubForm } from "./club-forms";
import { canChangeScoreThrough } from "./score-deadlines";

export function meetingEligible(club: Club, form: ClubForm, at: number) {
  if (!form.attendance) return true;
  const meeting = club.weeks.find(week => week.id === form.attendance?.week);
  return !!meeting && meetingSlipPolicyApplies(meeting.meetingDate) && !meeting.cancelled &&
    canChangeScoreThrough(addDays(meeting.id, 6), new Date(at));
}

export function isFormClosed(club: Club, form: ClubForm, at: number) {
  return !!form.draft || (form.closedAt !== undefined && at >= form.closedAt) || (form.endsAt !== undefined && at >= form.endsAt) || !meetingEligible(club, form, at);
}
