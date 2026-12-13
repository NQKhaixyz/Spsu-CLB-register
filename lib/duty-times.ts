import { weekId, type Club, type Shift } from "./club";
import { createDutyAvailability } from "./availability";

export type DutyTimes = { amStart: string; amEnd: string; pmStart: string; pmEnd: string } & Partial<Record<DutySplitKey, string>>;
export type DutySlotTimes = { startTime: string; endTime: string };
export type DutyWeekTimes = { default?: DutyTimes; days?: Record<string, DutyTimes> };
export type HistoricalDutyMorningCorrection = { shiftCount: number; skippedShiftIds: string[] };
type DutyTimeScopes = Pick<Club, "dutyTimes" | "dutyTimeInheritanceSince">;

const keys = ["amStart", "amEnd", "pmStart", "pmEnd"] as const;
const splitKeys = ["amFirstEnd", "amSecondStart", "pmFirstEnd", "pmSecondStart"] as const;
type DutySplitKey = (typeof splitKeys)[number];
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const historicalDutyMorningCutoff = "2026-11-30";

export function parseDutySlotTimes(value: unknown): DutySlotTimes | undefined {
  if (!value || typeof value !== "object") return;
  const { startTime, endTime } = value as Partial<DutySlotTimes>;
  if (typeof startTime === "string" && typeof endTime === "string" && startTime.length === 5 && endTime.length === 5 &&
    clock.test(startTime) && clock.test(endTime) && startTime < endTime) return { startTime, endTime };
}

export function parseDutyTimes(value: unknown): DutyTimes | undefined {
  if (!value || typeof value !== "object") return;
  const times = value as DutyTimes;
  if (!keys.every(key => typeof times[key] === "string" && times[key].length === 5 && clock.test(times[key]))) return;
  const { amStart, amEnd, pmStart, pmEnd } = times;
  if (amStart >= amEnd || amEnd > pmStart || pmStart >= pmEnd) return;
  const base = { amStart, amEnd, pmStart, pmEnd };
  if (splitKeys.every(key => times[key] === undefined)) return base;
  const { amFirstEnd, amSecondStart, pmFirstEnd, pmSecondStart } = times;
  if (!splitKeys.every(key => typeof times[key] === "string" && times[key].length === 5 && clock.test(times[key]))) return;
  if (!(amFirstEnd && amSecondStart && pmFirstEnd && pmSecondStart &&
    amStart < amFirstEnd && amFirstEnd <= amSecondStart && amSecondStart < amEnd &&
    pmStart < pmFirstEnd && pmFirstEnd <= pmSecondStart && pmSecondStart < pmEnd)) return;
  return { ...base, amFirstEnd, amSecondStart, pmFirstEnd, pmSecondStart };
}

export function sameDutyTimes(a?: DutyTimes | null, b?: DutyTimes | null) {
  if (!a || !b) return !a && !b;
  return [...keys, ...splitKeys].every(key => a[key] === b[key]);
}

export function dutyWeekTimesFor(club: DutyTimeScopes, week: string) {
  const explicit = club.dutyTimes?.[week]?.default;
  if (explicit) return { week, times: explicit };
  if (club.dutyTimeInheritanceSince && week < club.dutyTimeInheritanceSince) return undefined;
  let inherited: { week: string; times: DutyTimes } | undefined;
  for (const [start, scope] of Object.entries(club.dutyTimes ?? {})) {
    if (scope.default && start < week && (!inherited || start > inherited.week)) {
      inherited = { week: start, times: scope.default };
    }
  }
  return inherited;
}

function clockMinutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

