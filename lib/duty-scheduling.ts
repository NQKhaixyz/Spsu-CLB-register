import { addDays, createDutyShiftSlots, fillDutyShifts, isDutyReportShift, isShiftPublished, isUpcomingShift, today, weekId,
  type Club, type Schedule, type Shift } from "./club";
import { dutyAutofillTime, dutyRegistrationStart, dutySlots } from "./duty-slots";

const publicationSignupWeeks = ["2026-12-14", "2026-12-21"];
const publicationSignupStartsAt = Date.parse("2026-12-12T00:00:00+07:00");

export function dutyAutofillAt(week: string) {
  return Date.parse(`${addDays(week, -4)}T${dutyAutofillTime}:00+07:00`);
}

export function dutySignupOpensAt(week: string) {
  return dutyAutofillAt(addDays(week, -7));
}

export function dutySignupUntilPublished(week: string, at: number) {
  return at >= publicationSignupStartsAt && publicationSignupWeeks.includes(week);
}

export function dutySignupWindowOpen(week: string, at: number) {
  return dutySignupUntilPublished(week, at) ? today(new Date(at)) <= addDays(week, 6)
    : at >= dutySignupOpensAt(week) && at < dutyAutofillAt(week);
}

export function isDutySignupDraft(club: Club, schedule: Schedule, shift: Shift) {
  if (!shift.slot || isShiftPublished(schedule, shift)) return false;
  const receipt = club.dutySignupWeeks?.[weekId(shift.date)];
  return !receipt?.published && (receipt?.reopenedAt !== undefined || !isDutyReportShift(schedule, shift) && !shift.withdrawnOn);
}

export function dutySignupClosed(club: Club, week: string) {
  const end = addDays(week, 6);
  const receipt = club.dutySignupWeeks?.[week];
  return !!receipt?.published || club.schedules.some(schedule => schedule.shifts.some(shift =>
    shift.date >= week && shift.date <= end && (receipt?.reopenedAt !== undefined ? isShiftPublished(schedule, shift)
      : isDutyReportShift(schedule, shift) || !!shift.withdrawnOn)));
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
    const existing = new Set(retained.map(shift => `${shift.date}:${shift.slot}`));
    schedule.shifts = [...retained, ...slots.filter(shift => !existing.has(`${shift.date}:${shift.slot}`)).map(shift => ({ ...shift, draft: true }))]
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

export function openDutySignupWeeks(club: Club, at: number) {
  return [...new Set([...publicationSignupWeeks, dutyRegistrationWeek(at)])].filter(week =>
    week >= dutyRegistrationStart && !club.deletedWeeks?.includes(week) && dutySignupWindowOpen(week, at) && !dutySignupClosed(club, week),
  ).sort();
}

function preparePublicationSignupWeek(club: Club, week: string, now: Date) {
  const receipt = club.dutySignupWeeks?.[week];
  if (!receipt || receipt.reopenedAt !== undefined) return false;
  const end = addDays(week, 6);
  const entries = club.schedules.flatMap(schedule => schedule.shifts.filter(shift => shift.date >= week && shift.date <= end)
    .map(shift => ({ schedule, shift })));
  if (!entries.length || entries.some(({ schedule, shift }) => isShiftPublished(schedule, shift))) return false;
  const legacy = entries.filter(({ shift }) => !shift.slot);
  // Keep the original shift ID and start for the first seat of a previously withdrawn shift.
  // Split only future drafts whose assignments have no verified attendance or submissions.
  if (legacy.some(({ shift }) => shift.cancelled || !isUpcomingShift(shift, now) || shift.assignments.length > 2 ||
    entries.some(other => other.shift !== shift && other.shift.date === shift.date && other.shift.period === shift.period) ||
    shift.assignments.some(a => a.result !== "unverified" || a.late || a.lateSetByAdmin || a.recap ||
      a.firstEvidenceSubmittedAt !== undefined || a.missedDutySubmissions))) return false;

  let released = 0;
  if (receipt.autoFilledAt !== undefined && !dutySignupClosed(club, week)) {
    for (const { schedule, shift } of entries) {
      if (!isDutySignupDraft(club, schedule, shift) || shift.cancelled || !isUpcomingShift(shift, now)) continue;
      const kept = shift.assignments.filter(assignment => assignment.manual || assignment.selfRegistered || assignment.originalId ||
        assignment.result !== "unverified" || assignment.late || assignment.lateSetByAdmin || assignment.note ||
        assignment.firstEvidenceSubmittedAt !== undefined || assignment.recap || assignment.missedDutySubmissions);
      released += shift.assignments.length - kept.length;
      shift.assignments = kept;
    }
  }
  for (const { schedule, shift } of legacy) {
    const [first, other] = shift.period === "am" ? dutySlots.slice(0, 2) : dutySlots.slice(2);
    const [primary, secondary] = shift.assignments;
    Object.assign(shift, first, { capacity: 1, assignments: primary ? [primary] : [] });
    schedule.shifts.push({ ...other, id: `${shift.date}-ca${other.slot}`, date: shift.date, draft: true, capacity: 1,
      location: shift.location, academicWeek: shift.academicWeek, assignments: secondary ? [secondary] : [] });
  }
  delete receipt.published;
  receipt.reopenedAt = now.getTime();
  if (released || legacy.length) club.logs = [{ at: now.toISOString(), actor: "Hệ thống",
    text: `Mở đăng ký bản nháp tuần ${week}${legacy.length ? ` · Chia ${legacy.length} kíp cũ thành ${legacy.length * 2} kíp` : ""}` +
      (released ? ` · Mở lại ${released} kíp tự phân` : "") },
    ...club.logs].slice(0, 2000);
  return true;
}

export function settleDutySchedule(club: Club, at = Date.now()) {
  const now = new Date(at);
  const dueWeek = dutyAllocationWeek(at);
  let changed = prepareDutySignupWeek(club, addDays(dueWeek, 7));
  for (const week of publicationSignupWeeks) {
    if (!dutySignupUntilPublished(week, at) || !dutySignupWindowOpen(week, at) || club.deletedWeeks?.includes(week)) continue;
    changed = prepareDutySignupWeek(club, week) || changed;
    changed = preparePublicationSignupWeek(club, week, now) || changed;
  }
  if (dueWeek < dutyRegistrationStart || club.deletedWeeks?.includes(dueWeek) || dutySignupUntilPublished(dueWeek, at)) return changed;
  changed = prepareDutySignupWeek(club, dueWeek) || changed;
  const receipt = club.dutySignupWeeks?.[dueWeek];
  if (!receipt || receipt.autoFilledAt !== undefined) return changed;

  let filled = 0;
  for (const schedule of club.schedules) {
    const vacancies = schedule.shifts.filter(shift => isDutySignupDraft(club, schedule, shift) && weekId(shift.date) === dueWeek &&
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
