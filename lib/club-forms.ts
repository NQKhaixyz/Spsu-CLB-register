import { addDays, isMemberOnDate, meetingSlipPolicyApplies, type Club, type Member } from "./club";
import { isNoticeId } from "./notification-types";
import { canChangeScoreThrough } from "./score-deadlines";
import { appendActivityNotices } from "./workspace-notifications";

export const formLimits = { title: 100, description: 500, questions: 20, question: 240, options: 6, option: 100 };
export type FormAudience = "all" | "meeting" | "members";
type FormQuestion = { prompt: string; options: string[]; correct: number };
type FormResult = { memberId: string; correct: number; submittedAt: number };
type FormResponse = FormResult & { answers: number[] };
export type ClubForm = {
  id: string;
  title: string;
  description: string;
  audience: FormAudience;
  recipients: string[];
  questions: FormQuestion[];
  createdAt: number;
  closedAt?: number;
  attendance?: { week: string; threshold: number };
  responses: FormResponse[];
};

export type ClubFormView = Omit<ClubForm, "questions" | "recipients" | "responses"> & {
  closed: boolean;
  questions: (Omit<FormQuestion, "correct"> & { correct?: number })[];
  result?: FormResult;
  recipients?: string[];
  results?: FormResult[];
};

export const canReceiveForm = (member: Member) => member.role === "member" && member.active && !!member.userId;

function requireForm(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function formText(input: unknown, maximum: number, message: string, required = true) {
  const value = typeof input === "string" ? input.trim() : "";
  requireForm(value.length <= maximum && (!required || value.length > 0), message);
  return value;
}

function gradedQuestion(input: unknown): FormQuestion {
  requireForm(input && typeof input === "object" && !Array.isArray(input), "Câu hỏi không hợp lệ.");
  const { prompt, options, correct } = input as Record<string, unknown>;
  requireForm(Array.isArray(options) && options.length >= 2 && options.length <= formLimits.options,
    "Mỗi câu hỏi cần từ 2 đến 6 đáp án.");
  const choices = options.map(option => formText(option, formLimits.option, "Nhập nội dung cho từng đáp án."));
  requireForm(new Set(choices.map(choice => choice.normalize("NFC").toLocaleLowerCase("vi"))).size === choices.length,
    "Các đáp án trong mỗi câu phải khác nhau.");
  requireForm(typeof correct === "number" && Number.isInteger(correct) && correct >= 0 && correct < choices.length,
    "Chọn một đáp án đúng cho mỗi câu.");
  return { prompt: formText(prompt, formLimits.question, "Nhập nội dung cho từng câu hỏi."), options: choices, correct };
}

function isFormClosed(club: Club, form: ClubForm, at: number) {
  if (form.closedAt !== undefined) return true;
  if (!form.attendance) return false;
  const meeting = club.weeks.find(week => week.id === form.attendance?.week);
  return !meeting || !meetingSlipPolicyApplies(meeting.meetingDate) || meeting.cancelled ||
    !canChangeScoreThrough(addDays(meeting.id, 6), new Date(at));
}

export function publishClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  requireForm(actor.active && actor.role === "admin", "Chỉ BĐH có thể gửi Form.");
  const { id, audience, questions } = data;
  requireForm(isNoticeId(id), "Mã Form không hợp lệ.");
  if (club.forms?.some(form => form.id === id)) return;
  requireForm(audience === "all" || audience === "meeting" || audience === "members", "Chọn đối tượng nhận Form.");
  requireForm(Array.isArray(questions) && questions.length > 0 && questions.length <= formLimits.questions,
    "Form cần từ 1 đến 20 câu hỏi.");
  const graded = questions.map(gradedQuestion);
  const title = formText(data.title, formLimits.title, "Nhập tiêu đề Form hợp lệ.");
  const description = formText(data.description, formLimits.description, "Mô tả Form quá dài.", false);
  let people = club.members.filter(canReceiveForm);
  let attendance: ClubForm["attendance"];
  if (audience === "meeting") {
    const meeting = club.weeks.find(week => week.id === data.week);
    requireForm(meeting && meetingSlipPolicyApplies(meeting.meetingDate) && !meeting.cancelled &&
      canChangeScoreThrough(addDays(meeting.id, 6), new Date(at)), "Chọn buổi họp từ tháng 12/2026 còn hạn ghi điểm.");
    const { threshold } = data;
    requireForm(typeof threshold === "number" && Number.isInteger(threshold) && threshold > 0 && threshold <= graded.length,
      "Số câu đúng để đạt phiếu phải từ 1 đến tổng số câu hỏi.");
    const registered = new Set(meeting.entries.filter(entry =>
      entry.status === "attending" || (entry.status === "absent" && entry.excused)).map(entry => entry.memberId));
    people = people.filter(member => registered.has(member.id) && isMemberOnDate(member, meeting.meetingDate));
    attendance = { week: meeting.id, threshold };
  }
  if (audience === "members") {
    const { recipients } = data;
    requireForm(Array.isArray(recipients) && recipients.length > 0 && recipients.every(id => typeof id === "string"),
      "Chọn ít nhất một thành viên nhận Form.");
    const ids = new Set<string>(recipients);
    people = people.filter(member => ids.has(member.id));
    requireForm(people.length === ids.size, "Có thành viên đã ngừng hoạt động hoặc chưa có tài khoản.");
  }
  requireForm(people.length > 0, "Không có thành viên phù hợp để nhận Form.");
  (club.forms ??= []).push({
    id, title, description, audience, questions: graded, createdAt: at, attendance,
    recipients: people.map(person => person.id), responses: [],
  });
  appendActivityNotices(club, actor.id, people.map(person => ({
    kind: "activity", memberId: person.id, title: "Form mới · " + title,
    body: attendance ? "Trả lời Form để ghi nhận phiếu điểm danh" : "Bạn có Form mới cần trả lời",
    target: { area: "form", formId: id },
  })), at);
}

