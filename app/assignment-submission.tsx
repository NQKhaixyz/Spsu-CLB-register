"use client";

import { Download, ExternalLink } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { assignmentLimits, type AssignmentAnswer, type AssignmentReceipt, type ClubAssignmentView } from "../lib/club-assignments";
import { uid } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { displayMessage } from "../lib/display-message";
import { formatFormAnswer } from "../lib/form-questions";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { formResultsUrl, loadFormResults, type AnswerDetail } from "./club-forms";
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
    <Field label="Nội dung bài làm">
      <textarea name="text" rows={4} defaultValue={base?.text} maxLength={assignmentLimits.text} />
    </Field>
    <Field label="Link bài làm"><input name="link" type="url" defaultValue={base?.link} maxLength={assignmentLimits.link} /></Field>
    <WorkFileField label="Tệp bài làm" files={base?.files} />
    {error && <p className="notice amber" role="alert">{error}</p>}
    {message && <p role="status" className="hint">{message}</p>}
    <div className="form-footer">
      <Button type="submit" value="draft" variant="secondary" disabled={saving}>Lưu nháp</Button>
      <Button type="submit" disabled={saving}>{saving ? "Đang lưu" : work.submitted ? "Nộp lại bài" : "Nộp bài"}</Button>
    </div>
  </form>;
}

export function AssignmentSubmissionContent({ workId, form, memberId, submissionId }: {
  workId: string;
  form?: ClubFormView;
  memberId?: string;
  submissionId?: string;
}) {
  const url = form && memberId
    ? formResultsUrl(form.id, { member: memberId, ...(submissionId && submissionId !== memberId ? { attempt: submissionId } : {}) })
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
    if (!form) return null;
    return <div className="assignment-answer">
      {detail.result.points !== undefined && <p className="hint">
        Điểm Form <strong>{formatScore(detail.result.points)}/{formatScore(form.maxPoints)}</strong>
        {!!detail.result.pending && " · Chờ chấm " + detail.result.pending + " câu"}
      </p>}
      <ol className="assignment-form-answers">
        {form.questions.map((question, index) => <li key={index}>
          <span className="work-question-title"><WorkText text={question.prompt} emphasis={question.promptEmphasis} /></span>
          <p className="assignment-text">{formatFormAnswer(question, detail.answers[index] ?? null) || "Bỏ trống"}</p>
        </li>)}
      </ol>
    </div>;
  }
  return <div className="assignment-answer">
    {detail.text && <p className="assignment-text">{detail.text}</p>}
    {detail.link && <a className="assignment-work-link" href={detail.link} target="_blank" rel="noopener noreferrer">
      <ExternalLink size={17} aria-hidden="true" /> {detail.link}
    </a>}
    {detail.file && <a className="assignment-work-link" href={url + "&file=1"} download={detail.file.name}>
      <Download size={17} aria-hidden="true" /> {detail.file.name}
    </a>}
    <WorkFileLinks files={detail.files} href={id => workFileUrl(id, { assignment: workId, member: memberId, submission: submissionId })} />
  </div>;
}

export function AssignmentGradeDialog({ work, form, submission, busy, onAction, onClose }: {
  work: ClubAssignmentView;
  form?: ClubFormView;
  submission: AssignmentReceipt;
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
        <h3>Bài đã nộp</h3>
        <AssignmentSubmissionContent workId={work.id} form={form} memberId={submission.memberId} submissionId={submission.id} />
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
          <Button type="submit" value="revision" formNoValidate variant="secondary" disabled={busy}>Yêu cầu nộp lại</Button>
          <Button type="submit" value="draft" variant="secondary" disabled={busy}>Lưu điểm nháp</Button>
          <Button type="submit" disabled={busy}>{grade ? "Cập nhật và trả bài" : "Trả bài"}</Button>
        </div>
      </form> : <p>Điểm đã trả {grade ? `${formatScore(grade.points)}/${formatScore(work.maxPoints)}` : "Chưa có"}{grade?.feedback && ` · ${grade.feedback}`}</p>}
    </div>
  </Dialog>;
}
