import { addDays, isMemberOnDate, meetingSlipPolicyApplies, requiredMeetingSlipStartDate, today, type Club, type Member } from "./club";
import { assignedFormWork, assignmentAllowsAnother, deleteClubAssignment, linkedAssignment } from "./club-assignments";
import type { CommitteeKind } from "./committees";
import { canReceiveWork, defaultsToMeetingAttendance, isMeetingAudience, isWorkAudience, meetingWorkRecipients, selectedWorkCommittees, workGroupMembers, type WorkAudience } from "./work-audience";
import {
  autoQuestionCount, correctFormAnswer, formLimits, formText, parseFormAnswers, parseFormQuestions, questionPoints,
  questionScore, readFormKind, requireForm, visibleFormQuestion, type FormAnswer, type FormKind, type FormMode, type FormQuestion,
} from "./form-questions";
import { parseAdvancedFormSettings, passFormRules, type AdvancedFormSettings } from "./form-settings";
import { availableQuestionImages, formTemplateKey } from "./form-templates";
import { effectiveFormEnd, formClosure, formClosureLabel, formDueAt, meetingEligible, type FormClosure } from "./form-schedule";
import { isNoticeId } from "./notification-types";
import { canChangeScoreThrough, scoreChangeCutoff } from "./score-deadlines";
import { parseVietnamDateTime } from "./vietnam-date-time";
import { appendActivityNotices } from "./workspace-notifications";
import { workFileKey, type WorkFile } from "./work-files";
import { parseWorkEmphasis, type WorkEmphasis } from "./work-emphasis";
import { vietnameseUppercase } from "./text-case";

export type FormAudience = WorkAudience;
export type FormResult = {
  id?: string;
  memberId: string;
  submittedAt: number;
  attempt?: number;
  late?: true;
  editedAt?: number;
  correct?: number;
  incorrect?: number;
  points?: number;
  pending?: number;
  attendancePassed?: boolean;
  feedback?: string;
  pass?: "pass" | "fail" | "pending";
  published?: boolean;
  metrics?: { first: number; last: number; highest: number; average: number };
};
export type FormResponse = {
  id?: string;
  memberId: string;
  submittedAt: number;
  attempt?: number;
  correct: number;
  answers?: FormAnswer[];
  answerHash?: string;
  autoPoints?: number;
  toGrade?: number[];
  marks?: Record<number, number>;
  draftMarks?: Record<number, number>;
  draftFeedback?: string;
  feedback?: string;
  autoMarks?: number[];
  published?: boolean;
  publishedAt?: number;
  files?: WorkFile[];
  editedAt?: number;
  emailJob?: { to: string; title: string; createdAt: number };
};
export type FormSession = { id: string; memberId: string; startedAt: number; deadline?: number; answerHash?: string; progressId?: string; files?: WorkFile[] };
export type ClubForm = {
  id: string;
  title: string;
  description: string;
  descriptionEmphasis?: WorkEmphasis;
  audience: FormAudience;
  recipientWeek?: string;
  committees?: CommitteeKind[];
  mode?: FormMode;
  kind?: FormKind;
  recipients: string[];
  questions: FormQuestion[];
  createdAt: number;
  authorId?: string;
  draft?: true;
  opensAt?: number;
  endsAt?: number;
  closedAt?: number;
  showResults?: boolean;
  version?: number;
  attendance?: { week: string; threshold: number };
  settings?: AdvancedFormSettings;
  sessions?: FormSession[];
  responses: FormResponse[];
};
export type FormAnswerWrite = { formId: string; memberId: string; answers: FormAnswer[]; responseKey?: string; replace?: boolean };
export type ClubFormView = Omit<ClubForm, "recipients" | "responses" | "mode" | "sessions" | "authorId"> & {
  mode: FormMode;
  closed: boolean;
  scheduled: boolean;
  closure?: FormClosure;
  questionsLocked?: boolean;
  maxPoints: number;
  autoCount: number;
  result?: FormResult;
  history?: FormResult[];
  official?: FormResult;
  officialResults?: FormResult[];
  recipients?: string[];
  results?: FormResult[];
};

export const canReceiveForm = canReceiveWork;
const formMode = (form: ClubForm): FormMode => form.mode ?? "quiz";

