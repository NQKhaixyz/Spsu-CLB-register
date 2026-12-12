import { addDays, isShiftPublished, isUpcomingShift, today, type Assignment, type Club, type Shift } from "./club";

const requestedWeek = "2026-12-14";
const requestedAt = Date.parse("2026-12-12T00:00:00+07:00");
const end = addDays(requestedWeek, 6);
export const dutyDraftClearanceId = `owner-clear-duty-preassignments-${requestedWeek}`;

export type DutyDraftClearance = { week: string; end: string; at: number; count: number; shifts: Shift[] };

const removable = (assignment: Assignment) => !assignment.selfRegistered && assignment.result === "unverified" &&
  !assignment.late && !assignment.lateSetByAdmin && !assignment.recap && !assignment.missedDutySubmissions &&
  assignment.firstEvidenceSubmittedAt === undefined;

export function clearRequestedDutyDraft(club: Club, at = Date.now()): DutyDraftClearance | undefined {
  const now = new Date(at);
  const receipt = club.dutySignupWeeks?.[requestedWeek];
  if (at < requestedAt || today(now) > end || !receipt || receipt.published || receipt.draftClearance ||
    club.deletedWeeks?.includes(requestedWeek)) return;
  const drafts = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= requestedWeek && shift.date <= end).map(shift => ({ schedule, shift })));
  if (!drafts.length || drafts.some(({ schedule, shift }) => isShiftPublished(schedule, shift))) return;

  const shifts: Shift[] = [];
  let count = 0;
  for (const { shift } of drafts) {
    if (shift.cancelled || !isUpcomingShift(shift, now)) continue;
    const assignments = shift.assignments.filter(removable);
    if (!assignments.length) continue;
    shifts.push({ ...shift, assignments });
    shift.assignments = shift.assignments.filter(assignment => !removable(assignment));
    count += assignments.length;
  }
  receipt.draftClearance = { at, count };
  if (count) club.logs = [{ at: now.toISOString(), actor: "Chủ quản trị",
    text: `Dọn ${count} phân công xếp sẵn trong bản nháp tuần ${requestedWeek} · Đã lưu bản khôi phục` }, ...club.logs].slice(0, 2000);
  return { week: requestedWeek, end, at, count, shifts };
}
