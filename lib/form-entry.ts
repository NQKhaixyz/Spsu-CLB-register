import type { Club, Member } from "./club";
import { assignmentIsVisible, linkedAssignment } from "./club-assignments";
import { formAllowsAnother, formResponsesView, officialFormResult, type ClubForm, type FormResult } from "./club-forms";
import { formEntryDeadline } from "./form-attempts";
import { isFormClosed } from "./form-schedule";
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
  scheduled: boolean;
  opensAt?: number;
  endsAt?: number;
  now: number;
  canStart: boolean;
  maxPoints: number;
  autoCount: number;
  session?: { id: string; deadline?: number; answers?: FormAnswer[] };
  results: FormResult[];
  official?: FormResult;
};

export function formEntryView(club: Club, form: ClubForm, viewer: Member, now: number, answers?: FormAnswer[]): FormEntryView {
  const active = form.sessions?.find(row => row.memberId === viewer.id);
  const own = form.responses.filter(row => row.memberId === viewer.id);
  const endsAt = formEntryDeadline(club, form, viewer.id);
  const closed = isFormClosed(club, form, now) || endsAt <= now;
  const scheduled = !closed && form.opensAt !== undefined && now < form.opensAt;
  const limit = formEntryDeadline(club, form, viewer.id, active);
  const settings = { ...form.settings };
  delete settings.email;
  const assignment = linkedAssignment(club, form.id);
  if (assignment && assignmentIsVisible(assignment, now) && assignment.recipients.includes(viewer.id)) settings.editResponses = false;
  return {
    id: form.id, title: form.title, description: form.description, descriptionEmphasis: form.descriptionEmphasis,
    mode: form.mode ?? "quiz", version: form.version ?? 0,
    questions: form.questions.map(question => visibleFormQuestion(question, settings.practice === true)),
    settings, closed, scheduled, canStart: !closed && !scheduled && formAllowsAnother(club, form, viewer.id),
    opensAt: form.opensAt, endsAt: Number.isFinite(endsAt) ? endsAt : undefined, now,
    maxPoints: form.questions.reduce((total, question) => total + questionPoints(question), 0), autoCount: autoQuestionCount(form.questions),
    ...(active ? { session: { id: active.id, deadline: active.deadline !== undefined && Number.isFinite(limit) ? limit : undefined, answers } } : {}),
    results: formResponsesView(form, own, false), official: officialFormResult(form, own, false),
  };
}
