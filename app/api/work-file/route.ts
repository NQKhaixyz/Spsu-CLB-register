import { env } from "cloudflare:workers";
import { assignmentIsVisible, canGradeAssignment, getAssignmentSubmission, linkedAssignment } from "../../../lib/club-assignments";
import { canRespondToForm, formResponseKey } from "../../../lib/club-forms";
import { formEntryIdentity } from "../../../lib/form-entry-auth";
import { findEvidenceAssignment } from "../../../lib/duty-evidence";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { isNoticeId } from "../../../lib/notification-types";
import { requireTemplateAdmin } from "../../../lib/form-templates";
import { AuthError } from "../../../lib/password";
import { privatePhotoHeaders } from "../../../lib/photo-upload";
import { workFileResponse } from "../../../lib/work-file-storage";

export const dynamic = "force-dynamic";
const denied = () => new AuthError("Không tìm thấy tệp.", 404);

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (!isNoticeId(id)) throw denied();
    const user = await getNativeUserWithClub(request);
    const formId = params.get("form");
    if (isNoticeId(formId)) {
      const identity = user ?? await formEntryIdentity(request, formId);
      if (!identity) throw denied();
      const form = identity.club.forms?.find(item => item.id === formId);
      const admin = identity.member.role === "admin";
      const attempt = params.get("attempt");
      const work = user ? linkedAssignment(user.club, formId) : undefined;
      const joinedWork = work && work.id === params.get("assignment");
      const record = form?.responses.find(row => formResponseKey(row) === attempt && (admin || row.memberId === identity.member.id ||
        (joinedWork && canGradeAssignment(work, identity.member, row.memberId))));
      const grading = !!record && joinedWork && canGradeAssignment(work, identity.member, record.memberId);
      if (!form || (!admin && !grading && !canRespondToForm(form, identity.member))) throw denied();
      const saved = form.sessions?.find(row => row.id === attempt && row.memberId === identity.member.id);
      const ownCanReview = form.settings?.saveResponses !== false || form.settings.receipt || form.settings.editResponses;
      const file = form.questions.find(question => question.image?.id === id)?.image ??
        (admin || grading || ownCanReview ? record?.files?.find(item => item.id === id) : undefined) ?? saved?.files?.find(item => item.id === id);
      if (!file || !env.BUCKET) throw denied();
      return await workFileResponse(env.BUCKET, file, params.get("download") === "1", params.get("preview") === "1");
    }
    if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
    const shiftId = params.get("dutyRecap");
    if (shiftId) {
      const memberId = params.get("member") ?? user.member.id;
      const shift = findEvidenceAssignment(user.club, user.member, { month: params.get("month") ?? "", shiftId, memberId });
      const assignment = shift?.assignments.find(row => row.memberId === memberId && row.result !== "cancelled");
      const file = assignment?.recap?.images?.find(image => image.id === id);
      if (!file || !env.BUCKET) throw denied();
      return await workFileResponse(env.BUCKET, file, params.get("download") === "1");
    }
    const templateId = params.get("template");
    if (templateId) {
      requireTemplateAdmin(user.member);
      const file = user.club.formTemplates?.find(template => template.id === templateId)?.images.find(image => image.id === id);
      if (!file || !env.BUCKET) throw denied();
      return await workFileResponse(env.BUCKET, file);
    }
    const work = user.club.clubAssignments?.find(item => item.id === params.get("assignment"));
    const admin = user.member.role === "admin";
    if (!work || (!admin && !canGradeAssignment(work, user.member) && (!assignmentIsVisible(work) || !work.recipients.includes(user.member.id)))) throw denied();
    const memberId = params.get("member") ?? user.member.id;
    const submissionId = params.get("submission") ?? undefined;
    const record = getAssignmentSubmission(user.club, user.member, work.id, memberId, submissionId);
    const draft = getAssignmentSubmission(user.club, user.member, work.id, memberId, undefined, true);
    const grader = canGradeAssignment(work, user.member, memberId);
    const personalGrades = grader || memberId === user.member.id ? [
      ...(work.grades ?? []), ...(grader ? work.gradeDrafts ?? [] : []),
    ].filter(item => item.memberId === memberId) : [];
    const solutions = work.formId ? [] : work.solution?.files ?? [];
    const file = [...(work.materials ?? []), ...solutions, ...(record?.files ?? []), ...(draft?.files ?? []),
      ...personalGrades.flatMap(grade => grade.files ?? [])].find(item => item.id === id);
    if (!file) throw denied();
    if (!env.BUCKET) throw new AuthError("Kho tệp chưa được kết nối.", 503);
    return await workFileResponse(env.BUCKET, file, params.get("download") === "1", params.get("preview") === "1");
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status, headers: privatePhotoHeaders });
    console.error("work-file", error);
    return Response.json({ error: "Chưa tải được tệp." }, { status: 500, headers: privatePhotoHeaders });
  }
}
