import { addDays, isMemberOnDate, meetingSlipPolicyApplies, type Club, type Member } from "./club";
import { assignmentClosingTime, linkedAssignment } from "./club-assignments";
import {
  autoQuestionCount, correctFormAnswer, formLimits, formText, parseFormAnswers, parseFormQuestions, questionPoints,
  questionScore, requireForm, type FormAnswer, type FormMode, type FormQuestion,
} from "./form-questions";
import { isFormClosed, meetingEligible } from "./form-schedule";
import { isNoticeId } from "./notification-types";
import { canChangeScoreThrough, scoreChangeCutoff } from "./score-deadlines";
import { parseVietnamDateTime } from "./vietnam-date-time";
import { appendActivityNotices } from "./workspace-notifications";

export type FormAudience = "all" | "meeting" | "members";
export type FormResult = {
  memberId: string;
  submittedAt: number;
  correct?: number;
  points?: number;
  pending?: number;
  attendancePassed?: boolean;
  feedback?: string;
};
type FormResponse = {
  memberId: string;
  submittedAt: number;
  correct: number;
  answers?: FormAnswer[];
  answerHash?: string;
  autoPoints?: number;
  toGrade?: number[];
  marks?: Record<number, number>;
  feedback?: string;
};
export type ClubForm = {
  id: string;
  title: string;
  description: string;
  audience: FormAudience;
  mode?: FormMode;
  recipients: string[];
  questions: FormQuestion[];
  createdAt: number;
  opensAt?: number;
  endsAt?: number;
  closedAt?: number;
  showResults?: boolean;
  version?: number;
  attendance?: { week: string; threshold: number };
  responses: FormResponse[];
};
export type FormAnswerWrite = { formId: string; memberId: string; answers: FormAnswer[] };
export type ClubFormView = Omit<ClubForm, "recipients" | "responses" | "mode"> & {
  mode: FormMode;
  closed: boolean;
  scheduled: boolean;
  maxPoints: number;
  autoCount: number;
  result?: FormResult;
  recipients?: string[];
  results?: FormResult[];
};

export const canReceiveForm = (member: Member) => member.role === "member" && member.active && !!member.userId;
const formMode = (form: ClubForm): FormMode => form.mode ?? "quiz";

function linkedFormClosingTime(club: Club, formId: string, memberId: string) {
  const assignment = linkedAssignment(club, formId);
  return assignment?.recipients.includes(memberId) ? assignmentClosingTime(assignment) : undefined;
}
function formSettings(data: Record<string, unknown>, mode: FormMode, assignmentClose?: number) {
  const title = formText(data.title, formLimits.title, "Nhập tiêu đề Form hợp lệ.");
  const description = formText(data.description, formLimits.description, "Mô tả Form quá dài.", false);
  const opensAt = parseVietnamDateTime(data.opensAt);
  const endsAt = parseVietnamDateTime(data.endsAt);
  requireForm((opensAt === undefined || Number.isFinite(opensAt)) && (endsAt === undefined || Number.isFinite(endsAt)),
    "Chọn ngày và giờ hợp lệ.");
  requireForm(opensAt === undefined || endsAt === undefined || opensAt < endsAt, "Giờ đóng phải sau giờ mở Form.");
  requireForm(assignmentClose === undefined || opensAt === undefined || opensAt < assignmentClose,
    "Giờ mở Form phải trước giờ đóng bài tập đã liên kết.");
  return { title, description, opensAt, endsAt, showResults: mode === "quiz" && data.showResults !== false };
}

