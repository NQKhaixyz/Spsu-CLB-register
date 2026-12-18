import { env } from "cloudflare:workers";
import { formResponseKey, formResult, formStoredKeys, submitClubForm, type FormAnswerWrite } from "../../../lib/club-forms";
import { checkFormProgress, formAnswerFiles, formForEntry, readFormAnswers, saveFormProgress, startFormAttempt } from "../../../lib/form-attempts";
import { formEntryView } from "../../../lib/form-entry";
import { formEntryIdentity } from "../../../lib/form-entry-auth";
import { questionType, visibleFormQuestion, type FormAnswer } from "../../../lib/form-questions";
import { isNoticeId } from "../../../lib/notification-types";
import { AuthError, tokenHash } from "../../../lib/password";
import { deleteQueuedPhotos } from "../../../lib/photo-deletion";
import { privatePhotoHeaders, verifyOrigin } from "../../../lib/photo-upload";
import { mutate, readState } from "../../../lib/store";
import { saveWorkFiles, workMultipart } from "../../../lib/work-file-storage";
import { workFileLimit } from "../../../lib/work-files";

export const dynamic = "force-dynamic";
function json(body: unknown, status = 200, cookie?: string) {
  return Response.json(body, { status, headers: { ...privatePhotoHeaders, ...(cookie ? { "Set-Cookie": cookie } : {}) } });
}

async function entryContext(request: Request, createCookie: boolean) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (!isNoticeId(id)) throw new AuthError("Không tìm thấy Form.", 404);
  const user = await formEntryIdentity(request, id, createCookie);
  if (!user) throw new AuthError("Đăng nhập để mở Form được giao.", 401);
  if (!env.DB) throw new AuthError("Kho bài làm chưa được kết nối.", 503);
  return { params, id, user, db: env.DB, form: formForEntry(user.club, user.member, id) };
}

export async function GET(request: Request) {
  try {
    const { params, user, db, form } = await entryContext(request, true);
    const attempt = params.get("attempt");
    if (attempt) {
      const row = form.responses.find(item => item.memberId === user.member.id && formResponseKey(item) === attempt);
      if (!row || (form.settings?.saveResponses === false && !form.settings.receipt && !form.settings.editResponses))
        throw new AuthError("Không tìm thấy câu trả lời đã nộp.", 404);
      const result = formResult(form, row, false);
      return json({ answers: row.answers ?? await readFormAnswers(db, form.id, attempt), result,
        editedAt: row.editedAt ?? row.submittedAt,
        questions: form.questions.map(question => visibleFormQuestion(question, result.points !== undefined || form.settings?.practice === true)),
      }, 200, user.cookie);
    }
    const session = form.sessions?.find(row => row.memberId === user.member.id);
    const answers = session?.answerHash ? await readFormAnswers(db, form.id, session.id) : undefined;
    return json(formEntryView(user.club, form, user.member, Date.now(), answers), 200, user.cookie);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Chưa mở được Form." }, error instanceof AuthError ? error.status : 500);
  }
}