export function classifyFirstAttendanceSlip(club: Club) {
  let changed = false;
  for (const form of club.forms ?? []) {
    if (form.kind || form.draft || today(new Date(form.createdAt)) >= requiredMeetingSlipStartDate) continue;
    const title = form.title.normalize("NFC").trim().replace(/\s+/g, " ");
    if (!/^phiếu điểm danh(?: danh)? (?:số )?0*1$/iu.test(title)) continue;
    form.kind = "attendance";
    changed = true;
  }
  return changed;
}
export const formResponseKey = (response: FormResponse) => response.id ?? response.memberId;
export const formIsGuest = (memberId: string) => memberId.startsWith("guest:");
export function formAdminResponseId(form: ClubForm, response: FormResponse) {
  if (form.settings?.recordName === false && !response.id) return `legacy-${form.responses.indexOf(response) + 1}`;
  return formResponseKey(response);
}
export const canRespondToForm = (form: ClubForm, member: Member) => !form.draft && canReceiveForm(member) &&
  (form.settings?.anyone === true || form.recipients.includes(member.id));

export function formAllowsAnother(club: Club, form: ClubForm, memberId: string, at = Date.now()) {
  const responses = form.responses.filter(response => response.memberId === memberId);
  const latest = responses.at(-1);
  if (!latest) return true;
  const work = assignedFormWork(club, form.id, memberId, at);
  return work ? assignmentAllowsAnother(work, memberId, formResponseKey(latest), responses.length) : form.settings?.oneResponse === false;
}
function formSettings(data: Record<string, unknown>, mode: FormMode, existing?: ClubForm, assignmentClose?: number) {
  const enteredTitle = formText(data.title, formLimits.title, "Nhập tiêu đề Form hợp lệ.", data.draft !== true);
  const title = data.draft === true || (existing && !existing.draft && existing.title === enteredTitle)
    ? enteredTitle : vietnameseUppercase(enteredTitle);
  requireForm(title.length <= formLimits.title, "Tiêu đề Form quá dài.");
  const description = formText(data.description, formLimits.description, "Mô tả Form quá dài.", false);
  const opensAt = parseVietnamDateTime(data.opensAt);
  const endsAt = parseVietnamDateTime(data.endsAt);
  requireForm((opensAt === undefined || Number.isFinite(opensAt)) && (endsAt === undefined || Number.isFinite(endsAt)),
    "Chọn ngày và giờ hợp lệ.");
  requireForm(opensAt === undefined || endsAt === undefined || opensAt < endsAt, "Giờ đóng phải sau giờ mở Form.");
  requireForm(assignmentClose === undefined || opensAt === undefined || opensAt < assignmentClose,
    "Giờ mở Form phải trước giờ đóng bài tập đã liên kết.");
  const descriptionEmphasis = parseWorkEmphasis(data.description, data.descriptionEmphasis);
  return { title, description, descriptionEmphasis, opensAt, endsAt, showResults: mode === "quiz" && data.showResults !== false };
}

function meetingFormAttendance(club: Club, weekId: unknown, at: number, config: {
  mode: FormMode; questions: readonly FormQuestion[]; threshold: unknown;
  settings?: AdvancedFormSettings; opensAt?: number; previousWeek?: string;
}): NonNullable<ClubForm["attendance"]> {
  const { mode, questions, threshold, settings, opensAt, previousWeek } = config;
  requireForm(!settings?.anyone && settings?.recordName !== false && !settings?.practice,
    "Form ghi nhận tham gia họp cần tài khoản trong Đội và ghi tên người nộp.");
  const meeting = club.weeks.find(week => week.id === weekId);
  const existingMeeting = previousWeek !== undefined && previousWeek === weekId;
  requireForm(meeting && meetingSlipPolicyApplies(meeting.meetingDate) && !meeting.cancelled &&
    (existingMeeting || canChangeScoreThrough(addDays(meeting.id, 6), new Date(at))), "Chọn buổi họp từ tháng 12/2026 còn hạn ghi điểm.");
  requireForm(mode === "quiz" && typeof threshold === "number" && Number.isInteger(threshold) &&
    (settings?.passRules?.length || (threshold > 0 && threshold <= autoQuestionCount(questions))),
    "Chọn số câu đúng hoặc điều kiện điểm để ghi nhận tham gia họp.");
  requireForm(existingMeeting || opensAt === undefined || opensAt < scoreChangeCutoff(addDays(meeting.id, 6)),
    "Giờ mở Form phải nằm trong hạn ghi điểm danh của buổi họp.");
  return { week: meeting.id, threshold };
}