function formDefinition(club: Club, data: Record<string, unknown>, at: number, assignmentClose?: number):
  Omit<ClubForm, "id" | "createdAt" | "responses"> {
  const { audience } = data;
  const mode = data.mode ?? "quiz";
  requireForm(mode === "quiz" || mode === "survey", "Chọn loại Form hợp lệ.");
  requireForm(audience === "all" || audience === "meeting" || audience === "members", "Chọn đối tượng nhận Form.");
  const questions = parseFormQuestions(data.questions, mode);
  const settings = formSettings(data, mode, assignmentClose);
  let people = club.members.filter(canReceiveForm);
  let attendance: ClubForm["attendance"];
  if (audience === "meeting") {
    const meeting = club.weeks.find(week => week.id === data.week);
    requireForm(meeting && meetingSlipPolicyApplies(meeting.meetingDate) && !meeting.cancelled &&
      canChangeScoreThrough(addDays(meeting.id, 6), new Date(at)), "Chọn buổi họp từ tháng 12/2026 còn hạn ghi điểm.");
    const { threshold } = data;
    requireForm(mode === "quiz" && typeof threshold === "number" && Number.isInteger(threshold) && threshold > 0 &&
      threshold <= autoQuestionCount(questions), "Ngưỡng điểm danh phải nằm trong số câu tự chấm.");
    requireForm(settings.opensAt === undefined || settings.opensAt < scoreChangeCutoff(addDays(meeting.id, 6)),
      "Giờ mở Form phải nằm trong hạn ghi điểm danh của buổi họp.");
    const registered = new Set(meeting.entries.filter(entry =>
      entry.status === "attending" || (entry.status === "absent" && entry.excused)).map(entry => entry.memberId));
    people = people.filter(member => registered.has(member.id) && isMemberOnDate(member, meeting.meetingDate));
    attendance = { week: meeting.id, threshold };
  }
  if (audience === "members") {
    const { recipients } = data;
    requireForm(Array.isArray(recipients) && recipients.length > 0 && recipients.every(id => typeof id === "string"),
      "Chọn ít nhất một thành viên nhận Form.");
    const selected = new Set<string>(recipients);
    people = people.filter(member => selected.has(member.id));
    requireForm(people.length === selected.size, "Có thành viên đã ngừng hoạt động hoặc chưa có tài khoản.");
  }
  requireForm(people.length > 0, "Không có thành viên phù hợp để nhận Form.");
  return { ...settings, mode, audience, questions, attendance, recipients: people.map(person => person.id) };
}

function notifyFormRecipients(club: Club, actor: Member, form: ClubForm, members: string[], at: number) {
  appendActivityNotices(club, actor.id, members.map(memberId => ({
    kind: "activity", memberId, title: "Form mới · " + form.title,
    body: form.attendance ? "Trả lời Form để ghi nhận phiếu điểm danh" : "Bạn có Form mới cần trả lời",
    target: { area: "form", formId: form.id },
  })), at);
}

function requireFormAdmin(actor: Member) {
  requireForm(actor.active && actor.role === "admin", "Chỉ BĐH được quản lý Form.");
}
export function publishClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireFormAdmin(actor);
  const { id } = data;
  requireForm(isNoticeId(id), "Mã Form không hợp lệ.");
  if (club.forms?.some(form => form.id === id)) return;
  const form: ClubForm = { id, ...formDefinition(club, data, at), createdAt: at, responses: [] };
  (club.forms ??= []).push(form);
  notifyFormRecipients(club, actor, form, form.recipients, at);
}
export function updateClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireFormAdmin(actor);
  const form = club.forms?.find(item => item.id === data.id);
  requireForm(form, "Không tìm thấy Form.");
  requireForm((data.version ?? 0) === (form.version ?? 0), "Form vừa được chỉnh sửa. Tải lại trước khi lưu.");
  const assignment = linkedAssignment(club, form.id);
  const assignmentClose = assignment && assignmentClosingTime(assignment);
  if (form.responses.length) {
    Object.assign(form, formSettings(data, formMode(form), assignmentClose));
    return;
  }
  const previous = new Set(form.recipients);
  const definition = formDefinition(club, data, at, assignmentClose);
  requireForm(!assignment || assignment.recipients.every(memberId => definition.recipients.includes(memberId)),
    "Giữ người nhận bài tập đã liên kết với Form này.");
  Object.assign(form, definition);
  form.version = (form.version ?? 0) + 1;
  const current = new Set(form.recipients);
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice =>
    notice.kind !== "activity" || notice.target.area !== "form" || notice.target.formId !== form.id || current.has(notice.memberId));
  notifyFormRecipients(club, actor, form, form.recipients.filter(memberId => !previous.has(memberId)), at);
}

