import { addDays, dateLabel, type Club, type Member } from "./club";
import type { CommitteeKind } from "./committees";
import { canReceiveWork, meetingAbsenceRecipients, selectedWorkCommittees, workGroupMembers, type WorkAudience } from "./work-audience";
import { formClosure } from "./form-schedule";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import { formatScore } from "./score-format";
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
  materials?: WorkFile[];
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
  submissions: AssignmentSubmission[];
  drafts?: AssignmentSubmission[];
  grades?: StoredGrade[];
  gradeDrafts?: StoredGrade[];
  revisionRequests?: RevisionRequest[];
  version?: number;
};

export type ClubAssignmentView = Omit<ClubAssignment, "recipients" | "submissions" | "grades" | "drafts" | "gradeDrafts" | "revisionRequests" | "maxPoints"> & {
  maxPoints: number;
  pastDue: boolean;
  closed: boolean;
  canSubmit?: boolean;
  savedDraft?: Pick<AssignmentSubmission, "id" | "submittedAt">;
  history?: AssignmentReceipt[];
  submitted?: AssignmentReceipt;
  recipients?: string[];
  submissions?: AssignmentReceipt[];
};

export const canReceiveAssignment = canReceiveWork;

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
export function assignmentClosingTime(work: Pick<ClubAssignment, "dueOn" | "dueAt" | "closesAt" | "allowLate">) {
  const { allowLate } = work;
  const due = assignmentDeadline(work);
  if (allowLate === false && due !== undefined) return Math.min(due, work.closesAt ?? due);
  return work.closesAt ?? (allowLate ? undefined : due);
}
export const assignmentIsVisible = (work: ClubAssignment, at = Date.now()) => !work.draft && (work.opensAt === undefined || work.opensAt <= at);
export function linkedAssignment(club: Club, formId: string) {
  return club.clubAssignments?.find(work => work.formId === formId);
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
  const title = boundedText(data.title, assignmentLimits.title, "Tiêu đề");
  const instructions = boundedText(data.instructions, assignmentLimits.instructions, "Hướng dẫn");
  const instructionsEmphasis = parseWorkEmphasis(data.instructions, data.instructionsEmphasis);
  const dueOn = boundedText(data.dueOn, 10, "Hạn nộp") || undefined;
  const dueAt = parseVietnamDateTime(data.dueAt);
  const closesAt = parseVietnamDateTime(data.closesAt);
  const opensAt = parseVietnamDateTime(data.opensAt);
  const draft = data.draft === true ? true as const : undefined;
  const allowLate = typeof data.allowLate === "boolean" ? data.allowLate : undefined;
  const allowResubmit = data.allowResubmit === true || undefined;
  const maxPoints = pointsValue(data.maxPoints ?? defaultAssignmentPoints, 0.01, assignmentLimits.maxPoints,
    "Điểm tối đa phải lớn hơn 0 và không vượt quá " + assignmentLimits.maxPoints + ".");
  const formId = data.formId === "" || data.formId === undefined || data.formId === null ? undefined : data.formId;
  requireAssignment(formId === undefined || isNoticeId(formId), "Chọn Form hợp lệ.");
  requireAssignment(title, "Nhập tiêu đề bài tập.");
  requireAssignment([dueAt, closesAt, opensAt].every(value => value === undefined || Number.isFinite(value)),
    "Chọn ngày và giờ hợp lệ.");
  requireAssignment(!dueOn || (dueAt === undefined && validIsoDate(dueOn)), "Hạn nộp không hợp lệ.");
  const existing = club.clubAssignments?.find(item => item.id === id);
  requireAssignment(!editing || existing, "Không tìm thấy bài tập.", 404);
  const audience = data.audience ?? "members";
  requireAssignment(audience === "members" || audience === "all" || audience === "committees" || audience === "meetingAbsent", "Chọn đối tượng nhận bài tập.");
  const committees = audience === "committees" ? selectedWorkCommittees(data.committees) : undefined;
  const recipientWeek = audience === "meetingAbsent" && typeof data.week === "string" ? data.week : undefined;
  const sameGroup = existing && !existing.draft && existing.audience === audience && existing.committees?.join() === committees?.join() &&
    existing.recipientWeek === recipientWeek;
  let requested: unknown = data.recipients;
  if (audience !== "members") {
    if (existing && (!editing || sameGroup)) requested = existing.recipients;
    else if (audience === "meetingAbsent") {
      requested = meetingAbsenceRecipients(club.members, club.weeks, recipientWeek);
      requireAssignment(requested, "Chọn buổi họp đã đặt lịch và chưa hủy");
    } else requested = workGroupMembers(club.members, committees).map(member => member.id);
  }
  requireAssignment(Array.isArray(requested) && requested.every(item => typeof item === "string"), "Chọn người nhận hợp lệ");
  requireAssignment(requested.length > 0 || (draft && audience === "meetingAbsent"), audience === "meetingAbsent"
    ? "Buổi họp này chưa có thành viên xin vắng để giao bài" : "Chọn ít nhất một thành viên để giao bài.");
  const recipients = [...new Set<string>(requested)].sort();
  if (existing && !editing) {
    requireAssignment(existing.assignedBy === actor.id && existing.title === title && existing.instructions === instructions &&
      JSON.stringify(existing.instructionsEmphasis) === JSON.stringify(instructionsEmphasis) &&
      (existing.audience ?? "members") === audience && existing.committees?.join() === committees?.join() && existing.recipientWeek === recipientWeek &&
      existing.dueOn === dueOn && existing.dueAt === dueAt && existing.closesAt === closesAt && existing.formId === formId &&
      existing.opensAt === opensAt && existing.allowLate === allowLate && existing.allowResubmit === allowResubmit && existing.draft === draft &&
      (existing.maxPoints ?? defaultAssignmentPoints) === maxPoints && recipients.length === existing.recipients.length &&
      recipients.every((recipient, index) => recipient === existing.recipients[index]),
    "Mã bài tập đã được dùng.", 409);
    return;
  }
  const deadline = assignmentDeadline({ dueOn, dueAt });
  const closing = assignmentClosingTime({ dueOn, dueAt, closesAt, allowLate });
  requireAssignment(draft || (deadline === undefined || deadline > at || deadline === (existing && assignmentDeadline(existing))) &&
    (closing === undefined || closing > at || closing === (existing && assignmentClosingTime(existing))),
    "Chọn hạn nộp và giờ đóng từ hôm nay trở đi.");
  requireAssignment(deadline === undefined || closesAt === undefined || closesAt >= deadline, "Giờ đóng bài phải từ hạn nộp trở đi.");
  requireAssignment(opensAt === undefined || ((deadline === undefined || opensAt < deadline) && (closing === undefined || opensAt < closing)),
    "Giờ giao bài phải trước hạn nộp và giờ đóng bài.");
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
    const completed = new Set(form.responses.map(response => response.memberId));
    if (!draft && (!existing || existing.draft || existing.formId !== formId) && recipients.some(recipient => !completed.has(recipient))) {
      requireAssignment(!form.draft && !formClosure(form, at), "Mở Form để người chưa nộp có thể làm bài.");
      requireAssignment(closing === undefined || form.opensAt === undefined || form.opensAt < closing,
        "Giờ mở Form phải trước giờ đóng bài tập.");
    }
  }
  const keeps = Array.isArray(data.keepMaterials) ? new Set(data.keepMaterials) : undefined;
  const materials = [...(existing?.materials ?? []).filter(file => !keeps || keeps.has(file.id)), ...trustedWorkFiles(data)];
  requireAssignment(materials.length <= workFileLimit, `Đính kèm tối đa ${workFileLimit} tài liệu.`);
  const previousRecipients = new Set(existing?.draft ? [] : existing?.recipients ?? []);
  const visibleFrom = Math.max(opensAt ?? at, at);
  const fields = { title, instructions, instructionsEmphasis, dueOn, dueAt, closesAt, opensAt, maxPoints, formId, allowLate, allowResubmit,
    materials, audience, committees, recipientWeek, recipients, draft } satisfies Partial<ClubAssignment>;
  if (existing) {
    if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
      notice.kind !== "activity" || notice.target.area !== "assignment" || notice.target.assignmentId !== id ||
      (recipients.includes(notice.memberId) && notice.createdAt <= at));
    Object.assign(existing, fields, { publishedAt: draft ? undefined : existing.publishedAt ?? visibleFrom, version: (existing.version ?? 0) + 1 });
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

