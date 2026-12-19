import { addDays, dateLabel, today, type Club, type Member } from "./club";
import { assignmentActivityReason, cbhtActivityRule, previewAssignmentActivity, readAssignmentActivityRule,
  type AssignmentActivityRecord, type AssignmentActivityRule, type AssignmentActivitySummary } from "./assignment-activity";
import { canChangeMonthlyScore } from "./score-deadlines";
import type { CommitteeKind } from "./committees";
import { canReceiveWork, isMeetingAudience, isWorkAudience, meetingWorkRecipients, selectedWorkCommittees, workGroupMembers, type WorkAudience } from "./work-audience";
import { formClosure } from "./form-schedule";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import { formatScore } from "./score-format";
import { vietnameseUppercase } from "./text-case";
import { parseWorkEmphasis, type WorkEmphasis } from "./work-emphasis";
import { parseVietnamDateTime, validIsoDate } from "./vietnam-date-time";
import { appendActivityNotices } from "./workspace-notifications";
import { workFileKey, workFileLimit, type WorkFile } from "./work-files";

export const assignmentLimits = { title: 100, instructions: 3000, text: 5000, link: 2000, fileBytes: 8 * 1024 ** 2, feedback: 1000, maxPoints: 10000 };
export const defaultAssignmentPoints = 100;

export type AssignmentSubmission = { id: string; operationId: string; memberId: string; submittedAt: number; hasFile?: true; files?: WorkFile[] };
export type AssignmentGrade = { points: number; feedback: string; returnedAt: number; version: number; files?: WorkFile[] };
type StoredGrade = AssignmentGrade & { memberId: string; returnedBy?: string; submissionId?: string };
type RevisionRequest = { memberId: string; submissionId: string; note: string; requestedAt: number };
export type AssignmentStatus = "missing" | "notSubmitted" | "submitted" | "late" | "graded" | "returned" | "revision" | "resubmitted";
export type AssignmentReceipt = Pick<AssignmentSubmission, "id" | "memberId" | "submittedAt"> & {
  late: boolean;
  attempt: number;
  status: AssignmentStatus;
  grade?: AssignmentGrade;
  gradeDraft?: AssignmentGrade;
  revisionRequest?: Pick<RevisionRequest, "note" | "requestedAt">;
};
export type AssignmentAnswer = { text: string; link: string; file?: { name: string; type: string; bytes: number }; files?: WorkFile[] };
type AssignmentSolution = Pick<AssignmentAnswer, "text" | "files"> & { updatedAt: number; version: number };
export type AssignmentGradingPolicy =
  | { mode: "numeric"; maxPoints: number }
  | (Pick<AssignmentActivityRule, "month" | "bonus" | "perError" | "maxDeduction" | "missingPenalty" | "latePenalty"> & {
    mode: "activity"; lateExempt: boolean; missingExempt: boolean; firstSubmissionCounts: boolean;
  });

export type ClubAssignment = {
  id: string;
  title: string;
  instructions: string;
  instructionsEmphasis?: WorkEmphasis;
  opensAt?: number;
  publishedAt?: number;
  draft?: true;
  allowLate?: boolean;
  allowResubmit?: boolean;
  resubmissionLimit?: number | "unlimited";
  materials?: WorkFile[];
  solution?: AssignmentSolution;
  dueOn?: string;
  dueAt?: number;
  closesAt?: number;
  maxPoints?: number;
  formId?: string;
  createdAt: number;
  assignedBy?: string;
  audience?: WorkAudience;
  recipientWeek?: string;
  committees?: CommitteeKind[];
  recipients: string[];
  graders?: string[];
  activityRule?: AssignmentActivityRule;
  cbhtRuleApplied?: true;
  submissions: AssignmentSubmission[];
  drafts?: AssignmentSubmission[];
  grades?: StoredGrade[];
  gradeDrafts?: StoredGrade[];
  revisionRequests?: RevisionRequest[];
  version?: number;
};

export type ClubAssignmentView = Omit<ClubAssignment, "recipients" | "submissions" | "grades" | "drafts" | "gradeDrafts" | "revisionRequests" | "maxPoints" | "resubmissionLimit"> & {
  maxPoints: number;
  pastDue: boolean;
  closed: boolean;
  canSubmit?: boolean;
  resubmissionAllowed: boolean;
  gradingPolicy?: AssignmentGradingPolicy;
  canGrade?: boolean;
  canGradeActivity?: boolean;
  activityScores?: AssignmentActivitySummary[];
  ownActivityScore?: AssignmentActivitySummary;
  savedDraft?: Pick<AssignmentSubmission, "id" | "submittedAt">;
  history?: AssignmentReceipt[];
  submitted?: AssignmentReceipt;
  recipients?: string[];
  submissions?: AssignmentReceipt[];
};

export const canReceiveAssignment = canReceiveWork;

// The assignment is already published. Update its grading policy once without rewriting any submissions or deadlines.
export function applyCurrentCbhtRule(club: Club) {
  const work = club.clubAssignments?.find(item => item.id === "299671bd-3e7e-4722-81d8-7e254571626e");
  if (!work || work.draft || work.cbhtRuleApplied || work.activityRule) return false;
  const k71 = new Set(club.members.filter(member => /^2026\d{5}$/.test(member.studentId)).map(member => member.id));
  const resubmit = work.recipients.filter(id => k71.has(id)).sort();
  work.activityRule = { ...cbhtActivityRule, lateExempt: [], missingExempt: [], resubmit };
  work.cbhtRuleApplied = true;
  work.version = (work.version ?? 0) + 1;
  console.info("cbht:activity-rule-applied", { recipients: work.recipients.length, submissions: work.submissions.length,
    resubmit: resubmit.length });
  return true;
}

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
export const assignmentIsVisible = (work: ClubAssignment, at = Date.now()) => !work.draft && (work.opensAt === undefined || work.opensAt <= at);
export function canGradeAssignment(work: ClubAssignment, actor: Member, memberId?: string, at = Date.now()) {
  if (!actor.active) return false;
  if (actor.role === "admin") return true;
  return canReceiveAssignment(actor) && assignmentIsVisible(work, at) && !!work.graders?.includes(actor.id) &&
    (memberId === undefined || (memberId !== actor.id && work.recipients.includes(memberId)));
}

