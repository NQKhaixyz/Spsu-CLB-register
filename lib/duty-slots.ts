export const dutyRegistrationStart = "2026-12-14";
export const dutyWeekSelectionSpan = 12;

export const dutySlots = [
  { slot: 1, period: "am", startTime: "08:00", endTime: "09:45" },
  { slot: 2, period: "am", startTime: "09:45", endTime: "11:30" },
  { slot: 3, period: "pm", startTime: "14:00", endTime: "15:45" },
  { slot: 4, period: "pm", startTime: "15:45", endTime: "17:30" },
] as const;

export type DutySlot = (typeof dutySlots)[number]["slot"];
type DutyTime = { date: string; period: "am" | "pm"; startTime?: string; endTime?: string };

export function dutyEditTargets(data: Record<string, unknown>): Record<string, unknown>[] {
  if (data.targets === undefined) return [data];
  if (!Array.isArray(data.targets) || data.targets.length > 28 ||
      data.targets.some(target => !target || typeof target !== "object" || Array.isArray(target))) return [];
  return data.targets;
}

export function dutyShiftLabel(shift: Pick<DutyTime, "period"> & { slot?: DutySlot }) {
  return shift.slot ? `Kíp ${shift.slot}` : shift.period === "am" ? "Kíp sáng" : "Kíp chiều";
}

export function displayDutyTerms(text: string) {
  return text.replace(/\b[Cc]a(?= (?:trực|sáng|chiều|này|của|nháp|trống|đã|\d+)\b)/g, word => word === "Ca" ? "Kíp" : "kíp")
    .replace(/\b[Ll]ượt trực\b/g, words => words.startsWith("L") ? "Kíp trực" : "kíp trực");
}

export function dutyShiftsOverlap(a: DutyTime, b: DutyTime) {
  if (a.date !== b.date) return false;
  if (!a.startTime || !a.endTime || !b.startTime || !b.endTime) return a.period === b.period;
  return a.startTime < b.endTime && b.startTime < a.endTime;
}