function middleTime(start?: string, end?: string) {
  if (!start || !end) return;
  const first = clockMinutes(start), last = clockMinutes(end);
  if (last - first < 2) return;
  const middle = Math.floor((first + last) / 2);
  return [Math.floor(middle / 60), middle % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function dutySplitTimes(times: Partial<DutyTimes>) {
  const amMiddle = middleTime(times.amStart, times.amEnd);
  const pmMiddle = middleTime(times.pmStart, times.pmEnd);
  return {
    amFirstEnd: times.amFirstEnd ?? amMiddle, amSecondStart: times.amSecondStart ?? amMiddle,
    pmFirstEnd: times.pmFirstEnd ?? pmMiddle, pmSecondStart: times.pmSecondStart ?? pmMiddle,
  };
}

export function canSplitDutyTimes(times: DutyTimes) {
  return clockMinutes(times.amEnd) - clockMinutes(times.amStart) >= 2 &&
    clockMinutes(times.pmEnd) - clockMinutes(times.pmStart) >= 2;
}

export function applyDutyTimes(club: DutyTimeScopes, shift: Shift) {
  const week = weekId(shift.date);
  const times = club.dutyTimes?.[week]?.days?.[shift.date] ?? dutyWeekTimesFor(club, week)?.times;
  // Older drafts sometimes kept the original hours of a whole morning or afternoon after splitting.
  if (shift.slot && shift.originalTimes && shift.originalTimes.slot !== shift.slot) delete shift.originalTimes;
  if (times && (!shift.slot || canSplitDutyTimes(times))) {
    shift.originalTimes ??= {
      ...(shift.slot === undefined ? {} : { slot: shift.slot }),
      ...(shift.startTime === undefined ? {} : { startTime: shift.startTime }),
      ...(shift.endTime === undefined ? {} : { endTime: shift.endTime }),
    };
    shift.startTime = shift.period === "am" ? times.amStart : times.pmStart;
    shift.endTime = shift.period === "am" ? times.amEnd : times.pmEnd;
    if (shift.slot) {
      const split = dutySplitTimes(times);
      if (shift.slot === 1) shift.endTime = split.amFirstEnd;
      if (shift.slot === 2) shift.startTime = split.amSecondStart;
      if (shift.slot === 3) shift.endTime = split.pmFirstEnd;
      if (shift.slot === 4) shift.startTime = split.pmSecondStart;
    }
  } else if (shift.originalTimes) {
    const { startTime, endTime } = shift.originalTimes;
    if (startTime === undefined) delete shift.startTime;
    else shift.startTime = startTime;
    if (endTime === undefined) delete shift.endTime;
    else shift.endTime = endTime;
    delete shift.originalTimes;
  }
  return shift;
}

export function refreshDutyTimes(club: Club, matches: (shift: Shift) => boolean) {
  const availability = createDutyAvailability(club);
  const members = new Map(club.members.map(member => [member.id, member]));
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      if (!matches(shift)) continue;
      const { startTime, endTime } = shift;
      applyDutyTimes(club, shift);
      if (shift.startTime === startTime && shift.endTime === endTime) continue;
      for (const assignment of [...shift.assignments, ...(shift.cancellationSnapshot ?? [])]) {
        const member = members.get(assignment.memberId);
        if (!member?.active) continue;
        const available = availability(member, shift.date, shift.period, shift);
        assignment.availabilityNote = available.available ? available.note || undefined : "Giờ kíp ngoài lịch rảnh của thành viên";
      }
    }
  }
}

export function initializeDutyTimeInheritance(club: Club, currentWeek: string) {
  if (club.dutyTimeInheritanceSince || !Object.values(club.dutyTimes ?? {}).some(scope => scope.default)) return false;
  club.dutyTimeInheritanceSince = currentWeek;
  refreshDutyTimes(club, shift => shift.date >= currentWeek);
  return true;
}

export function applyHistoricalDutyMorningStartCorrection(
  club: DutyTimeScopes & Pick<Club, "schedules" | "historicalDutyMorningCorrection">,
): HistoricalDutyMorningCorrection & { changed: boolean } {
  if (club.historicalDutyMorningCorrection) return { ...club.historicalDutyMorningCorrection, changed: false };
  const receipt: HistoricalDutyMorningCorrection = { shiftCount: 0, skippedShiftIds: [] };
  const inheritedAtCutoff = dutyWeekTimesFor(club, historicalDutyMorningCutoff)?.times;
  for (const [week, scope] of Object.entries(club.dutyTimes ?? {})) {
    if (week >= historicalDutyMorningCutoff) continue;
    if (scope.default) scope.default = parseDutyTimes({ ...scope.default, amStart: "08:00" }) ?? scope.default;
    for (const [date, times] of Object.entries(scope.days ?? {})) {
      if (date < historicalDutyMorningCutoff) {
        scope.days![date] = parseDutyTimes({ ...times, amStart: "08:00" }) ?? times;
      }
    }
  }
  if (inheritedAtCutoff && !sameDutyTimes(inheritedAtCutoff, dutyWeekTimesFor(club, historicalDutyMorningCutoff)?.times)) {
    const boundary = ((club.dutyTimes ??= {})[historicalDutyMorningCutoff] ??= {});
    boundary.default = { ...inheritedAtCutoff };
  }
  const validEnd = (end: string | undefined) => end === undefined || end === "" ||
    (typeof end === "string" && end.length === 5 && clock.test(end) && end > "08:00");
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      if (shift.period !== "am" || shift.date >= historicalDutyMorningCutoff) continue;
      if (!validEnd(shift.endTime)) {
        receipt.skippedShiftIds.push(shift.id);
        continue;
      }
      if (shift.originalTimes && validEnd(shift.originalTimes.endTime)) shift.originalTimes.startTime = "08:00";
      if (shift.startTime === "08:00") continue;
      shift.startTime = "08:00";
      receipt.shiftCount++;
    }
  }
  club.historicalDutyMorningCorrection = receipt;
  return { ...receipt, changed: true };
}
