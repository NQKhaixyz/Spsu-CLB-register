"use client";

import { ArrowLeft, ClipboardList, Download, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { dateLabel, type Member, type Week } from "../lib/club";
import { canReceiveForm, type ClubFormView, type FormResult } from "../lib/club-forms";
import { correctFormAnswer, formLimits, formatFormAnswer, questionPoints, questionScore, questionType, type FormAnswer } from "../lib/form-questions";
import { displayMessage } from "../lib/display-message";
import { notificationClock } from "./feedback-notifications";
import { FormAnswerFields } from "./form-answer-fields";
import { FormComposer, type FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";

export const formResultsUrl = (formId: string, options: Record<string, string> = {}) =>
  "/api/form-results?" + new URLSearchParams({ id: formId, ...options });
export type AnswerDetail = { answers: FormAnswer[]; result: FormResult; toGrade?: number[]; marks?: Record<number, number> };
type Summary = { questions: { answered: number; counts: number[] }[] };

export async function loadFormResults<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Chưa tải được kết quả Form.");
  return data;
}

export default function ClubForms({ forms, members, weeks, selectedWeek, focusId, isAdmin, busy, onAction, onView, onRefresh, onBackToAssignment }: {
  forms: ClubFormView[];
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  focusId?: string;
  isAdmin: boolean;
  busy: boolean;
  onAction: FormAct;
  onView: (id: string) => void;
  onRefresh: () => Promise<void>;
  onBackToAssignment?: () => void;
}) {
  const [selected, setSelected] = useState(focusId);
  const [editor, setEditor] = useState<"new" | "edit">();
  const form = forms.find(item => item.id === selected);
  const meeting = form?.attendance && weeks.find(week => week.id === form.attendance?.week);
  const nextChange = !form || form.closed ? undefined : form.scheduled ? form.opensAt : form.endsAt;
  useEffect(() => {
    if (nextChange === undefined) return;
    const duration = nextChange - Date.now();
    if (duration > 2_147_483_647) return;
    const timer = window.setTimeout(() => { void onRefresh(); }, Math.max(200, duration + 120));
    return () => window.clearTimeout(timer);
  }, [nextChange, onRefresh]);
  if (editor) return <FormComposer members={members.filter(canReceiveForm)} weeks={weeks} selectedWeek={selectedWeek}
    busy={busy} existing={editor === "edit" ? form : undefined} onClose={() => setEditor(undefined)} onAction={onAction} />;
  if (form) return <section className="panel club-forms-panel" key={form.id}>
    <div className="form-detail-header">
      <Button variant="secondary" onClick={onBackToAssignment ?? (() => setSelected(undefined))}>
        <ArrowLeft size={16} aria-hidden="true" /> {onBackToAssignment ? "Về bài tập" : "Danh sách Form"}
      </Button>
      <Badge status={form.closed || form.scheduled ? "neutral" : "attending"}>
        {form.closed ? "Đã đóng" : form.scheduled ? "Chưa mở" : "Đang nhận bài"}
      </Badge>
    </div>
    <PanelHead title={form.title} />
    {form.description && <p className="assignment-text">{form.description}</p>}
    <div className="form-status-details">
      {form.attendance && <span>Phiếu điểm danh {meeting?.meetingDate && " · " + dateLabel(meeting.meetingDate, true)} · Đạt từ {form.attendance.threshold}/{form.autoCount} câu tự chấm</span>}
      {form.scheduled && form.opensAt !== undefined && <span>Mở lúc {notificationClock.format(form.opensAt)}</span>}
      {form.endsAt !== undefined && <span>Hạn nộp {notificationClock.format(form.endsAt)}</span>}
    </div>
    {isAdmin
      ? <AdminFormResults form={form} busy={busy} onAction={onAction} onEdit={() => setEditor("edit")} />
      : <MemberForm form={form} busy={busy} onAction={onAction} />}
  </section>;

  return <section className="panel club-forms-panel">
    <PanelHead title="Form" action={isAdmin && <Button onClick={() => setEditor("new")}><Plus size={16} aria-hidden="true" /> Tạo Form</Button>} />
    {forms.length ? <ul className="club-form-list">
      {forms.map(item => <li key={item.id}>
        <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
          <ClipboardList size={20} aria-hidden="true" />
          <span><strong>{item.title}</strong><small>{item.attendance ? "Phiếu điểm danh" : item.mode === "survey" ? "Khảo sát" : "Bài kiểm tra"} · {item.questions.length} câu</small></span>
          <span className="form-list-status">{isAdmin ? `${item.results?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
            : item.result ? "Đã nộp" : item.closed ? "Đã đóng" : item.scheduled ? "Chưa mở" : "Chưa nộp"}</span>
        </button>
      </li>)}
    </ul> : <Empty title={isAdmin ? "Chưa tạo Form nào" : "Bạn chưa có Form cần trả lời"} />}
  </section>;
}

function ResultLabel({ form, result }: { form: ClubFormView; result: FormResult }) {
  return <>
    {result.points !== undefined && <span>{result.pending ? "Điểm tạm tính " : "Điểm "}<strong>{result.points}/{form.maxPoints}</strong></span>}
    {result.correct !== undefined && form.autoCount > 0 && <span>Đúng <strong>{result.correct}/{form.autoCount}</strong> câu</span>}
    {!!result.pending && <span>Chờ chấm {result.pending} câu</span>}
    {result.attendancePassed !== undefined && <Badge status={result.attendancePassed ? "attending" : "absent"}>
      {result.attendancePassed ? "Đạt ngưỡng phiếu điểm danh" : "Chưa đạt ngưỡng phiếu điểm danh"}
    </Badge>}
  </>;
}

function MemberForm({ form, busy, onAction }: { form: ClubFormView; busy: boolean; onAction: FormAct }) {
  const [showDetail, setShowDetail] = useState(false);
  if (form.result) return <>
    <div className="notice form-result-card" role="status">
      <strong>Đã nộp</strong>
      <ResultLabel form={form} result={form.result} />
    </div>
    {form.result.feedback && <p className="assignment-text">{form.result.feedback}</p>}
    <div className="form-detail-header">
      <Button variant="secondary" onClick={() => setShowDetail(true)}>Xem câu đã trả lời</Button>
    </div>
    {showDetail && <ReviewAnswer form={form} memberId={form.result.memberId} busy={busy}
      onClose={() => setShowDetail(false)} />}
  </>;
  if (form.closed || form.scheduled) return <Empty title={form.closed ? "Form đã đóng" : "Form chưa mở"} />;
  return <FormAnswerFields questions={form.questions} busy={busy} onAnswer={async answers => {
    await onAction("submitForm", { id: form.id, version: form.version ?? 0, answers }, "Đã nộp Form", false, message => { throw new Error(message); });
  }} />;
}

function AdminFormResults({ form, busy, onAction, onEdit }: {
  form: ClubFormView;
  busy: boolean;
  onAction: FormAct;
  onEdit: () => void;
}) {
  const [review, setReview] = useState<string>();
  const [summary, setSummary] = useState(false);
  const [error, setError] = useState("");
  const results = new Map(form.results?.map(item => [item.memberId, item]));
  const toggleClosed = () => {
    setError("");
    void onAction(form.closed ? "reopenForm" : "closeForm", { id: form.id },
      form.closed ? "Đã mở lại Form" : "Đã đóng Form", false, setError);
  };
  return <>
    <div className="form-admin-toolbar">
      <strong>{results.size}/{form.recipients?.length ?? 0} thành viên đã nộp</strong>
      <div className="form-question-tools">
        <Button variant="secondary" disabled={busy} onClick={onEdit}>Sửa Form</Button>
        <Button variant="secondary" disabled={busy} aria-pressed={summary} onClick={() => setSummary(value => !value)}>
          {summary ? "Người nộp" : "Tổng hợp"}
        </Button>
        {(!form.closed || form.closedAt !== undefined) && <Button variant="secondary" disabled={busy} onClick={toggleClosed}>
          {form.closed ? "Mở lại Form" : "Đóng Form"}
        </Button>}
        <a className="btn secondary" href={formResultsUrl(form.id, { format: "xlsx" })} download>
          <Download size={16} aria-hidden="true" /> Xuất Excel
        </a>
      </div>
    </div>
    {error && <p className="notice amber" role="alert">{error}</p>}
    {summary ? <FormSummary form={form} /> : <ul className="club-form-results">
      {form.recipients?.map(id => {
        const result = results.get(id);
        return <li key={id}>
          <MemberName memberId={id} />
          <span className="assignment-result-meta">
            {result ? <><ResultLabel form={form} result={result} />
              <Button variant="secondary" onClick={() => setReview(id)}>Xem bài</Button></> : "Chưa nộp"}
          </span>
        </li>;
      })}
    </ul>}
    {review && <ReviewAnswer key={review} form={form} memberId={review} busy={busy} onAction={onAction} onClose={() => setReview(undefined)} />}
  </>;
}

function FormSummary({ form }: { form: ClubFormView }) {
  const [result, setResult] = useState<Summary>();
  const [error, setError] = useState("");
  const count = form.results?.length ?? 0;
  useEffect(() => {
    const controller = new AbortController();
    void loadFormResults<Summary>(formResultsUrl(form.id), controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(displayMessage(error.message));
    });
    return () => controller.abort();
  }, [form.id, count]);
  if (error) return <p className="notice amber" role="alert">{error}</p>;
  if (!result) return <p className="hint" role="status">Đang tải tổng hợp</p>;
  return <ol className="form-summary">
    {form.questions.map((question, index) => {
      const row = result.questions[index];
      if (!row) return null;
      return <li key={index}>
        <strong>{question.prompt}</strong>
        <p className="hint">{row.answered}/{count} người trả lời</p>
        {row.counts.map((responses, choice) => {
          const label = questionType(question) === "rating" ? "Mức " + (choice + 1) : question.options[choice];
          return <div className="form-distribution" key={choice}>
            <span>{label}</span>
            <meter aria-label={label} max={Math.max(row.answered, 1)} value={responses} />
            <strong>{responses}</strong>
          </div>;
        })}
      </li>;
    })}
  </ol>;
}

function ReviewAnswer({ form, memberId, busy, onAction, onClose }: {
  form: ClubFormView;
  memberId: string;
  busy: boolean;
  onAction?: FormAct;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<AnswerDetail>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void loadFormResults<AnswerDetail>(formResultsUrl(form.id, { member: memberId }), controller.signal).then(data => {
      if (!controller.signal.aborted) setDetail(data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(displayMessage(error.message));
    });
    return () => controller.abort();
  }, [form.id, memberId]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onAction) return;
    const fields = new FormData(event.currentTarget);
    const marks: Record<number, number> = {};
    for (const index of detail?.toGrade ?? []) {
      const text = fields.get("mark-" + index);
      if (text !== null && text !== "") marks[index] = Number(text);
    }
    setError("");
    if (await onAction("gradeForm", { id: form.id, memberId, marks, feedback: fields.get("feedback") },
      "Đã lưu kết quả", false, setError)) onClose();
  }
  return <Dialog portal wide focusDialog title="Câu trả lời" description={<MemberName memberId={memberId} />} busy={busy} onClose={onClose}>
    {!error && !detail && <p className="hint" role="status">Đang tải bài nộp</p>}
    {error && <p className="notice amber" role="alert">{error}</p>}
    {detail && <form onSubmit={save} className="club-form-composer">
      <div className="form-status-details">
        <time dateTime={new Date(detail.result.submittedAt).toISOString()}>{notificationClock.format(detail.result.submittedAt)}</time>
        <ResultLabel form={form} result={detail.result} />
      </div>
      {form.questions.map((question, index) => {
        const answer = detail.answers[index] ?? null;
        const correct = correctFormAnswer(question, answer);
        return <div className="club-form-question" key={index}>
        <strong>{index + 1}. {question.prompt}</strong>
        <p className="assignment-text form-question-hint">{formatFormAnswer(question, answer) || "Bỏ qua"}</p>
        {onAction && questionScore(question) === "auto" && <span className="hint">
          {correct ? "Đúng" : "Chưa đúng"} · {correct ? questionPoints(question) : 0}/{questionPoints(question)} điểm
        </span>}
        {onAction && detail.toGrade?.includes(index) && <Field label={`Điểm câu ${index + 1} · Tối đa ${questionPoints(question)}`}>
          <input name={"mark-" + index} type="number" min={0} max={questionPoints(question)} defaultValue={detail.marks?.[index]} />
        </Field>}
        </div>;
      })}
      {onAction && form.mode === "quiz" && <>
        <Field label="Nhận xét"><textarea name="feedback" rows={3} maxLength={formLimits.description} defaultValue={detail.result.feedback} /></Field>
        <FormFooter label="Lưu kết quả" busy={busy} onCancel={onClose} />
      </>}
    </form>}
  </Dialog>;
}
