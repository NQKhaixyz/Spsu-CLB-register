import { validIsoDate } from "./vietnam-date-time";
import type { WorkFile } from "./work-files";
import { parseWorkEmphasis, type WorkEmphasis } from "./work-emphasis";

export const formLimits = {
  title: 100, description: 1000, questions: 30, question: 1000, options: 10, option: 500, text: 2000, section: 100,
};
export const formQuestionTypes = ["choice", "multiple", "text", "rating", "date", "ranking", "upload", "likert"] as const;
export type FormQuestionType = typeof formQuestionTypes[number];
export type FormMode = "survey" | "quiz";
export type FormKind = "attendance";

export function formTypeLabel(form: { mode?: FormMode; kind?: FormKind; attendance?: unknown }) {
  if (form.kind === "attendance" || form.attendance) return "Phiếu điểm danh";
  return form.mode === "survey" ? "Khảo sát" : "Bài kiểm tra";
}
export type FormAnswer = number | string | number[] | { files: WorkFile[] } | null;
export type FormQuestion = {
  type?: FormQuestionType;
  prompt: string;
  promptEmphasis?: WorkEmphasis;
  options: string[];
  required?: boolean;
  section?: string;
  sectionDescription?: string;
  longAnswer?: boolean;
  scale?: number;
  score?: "auto" | "manual";
  points?: number;
  correct?: number;
  correctOptions?: number[];
  acceptedAnswers?: string[];
  image?: WorkFile;
  statements?: string[];
  explanation?: string;
  correctFeedback?: string;
  incorrectFeedback?: string;
  shuffleOptions?: boolean;
};

