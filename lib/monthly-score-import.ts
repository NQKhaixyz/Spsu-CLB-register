import { reportMembers, scoreFor, today, type Club } from "./club";
import { canChangeMonthlyScore } from "./score-deadlines";
import { roundSharingScore, sharingScoreBook } from "./sharing-scores";

export const monthlyAdjustmentLabel = "Điểm đối chiếu tháng";
export type MonthlyScoreAdjustment = { month: string; memberId: string; delta: number };
export type MonthlyScoreImportRow = { memberId: string; points: number; previous: number };
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const pointPattern = /^[+-]?\d+(?:[.,]\d{1,2})?$/;
const nameKey = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");

export function previewMonthlyScoreImport(input: string, rows: readonly { memberId: string; name: string; points: number }[]) {
  const entries = input.trim().split(/\r?\n/).filter(line => line.trim());
  const result = { rows: [] as MonthlyScoreImportRow[], unmatched: [] as string[] };
  const seen = new Set<string>();
  for (const [index, line] of entries.entries()) {
    const [name, value, extra] = line.trim().split(/\t/);
    if (!name || !value || extra !== undefined || !pointPattern.test(value.trim()))
      throw new Error(`Dòng ${index + 1} cần có họ tên và tổng điểm, ngăn cách bằng phím Tab`);
    const key = nameKey(name);
    if (seen.has(key)) throw new Error(`Tên ${name} bị lặp trong bảng nhập`);
    seen.add(key);
    const points = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(points) || Math.abs(points) > 100_000) throw new Error(`Điểm dòng ${index + 1} vượt phạm vi`);
    const matches = rows.filter(member => nameKey(member.name) === key);
    if (matches.length !== 1) result.unmatched.push(name);
    else result.rows.push({ memberId: matches[0].memberId, previous: matches[0].points, points });
  }
  return result;
}

export function saveMonthlyScoreImport(club: Club, month: unknown, rows: unknown, currentDay = today()) {
  if (typeof month !== "string" || !monthPattern.test(month) || month >= currentDay.slice(0, 7))
    throw new Error("Chỉ đối chiếu điểm cho tháng đã kết thúc");
  if (!canChangeMonthlyScore(month, currentDay)) throw new Error("Đã hết hạn 14 ngày để đối chiếu điểm tháng");
  if (!Array.isArray(rows) || !rows.length || rows.length > 500)
    throw new Error("Chưa có danh sách điểm hợp lệ để nhập");
  const eligible = new Set(reportMembers(club, month, currentDay).map(member => member.id));
  const sharing = sharingScoreBook(club).index;
  const old = club.monthlyScoreAdjustments ?? [];
  const changes = new Map<string, MonthlyScoreAdjustment>();
  for (const row of rows as MonthlyScoreImportRow[]) {
    if (!row || typeof row.memberId !== "string" || !eligible.has(row.memberId) || changes.has(row.memberId) ||
        !Number.isFinite(row.points) || Math.abs(row.points) > 100_000 || row.points !== Number(row.points.toFixed(2)) ||
        !Number.isFinite(row.previous)) throw new Error("Có dòng điểm hoặc thành viên không hợp lệ");
    const score = scoreFor(club, row.memberId, month, undefined, sharing);
    if (score.points !== row.previous && score.points !== row.points)
      throw new Error("Điểm tháng vừa thay đổi. Tải lại bảng điểm và kiểm tra bản nhập");
    const delta = roundSharingScore(row.points - score.points + (score.monthlyAdjustment ?? 0));
    changes.set(row.memberId, { month, memberId: row.memberId, delta });
  }
  const updated = [...changes.values()].filter(change => {
    const prior = old.find(row => row.month === month && row.memberId === change.memberId);
    return change.delta !== (prior?.delta ?? 0);
  });
  if (updated.length) {
    const ids = new Set(updated.map(row => row.memberId));
    club.monthlyScoreAdjustments = [...old.filter(row => row.month !== month || !ids.has(row.memberId)), ...updated];
  }
  return updated.length;
}