export function assignmentMissingFrom(work: ClubAssignment | ClubAssignmentView) {
  return work.closesAt ?? assignmentDeadline(work);
}

export function linkedAssignment(club: Club, formId: string) {
  return club.clubAssignments?.find(work => work.formId === formId);
}

export function assignedFormWork(club: Club, formId: string, memberId: string, at: number) {
  const assignment = linkedAssignment(club, formId);
  if (assignment && assignmentIsVisible(assignment, at) && assignment.recipients.includes(memberId)) return assignment;
}
function submissionReceipts(club: Club, work: ClubAssignment) {
  if (!work.formId) return work.submissions;
  const form = club.forms?.find(item => item.id === work.formId);
  return (form?.responses ?? []).filter(response => work.recipients.includes(response.memberId))
    .map(response => ({ ...response, id: ("id" in response ? response.id as string : undefined) ?? response.memberId }));
}

export function assignClubWork(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now(), editing = false) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được giao bài.", 403);
  const { id } = data;
  requireAssignment(isNoticeId(id), "Mã bài tập không hợp lệ.");
  const existing = club.clubAssignments?.find(item => item.id === id);
  const enteredTitle = boundedText(data.title, assignmentLimits.title, "Tiêu đề");
  const instructions = boundedText(data.instructions, assignmentLimits.instructions, "Hướng dẫn");
  const instructionsEmphasis = parseWorkEmphasis(data.instructions, data.instructionsEmphasis);
  const dueOn = boundedText(data.dueOn, 10, "Hạn nộp") || undefined;
  const dueAt = parseVietnamDateTime(data.dueAt);
  const closesAt = data.closesAt === undefined ? existing?.closesAt : parseVietnamDateTime(data.closesAt);
  const opensAt = parseVietnamDateTime(data.opensAt);
  const draft = data.draft === true ? true as const : undefined;
  const resubmitSetting = data.allowResubmit;
  requireAssignment(resubmitSetting === undefined || typeof resubmitSetting === "boolean", "Chọn có cho phép nộp lại bài hay không.");
  const maxPoints = pointsValue(data.maxPoints ?? defaultAssignmentPoints, 0.01, assignmentLimits.maxPoints,
    "Điểm tối đa phải lớn hơn 0 và không vượt quá " + assignmentLimits.maxPoints + ".");
  const formId = data.formId === "" || data.formId === undefined || data.formId === null ? undefined : data.formId;
  let resubmissionLimit = resubmitSetting === undefined ? data.resubmissionLimit : undefined;
  if (resubmitSetting === undefined && resubmissionLimit === undefined) resubmissionLimit = existing?.resubmissionLimit;
  requireAssignment(resubmissionLimit === undefined || resubmissionLimit === "unlimited" ||
    (typeof resubmissionLimit === "number" && Number.isSafeInteger(resubmissionLimit) && resubmissionLimit >= 0),
  "Nhập số lần nộp lại là số nguyên từ 0 trở lên.");
  const title = draft || (existing && !existing.draft && existing.title === enteredTitle) ? enteredTitle : vietnameseUppercase(enteredTitle);
  requireAssignment(formId === undefined || isNoticeId(formId), "Chọn Form hợp lệ.");
  requireAssignment(title, "Nhập tiêu đề bài tập.");
  requireAssignment(title.length <= assignmentLimits.title, `Tiêu đề tối đa ${assignmentLimits.title} ký tự.`);
  requireAssignment([dueAt, closesAt, opensAt].every(value => value === undefined || Number.isFinite(value)),
    "Chọn ngày và giờ hợp lệ.");
  requireAssignment(!dueOn || (dueAt === undefined && validIsoDate(dueOn)), "Hạn nộp không hợp lệ.");
  requireAssignment(!editing || existing, "Không tìm thấy bài tập.", 404);
  const audience = data.audience ?? "members";
  requireAssignment(isWorkAudience(audience), "Chọn đối tượng nhận bài tập.");
  const committees = audience === "committees" ? selectedWorkCommittees(data.committees) : undefined;
  const byMeeting = isMeetingAudience(audience);
  const recipientWeek = byMeeting && typeof data.week === "string" ? data.week : undefined;
  const sameGroup = existing && !existing.draft && existing.audience === audience && existing.committees?.join() === committees?.join() &&
    existing.recipientWeek === recipientWeek;
  let requested: unknown = data.recipients;
  if (audience !== "members") {
    if (existing && (!editing || sameGroup)) requested = existing.recipients;
    else if (byMeeting) {
      requested = meetingWorkRecipients(club.members, club.weeks, audience, recipientWeek);
      requireAssignment(requested, "Chọn buổi họp đã đặt lịch và chưa hủy");
    } else requested = workGroupMembers(club.members, committees).map(member => member.id);
  }
  requireAssignment(Array.isArray(requested) && requested.every(item => typeof item === "string"), "Chọn người nhận hợp lệ");
  requireAssignment(requested.length > 0 || (draft && byMeeting), byMeeting
    ? "Nhóm đã chọn chưa có người nhận trong buổi họp này." : "Chọn ít nhất một thành viên để giao bài.");
  const recipients = [...new Set<string>(requested)].sort();
  const requestedGraders = data.graders ?? existing?.graders ?? [];
  requireAssignment(Array.isArray(requestedGraders) && requestedGraders.every(id => typeof id === "string" &&
    (existing?.graders?.includes(id) || club.members.some(member => member.id === id && canReceiveAssignment(member)))),
    "Chọn người chấm có tài khoản thành viên đang hoạt động.");
  const graders = [...new Set<string>(requestedGraders)].sort();
  const activityRule = readAssignmentActivityRule(data.activityRule === undefined ? existing?.activityRule : data.activityRule, recipients);
  if (resubmitSetting !== undefined && activityRule) delete activityRule.resubmit;
  const allowResubmit = resubmitSetting ?? (existing ? existing.allowResubmit :
    resubmissionLimit === undefined && !activityRule?.resubmit ? false : undefined);
  const gradedOn = club.assignmentActivityRecords?.find(row => row.assignmentId === id)?.month;
  requireAssignment(!gradedOn || gradedOn === activityRule?.month, "Bài đã ghi điểm. Giữ hình thức chấm và tháng áp dụng.");
  const { resubmit: _previousResubmit, ...previousGrading } = existing?.activityRule ?? {};
  const { resubmit: _nextResubmit, ...nextGrading } = activityRule ?? {};
  const changedActivityRule = !!existing && !!activityRule && JSON.stringify(previousGrading) !== JSON.stringify(nextGrading);
  requireAssignment(!gradedOn || !changedActivityRule || canChangeMonthlyScore(gradedOn, today(new Date(at))), "Điểm tháng đã khóa.", 409);
  const deadline = assignmentDeadline({ dueOn, dueAt });
  requireAssignment(!activityRule?.missingPenalty || deadline !== undefined || closesAt !== undefined,
    "Đặt hạn nộp hoặc giờ đóng bài để tính điểm không nộp bài.");
  if (existing && !editing) {
    requireAssignment(existing.assignedBy === actor.id && existing.title === title && existing.instructions === instructions &&
      JSON.stringify(existing.instructionsEmphasis) === JSON.stringify(instructionsEmphasis) &&
      (existing.audience ?? "members") === audience && existing.committees?.join() === committees?.join() && existing.recipientWeek === recipientWeek &&
      existing.dueOn === dueOn && existing.dueAt === dueAt && existing.closesAt === closesAt && existing.formId === formId &&
      existing.opensAt === opensAt && existing.allowResubmit === allowResubmit && existing.resubmissionLimit === resubmissionLimit && existing.draft === draft &&
      (existing.maxPoints ?? defaultAssignmentPoints) === maxPoints && recipients.length === existing.recipients.length &&
      JSON.stringify(existing.graders ?? []) === JSON.stringify(graders) &&
      JSON.stringify(existing.activityRule) === JSON.stringify(activityRule) &&
      recipients.every((recipient, index) => recipient === existing.recipients[index]),
    "Mã bài tập đã được dùng.", 409);
    return;
  }
  requireAssignment(draft || deadline === undefined || deadline > at || deadline === (existing && assignmentDeadline(existing)),
    "Chọn hạn nộp từ hôm nay trở đi.");
  requireAssignment(deadline === undefined || closesAt === undefined || closesAt >= deadline, "Giờ đóng bài phải từ hạn nộp trở đi.");
  requireAssignment(opensAt === undefined || deadline === undefined || opensAt < deadline, "Giờ giao bài phải trước hạn nộp.");
  requireAssignment(opensAt === undefined || closesAt === undefined || opensAt < closesAt, "Giờ giao bài phải trước giờ đóng bài.");
  if (existing) {
    requireAssignment(data.version === (existing.version ?? 0), "Bài tập vừa được sửa. Tải lại để tiếp tục.", 409);
    requireAssignment(!draft || existing.draft, "Bài đã đăng cần tiếp tục hiển thị cho người được giao.");
    const saved = [...submissionReceipts(club, existing), ...(existing.drafts ?? [])];
    requireAssignment(!saved.length || existing.formId === formId, "Bài đã có nội dung lưu hoặc nộp. Giữ cách nộp hiện tại.");
    requireAssignment(saved.every(answer => recipients.includes(answer.memberId)), "Giữ thành viên đã lưu hoặc nộp bài.");
    requireAssignment([...(existing.grades ?? []), ...(existing.gradeDrafts ?? [])].every(grade => grade.points <= maxPoints),
      "Điểm tối đa mới phải đủ cho các bài đã chấm.");
  }
  const eligible = new Set(club.members.filter(canReceiveAssignment).map(member => member.id));
  requireAssignment(recipients.every(recipient => eligible.has(recipient) || existing?.recipients.includes(recipient)), "Có người nhận không còn hoạt động hoặc chưa có tài khoản.");
  if (formId) {
    const form = club.forms?.find(item => item.id === formId);
    requireAssignment(form && !form.draft && !form.settings?.anyone && form.settings?.recordName !== false &&
      recipients.every(recipient => form.recipients.includes(recipient)),
      "Gửi Form cho tất cả người nhận bài tập trước khi liên kết.");
    const linked = linkedAssignment(club, formId);
    requireAssignment(!linked || linked.id === id, "Form này đã được gắn với một bài tập.", 409);
    requireAssignment(closesAt === undefined || form.opensAt === undefined || form.opensAt < closesAt,
      "Giờ mở Form phải trước giờ đóng bài tập.");
    const completed = new Set(form.responses.map(response => response.memberId));
    if (!draft && (!existing || existing.draft || existing.formId !== formId) && recipients.some(recipient => !completed.has(recipient))) {
      requireAssignment(!form.draft && !formClosure(form, at), "Mở Form để người chưa nộp có thể làm bài.");
    }
  }
  const keeps = Array.isArray(data.keepMaterials) ? new Set(data.keepMaterials) : undefined;
  const materials = [...(existing?.materials ?? []).filter(file => !keeps || keeps.has(file.id)), ...trustedWorkFiles(data)];
  requireAssignment(materials.length <= workFileLimit, `Đính kèm tối đa ${workFileLimit} tài liệu.`);
  const previousRecipients = new Set(existing?.draft ? [] : existing?.recipients ?? []);
  const visibleFrom = Math.max(opensAt ?? at, at);
  const fields = { title, instructions, instructionsEmphasis, dueOn, dueAt, closesAt, opensAt, maxPoints, formId, allowResubmit, resubmissionLimit,
    materials, audience, committees, recipientWeek, recipients, graders: graders.length ? graders : undefined, activityRule, draft } satisfies Partial<ClubAssignment>;
  if (existing) {
    if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
      notice.kind !== "activity" || notice.target.area !== "assignment" || notice.target.assignmentId !== id ||
      (recipients.includes(notice.memberId) && notice.createdAt <= at));
    Object.assign(existing, fields, { publishedAt: draft ? undefined : existing.publishedAt ?? visibleFrom, version: (existing.version ?? 0) + 1 });
    if (changedActivityRule) recalculateAssignmentActivityGrades(club, existing, actor.id, at);
  } else {
    (club.clubAssignments ??= []).push({ id, ...fields, createdAt: at, publishedAt: draft ? undefined : visibleFrom,
      assignedBy: actor.id, submissions: [] });
  }
  if (!draft) appendActivityNotices(club, actor.id, recipients.filter(memberId => !previousRecipients.has(memberId) ||
    (existing?.publishedAt ?? 0) > at).map(memberId => ({
    kind: "activity", memberId, title: "Bài tập mới · " + title,
    body: dueOn ? "Hạn nộp " + dateLabel(dueOn, true) : "Bạn có bài tập mới được giao",
    target: { area: "assignment", assignmentId: id },
  })), visibleFrom);
}