function formDefinition(club: Club, data: Record<string, unknown>, at: number, existing?: ClubForm, assignmentClose?: number):
  Omit<ClubForm, "id" | "createdAt" | "responses"> {
  const kind = data.kind === undefined ? existing?.kind : readFormKind(data.kind);
  const newSlip = kind === "attendance" && (!existing || existing.draft || existing.kind !== "attendance");
  const audience = newSlip ? "meeting" : data.audience;
  const mode = data.mode ?? "quiz";
  requireForm(mode === "quiz" || mode === "survey", "Chọn loại Form hợp lệ.");
  requireForm(!newSlip || mode === "quiz", "Phiếu điểm danh cần câu hỏi có chấm điểm.");
  requireForm(isWorkAudience(audience), "Chọn đối tượng nhận Form.");
  const knownImages = availableQuestionImages(club, data, existing?.questions);
  const questions = parseFormQuestions(data.questions, mode, knownImages, data.draft === true);
  const settings = formSettings(data, mode, existing, assignmentClose);
  const advanced = parseAdvancedFormSettings(data.settings, questions, mode === "quiz");
  const committees = audience === "committees" ? selectedWorkCommittees(data.committees) : undefined;
  const byMeeting = isMeetingAudience(audience);
  let people = byMeeting ? [] : workGroupMembers(club.members, committees);
  const recipientWeek = byMeeting && typeof data.week === "string" ? data.week : undefined;
  const meetingRecipients = byMeeting ? meetingWorkRecipients(club.members, club.weeks, audience, recipientWeek, existing) : undefined;
  if (byMeeting) {
    requireForm(meetingRecipients, "Chọn buổi họp đã đặt lịch và chưa hủy");
    requireForm(!advanced?.anyone, "Form này chỉ gửi cho người nhận thuộc nhóm đã chọn.");
  }
  let attendance: ClubForm["attendance"];
  const defaultAttendance = data.useAttendance === undefined && mode === "quiz" && defaultsToMeetingAttendance(audience);
  if (byMeeting && (newSlip || (kind === "attendance" && !!existing?.attendance) || data.useAttendance === true || defaultAttendance)) {
    attendance = meetingFormAttendance(club, recipientWeek, at, {
      mode, questions, threshold: data.threshold, settings: advanced, opensAt: settings.opensAt, previousWeek: existing?.attendance?.week,
    });
  }
  if (audience === "members") {
    const { recipients } = data;
    requireForm(Array.isArray(recipients) && (recipients.length > 0 || data.draft === true || advanced?.anyone) && recipients.every(id => typeof id === "string"),
      "Chọn ít nhất một thành viên nhận Form.");
    const selected = new Set<string>(recipients);
    people = people.filter(member => selected.has(member.id));
    requireForm(people.length === selected.size, "Có thành viên đã ngừng hoạt động hoặc chưa có tài khoản.");
  }
  const recipients = meetingRecipients ?? people.map(person => person.id);
  requireForm(byMeeting || recipients.length > 0 || advanced?.anyone || data.draft === true,
    "Không có thành viên phù hợp để nhận Form.");
  return { ...settings, mode, kind, audience, committees, recipientWeek, questions, attendance, settings: advanced,
    draft: data.draft === true ? true : undefined, recipients };
}

function updateQuestionWording(form: ClubForm, raw: unknown): FormQuestion[] {
  if (raw === undefined) return form.questions;
  requireForm(Array.isArray(raw) && raw.length === form.questions.length, "Giữ nguyên số câu hỏi khi đã có người làm bài.");
  return form.questions.map((question, index) => {
    const row = raw[index];
    requireForm(row && typeof row === "object" && !Array.isArray(row), "Nội dung câu hỏi không hợp lệ.");
    const prompt = formText(row.prompt, formLimits.question, `Câu ${index + 1} cần nội dung hợp lệ.`);
    const promptEmphasis = parseWorkEmphasis(row.prompt, row.promptEmphasis);
    requireForm(Array.isArray(row.options) && row.options.length === question.options.length,
      "Giữ nguyên số phương án khi đã có người làm bài.");
    const options = row.options.map((value: unknown) => formText(value, formLimits.option, "Phương án trống hoặc quá dài."));
    requireForm(new Set(options.map((value: string) => value.normalize("NFC").replace(/\s+/g, " ").toLocaleLowerCase("vi"))).size === options.length,
      "Các phương án của một câu phải khác nhau.");
    return { ...question, prompt, promptEmphasis, options };
  });
}

function acceptFormResponses(form: ClubForm, data: Record<string, unknown>, at: number) {
  if (data.acceptResponses === false) form.closedAt ??= at;
  if (data.acceptResponses === true) delete form.closedAt;
}