export function deleteClubAssignment(club: Club, actor: Member, data: Record<string, unknown>) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được xóa bài tập.", 403);
  const work = club.clubAssignments?.find(item => item.id === data.id);
  requireAssignment(work && data.confirm === work.id, "Xác nhận trước khi xóa bài tập.");
  club.clubAssignments = club.clubAssignments?.filter(item => item.id !== work.id);
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
    notice.kind !== "activity" || notice.target.area !== "assignment" || notice.target.assignmentId !== work.id);
}

function revisionFor(work: ClubAssignment, memberId: string, submissionId: string) {
  return work.revisionRequests?.find(row => row.memberId === memberId && row.submissionId === submissionId);
}

export function assignmentAllowsAnother(work: ClubAssignment, memberId: string, latest: string) {
  return work.allowResubmit === true || !!revisionFor(work, memberId, latest);
}

export function returnAssignmentGrade(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now(), draft = false) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được chấm bài.", 403);
  const work = club.clubAssignments?.find(record => record.id === data.id);
  requireAssignment(work && typeof data.memberId === "string" && work.recipients.includes(data.memberId), "Không tìm thấy bài tập hoặc người nhận.", 404);
  const memberId = data.memberId;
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

export function requestAssignmentRevision(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireAssignment(actor.active && actor.role === "admin", "Chỉ BĐH được yêu cầu nộp lại.", 403);
  const work = club.clubAssignments?.find(item => item.id === data.id);
  requireAssignment(work && assignmentIsVisible(work, at), "Không tìm thấy bài tập.", 404);
  const member = club.members.find(item => item.id === data.memberId && canReceiveAssignment(item));
  requireAssignment(member && work.recipients.includes(member.id), "Không tìm thấy người được giao bài.", 404);
  const latest = submissionReceipts(club, work).filter(row => row.memberId === member.id).at(-1);
  requireAssignment(latest && latest.id === data.submissionId, "Chọn bài nộp mới nhất để yêu cầu sửa.", 409);
  const limit = assignmentClosingTime(work);
  requireAssignment(limit === undefined || at < limit, "Chỉnh giờ đóng bài trước khi yêu cầu nộp lại.", 409);
  const note = boundedText(data.note, assignmentLimits.feedback, "Yêu cầu sửa");
  if (revisionFor(work, member.id, latest.id)?.note === note) return;
  work.revisionRequests = [...(work.revisionRequests ?? []).filter(row => row.memberId !== member.id),
    { memberId: member.id, submissionId: latest.id, note, requestedAt: at }];
  appendActivityNotices(club, actor.id, [{ kind: "activity", memberId: member.id, title: "Cần sửa bài · " + work.title,
    body: note || "BĐH đã yêu cầu sửa và nộp lại bài", target: { area: "assignment", assignmentId: work.id } }], at);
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
  const latest = submissions.at(-1);
  requireAssignment(!latest || work.allowResubmit || revisionFor(work, actor.id, latest.id), "Bạn đã nộp bài tập này.", 409);
  requireAssignment(!latest || options.previousSubmission === latest.id, "Bài nộp vừa thay đổi. Tải lại để tiếp tục.", 409);
  requireAssignment(savedDraft?.id === options.previousDraft, "Bản nháp vừa thay đổi. Tải lại để tiếp tục.", 409);
  const cutoff = assignmentClosingTime(work);
  requireAssignment(cutoff === undefined || at < cutoff, "Bài tập đã hết hạn nộp.", 409);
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
  if (!viewer.active || (viewer.role !== "admin" && (viewer.id !== memberId || !canReceiveAssignment(viewer)))) return;
  const work = club.clubAssignments?.find(record => record.id === assignmentId && record.recipients.includes(memberId) && assignmentIsVisible(record));
  if (draft && viewer.id !== memberId) return;
  return (draft ? work?.drafts : work?.submissions)?.findLast(record => record.memberId === memberId && (!submissionId || record.id === submissionId));
}