export function submitClubForm(club: Club, actor: Member, data: Record<string, unknown>, at = Date.now()) {
  const form = club.forms?.find(record => record.id === data.id);
  requireForm(canReceiveForm(actor) && form && form.recipients.includes(actor.id), "Bạn không có quyền trả lời Form này.");
  const { answers } = data;
  requireForm(Array.isArray(answers) && answers.length === form.questions.length &&
    answers.every((answer, index) => Number.isInteger(answer) && answer >= 0 && answer < form.questions[index].options.length),
    "Chọn đáp án cho tất cả câu hỏi.");
  const previous = form.responses.find(response => response.memberId === actor.id);
  if (previous) {
    requireForm(previous.answers.every((answer, index) => answer === answers[index]), "Bạn đã nộp Form này.");
    return;
  }
  requireForm(!isFormClosed(club, form, at), "Form đã đóng.");
  const correct = form.questions.filter((question, index) => question.correct === answers[index]).length;
  form.responses.push({ memberId: actor.id, correct, answers: [...answers], submittedAt: at });
  if (form.attendance && correct >= form.attendance.threshold) {
    const meeting = club.weeks.find(week => week.id === form.attendance?.week);
    const entry = meeting?.entries.find(entry => entry.memberId === actor.id);
    if (entry && meeting && isMemberOnDate(actor, meeting.meetingDate)) entry.formPassed = true;
  }
}

export function closeClubForm(club: Club, actor: Member, id: unknown, at = Date.now()) {
  requireForm(actor.active && actor.role === "admin", "Chỉ BĐH có thể đóng Form.");
  const form = club.forms?.find(record => record.id === id);
  requireForm(form, "Không tìm thấy Form.");
  form.closedAt ??= at;
}

export function clubFormsFor(club: Club, viewer: Member, at: number): ClubFormView[] {
  if (!viewer.active) return [];
  const admin = viewer.role === "admin";
  const resultOf = ({ memberId, correct, submittedAt }: FormResponse) => ({ memberId, correct, submittedAt });
  return (club.forms ?? []).filter(form => admin || form.recipients.includes(viewer.id)).map(form => {
    const { questions, recipients, responses, ...summary } = form;
    const response = responses.find(item => item.memberId === viewer.id);
    return {
      ...summary, closed: isFormClosed(club, form, at),
      questions: admin ? questions : questions.map(({ prompt, options }) => ({ prompt, options })),
      ...(admin ? { recipients, results: responses.map(resultOf) } : {}),
      ...(response ? { result: resultOf(response) } : {}),
    };
  }).sort((left, right) => right.createdAt - left.createdAt);
}