function notifyFormRecipients(club: Club, actorId: string | undefined, form: ClubForm, members: string[], at: number) {
  appendActivityNotices(club, actorId, members.map(memberId => ({
    kind: "activity", memberId, title: (form.kind === "attendance" ? "Phiếu điểm danh · " : "Form mới · ") + form.title,
    body: form.attendance ? "Hoàn thành phiếu để ghi nhận kết quả họp" : "Bạn có Form mới cần trả lời",
    target: { area: "form", formId: form.id },
  })), at);
}

export function syncMeetingFormRecipients(club: Club, at = Date.now()) {
  const changedForms = new Map<string, Set<string>>();
  const now = new Date(at);
  for (const form of club.forms ?? []) {
    if (form.draft || !isMeetingAudience(form.audience)) continue;
    if (formClosure(form, at)) continue;
    const assignment = linkedAssignment(club, form.id);
    const week = form.recipientWeek ?? form.attendance?.week;
    const meeting = club.weeks.find(item => item.id === week);
    if (!meeting || !canChangeScoreThrough(addDays(meeting.id, 6), now)) continue;
    const current = meetingWorkRecipients(club.members, club.weeks, form.audience, week) ?? [];
    const next = new Set([
      ...current,
      ...(assignment?.recipients ?? []),
      ...form.responses.map(response => response.memberId),
      ...(form.sessions ?? []).map(session => session.memberId),
    ]);
    const previous = new Set(form.recipients);
    if (form.recipients.length === next.size && next.size === previous.size && [...next].every(memberId => previous.has(memberId))) continue;
    form.recipients = [...next];
    changedForms.set(form.id, next);
    notifyFormRecipients(club, form.authorId, form, form.recipients.filter(memberId => !previous.has(memberId)), at);
  }
  if (changedForms.size && club.activityNotices) {
    club.activityNotices = club.activityNotices.filter(notice =>
      notice.kind !== "activity" || notice.target.area !== "form" ||
      (changedForms.get(notice.target.formId)?.has(notice.memberId) ?? true));
  }
  return changedForms.size > 0;
}

function requireFormAdmin(actor: Member) {
  requireForm(actor.active && actor.role === "admin", "Chỉ BĐH được quản lý Form.");
}
export function publishClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireFormAdmin(actor);
  const { id } = data;
  requireForm(isNoticeId(id), "Mã Form không hợp lệ.");
  if (club.forms?.some(form => form.id === id)) return;
  const form: ClubForm = { id, ...formDefinition(club, data, at), createdAt: at, authorId: actor.id, responses: [] };
  acceptFormResponses(form, data, at);
  (club.forms ??= []).push(form);
  if (!form.draft) notifyFormRecipients(club, actor.id, form, form.recipients, at);
}
export function updateClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireFormAdmin(actor);
  const form = club.forms?.find(item => item.id === data.id);
  requireForm(form, "Không tìm thấy Form.");
  requireForm((data.version ?? 0) === (form.version ?? 0), "Form vừa được chỉnh sửa. Tải lại trước khi lưu.");
  const assignment = linkedAssignment(club, form.id);
  requireForm(data.draft !== true || form.draft, "Form đã đăng cần tiếp tục hiển thị.");
  const notified = form.draft ? [] : form.recipients;
  if (form.responses.length || form.sessions?.length) {
    const mode = formMode(form);
    const settings = parseAdvancedFormSettings(data.settings ?? form.settings, form.questions, mode === "quiz");
    requireForm(!isMeetingAudience(form.audience) || !settings?.anyone, "Form này chỉ gửi cho người nhận thuộc nhóm đã chọn.");
    requireForm(!assignment || (!settings?.anyone && settings?.recordName !== false), "Form gắn bài tập cần ghi tên người nộp trong Đội.");
    requireForm(!form.attendance || (!settings?.anyone && settings?.recordName !== false && !settings?.practice), "Form ghi nhận tham gia họp cần ghi tên người nộp trong Đội.");
    requireForm(data.questions === undefined, "Đã có người bắt đầu làm. Mở lại màn hình sửa để tiếp tục.");
    const questions = updateQuestionWording(form, data.questionWording);
    const info = formSettings(data, mode, form, assignment?.closesAt);
    let attendance = form.attendance;
    if (!attendance && data.useAttendance === true) {
      requireForm(defaultsToMeetingAttendance(form.audience) && form.settings?.recordName !== false && !form.settings?.practice,
        "Chỉ có thể thêm ghi nhận tham gia họp cho Form đã giao theo buổi họp và có ghi tên.");
      attendance = meetingFormAttendance(club, form.recipientWeek, at, {
        mode, questions, threshold: data.threshold, settings, opensAt: info.opensAt,
      });
    }
    Object.assign(form, info, { questions, settings, attendance, version: (form.version ?? 0) + 1 });
    acceptFormResponses(form, data, at);
    for (const memberId of new Set(form.responses.map(response => response.memberId))) refreshAttendance(club, form, memberId, at);
    return;
  }
  const previous = new Set(notified);
  const definition = formDefinition(club, data, at, form, assignment?.closesAt);
  requireForm(!assignment || assignment.recipients.every(memberId => definition.recipients.includes(memberId)),
    "Giữ người nhận bài tập đã liên kết với Form này.");
  requireForm(!assignment || (!definition.draft && !definition.settings?.anyone && definition.settings?.recordName !== false),
    "Form gắn bài tập cần ghi tên người nộp trong Đội.");
  Object.assign(form, definition);
  acceptFormResponses(form, data, at);
  form.version = (form.version ?? 0) + 1;
  const current = new Set(form.recipients);
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
    notice.kind !== "activity" || notice.target.area !== "form" || notice.target.formId !== form.id || current.has(notice.memberId));
  if (!form.draft) notifyFormRecipients(club, actor.id, form, form.recipients.filter(memberId => !previous.has(memberId)), at);
}

