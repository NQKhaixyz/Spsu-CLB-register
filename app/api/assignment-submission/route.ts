import { env } from "cloudflare:workers";
import {
  assignmentAnswer, assignmentAnswerKey, assignmentFileKey, assignmentForSubmission, assignmentLimits,
  assignmentObjectKeys, getAssignmentSubmission, recordAssignmentSubmission, type AssignmentAnswer, type AssignmentSubmission,
} from "../../../lib/club-assignments";
import { bulletinDocumentName, bulletinDocumentType, validBulletinDocumentPrefix } from "../../../lib/bulletin-media";
import { getNativeUserWithClub } from "../../../lib/native-auth";
import { isNoticeId } from "../../../lib/notification-types";
import { AuthError } from "../../../lib/password";
import { privatePhotoHeaders, readBody, verifyOrigin } from "../../../lib/photo-upload";
import { mutate, readState } from "../../../lib/store";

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
    const submission = getAssignmentSubmission(user.club, user.member, assignmentId, query.get("member") ?? user.member.id);
    if (!submission) throw notFound();
    const object = await bucket.get(assignmentAnswerKey(submission.id));
    if (!object) throw notFound();
    const answer = await object.json<AssignmentAnswer>();
    if (query.get("file") !== "1") return json(answer);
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

async function fileDetails(file: FormDataEntryValue | null): Promise<AssignmentAnswer["file"]> {
  if (!file || typeof file === "string" || (!file.name && !file.size)) return;
  if (!file.size) throw new AuthError("Tệp bài làm đang trống.");
  if (file.size > assignmentLimits.fileBytes) throw new AuthError("Tệp bài làm vượt quá 8 MB.", 413);
  const name = bulletinDocumentName(file.name);
  const type = bulletinDocumentType(name);
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!name || name.length > 200 || !type || !validBulletinDocumentPrefix(prefix, type)) {
    throw new AuthError("Chọn tài liệu PDF, Word, Excel hoặc PowerPoint đúng định dạng.", 415);
  }
  return { name, type, bytes: file.size };
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const { user, bucket, query, assignmentId } = await submissionContext(request);
    const operationId = query.get("request");
    if (!isNoticeId(operationId)) throw new AuthError("Mã nộp bài không hợp lệ.");
    const maxBytes = assignmentLimits.fileBytes + 64 * 1024;
    const declared = Number(request.headers.get("content-length"));
    const limit = Number.isSafeInteger(declared) && declared > 0 ? Math.min(declared, maxBytes) : maxBytes;
    const bytes = await readBody(request, "multipart/form-data", limit, "Bài nộp vượt quá 8 MB.");
    const { previous } = assignmentForSubmission(user.club, user.member, assignmentId, operationId);
    if (previous) return json({ submittedAt: previous.submittedAt });
    const form = await new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type")! } })
      .formData().catch(() => { throw new AuthError("Bài nộp không hợp lệ."); });
    const upload = form.get("file");
    if (form.getAll("file").length > 1) throw new AuthError("Mỗi bài chỉ đính kèm một tệp.");
    const file = await fileDetails(upload);
    const answer = assignmentAnswer({ text: form.get("text"), link: form.get("link") }, file);
    const submission: AssignmentSubmission = {
      id: crypto.randomUUID(), operationId, memberId: user.member.id, submittedAt: Date.now(), ...(file ? { hasFile: true } : {}),
    };
    const cleanup = () => bucket.delete(assignmentObjectKeys(submission)).catch(error =>
      console.error("assignment-submission:cleanup", error));
    let saving = false;
    try {
      await bucket.put(assignmentAnswerKey(submission.id), JSON.stringify(answer));
      if (file && upload && typeof upload !== "string") await bucket.put(assignmentFileKey(submission.id), upload, {
        httpMetadata: { contentType: file.type },
      });
      saving = true;
      const { result } = await mutate(user.userId, club => {
        const member = club.members.find(item => item.userId === user.userId && item.id === submission.memberId);
        return recordAssignmentSubmission(club, member, assignmentId, submission);
      });
      if (result.id !== submission.id) await cleanup();
      return json({ submittedAt: result.submittedAt });
    } catch (error) {
      // A failed response can follow a successful write. Only discard unreferenced content.
      const state = saving ? await readState("", false).catch(() => undefined) : undefined;
      const recorded = state?.club.clubAssignments?.find(work => work.id === assignmentId)?.submissions.some(record => record.id === submission.id);
      if (!saving || (state && !recorded)) await cleanup();
      throw error;
    }
  } catch (error) {
    return failure(error);
  } finally {
    if (!request.bodyUsed) await request.body?.cancel().catch(() => {});
  }
}