function trustedWorkFiles(data: Record<string, unknown>) {
  return (data.workFiles ?? []) as WorkFile[];
}

export function publishAssignmentSolution(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được đăng đáp án.", 403);
  const work = club.clubAssignments?.find(item => item.id === data.id);
  requireAssignment(work && !work.formId && !work.draft, "Chọn bài tập thường đã giao để đăng đáp án.", 404);
  const previous = work.solution;
  const text = boundedText(data.text, assignmentLimits.text, "Đáp án");
  const keep = Array.isArray(data.keepFiles) ? new Set(data.keepFiles) : undefined;
  const files = [...(previous?.files ?? []).filter(file => !keep || keep.has(file.id)), ...trustedWorkFiles(data)];
  requireAssignment(files.length <= workFileLimit, `Đính kèm tối đa ${workFileLimit} tệp đáp án.`);
  requireAssignment(text || files.length, "Nhập đáp án hoặc đính kèm tệp.");
  if (previous?.text === text && JSON.stringify(previous.files ?? []) === JSON.stringify(files)) return;
  requireAssignment(data.version === (previous?.version ?? 0), "Đáp án vừa được cập nhật. Tải lại trước khi lưu.", 409);
  work.solution = { text, ...(files.length ? { files } : {}), updatedAt: at, version: (previous?.version ?? 0) + 1 };
}