export async function POST(request: Request) {
  const pending = new Set<string>();
  let committed = false;
  try {
    verifyOrigin(request);
    const { user, db, form } = await entryContext(request, false);
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    if (!multipart && Number(request.headers.get("content-length")) > 256_000) throw new AuthError("Câu trả lời quá dài.", 413);
    const fields = multipart ? await workMultipart(request) : undefined;
    const data = fields ? JSON.parse(String(fields.get("command"))) : await request.json();
    const { action, responseId } = data ?? {};
    if (!["start", "save", "submit", "edit"].includes(action) ||
      !(isNoticeId(responseId) || action === "edit" && responseId === user.member.id)) throw new AuthError("Lượt làm bài không hợp lệ.");
    const currentSession = form.sessions?.find(row => row.id === responseId && row.memberId === user.member.id);
    const finished = form.responses.find(row => row.memberId === user.member.id && formResponseKey(row) === responseId);
    if (finished && action === "submit") return json(formEntryView(user.club, form, user.member, Date.now()));
    if (action === "save" && currentSession?.progressId && currentSession.progressId === data.progressId)
      return json(formEntryView(user.club, form, user.member, Date.now(), await readFormAnswers(db, form.id, responseId)));
    if (currentSession && action !== "start") checkFormProgress(currentSession, data.expectedProgress);
    let answers: FormAnswer[] | undefined;
    let hash: string | undefined;
    if (action !== "start") {
      if (action !== "edit" && !currentSession) throw new AuthError("Bắt đầu lượt làm bài trước khi lưu hoặc nộp.", 409);
      if (action === "edit" && !finished) throw new AuthError("Không tìm thấy bài cần sửa.", 404);
      if (!Array.isArray(data.answers) || data.answers.length !== form.questions.length) throw new AuthError("Kiểm tra lại các câu trả lời.");
      const saved = finished?.answers ?? ((currentSession?.answerHash || finished) ? await readFormAnswers(db, form.id, responseId) : undefined);
      const postedAnswers = data.answers as FormAnswer[];
      answers = [];
      for (const [index, question] of form.questions.entries()) {
        const value = postedAnswers[index];
        if (questionType(question) !== "upload") { answers.push(value); continue; }
        const retained = saved?.[index];
        const keep = Array.isArray(data.keepFiles) ? new Set(data.keepFiles) : new Set();
        const files = formAnswerFiles([retained ?? null]).filter(file => keep.has(file.id));
        const selected = fields?.getAll(`answer-${index}`) ?? [];
        if (selected.length) {
          if (!env.BUCKET) throw new AuthError("Kho tệp chưa được kết nối.", 503);
          files.push(...await saveWorkFiles(env.BUCKET, selected, pending));
        }
        if (files.length > workFileLimit) throw new AuthError("Mỗi câu nhận tối đa 5 tệp.");
        answers.push(files.length ? { files } : null);
      }
      hash = await tokenHash(JSON.stringify(answers));
    }
    const result = await mutate(user, current => {
      const viewer = user.member.id.startsWith("guest:") ? user.member : current.members.find(row => row.id === user.member.id && row.userId === user.userId);
      if (!viewer?.active) throw new AuthError("Tài khoản đã ngừng hoạt động.", 401);
      const record = formForEntry(current, viewer, form.id);
      const session = record.sessions?.find(row => row.id === responseId && row.memberId === viewer.id);
      // An active attempt keeps the same answer layout when BĐH edits wording or the schedule.
      if (data.version !== (record.version ?? 0) && !(session && currentSession))
        throw new AuthError("Form vừa thay đổi. Tải lại trước khi tiếp tục.", 409);
      if (session && currentSession && action !== "start") {
        checkFormProgress(session, data.expectedProgress);
        checkFormProgress(session, currentSession.progressId ?? null);
        if (session.answerHash !== currentSession.answerHash)
          throw new AuthError("Tiến độ đã thay đổi ở tab hoặc thiết bị khác. Mở lại Form để lấy bài đã lưu.", 409);
      }
      const now = Date.now();
      let write: FormAnswerWrite | undefined;
      if (action === "start") startFormAttempt(current, record, viewer, responseId, now);
      else if (action === "save") {
        if (!session) throw new AuthError("Lượt làm bài đã đóng.", 409);
        write = saveFormProgress(current, record, viewer, session, answers, hash!, now, data.progressId);
      } else {
        write = submitClubForm(current, viewer, { ...data, id: record.id, version: record.version ?? 0, answers },
          now, hash, { edit: action === "edit" });
      }
      return { record, viewer, write, now };
    }, false, formStoredKeys, value => value.write);
    committed = true;
    const { record, viewer, write, now } = result.result;
    if (pending.size && env.BUCKET && !write) await env.BUCKET.delete([...pending]);
    if (result.removedObjects.length && env.BUCKET) await deleteQueuedPhotos(env.BUCKET, db).catch(error => console.error("form-entry:delete", error));
    const active = action === "start" ? record.sessions?.find(item => item.memberId === viewer.id) : undefined;
    const selected = action === "save" ? answers : active?.answerHash ? await readFormAnswers(db, record.id, active.id) : undefined;
    return json(formEntryView(result.club, record, viewer, now, selected));
  } catch (error) {
    if (!committed && pending.size && env.BUCKET) {
      const state = await readState("", false).catch(() => undefined);
      if (state) {
        const valid = formStoredKeys(state.club);
        const abandoned = [...pending].filter(key => !valid.has(key));
        if (abandoned.length) await env.BUCKET.delete(abandoned).catch(problem => console.error("form-entry:cleanup", problem));
      }
    }
    return json({ error: error instanceof Error ? error.message : "Chưa lưu được Form." }, error instanceof AuthError ? error.status : 400);
  }
}
