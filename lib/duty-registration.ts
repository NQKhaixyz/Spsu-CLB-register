import { canAssignDutyMember, dateLabel, isDutyDateBlocked, isDutyReportShift, isRosterMember, isShiftPublished, isUpcomingShift, shiftCapacity, uid, weekId,
  type Assignment, type Club, type Member, type Schedule, type Shift } from "./club";
import { isDesignatedAdministrator } from "./access";
import { createDutyAvailability } from "./availability";
import { canPreviewDutySignupWeek, dutySignupClosed, dutySignupPreviewSlots, isDutySignupDraft, prepareDutySignupWeek } from "./duty-scheduling";
import { dutyShiftLabel, dutyShiftsOverlap } from "./duty-slots";
import { appendActivityNotices } from "./workspace-notifications";

export type DutySwapRequest = {
  id: string;
  fromShiftId: string;
  // Retained for the history of requests made before one-way transfers.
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
export type DutySwapCandidate = { memberId: string; unavailableReason?: string };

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
  const previewByWeek = new Map<string, Shift[]>();
  function previewShift(id: string) {
    const date = /^(\d{4}-\d{2}-\d{2})-ca[1-4]$/.exec(id)?.[1];
    if (!date || !Number.isFinite(Date.parse(date))) return;
    const week = weekId(date);
    if (!canPreviewDutySignupWeek(week, now)) return;
    const slots = previewByWeek.get(week) ?? dutySignupPreviewSlots(club, week, now);
    previewByWeek.set(week, slots);
    return slots.find(shift => shift.id === id);
  }
  const targets = choices.map((choice: DutySignupChoice) => {
    requireDuty(choice && typeof choice.book === "boolean" && typeof choice.shiftId === "string" && !seen.has(choice.shiftId),
      "Danh sách kíp đăng ký không hợp lệ.");
    const entry = dutyEntry(club, choice.shiftId);
    const shift = entry?.shift ?? (choice.book ? previewShift(choice.shiftId) : undefined);
    requireDuty(shift, "Kíp trực không còn mở đăng ký. Tải lại lịch trực để thử lại.");
    seen.add(choice.shiftId);
    const error = entry && dutySignupError(club, entry.schedule, shift, now);
    requireDuty(!error, error ?? "");
    return { shift, book: choice.book, assignments: [...shift.assignments], preview: !entry };
  });
  const changes = new Map(targets.map(target => [target.shift.id, target]));
  const planned = { schedules: club.schedules.map(schedule => ({ ...schedule, shifts: schedule.shifts.map(shift => {
    const target = changes.get(shift.id);
    return target ? { ...shift, assignments: target.assignments } : shift;
  }) })) };
  for (const { shift, assignments, preview } of targets) {
    if (!preview) continue;
    const month = shift.date.slice(0, 7);
    let schedule = planned.schedules.find(item => item.month === month);
    if (!schedule) {
      schedule = { month, published: false, shifts: [] };
      planned.schedules.push(schedule);
    }
    schedule.shifts.push({ ...shift, assignments });
  }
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
  const newWeeks = new Set(targets.filter(target => target.preview).map(({ shift }) => weekId(shift.date)));
  for (const week of newWeeks) prepareDutySignupWeek(club, week, now);
  for (const { shift, assignments, preview } of targets) {
    const saved = preview ? dutyEntry(club, shift.id)?.shift : shift;
    requireDuty(saved, "Kíp trực đã thay đổi. Tải lại lịch trực để thử lại.");
    saved.assignments = assignments;
  }
  notes.forEach(note);
}

function currentSwapEntry(club: Club, shiftId: string, memberId: string, now: Date) {
  const entry = dutyEntry(club, shiftId);
  const assignment = entry?.shift.assignments.find(a => a.memberId === memberId);
  const member = club.members.find(m => m.id === memberId && m.active && isRosterMember(m));
  if (!entry || !assignment || !member || isDutyDateBlocked(club, entry.shift.date) ||
      !canSwapDutyAssignment(entry.shift, assignment, now)) return;
  return { shift: entry.shift, assignment, member, published: isShiftPublished(entry.schedule, entry.shift) };
}

export const dutySwapPending = (request: DutySwapRequest) => request.status === "pending" || request.status === "awaitingAdmin";