export function deleteClubAssignment(club: Club, actor: Member, data: Record<string, unknown>) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được xóa bài tập.", 403);
  const work = club.clubAssignments?.find(item => item.id === data.id);
  requireAssignment(work && data.confirm === work.id, "Xác nhận trước khi xóa bài tập.");
  club.clubAssignments = club.clubAssignments?.filter(item => item.id !== work.id);
  if (club.assignmentActivityRecords)
    club.assignmentActivityRecords = club.assignmentActivityRecords.filter(record => record.assignmentId !== work.id);
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
    notice.kind !== "activity" || notice.target.area !== "assignment" || notice.target.assignmentId !== work.id);
}

export function removeDeletedAssignmentScores(club: Club) {
  if (!club.clubAssignments || !club.assignmentActivityRecords?.length) return false;
  const ids = new Set(club.clubAssignments.map(work => work.id));
  const kept = club.assignmentActivityRecords.filter(record => ids.has(record.assignmentId));
  if (kept.length === club.assignmentActivityRecords.length) return false;
  club.assignmentActivityRecords = kept;
  return true;
}

function revisionFor(work: ClubAssignment, memberId: string, submissionId: string) {
  return work.revisionRequests?.find(row => row.memberId === memberId && row.submissionId === submissionId);
}

function firstSubmissionCounts(work: ClubAssignment, memberId: string) {
  const eligible = work.activityRule?.resubmit;
  return eligible !== undefined && !eligible.includes(memberId);
}