export function submitClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now(),
  answerHash?: string, options: { edit?: boolean; expired?: boolean; captureAt?: number } = {}): FormAnswerWrite | undefined {
  const form = club.forms?.find(record => record.id === data.id);
  requireForm(form && canRespondToForm(form, actor), "Bạn không có quyền trả lời Form này.");
  requireForm((data.version ?? 0) === (form.version ?? 0), "Form vừa được chỉnh sửa. Tải lại trước khi nộp.");
  const responseId = data.responseId;
  requireForm(responseId === undefined || isNoticeId(responseId) || (options.edit && responseId === actor.id), "Mã lượt làm bài không hợp lệ.");
  const owned = form.responses.filter(response => response.memberId === actor.id);
  requireForm(responseId === undefined || !form.responses.some(row => formResponseKey(row) === responseId && row.memberId !== actor.id),
    "Mã lượt làm bài đã được dùng.");
  const previous = owned.find(response => formResponseKey(response) === responseId) ?? (responseId === undefined ? owned[0] : undefined);
  const answers = parseFormAnswers(form.questions, data.answers, options.expired);
  if (previous && !options.edit) {
    const same = previous.answers ? JSON.stringify(previous.answers) === JSON.stringify(answers) : previous.answerHash === answerHash;
    requireForm(same, "Bạn đã nộp Form này.");
    return;
  }
  const effectiveAt = options.captureAt ?? at;
  const assignment = assignedFormWork(club, form.id, actor.id, effectiveAt);
  const closure = formClosure(form, effectiveAt, assignment?.closesAt);
  requireForm(!closure, closure === "assignment" ? formClosureLabel(closure) : "Form đã đóng.");
  if (options.edit) {
    requireForm(previous && form.settings?.editResponses === true, "Form chưa cho sửa câu trả lời.");
    requireForm(!form.settings?.duration, "Bài có giới hạn thời gian chỉ chỉnh được trong lúc làm.");
    requireForm(!assignment,
      "Form này tính lượt nộp cho bài tập. Hãy nộp một lượt mới nếu được phép.");
    requireForm(data.expectedEdit === (previous.editedAt ?? previous.submittedAt), "Câu trả lời vừa thay đổi. Tải lại trước khi sửa.");
  } else requireForm(formAllowsAnother(club, form, actor.id, at), "Bạn đã nộp Form này và hết lượt được phép nộp.");
  const session = form.sessions?.find(item => item.memberId === actor.id && item.id === responseId);
  if (!options.edit) {
    requireForm(session || !form.settings?.duration, "Bấm bắt đầu để mở lượt làm bài có giới hạn thời gian.");
    requireForm(options.expired || session?.deadline === undefined || at < session.deadline, "Lượt làm bài đã hết giờ.");
  }
  requireForm(form.opensAt === undefined || at >= form.opensAt, "Form chưa mở.");
  let correct = 0;
  let autoPoints = 0;
  const toGrade: number[] = [];
  const autoMarks = form.questions.map(() => 0);
  form.questions.forEach((question, index) => {
    if (correctFormAnswer(question, answers[index])) {
      correct++;
      autoMarks[index] = questionPoints(question);
      autoPoints += autoMarks[index];
    } else if (questionScore(question) === "manual" && answers[index] !== null) {
      toGrade.push(index);
    }
  });
  const files = answers.flatMap(answer => answer && !Array.isArray(answer) && typeof answer === "object" ? answer.files : []);
  const attempt = owned.reduce((latest, row) => Math.max(latest, row.attempt ?? 0), owned.length) + 1;
  const response: FormResponse = {
    id: previous?.id ?? (typeof responseId === "string" ? responseId : undefined), memberId: actor.id, correct,
    submittedAt: previous?.submittedAt ?? effectiveAt, attempt, ...(options.edit ? { editedAt: at } : {}), autoPoints, autoMarks,
    ...(files.length ? { files } : {}), ...(toGrade.length ? { toGrade } : {}),
    ...(answerHash ? { answerHash } : { answers }),
  };
  if (previous?.emailJob) response.emailJob = previous.emailJob;
  else if (!options.edit && form.settings?.email) {
    const author = club.members.find(member => member.id === form.authorId && member.active && member.role === "admin");
    const email = author?.email?.trim();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) response.emailJob = { to: email, title: form.title, createdAt: at };
  }
  if (previous && options.edit) form.responses[form.responses.indexOf(previous)] = response;
  else form.responses.push(response);
  if (session) form.sessions = form.sessions?.filter(item => item.id !== session.id);
  refreshAttendance(club, form, actor.id, at);
  return { formId: form.id, memberId: actor.id, answers, ...(response.id ? { responseKey: response.id } : {}),
    ...(options.edit || session?.answerHash ? { replace: true } : {}) };
}

