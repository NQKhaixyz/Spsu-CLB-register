import { addDays, createDutyShiftSlots, isDutyDateBlocked, isDutyReportShift, isDutyWeekBlocked, isShiftPublished, isUpcomingShift, today, weekId,
  type Club, type Schedule, type Shift } from "./club";
import { dutyAutofillTime, dutyRegistrationStart, dutySlots } from "./duty-slots";

import { applyDutyTimes } from "./duty-times";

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

export function dutySignupOverrideFor(club: Club, date: string) {
  return club.dutySignupDayOverrides?.[date] ?? club.dutySignupOverrides?.[weekId(date)];
}

export function clearDutySignupDayOverrides(club: Club, week: string) {
  const overrides = club.dutySignupDayOverrides;
  if (!overrides) return;
  const end = addDays(week, 6);
  for (const date of Object.keys(overrides))
    if (date >= week && date <= end) delete overrides[date];
}

export function dutyShiftSignupWindowError(club: Club, shift: Shift, at: number) {
  const week = weekId(shift.date);
  const dayOverride = club.dutySignupDayOverrides?.[shift.date];
  const override = dayOverride ?? club.dutySignupOverrides?.[week];
  if (override === "closed") return `BĐH đã đóng đăng ký kíp trực của ${dayOverride ? "ngày" : "tuần"} này.`;
  if (shift.staffing?.mode === "auto") return "Kíp này do hệ thống xếp lịch.";
  if (override === "open" || shift.staffing?.mode === "signup" || dutySignupWindowOpen(week, at)) return;
  return at < dutySignupOpensAt(week) ? "Tuần này chưa mở đăng ký kíp trực."
    : "Đã hết hạn đăng ký kíp trực của tuần này.";
}

export function isDutySignupDraft(club: Club, schedule: Schedule, shift: Shift) {
  if (!shift.slot || isShiftPublished(schedule, shift) || isDutyDateBlocked(club, shift.date)) return false;
  const week = weekId(shift.date);
  if (dutySignupOverrideFor(club, shift.date) === "open") return true;
  const receipt = club.dutySignupWeeks?.[week];
  return !receipt?.published && (receipt?.reopenedAt !== undefined || !isDutyReportShift(schedule, shift) && !shift.withdrawnOn);
}

export function dutySignupClosed(club: Club, week: string) {
  const end = addDays(week, 6);
  const receipt = club.dutySignupWeeks?.[week];
  if (club.dutySignupOverrides?.[week] === "open" ||
      Object.entries(club.dutySignupDayOverrides ?? {}).some(([date, mode]) => date >= week && date <= end && mode === "open"))
    return hasPublishedDutyWeek(club, week);
  return !!receipt?.published || club.schedules.some(schedule => schedule.shifts.some(shift =>
    shift.date >= week && shift.date <= end && (receipt?.reopenedAt !== undefined ? isShiftPublished(schedule, shift)
      : isDutyReportShift(schedule, shift) || !!shift.withdrawnOn)));
}

export function hasPublishedDutyWeek(club: Club, week: string) {
  const end = addDays(week, 6);
  return club.schedules.some(schedule => schedule.shifts.some(shift =>
    shift.date >= week && shift.date <= end && isShiftPublished(schedule, shift)));
}

export function dutyStaffingOptions(club: Club, week: string, now: Date) {
  if (week < dutyRegistrationStart || isDutyWeekBlocked(club, week) || dutySignupClosed(club, week)) return [];
  const end = addDays(week, 6);
  const existing = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= week && shift.date <= end).map(shift => ({ schedule, shift })));
  const options = existing.filter(({ schedule, shift }) =>
    isDutySignupDraft(club, schedule, shift) && !shift.cancelled &&
    isUpcomingShift(shift, now)).map(({ shift }) => shift);
  // Preview the regular draft slots even before the registration week has been prepared.
  if (!club.dutySignupWeeks?.[week]) {
    for (const month of new Set([week.slice(0, 7), end.slice(0, 7)])) {
      options.push(...createDutyShiftSlots(club, month, 1).filter(shift => shift.slot &&
        shift.date >= week && shift.date <= end && isUpcomingShift(shift, now) && !existing.some(entry => entry.shift.date === shift.date &&
          (entry.shift.slot === shift.slot || !entry.shift.slot && entry.shift.period === shift.period))));
    }
  }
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

export function dutyAllocationWeek(at: number) {
  const current = weekId(today(new Date(at)));
  const next = addDays(current, 7);
  return at >= dutyAutofillAt(next) ? next : current;
}

export function dutyRegistrationWeek(at: number) {
  return addDays(dutyAllocationWeek(at), 7);
}

export function openDutySignupWeeks(club: Club, at: number) {
  const now = new Date(at);
  const day = today(now);
  const custom = club.schedules.flatMap(schedule => schedule.shifts.filter(shift =>
    shift.staffing?.mode === "signup" && !shift.cancelled &&
    isUpcomingShift(shift, now) && isDutySignupDraft(club, schedule, shift))
    .map(shift => weekId(shift.date)));
  const weeks = new Set([...publicationSignupWeeks, dutyRegistrationWeek(at), ...custom,
    ...Object.keys(club.dutySignupOverrides ?? {}), ...Object.keys(club.dutySignupDayOverrides ?? {}).map(weekId)]);
  return [...weeks].filter(week => day <= addDays(week, 6) &&
    dutyStaffingOptions(club, week, now).some(shift => !dutyShiftSignupWindowError(club, shift, at))).sort();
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
  const dueWeek = dutyAllocationWeek(at);
  let changed = prepareDutySignupWeek(club, addDays(dueWeek, 7), now);
  changed = prepareDutySignupWeek(club, dueWeek, now) || changed;
  for (const week of publicationSignupWeeks) {
    if (!dutySignupUntilPublished(week, at) || !dutySignupWindowOpen(week, at) || isDutyWeekBlocked(club, week)) continue;
    changed = prepareDutySignupWeek(club, week, now) || changed;
    changed = preparePublicationSignupWeek(club, week, now) || changed;
  }
  return synchronizeNumberedDutyDrafts(club, now) || changed;
}
