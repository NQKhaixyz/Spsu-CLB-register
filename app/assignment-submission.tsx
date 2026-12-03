"use client";

import { Download, ExternalLink } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { bulletinDocumentAccept } from "../lib/bulletin-media";
import { assignmentLimits, type AssignmentAnswer, type AssignmentReceipt, type ClubAssignmentView } from "../lib/club-assignments";
import { uid } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { displayMessage } from "../lib/display-message";
import { formatFormAnswer } from "../lib/form-questions";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { formResultsUrl, loadFormResults, type AnswerDetail } from "./club-forms";
import type { FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { ScoreInput } from "./score-input";
import { Button, Dialog, Field, FormFooter } from "./ui";

const submissionUrl = (assignment: string, options: Record<string, string> = {}) =>
  "/api/assignment-submission?" + new URLSearchParams({ assignment, ...options });

export function AssignmentSubmissionForm({ workId, onSubmitted }: {
  workId: string;
  onSubmitted: (submittedAt: number) => void;
}) {
  const [request] = useState(uid);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const body = new FormData(event.currentTarget);
    const file = body.get("file");
    if (file instanceof File && file.size > assignmentLimits.fileBytes) return setError("Tệp bài làm vượt quá 8 MB");
    setSaving(true);
    setError("");
    try {
      const response = await fetch(submissionUrl(workId, { request }), { method: "POST", body });
      const receipt = await response.json() as { submittedAt?: number; error?: string };
      if (!response.ok || typeof receipt.submittedAt !== "number") throw new Error(receipt.error ?? "Chưa nộp được bài.");
      onSubmitted(receipt.submittedAt);
    } catch (failure) {
      setError(displayMessage(failure instanceof Error ? failure.message : "Chưa nộp được bài"));
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} className="club-form-composer assignment-submit">
    <Field label="Nội dung bài làm">
      <textarea name="text" rows={4} maxLength={assignmentLimits.text} />
    </Field>
    <Field label="Link bài làm"><input name="link" type="url" maxLength={assignmentLimits.link} /></Field>
    <Field label="Tệp bài làm" hint="PDF, Word, Excel hoặc PowerPoint · Tối đa 8 MB">
      <input name="file" type="file" accept={bulletinDocumentAccept} />
    </Field>
    {error && <p className="notice amber" role="alert">{error}</p>}
    <div><Button type="submit" disabled={saving}>{saving ? "Đang nộp" : "Nộp bài"}</Button></div>
  </form>;
}

export function AssignmentSubmissionContent({ workId, form, memberId }: {
  workId: string;
  form?: ClubFormView;
  memberId?: string;
}) {
  const url = form && memberId
    ? formResultsUrl(form.id, { member: memberId })
    : submissionUrl(workId, memberId ? { member: memberId } : {});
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
          <strong>{question.prompt}</strong>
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
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const points = parseScoreInput(data.get("points"));
    if (!Number.isFinite(points) || points < 0 || points > work.maxPoints) {
      return setError("Nhập điểm từ 0 đến " + formatScore(work.maxPoints));
    }
    setError("");
    if (await onAction("returnAssignmentGrade", {
      id: work.id, memberId: submission.memberId, points, feedback: data.get("feedback"), version: grade?.version ?? 0,
    }, "Đã trả bài", false, setError)) onClose();
  }
  return <Dialog portal wide focusDialog title="Chấm bài" description={<MemberName memberId={submission.memberId} />}
    busy={busy} onClose={onClose} className="assignment-grade-dialog">
    <div className="assignment-grade-layout">
      <section>
        <h3>Bài đã nộp</h3>
        <AssignmentSubmissionContent workId={work.id} form={form} memberId={submission.memberId} />
      </section>
      <form onSubmit={save} className="club-form-composer">
        <Field label="Điểm" hint={`Tối đa ${formatScore(work.maxPoints)} điểm`}>
          <ScoreInput name="points" required defaultValue={grade === undefined ? "" : formatScore(grade.points)} />
        </Field>
        <Field label="Nhận xét">
          <textarea name="feedback" rows={4} maxLength={assignmentLimits.feedback} defaultValue={grade?.feedback} />
        </Field>
        {error && <p className="notice amber" role="alert">{error}</p>}
        <FormFooter label={grade ? "Cập nhật và trả bài" : "Trả bài"} busy={busy} onCancel={onClose} />
      </form>
    </div>
  </Dialog>;
}
