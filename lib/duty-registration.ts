import { canAssignDutyMember, dateLabel, isRosterMember, isShiftPublished, isUpcomingShift, shiftCapacity, uid, weekId,
  type Assignment, type Club, type Member, type Schedule, type Shift } from "./club";
import { dutySignupClosed, dutySignupOpensAt, dutySignupWindowOpen, isDutySignupDraft } from "./duty-scheduling";
import { dutyShiftLabel, dutyShiftsOverlap, monthlyDutyLimit } from "./duty-slots";
import { appendActivityNotices } from "./workspace-notifications";

export type DutySwapRequest = {
  id: string;
  fromShiftId: string;
  toShiftId: string;
  fromMemberId: string;
  toMemberId: string;
  status: "pending" | "accepted" | "declined" | "withdrawn" | "expired";
  createdAt: number;
  resolvedAt?: number;
};

const actions = new Set(["claimDutyShift", "releaseDutyShift", "requestDutySwap", "resolveDutySwap"]);

function requireDuty(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function monthlyDutyCount(club: Pick<Club, "schedules">, memberId: string, month: string, excluding?: string) {
  return (club.schedules.find(schedule => schedule.month === month)?.shifts ?? []).filter(shift =>
    shift.id !== excluding && !shift.cancelled && shift.assignments.some(a => a.memberId === memberId && a.result !== "cancelled")).length;
}

export function dutyPlacementError(club: Pick<Club, "schedules">, memberId: string, target: Shift, excluding?: string) {
  const month = target.date.slice(0, 7);
  const schedule = club.schedules.find(item => item.month === month);
  if (schedule?.shifts.some(shift => shift.id !== excluding && !shift.cancelled && dutyShiftsOverlap(shift, target) &&
      shift.assignments.some(a => a.memberId === memberId && a.result !== "cancelled"))) {
    return "Thành viên đã có kíp trực trùng giờ.";
  }
  if (monthlyDutyCount(club, memberId, month, excluding) >= monthlyDutyLimit) return `Mỗi thành viên trực tối đa ${monthlyDutyLimit} kíp/tháng.`;
}

function dutySignupError(club: Club, schedule: Schedule, shift: Shift, now: Date) {
  if (shift.cancelled || !isUpcomingShift(shift, now)) return "Kíp trực đã hủy hoặc đã bắt đầu.";
  const week = weekId(shift.date);
  if (dutySignupClosed(club, week)) return "Lịch tuần đã công bố và đã đóng đăng ký.";
  if (!isDutySignupDraft(club, schedule, shift)) return "Kíp này đã đóng đăng ký.";
  const at = now.getTime();
  if (!dutySignupWindowOpen(week, at)) return at < dutySignupOpensAt(week) ? "Tuần này chưa mở đăng ký kíp trực."
    : "Đã hết hạn đăng ký kíp trực của tuần này.";
}

export function canRegisterForDuty(club: Club, schedule: Schedule, shift: Shift, now = new Date()) {
  return isDutySignupDraft(club, schedule, shift) && !dutySignupError(club, schedule, shift, now);
}

export function canSwapDutyAssignment(schedule: Schedule, shift: Shift, assignment: Assignment, now = new Date()) {
  return !shift.cancelled && isShiftPublished(schedule, shift) && isUpcomingShift(shift, now) &&
    assignment.result === "unverified" && !assignment.late && !assignment.recap && assignment.firstEvidenceSubmittedAt === undefined;
}

function dutyEntry(club: Club, id: unknown) {
  if (typeof id !== "string" || id.length > 80) return;
  for (const schedule of club.schedules) {
    const shift = schedule.shifts.find(item => item.id === id);
    if (shift) return { shift, schedule };
  }
}

function currentSwapEntry(club: Club, shiftId: string, memberId: string, now: Date) {
  const entry = dutyEntry(club, shiftId);
  const assignment = entry?.shift.assignments.find(a => a.memberId === memberId);
  const member = club.members.find(m => m.id === memberId && m.active && isRosterMember(m));
  if (!entry || !assignment || !member || !canSwapDutyAssignment(entry.schedule, entry.shift, assignment, now)) return;
  return { ...entry, assignment, member };
}

export function settleDutySwapRequests(club: Club, at = Date.now()) {
  if (!club.dutySwapRequests?.length) return false;
  const now = new Date(at);
  let changed = false;
  for (const request of club.dutySwapRequests) {
    if (request.status !== "pending") continue;
    if (!currentSwapEntry(club, request.fromShiftId, request.fromMemberId, now) ||
        !currentSwapEntry(club, request.toShiftId, request.toMemberId, now)) {
      request.status = "expired";
      request.resolvedAt = at;
      changed = true;
    }
  }
  return changed;
}

export function applyDutyRegistrationAction(club: Club, actor: Member | undefined, action: string,
  data: Record<string, unknown>, note: (message: string) => void, at = Date.now()) {
  if (!actions.has(action)) return false;
  requireDuty(actor?.active && isRosterMember(actor), "Đăng ký và đổi kíp dành cho tài khoản thành viên đang hoạt động.");
  const now = new Date(at);

  if (action === "claimDutyShift" || action === "releaseDutyShift") {
    const entry = dutyEntry(club, data.shiftId);
    requireDuty(entry, "Kíp trực không còn tồn tại.");
    const { shift } = entry;
    const signupError = dutySignupError(club, entry.schedule, shift, now);
    requireDuty(!signupError, signupError ?? "");
    const own = shift.assignments.find(a => a.memberId === actor.id);
    if (action === "claimDutyShift") {
      if (own?.selfRegistered) return true;
      requireDuty(shift.assignments.length < shiftCapacity(shift), "Kíp này đã có người. Chọn một kíp trống khác.");
      requireDuty(canAssignDutyMember(actor, shift.date), "Bạn chưa thể đăng ký trực vào ngày này.");
      const error = dutyPlacementError(club, actor.id, shift);
      requireDuty(!error, error ?? "");
      shift.assignments.push({ memberId: actor.id, result: "unverified", manual: true, selfRegistered: true });
      note(`Đăng ký ${dutyShiftLabel(shift).toLowerCase()} ngày ${shift.date}`);
    } else {
      if (!own) return true;
      requireDuty(own.selfRegistered && own.result === "unverified", "Bạn chỉ có thể bỏ kíp do mình đăng ký.");
      shift.assignments = shift.assignments.filter(a => a !== own);
      note(`Bỏ đăng ký ${dutyShiftLabel(shift).toLowerCase()} ngày ${shift.date}`);
    }
    return true;
  }

  if (action === "requestDutySwap") {
    const { fromShiftId, toShiftId, toMemberId } = data;
    requireDuty(typeof fromShiftId === "string" && typeof toShiftId === "string" && typeof toMemberId === "string" &&
      fromShiftId !== toShiftId && toMemberId !== actor.id, "Chọn hai kíp trực khác nhau của hai thành viên.");
    const from = currentSwapEntry(club, fromShiftId, actor.id, now);
    const to = currentSwapEntry(club, toShiftId, toMemberId, now);
    requireDuty(from && to, "Chỉ đổi được hai kíp đã công bố, chưa bắt đầu và đúng người phụ trách.");
    const requests = club.dutySwapRequests ?? [];
    const previous = requests.find(request => request.fromShiftId === fromShiftId && request.fromMemberId === actor.id && request.status === "pending");
    if (previous?.toShiftId === toShiftId && previous.toMemberId === toMemberId) return true;
    requireDuty(!previous, "Kíp của bạn đã có yêu cầu chờ phản hồi.");
    validateSwapPlacement(club, from, to);

    (club.dutySwapRequests ??= []).unshift({ id: uid(), fromShiftId, toShiftId, fromMemberId: actor.id,
      toMemberId, status: "pending", createdAt: at });
    appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: toMemberId, title: "Yêu cầu đổi kíp trực",
      body: `${actor.name} muốn đổi ${dutyShiftLabel(from.shift).toLowerCase()} ngày ${dateLabel(from.shift.date, true)} với kíp của bạn.`,
      target: { area: "duty", week: weekId(to.shift.date), shiftId: toShiftId } }], at);
    return true;
  }

  const request = club.dutySwapRequests?.find(item => item.id === data.id);
  const decision = data.decision;
  requireDuty(request && (decision === "withdrawn" ? request.fromMemberId === actor.id
    : (decision === "accepted" || decision === "declined") && request.toMemberId === actor.id),
  "Bạn không có quyền xử lý yêu cầu đổi kíp này.");
  if (request.status === decision) return true;
  requireDuty(request.status === "pending", request.status === "expired"
    ? "Yêu cầu đã hết hiệu lực vì kíp đã bắt đầu hoặc lịch đã thay đổi."
    : "Yêu cầu đổi kíp đã kết thúc. Tải lại lịch để xem thay đổi.");
  if (decision === "accepted") {
    const from = currentSwapEntry(club, request.fromShiftId, request.fromMemberId, now);
    const to = currentSwapEntry(club, request.toShiftId, request.toMemberId, now);
    requireDuty(from && to, "Chỉ đồng ý đổi khi cả hai kíp chưa bắt đầu và lịch vẫn đúng người phụ trách.");
    validateSwapPlacement(club, from, to);
    replaceDutyAssignment(from.shift, from.assignment, to.member.id);
    replaceDutyAssignment(to.shift, to.assignment, from.member.id);
    note(`Đổi kíp trực của ${from.member.name} và ${to.member.name}`);
  }
  request.status = decision as "accepted" | "declined" | "withdrawn";
  request.resolvedAt = at;
  if (decision !== "withdrawn") {
    const shift = dutyEntry(club, decision === "accepted" ? request.toShiftId : request.fromShiftId)?.shift;
    if (shift) appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: request.fromMemberId,
      title: decision === "accepted" ? "Đã đổi kíp trực" : "Yêu cầu đổi kíp bị từ chối",
      body: `${actor.name} đã ${decision === "accepted" ? "đồng ý" : "từ chối"} yêu cầu đổi kíp của bạn.`,
      target: { area: "duty", week: weekId(shift.date), shiftId: shift.id } }], at);
  }
  settleDutySwapRequests(club, at);
  return true;
}

function validateSwapPlacement(club: Club, from: { shift: Shift; member: Member }, to: { shift: Shift; member: Member }) {
  requireDuty(canAssignDutyMember(from.member, to.shift.date) && canAssignDutyMember(to.member, from.shift.date),
    "Một trong hai thành viên chưa thể trực vào ngày đổi.");
  const error = dutyPlacementError(club, from.member.id, to.shift, from.shift.id) ??
    dutyPlacementError(club, to.member.id, from.shift, to.shift.id);
  requireDuty(!error, error ?? "");
}

function replaceDutyAssignment(shift: Shift, assignment: Assignment, memberId: string) {
  shift.assignments = shift.assignments.map(a => a === assignment
    ? { memberId, originalId: a.originalId ?? a.memberId, result: "unverified", manual: true }
    : a);
}