export function assignmentGradingPolicy(work: ClubAssignment, memberId: string): AssignmentGradingPolicy {
  const rule = work.activityRule;
  if (!rule) return { mode: "numeric", maxPoints: work.maxPoints ?? defaultAssignmentPoints };
  const { month, bonus, perError, maxDeduction, missingPenalty, latePenalty } = rule;
  return { mode: "activity", month, bonus, perError, maxDeduction, missingPenalty, latePenalty,
    lateExempt: rule.lateExempt.includes(memberId), missingExempt: rule.missingExempt.includes(memberId),
    firstSubmissionCounts: firstSubmissionCounts(work, memberId) };
}

function assignmentResubmissionLimit(work: ClubAssignment, memberId: string) {
  if (work.allowResubmit === false || firstSubmissionCounts(work, memberId)) return 0;
  return work.resubmissionLimit ?? (work.activityRule?.resubmit || work.allowResubmit ? "unlimited" : 0);
}

export function assignmentAllowsAnother(work: ClubAssignment, memberId: string, latest: string, submittedCount: number) {
  const limit = assignmentResubmissionLimit(work, memberId);
  return limit === "unlimited" || submittedCount <= limit ||
    (limit === 0 && work.allowResubmit !== false && !work.activityRule && !!revisionFor(work, memberId, latest));
}

export function returnAssignmentGrade(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now(), draft = false) {
  const work = club.clubAssignments?.find(record => record.id === data.id);
  const memberId = data.memberId;
  requireAssignment(actor.active && (actor.role === "admin" || (work && typeof memberId === "string" && canGradeAssignment(work, actor, memberId, at))),
    "Chỉ BĐH hoặc người được phân công mới được chấm bài.", 403);
  requireAssignment(work && typeof memberId === "string" && work.recipients.includes(memberId), "Không tìm thấy bài tập hoặc người nhận.", 404);
  requireAssignment(!work.activityRule, "Bài tập này chấm theo điểm hoạt động.", 409);
  const submissions = submissionReceipts(club, work).filter(submission => submission.memberId === memberId);
  const latest = submissions.at(-1);
  requireAssignment(latest, "Thành viên chưa nộp bài.", 409);
  requireAssignment(data.submissionId === undefined || data.submissionId === latest.id,
    "Thành viên vừa nộp lại. Mở bài mới nhất trước khi chấm.", 409);
  const maxPoints = work.maxPoints ?? defaultAssignmentPoints;
  const points = pointsValue(data.points, 0, maxPoints, "Nhập điểm từ 0 đến " + formatScore(maxPoints) + ".");
  const feedback = boundedText(data.feedback, assignmentLimits.feedback, "Nhận xét");
  const currentGrade = (grade: StoredGrade) => grade.memberId === memberId && (grade.submissionId ?? submissions[0]?.id) === latest.id;
  const grades = draft ? work.gradeDrafts ??= [] : work.grades ??= [];
  const previous = grades.find(currentGrade);
  const savedDraft = work.gradeDrafts?.find(currentGrade);
  const priorFiles = savedDraft?.files ?? previous?.files ?? [];
  const keep = Array.isArray(data.keepGradeFiles) ? new Set(data.keepGradeFiles) : undefined;
  const files = [...priorFiles.filter(file => !keep || keep.has(file.id)), ...trustedWorkFiles(data)];
  requireAssignment(files.length <= workFileLimit, `Đính kèm tối đa ${workFileLimit} tệp đã chấm.`);
  if (previous?.points === points && previous.feedback === feedback && !savedDraft &&
      JSON.stringify(files) === JSON.stringify(previous.files ?? [])) return;
  requireAssignment(data.version === (previous?.version ?? 0), "Điểm bài này vừa được cập nhật. Tải lại trước khi trả bài.", 409);
  requireAssignment(draft || data.draftVersion === (savedDraft?.version ?? undefined), "Bản chấm nháp vừa được cập nhật.", 409);
  const grade: StoredGrade = { memberId, submissionId: latest.id, points, feedback, returnedAt: at, returnedBy: actor.id,
    version: (previous?.version ?? 0) + 1, ...(files.length ? { files } : {}) };
  if (previous) Object.assign(previous, grade);
  else grades.push(grade);
  if (!files.length && previous) delete previous.files;
  if (draft) return;
  work.gradeDrafts = work.gradeDrafts?.filter(item => !currentGrade(item));
  appendActivityNotices(club, actor.id, [{
    kind: "activity", memberId, title: "Đã trả bài · " + work.title,
    body: formatScore(points) + "/" + formatScore(maxPoints) + " điểm",
    target: { area: "assignment", assignmentId: work.id },
  }], at);
}

function assignmentScoringSubmission(work: ClubAssignment, submissions: Pick<AssignmentSubmission, "id" | "memberId" | "submittedAt">[], memberId: string) {
  const memberSubmissions = submissions.filter(row => row.memberId === memberId);
  return firstSubmissionCounts(work, memberId) ? memberSubmissions[0] : memberSubmissions.at(-1);
}

