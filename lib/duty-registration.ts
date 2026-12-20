import { canAssignDutyMember, dateLabel, isDutyDateBlocked, isDutyReportShift, isRosterMember, isShiftPublished, isUpcomingShift, shiftCapacity, uid, weekId,
  type Assignment, type Club, type Member, type Schedule, type Shift } from "./club";
import { createDutyAvailability } from "./availability";
import { isDesignatedAdministrator } from "./access";
import { dutyShiftSignupWindowError, dutySignupClosed, isDutySignupDraft } from "./duty-scheduling";
import { dutyShiftLabel, dutyShiftsOverlap } from "./duty-slots";
import { appendActivityNotices } from "./workspace-notifications";

export type DutySwapRequest = {
  id: string;
  fromShiftId: string;
  toShiftId?: string;
  fromMemberId: string;
  toMemberId: string;
  status: "pending" | "awaitingAdmin" | "accepted" | "declined" | "rejected" | "withdrawn" | "expired";
  published?: true;
  createdAt: number;
  resolvedAt?: number;
};

export type DutySignupChoice = { shiftId: string; book: boolean };
export type DutySwapDecision = "accepted" | "declined" | "withdrawn" | "approved" | "rejected";
export type DutySwapShift = Pick<Shift, "id" | "date" | "period" | "slot" | "startTime" | "endTime">;
export type DutySwapCandidate = { memberId: string; canCover: boolean; shifts: DutySwapShift[] };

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
  if (shift.cancelled || isDutyDateBlocked(club, shift.date) || !isUpcomingShift(shift, now)) return "Kíp trực đã hủy hoặc đã bắt đầu.";
  const week = weekId(shift.date);
  if (dutySignupClosed(club, week)) return "Lịch tuần đã công bố và đã đóng đăng ký.";
  if (!isDutySignupDraft(club, schedule, shift)) return "Kíp này đã đóng đăng ký.";
  return dutyShiftSignupWindowError(club, shift, now.getTime());
}

export function canRegisterForDuty(club: Club, schedule: Schedule, shift: Shift, now = new Date()) {
  return isDutySignupDraft(club, schedule, shift) && !dutySignupError(club, schedule, shift, now);
}

export function canSwapDutyAssignment(shift: Shift, assignment: Assignment, now = new Date()) {
  return !shift.cancelled && isUpcomingShift(shift, now) &&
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
  if (!entry || !assignment || !member || isDutyDateBlocked(club, entry.shift.date) ||
      !canSwapDutyAssignment(entry.shift, assignment, now)) return;
  return { ...entry, assignment, member, published: isShiftPublished(entry.schedule, entry.shift) };
}

export const dutySwapPending = (request: DutySwapRequest) => request.status === "pending" || request.status === "awaitingAdmin";

function matchingSwapEntries(club: Club, request: DutySwapRequest, now: Date) {
  const from = currentSwapEntry(club, request.fromShiftId, request.fromMemberId, now);
  const to = request.toShiftId ? currentSwapEntry(club, request.toShiftId, request.toMemberId, now) : undefined;
  if (!from || from.published !== !!request.published ||
      ((request.toShiftId || from.published) && (!to || to.published !== from.published))) return;
  return { from, to };
}

function swapPlacementError(club: Club, from: { shift: Shift; member: Member }, recipient: Member, otherShift?: Shift) {
  if (!canAssignDutyMember(recipient, from.shift.date) || (otherShift && !canAssignDutyMember(from.member, otherShift.date))) {
    return "Một trong hai thành viên chưa thể trực vào ngày đổi.";
  }
  return dutyPlacementError(club, recipient.id, from.shift, otherShift?.id) ??
    (otherShift && dutyPlacementError(club, from.member.id, otherShift, from.shift.id));
}

export function dutySwapCandidates(club: Club, memberId: string, fromShiftId: string, now = new Date()): DutySwapCandidate[] | undefined {
  const from = currentSwapEntry(club, fromShiftId, memberId, now);
  if (!from) return;
  const available = from.published ? undefined : createDutyAvailability(club);
  const candidates = new Map<string, { member: Member; choice: DutySwapCandidate }>();
  for (const member of club.members) {
    if (!member.userId || member.id === memberId || !canAssignDutyMember(member, from.shift.date) ||
        (available && !available(member, from.shift.date, from.shift.period, from.shift).available)) continue;
    candidates.set(member.id, { member, choice: {
      memberId: member.id, canCover: !from.published && !swapPlacementError(club, from, member), shifts: [],
    } });
  }
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      if (shift.id === fromShiftId || isDutyDateBlocked(club, shift.date) ||
          isShiftPublished(schedule, shift) !== from.published) continue;
      for (const assignment of shift.assignments) {
        const candidate = candidates.get(assignment.memberId);
        if (!candidate || !canSwapDutyAssignment(shift, assignment, now) ||
            swapPlacementError(club, from, candidate.member, shift)) continue;
        const { id, date, period, slot, startTime, endTime } = shift;
        candidate.choice.shifts.push({ id, date, period, slot, startTime, endTime });
      }
    }
  }
  return [...candidates.values()].filter(({ choice }) => choice.canCover || choice.shifts.length)
    .sort((a, b) => a.member.name.localeCompare(b.member.name, "vi")).map(({ choice }) => {
      choice.shifts.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      return choice;
    });
}

