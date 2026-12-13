import { addDays, isShiftPublished, isUpcomingShift, today, weekId, type Assignment, type Club, type Shift } from "./club";

const requestedWeek = "2026-12-14";
const requestedAt = Date.parse("2026-12-12T00:00:00+07:00");
const end = addDays(requestedWeek, 6);
export const dutyDraftClearanceId = `owner-clear-duty-preassignments-${requestedWeek}`;

export type DutyDraftClearance = { id: string; week: string; end: string; at: number; count: number; shifts: Shift[] };
export type DutyDraftResetScope = "all" | "automatic";

const unrecorded = (assignment: Assignment) => assignment.result === "unverified" &&
  !assignment.late && !assignment.lateSetByAdmin && !assignment.recap && !assignment.missedDutySubmissions &&
  assignment.firstEvidenceSubmittedAt === undefined;
const removable = (assignment: Assignment) => !assignment.selfRegistered && unrecorded(assignment);
const automaticDraftAssignment = (assignment: Assignment) =>
  removable(assignment) && !assignment.manual && !assignment.originalId && !assignment.note;

export function dutyDraftResetPreview(club: Club, week: string, now = new Date(), scope: DutyDraftResetScope = "all") {
  if (club.dutySignupWeeks?.[week]?.published || club.deletedWeeks?.includes(week)) return;
  const end = addDays(week, 6);
  const entries = club.schedules.flatMap(schedule => schedule.shifts.filter(shift => shift.date >= week && shift.date <= end)
    .map(shift => ({ schedule, shift })));
  if (!entries.length || entries.some(({ schedule, shift }) => isShiftPublished(schedule, shift))) return;
  const eligible = scope === "automatic" ? automaticDraftAssignment : unrecorded;
  const shifts = entries.filter(({ shift }) => !shift.cancelled && (!shift.wasPublished || isUpcomingShift(shift, now)) &&
    shift.assignments.some(eligible));
  const archived = shifts.map(({ shift }) => ({ ...shift, assignments: shift.assignments.filter(eligible) }));
  const count = archived.reduce((total, shift) => total + shift.assignments.length, 0);
  const expected = JSON.stringify(archived.map(shift => [shift.id, shift.assignments.map(assignment => assignment.memberId).sort()]).sort());
  return { end, shifts, archived, count, expected };
}

export function resetDutyDraft(club: Club, actor: { id: string; name: string }, data: Record<string, unknown>, at = Date.now()): DutyDraftClearance {
  const { week, operationId, expected } = data;
  const scope = data.scope ?? "all";
  if (typeof week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(week) || !Number.isFinite(Date.parse(week)) || weekId(week) !== week)
    throw new Error("Chọn tuần trực hợp lệ.");
  if (typeof operationId !== "string" || !/^[\w-]{8,80}$/.test(operationId)) throw new Error("Mã xác nhận không hợp lệ.");
  if (scope !== "all" && scope !== "automatic") throw new Error("Chọn loại phân công cần xóa.");
  const draft = dutyDraftResetPreview(club, week, new Date(at), scope);
  if (!draft?.count || draft.expected !== expected) throw new Error("Bản nháp đã thay đổi hoặc đã công bố. Mở lại lịch trước khi xóa.");
  draft.shifts.forEach(({ shift }, index) => {
    const removed = new Set(draft.archived[index].assignments);
    shift.assignments = shift.assignments.filter(assignment => !removed.has(assignment));
  });
  const category = scope === "automatic" ? "phân công tự xếp" : "phân công nháp";
  club.logs = [{ at: new Date(at).toISOString(), actor: actor.name, actorId: actor.id,
    text: `Xóa ${draft.count} ${category} tuần ${week} · Đã lưu bản khôi phục` }, ...club.logs].slice(0, 2000);
  return { id: `reset-duty-draft-${week}-${operationId}`, week, end: draft.end, count: draft.count, shifts: draft.archived, at };
}

export function clearRequestedDutyDraft(club: Club, at = Date.now()): DutyDraftClearance | undefined {
  const now = new Date(at);
  const receipt = club.dutySignupWeeks?.[requestedWeek];
  if (at < requestedAt || today(now) > end || !receipt || receipt.published || receipt.draftClearance ||
    club.deletedWeeks?.includes(requestedWeek)) return;
  const drafts = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= requestedWeek && shift.date <= end).map(shift => ({ schedule, shift })));
  if (!drafts.length || drafts.some(({ schedule, shift }) => isShiftPublished(schedule, shift))) return;

  const shifts: Shift[] = [];
  let count = 0;
  for (const { shift } of drafts) {
    if (shift.cancelled || !isUpcomingShift(shift, now)) continue;
    const assignments = shift.assignments.filter(removable);
    if (!assignments.length) continue;
    shifts.push({ ...shift, assignments });
    shift.assignments = shift.assignments.filter(assignment => !removable(assignment));
    count += assignments.length;
  }
  receipt.draftClearance = { at, count };
  if (count) club.logs = [{ at: now.toISOString(), actor: "Chủ quản trị",
    text: `Dọn ${count} phân công xếp sẵn trong bản nháp tuần ${requestedWeek} · Đã lưu bản khôi phục` }, ...club.logs].slice(0, 2000);
  return { id: dutyDraftClearanceId, week: requestedWeek, end, at, count, shifts };
}