export const assignmentAnswerKey = (id: string) => "assignments/" + id + "/answer.json";
export const assignmentFileKey = (id: string) => "assignments/" + id + "/file";
export function assignmentObjectKeys(record: AssignmentSubmission) {
  return [assignmentAnswerKey(record.id), ...(record.hasFile ? [assignmentFileKey(record.id)] : []), ...(record.files ?? []).map(file => workFileKey(file.id))];
}

export function assignmentStoredKeys(club: Club) {
  return new Set((club.clubAssignments ?? []).flatMap(work => [
    ...[...work.submissions, ...(work.drafts ?? [])].flatMap(assignmentObjectKeys),
    ...[...(work.materials ?? []), ...[...(work.grades ?? []), ...(work.gradeDrafts ?? [])].flatMap(grade => grade.files ?? [])]
      .map(file => workFileKey(file.id)),
  ]));
}

export function clubAssignmentsFor(club: Club, viewer: Member, at = Date.now()): ClubAssignmentView[] {
  if (!viewer.active || (viewer.role !== "admin" && !canReceiveAssignment(viewer))) return [];
  const admin = viewer.role === "admin";
  return (club.clubAssignments ?? []).filter(work => admin || (assignmentIsVisible(work, at) && work.recipients.includes(viewer.id))).map(item => {
    const { recipients, submissions: _uploads, drafts, grades, gradeDrafts, revisionRequests: _requests, ...work } = item;
    const due = assignmentDeadline(work);
    const cutoff = assignmentClosingTime(work);
    const form = item.formId ? club.forms?.find(record => record.id === item.formId) : undefined;
    const closed = (cutoff !== undefined && at >= cutoff) || !!(form && (form.draft || formClosure(form, at)));
    const byMember = new Map<string, AssignmentReceipt[]>();
    const draft = admin ? undefined : drafts?.find(row => row.memberId === viewer.id);
    for (const { id, memberId, submittedAt } of submissionReceipts(club, item)) {
      if (!admin && memberId !== viewer.id) continue;
      const history = byMember.get(memberId) ?? [];
      const attempt = history.length + 1;
      const sameAttempt = (row: StoredGrade) => row.memberId === memberId && (row.submissionId === id || (!row.submissionId && attempt === 1));
      const publicGrade = (row?: StoredGrade): AssignmentGrade | undefined => row && ({
        points: row.points, feedback: row.feedback, returnedAt: row.returnedAt, version: row.version, ...(row.files?.length ? { files: row.files } : {}),
      });
      const grade = publicGrade(grades?.find(sameAttempt));
      const gradeDraft = admin ? publicGrade(gradeDrafts?.find(sameAttempt)) : undefined;
      const request = revisionFor(item, memberId, id);
      const revisionRequest = request && { note: request.note, requestedAt: request.requestedAt };
      const late = due !== undefined && submittedAt >= due;
      const status = revisionRequest ? "revision" : gradeDraft ? "graded" : grade ? "returned" : attempt > 1 ? "resubmitted" : late ? "late" : "submitted";
      history.push({ id, memberId, submittedAt, attempt, late, status, ...(grade ? { grade } : {}),
        ...(gradeDraft ? { gradeDraft } : {}), ...(revisionRequest ? { revisionRequest } : {}) });
      byMember.set(memberId, history);
    }
    const receipts = [...byMember.values()].flatMap(history => history.at(-1) ?? []);
    const own = receipts[0];
    return {
      ...work, maxPoints: work.maxPoints ?? defaultAssignmentPoints,
      pastDue: due !== undefined && at >= due, closed,
      ...(admin ? { recipients, submissions: receipts, history: [...byMember.values()].flat() } : {
        canSubmit: !closed && (!own || item.allowResubmit === true || own.status === "revision"),
        ...(own ? { submitted: own, history: byMember.get(viewer.id) } : {}),
        ...(draft ? { savedDraft: { id: draft.id, submittedAt: draft.submittedAt } } : {}),
      }),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