export function deleteClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireFormAdmin(actor);
  const form = club.forms?.find(item => item.id === data.id);
  requireForm(form && data.confirm === form.id, "Xác nhận trước khi xóa Form.");
  const work = linkedAssignment(club, form.id);
  requireForm((data.confirmAssignment ?? null) === (work?.id ?? null),
    "Liên kết bài tập đã thay đổi. Mở lại Form để xác nhận.");
  if (work) {
    if (form.responses.some(response => work.recipients.includes(response.memberId))) {
      requireForm(data.deleteLinkedAssignment === true, "Bài tập liên kết đã có bài nộp. Mở lại để xác nhận xóa cả hai.");
      deleteClubAssignment(club, actor, { id: work.id, confirm: work.id });
    } else {
      delete work.formId;
      work.version = (work.version ?? 0) + 1;
    }
  }
  club.forms = club.forms!.filter(item => item !== form);
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
    notice.kind !== "activity" || notice.target.area !== "form" || notice.target.formId !== form.id);
  if (form.attendance) {
    const respondents = new Set(form.responses.map(response => response.memberId));
    const week = club.weeks.find(item => item.id === form.attendance?.week);
    for (const entry of week?.entries ?? []) {
      if (entry.formPassed && respondents.has(entry.memberId)) refreshAttendance(club, form, entry.memberId, at);
    }
  }
}

export function closeClubForm(club: Club, actor: Member, id: unknown, at = Date.now()) {
  requireFormAdmin(actor);
  const form = club.forms?.find(record => record.id === id);
  requireForm(form, "Không tìm thấy Form.");
  form.closedAt ??= at;
}
export function reopenClubForm(club: Club, actor: Member, id: unknown, at = Date.now()) {
  requireFormAdmin(actor);
  const form = club.forms?.find(record => record.id === id);
  requireForm(form, "Không tìm thấy Form.");
  requireForm(at < (formDueAt(form) ?? Infinity), "Đổi hạn nộp trong Sửa Form trước khi mở lại.");
  delete form.closedAt;
}
export function gradeClubForm(club: Club, actor: Member, data: Record<string, unknown>, publish = false) {
  requireFormAdmin(actor);
  const form = club.forms?.find(record => record.id === data.id);
  const response = form?.responses.findLast(record => data.responseId ? formAdminResponseId(form, record) === data.responseId :
    (form.settings?.recordName !== false && record.memberId === data.memberId));
  requireForm(form && formMode(form) === "quiz" && response, "Không tìm thấy bài làm cần chấm.");
  if (publish && data.marks === undefined) data = { ...data, marks: response.draftMarks ?? response.marks ?? {},
    feedback: response.draftFeedback ?? response.feedback ?? "" };
  if (data.expectedEdit !== undefined) requireForm(data.expectedEdit === (response.editedAt ?? response.submittedAt),
    "Thành viên vừa sửa bài. Tải lại trước khi chấm.");
  requireForm(data.marks && typeof data.marks === "object" && !Array.isArray(data.marks), "Điểm chấm không hợp lệ.");
  const marks: Record<number, number> = {};
  for (const [index, value] of Object.entries(data.marks)) {
    const number = Number(index);
    requireForm(String(number) === index && response.toGrade?.includes(number) && typeof value === "number" &&
      Number.isInteger(value) && value >= 0 && value <= questionPoints(form.questions[number]), "Điểm chấm phải nằm trong mức của câu hỏi.");
    marks[number] = value;
  }
  const feedback = formText(data.feedback, formLimits.description, "Nhận xét quá dài.", false);
  if (!publish && form.settings) {
    response.draftMarks = marks;
    response.draftFeedback = feedback;
    return;
  }
  response.marks = marks;
  response.feedback = feedback;
  if (publish) {
    requireForm(!response.toGrade?.some(index => marks[index] === undefined), "Chấm hết các câu trước khi công bố kết quả.");
    if (!response.published) appendActivityNotices(club, actor.id, formIsGuest(response.memberId) ? [] : [{
      kind: "activity", memberId: response.memberId, title: "Đã công bố kết quả · " + form.title,
      body: "Mở Form để xem điểm và phản hồi", target: { area: "form", formId: form.id },
    }], Date.now());
    response.published = true;
    response.publishedAt = Date.now();
    delete response.draftMarks;
    delete response.draftFeedback;
  }
  refreshAttendance(club, form, response.memberId);
}

