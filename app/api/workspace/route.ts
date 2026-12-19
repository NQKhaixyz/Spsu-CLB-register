import { env } from "cloudflare:workers";
import { getNativeUserWithClub, updateOwnProfile } from "../../../lib/native-auth";
import { applyAction } from "../../../lib/actions";
import { mutate, readState, ClubNotReadyError } from "../../../lib/store";
import { workspaceView as view } from "../../../lib/workspace-view";
import { purgeTestData } from "../../../lib/maintenance";
import { deleteEvent } from "../../../lib/delete-event";
import { deleteMember } from "../../../lib/delete-member";
import { AuthError, tokenHash } from "../../../lib/password";
import { formStoredKeys, submitClubForm, syncMeetingFormRecipients } from "../../../lib/club-forms";
import { deleteFormTemplates, formTemplateContent, formTemplateKey, recordFormTemplate } from "../../../lib/form-templates";
import { removeDutyMember } from "../../../lib/remove-duty-member";
import { deleteQueuedPhotos } from "../../../lib/photo-deletion";
import { eventPhotoKeys } from "../../../lib/event-photo-storage";
import { assignmentStoredKeys } from "../../../lib/club-assignments";
import { loadWorkspaceAction } from "../../../lib/work-action-upload";
import { isNoticeId } from "../../../lib/notification-types";
import { resetDutyDraft } from "../../../lib/duty-draft-clearance";
import { isDesignatedAdministrator } from "../../../lib/access";
import { dutyRecapImageKeys } from "../../../lib/duty-recaps";
import { dutySwapCandidates } from "../../../lib/duty-registration";
import type { Club } from "../../../lib/club";

