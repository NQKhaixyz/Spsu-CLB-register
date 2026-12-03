import { env } from "cloudflare:workers";
import {
  assignmentAnswer, assignmentAnswerKey, assignmentFileKey, assignmentForSubmission,
  assignmentStoredKeys, getAssignmentSubmission, recordAssignmentSubmission, type AssignmentAnswer, type AssignmentSubmission, type AssignmentWrite,
} from "../../../lib/club-assignments";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { isNoticeId } from "../../../lib/notification-types";
import { AuthError } from "../../../lib/password";
import { privatePhotoHeaders, verifyOrigin } from "../../../lib/photo-upload";
import { mutate, readState } from "../../../lib/store";
import { saveWorkFiles, workFileResponse, workMultipart } from "../../../lib/work-file-storage";
import { workFileLimit } from "../../../lib/work-files";
import { deleteQueuedPhotos } from "../../../lib/photo-deletion";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privatePhotoHeaders });
const notFound = () => new AuthError("Không tìm thấy bài nộp.", 404);

function failure(error: unknown) {
  if (error instanceof AuthError) return json({ error: error.message }, error.status);
  console.error("assignment-submission", error);
  return json({ error: "Chưa xử lý được bài nộp. Vui lòng thử lại." }, 500);
}

async function submissionContext(request: Request) {
  const user = await getNativeUserWithClub(request);
  if (!user) throw new AuthError("Vui lòng đăng nhập.", 401);
  if (!env.BUCKET) throw new AuthError("Kho bài nộp chưa sẵn sàng. Vui lòng thử lại.", 503);
  const query = new URL(request.url).searchParams;
  const assignmentId = query.get("assignment");
  if (!isNoticeId(assignmentId)) throw notFound();
  return { user, bucket: env.BUCKET, query, assignmentId };
}

export async function GET(request: Request) {
  try {
    const { user, bucket, query, assignmentId } = await submissionContext(request);
    const submission = getAssignmentSubmission(user.club, user.member, assignmentId, query.get("member") ?? user.member.id,
      query.get("submission") ?? undefined, query.get("draft") === "1");
    if (!submission) throw notFound();
    const object = await bucket.get(assignmentAnswerKey(submission.id));
    if (!object) throw notFound();
    const answer = await object.json<AssignmentAnswer>();
    if (query.get("file") !== "1") return json(answer);
    if (answer.files?.length) return await workFileResponse(bucket, answer.files[0], true);
    if (!answer.file || !submission.hasFile) throw notFound();
    const file = await bucket.get(assignmentFileKey(submission.id));
    if (!file) throw notFound();
    const filename = encodeURIComponent(answer.file.name).replace(/['()*]/g, character =>
      "%" + character.charCodeAt(0).toString(16).toUpperCase());
    return new Response(file.body, { headers: {
      ...privatePhotoHeaders,
      "Content-Type": answer.file.type,
      "Content-Length": String(answer.file.bytes),
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const { user, bucket, query, assignmentId } = await submissionContext(request);
    const operationId = query.get("request");
    if (!isNoticeId(operationId)) throw new AuthError("Mã nộp bài không hợp lệ.");
    const options: AssignmentWrite = { draft: query.get("draft") === "1", previousDraft: query.get("previousDraft") ?? undefined,
      previousSubmission: query.get("previousSubmission") ?? undefined };
    const at = Date.now();
    const { previous, savedDraft } = assignmentForSubmission(user.club, user.member, assignmentId, operationId, at, options);
    if (previous) return json({ submittedAt: previous.submittedAt, id: previous.id });
    const form = await workMultipart(request);
    const base = savedDraft ?? getAssignmentSubmission(user.club, user.member, assignmentId, user.member.id);
    const keep = new Set(form.getAll("keepFile"));
    const pending = new Set<string>();
    const cleanup = (keys: string[]) => keys.length ? bucket.delete(keys).catch(error => console.error("assignment-submission:cleanup", error)) : undefined;
    let saving = false;
    try {
      const files = [...(base?.files ?? []).filter(file => keep.has(file.id)), ...await saveWorkFiles(bucket, form.getAll("file"), pending)];
      if (files.length > workFileLimit) throw new AuthError(`Mỗi bài đính kèm tối đa ${workFileLimit} tệp.`);
      const answer = assignmentAnswer({ text: form.get("text"), link: form.get("link") }, undefined, files, options.draft);
      const submission: AssignmentSubmission = { id: crypto.randomUUID(), operationId, memberId: user.member.id, submittedAt: at, files };
      const key = assignmentAnswerKey(submission.id);
      pending.add(key);
      await bucket.put(key, JSON.stringify(answer));
      saving = true;
      const { result, removedObjects } = await mutate(user, club => {
        const member = club.members.find(item => item.userId === user.userId && item.id === submission.memberId);
        return recordAssignmentSubmission(club, member, assignmentId, submission, options);
      }, false, assignmentStoredKeys);
      if (result.id !== submission.id) await cleanup([...pending]);
      if (removedObjects.length && env.DB) await deleteQueuedPhotos(bucket, env.DB).catch(error => console.error("assignment-submission:delete", error));
      return json({ submittedAt: result.submittedAt, id: result.id });
    } catch (error) {
      // A failed response can follow a successful write. Only discard unreferenced content.
      const state = saving ? await readState("", false).catch(() => undefined) : undefined;
      if (!saving) await cleanup([...pending]);
      else if (state) {
        const referenced = assignmentStoredKeys(state.club);
        await cleanup([...pending].filter(key => !referenced.has(key)));
      }
      throw error;
    }
  } catch (error) {
    return failure(error);
  } finally {
    if (!request.bodyUsed) await request.body?.cancel().catch(() => {});
  }
}
