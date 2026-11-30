import { addDays, monthDays, today } from "./club";

export const scoreChangeDays = 14;

export function scoreChangeThrough(endDate: string) {
  return addDays(endDate, scoreChangeDays);
}

export function scoreChangeCutoff(endDate: string) {
  return Date.parse(addDays(scoreChangeThrough(endDate), 1) + "T00:00:00+07:00");
}

export function canChangeScoreThrough(endDate: string, now = new Date()) {
  return now.getTime() < scoreChangeCutoff(endDate);
}

export function canChangeMonthlyScore(month: string, day = today()) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > day.slice(0, 7)) return false;
  return day <= scoreChangeThrough(monthDays(month).at(-1)!);
}
