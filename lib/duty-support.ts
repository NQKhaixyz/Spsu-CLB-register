import { addDays, isRosterMember, isShiftPublished, weekId, type Club, type Member, type Schedule, type Shift } from "./club";
import { dutyRecapOpen, dutyShiftStart } from "./duty-evidence";
import { AuthError } from "./password";
import { canChangeScoreThrough } from "./score-deadlines";

export type DutySupportCategory = { id: string; label: string };
export type DutySupportCounts = Record<string, number>;
export type DutySupport = { version: number; counts: DutySupportCounts };
type DutySupportCatalog = Pick<Club, "dutySupportCategories" | "archivedDutySupportCategoryIds">;

const defaultCategories: readonly DutySupportCategory[] = [
  { id: "intake", label: "Tiếp nhận" },
  { id: "screening", label: "Sàng lọc" },
  { id: "study", label: "Học tập" },
  { id: "study-finance", label: "Học tập và tài chính" },
  { id: "mental-health", label: "Tâm lý" },
  { id: "pressure", label: "Giải tỏa áp lực" },
  { id: "policy", label: "Chính sách" },
];
export const dutySupportLabelLimit = 80;
export const dutySupportCountLimit = 9999;

export function dutySupportCategories(club: DutySupportCatalog, includeArchived = false) {
  const categories = [...defaultCategories, ...(club.dutySupportCategories ?? [])];
  if (includeArchived || !club.archivedDutySupportCategoryIds?.length) return categories;
  const archived = new Set(club.archivedDutySupportCategoryIds);
  return categories.filter(category => !archived.has(category.id));
}

export function addDutySupportCategory(club: Club, raw: unknown) {
  const label = typeof raw === "string" ? raw.trim().replace(/\s+/gu, " ").normalize("NFC") : "";
  if (!label || label.length > dutySupportLabelLimit || /[\u0000-\u001f\u007f]/u.test(label))
    throw new AuthError("Nhập tên loại ca hỗ trợ hợp lệ.");
  const categories = dutySupportCategories(club);
  const existing = dutySupportCategories(club, true).find(category =>
    category.label.localeCompare(label, "vi", { sensitivity: "accent" }) === 0);
  if (existing && !club.archivedDutySupportCategoryIds?.includes(existing.id))
    throw new AuthError("Loại ca hỗ trợ này đã có.", 409);
  if (categories.length >= 50) throw new AuthError("Danh sách đã có tối đa 50 loại ca hỗ trợ.");
  if (existing) {
    club.archivedDutySupportCategoryIds = club.archivedDutySupportCategoryIds!.filter(id => id !== existing.id);
    return existing.label;
  }
  (club.dutySupportCategories ??= []).push({ id: crypto.randomUUID(), label });
  return label;
}

export function removeDutySupportCategory(club: Club, id: unknown) {
  const category = dutySupportCategories(club, true).find(item => item.id === id);
  if (!category) throw new AuthError("Không tìm thấy loại ca hỗ trợ.", 404);
  const archived = club.archivedDutySupportCategoryIds ??= [];
  if (archived.includes(category.id)) return;
  archived.push(category.id);
  return category.label;
}

export function canEditDutySupport(schedule: Schedule, shift: Shift, member: Member | null | undefined, admin: boolean, now: Date) {
  if (!member?.active || shift.cancelled || !isShiftPublished(schedule, shift) || now.getTime() < dutyShiftStart(shift)) return false;
  if (admin) return canChangeScoreThrough(addDays(weekId(shift.date), 6), now);
  return isRosterMember(member) && dutyRecapOpen(shift, now) && shift.assignments.some(row =>
    row.memberId === member.id && (row.result === "unverified" || row.result === "completed"));
}

export function saveDutySupport(club: Club, member: Member | undefined, admin: boolean, data: Record<string, unknown>, now = new Date()) {
  const schedule = club.schedules.find(row => row.month === data.month);
  const shift = schedule?.shifts.find(row => row.id === data.shiftId);
  if (!schedule || !shift || !canEditDutySupport(schedule, shift, member, admin, now))
    throw new AuthError("Bạn chưa thể nhập số ca hỗ trợ cho kíp này.", 403);

  const { counts: raw } = data;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AuthError("Số ca hỗ trợ không hợp lệ.");
  const current = shift.support;
  const categories = new Set(dutySupportCategories(club).map(category => category.id));
  const archived = new Set(club.archivedDutySupportCategoryIds);
  const counts: DutySupportCounts = Object.fromEntries(Object.entries(current?.counts ?? {})
    .filter(([id]) => archived.has(id)));
  for (const [id, count] of Object.entries(raw)) {
    if (archived.has(id)) {
      if (count !== (current?.counts[id] ?? 0))
        throw new AuthError("Loại ca hỗ trợ vừa thay đổi. Mở lại kíp để nhập theo danh sách mới.", 409);
      continue;
    }
    if (!categories.has(id) || typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > dutySupportCountLimit)
      throw new AuthError("Số ca của mỗi loại phải là số nguyên hợp lệ.");
    if (count > 0) counts[id] = count;
  }
  if (current && Object.keys(current.counts).length === Object.keys(counts).length &&
      Object.entries(counts).every(([id, count]) => current.counts[id] === count)) return;
  if (data.expectedVersion !== (current?.version ?? 0))
    throw new AuthError("Số ca vừa thay đổi. Mở lại kíp để xem số mới nhất.", 409);
  shift.support = { version: (current?.version ?? 0) + 1, counts };
  return shift;
}

export function dutyDailyMessage(club: Pick<Club, "members" | "schedules"> & DutySupportCatalog, date: string) {
  const shifts = club.schedules.flatMap(schedule => schedule.shifts.filter(shift =>
    shift.date === date && !shift.cancelled && isShiftPublished(schedule, shift)))
    .sort((a, b) => dutyShiftStart(a) - dutyShiftStart(b));
  if (!shifts.some(shift => shift.support)) return "";
  const members = new Map(club.members.map(member => [member.id, member.name]));
  const ids = new Set(shifts.flatMap(shift => shift.assignments.map(assignment => assignment.memberId)));
  const names = [...ids].map(id => members.get(id)?.trim().split(/\s+/u).slice(-2).join(" ")).filter(Boolean);
  const totals = dutySupportCategories(club, true).flatMap(category => {
    const count = shifts.reduce((total, shift) => total + (shift.support?.counts[category.id] ?? 0), 0);
    return count ? [`${category.label} (${count} ca)`] : [];
  });
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}.${names.length ? ` ${names.join(", ")}.` : ""}\n${totals.join(", ") || "Không có ca hỗ trợ"}.`;
}