export function settleDutySwapRequests(club: Club, at = Date.now()) {
  if (!club.dutySwapRequests?.length) return false;
  const now = new Date(at);
  let changed = false;
  for (const request of club.dutySwapRequests) {
    if (!dutySwapPending(request)) continue;
    const entries = matchingSwapEntries(club, request, now);
    const to = entries?.to;
    const recipient = to?.member ?? club.members.find(member => member.id === request.toMemberId);
    if (!entries || !recipient?.userId || swapPlacementError(club, entries.from, recipient, to?.shift)) {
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
  const decision = data.decision;
  const reviewing = action === "resolveDutySwap" && (decision === "approved" || decision === "rejected");
  requireDuty(actor?.active && (reviewing ? isDesignatedAdministrator(club, actor) : isRosterMember(actor)),
    reviewing ? "Chỉ BĐH được duyệt yêu cầu đổi kíp." : "Đăng ký và đổi kíp dành cho tài khoản thành viên đang hoạt động.");
  const now = new Date(at);

  if (action === "claimDutyShift" || action === "releaseDutyShift" || action === "saveDutySignup") {
    saveDutySignup(club, actor, action === "saveDutySignup" ? data.choices : [{ shiftId: data.shiftId, book: action === "claimDutyShift" }], now, note);
    return true;
  }

  if (action === "requestDutySwap") {
    const { fromShiftId, toShiftId, toMemberId } = data;
    requireDuty(typeof fromShiftId === "string" && typeof toMemberId === "string" && toMemberId !== actor.id &&
      (toShiftId === undefined || (typeof toShiftId === "string" && toShiftId.length > 0 && toShiftId !== fromShiftId)),
    "Chọn người nhận và kíp trực hợp lệ.");
    const from = currentSwapEntry(club, fromShiftId, actor.id, now);
    const to = toShiftId ? currentSwapEntry(club, toShiftId, toMemberId, now) : undefined;
    requireDuty(from && (!toShiftId || to), "Chỉ đổi kíp chưa bắt đầu và đúng người phụ trách.");
    requireDuty(!from.published || to, "Chọn kíp trực đã công bố của người nhận để đổi.");
    requireDuty(!to || to.published === from.published, "Chỉ đổi hai kíp cùng ở bản nháp hoặc cùng đã công bố.");
    const requests = club.dutySwapRequests ?? [];
    const previous = requests.find(request => request.fromShiftId === fromShiftId && request.fromMemberId === actor.id && dutySwapPending(request));
    if (previous && previous.toShiftId === toShiftId && previous.toMemberId === toMemberId) return true;
    requireDuty(!previous, "Kíp của bạn đã có yêu cầu chờ phản hồi.");
    validateSwapPlacement(club, from, toMemberId, to?.shift);

    (club.dutySwapRequests ??= []).unshift({ id: uid(), fromShiftId, toShiftId, fromMemberId: actor.id,
      toMemberId, status: "pending", ...(from.published ? { published: true } : {}), createdAt: at });
    const sourceLabel = `${dutyShiftLabel(from.shift).toLowerCase()} ngày ${dateLabel(from.shift.date, true)}`;
    const target = to?.shift ?? from.shift;
    appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: toMemberId,
      title: to ? "Yêu cầu đổi kíp trực" : "Yêu cầu trực thay",
      body: to ? `${actor.name} muốn đổi ${sourceLabel} với kíp của bạn.` : `${actor.name} nhờ bạn trực thay ${sourceLabel}.`,
      target: { area: "duty", week: weekId(target.date), shiftId: target.id } }], at);
    return true;
  }

  const request = club.dutySwapRequests?.find(item => item.id === data.id);
  requireDuty(request && (reviewing ? request.published : decision === "withdrawn" ? request.fromMemberId === actor.id
    : (decision === "accepted" || decision === "declined") && request.toMemberId === actor.id),
  "Bạn không có quyền xử lý yêu cầu đổi kíp này.");
  const status = (decision === "approved" ? "accepted" : decision) as "accepted" | "declined" | "rejected" | "withdrawn";
  if (request.status === status || (request.status === "awaitingAdmin" && decision === "accepted")) return true;
  requireDuty(dutySwapPending(request), request.status === "expired"
    ? "Yêu cầu đã hết hiệu lực vì lịch đã thay đổi hoặc kíp đã bắt đầu."
    : "Yêu cầu đổi kíp đã kết thúc. Tải lại lịch để xem thay đổi.");
  if (reviewing) requireDuty(request.status === "awaitingAdmin", "Người nhận cần đồng ý trước khi BĐH duyệt.");

  if (status === "accepted") {
    const entries = matchingSwapEntries(club, request, now);
    requireDuty(entries, "Chỉ đồng ý khi các kíp chưa bắt đầu, cùng trạng thái công bố và đúng người phụ trách.");
    const { from, to } = entries;
    validateSwapPlacement(club, from, request.toMemberId, to?.shift);
    if (request.published && !reviewing) {
      request.status = "awaitingAdmin";
      const target = { area: "duty" as const, week: weekId(from.shift.date), shiftId: from.shift.id, swapRequestId: request.id };
      const reviewers = club.members.filter(member => member.active && isDesignatedAdministrator(club, member));
      appendActivityNotices(club, actor.id, [
        { kind: "activity", memberId: from.member.id, title: "Người nhận đã đồng ý đổi kíp",
          body: `${actor.name} đã đồng ý. Yêu cầu đang chờ BĐH duyệt.`, target },
        ...reviewers.map(member => ({ kind: "activity" as const, memberId: member.id, title: "Yêu cầu đổi kíp chờ duyệt",
          body: `${from.member.name} và ${actor.name} đã đồng ý đổi kíp trực.`, target })),
      ], at);
      return true;
    }
    replaceDutyAssignment(from, request.toMemberId);
    if (to) replaceDutyAssignment(to, from.member.id);
    note(to ? `${reviewing ? "Duyệt đổi" : "Đổi"} kíp trực của ${from.member.name} và ${to.member.name}`
      : `${actor.name} nhận trực thay kíp ${from.shift.id} của ${from.member.name}`);
  }
  request.status = status;
  request.resolvedAt = at;
  if (reviewing) {
    const approved = decision === "approved";
    if (!approved) note("Từ chối yêu cầu đổi kíp trực");
    const targets = [
      { memberId: request.fromMemberId, shift: dutyEntry(club, approved ? request.toShiftId : request.fromShiftId)?.shift },
      { memberId: request.toMemberId, shift: dutyEntry(club, approved ? request.fromShiftId : request.toShiftId)?.shift },
    ];
    appendActivityNotices(club, actor.id, targets.flatMap(({ memberId, shift }) => shift ? [{
      kind: "activity" as const, memberId, title: approved ? "Đã đổi kíp trực" : "Yêu cầu đổi kíp bị từ chối",
      body: approved ? "BĐH đã duyệt yêu cầu và lịch trực đã được cập nhật." : "BĐH đã từ chối yêu cầu đổi kíp.",
      target: { area: "duty" as const, week: weekId(shift.date), shiftId: shift.id },
    }] : []), at);
  } else if (status !== "withdrawn") {
    const accepted = status === "accepted";
    const exchange = !!request.toShiftId;
    const shift = dutyEntry(club, accepted && exchange ? request.toShiftId : request.fromShiftId)?.shift;
    const type = exchange ? "đổi kíp" : "trực thay";
    if (shift) appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: request.fromMemberId,
      title: accepted ? (exchange ? "Đã đổi kíp trực" : "Đã nhận trực thay") : `Yêu cầu ${type} bị từ chối`,
      body: `${actor.name} đã ${accepted ? "đồng ý" : "từ chối"} yêu cầu ${type} của bạn.`,
      target: { area: "duty", week: weekId(shift.date), shiftId: shift.id } }], at);
  }
  settleDutySwapRequests(club, at);
  return true;
}

function validateSwapPlacement(club: Club, from: { shift: Shift; member: Member; published: boolean }, toMemberId: string, otherShift?: Shift) {
  const recipient = club.members.find(member => member.id === toMemberId);
  requireDuty(recipient?.userId, "Thành viên nhận kíp cần có tài khoản để phản hồi.");
  const error = swapPlacementError(club, from, recipient, otherShift);
  requireDuty(!error, error ?? "");
  requireDuty(from.published || createDutyAvailability(club)(recipient, from.shift.date, from.shift.period, from.shift).available,
    "Thành viên không rảnh trong giờ của kíp này.");
}

function replaceDutyAssignment({ shift, assignment, published }: { shift: Shift; assignment: Assignment; published: boolean }, memberId: string) {
  shift.assignments = shift.assignments.map(a => a === assignment
    ? { memberId, originalId: a.originalId ?? a.memberId, result: "unverified", manual: true, selfRegistered: published ? undefined : true }
    : a);
}