export function returnAssignmentActivityGrade(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  const work = club.clubAssignments?.find(item => item.id === data.id);
  const memberId = data.memberId;
  requireAssignment(work && typeof memberId === "string" && canGradeAssignment(work, actor, memberId, at),
    "Bạn không được chấm bài tập này.", 403);
  const rule = work.activityRule;
  requireAssignment(rule && assignmentIsVisible(work, at) && work.recipients.includes(memberId), "Không tìm thấy cấu hình hoặc người nhận.", 404);
  requireAssignment(canChangeMonthlyScore(rule.month, today(new Date(at))), "Điểm tháng chưa mở hoặc đã khóa.", 409);
  requireAssignment(data.assignmentVersion === (work.version ?? 0), "Bài tập vừa được sửa. Mở lại phần chấm.", 409);
  const submission = assignmentScoringSubmission(work, submissionReceipts(club, work), memberId);
  requireAssignment(data.submissionId === (submission?.id ?? null), "Bài nộp vừa thay đổi. Mở lại phần chấm.", 409);
  const missingFrom = assignmentMissingFrom(work);
  requireAssignment(submission || (missingFrom !== undefined && at >= missingFrom), "Chờ đến hạn chốt nộp bài để ghi nhận chưa nộp.", 409);
  const errors = data.errors;
  requireAssignment(!submission || (typeof errors === "number" && Number.isSafeInteger(errors) && errors >= 0 && errors <= 10_000),
    "Nhập số lỗi nguyên từ 0 đến 10.000.");
  const due = assignmentDeadline(work);
  requireAssignment(data.deduct === undefined || typeof data.deduct === "boolean", "Chọn trạng thái trừ điểm hợp lệ.");
  const result = previewAssignmentActivity(rule, memberId, { submitted: !!submission,
    late: !!submission && due !== undefined && submission.submittedAt >= due, errors: typeof errors === "number" ? errors : undefined,
    deduct: data.deduct === true });
  const feedback = boundedText(data.feedback, assignmentLimits.feedback, "Nhận xét");
  const records = club.assignmentActivityRecords ??= [];
  let record = records.find(row => row.assignmentId === work.id && row.memberId === memberId);
  const previous = record?.history.at(-1);
  if (previous?.points === result.points && previous.reason === result.reason && previous.errors === result.errors && previous.deduct === result.deduct &&
      previous.feedback === feedback && previous.submissionId === submission?.id) return;
  requireAssignment(data.version === (record?.history.length ?? 0), "Kết quả vừa được người khác cập nhật. Mở lại phần chấm.", 409);
  if (!record) {
    record = { assignmentId: work.id, memberId, month: rule.month, title: work.title, history: [] } satisfies AssignmentActivityRecord;
    records.push(record);
  }
  const delta = (Math.round(result.points * 100) - Math.round((previous?.points ?? 0) * 100)) / 100;
  record.history.push({ ...result, feedback, at, reviewerId: actor.id, submissionId: submission?.id, delta });
  appendActivityNotices(club, actor.id, [{
    kind: "activity", memberId, title: "Điểm bài tập · " + (result.points > 0 ? "+" : "") + formatScore(result.points),
    body: work.title + " · " + assignmentActivityReason[result.reason],
    target: { area: "assignment", assignmentId: work.id },
  }], at);
}

function recalculateAssignmentActivityGrades(club: Club, work: ClubAssignment, reviewerId: string, at: number) {
  const rule = work.activityRule;
  if (!rule) return;
  const submissions = new Map(submissionReceipts(club, work).map(row => [row.id, row]));
  const due = assignmentDeadline(work);
  for (const row of club.assignmentActivityRecords ?? []) {
    const previous = row.history.at(-1);
    if (row.assignmentId !== work.id || !previous) continue;
    const submission = previous.submissionId && submissions.get(previous.submissionId);
    const result = previewAssignmentActivity(rule, row.memberId, {
      submitted: !!previous.submissionId || previous.errors !== undefined,
      late: submission ? due !== undefined && submission.submittedAt >= due : previous.reason === "late",
      errors: previous.errors, deduct: previous.deduct ?? true,
    });
    if (result.points === previous.points && result.reason === previous.reason) continue;
    const delta = (Math.round(result.points * 100) - Math.round(previous.points * 100)) / 100;
    row.history.push({ ...previous, ...result, at, reviewerId, delta, rateChange: true });
  }
}

export function applyDecemberAssignmentRates(club: Club, at: number) {
  if (club.decemberAssignmentRatesApplied || today(new Date(at)) < "2026-12-08") return false;
  for (const work of club.clubAssignments ?? []) {
    const rule = work.activityRule;
    if (!rule || rule.month !== cbhtActivityRule.month || (rule.bonus === cbhtActivityRule.bonus && rule.perError === cbhtActivityRule.perError)) continue;
    work.activityRule = { ...rule, bonus: cbhtActivityRule.bonus, perError: cbhtActivityRule.perError };
    work.version = (work.version ?? 0) + 1;
    recalculateAssignmentActivityGrades(club, work, "", at);
  }
  club.decemberAssignmentRatesApplied = true;
  return true;
}

export function requestAssignmentRevision(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  const work = club.clubAssignments?.find(item => item.id === data.id);
  requireAssignment(work && assignmentIsVisible(work, at), "Không tìm thấy bài tập.", 404);
  requireAssignment(typeof data.memberId === "string" && actor.active && actor.role === "admin",
    "Chỉ BĐH được yêu cầu nộp lại.", 403);
  const member = club.members.find(item => item.id === data.memberId && canReceiveAssignment(item));
  requireAssignment(member && work.recipients.includes(member.id), "Không tìm thấy người được giao bài.", 404);
  const submissions = submissionReceipts(club, work).filter(row => row.memberId === member.id);
  const latest = submissions.at(-1);
  requireAssignment(latest && latest.id === data.submissionId, "Chọn bài nộp mới nhất để yêu cầu sửa.", 409);
  const limit = assignmentResubmissionLimit(work, member.id);
  requireAssignment(work.allowResubmit !== false && (!work.activityRule || limit !== 0),
    "Bật Cho phép nộp lại trong cài đặt bài tập trước khi yêu cầu sửa.", 409);
  requireAssignment(limit === "unlimited" || (limit === 0 && !work.activityRule) || submissions.length <= limit,
    "Thành viên đã dùng hết số lần nộp lại.", 409);
  const form = work.formId && club.forms?.find(item => item.id === work.formId);
  requireAssignment(work.closesAt === undefined || at < work.closesAt, "Sửa giờ đóng bài trước khi yêu cầu nộp lại.", 409);
  requireAssignment(!form || !formClosure(form, at), "Mở Form trước khi yêu cầu nộp lại.", 409);
  const note = boundedText(data.note, assignmentLimits.feedback, "Yêu cầu sửa");
  if (revisionFor(work, member.id, latest.id)?.note === note) return;
  work.revisionRequests = [...(work.revisionRequests ?? []).filter(row => row.memberId !== member.id),
    { memberId: member.id, submissionId: latest.id, note, requestedAt: at }];
  appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: member.id, title: "Cần sửa bài · " + work.title,
    body: note || "Người chấm đã yêu cầu sửa và nộp lại bài", target: { area: "assignment", assignmentId: work.id } }], at);
}

