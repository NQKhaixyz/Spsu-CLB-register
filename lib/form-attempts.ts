import type { Club, Member } from "./club";
import { assignedFormWork } from "./club-assignments";
import { canRespondToForm, formAllowsAnother, formIsGuest, formResponseKey, submitClubForm,
  type ClubForm, type FormAnswerWrite, type FormSession } from "./club-forms";
import { effectiveFormEnd, formClosure, formClosureLabel } from "./form-schedule";
import { parseFormAnswers, type FormAnswer } from "./form-questions";
import { AuthError } from "./password";
import { isNoticeId } from "./notification-types";

export function guestFormMember(id: string): Member {
  return { id, userId: id, name: "Khách", studentId: "", role: "member", active: true,
    joined: "1970-01-01", availability: [], extraDuties: false };
}

export function formForEntry(club: Club, viewer: Member, id: string) {
  const form = club.forms?.find(item => item.id === id);
  if (!form || !canRespondToForm(form, viewer)) throw new AuthError("Không tìm thấy Form bạn có quyền trả lời.", 404);
  return form;
}

export function formEntryDeadline(form: ClubForm, session?: FormSession, assignmentClose?: number) {
  return Math.min(session?.deadline ?? Infinity, form.closedAt ?? Infinity, effectiveFormEnd(form, assignmentClose) ?? Infinity);
}

function requireOpenForm(form: ClubForm, at: number, assignmentClose?: number) {
  const closure = formClosure(form, at, assignmentClose);
  if (closure) throw new AuthError(formClosureLabel(closure), 409);
  if (form.opensAt !== undefined && at < form.opensAt) throw new AuthError("Form chưa mở.", 409);
}

export function startFormAttempt(club: Club, form: ClubForm, viewer: Member, id: string, at: number) {
  requireOpenForm(form, at, assignedFormWork(club, form.id, viewer.id, at)?.closesAt);
  const active = form.sessions?.find(session => session.memberId === viewer.id);
  if (active) return active;
  if (!formAllowsAnother(club, form, viewer.id, at)) throw new AuthError("Bạn đã nộp Form này và hết lượt được phép nộp.", 409);
  if (form.responses.some(row => formResponseKey(row) === id) || form.sessions?.some(row => row.id === id))
    throw new AuthError("Mã lượt làm bài đã được dùng.", 409);
  const deadline = form.settings?.duration ? at + form.settings.duration * 60_000 : undefined;
  const session: FormSession = { id, memberId: viewer.id, startedAt: at, ...(deadline !== undefined ? { deadline } : {}) };
  (form.sessions ??= []).push(session);
  return session;
}

export const formAnswerFiles = (answers: readonly FormAnswer[]) =>
  answers.flatMap(answer => answer && typeof answer === "object" && !Array.isArray(answer) ? answer.files : []);

export function checkFormProgress(session: FormSession, expected: unknown) {
  if (expected !== undefined && expected !== (session.progressId ?? null))
    throw new AuthError("Tiến độ đã thay đổi ở tab hoặc thiết bị khác. Mở lại Form để lấy bài đã lưu.", 409);
}

export function saveFormProgress(club: Club, form: ClubForm, viewer: Member, session: FormSession, raw: unknown, answerHash: string,
  at: number, progressId?: unknown): FormAnswerWrite {
  const assignmentClose = assignedFormWork(club, form.id, viewer.id, at)?.closesAt;
  requireOpenForm(form, at, assignmentClose);
  if (at >= formEntryDeadline(form, session, assignmentClose)) throw new AuthError("Lượt làm bài đã hết giờ.", 409);
  if (progressId !== undefined && !isNoticeId(progressId)) throw new AuthError("Mã lưu tiến độ không hợp lệ.");
  const answers = parseFormAnswers(form.questions, raw, true);
  session.answerHash = answerHash;
  session.progressId = typeof progressId === "string" ? progressId : crypto.randomUUID();
  session.files = formAnswerFiles(answers);
  return { formId: form.id, memberId: viewer.id, responseKey: session.id, answers, replace: true };
}

export async function readFormAnswers(db: D1Database, formId: string, responseKey: string): Promise<FormAnswer[] | undefined> {
  const row = await db.prepare("SELECT answers FROM club_form_answers WHERE form_id=? AND member_id=?")
    .bind(formId, responseKey).first<{ answers: string }>();
  if (row) return JSON.parse(row.answers) as FormAnswer[];
}

export async function settleExpiredFormAttempts(db: D1Database, club: Club, at: number) {
  let changed = false;
  for (const form of club.forms ?? []) {
    for (const session of form.sessions ?? []) {
      if (session.deadline === undefined) continue;
      const assignmentClose = assignedFormWork(club, form.id, session.memberId, at)?.closesAt;
      const deadline = formEntryDeadline(form, session, assignmentClose);
      if (at < deadline) continue;
      const viewer = club.members.find(person => person.id === session.memberId) ??
        (formIsGuest(session.memberId) ? guestFormMember(session.memberId) : undefined);
      const captureAt = deadline - 1;
      if (!viewer || !canRespondToForm(form, viewer) || captureAt < session.startedAt || formClosure(form, captureAt, assignmentClose) ||
        (form.opensAt !== undefined && captureAt < form.opensAt) || !formAllowsAnother(club, form, viewer.id, captureAt)) {
        form.sessions = form.sessions?.filter(item => item.id !== session.id);
        changed = true;
        continue;
      }
      const saved = session.answerHash ? await readFormAnswers(db, form.id, session.id) : undefined;
      const stored = Boolean(session.answerHash && saved);
      submitsSavedForm(club, form, viewer, session, saved ?? form.questions.map(() => null), captureAt, stored);
      changed = true;
    }
  }
  return changed;
}

function submitsSavedForm(club: Club, form: ClubForm, viewer: Member, session: FormSession, answers: FormAnswer[], captureAt: number, stored: boolean) {
  submitClubForm(club, viewer, { id: form.id, version: form.version ?? 0, responseId: session.id, answers }, captureAt,
    stored ? session.answerHash : undefined, { expired: true, captureAt });
}
