import type { Club, Member } from "./club";
import { autoQuestionCount, formLimits, formText, parseFormQuestions, readFormKind, requireForm, type FormKind, type FormMode, type FormQuestion } from "./form-questions";
import { parseAdvancedFormSettings, type AdvancedFormSettings } from "./form-settings";
import { isNoticeId } from "./notification-types";
import { AuthError } from "./password";
import type { WorkFile } from "./work-files";
import { parseWorkEmphasis, type WorkEmphasis } from "./work-emphasis";

export type FormTemplateContent = {
  title: string;
  description: string;
  descriptionEmphasis?: WorkEmphasis;
  mode: FormMode;
  kind?: FormKind;
  questions: FormQuestion[];
  showResults: boolean;
  settings?: AdvancedFormSettings;
  threshold?: number;
};
export type SavedFormTemplate = FormTemplateContent & { id: string; version: number };
export type FormTemplateSummary = { id: string; title: string; mode: FormMode; kind?: FormKind; questionCount: number; savedAt: number; version: number };
export type FormTemplateRecord = FormTemplateSummary & {
  definitionId: string; images: WorkFile[]; authorId: string; operationId: string;
};

export const formTemplateKey = (definitionId: string) => `club-form-templates/${definitionId}.json`;

export function requireTemplateAdmin(member?: Member): asserts member is Member {
  if (!member || !member.active || member.role !== "admin") throw new AuthError("Chỉ BĐH được dùng thư viện Form", 403);
}

export function templateSummaries(club: Club): FormTemplateSummary[] {
  return (club.formTemplates ?? []).map(({ id, title, mode, kind, questionCount, savedAt, version }) =>
    ({ id, title, mode, ...(kind ? { kind } : {}), questionCount, savedAt, version: version ?? 0 }))
    .sort((a, b) => b.savedAt - a.savedAt || a.title.localeCompare(b.title, "vi"));
}

export function questionImages(questions: readonly FormQuestion[]) {
  return new Map(questions.flatMap(q => q.image ? [[q.image.id, q.image] as const] : []));
}

export function availableQuestionImages(club: Club, data: Record<string, unknown>, existing: readonly FormQuestion[] = []) {
  const images = questionImages(existing);
  if (data.sourceTemplateId !== undefined) {
    const source = club.formTemplates?.find(item => item.id === data.sourceTemplateId);
    requireForm(source, "Mẫu đã thay đổi, mở lại từ thư viện Form");
    for (const image of source.images) images.set(image.id, image);
  }
  for (const file of (data.workImages ?? []) as WorkFile[]) images.set(file.id, file);
  if (Array.isArray(data.questions)) for (const question of data.questions) {
    if (question?.imageId) requireForm(images.has(question.imageId), "Ảnh minh họa đã thay đổi, vui lòng chọn lại");
  }
  return images;
}

export function formTemplateContent(club: Club, member: Member | undefined, data: Record<string, unknown>): FormTemplateContent {
  requireTemplateAdmin(member);
  const mode = data.mode;
  requireForm(mode === "quiz" || mode === "survey", "Chọn loại Form hợp lệ");
  const kind = readFormKind(data.kind);
  requireForm(kind === undefined || mode === "quiz", "Phiếu điểm danh cần câu hỏi có chấm điểm.");
  const title = formText(data.title, formLimits.title, "Nhập tiêu đề để lưu mẫu Form");
  const description = formText(data.description, formLimits.description, "Mô tả Form quá dài", false);
  const source = data.sourceFormId === undefined ? undefined : club.forms?.find(form => form.id === data.sourceFormId);
  requireForm(data.sourceFormId === undefined || source, "Form nguồn đã thay đổi, hãy mở lại bài tập");
  const questions = parseFormQuestions(data.questions, mode, availableQuestionImages(club, data, source?.questions), true);
  const settings = parseAdvancedFormSettings(data.settings, questions, mode === "quiz");
  if (settings) delete settings.anyone;
  const threshold = data.threshold;
  requireForm(threshold === undefined || (mode === "quiz" && typeof threshold === "number" && Number.isInteger(threshold) &&
    threshold >= 0 && threshold <= autoQuestionCount(questions)), "Kiểm tra lại số câu đúng để ghi nhận tham gia họp");
  const descriptionEmphasis = parseWorkEmphasis(data.description, data.descriptionEmphasis);
  return { title, description, descriptionEmphasis, mode, kind, questions, settings, showResults: mode === "quiz" && data.showResults !== false, threshold };
}

// The body is written to a fresh immutable object before the metadata changes in the club transaction.
export function recordFormTemplate(club: Club, member: Member | undefined, data: Record<string, unknown>, definitionId: string, at = Date.now()) {
  requireTemplateAdmin(member);
  const { id, operationId, version } = data;
  requireForm(isNoticeId(id) && isNoticeId(operationId), "Mã lưu mẫu Form không hợp lệ");
  const current = club.formTemplates?.find(item => item.id === id);
  if (current?.operationId === operationId) return;
  if (version !== (current?.version ?? 0)) throw new AuthError("Mẫu vừa được cập nhật, hãy mở lại thư viện", 409);
  const content = formTemplateContent(club, member, data);
  const record: FormTemplateRecord = { id, operationId, version: (current?.version ?? 0) + 1, authorId: current?.authorId ?? member.id,
    title: content.title, mode: content.mode, kind: content.kind, questionCount: content.questions.length, savedAt: at, definitionId,
    images: [...questionImages(content.questions).values()] };
  if (current) Object.assign(current, record);
  else (club.formTemplates ??= []).push(record);
}

// Match the library shown in the confirmation, even if another BĐH account saves a template concurrently.
export function deleteFormTemplates(club: Club, member: Member | undefined, data: Record<string, unknown>) {
  requireTemplateAdmin(member);
  const library = club.formTemplates ?? [];
  const requested = data.templates;
  requireForm(Array.isArray(requested) && requested.length > 0 && requested.every(item =>
    item && isNoticeId(item.id) && Number.isInteger(item.version)), "Chọn mẫu cần xóa");
  const versions = new Map<string, number>(requested.map(item => [item.id, item.version]));
  const stale = new AuthError("Thư viện đã thay đổi, hãy mở lại để xác nhận xóa", 409);
  if (versions.size !== requested.length || (data.all === true && library.length !== versions.size)) throw stale;
  const current = library.filter(item => versions.has(item.id));
  if (current.length !== versions.size || current.some(item => (item.version ?? 0) !== versions.get(item.id))) throw stale;
  club.formTemplates = library.filter(item => !versions.has(item.id));
}
