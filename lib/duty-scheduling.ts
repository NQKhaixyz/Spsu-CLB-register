import { addDays, createDutyShiftSlots, isDutyDateBlocked, isDutyReportShift, isDutyWeekBlocked, isShiftPublished, isUpcomingShift, today, weekId,
  type Club, type Schedule, type Shift } from "./club";
import { dutyRegistrationStart, dutySlots, dutyWeekSelectionSpan } from "./duty-slots";

import { applyDutyTimes } from "./duty-times";

const legacyReopeningWeeks = ["2026-12-14", "2026-12-21"];

export function isDutySignupDraft(club: Club, schedule: Schedule, shift: Shift) {
  if (!shift.slot || shift.date < dutyRegistrationStart || isShiftPublished(schedule, shift) || isDutyDateBlocked(club, shift.date)) return false;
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

export function dutySignupPreviewSlots(club: Club, week: string, now: Date) {
  if (week < dutyRegistrationStart || club.dutySignupWeeks?.[week] || isDutyWeekBlocked(club, week) || dutySignupClosed(club, week)) return [];
  const end = addDays(week, 6);
  const existing = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= week && shift.date <= end));
  return [...new Set([week.slice(0, 7), end.slice(0, 7)])].flatMap(month => createDutyShiftSlots(club, month, 1)
    .filter(shift => shift.slot && shift.date >= week && shift.date <= end && isUpcomingShift(shift, now) &&
      !existing.some(saved => saved.date === shift.date && (saved.slot === shift.slot || !saved.slot && saved.period === shift.period))));
}

export function dutyStaffingOptions(club: Club, week: string, now: Date) {
  if (week < dutyRegistrationStart || isDutyWeekBlocked(club, week) || dutySignupClosed(club, week)) return [];
  const end = addDays(week, 6);
  const options = club.schedules.flatMap(schedule => schedule.shifts.filter(shift =>
    shift.date >= week && shift.date <= end && isDutySignupDraft(club, schedule, shift) && !shift.cancelled && isUpcomingShift(shift, now)));
  options.push(...dutySignupPreviewSlots(club, week, now));
  return options.sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 0) - (b.slot ?? 0));
}

export function prepareDutySignupWeek(club: Club, week: string, now = new Date()) {
  if (week < dutyRegistrationStart || isDutyWeekBlocked(club, week) || club.dutySignupWeeks?.[week]) return false;
  if (dutySignupClosed(club, week)) {
    (club.dutySignupWeeks ??= {})[week] = { published: true };
    return true;
  }
  synchronizeNumberedDutyDrafts(club, now, week);
  ensureDutySignupSlots(club, week);
  (club.dutySignupWeeks ??= {})[week] = {};
  return true;
}

export function ensureDutySignupSlots(club: Club, week: string, include?: (shift: Shift) => boolean) {
  for (const month of new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)])) {
    const slots = createDutyShiftSlots(club, month, 1).filter(shift =>
      shift.slot && weekId(shift.date) === week && (!include || include(shift)));
    if (!slots.length) continue;
    let schedule = club.schedules.find(item => item.month === month);
    if (!schedule) {
      schedule = { month, published: false, shifts: [], peoplePerShift: 1, availabilityVersion: club.availabilityVersion };
      club.schedules.push(schedule);
    }
    const existing = new Set(schedule.shifts.map(shift => `${shift.date}:${shift.slot}`));
    const legacy = new Set(schedule.shifts.filter(shift => !shift.slot).map(shift => `${shift.date}:${shift.period}`));
    schedule.shifts = [...schedule.shifts, ...slots.filter(shift => !existing.has(`${shift.date}:${shift.slot}`) &&
      !legacy.has(`${shift.date}:${shift.period}`)).map(shift => ({ ...shift, draft: true }))]
      .sort((a, b) => a.id.localeCompare(b.id));
    if (schedule.pendingDutyWeek === week) delete schedule.pendingDutyWeek;
  }
}

export function canPreviewDutySignupWeek(week: string, now: Date) {
  const current = weekId(today(now));
  return week >= current && week <= addDays(current, dutyWeekSelectionSpan * 7);
}

export function openDutySignupWeeks(club: Club, at: number, selectedWeek?: string) {
  const now = new Date(at);
  const current = weekId(today(now));
  const weeks = new Set([current, addDays(current, 7), ...club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= current && shift.slot && !isDutyReportShift(schedule, shift))
    .map(shift => weekId(shift.date)))]);
  if (selectedWeek && canPreviewDutySignupWeek(selectedWeek, now)) weeks.add(selectedWeek);
  return [...weeks].filter(week => dutyStaffingOptions(club, week, now).length > 0).sort();
}

