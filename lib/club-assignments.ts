import { addDays, dateLabel, isRosterMember, type Club, type Member } from "./club";
import { isFormClosed } from "./form-schedule";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import { formatScore } from "./score-format";
import { parseVietnamDateTime, validIsoDate } from "./vietnam-date-time";
import { appendActivityNotices } from "./workspace-notifications";

export const assignmentLimits = { title: 100, instructions: 3000, text: 5000, link: 2000, fileBytes: 8 * 1024 ** 2, feedback: 1000, maxPoints: 10000 };
export const defaultAssignmentPoints = 100;

export type AssignmentSubmission = { id: string; operationId: string; memberId: string; submittedAt: number; hasFile?: true };
export type AssignmentGrade = { points: number; feedback: string; returnedAt: number; version: number };
type StoredGrade = AssignmentGrade & { memberId: string; returnedBy?: string };
export type AssignmentReceipt = Pick<AssignmentSubmission, "memberId" | "submittedAt"> & {
  late: boolean;
  grade?: AssignmentGrade;
};
export type AssignmentAnswer = { text: string; link: string; file?: { name: string; type: string; bytes: number } };

export type ClubAssignment = {
  id: string;
  title: string;
  instructions: string;
  dueOn?: string;
  dueAt?: number;
  closesAt?: number;
  maxPoints?: number;
  formId?: string;
  createdAt: number;
  assignedBy?: string;
  recipients: string[];
  submissions: AssignmentSubmission[];
  grades?: StoredGrade[];
};

export type ClubAssignmentView = Omit<ClubAssignment, "recipients" | "submissions" | "grades" | "maxPoints"> & {
  maxPoints: number;
  pastDue: boolean;
  closed: boolean;
  submitted?: AssignmentReceipt;
  recipients?: string[];
  submissions?: AssignmentReceipt[];
};

export const canReceiveAssignment = (member: Member) => isRosterMember(member) && member.active && !!member.userId;

function requireAssignment(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new AuthError(message, status);
}

function boundedText(input: unknown, limit: number, label: string) {
  const value = typeof input === "string" ? input.trim() : "";
  requireAssignment(value.length <= limit, label + " dài quá " + limit + " ký tự.");
  return value;
}

function pointsValue(input: unknown, min: number, max: number, error: string) {
  requireAssignment(typeof input === "number" && Number.isFinite(input) && input >= min && input <= max, error);
  const cents = Math.round(input * 100);
  requireAssignment(Math.abs(input * 100 - cents) < 1e-8, "Điểm có tối đa hai chữ số thập phân.");
  return cents / 100;
}

export function assignmentDeadline(work: Pick<ClubAssignment, "dueOn" | "dueAt">) {
  return work.dueAt ?? (work.dueOn ? Date.parse(addDays(work.dueOn, 1) + "T00:00:00+07:00") : undefined);
}
export function assignmentClosingTime(work: Pick<ClubAssignment, "dueOn" | "dueAt" | "closesAt">) {
  return work.closesAt ?? assignmentDeadline(work);
}
export function linkedAssignment(club: Club, formId: string) {
  return club.clubAssignments?.find(work => work.formId === formId);
}
function submissionReceipts(club: Club, work: ClubAssignment) {
  if (!work.formId) return work.submissions;
  const form = club.forms?.find(item => item.id === work.formId);
  return (form?.responses ?? []).filter(response => work.recipients.includes(response.memberId));
}

