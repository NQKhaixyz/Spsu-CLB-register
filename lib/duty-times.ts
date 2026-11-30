import { weekId, type Club, type Shift } from "./club";

export type DutyTimes = { amStart: string; amEnd: string; pmStart: string; pmEnd: string };
export type DutyWeekTimes = { default?: DutyTimes; days?: Record<string, DutyTimes> };

const keys = ["amStart", "amEnd", "pmStart", "pmEnd"] as const;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function parseDutyTimes(value: unknown): DutyTimes | undefined {
  if (!value || typeof value !== "object") return;
  const times = value as DutyTimes;
  if (!keys.every(key => typeof times[key] === "string" && times[key].length === 5 && clock.test(times[key]))) return;
  const { amStart, amEnd, pmStart, pmEnd } = times;
  if (amStart >= amEnd || amEnd > pmStart || pmStart >= pmEnd) return;
  return { amStart, amEnd, pmStart, pmEnd };
}

export function sameDutyTimes(a?: DutyTimes | null, b?: DutyTimes | null) {
  if (!a || !b) return !a && !b;
  return keys.every(key => a[key] === b[key]);
}

export function applyDutyTimes(club: Pick<Club, "dutyTimes">, shift: Shift) {
  const scope = club.dutyTimes?.[weekId(shift.date)];
  const times = scope?.days?.[shift.date] ?? scope?.default;
  if (times) {
    shift.originalTimes ??= {
      ...(shift.startTime === undefined ? {} : { startTime: shift.startTime }),
      ...(shift.endTime === undefined ? {} : { endTime: shift.endTime }),
    };
    shift.startTime = shift.period === "am" ? times.amStart : times.pmStart;
    shift.endTime = shift.period === "am" ? times.amEnd : times.pmEnd;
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