export function assignmentAnswer(data: { text: unknown; link: unknown }, file?: AssignmentAnswer["file"], files: WorkFile[] = [], draft = false): AssignmentAnswer {
  const text = boundedText(data.text, assignmentLimits.text, "Bài làm");
  const link = boundedText(data.link, assignmentLimits.link, "Link bài làm");
  if (link) {
    const url = URL.parse(link);
    requireAssignment(url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password,
      "Dán link bài làm bắt đầu bằng https:// hoặc http://.");
  }
  requireAssignment(draft || text || link || file || files.length, "Nhập bài làm, dán link hoặc chọn tệp để nộp.");
  return { text, link, ...(file ? { file } : {}), ...(files.length ? { files } : {}) };
}

export type AssignmentWrite = { draft?: boolean; previousSubmission?: string; previousDraft?: string };
export function assignmentForSubmission(club: Club, actor: Member | undefined, id: string, operationId: string, at = Date.now(), options: AssignmentWrite = {}) {
  const work = club.clubAssignments?.find(record => record.id === id);
  requireAssignment(actor && canReceiveAssignment(actor) && work && assignmentIsVisible(work, at) && work.recipients.includes(actor.id),
    "Bạn không được giao bài tập này.", 404);
  requireAssignment(!work.formId, "Mở Form trong bài tập để nộp.", 409);
  const submissions = work.submissions.filter(record => record.memberId === actor.id);
  const savedDraft = work.drafts?.find(record => record.memberId === actor.id);
  const previous = options.draft ? (savedDraft?.operationId === operationId ? savedDraft : undefined)
    : submissions.find(record => record.operationId === operationId);
  if (previous) return { work, previous, savedDraft };
  requireAssignment(work.closesAt === undefined || at < work.closesAt, "Bài tập đã đóng nhận bài.", 409);
  const latest = submissions.at(-1);
  requireAssignment(!latest || assignmentAllowsAnother(work, actor.id, latest.id, submissions.length),
    "Bạn đã nộp bài tập này và hết lượt được phép nộp.", 409);
  requireAssignment(!latest || options.previousSubmission === latest.id, "Bài nộp vừa thay đổi. Tải lại để tiếp tục.", 409);
  requireAssignment(savedDraft?.id === options.previousDraft, "Bản nháp vừa thay đổi. Tải lại để tiếp tục.", 409);
  return { work, previous, savedDraft };
}

export function recordAssignmentSubmission(club: Club, actor: Member | undefined, assignmentId: string, submission: AssignmentSubmission,
  options: AssignmentWrite = {}) {
  requireAssignment(actor?.id === submission.memberId, "Bạn không được giao bài tập này.", 404);
  const { work, previous } = assignmentForSubmission(club, actor, assignmentId, submission.operationId, submission.submittedAt, options);
  if (previous) return previous;
  work.drafts = (work.drafts ?? []).filter(item => item.memberId !== submission.memberId);
  if (options.draft) work.drafts.push(submission);
  else work.submissions.push(submission);
  return submission;
}

export function getAssignmentSubmission(club: Club, viewer: Member, assignmentId: string, memberId: string, submissionId?: string, draft = false) {
  if (!viewer.active) return;
  const work = club.clubAssignments?.find(record => record.id === assignmentId && record.recipients.includes(memberId) && assignmentIsVisible(record));
  if (!work || (draft && viewer.id !== memberId) ||
    !(canGradeAssignment(work, viewer, memberId) || (viewer.id === memberId && canReceiveAssignment(viewer)))) return;
  return (draft ? work.drafts : work.submissions)?.findLast(record => record.memberId === memberId && (!submissionId || record.id === submissionId));
}

export const assignmentAnswerKey = (id: string) => "assignments/" + id + "/answer.json";
export const assignmentFileKey = (id: string) => "assignments/" + id + "/file";
export function assignmentObjectKeys(record: AssignmentSubmission) {
  return [assignmentAnswerKey(record.id), ...(record.hasFile ? [assignmentFileKey(record.id)] : []), ...(record.files ?? []).map(file => workFileKey(file.id))];
}

export function assignmentStoredKeys(club: Club) {
  return new Set((club.clubAssignments ?? []).flatMap(work => [
    ...[...work.submissions, ...(work.drafts ?? [])].flatMap(assignmentObjectKeys),
    ...[...(work.materials ?? []), ...(work.solution?.files ?? []), ...[...(work.grades ?? []), ...(work.gradeDrafts ?? [])].flatMap(grade => grade.files ?? [])]
      .map(file => workFileKey(file.id)),
  ]));
}