export function submitClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now(),
  answerHash?: string): FormAnswerWrite | undefined {
  const form = club.forms?.find(record => record.id === data.id);
  requireForm(canReceiveForm(actor) && form && form.recipients.includes(actor.id), "Bạn không có quyền trả lời Form này.");
  requireForm((data.version ?? 0) === (form.version ?? 0), "Form vừa được chỉnh sửa. Tải lại trước khi nộp.");
  const answers = parseFormAnswers(form.questions, data.answers);
  const previous = form.responses.find(response => response.memberId === actor.id);
  if (previous) {
    const same = previous.answers ? JSON.stringify(previous.answers) === JSON.stringify(answers) : previous.answerHash === answerHash;
    requireForm(same, "Bạn đã nộp Form này.");
    return;
  }
  requireForm(!isFormClosed(club, form, at), "Form đã đóng.");
  requireForm(form.opensAt === undefined || at >= form.opensAt, "Form chưa mở.");
  const assignmentClose = linkedFormClosingTime(club, form.id, actor.id);
  requireForm(assignmentClose === undefined || at < assignmentClose, "Bài tập đã hết hạn nộp.");
  let correct = 0;
  let autoPoints = 0;
  const toGrade: number[] = [];
  form.questions.forEach((question, index) => {
    if (correctFormAnswer(question, answers[index])) {
      correct++;
      autoPoints += questionPoints(question);
    } else if (questionScore(question) === "manual" && answers[index] !== null) {
      toGrade.push(index);
    }
  });
  form.responses.push({
    memberId: actor.id, correct, submittedAt: at, autoPoints, ...(toGrade.length ? { toGrade } : {}),
    ...(answerHash ? { answerHash } : { answers }),
  });
  if (form.attendance && correct >= form.attendance.threshold) {
    const meeting = club.weeks.find(week => week.id === form.attendance?.week);
    const entry = meeting?.entries.find(entry => entry.memberId === actor.id);
    if (entry && meeting && isMemberOnDate(actor, meeting.meetingDate)) entry.formPassed = true;
  }
  return { formId: form.id, memberId: actor.id, answers };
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
  requireForm((form.endsAt === undefined || at < form.endsAt) && meetingEligible(club, form, at), "Form đã hết hạn nhận bài.");
  delete form.closedAt;
}
export function gradeClubForm(club: Club, actor: Member, data: Record<string, unknown>) {
  requireFormAdmin(actor);
  const form = club.forms?.find(record => record.id === data.id);
  const response = form?.responses.find(record => record.memberId === data.memberId);
  requireForm(form && formMode(form) === "quiz" && response, "Không tìm thấy bài làm cần chấm.");
  requireForm(data.marks && typeof data.marks === "object" && !Array.isArray(data.marks), "Điểm chấm không hợp lệ.");
  const marks: Record<number, number> = {};
  for (const [index, value] of Object.entries(data.marks)) {
    const number = Number(index);
    requireForm(String(number) === index && response.toGrade?.includes(number) && typeof value === "number" &&
      Number.isInteger(value) && value >= 0 && value <= questionPoints(form.questions[number]), "Điểm chấm phải nằm trong mức của câu hỏi.");
    marks[number] = value;
  }
  response.marks = marks;
  response.feedback = formText(data.feedback, formLimits.description, "Nhận xét quá dài.", false);
}

export function formResult(form: ClubForm, response: FormResponse, admin: boolean): FormResult {
  const person: FormResult = {
    memberId: response.memberId, submittedAt: response.submittedAt,
    ...(form.attendance ? { attendancePassed: response.correct >= form.attendance.threshold } : {}),
  };
  if (formMode(form) !== "quiz" || (!admin && form.showResults === false)) return person;
  return {
    ...person, correct: response.correct,
    points: (response.autoPoints ?? response.correct) + Object.values(response.marks ?? {}).reduce((total, points) => total + points, 0),
    pending: response.toGrade?.filter(index => response.marks?.[index] === undefined).length ?? 0,
    ...(response.feedback ? { feedback: response.feedback } : {}),
  };
}

export function clubFormsFor(club: Club, viewer: Member, at: number): ClubFormView[] {
  if (!viewer.active) return [];
  const admin = viewer.role === "admin";
  return (club.forms ?? []).filter(form => admin || form.recipients.includes(viewer.id)).map(form => {
    const { questions, recipients, responses, ...summary } = form;
    const response = responses.find(item => item.memberId === viewer.id);
    const cutoff = admin ? undefined : linkedFormClosingTime(club, form.id, viewer.id);
    const endsAt = cutoff === undefined ? form.endsAt : Math.min(form.endsAt ?? cutoff, cutoff);
    const closed = isFormClosed(club, form, at) || (cutoff !== undefined && at >= cutoff);
    return {
      ...summary, endsAt, mode: formMode(form), closed, scheduled: !closed && form.opensAt !== undefined && at < form.opensAt,
      maxPoints: questions.reduce((total, q) => total + questionPoints(q), 0), autoCount: autoQuestionCount(questions),
      questions: admin ? questions : questions.map(({ correct: _correct, correctOptions: _options, acceptedAnswers: _accepted, ...question }) => question),
      ...(admin ? { recipients, results: responses.map(item => formResult(form, item, true)) } : {}),
      ...(response ? { result: formResult(form, response, admin) } : {}),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
