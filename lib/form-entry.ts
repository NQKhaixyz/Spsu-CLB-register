import type { Club, Member } from "./club";
import { assignedFormWork, assignmentDeadline, assignmentGradingPolicy, type AssignmentGradingPolicy } from "./club-assignments";
import { formAllowsAnother, formResponsesView, officialFormResult, type ClubForm, type FormResult } from "./club-forms";
import { formEntryDeadline } from "./form-attempts";
import { effectiveFormEnd, formClosure, type FormClosure } from "./form-schedule";
import { autoQuestionCount, questionPoints, visibleFormQuestion, type FormAnswer, type FormQuestion } from "./form-questions";
import type { AdvancedFormSettings } from "./form-settings";
import type { WorkEmphasis } from "./work-emphasis";

export type FormEntryView = {
  id: string;
  title: string;
  description: string;
  descriptionEmphasis?: WorkEmphasis;
  version: number;
  mode: "survey" | "quiz";
  questions: FormQuestion[];
  settings: AdvancedFormSettings;
  closed: boolean;
  closure?: FormClosure;
  scheduled: boolean;
  opensAt?: number;
  endsAt?: number;
  assignmentDueAt?: number;
  assignmentGradingPolicy?: AssignmentGradingPolicy;
  now: number;
  canStart: boolean;
  maxPoints: number;
  autoCount: number;
  session?: { id: string; deadline?: number; answers?: FormAnswer[]; progressId?: string };
  results: FormResult[];
  official?: FormResult;
};

export function formEntryView(club: Club, form: ClubForm, viewer: Member, now: number, answers?: FormAnswer[]): FormEntryView {
  const active = form.sessions?.find(row => row.memberId === viewer.id);
  const own = form.responses.filter(row => row.memberId === viewer.id);
  const assignment = assignedFormWork(club, form.id, viewer.id, now);
  const assignmentClose = assignment?.closesAt;
  const endsAt = effectiveFormEnd(form, assignmentClose);
  const closure = formClosure(form, now, assignmentClose);
  const closed = !!closure;
  const scheduled = !closed && form.opensAt !== undefined && now < form.opensAt;
  const limit = formEntryDeadline(form, active, assignmentClose);
  const settings = { ...form.settings };
  delete settings.email;
  if (assignment) {
    settings.editResponses = false;
    settings.hideAnother = false;
  }
  const assignmentDueAt = assignment && assignmentDeadline(assignment);
  const results = formResponsesView(form, own, false);
  if (assignmentDueAt !== undefined) {
    for (const result of results) {
      if (result.submittedAt >= assignmentDueAt) result.late = true;
    }
  }
  return {
    id: form.id, title: form.title, description: form.description, descriptionEmphasis: form.descriptionEmphasis,
    mode: form.mode ?? "quiz", version: form.version ?? 0,
    questions: form.questions.map(question => visibleFormQuestion(question, settings.practice === true)),
    settings, closed, closure, scheduled, canStart: !closed && !scheduled && formAllowsAnother(club, form, viewer.id, now),
    opensAt: form.opensAt, endsAt, assignmentDueAt, now,
    ...(assignment ? { assignmentGradingPolicy: assignmentGradingPolicy(assignment, viewer.id) } : {}),
    maxPoints: form.questions.reduce((total, question) => total + questionPoints(question), 0), autoCount: autoQuestionCount(form.questions),
    ...(active && !closed && !scheduled ? { session: { id: active.id, progressId: active.progressId,
      deadline: active.deadline !== undefined && Number.isFinite(limit) ? limit : undefined, answers } } : {}),
    results, official: officialFormResult(form, own, false),
  };
}