const allWorkFileKeys = (club: Club) => new Set([...assignmentStoredKeys(club), ...formStoredKeys(club), ...dutyRecapImageKeys(club)]);
const dutyRecapActions = new Set(["saveDutyRecap", "shift", "schedule", "activateAvailabilityDetails"]);

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function GET(request: Request) {
  try {
    const swapShift = new URL(request.url).searchParams.get("dutySwapFor");
    const user = await getNativeUserWithClub(request, { refreshWorkspace: swapShift === null });
    if (!user) return json({ error: "Vui lòng đăng nhập." }, 401);
    if (swapShift !== null) {
      const candidates = dutySwapCandidates(user.club, user.member.id, swapShift);
      return candidates ? json({ candidates }) : json({ error: "Chỉ đổi hoặc nhờ trực thay với kíp nháp của bạn chưa bắt đầu." }, 409);
    }
    return json(view(user.club, user, user.revision));
  } catch (e) {
    if (e instanceof ClubNotReadyError) return json({ error: e.message }, 409);
    console.error("workspace:get", e);
    return json({ error: "Không tải được dữ liệu. Vui lòng thử lại." }, 500);
  }
}
export async function POST(request: Request) {
  const pendingUploads = new Set<string>();
  let committed = false;
  try {
    const user = await getNativeUserWithClub(request);
    if (!user) return json({ error: "Vui lòng đăng nhập." }, 401);
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return json({ error: "Nguồn yêu cầu không hợp lệ." }, 403);
    const { action, data } = await loadWorkspaceAction(request, user.club, user.member, env.BUCKET, pendingUploads);
    const allowed = false;
    if (action === "profile") {
      const { club, revision } = await updateOwnProfile(request, data);
      return json(view(club, user, revision));
    }
    if (action === "resetDutyDraft") {
      const { club, revision } = await mutate(user, club => {
        const actor = club.members.find(member => member.userId === user.userId && member.active);
        if (!actor || !isDesignatedAdministrator(club, actor)) throw new AuthError("Chỉ BĐH được xóa phân công nháp.", 403);
        return resetDutyDraft(club, actor, data);
      }, false, undefined, undefined, archive => archive);
      return json(view(club, user, revision));
    }
    if (action === "purgeTestData") {
      const { club, revision } = await purgeTestData(user, data);
      return json(view(club, user, revision));
    }
    if (action === "deleteMember") {
      const { club, revision, photosDeleted } = await deleteMember(user, data);
      return json({ ...view(club, user, revision), ...(photosDeleted ? {} : {
        notice: "Đã xóa hồ sơ. Hệ thống sẽ thử lại việc dọn các tệp đính kèm.",
      }) });
    }
    if (action === "deleteEvent") {
      const { club, revision, photosDeleted } = await deleteEvent(user, data);
      return json({ ...view(club, user, revision), ...(photosDeleted ? {} : {
        notice: "Đã xóa sự kiện. Hệ thống sẽ thử lại việc dọn các tệp ảnh.",
      }) });
    }
    if (action === "removeDutyMember") {
      const { club, revision, photoDeleted } = await removeDutyMember(user, data);
      return json({ ...view(club, user, revision), ...(photoDeleted ? {} : {
        notice: "Đã gỡ người khỏi ca. Hệ thống sẽ thử lại việc dọn ảnh minh chứng.",
      }) });
    }
    if (action === "submitForm") {
      if (Array.isArray(data.answers) && data.answers.some(answer => answer && typeof answer === "object" && !Array.isArray(answer)))
        throw new AuthError("Dùng trang điền Form để gửi tệp.");
      const answerHash = await tokenHash(JSON.stringify(data.answers ?? null));
      const at = Date.now();
      const { club, revision } = await mutate(user, club => {
        const member = club.members.find(item => item.userId === user.userId && item.active);
        if (!member) throw new AuthError("Vui lòng đăng nhập lại.", 401);
        return submitClubForm(club, member, data, at, answerHash);
      }, false, undefined, result => result);
      committed = true;
      return json(view(club, user, revision));
    }
    let templateDefinitionId: string | undefined;
    if (action === "saveFormTemplate") {
      const definition = formTemplateContent(user.club, user.member, data);
      if (!env.BUCKET) throw new AuthError("Kho mẫu Form chưa sẵn sàng", 503);
      templateDefinitionId = crypto.randomUUID();
      const key = formTemplateKey(templateDefinitionId);
      pendingUploads.add(key);
      await env.BUCKET.put(key, JSON.stringify(definition), { httpMetadata: { contentType: "application/json" } });
    }
    const { club, revision, removedObjects } = await mutate(
      user,
      (c) => {
        if (!templateDefinitionId && action !== "deleteFormTemplates") {
          const result = applyAction(c, user, action, data);
          syncMeetingFormRecipients(c);
          return result;
        }
        const member = c.members.find(person => person.userId === user.userId);
        return templateDefinitionId ? recordFormTemplate(c, member, data, templateDefinitionId) : deleteFormTemplates(c, member, data);
      },
      allowed,
      action === "withdrawActivity" ? eventPhotoKeys : action.includes("Assignment") ? assignmentStoredKeys
        : dutyRecapActions.has(action) ? dutyRecapImageKeys : action === "deleteForm" ? allWorkFileKeys
          : action === "updateForm" || action === "saveFormTemplate" || action === "deleteFormTemplates" ? formStoredKeys : undefined,
      result => {
        if (action === "deleteForm" && isNoticeId(data.id)) return { deleteForm: data.id };
        if (result && "approveDutyEvidence" in result) return result;
      },
    );
    committed = true;
    if (pendingUploads.size && env.BUCKET) {
      const referenced = allWorkFileKeys(club);
      const abandoned = [...pendingUploads].filter(key => !referenced.has(key));
      if (abandoned.length) await env.BUCKET.delete(abandoned).catch(error => console.error("workspace:upload-cleanup", error));
    }
    if (removedObjects.length && env.BUCKET && env.DB)
      await deleteQueuedPhotos(env.BUCKET, env.DB).catch(error => console.error("workspace:photo-deletion", error));
    return json(view(club, user, revision));
  } catch (e) {
    if (!committed && pendingUploads.size && env.BUCKET) {
      const current = await readState("", false).catch(() => undefined);
      if (current) {
        const referenced = allWorkFileKeys(current.club);
        const abandoned = [...pendingUploads].filter(key => !referenced.has(key));
        if (abandoned.length) await env.BUCKET.delete(abandoned).catch(error => console.error("workspace:upload-cleanup", error));
      }
    }
    return json(
      {
        error: e instanceof Error ? e.message : "Không lưu được thay đổi.",
      },
      e instanceof AuthError ? e.status : 400,
    );
  }
}
