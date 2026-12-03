export const formLimits = {
  title: 100, description: 1000, questions: 30, question: 300, options: 10, option: 120, text: 2000, section: 100,
};
export const formQuestionTypes = ["choice", "multiple", "text", "rating", "date", "ranking"] as const;
export type FormQuestionType = typeof formQuestionTypes[number];
export type FormMode = "survey" | "quiz";
export type FormAnswer = number | string | number[] | null;
export type FormQuestion = {
  type?: FormQuestionType;
  prompt: string;
  options: string[];
  required?: boolean;
  section?: string;
  longAnswer?: boolean;
  scale?: number;
  score?: "auto" | "manual";
  points?: number;
  correct?: number;
  correctOptions?: number[];
  acceptedAnswers?: string[];
};

export function requireForm(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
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
export const hasOptions = (type: FormQuestionType) => type === "choice" || type === "multiple" || type === "ranking";
const optionNumber = (value: unknown, count: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count;
const normalize = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
export function validFormDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utc = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === date;
}

export function parseFormQuestions(input: unknown, mode: FormMode): FormQuestion[] {
  requireForm(Array.isArray(input) && input.length >= 1 && input.length <= formLimits.questions,
    `Thêm từ 1 đến ${formLimits.questions} câu hỏi.`);
  return input.map((raw, index) => {
    const label = `Câu ${index + 1}`;
    requireForm(raw && typeof raw === "object" && !Array.isArray(raw), label + " không hợp lệ.");
    const type = raw.type ?? "choice";
    requireForm(formQuestionTypes.includes(type), label + " có loại câu hỏi không hợp lệ.");
    const question: FormQuestion = {
      type, prompt: formText(raw.prompt, formLimits.question, label + " cần nội dung hợp lệ."), options: [],
      ...(raw.required === false ? { required: false } : {}),
      ...(raw.longAnswer === true && type === "text" ? { longAnswer: true } : {}),
    };
    const section = formText(raw.section, formLimits.section, label + " có tiêu đề phần quá dài.", false);
    if (section) question.section = section;
    if (hasOptions(type)) {
      requireForm(Array.isArray(raw.options) && raw.options.length >= 2 && raw.options.length <= formLimits.options,
        label + " cần ít nhất 2 phương án.");
      question.options = raw.options.map((value: unknown) => formText(value, formLimits.option, label + " có phương án trống hoặc quá dài."));
      requireForm(new Set(question.options.map(normalize)).size === question.options.length, label + " có phương án trùng nhau.");
    }
    if (type === "rating") {
      requireForm(Number.isInteger(raw.scale) && raw.scale >= 3 && raw.scale <= 10, label + " cần thang đánh giá từ 3 đến 10.");
      question.scale = raw.scale;
    }
    const score = mode === "quiz" ? raw.score ?? (raw.type === undefined ? "auto" : undefined) : undefined;
    requireForm(score === undefined || score === "auto" || score === "manual", label + " có cách chấm không hợp lệ.");
    if (!score) return question;
    const points = raw.points ?? 1;
    requireForm(typeof points === "number" && Number.isInteger(points) && points >= 1 && points <= 100, label + " cần mức điểm từ 1 đến 100.");
    question.score = score;
    question.points = points;
    if (score === "manual") return question;
    if (type === "choice" || type === "rating") {
      const valid = type === "choice" ? optionNumber(raw.correct, question.options.length) :
        Number.isInteger(raw.correct) && raw.correct >= 1 && raw.correct <= question.scale!;
      requireForm(valid, label + " cần chọn đáp án đúng.");
      question.correct = raw.correct;
    } else if (type === "multiple") {
      const values = raw.correctOptions;
      requireForm(Array.isArray(values) && values.length > 0 && values.every(value => optionNumber(value, question.options.length)),
        label + " cần chọn các đáp án đúng.");
      question.correctOptions = [...new Set<number>(values)].sort((a, b) => a - b);
    } else if (type === "text" || type === "date") {
      const keys = raw.acceptedAnswers;
      requireForm(Array.isArray(keys) && keys.length > 0 && keys.length <= 10, label + " cần đáp án để tự chấm.");
      const accepted = keys.map(key => formText(key, formLimits.option, label + " có đáp án không hợp lệ."));
      requireForm(type !== "date" || (accepted.length === 1 && validFormDate(accepted[0])), label + " cần một ngày đúng.");
      question.acceptedAnswers = [...new Map<string, string>(accepted.map(key => [normalize(key), key])).values()];
    } else requireForm(false, label + " có thể được chấm tay.");
    return question;
  });
}

export function parseFormAnswers(questions: FormQuestion[], raw: unknown): FormAnswer[] {
  requireForm(Array.isArray(raw) && raw.length === questions.length, "Kiểm tra lại các câu trả lời.");
  return questions.map((q, index) => {
    const label = `Câu ${index + 1}`;
    const answer: unknown = raw[index];
    const blank = answer === null || answer === undefined || (typeof answer === "string" && !answer.trim()) ||
      (Array.isArray(answer) && answer.length === 0);
    if (blank) {
      requireForm(q.required === false, label + " cần câu trả lời.");
      return null;
    }
    const type = questionType(q);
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
    if (type === "date") requireForm(validFormDate(value), label + " cần một ngày hợp lệ.");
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
  if (Array.isArray(answer)) return answer.map(choice => q.options[choice]).join(questionType(q) === "ranking" ? " → " : ", ");
  return typeof answer === "number" && questionType(q) === "choice" ? q.options[answer] ?? "" : String(answer);
}