export function formResult(form: ClubForm, response: FormResponse, admin: boolean): FormResult {
  const showAttempt = !admin || (form.settings?.recordName !== false && !formIsGuest(response.memberId));
  const attempt = !showAttempt ? undefined : response.attempt ??
    form.responses.slice(0, form.responses.indexOf(response) + 1).filter(row => row.memberId === response.memberId).length;
  const person: FormResult = {
    id: formResponseKey(response), memberId: response.memberId, submittedAt: response.submittedAt,
    ...(attempt ? { attempt, editedAt: response.editedAt } : {}),
    ...(response.published ? { published: true } : {}),
  };
  if (formMode(form) !== "quiz") return person;
  const score = responseScore(form, response);
  if (!admin && form.showResults === false && !response.published) return { ...person, pending: score.pending };
  const eligibleSlip = form.attendance && response.submittedAt < scoreChangeCutoff(addDays(form.attendance.week, 6))
    ? form.attendance : undefined;
  return {
    ...person, correct: response.correct, incorrect: autoQuestionCount(form.questions) - response.correct,
    points: score.points, pending: score.pending, ...(score.pass ? { pass: score.pass } : {}),
    ...(eligibleSlip && score.pass !== "pending" ? { attendancePassed: score.pass ? score.pass === "pass" : response.correct >= eligibleSlip.threshold } : {}),
    ...(response.feedback ? { feedback: response.feedback } : {}),
  };
}

function responseScore(form: ClubForm, response: FormResponse) {
  const marks = form.questions.map((question, index) => response.marks?.[index] ?? response.autoMarks?.[index] ??
    (response.answers && correctFormAnswer(question, response.answers[index]) ? questionPoints(question) : 0));
  const points = (response.autoPoints ?? response.correct) + Object.values(response.marks ?? {}).reduce((total, value) => total + value, 0);
  const pending = response.toGrade?.filter(index => response.marks?.[index] === undefined).length ?? 0;
  return { marks, points, pending, pass: passFormRules(form.settings?.passRules, marks, pending) };
}