export function assignClubWork(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được giao bài.", 403);
  const { id, recipients: requested } = data;
  requireAssignment(isNoticeId(id), "Mã bài tập không hợp lệ.");
  const title = boundedText(data.title, assignmentLimits.title, "Tiêu đề");
  const instructions = boundedText(data.instructions, assignmentLimits.instructions, "Hướng dẫn");
  const dueOn = boundedText(data.dueOn, 10, "Hạn nộp") || undefined;
  const dueAt = parseVietnamDateTime(data.dueAt);
  const closesAt = parseVietnamDateTime(data.closesAt);
  const maxPoints = pointsValue(data.maxPoints ?? defaultAssignmentPoints, 0.01, assignmentLimits.maxPoints,
    "Điểm tối đa phải lớn hơn 0 và không vượt quá " + assignmentLimits.maxPoints + ".");
  const formId = data.formId === "" || data.formId === undefined || data.formId === null ? undefined : data.formId;
  requireAssignment(formId === undefined || isNoticeId(formId), "Chọn Form hợp lệ.");
  requireAssignment(title, "Nhập tiêu đề bài tập.");
  requireAssignment((dueAt === undefined || Number.isFinite(dueAt)) && (closesAt === undefined || Number.isFinite(closesAt)),
    "Chọn ngày và giờ hợp lệ.");
  requireAssignment(!dueOn || (dueAt === undefined && validIsoDate(dueOn)), "Hạn nộp không hợp lệ.");
  requireAssignment(Array.isArray(requested) && requested.length > 0 &&
    requested.every(item => typeof item === "string"), "Chọn ít nhất một thành viên để giao bài.");
  const recipients = [...new Set<string>(requested)].sort();
  const existing = club.clubAssignments?.find(item => item.id === id);
  if (existing) {
    requireAssignment(existing.assignedBy === actor.id && existing.title === title && existing.instructions === instructions &&
      existing.dueOn === dueOn && existing.dueAt === dueAt && existing.closesAt === closesAt && existing.formId === formId &&
      (existing.maxPoints ?? defaultAssignmentPoints) === maxPoints && recipients.length === existing.recipients.length &&
      recipients.every((recipient, index) => recipient === existing.recipients[index]),
    "Mã bài tập đã được dùng.", 409);
    return;
  }
  const deadline = assignmentDeadline({ dueOn, dueAt });
  const closing = closesAt ?? deadline;
  requireAssignment((deadline === undefined || deadline > at) && (closing === undefined || closing > at),
    "Chọn hạn nộp và giờ đóng từ hôm nay trở đi.");
  requireAssignment(deadline === undefined || closing === undefined || closing >= deadline, "Giờ đóng bài phải từ hạn nộp trở đi.");
  const eligible = new Set(club.members.filter(canReceiveAssignment).map(member => member.id));
  requireAssignment(recipients.every(recipient => eligible.has(recipient)), "Có người nhận không còn hoạt động hoặc chưa có tài khoản.");
  if (formId) {
    const form = club.forms?.find(item => item.id === formId);
    requireAssignment(form && recipients.every(recipient => form.recipients.includes(recipient)),
      "Gửi Form cho tất cả người nhận bài tập trước khi liên kết.");
    requireAssignment(!linkedAssignment(club, formId), "Form này đã được gắn với một bài tập.", 409);
    const completed = new Set(form.responses.map(response => response.memberId));
    if (recipients.some(recipient => !completed.has(recipient))) {
      requireAssignment(!isFormClosed(club, form, at), "Mở Form để người chưa nộp có thể làm bài.");
      requireAssignment(closing === undefined || form.opensAt === undefined || form.opensAt < closing,
        "Giờ mở Form phải trước giờ đóng bài tập.");
    }
  }
  (club.clubAssignments ??= []).push({
    id, title, instructions, dueOn, dueAt, closesAt, maxPoints, formId, createdAt: at, assignedBy: actor.id, recipients, submissions: [],
  });
  appendActivityNotices(club, actor.id, recipients.map(memberId => ({
    kind: "activity", memberId, title: "Bài tập mới · " + title,
    body: dueOn ? "Hạn nộp " + dateLabel(dueOn, true) : "Bạn có bài tập mới được giao",
    target: { area: "assignment", assignmentId: id },
  })), at);
}

export function returnAssignmentGrade(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được chấm bài.", 403);
  const work = club.clubAssignments?.find(record => record.id === data.id);
  requireAssignment(work && typeof data.memberId === "string" && work.recipients.includes(data.memberId), "Không tìm thấy bài tập hoặc người nhận.", 404);
  const memberId = data.memberId;
  requireAssignment(submissionReceipts(club, work).some(submission => submission.memberId === memberId),
    "Thành viên chưa nộp bài.", 409);
  const maxPoints = work.maxPoints ?? defaultAssignmentPoints;
  const points = pointsValue(data.points, 0, maxPoints, "Nhập điểm từ 0 đến " + formatScore(maxPoints) + ".");
  const feedback = boundedText(data.feedback, assignmentLimits.feedback, "Nhận xét");
  const grades = work.grades ??= [];
  const previous = grades.find(grade => grade.memberId === memberId);
  if (previous?.points === points && previous.feedback === feedback) return;
  requireAssignment(data.version === (previous?.version ?? 0), "Điểm bài này vừa được cập nhật. Tải lại trước khi trả bài.", 409);
  const grade: StoredGrade = { memberId, points, feedback, returnedAt: at, returnedBy: actor.id, version: (previous?.version ?? 0) + 1 };
  if (previous) Object.assign(previous, grade);
  else grades.push(grade);
  appendActivityNotices(club, actor.id, [{
    kind: "activity", memberId, title: "Đã trả bài · " + work.title,
    body: formatScore(points) + "/" + formatScore(maxPoints) + " điểm",
    target: { area: "assignment", assignmentId: work.id },
  }], at);
}

