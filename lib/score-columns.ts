export const attendanceColumnLabels = {
  completed: "Tham gia trực",
  dutyMissed: "Vắng trực không phép",
  passed: "Tham gia họp",
  meetingMissed: "Vắng họp không phép",
  lateCount: "Đi muộn",
} as const;

export const scoreColumnPeriodLabels = {
  weekly: "điểm tuần",
  monthly: "điểm tháng",
  semester: "điểm học kỳ",
} as const;

export type ScoreColumnPeriod = keyof typeof scoreColumnPeriodLabels;

export function isScoreColumnPeriod(value: unknown): value is ScoreColumnPeriod {
  return typeof value === "string" && Object.hasOwn(scoreColumnPeriodLabels, value);
}

export function parseScoreColumnOrder(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 200 || new Set(value).size !== value.length ||
    value.some(key => typeof key !== "string" || !/^[A-Za-z][A-Za-z0-9_:-]{0,99}$/.test(key))) return;
  return value;
}

export function orderedScoreColumns<T extends { key: string }>(columns: T[], order?: readonly string[]) {
  if (!order?.length) return columns;
  const positions = new Map(order.map((key, index) => [key, index]));
  return columns.toSorted((a, b) => (positions.get(a.key) ?? order.length) - (positions.get(b.key) ?? order.length));
}