export function officialFormResult(form: ClubForm, responses: readonly FormResponse[], admin: boolean): FormResult | undefined {
  const first = responses[0];
  const last = responses.at(-1);
  if (!first || !last) return;
  const method = form.settings?.method ?? "highest";
  const ranked = responses.map(response => ({ response, ...responseScore(form, response) }));
  const chosen = method === "first" ? first : method === "last" || method === "average" ? last
    : ranked.reduce((best, row) => row.points > best.points ? row : best).response;
  const result = formResult(form, chosen, admin);
  if ((!admin && form.showResults === false && (method === "average" || method === "highest") && responses.some(row => !row.published)))
    return { id: result.id, memberId: result.memberId, submittedAt: result.submittedAt, attempt: result.attempt, editedAt: result.editedAt };
  if (result.points === undefined) return result;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const scores = ranked.map(row => row.points);
  if (scores.length > 1 && (admin || form.showResults !== false || responses.every(row => row.published))) result.metrics = {
    first: scores[0], last: scores.at(-1)!, highest: Math.max(...scores),
    average: Number(mean(scores).toFixed(2)) };
  if (method === "average" && ranked.length > 1) {
    const marks = form.questions.map((_, index) => mean(ranked.map(row => row.marks[index])));
    const pending = ranked.reduce((count, row) => count + row.pending, 0);
    result.points = result.metrics!.average;
    result.correct = Number(mean(ranked.map(row => row.response.correct)).toFixed(2));
    result.incorrect = Number((autoQuestionCount(form.questions) - result.correct).toFixed(2));
    result.pending = pending;
    result.pass = passFormRules(form.settings?.passRules, marks, pending);
  } else if (method === "highest" && form.settings?.passRules?.length && ranked.some(row => row.pending)) result.pass = "pending";
  if (form.attendance && result.submittedAt < scoreChangeCutoff(addDays(form.attendance.week, 6))) result.attendancePassed = result.pass === "pending" ? undefined
    : result.pass ? result.pass === "pass" : (result.correct ?? 0) >= form.attendance.threshold;
  return result;
}

function refreshAttendance(club: Club, form: ClubForm, memberId: string, at = Date.now()) {
  if (!form.attendance || formIsGuest(memberId)) return;
  const week = club.weeks.find(item => item.id === form.attendance?.week);
  const member = club.members.find(item => item.id === memberId);
  const entry = week?.entries.find(item => item.memberId === memberId);
  if (!week || !entry || !member || !isMemberOnDate(member, week.meetingDate) || !meetingEligible(club, form, at)) return;
  entry.formPassed = (club.forms ?? []).some(item => item.attendance?.week === week.id &&
    officialFormResult(item, item.responses.filter(row => row.memberId === memberId), true)?.attendancePassed) || undefined;
}

export function formStoredKeys(club: Club) {
  const keys = new Set((club.forms ?? []).flatMap(form => [
    ...form.questions.flatMap(question => question.image ? [workFileKey(question.image.id)] : []),
    ...[...form.responses, ...(form.sessions ?? [])].flatMap(row => (row.files ?? []).map(file => workFileKey(file.id))),
  ]));
  for (const item of club.formTemplates ?? []) {
    keys.add(formTemplateKey(item.definitionId));
    for (const image of item.images) keys.add(workFileKey(image.id));
  }
  return keys;
}

export function formResponsesView(form: ClubForm, rows: FormResponse[], admin: boolean) {
  const result = (response: FormResponse) => {
    const value = formResult(form, response, admin);
    return admin && (form.settings?.recordName === false || formIsGuest(response.memberId)) ?
      { ...value, id: formAdminResponseId(form, response), memberId: "" } : value;
  };
  return rows.map(result);
}

export function clubFormsFor(club: Club, viewer: Member, at: number): ClubFormView[] {
  if (!viewer.active) return [];
  const admin = viewer.role === "admin";
  return (club.forms ?? []).filter(form => admin || (!form.draft && form.recipients.includes(viewer.id))).map(form => {
    const { questions, recipients, responses, sessions: _sessions, authorId: _author, ...summary } = form;
    const own = responses.filter(item => item.memberId === viewer.id);
    const response = own.at(-1);
    const assignmentClose = assignedFormWork(club, form.id, viewer.id, at)?.closesAt;
    const endsAt = admin ? form.endsAt : effectiveFormEnd(form, assignmentClose);
    const closure = formClosure(form, at, assignmentClose);
    const closed = !!form.draft || !!closure;
    const officialResults = admin ? [...new Set(responses.map(row => row.memberId))].flatMap(memberId => {
      const result = officialFormResult(form, responses.filter(row => row.memberId === memberId), true);
      return result ? [{ ...result, id: undefined, memberId: form.settings?.recordName === false || formIsGuest(memberId) ? "" : memberId }] : [];
    }) : undefined;
    return {
      ...summary, endsAt, mode: formMode(form), closed, closure, scheduled: !closed && form.opensAt !== undefined && at < form.opensAt,
      maxPoints: questions.reduce((total, q) => total + questionPoints(q), 0), autoCount: autoQuestionCount(questions),
      questions: questions.map(question => visibleFormQuestion(question, admin || form.settings?.practice === true)),
      ...(admin ? { recipients, results: formResponsesView(form, responses, true), officialResults,
        questionsLocked: responses.length > 0 || !!form.sessions?.length } : {}),
      ...(response ? { result: formResult(form, response, admin), history: formResponsesView(form, own, admin), official: officialFormResult(form, own, admin) } : {}),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