function matchingSwapEntry(club: Club, request: DutySwapRequest, now: Date) {
  if (request.toShiftId) return;
  const from = currentSwapEntry(club, request.fromShiftId, request.fromMemberId, now);
  if (from && from.published === !!request.published) return from;
}

const recipientNeedsAccount = "Chưa có tài khoản để phản hồi.";

function swapAvailabilityError(club: Club, shift: Shift, recipient: Member,
  availableFor: ReturnType<typeof createDutyAvailability>) {
  if (!canAssignDutyMember(recipient, shift.date)) return "Thành viên chưa thể trực vào ngày này.";
  const availability = availableFor(recipient, shift.date, shift.period, shift);
  if (!availability.available || availability.lateMinutes > 0) return "Thành viên không rảnh suốt kíp này.";
  return dutyPlacementError(club, recipient.id, shift);
}

function swapRecipientError(club: Club, shift: Shift, recipient: Member | undefined,
  availableFor = createDutyAvailability(club)) {
  return recipient?.userId ? swapAvailabilityError(club, shift, recipient, availableFor) : recipientNeedsAccount;
}

export function dutySwapCandidates(club: Club, memberId: string, fromShiftId: string, now = new Date()): DutySwapCandidate[] | undefined {
  const from = currentSwapEntry(club, fromShiftId, memberId, now);
  if (!from) return;
  const availableFor = createDutyAvailability(club);
  return club.members.filter(member => member.id !== memberId && !swapAvailabilityError(club, from.shift, member, availableFor))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"))
    .map(member => ({ memberId: member.id, unavailableReason: member.userId ? undefined : recipientNeedsAccount }));
}

