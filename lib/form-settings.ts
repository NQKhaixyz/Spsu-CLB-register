import { formQuestionSections, formText, questionPoints, requireForm, type FormQuestion } from "./form-questions";

export const formMethods = ["highest", "first", "last", "average"] as const;
export type FormMethod = typeof formMethods[number];
export type FormPassRule = { minimum: number; questions?: number[] };
export type AdvancedFormSettings = {
  anyone?: boolean;
  recordName?: boolean;
  oneResponse?: boolean;
  practice?: boolean;
  duration?: number;
  shuffle?: "all" | "locked";
  lockFrom?: number;
  lockTo?: number;
  hideNumbers?: boolean;
  progress?: boolean;
  hideAnother?: boolean;
  thankYou?: string;
  saveResponses?: boolean;
  editResponses?: boolean;
  receipt?: boolean;
  email?: boolean;
  method?: FormMethod;
  passRules?: FormPassRule[];
};

export function parseAdvancedFormSettings(raw: unknown, questions: readonly FormQuestion[], quiz: boolean): AdvancedFormSettings | undefined {
  if (raw === undefined) return;
  requireForm(raw && typeof raw === "object" && !Array.isArray(raw), "Cài đặt Form không hợp lệ.");
  const data = raw as Record<string, unknown>;
  const result: AdvancedFormSettings = {};
  for (const key of ["anyone", "recordName", "oneResponse", "hideNumbers", "progress", "hideAnother", "saveResponses", "editResponses", "receipt", "email"] as const) {
    if (data[key] !== undefined) {
      requireForm(typeof data[key] === "boolean", "Cài đặt Form không hợp lệ.");
      result[key] = data[key];
    }
  }
  if (data.thankYou !== undefined) result.thankYou = formText(data.thankYou, 1000, "Lời cảm ơn vượt quá 1000 ký tự.", false);
  if (data.duration !== undefined && data.duration !== null && data.duration !== "") {
    requireForm(typeof data.duration === "number" && Number.isInteger(data.duration) && data.duration >= 1 && data.duration <= 300,
      "Thời lượng làm bài từ 1 đến 300 phút.");
    result.duration = data.duration;
  }
  if (data.shuffle === "all" || data.shuffle === "locked") result.shuffle = data.shuffle;
  if (result.shuffle === "locked") {
    const { lockFrom, lockTo } = data;
    requireForm(typeof lockFrom === "number" && typeof lockTo === "number" && Number.isInteger(lockFrom) && Number.isInteger(lockTo) &&
      lockFrom >= 1 && lockFrom <= lockTo && lockTo <= questions.length, "Kiểm tra lại khoảng câu cố định.");
    result.lockFrom = lockFrom;
    result.lockTo = lockTo;
  }
  if (quiz) {
    result.practice = data.practice === true;
    const method = data.method ?? "highest";
    requireForm(formMethods.some(item => item === method), "Chọn cách tổng hợp điểm hợp lệ.");
    result.method = method as FormMethod;
    if (data.passRules !== undefined) {
      requireForm(Array.isArray(data.passRules) && data.passRules.length <= questions.length + 1, "Kiểm tra lại các điều kiện đạt.");
      result.passRules = data.passRules.map(rule => {
        requireForm(rule && typeof rule === "object", "Điều kiện đạt không hợp lệ.");
        const { minimum } = rule;
        let selected: number[] | undefined;
        if (rule.questions !== undefined) {
          requireForm(Array.isArray(rule.questions) && rule.questions.length && rule.questions.every((index: unknown) =>
            typeof index === "number" && Number.isInteger(index) && index >= 0 && index < questions.length), "Chọn đúng câu hỏi cho điều kiện đạt.");
          selected = [...new Set<number>(rule.questions)];
        }
        const maximum = (selected ? selected.map(index => questions[index]) : questions).reduce((total, q) => total + questionPoints(q), 0);
        requireForm(typeof minimum === "number" && Number.isFinite(minimum) && minimum > 0 && minimum <= maximum,
          "Điểm tối thiểu của điều kiện vượt quá điểm tối đa.");
        return { minimum, ...(selected ? { questions: selected } : {}) };
      });
    }
  }
  return result;
}

export function passFormRules(rules: readonly FormPassRule[] | undefined, marks: readonly number[], pending: number) {
  if (!rules?.length) return;
  if (pending) return "pending" as const;
  return rules.every(({ minimum, questions }) => (questions ? questions.map(index => marks[index] ?? 0) : marks)
    .reduce((total, points) => total + points, 0) >= minimum) ? "pass" as const : "fail" as const;
}

export function shuffledIndices(length: number, seed: string, locked?: { from: number; to: number }) {
  const slots = Array.from({ length }, (_, index) => index);
  const move = slots.filter(index => !locked || index + 1 < locked.from || index + 1 > locked.to);
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  const random = [...move];
  for (let index = random.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const target = state % (index + 1);
    [random[index], random[target]] = [random[target], random[index]];
  }
  move.forEach((position, index) => { slots[position] = random[index]; });
  return slots;
}

export function formQuestionPages(questions: readonly FormQuestion[], settings?: AdvancedFormSettings, attempt?: string) {
  const sections = formQuestionSections(questions);
  return sections.map(section => {
    const { start, end } = section;
    const length = end - start;
    const lockFrom = Math.max(1, (settings?.lockFrom ?? 1) - start);
    const lockTo = Math.min(length, (settings?.lockTo ?? 1) - start);
    const locked = settings?.shuffle === "locked" && lockFrom <= lockTo ? { from: lockFrom, to: lockTo } : undefined;
    const order = settings?.shuffle && attempt
      ? shuffledIndices(length, sections.length === 1 ? attempt : `${attempt}/part/${start}`, locked)
      : Array.from({ length }, (_, index) => index);
    return { ...section, indices: order.map(index => start + index) };
  });
}
