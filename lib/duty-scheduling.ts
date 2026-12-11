import { addDays, createDutyShiftSlots, fillDutyShifts, isDutyReportShift, isUpcomingShift, today, weekId,
  type Club, type Schedule, type Shift } from "./club";
import { dutyAutofillTime, dutyRegistrationStart } from "./duty-slots";

export function dutyAutofillAt(week: string) {
  return Date.parse(`${addDays(week, -4)}T${dutyAutofillTime}:00+07:00`);
}

export function dutySignupOpensAt(week: string) {
  return dutyAutofillAt(addDays(week, -7));
}

export function isDutySignupDraft(schedule: Schedule, shift: Shift) {
  return !!shift.slot && !isDutyReportShift(schedule, shift) && !shift.withdrawnOn;
}

export function dutySignupClosed(club: Club, week: string) {
  const end = addDays(week, 6);
  return !!club.dutySignupWeeks?.[week]?.published || club.schedules.some(schedule => schedule.shifts.some(shift =>
    shift.date >= week && shift.date <= end && (isDutyReportShift(schedule, shift) || !!shift.withdrawnOn)));
}

export function prepareDutySignupWeek(club: Club, week: string) {
  if (week < dutyRegistrationStart || club.deletedWeeks?.includes(week) || club.dutySignupWeeks?.[week]) return false;
  if (dutySignupClosed(club, week)) {
    (club.dutySignupWeeks ??= {})[week] = { published: true };
    return true;
  }
  for (const month of new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)])) {
    const slots = createDutyShiftSlots(club, month, 1).filter(shift => shift.slot && weekId(shift.date) === week);
    if (!slots.length) continue;
    let schedule = club.schedules.find(item => item.month === month);
    if (!schedule) {
      schedule = { month, published: false, shifts: [], peoplePerShift: 1, availabilityVersion: club.availabilityVersion };
      club.schedules.push(schedule);
    }
    // Empty drafts can adopt the new slots without moving anyone or changing recorded results.
    const dates = new Set(slots.map(shift => shift.date));
    const retained = schedule.shifts.filter(shift => shift.slot || !dates.has(shift.date));
    const existing = new Set(retained.map(shift => shift.id));
    schedule.shifts = [...retained, ...slots.filter(shift => !existing.has(shift.id)).map(shift => ({ ...shift, draft: true }))]
      .sort((a, b) => a.id.localeCompare(b.id));
    if (schedule.pendingDutyWeek === week) delete schedule.pendingDutyWeek;
  }
  (club.dutySignupWeeks ??= {})[week] = {};
  return true;
}

export function dutyAllocationWeek(at: number) {
  const current = weekId(today(new Date(at)));
  const next = addDays(current, 7);
  return at >= dutyAutofillAt(next) ? next : current;
}

export function dutyRegistrationWeek(at: number) {
  return addDays(dutyAllocationWeek(at), 7);
}

export function settleDutySchedule(club: Club, at = Date.now()) {
  const now = new Date(at);
  const dueWeek = dutyAllocationWeek(at);
  let changed = prepareDutySignupWeek(club, addDays(dueWeek, 7));
  if (dueWeek < dutyRegistrationStart || club.deletedWeeks?.includes(dueWeek)) return changed;
  changed = prepareDutySignupWeek(club, dueWeek) || changed;
  const receipt = club.dutySignupWeeks?.[dueWeek];
  if (!receipt || receipt.autoFilledAt !== undefined) return changed;

  let filled = 0;
  for (const schedule of club.schedules) {
    const vacancies = schedule.shifts.filter(shift => isDutySignupDraft(schedule, shift) && weekId(shift.date) === dueWeek &&
      !shift.cancelled && !shift.assignments.length && isUpcomingShift(shift, now));
    if (!vacancies.length) continue;
    const pending = new Set(vacancies);
    fillDutyShifts(club, schedule.month, vacancies, schedule.shifts.filter(shift => !pending.has(shift)));
    filled += vacancies.filter(shift => shift.assignments.length).length;
  }
  receipt.autoFilledAt = at;
  if (filled) club.logs = [{ at: now.toISOString(), actor: "Hệ thống", text: `Tự phân ${filled} kíp trực trống tuần ${dueWeek}` },
    ...club.logs].slice(0, 2000);
  return true;
}
