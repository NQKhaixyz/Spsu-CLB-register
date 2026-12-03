import { dateLabel, isRosterMember, today, type Club, type Member } from "./club";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import { appendActivityNotices } from "./workspace-notifications";

export const assignmentLimits = { title: 100, instructions: 3000, text: 5000, link: 2000, fileBytes: 8 * 1024 ** 2 };

export type AssignmentSubmission = { id: string; operationId: string; memberId: string; submittedAt: number; hasFile?: true };
type SubmissionReceipt = Pick<AssignmentSubmission, "memberId" | "submittedAt">;
export type AssignmentAnswer = { text: string; link: string; file?: { name: string; type: string; bytes: number } };

export type ClubAssignment = {
  id: string;
  title: string;
  instructions: string;
  dueOn?: string;
  createdAt: number;
  assignedBy?: string;
  recipients: string[];
  submissions: AssignmentSubmission[];
};

export type ClubAssignmentView = Omit<ClubAssignment, "recipients" | "submissions"> & {
  pastDue: boolean;
  submitted?: SubmissionReceipt;
  recipients?: string[];
  submissions?: SubmissionReceipt[];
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

function validDeadline(date: string, at: number) {
  const day = Date.parse(date + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(day) &&
    new Date(day).toISOString().slice(0, 10) === date && date >= today(new Date(at));
}

export function assignClubWork(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được giao bài.", 403);
  const { id, recipients: requested } = data;
  requireAssignment(isNoticeId(id), "Mã bài tập không hợp lệ.");
  const title = boundedText(data.title, assignmentLimits.title, "Tiêu đề");
  const instructions = boundedText(data.instructions, assignmentLimits.instructions, "Nội dung bài tập");
  const dueOn = boundedText(data.dueOn, 10, "Hạn nộp") || undefined;
  requireAssignment(title && instructions, "Nhập tiêu đề và nội dung bài tập.");
  requireAssignment(Array.isArray(requested) && requested.length > 0 &&
    requested.every(item => typeof item === "string"), "Chọn ít nhất một thành viên để giao bài.");
  const recipients = [...new Set<string>(requested)].sort();
  const existing = club.clubAssignments?.find(item => item.id === id);
  if (existing) {
    requireAssignment(existing.assignedBy === actor.id && existing.title === title && existing.instructions === instructions &&
      existing.dueOn === dueOn && recipients.length === existing.recipients.length &&
      recipients.every((recipient, index) => recipient === existing.recipients[index]),
    "Mã bài tập đã được dùng.", 409);
    return;
  }
  requireAssignment(!dueOn || validDeadline(dueOn, at), "Chọn hạn nộp từ hôm nay trở đi.");
  const eligible = new Set(club.members.filter(canReceiveAssignment).map(member => member.id));
  requireAssignment(recipients.every(recipient => eligible.has(recipient)), "Có người nhận không còn hoạt động hoặc chưa có tài khoản.");
  (club.clubAssignments ??= []).push({ id, title, instructions, dueOn, createdAt: at, assignedBy: actor.id, recipients, submissions: [] });
  appendActivityNotices(club, actor.id, recipients.map(memberId => ({
    kind: "activity", memberId, title: "Bài tập mới · " + title,
    body: dueOn ? "Hạn nộp " + dateLabel(dueOn, true) : "Bạn có bài tập mới được giao",
    target: { area: "assignment", assignmentId: id },
  })), at);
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
  const previous = work.submissions.find(record => record.memberId === actor.id);
  if (previous) {
    requireAssignment(previous.operationId === operationId, "Bạn đã nộp bài tập này.", 409);
  } else {
    requireAssignment(!work.dueOn || today(new Date(at)) <= work.dueOn, "Bài tập đã hết hạn nộp.", 409);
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
  const day = today(new Date(at));
  const receipt = ({ memberId, submittedAt }: AssignmentSubmission) => ({ memberId, submittedAt });
  return (club.clubAssignments ?? []).filter(work => admin || work.recipients.includes(viewer.id))
    .map(({ recipients, submissions, ...work }) => {
      const own = submissions.find(record => record.memberId === viewer.id);
      return {
        ...work, pastDue: !!work.dueOn && work.dueOn < day,
        ...(admin ? { recipients, submissions: submissions.map(receipt) } : own ? { submitted: receipt(own) } : {}),
      };
    })
    .sort((left, right) => right.createdAt - left.createdAt);
}