export function assignmentAnswer(data: { text: unknown; link: unknown }, file?: AssignmentAnswer["file"]): AssignmentAnswer {
  const text = boundedText(data.text, assignmentLimits.text, "Bài làm");
  const link = boundedText(data.link, assignmentLimits.link, "Link bài làm");
  if (link) {
    const url = URL.parse(link);
    requireAssignment(url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password,
      "Dán link bài làm bắt đầu bằng https:// hoặc http://.");
  }
  requireAssignment(text || link || file, "Nhập bài làm, dán link hoặc chọn tệp để nộp.");
  return { text, link, ...(file ? { file } : {}) };
}

export function assignmentForSubmission(club: Club, actor: Member | undefined, id: string, operationId: string, at = Date.now()) {
  const work = club.clubAssignments?.find(record => record.id === id);
  requireAssignment(actor && canReceiveAssignment(actor) && work && work.recipients.includes(actor.id),
    "Bạn không được giao bài tập này.", 404);
  requireAssignment(!work.formId, "Mở Form trong bài tập để nộp.", 409);
  const previous = work.submissions.find(record => record.memberId === actor.id);
  if (previous) {
    requireAssignment(previous.operationId === operationId, "Bạn đã nộp bài tập này.", 409);
  } else {
    const cutoff = assignmentClosingTime(work);
    requireAssignment(cutoff === undefined || at < cutoff, "Bài tập đã hết hạn nộp.", 409);
  }
  return { work, previous };
}

export function recordAssignmentSubmission(club: Club, actor: Member | undefined, assignmentId: string, submission: AssignmentSubmission) {
  requireAssignment(actor?.id === submission.memberId, "Bạn không được giao bài tập này.", 404);
  const { work, previous } = assignmentForSubmission(club, actor, assignmentId, submission.operationId, submission.submittedAt);
  if (previous) return previous;
  work.submissions.push(submission);
  return submission;
}

export function getAssignmentSubmission(club: Club, viewer: Member, assignmentId: string, memberId: string) {
  if (!viewer.active || (viewer.role !== "admin" && (viewer.id !== memberId || !canReceiveAssignment(viewer)))) return;
  const work = club.clubAssignments?.find(record => record.id === assignmentId && record.recipients.includes(memberId));
  return work?.submissions.find(record => record.memberId === memberId);
}

export const assignmentAnswerKey = (id: string) => "assignments/" + id + "/answer.json";
export const assignmentFileKey = (id: string) => "assignments/" + id + "/file";
export function assignmentObjectKeys(record: AssignmentSubmission) {
  return [assignmentAnswerKey(record.id), ...(record.hasFile ? [assignmentFileKey(record.id)] : [])];
}

export function clubAssignmentsFor(club: Club, viewer: Member, at = Date.now()): ClubAssignmentView[] {
  if (!viewer.active || (viewer.role !== "admin" && !canReceiveAssignment(viewer))) return [];
  const admin = viewer.role === "admin";
  return (club.clubAssignments ?? []).filter(work => admin || work.recipients.includes(viewer.id)).map(item => {
    const { recipients, submissions: _uploads, grades, ...work } = item;
    const due = assignmentDeadline(work);
    const cutoff = assignmentClosingTime(work);
    const form = item.formId ? club.forms?.find(record => record.id === item.formId) : undefined;
    const submissions = submissionReceipts(club, item).filter(record => admin || record.memberId === viewer.id);
    const receipts = submissions.map(({ memberId, submittedAt }): AssignmentReceipt => {
      const grade = grades?.find(item => item.memberId === memberId);
      return { memberId, submittedAt, late: due !== undefined && submittedAt >= due,
        ...(grade ? { grade: { points: grade.points, feedback: grade.feedback, returnedAt: grade.returnedAt, version: grade.version } } : {}) };
    });
    return {
      ...work, maxPoints: work.maxPoints ?? defaultAssignmentPoints,
      pastDue: due !== undefined && at >= due,
      closed: (cutoff !== undefined && at >= cutoff) || (form !== undefined && isFormClosed(club, form, at)),
      ...(admin ? { recipients, submissions: receipts } : receipts[0] ? { submitted: receipts[0] } : {}),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