function canSplitDutyDraft(schedule: Schedule, shift: Shift, now: Date) {
  return !shift.slot && !isShiftPublished(schedule, shift) && !shift.cancelled && isUpcomingShift(shift, now) &&
    shift.assignments.length <= 2 && !schedule.shifts.some(other =>
      other !== shift && other.date === shift.date && other.period === shift.period) &&
    !shift.assignments.some(a => a.result !== "unverified" || a.late || a.lateSetByAdmin || a.recap ||
      a.firstEvidenceSubmittedAt !== undefined || a.missedDutySubmissions);
}

function splitDutyDraft(club: Club, schedule: Schedule, shift: Shift) {
  const [first, other] = shift.period === "am" ? dutySlots.slice(0, 2) : dutySlots.slice(2);
  const [primary, secondary] = shift.assignments;
  // Preserve the original shift ID and place a second preassigned member in the new slot.
  Object.assign(shift, first, { capacity: 1, assignments: primary ? [primary] : [] });
  delete shift.originalTimes;
  applyDutyTimes(club, shift);
  schedule.shifts.push(applyDutyTimes(club, { ...other, id: `${shift.date}-ca${other.slot}`, date: shift.date,
    draft: true, capacity: 1, location: shift.location, academicWeek: shift.academicWeek,
    assignments: secondary ? [secondary] : [] }));
}

export function synchronizeNumberedDutyDrafts(club: Club, now: Date, week?: string) {
  let changed = false;
  for (const schedule of club.schedules) {
    const drafts = schedule.shifts.filter(shift => {
      if (shift.slot || shift.date < dutyRegistrationStart || isDutyReportShift(schedule, shift) ||
        shift.withdrawnOn || isDutyDateBlocked(club, shift.date)) return false;
      const draftWeek = weekId(shift.date);
      return (!week || draftWeek === week) &&
        !club.dutySignupWeeks?.[draftWeek]?.published && canSplitDutyDraft(schedule, shift, now);
    });
    for (const shift of drafts) splitDutyDraft(club, schedule, shift);
    if (drafts.length) changed = true;
  }
  return changed;
}

function preparePublicationSignupWeek(club: Club, week: string, now: Date) {
  const receipt = club.dutySignupWeeks?.[week];
  if (!receipt || receipt.reopenedAt !== undefined) return false;
  const end = addDays(week, 6);
  const entries = club.schedules.flatMap(schedule => schedule.shifts.filter(shift => shift.date >= week && shift.date <= end)
    .map(shift => ({ schedule, shift })));
  if (!entries.length || entries.some(({ schedule, shift }) => isShiftPublished(schedule, shift))) return false;
  const legacy = entries.filter(({ shift }) => !shift.slot);
  if (legacy.some(({ schedule, shift }) => !canSplitDutyDraft(schedule, shift, now))) return false;

  let released = 0;
  if (receipt.autoFilledAt !== undefined && !dutySignupClosed(club, week)) {
    for (const { schedule, shift } of entries) {
      if (!isDutySignupDraft(club, schedule, shift) || shift.staffing?.mode === "auto" || shift.cancelled || !isUpcomingShift(shift, now)) continue;
      const kept = shift.assignments.filter(assignment => assignment.manual || assignment.selfRegistered || assignment.originalId ||
        assignment.result !== "unverified" || assignment.late || assignment.lateSetByAdmin || assignment.note ||
        assignment.firstEvidenceSubmittedAt !== undefined || assignment.recap || assignment.missedDutySubmissions);
      released += shift.assignments.length - kept.length;
      shift.assignments = kept;
    }
  }
  for (const { schedule, shift } of legacy) splitDutyDraft(club, schedule, shift);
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
  const day = today(now);
  const current = weekId(day);
  let changed = prepareDutySignupWeek(club, addDays(current, 7), now);
  changed = prepareDutySignupWeek(club, current, now) || changed;
  // Preserve the one-time restoration of the two original trial weeks.
  for (const week of legacyReopeningWeeks) {
    if (day < "2026-12-12" || day > addDays(week, 6) || isDutyWeekBlocked(club, week)) continue;
    changed = prepareDutySignupWeek(club, week, now) || changed;
    changed = preparePublicationSignupWeek(club, week, now) || changed;
  }
  return synchronizeNumberedDutyDrafts(club, now) || changed;
}
