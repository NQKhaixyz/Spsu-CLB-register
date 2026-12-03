export function validIsoDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utc = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === date;
}

export function parseVietnamDateTime(value: unknown) {
  if (value === undefined || value === null || value === "") return;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ||
    !validIsoDate(value.slice(0, 10))) return NaN;
  return Date.parse(value + ":00+07:00");
}

export const vietnamInputTime = (at?: number) => at === undefined ? "" : new Date(at + 7 * 3_600_000).toISOString().slice(0, 16);
