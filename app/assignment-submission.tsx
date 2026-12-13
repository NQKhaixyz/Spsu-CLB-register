"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { assignmentActivityReason, previewAssignmentActivity } from "../lib/assignment-activity";
import { assignmentLimits, type AssignmentAnswer, type AssignmentReceipt, type ClubAssignmentView } from "../lib/club-assignments";
import { monthLabel, uid } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import { formatFormAnswer, questionPoints } from "../lib/form-questions";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { formResultsUrl, loadFormResults, type AnswerDetail } from "./club-forms";
import { notificationClock } from "./feedback-notifications";
import type { FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { ScoreInput } from "./score-input";
import { WorkText } from "./work-text";
import { Button, Dialog, Field } from "./ui";
import { selectedWorkFiles, WorkFileField, WorkFileLinks } from "./work-file-fields";

const submissionUrl = (assignment: string, options: Record<string, string> = {}) =>
  "/api/assignment-submission?" + new URLSearchParams({ assignment, ...options });

export function AssignmentSubmissionForm({ work, onSaved }: {
  work: ClubAssignmentView;
  onSaved: (draft: boolean) => Promise<void>;
}) {
  const [request, setRequest] = useState(uid);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [source, setSource] = useState<{ id: string; answer: AssignmentAnswer }>();
  const previous = work.savedDraft ?? work.submitted;
  const base = source?.id === previous?.id ? source?.answer : undefined;
  const loaded = !previous || !!base;
  useEffect(() => {
    if (!previous) return;
    const controller = new AbortController();
    void loadFormResults<AssignmentAnswer>(submissionUrl(work.id, work.savedDraft ? { draft: "1" } : { submission: previous.id }), controller.signal)
      .then(data => { if (!controller.signal.aborted) setSource({ id: previous.id, answer: data }); })
      .catch(failure => { if (!controller.signal.aborted) setError(displayMessage(failure.message)); });
    return () => controller.abort();
  }, [previous, work.id, work.savedDraft]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const body = new FormData(event.currentTarget);
    const draft = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "draft";
    setSaving(true);
    setError("");
    try {
      selectedWorkFiles(body, "file", body.getAll("keepFile").length);
      const options: Record<string, string> = { request, ...(draft ? { draft: "1" } : {}) };
      if (work.savedDraft) options.previousDraft = work.savedDraft.id;
      if (work.submitted) options.previousSubmission = work.submitted.id;
      const response = await fetch(submissionUrl(work.id, options), { method: "POST", body });
      const receipt = await response.json() as { submittedAt?: number; error?: string };
      if (!response.ok || typeof receipt.submittedAt !== "number") throw new Error(receipt.error ?? "Chưa nộp được bài.");
      setRequest(uid());
      setMessage(draft ? "Đã lưu bản nháp" : "Đã nộp bài");
      await onSaved(draft);
    } catch (failure) {
      setError(displayMessage(failure instanceof Error ? failure.message : "Chưa nộp được bài"));
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <p className={error ? "notice amber" : "hint"} role={error ? "alert" : "status"}>{error || "Đang mở bài làm"}</p>;
  return <form key={previous?.id} onSubmit={submit} className="club-form-composer assignment-submit">
    <p className="hint">Lần nộp tiếp theo {1 + (work.submitted?.attempt ?? 0)}</p>
    <Field label="Nội dung bài làm">
      <textarea name="text" rows={4} defaultValue={base?.text} maxLength={assignmentLimits.text} />
    </Field>
    <Field label="Link bài làm"><input name="link" type="url" defaultValue={base?.link} maxLength={assignmentLimits.link} /></Field>
    <WorkFileField label="Tệp bài làm" files={base?.files} removeButton />
    {error && <p className="notice amber" role="alert">{error}</p>}
    {message && <p role="status" className="hint">{message}</p>}
    <div className="form-footer">
      <Button type="submit" value="draft" variant="secondary" disabled={saving}>Lưu nháp</Button>
      <Button type="submit" disabled={saving}>{saving ? "Đang lưu" : work.submitted ? "Nộp lại bài" : "Nộp bài"}</Button>
    </div>
  </form>;
}

export function AssignmentSubmissionContent({ workId, formId, memberId, submissionId }: {
  workId: string;
  formId?: string;
  memberId?: string;
  submissionId?: string;
}) {
  const url = formId && memberId
    ? formResultsUrl(formId, { assignment: workId, member: memberId, ...(submissionId && submissionId !== memberId ? { attempt: submissionId } : {}) })
    : submissionUrl(workId, { ...(memberId ? { member: memberId } : {}), ...(submissionId ? { submission: submissionId } : {}) });
  const [detail, setDetail] = useState<AssignmentAnswer | AnswerDetail>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void loadFormResults<AssignmentAnswer | AnswerDetail>(url, controller.signal).then(data => {
      if (!controller.signal.aborted) setDetail(data);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(displayMessage(failure instanceof Error ? failure.message : "Chưa tải được bài nộp"));
    });
    return () => controller.abort();
  }, [url]);
  if (error) return <p className="notice amber" role="alert">{error}</p>;
  if (!detail) return <p className="hint" role="status">Đang tải bài nộp</p>;
  if ("answers" in detail) {
    if (!formId) return null;
    return <div className="assignment-answer">
      {detail.result.points !== undefined && <p className="hint">
        Điểm Form <strong>{formatScore(detail.result.points)}/{formatScore(detail.questions.reduce((sum, question) => sum + questionPoints(question), 0))}</strong>
        {!!detail.result.pending && " · Chờ chấm " + detail.result.pending + " câu"}
      </p>}
      <ol className="assignment-form-answers">
        {detail.questions.map((question, index) => {
          const answer = detail.answers[index] ?? null;
          return <li key={index}>
            <span className="work-question-title"><WorkText text={question.prompt} emphasis={question.promptEmphasis} /></span>
            <p className="assignment-text">{formatFormAnswer(question, answer) || "Bỏ trống"}</p>
            {answer && typeof answer === "object" && "files" in answer && <WorkFileLinks files={answer.files}
              href={id => workFileUrl(id, { form: formId, assignment: workId, attempt: detail.result.id ?? submissionId })} />}
          </li>;
        })}
      </ol>
    </div>;
  }
  return <div className="assignment-answer">
    {detail.text && <p className="assignment-text">{detail.text}</p>}
    {detail.link && <a className="assignment-work-link" href={detail.link} target="_blank" rel="noopener noreferrer">
      <ExternalLink size={17} aria-hidden="true" /> {detail.link}
    </a>}
    {detail.file && !detail.files?.length && <WorkFileLinks files={[{ ...detail.file, id: "legacy" }]} href={() => url + "&file=1"} />}
    <WorkFileLinks files={detail.files} href={id => workFileUrl(id, { assignment: workId, member: memberId, submission: submissionId })} />
  </div>;
}

export function AssignmentActivityDialog({ work, memberId, submission, busy, onAction, onClose }: {
  work: ClubAssignmentView;
  memberId: string;
  submission?: AssignmentReceipt;
  busy: boolean;
  onAction: FormAct;
  onClose: () => void;
}) {
  const previous = work.activityScores?.find(row => row.memberId === memberId);
  const [errors, setErrors] = useState(() => previous?.errors === undefined ? "" : String(previous.errors));
  const [deduct, setDeduct] = useState(() => previous?.deduct ?? !!previous);
  const [error, setError] = useState("");
  const rule = work.activityRule!;
  const count = errors.trim() ? Number(errors) : NaN;
  const ready = !submission || (Number.isInteger(count) && count >= 0 && count <= 10_000);
  const preview = ready ? previewAssignmentActivity(rule, memberId, { submitted: !!submission, late: submission?.late, errors: count, deduct }) : undefined;
  const delta = preview ? Math.round((preview.points - (previous?.points ?? 0)) * 100) / 100 : undefined;
  const signed = (value: number) => (value > 0 ? "+" : "") + formatScore(value);

  return <Dialog portal wide focusDialog title="Điểm hoạt động từ bài tập"
    description={<MemberName memberId={memberId} />} busy={busy} onClose={onClose} className="assignment-grade-dialog">
    <div className="assignment-grade-layout">
      <section>
        <h3>{submission ? `Bài đã nộp · Lần ${submission.attempt}` : "Chưa nộp bài"}</h3>
        {submission && <AssignmentSubmissionContent workId={work.id} formId={work.formId} memberId={memberId} submissionId={submission.id} />}
        {!!previous?.history?.length && <details className="advanced-form-settings">
          <summary>Lịch sử ghi điểm</summary>
          <ul className="assignment-review-audit">{previous.history.map((entry, index) => <li key={index}>
            <strong>{signed(entry.points)} điểm</strong> · {entry.rateChange ? "Cập nhật hệ số" : assignmentActivityReason[entry.reason]}
            {entry.errors === undefined ? "" : ` · ${entry.errors} lỗi`} ·
            {notificationClock.format(entry.at)}{entry.reviewerId && <> · <MemberName memberId={entry.reviewerId} /></>}
            {entry.feedback && <p className="assignment-text">{entry.feedback}</p>}
          </li>)}</ul>
        </details>}
      </section>
      <form className="club-form-composer" onSubmit={async event => {
        event.preventDefault();
        if (!work.canGradeActivity || !preview) return;
        const fields = new FormData(event.currentTarget);
        if (await onAction("returnAssignmentActivityGrade", {
          id: work.id, memberId, submissionId: submission?.id ?? null, errors: submission ? count : undefined, deduct,
          feedback: fields.get("feedback"), version: previous?.version ?? 0, assignmentVersion: work.version ?? 0,
        }, "Đã ghi điểm bài tập", false, setError)) onClose();
      }}>
        {submission && <Field label="Số lỗi sai">
          <input type="number" min={0} max={10000} step={1} required value={errors} onChange={event => setErrors(event.currentTarget.value)} />
        </Field>}
        <label className="work-keep-file"><input type="checkbox" checked={deduct}
          onChange={event => setDeduct(event.currentTarget.checked)} /> Trừ điểm</label>
        <Field label="Nhận xét">
          <textarea name="feedback" rows={4} defaultValue={previous?.feedback} maxLength={assignmentLimits.feedback} />
        </Field>
        {preview && <div className="notice assignment-grade-preview" role="status">
          <span>{monthLabel(rule.month)} · <strong>{signed(preview.points)} điểm</strong></span>
          <span>{assignmentActivityReason[preview.reason]}{previous && delta !== undefined ? ` · Thay đổi ${signed(delta)} điểm` : ""}</span>
        </div>}
        {!work.canGradeActivity && <p className="hint">Điểm tháng chưa mở hoặc đã khóa</p>}
        {error && <p className="notice amber" role="alert">{error}</p>}
        <div className="form-footer">
          <Button type="submit" disabled={busy || !ready || !work.canGradeActivity}>Xác nhận và ghi điểm</Button>
        </div>
      </form>
    </div>
  </Dialog>;
}

export function AssignmentSolutionDialog({ work, busy, onAction, onClose }: {
  work: ClubAssignmentView; busy: boolean; onAction: FormAct; onClose: () => void;
}) {
  const [previous] = useState(work.solution);
  const [error, setError] = useState("");
  const title = previous ? "Sửa đáp án" : "Đăng đáp án";
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const text = String(fields.get("text") ?? "").trim();
    const keepFiles = fields.getAll("keepFile");
    setError("");
    try {
      const files = selectedWorkFiles(fields, "file", keepFiles.length);
      if (!text && !keepFiles.length && !files.length) return setError("Nhập đáp án hoặc đính kèm tệp.");
      if (await onAction("publishAssignmentSolution", {
        id: work.id, version: previous?.version ?? 0, text, keepFiles,
      }, previous ? "Đã cập nhật đáp án" : "Đã đăng đáp án", false, setError, files.map(file => ["file", file]))) onClose();
    } catch (failure) {
      setError(displayMessage(failure instanceof Error ? failure.message : "Chưa lưu được đáp án"));
    }
  }
  return <Dialog portal title={title} description={work.title} onClose={onClose} busy={busy}>
    <form className="club-form-composer" onSubmit={publish}>
      <Field label="Nội dung đáp án">
        <textarea name="text" rows={5} maxLength={assignmentLimits.text} defaultValue={previous?.text} />
      </Field>
      <WorkFileField label="Tệp đáp án" files={previous?.files} />
      {error && <p className="notice amber" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
        <Button type="submit" disabled={busy}>{previous ? "Lưu đáp án" : title}</Button>
      </div>
    </form>
  </Dialog>;
}

export function AssignmentGradeDialog({ work, submission, allowRevision, busy, onAction, onClose }: {
  work: ClubAssignmentView;
  submission: AssignmentReceipt;
  allowRevision: boolean;
  busy: boolean;
  onAction: FormAct;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const grade = submission.grade;
  const draft = submission.gradeDraft;
  const editable = work.submissions?.some(row => row.id === submission.id);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const target = { id: work.id, memberId: submission.memberId, submissionId: submission.id };
    if (action === "revision") {
      if (await onAction("requestAssignmentRevision", { ...target, note: data.get("feedback") }, "Đã yêu cầu sửa bài", false, setError)) onClose();
      return;
    }
    const points = parseScoreInput(data.get("points"));
    if (!Number.isFinite(points) || points < 0 || points > work.maxPoints) {
      return setError("Nhập điểm từ 0 đến " + formatScore(work.maxPoints));
    }
    setError("");
    try {
      const saveDraft = action === "draft";
      const keepGradeFiles = data.getAll("keepFile");
      const files = selectedWorkFiles(data, "file", keepGradeFiles.length);
      if (await onAction(saveDraft ? "saveAssignmentGrade" : "returnAssignmentGrade", {
        ...target, points, feedback: data.get("feedback"), keepGradeFiles,
        version: (saveDraft ? draft?.version : grade?.version) ?? 0, draftVersion: draft?.version,
      }, saveDraft ? "Đã lưu điểm nháp" : "Đã trả bài", false, setError, files.map(file => ["file", file]))) onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Chưa lưu được điểm"); }
  }
  return <Dialog portal wide focusDialog title="Chấm bài" description={<MemberName memberId={submission.memberId} />}
    busy={busy} onClose={onClose} className="assignment-grade-dialog">
    <div className="assignment-grade-layout">
      <section>
        <h3>Bài đã nộp · Lần {submission.attempt}</h3>
        <AssignmentSubmissionContent workId={work.id} formId={work.formId} memberId={submission.memberId} submissionId={submission.id} />
      </section>
      {editable ? <form onSubmit={save} className="club-form-composer">
        <Field label="Điểm" hint={`Tối đa ${formatScore(work.maxPoints)} điểm`}>
          <ScoreInput name="points" required defaultValue={draft ? formatScore(draft.points) : grade ? formatScore(grade.points) : ""} />
        </Field>
        <Field label="Nhận xét">
          <textarea name="feedback" rows={4} maxLength={assignmentLimits.feedback} defaultValue={draft?.feedback ?? grade?.feedback} />
        </Field>
        <WorkFileField label="Tệp chữa bài" files={draft?.files ?? grade?.files} />
        {error && <p className="notice amber" role="alert">{error}</p>}
        <div className="form-footer">
          {allowRevision && <Button type="submit" value="revision" formNoValidate variant="secondary" disabled={busy}>Yêu cầu nộp lại</Button>}
          <Button type="submit" value="draft" variant="secondary" disabled={busy}>Lưu điểm nháp</Button>
          <Button type="submit" disabled={busy}>{grade ? "Cập nhật và trả bài" : "Trả bài"}</Button>
        </div>
      </form> : <p>Điểm đã trả {grade ? `${formatScore(grade.points)}/${formatScore(work.maxPoints)}` : "Chưa có"}{grade?.feedback && ` · ${grade.feedback}`}</p>}
    </div>
  </Dialog>;
}
