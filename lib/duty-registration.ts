import { canAssignDutyMember, dateLabel, isDutyReportShift, isRosterMember, isShiftPublished, isUpcomingShift, shiftCapacity, uid, weekId,
  type Assignment, type Club, type Member, type Schedule, type Shift } from "./club";
import { dutySignupClosed, dutySignupOpensAt, dutySignupWindowOpen, isDutySignupDraft } from "./duty-scheduling";
import { dutyShiftLabel, dutyShiftsOverlap } from "./duty-slots";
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

export type DutySignupChoice = { shiftId: string; book: boolean };

const actions = new Set(["claimDutyShift", "releaseDutyShift", "saveDutySignup", "requestDutySwap", "resolveDutySwap"]);

function requireDuty(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function monthlyDutyCount(club: Pick<Club, "schedules">, memberId: string, month: string) {
  return (club.schedules.find(schedule => schedule.month === month)?.shifts ?? []).filter(shift =>
    !shift.cancelled && shift.assignments.some(a => a.memberId === memberId && a.result !== "cancelled")).length;
}

export function completedDutyCounts(club: Pick<Club, "schedules">, month: string) {
  const counts = new Map<string, number>();
  const schedule = club.schedules.find(item => item.month === month);
  if (!schedule) return counts;
  for (const shift of schedule.shifts) {
    if (shift.cancelled || !isDutyReportShift(schedule, shift)) continue;
    const completed = new Set(shift.assignments.filter(assignment => assignment.result === "completed").map(assignment => assignment.memberId));
    for (const memberId of completed) counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
  }
  return counts;
}

export function dutyPlacementError(club: Pick<Club, "schedules">, memberId: string, target: Shift, excluding?: string) {
  const month = target.date.slice(0, 7);
  const schedule = club.schedules.find(item => item.month === month);
  if (schedule?.shifts.some(shift => shift.id !== excluding && !shift.cancelled && dutyShiftsOverlap(shift, target) &&
      shift.assignments.some(a => a.memberId === memberId && a.result !== "cancelled"))) {
    return "Thành viên đã có kíp trực trùng giờ.";
  }
}

function dutySignupError(club: Club, schedule: Schedule, shift: Shift, now: Date) {
  if (shift.cancelled || !isUpcomingShift(shift, now)) return "Kíp trực đã hủy hoặc đã bắt đầu.";
  const week = weekId(shift.date);
  if (club.deletedWeeks?.includes(week) || club.deletedDutyDates?.includes(shift.date)) return "Kíp này đã đóng đăng ký.";
  if (dutySignupClosed(club, week)) return "Lịch tuần đã công bố và đã đóng đăng ký.";
  if (!isDutySignupDraft(club, schedule, shift)) return "Kíp này đã đóng đăng ký.";
  if (shift.staffing?.mode === "auto") return "Kíp này do hệ thống xếp lịch.";
  if (shift.staffing?.mode === "signup") return;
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

function saveDutySignup(club: Club, actor: Member, choices: unknown, now: Date, note: (message: string) => void) {
  requireDuty(Array.isArray(choices) && choices.length > 0, "Chọn ít nhất một kíp cần cập nhật.");
  const seen = new Set<string>();
  const targets = choices.map(choice => {
    requireDuty(choice && typeof choice.book === "boolean" && typeof choice.shiftId === "string" && !seen.has(choice.shiftId),
      "Danh sách kíp đăng ký không hợp lệ.");
    const entry = dutyEntry(club, choice.shiftId);
    requireDuty(entry, "Kíp trực không còn tồn tại.");
    seen.add(choice.shiftId);
    const error = dutySignupError(club, entry.schedule, entry.shift, now);
    requireDuty(!error, error ?? "");
    return { shift: entry.shift, book: choice.book as boolean, assignments: [...entry.shift.assignments] };
  });
  const changes = new Map(targets.map(target => [target.shift.id, target]));
  const planned = { schedules: club.schedules.map(schedule => ({ ...schedule, shifts: schedule.shifts.map(shift => {
    const target = changes.get(shift.id);
    return target ? { ...shift, assignments: target.assignments } : shift;
  }) })) };
  const notes: string[] = [];
  for (const target of [...targets].sort((a, b) => Number(a.book) - Number(b.book))) {
    const { shift, book, assignments } = target;
    const ownIndex = assignments.findIndex(assignment => assignment.memberId === actor.id);
    const own = assignments[ownIndex];
    if (book) {
      if (own?.selfRegistered) continue;
      const capacity = shiftCapacity(shift);
      requireDuty(assignments.length < capacity,
        `${dutyShiftLabel(shift)} ngày ${dateLabel(shift.date, true)} ${capacity === 1 ? "đã có người" : "đã hết chỗ"}. Chọn một kíp còn trống.`);
      requireDuty(canAssignDutyMember(actor, shift.date), "Bạn chưa thể đăng ký trực vào ngày này.");
      const error = dutyPlacementError(planned, actor.id, shift);
      requireDuty(!error, error ?? "");
      assignments.push({ memberId: actor.id, result: "unverified", manual: true, selfRegistered: true });
    } else {
      if (!own) continue;
      requireDuty(own.selfRegistered && own.result === "unverified", "Bạn chỉ có thể bỏ kíp do mình đăng ký.");
      assignments.splice(ownIndex, 1);
    }
    notes.push(`${book ? "Đăng ký" : "Bỏ đăng ký"} ${dutyShiftLabel(shift).toLowerCase()} ngày ${shift.date}`);
  }
  for (const { shift, assignments } of targets) shift.assignments = assignments;
  notes.forEach(note);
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

  if (action === "claimDutyShift" || action === "releaseDutyShift" || action === "saveDutySignup") {
    saveDutySignup(club, actor, action === "saveDutySignup" ? data.choices : [{ shiftId: data.shiftId, book: action === "claimDutyShift" }], now, note);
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