export function requireForm(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function readFormKind(value: unknown): FormKind | undefined {
  requireForm(value === undefined || value === "" || value === "attendance", "Chọn loại Form hợp lệ.");
  return value === "attendance" ? value : undefined;
}
export function formText(input: unknown, limit: number, message: string, required = true) {
  const value = typeof input === "string" ? input.trim() : "";
  requireForm(value.length <= limit && (!required || value.length > 0), message);
  return value;
}

export const questionType = (q: FormQuestion): FormQuestionType => q.type ?? "choice";
export const questionScore = (q: FormQuestion) => q.score ?? (q.type === undefined && typeof q.correct === "number" ? "auto" : undefined);
export const questionPoints = (q: FormQuestion) => questionScore(q) ? q.points ?? 1 : 0;
export const autoQuestionCount = (questions: readonly FormQuestion[]) => questions.filter(q => questionScore(q) === "auto").length;
export const hasOptions = (type: FormQuestionType) => type === "choice" || type === "multiple" || type === "ranking" || type === "likert";

export function formQuestionSections(questions: readonly FormQuestion[]) {
  const sections: { start: number; end: number; title?: string; description?: string }[] = [];
  for (const [index, question] of questions.entries()) {
    if (index !== 0 && question.section === undefined) continue;
    const previous = sections.at(-1);
    if (previous) previous.end = index;
    sections.push({ start: index, end: questions.length, title: question.section, description: question.sectionDescription });
  }
  return sections;
}

const optionNumber = (value: unknown, count: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count;
const normalize = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");

export function parseFormQuestions(input: unknown, mode: FormMode, images: ReadonlyMap<string, WorkFile> = new Map(), draft = false): FormQuestion[] {
  requireForm(Array.isArray(input) && input.length >= 1 && input.length <= formLimits.questions,
    `Thêm từ 1 đến ${formLimits.questions} câu hỏi.`);
  return input.map((raw, index) => {
    const label = `Câu ${index + 1}`;
    requireForm(raw && typeof raw === "object" && !Array.isArray(raw), label + " không hợp lệ.");
    const type = raw.type ?? "choice";
    requireForm(formQuestionTypes.includes(type), label + " có loại câu hỏi không hợp lệ.");
    const question: FormQuestion = {
      type, prompt: formText(raw.prompt, formLimits.question, label + " cần nội dung hợp lệ.", !draft), options: [],
      ...(raw.required === false ? { required: false } : {}),
      ...(raw.longAnswer === true && type === "text" ? { longAnswer: true } : {}),
    };
    const image = images.get(String(raw.imageId ?? ""));
    if (image) question.image = image;
    const emphasis = parseWorkEmphasis(raw.prompt, raw.promptEmphasis);
    if (emphasis) question.promptEmphasis = emphasis;
    const section = formText(raw.section, formLimits.section, label + " có tiêu đề phần quá dài.", false);
    if (section) {
      question.section = section;
      const description = formText(raw.sectionDescription, formLimits.description, label + " có mô tả phần quá dài.", false);
      if (description) question.sectionDescription = description;
    }
    if (hasOptions(type)) {
      requireForm(Array.isArray(raw.options) && raw.options.length >= 2 && raw.options.length <= formLimits.options,
        label + " cần ít nhất 2 phương án.");
      question.options = raw.options.map((value: unknown) => formText(value, formLimits.option, label + " có phương án trống hoặc quá dài.", !draft));
      requireForm(draft || new Set(question.options.map(normalize)).size === question.options.length, label + " có phương án trùng nhau.");
    }
    if (type === "rating") {
      requireForm(Number.isInteger(raw.scale) && raw.scale >= 3 && raw.scale <= 10, label + " cần thang đánh giá từ 3 đến 10.");
      question.scale = raw.scale;
    }
    if (type === "likert") {
      requireForm(Array.isArray(raw.statements) && raw.statements.length > 0 && raw.statements.length <= formLimits.options,
        label + " cần từ 1 đến 10 nhận định.");
      question.statements = raw.statements.map((statement: unknown) => formText(statement, formLimits.option, label + " có nhận định không hợp lệ.", !draft));
    }
    if (hasOptions(type) && raw.shuffleOptions === true) question.shuffleOptions = true;
    const score = mode === "quiz" ? raw.score ?? (raw.type === undefined ? "auto" : undefined) : undefined;
    requireForm(score === undefined || score === "auto" || score === "manual", label + " có cách chấm không hợp lệ.");
    if (!score) return question;
    const points = raw.points ?? 1;
    requireForm(typeof points === "number" && Number.isInteger(points) && points >= 1 && points <= 100, label + " cần mức điểm từ 1 đến 100.");
    question.score = score;
    question.points = points;
    for (const key of ["correctFeedback", "incorrectFeedback"] as const) {
      const content = formText(raw[key], 1000, label + " có lời giải hoặc phản hồi quá dài.", false);
      if (content) question[key] = content;
    }
    if (score === "manual") return question;
    if (type === "choice" || type === "rating") {
      const valid = type === "choice" ? optionNumber(raw.correct, question.options.length) :
        Number.isInteger(raw.correct) && raw.correct >= 1 && raw.correct <= question.scale!;
      requireForm(draft || valid, label + " cần chọn đáp án đúng.");
      if (valid) question.correct = raw.correct;
    } else if (type === "multiple" || type === "ranking") {
      const values = raw.correctOptions;
      if (draft && (!Array.isArray(values) || !values.length)) return question;
      requireForm(Array.isArray(values) && values.length > 0 && values.every(value => optionNumber(value, question.options.length)),
        label + " cần chọn các đáp án đúng.");
      requireForm(draft || type !== "ranking" || new Set(values).size === question.options.length && values.length === question.options.length,
        label + " cần thứ tự đúng cho tất cả phương án.");
      question.correctOptions = type === "ranking" ? [...values] : [...new Set<number>(values)].sort((a, b) => a - b);
    } else if (type === "text" || type === "date") {
      const keys = raw.acceptedAnswers;
      if (draft && (!Array.isArray(keys) || !keys.length)) return question;
      requireForm(Array.isArray(keys) && keys.length > 0 && keys.length <= 10, label + " cần đáp án để tự chấm.");
      const accepted = keys.map(key => formText(key, formLimits.option, label + " có đáp án không hợp lệ."));
      requireForm(type !== "date" || (accepted.length === 1 && validIsoDate(accepted[0])), label + " cần một ngày đúng.");
      question.acceptedAnswers = [...new Map<string, string>(accepted.map(key => [normalize(key), key])).values()];
    } else requireForm(false, label + " có thể được chấm tay.");
    return question;
  });
}

export function parseFormAnswers(questions: FormQuestion[], raw: unknown, incomplete = false): FormAnswer[] {
  requireForm(Array.isArray(raw) && raw.length === questions.length, "Kiểm tra lại các câu trả lời.");
  return questions.map((q, index) => {
    const label = `Câu ${index + 1}`;
    const answer: unknown = raw[index];
    const blank = answer === null || answer === undefined || (typeof answer === "string" && !answer.trim()) ||
      (Array.isArray(answer) && answer.length === 0);
    if (blank) {
      requireForm(incomplete || q.required === false, label + " cần câu trả lời.");
      return null;
    }
    const type = questionType(q);
    if (type === "upload") {
      requireForm(!!answer && typeof answer === "object" && "files" in answer && Array.isArray(answer.files) && answer.files.length > 0,
        label + " cần tệp đính kèm.");
      return { files: answer.files };
    }
    if (type === "likert") {
      requireForm(Array.isArray(answer) && answer.length === q.statements?.length &&
        answer.every(value => optionNumber(value, q.options.length)), label + " cần chọn mức độ cho mỗi nhận định.");
      return [...answer];
    }
    if (type === "choice") {
      requireForm(optionNumber(answer, q.options.length), "Chọn đáp án hợp lệ cho câu " + (index + 1) + ".");
      return answer;
    }
    if (type === "rating") {
      requireForm(typeof answer === "number" && Number.isInteger(answer) && answer >= 1 && answer <= q.scale!,
        label + " có mức đánh giá không hợp lệ.");
      return answer;
    }
    if (type === "multiple" || type === "ranking") {
      requireForm(Array.isArray(answer) && answer.length <= q.options.length &&
        answer.every(value => optionNumber(value, q.options.length)) && new Set(answer).size === answer.length, label + " có phương án không hợp lệ.");
      requireForm(type !== "ranking" || answer.length === q.options.length, label + " cần xếp đủ các phương án.");
      return type === "ranking" ? [...answer] : [...answer].sort((a, b) => a - b);
    }
    const value = formText(answer, type === "date" ? 10 : formLimits.text, label + " có câu trả lời không hợp lệ.");
    if (type === "date") requireForm(validIsoDate(value), label + " cần một ngày hợp lệ.");
    return value;
  });
}

export function correctFormAnswer(q: FormQuestion, answer: FormAnswer) {
  if (questionScore(q) !== "auto" || answer === null) return false;
  if (Array.isArray(answer)) return q.correctOptions?.length === answer.length && q.correctOptions.every((option, i) => option === answer[i]);
  if (typeof answer === "string") return !!q.acceptedAnswers?.some(key => normalize(key) === normalize(answer));
  return q.correct === answer;
}

export function formatFormAnswer(q: FormQuestion, answer: FormAnswer) {
  if (answer === null) return "";
  if (Array.isArray(answer)) return answer.map((choice, index) => q.type === "likert"
    ? `${q.statements?.[index]} · ${q.options[choice]}` : q.options[choice]).join(questionType(q) === "ranking" ? " → " : ", ");
  if (typeof answer === "object") return answer.files.map(file => file.name).join(", ");
  return typeof answer === "number" && questionType(q) === "choice" ? q.options[answer] ?? "" : String(answer);
}

export function correctQuestionAnswer(question: FormQuestion): FormAnswer {
  return question.correctOptions ?? question.correct ?? question.acceptedAnswers?.[0] ?? null;
}

export function visibleFormQuestion(question: FormQuestion, showKey: boolean) {
  const { explanation: _explanation, ...reviewable } = question;
  if (showKey) return reviewable;
  const { correct: _correct, correctOptions: _options, acceptedAnswers: _accepted,
    correctFeedback: _correctFeedback, incorrectFeedback: _incorrectFeedback, ...view } = reviewable;
  return view;
}