export function settleDutySwapRequests(club: Club, at = Date.now()) {
  const pending = club.dutySwapRequests?.filter(dutySwapPending);
  if (!pending?.length) return false;
  const now = new Date(at);
  const availableFor = createDutyAvailability(club);
  let changed = false;
  for (const request of pending) {
    const from = matchingSwapEntry(club, request, now);
    const recipient = club.members.find(member => member.id === request.toMemberId);
    if (!from || swapRecipientError(club, from.shift, recipient, availableFor)) {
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
    reviewing ? "Chỉ BĐH được duyệt yêu cầu đổi người trực." : "Thao tác dành cho tài khoản thành viên đang hoạt động.");
  const now = new Date(at);

  if (action === "claimDutyShift" || action === "releaseDutyShift" || action === "saveDutySignup") {
    saveDutySignup(club, actor, action === "saveDutySignup" ? data.choices : [{ shiftId: data.shiftId, book: action === "claimDutyShift" }], now, note);
    return true;
  }

  if (action === "requestDutySwap") {
    requireDuty(data.toShiftId === undefined, "Tải lại trang để gửi yêu cầu đổi người trực cho kíp của bạn.");
    const { fromShiftId, toMemberId } = data;
    requireDuty(typeof fromShiftId === "string" && typeof toMemberId === "string" && toMemberId !== actor.id,
      "Chọn người nhận và kíp trực hợp lệ.");
    const from = currentSwapEntry(club, fromShiftId, actor.id, now);
    requireDuty(from, "Chỉ đổi người trực cho kíp của bạn khi kíp chưa bắt đầu.");
    settleDutySwapRequests(club, at);
    const previous = club.dutySwapRequests?.find(request =>
      request.fromShiftId === fromShiftId && request.fromMemberId === actor.id && dutySwapPending(request));
    if (previous?.toMemberId === toMemberId) return true;
    requireDuty(!previous, "Kíp của bạn đã có yêu cầu chờ phản hồi.");
    const error = swapRecipientError(club, from.shift, club.members.find(member => member.id === toMemberId));
    requireDuty(!error, error ?? "");

    (club.dutySwapRequests ??= []).unshift({ id: uid(), fromShiftId, fromMemberId: actor.id,
      toMemberId, status: "pending", ...(from.published ? { published: true } : {}), createdAt: at });
    const sourceLabel = `${dutyShiftLabel(from.shift).toLowerCase()} ngày ${dateLabel(from.shift.date, true)}`;
    appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: toMemberId,
      title: "Yêu cầu trực thay",
      body: `${actor.name} nhờ bạn trực thay ${sourceLabel}.`,
      target: { area: "duty", week: weekId(from.shift.date), shiftId: from.shift.id } }], at);
    return true;
  }

  const request = club.dutySwapRequests?.find(item => item.id === data.id);
  requireDuty(request && (reviewing ? request.published : decision === "withdrawn" ? request.fromMemberId === actor.id
    : (decision === "accepted" || decision === "declined") && request.toMemberId === actor.id),
  "Bạn không có quyền xử lý yêu cầu này.");
  requireDuty(!request.toShiftId, "Yêu cầu đổi hai kíp đã hết hiệu lực. Gửi yêu cầu đổi người trực mới.");
  const status = (decision === "approved" ? "accepted" : decision) as "accepted" | "declined" | "rejected" | "withdrawn";
  if (request.status === status || (request.status === "awaitingAdmin" && decision === "accepted")) return true;
  requireDuty(dutySwapPending(request), request.status === "expired"
    ? "Yêu cầu đã hết hiệu lực vì lịch đã thay đổi hoặc kíp đã bắt đầu."
    : "Yêu cầu đã kết thúc. Tải lại lịch để xem thay đổi.");
  if (reviewing) requireDuty(request.status === "awaitingAdmin", "Người nhận cần đồng ý trước khi BĐH duyệt.");

  if (status === "accepted") {
    const from = matchingSwapEntry(club, request, now);
    requireDuty(from, "Chỉ đổi người khi kíp chưa bắt đầu và phân công gốc vẫn còn hiệu lực.");
    const recipient = club.members.find(member => member.id === request.toMemberId);
    const error = swapRecipientError(club, from.shift, recipient);
    requireDuty(recipient && !error, error ?? "");
    if (request.published && !reviewing) {
      request.status = "awaitingAdmin";
      const target = { area: "duty" as const, week: weekId(from.shift.date), shiftId: from.shift.id, swapRequestId: request.id };
      const reviewers = club.members.filter(member => member.active && isDesignatedAdministrator(club, member));
      appendActivityNotices(club, actor.id, [
        { kind: "activity", memberId: from.member.id, title: "Người nhận đã đồng ý trực thay",
          body: `${actor.name} đã đồng ý. Yêu cầu đang chờ BĐH duyệt.`, target },
        ...reviewers.map(member => ({ kind: "activity" as const, memberId: member.id, title: "Yêu cầu đổi người trực chờ duyệt",
          body: `${recipient.name} đã đồng ý trực thay cho ${from.member.name}.`, target })),
      ], at);
      return true;
    }
    replaceDutyAssignment(from, request.toMemberId);
    note(`${reviewing ? "Duyệt chuyển" : "Chuyển"} kíp ${from.shift.id} từ ${from.member.name} cho ${recipient.name}`);
  }
  request.status = status;
  request.resolvedAt = at;
  if (status === "rejected") note("Từ chối yêu cầu đổi người trực");
  const shift = dutyEntry(club, request.fromShiftId)?.shift;
  if (status !== "withdrawn" && shift) {
    const accepted = status === "accepted";
    const target = { area: "duty" as const, week: weekId(shift.date), shiftId: shift.id };
    const recipients = reviewing ? [request.fromMemberId, request.toMemberId] : [request.fromMemberId];
    appendActivityNotices(club, actor.id, recipients.map(memberId => ({
      kind: "activity" as const, memberId, title: accepted ? "Đã đổi người trực" : "Yêu cầu trực thay bị từ chối",
      body: reviewing ? (accepted ? "BĐH đã duyệt và cập nhật người trực." : "BĐH đã từ chối yêu cầu trực thay.")
        : `${actor.name} đã ${accepted ? "đồng ý" : "từ chối"} yêu cầu trực thay của bạn.`,
      target,
    })), at);
  }
  settleDutySwapRequests(club, at);
  return true;
}

function replaceDutyAssignment({ shift, assignment, published }: { shift: Shift; assignment: Assignment; published: boolean }, memberId: string) {
  shift.assignments = shift.assignments.map(a => a === assignment
    ? { memberId, originalId: a.originalId ?? a.memberId, result: "unverified", manual: true, selfRegistered: published ? undefined : true }
    : a);
}
