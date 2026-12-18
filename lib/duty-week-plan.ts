import {
  addDays, adminMemberIds, canReplanDutyShift, createDutyShiftSlots, fillDutyShifts, isChargeableLate, isDutyReportShift,
  isShiftPublished, isUpcomingShift, shiftCapacity, weekId,
  type Club, type Schedule, type Shift,
} from "./club";
import { activeAvailabilityDatasetFor } from "./availability";
import type { CommitteeKind } from "./committees";
import { prepareDutySignupWeek, synchronizeNumberedDutyDrafts } from "./duty-scheduling";
import { dutyRegistrationStart } from "./duty-slots";

export function dutyPublicationChangesScore(schedule: Schedule, shift: Shift) {
  return !isDutyReportShift(schedule, shift) && !shift.cancelled && shift.assignments.some(assignment =>
    assignment.result === "completed" || assignment.result === "unexcused" || isChargeableLate(assignment));
}

export function canFillDutyDraft(schedule: Schedule, shift: Shift, now = new Date()) {
  return !isShiftPublished(schedule, shift) && !shift.cancelled && shift.staffing?.mode !== "signup" &&
    shift.assignments.length < (shift.slot ? shiftCapacity(shift) : 1) && isUpcomingShift(shift, now);
}

export function allocateDutyDraftShifts(club: Club, schedule: Schedule, shifts: Shift[], capacity: number, committee?: CommitteeKind) {
  const legacyAssignments = new Map(shifts.filter(shift => !committee && shift.date < dutyRegistrationStart).map(shift => [shift.id, shift.assignments]));
  for (const shift of shifts) {
    if (!shift.slot) shift.capacity = capacity;
    if (legacyAssignments.has(shift.id)) shift.assignments = shift.assignments.filter(a => a.manual);
  }
  const changing = new Set(shifts);
  fillDutyShifts(club, schedule.month, shifts, schedule.shifts.filter(shift => !changing.has(shift)), committee);
  for (const shift of shifts) {
    const previous = legacyAssignments.get(shift.id);
    if (!previous) continue;
    for (const assignment of shift.assignments) {
      const prior = previous.find(a => a.memberId === assignment.memberId);
      if (prior?.note) assignment.note = prior.note;
      if (prior?.originalId) assignment.originalId = prior.originalId;
      if (prior?.firstEvidenceSubmittedAt !== undefined) assignment.firstEvidenceSubmittedAt = prior.firstEvidenceSubmittedAt;
      if (prior?.lateSetByAdmin) assignment.lateSetByAdmin = true;
      if (prior?.missedDutySubmissions) assignment.missedDutySubmissions = prior.missedDutySubmissions;
      if (prior?.recap) assignment.recap = prior.recap;
    }
  }
}

export function planDutyWeek(club: Club, week: string, capacity: number, now = new Date(), committee?: CommitteeKind) {
  if (!prepareDutySignupWeek(club, week, now)) synchronizeNumberedDutyDrafts(club, now, week);
  const months = new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)]);
  const registrationWeek = week >= dutyRegistrationStart;
  const adminIds = adminMemberIds(club);
  const dataset = activeAvailabilityDatasetFor(club);
  let planned = 0;
  for (const month of months) {
    const existing = club.schedules.find(schedule => schedule.month === month);
    const schedule: Schedule = existing ?? {
      month, published: false, shifts: [], peoplePerShift: capacity,
      availabilityVersion: club.availabilityVersion,
      ...(dataset?.settings ? { sourceFilename: dataset.filename } : {}),
    };
    let shifts = schedule.shifts.filter(shift => weekId(shift.date) === week);
    if (!shifts.length) {
      shifts = createDutyShiftSlots(club, month, capacity)
        .filter(shift => weekId(shift.date) === week && (!registrationWeek || isUpcomingShift(shift, now)))
        .map(shift => ({ ...shift, draft: true }));
      if (!shifts.length) continue;
      schedule.shifts = [...schedule.shifts, ...shifts].sort((a, b) => a.id.localeCompare(b.id));
      if (!existing) club.schedules.push(schedule);
    }
    const editable = shifts.filter(shift => registrationWeek ? canFillDutyDraft(schedule, shift, now) : canReplanDutyShift(schedule, shift, adminIds));
    if (!editable.length) continue;
    allocateDutyDraftShifts(club, schedule, editable, capacity, committee);
    if (schedule.pendingDutyWeek === week) delete schedule.pendingDutyWeek;
    planned += editable.length;
  }
  return planned;
}