export function clubAssignmentsFor(club: Club, viewer: Member, at = Date.now()): ClubAssignmentView[] {
  if (!viewer.active || (viewer.role !== "admin" && !canReceiveAssignment(viewer))) return [];
  const admin = viewer.role === "admin";
  return (club.clubAssignments ?? []).filter(work => canGradeAssignment(work, viewer, undefined, at) ||
    (assignmentIsVisible(work, at) && work.recipients.includes(viewer.id))).map(item => {
    const { recipients, submissions: _uploads, drafts, grades, gradeDrafts, revisionRequests: _requests, activityRule: rule,
      resubmissionLimit: _legacyLimit, solution, ...work } = item;
    const canGrade = canGradeAssignment(item, viewer, undefined, at);
    const canReviewMember = (id: string) => canGrade && (admin || id !== viewer.id);
    const isRecipient = !admin && recipients.includes(viewer.id);
    const activityRule = rule && (admin ? rule : { ...rule,
      lateExempt: rule.lateExempt.filter(id => id === viewer.id || canReviewMember(id)),
      missingExempt: rule.missingExempt.filter(id => id === viewer.id || canReviewMember(id)),
      resubmit: rule.resubmit?.filter(id => id === viewer.id || canReviewMember(id)),
    });
    const activityScores = rule && (club.assignmentActivityRecords ?? []).filter(record =>
      record.assignmentId === item.id && (record.memberId === viewer.id || canReviewMember(record.memberId))).flatMap(record => {
        const last = record.history.at(-1);
        if (!last) return [];
        const summary = { ...last, memberId: record.memberId, version: record.history.length,
          ...(canReviewMember(record.memberId) ? { history: record.history } : {}) } satisfies AssignmentActivitySummary;
        return [summary];
      });
    const due = assignmentDeadline(work);
    const form = item.formId ? club.forms?.find(record => record.id === item.formId) : undefined;
    const closed = (work.closesAt !== undefined && at >= work.closesAt) || !!(form && (form.draft || formClosure(form, at)));
    const byMember = new Map<string, AssignmentReceipt[]>();
    const draft = isRecipient ? drafts?.find(row => row.memberId === viewer.id) : undefined;
    for (const { id, memberId, submittedAt } of submissionReceipts(club, item)) {
      if (!canReviewMember(memberId) && memberId !== viewer.id) continue;
      const history = byMember.get(memberId) ?? [];
      const attempt = history.length + 1;
      const sameAttempt = (row: StoredGrade) => row.memberId === memberId && (row.submissionId === id || (!row.submissionId && attempt === 1));
      const publicGrade = (row?: StoredGrade): AssignmentGrade | undefined => row && ({
        points: row.points, feedback: row.feedback, returnedAt: row.returnedAt, version: row.version, ...(row.files?.length ? { files: row.files } : {}),
      });
      const grade = publicGrade(grades?.find(sameAttempt));
      const gradeDraft = canReviewMember(memberId) ? publicGrade(gradeDrafts?.find(sameAttempt)) : undefined;
      const request = item.allowResubmit !== false && revisionFor(item, memberId, id);
      const revisionRequest = request && { note: request.note, requestedAt: request.requestedAt };
      const late = due !== undefined && submittedAt >= due;
      const activityReturned = activityScores?.some(score => score.memberId === memberId && score.submissionId === id);
      const status = revisionRequest && !activityReturned ? "revision" : gradeDraft ? "graded" : grade || activityReturned ? "returned" : attempt > 1 ? "resubmitted" : late ? "late" : "submitted";
      history.push({ id, memberId, submittedAt, attempt, late, status, ...(grade ? { grade } : {}),
        ...(gradeDraft ? { gradeDraft } : {}), ...(revisionRequest ? { revisionRequest } : {}) });
      byMember.set(memberId, history);
    }
    const reviewHistory = [...byMember.values()].flat();
    const ownerHistory = byMember.get(viewer.id);
    const own = ownerHistory?.at(-1);
    const reviewRecipients = recipients.filter(canReviewMember);
    const scoringReceipts = reviewRecipients.flatMap(id => {
      const history = byMember.get(id);
      const selected = firstSubmissionCounts(item, id) ? history?.[0] : history?.at(-1);
      return selected ? [selected] : [];
    });
    const canResubmitOwn = own ? assignmentAllowsAnother(item, viewer.id, own.id, ownerHistory?.length ?? 0)
      : assignmentResubmissionLimit(item, viewer.id) !== 0;
    const resubmissionAllowed = isRecipient ? canResubmitOwn : recipients.length ?
      recipients.some(id => assignmentResubmissionLimit(item, id) !== 0) : item.allowResubmit === true;
    return {
      ...work, solution: work.formId ? undefined : solution, maxPoints: work.maxPoints ?? defaultAssignmentPoints, activityRule, activityScores, resubmissionAllowed,
      ownActivityScore: activityScores?.find(score => score.memberId === viewer.id),
      pastDue: due !== undefined && at >= due, closed,
      ...(canGrade ? { canGrade: true, recipients: reviewRecipients, submissions: scoringReceipts, history: reviewHistory,
        canGradeActivity: !!rule && assignmentIsVisible(item, at) && canChangeMonthlyScore(rule.month, today(new Date(at))) } : {}),
      ...(isRecipient ? {
        gradingPolicy: assignmentGradingPolicy(item, viewer.id),
        canSubmit: !closed && (!own || canResubmitOwn),
        ...(own ? { submitted: own, history: canGrade ? reviewHistory : ownerHistory } : {}),
        ...(draft ? { savedDraft: { id: draft.id, submittedAt: draft.submittedAt } } : {}),
      } : {}),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
