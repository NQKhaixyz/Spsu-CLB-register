import {
  addDays, adminMemberIds, canReplanDutyShift, createDutyShiftSlots, fillDutyShifts, isChargeableLate, isDutyReportShift, weekId,
  type Club, type Schedule, type Shift,
} from "./club";
import { activeAvailabilityDatasetFor } from "./availability";
import { prepareDutySignupWeek } from "./duty-scheduling";

export function dutyPublicationChangesScore(schedule: Schedule, shift: Shift) {
  return !isDutyReportShift(schedule, shift) && !shift.cancelled && shift.assignments.some(assignment =>
    assignment.result === "completed" || assignment.result === "unexcused" || isChargeableLate(assignment));
}

export function planDutyWeek(club: Club, week: string, capacity: number) {
  prepareDutySignupWeek(club, week);
  const months = new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)]);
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
        .filter(shift => weekId(shift.date) === week)
        .map(shift => ({ ...shift, draft: true }));
      if (!shifts.length) continue;
      schedule.shifts = [...schedule.shifts, ...shifts].sort((a, b) => a.id.localeCompare(b.id));
      if (!existing) club.schedules.push(schedule);
    }
    const editable = shifts.filter(shift => canReplanDutyShift(schedule, shift, adminIds));
    if (!editable.length) continue;
    const previous = new Map(editable.map(shift => [shift.id, shift.assignments]));
    for (const shift of editable) {
      shift.capacity = shift.slot ? 1 : capacity;
      shift.assignments = shift.assignments.filter(a => a.manual);
    }
    const changing = new Set(editable);
    fillDutyShifts(club, month, editable, schedule.shifts.filter(shift => !changing.has(shift)));
    for (const shift of editable) {
      for (const assignment of shift.assignments) {
        const prior = previous.get(shift.id)?.find(a => a.memberId === assignment.memberId);
        if (prior?.note) assignment.note = prior.note;
        if (prior?.originalId) assignment.originalId = prior.originalId;
        if (prior?.firstEvidenceSubmittedAt !== undefined) assignment.firstEvidenceSubmittedAt = prior.firstEvidenceSubmittedAt;
        if (prior?.lateSetByAdmin) assignment.lateSetByAdmin = true;
        if (prior?.missedDutySubmissions) assignment.missedDutySubmissions = prior.missedDutySubmissions;
      }
    }
    if (schedule.pendingDutyWeek === week) delete schedule.pendingDutyWeek;
    planned += editable.length;
  }
  return planned;
}
