"use client";

import { ArrowLeft, Check, ClipboardList, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { addDays, dateLabel, meetingSlipPolicyApplies, uid, type Member, type Week } from "../lib/club";
import { canReceiveForm, formLimits, type ClubFormView, type FormAudience } from "../lib/club-forms";
import { canChangeScoreThrough } from "../lib/score-deadlines";
import { MemberName } from "./member-identity";
import { Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";

type Act = (action: string, data: Record<string, unknown>, message: string, close?: boolean, onError?: (message: string) => void) => Promise<boolean>;
type DraftQuestion = { id: string; prompt: string; options: string[]; correct: number };
const newQuestion = (): DraftQuestion => ({ id: uid(), prompt: "", options: ["", ""], correct: -1 });
const audienceOptions: { id: FormAudience; label: string }[] = [
  { id: "all", label: "Tất cả thành viên" },
  { id: "meeting", label: "Người đăng ký họp" },
  { id: "members", label: "Thành viên được chọn" },
];

export default function ClubForms({ forms, members, weeks, selectedWeek, focusId, isAdmin, busy, onAction, onView }: {
  forms: ClubFormView[];
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  focusId?: string;
  isAdmin: boolean;
  busy: boolean;
  onAction: Act;
  onView: (id: string) => void;
}) {
  const [selected, setSelected] = useState(focusId);
  const [compose, setCompose] = useState(false);
  const form = forms.find(item => item.id === selected);
  const meeting = form?.attendance && weeks.find(week => week.id === form.attendance?.week);
  const recipients = members.filter(canReceiveForm);
  if (form) return <section className="panel club-forms-panel">
    <div className="form-detail-header">
      <Button variant="secondary" onClick={() => setSelected(undefined)}><ArrowLeft size={16} /> Danh sách Form</Button>
      <Badge status={form.closed ? "neutral" : "attending"}>{form.closed ? "Đã đóng" : "Đang nhận câu trả lời"}</Badge>
    </div>
    <PanelHead title={form.title} description={form.description || undefined} />
    {form.attendance && <p className="hint">
      Phiếu điểm danh{meeting?.meetingDate ? " · " + dateLabel(meeting.meetingDate, true) : ""} · Đạt từ {form.attendance.threshold}/{form.questions.length} câu đúng
    </p>}
    {isAdmin
      ? <AdminFormResults form={form} members={members} busy={busy} onAction={onAction} />
      : <RespondToForm key={form.id} form={form} busy={busy} onAction={onAction} />}
  </section>;
  return <section className="panel club-forms-panel">
    <PanelHead title="Form" />
    {isAdmin && <div className="form-detail-header">
      <Button onClick={() => setCompose(true)}><Plus size={16} /> Tạo Form</Button>
    </div>}
    {forms.length > 0 ? <ul className="club-form-list">
      {forms.map(item => <li key={item.id}>
        <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
          <ClipboardList size={20} aria-hidden="true" />
          <span><strong>{item.title}</strong><small>{item.questions.length} câu hỏi{item.attendance ? " · Phiếu điểm danh" : ""}</small></span>
          <span className="form-list-status">{isAdmin ? `${item.results?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
            : item.result ? "Đã nộp" : item.closed ? "Đã đóng" : "Chưa nộp"}</span>
        </button>
      </li>)}
    </ul> : <Empty title={isAdmin ? "Chưa tạo Form nào" : "Bạn chưa có Form cần trả lời"} />}
    {compose && <FormComposer members={recipients} weeks={weeks} selectedWeek={selectedWeek} busy={busy}
      onClose={() => setCompose(false)} onAction={onAction} />}
  </section>;
}

function FormComposer({ members, weeks, selectedWeek, busy, onClose, onAction }: {
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  busy: boolean;
  onClose: () => void;
  onAction: Act;
}) {
  const [formId] = useState(uid);
  const [audience, setAudience] = useState<FormAudience>("all");
  const [questions, setQuestions] = useState<DraftQuestion[]>(() => [newQuestion()]);
  const [error, setError] = useState("");
  const eligibleWeeks = weeks.filter(week => meetingSlipPolicyApplies(week.meetingDate) && !week.cancelled && canChangeScoreThrough(addDays(week.id, 6)))
    .sort((a, b) => b.id.localeCompare(a.id));
  const changeQuestion = (id: string, update: Partial<DraftQuestion>) =>
    setQuestions(items => items.map(item => item.id === id ? { ...item, ...update } : item));
  const publish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    if (questions.some(question => question.correct < 0)) return setError("Chọn một đáp án đúng cho mỗi câu hỏi.");
    if (await onAction("publishForm", {
      id: formId, title: data.get("title"), description: data.get("description"), audience,
      questions: questions.map(({ prompt, options, correct }) => ({ prompt, options, correct })),
      ...(audience === "meeting" ? { week: data.get("week"), threshold: Number(data.get("threshold")) } : {}),
      ...(audience === "members" ? { recipients: data.getAll("recipient") } : {}),
    }, "Đã gửi Form", false, setError)) onClose();
  };

  return <Dialog title="Tạo Form" wide onClose={onClose} busy={busy}>
    <form onSubmit={publish} className="club-form-composer">
      <Field label="Tiêu đề"><input name="title" maxLength={formLimits.title} required /></Field>
      <Field label="Mô tả"><textarea name="description" rows={2} maxLength={formLimits.description} /></Field>
      <Field label="Gửi đến">
        <select value={audience} onChange={event => setAudience(event.currentTarget.value as FormAudience)}>
          {audienceOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </Field>
      {audience === "meeting" && <div className="form-grid">
        <Field label="Buổi họp" hint="Gửi cho người đã đăng ký tham gia hoặc vắng có phép">
          <select name="week" required defaultValue={eligibleWeeks.find(week => week.id === selectedWeek)?.id ?? eligibleWeeks[0]?.id ?? ""}>
            {eligibleWeeks.length === 0 && <option value="">Chưa có buổi họp còn hạn ghi điểm</option>}
            {eligibleWeeks.map(week => <option key={week.id} value={week.id}>{dateLabel(week.meetingDate, true)} · {week.time}</option>)}
          </select>
        </Field>
        <Field label="Số câu đúng để đạt phiếu điểm danh">
          <input name="threshold" type="number" min={1} max={questions.length} step={1} defaultValue={1} required />
        </Field>
      </div>}
      {audience === "members" && <fieldset className="form-recipient-list">
        <legend>Thành viên nhận Form</legend>
        {members.map(member => <label key={member.id}><input type="checkbox" name="recipient" value={member.id} /> {member.name}</label>)}
      </fieldset>}
      {questions.map((question, index) => <fieldset key={question.id} className="club-form-question">
        <legend>Câu {index + 1}</legend>
        <Field label="Nội dung câu hỏi">
          <input value={question.prompt} maxLength={formLimits.question} required
            onChange={event => changeQuestion(question.id, { prompt: event.currentTarget.value })} />
        </Field>
        {question.options.map((option, choice) => <div key={choice} className="form-draft-option">
          <label className="form-correct-option">
            <input type="radio" name={question.id} checked={question.correct === choice}
              onChange={() => changeQuestion(question.id, { correct: choice })}
              aria-label={`Đáp án ${choice + 1} đúng cho câu ${index + 1}`} />
            <span>Đúng</span>
          </label>
          <input aria-label={`Đáp án ${choice + 1} câu ${index + 1}`} value={option} placeholder={`Đáp án ${choice + 1}`}
            maxLength={formLimits.option} required onChange={event => {
              const options = [...question.options];
              options[choice] = event.currentTarget.value;
              changeQuestion(question.id, { options });
            }} />
          {question.options.length > 2 && <Button variant="secondary" aria-label={`Xóa đáp án ${choice + 1}`} onClick={() => {
            const correct = question.correct === choice ? -1 : question.correct > choice ? question.correct - 1 : question.correct;
            changeQuestion(question.id, { options: question.options.filter((_, item) => item !== choice), correct });
          }}><Trash2 size={15} /></Button>}
        </div>)}
        <div className="form-question-actions">
          {question.options.length < formLimits.options && <Button variant="secondary" onClick={() => changeQuestion(question.id, { options: [...question.options, ""] })}>
            <Plus size={15} /> Đáp án
          </Button>}
          {questions.length > 1 && <Button variant="secondary" onClick={() => setQuestions(items => items.filter(item => item.id !== question.id))}>
            <Trash2 size={15} /> Xóa câu
          </Button>}
        </div>
      </fieldset>)}
      {questions.length < formLimits.questions && <Button variant="secondary" onClick={() => setQuestions(items => [...items, newQuestion()])}>
        <Plus size={16} /> Thêm câu hỏi
      </Button>}
      {error && <p className="notice amber" role="alert">{error}</p>}
      <FormFooter label="Gửi Form" onCancel={onClose} busy={busy} />
    </form>
  </Dialog>;
}

function RespondToForm({ form, busy, onAction }: { form: ClubFormView; busy: boolean; onAction: Act }) {
  const [error, setError] = useState("");
  if (form.result) {
    const passed = form.attendance && form.result.correct >= form.attendance.threshold;
    return <p className="notice" role="status">Đúng <strong>{form.result.correct}/{form.questions.length}</strong> câu
      {form.attendance && (passed ? " · Đạt ngưỡng phiếu điểm danh" : " · Chưa đạt ngưỡng phiếu điểm danh")}
    </p>;
  }
  if (form.closed) return <Empty title="Form đã đóng" />;
  return <form className="club-form-composer" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = form.questions.map((_, index) => data.get(`answer-${index}`));
    if (values.some(value => value === null)) return setError("Chọn đáp án cho tất cả câu hỏi.");
    const answers = values.map(Number);
    setError("");
    void onAction("submitForm", { id: form.id, answers }, "Đã nộp Form", false, setError);
  }}>
    {form.questions.map((question, index) => <fieldset className="club-form-question" key={index}>
      <legend>{index + 1}. {question.prompt}</legend>
      {question.options.map((option, choice) => <label key={choice} className="form-answer-option">
        <input type="radio" name={`answer-${index}`} value={choice} required />
        <span>{option}</span>
      </label>)}
    </fieldset>)}
    {error && <p className="notice amber" role="alert">{error}</p>}
    <Button type="submit" disabled={busy}>Nộp Form</Button>
  </form>;
}

function AdminFormResults({ form, members, busy, onAction }: {
  form: ClubFormView; members: Member[]; busy: boolean; onAction: Act;
}) {
  const [error, setError] = useState("");
  const results = new Map(form.results?.map(result => [result.memberId, result]));
  const people = new Map(members.map(member => [member.id, member]));
  return <>
    <div className="form-detail-header">
      <strong>{results.size}/{form.recipients?.length ?? 0} thành viên đã nộp</strong>
      {!form.closed && <Button variant="secondary" disabled={busy}
        onClick={() => { void onAction("closeForm", { id: form.id }, "Đã đóng Form", false, setError); }}>Đóng Form</Button>}
    </div>
    {error && <p className="notice amber" role="alert">{error}</p>}
    <ul className="club-form-results">
      {form.recipients?.map(id => {
        const result = results.get(id);
        const passed = result && form.attendance && result.correct >= form.attendance.threshold;
        return <li key={id}>
          <MemberName memberId={id} name={people.get(id)?.name ?? "Thành viên"} />
          <span>{result ? `${result.correct}/${form.questions.length}` : "Chưa nộp"} {passed && <Check size={15} aria-label="Đạt phiếu điểm danh" />}</span>
        </li>;
      })}
    </ul>
    <details className="form-answer-key">
      <summary>Đáp án</summary>
      <ol>{form.questions.map((question, index) => <li key={index}>{question.prompt} <strong>{question.options[question.correct ?? -1]}</strong></li>)}</ol>
    </details>
  </>;
}
