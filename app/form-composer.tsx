"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Copy, Eye, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { addDays, dateLabel, meetingSlipPolicyApplies, uid, type Member, type Week } from "../lib/club";
import { type ClubFormView, type FormAudience } from "../lib/club-forms";
import {
  autoQuestionCount, formLimits, formQuestionTypes, hasOptions, parseFormQuestions, questionScore, questionType,
  type FormMode, type FormQuestion, type FormQuestionType,
} from "../lib/form-questions";
import { canChangeScoreThrough } from "../lib/score-deadlines";
import { FormAnswerFields } from "./form-answer-fields";
import { DateTimeInput } from "./time-input";
import { Button, Field, FormFooter, PanelHead } from "./ui";

export type FormAct = (action: string, data: Record<string, unknown>, message: string, close?: boolean, onError?: (message: string) => void) => Promise<boolean>;
type Draft = FormQuestion & { id: string; answerLines?: string };
const typeLabels: Record<FormQuestionType, string> = {
  choice: "Chọn một đáp án", multiple: "Chọn nhiều đáp án", text: "Văn bản",
  rating: "Đánh giá", date: "Ngày", ranking: "Xếp thứ tự",
};
const newQuestion = (type: FormQuestionType, mode: FormMode): Draft => ({
  id: uid(), type, prompt: "", options: hasOptions(type) ? ["", ""] : [], scale: type === "rating" ? 5 : undefined,
  score: mode === "quiz" ? type === "choice" || type === "multiple" ? "auto" : type === "text" ? "manual" : undefined : undefined,
  points: 1,
});
const vnTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
const localTime = (value?: number) => value === undefined ? "" : vnTime.format(value).replace(" ", "T");

export function FormComposer({ members, weeks, selectedWeek, busy, existing, onClose, onAction }: {
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  busy: boolean;
  existing?: ClubFormView;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [id] = useState(() => existing?.id ?? uid());
  const [mode, setMode] = useState<FormMode>(existing?.mode ?? "quiz");
  const [audience, setAudience] = useState<FormAudience>(existing?.audience ?? "all");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [picked, setPicked] = useState<string[]>(existing?.audience === "members" ? existing.recipients ?? [] : []);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<FormQuestionType>("choice");
  const [questions, setQuestions] = useState<Draft[]>(() => existing?.questions.map(q => ({
    ...q, type: questionType(q), score: questionScore(q), points: q.points ?? 1, id: uid(),
    answerLines: q.acceptedAnswers?.join("\n"),
  })) ?? [newQuestion("choice", "quiz")]);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<FormQuestion[]>();
  const locked = !!existing?.results?.length;
  const eligibleWeeks = weeks.filter(week => meetingSlipPolicyApplies(week.meetingDate) && !week.cancelled &&
    canChangeScoreThrough(addDays(week.id, 6))).sort((a, b) => b.id.localeCompare(a.id));
  const visible = members.filter(member => (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")));
  const change = (id: string, values: Partial<Draft>) =>
    setQuestions(items => items.map(q => q.id === id ? { ...q, ...values } : q));
  function move(index: number, direction: number) {
    setQuestions(items => {
      const moved = [...items];
      [moved[index], moved[index + direction]] = [moved[index + direction], moved[index]];
      return moved;
    });
  }
  const count = mode === "quiz" ? autoQuestionCount(questions) : 0;
  const validated = () => parseFormQuestions(questions.map(q => ({
    ...q, acceptedAnswers: q.answerLines?.split("\n").map(value => value.trim()).filter(Boolean),
  })), mode);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    try {
      const details = locked ? {} : {
        mode, audience, questions: validated(), ...(audience === "members" ? { recipients: picked } : {}),
        ...(audience === "meeting" ? { week: fields.get("week"), threshold: Number(fields.get("threshold")) } : {}),
      };
      const accepted = await onAction(existing ? "updateForm" : "publishForm", {
        id, title, description, version: existing?.version ?? 0, opensAt: fields.get("opensAt"), endsAt: fields.get("endsAt"),
        showResults: fields.get("showResults") === "on", ...details,
      }, existing ? "Đã lưu Form" : "Đã gửi Form", false, setError);
      if (accepted) onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kiểm tra lại nội dung Form.");
    }
  }
  return <section className="panel club-forms-panel work-editor">
    <div className="form-detail-header">
      <Button variant="secondary" disabled={busy} onClick={() => preview ? setPreview(undefined) : onClose()}>
        <ArrowLeft size={16} aria-hidden="true" /> {preview ? "Quay lại soạn Form" : "Quay lại Form"}
      </Button>
      {!locked && !preview && <Button variant="secondary" disabled={busy} onClick={() => {
        setError("");
        try { setPreview(validated()); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Kiểm tra lại câu hỏi."); }
      }}><Eye size={17} aria-hidden="true" /> Xem trước</Button>}
    </div>
    {preview && <div className="form-preview">
      <PanelHead title={title.trim() || "Xem trước Form"} description={description.trim()} />
      <FormAnswerFields questions={preview} preview />
    </div>}
    <form onSubmit={save} hidden={!!preview}>
      <PanelHead title={existing ? "Sửa Form" : "Tạo Form"} />
      <div className="work-editor-layout">
        <div className="work-editor-fields">
          {!locked && <Field label="Loại Form">
            <select value={mode} onChange={event => {
              const value = event.target.value as FormMode;
              setMode(value);
              if (value === "survey" && audience === "meeting") setAudience("all");
            }}>
              <option value="quiz">Bài kiểm tra</option>
              <option value="survey">Khảo sát</option>
            </select>
          </Field>}
          <Field label="Tiêu đề"><input value={title} onChange={event => setTitle(event.target.value)} maxLength={formLimits.title} required /></Field>
          <Field label="Mô tả"><textarea value={description} onChange={event => setDescription(event.target.value)} rows={3} maxLength={formLimits.description} /></Field>
          {!locked && <>
            {questions.map((q, index) => <QuestionEditor key={q.id} q={q} index={index} mode={mode} total={questions.length}
              onChange={values => change(q.id, values)}
              onMove={direction => move(index, direction)}
              onCopy={() => setQuestions(items => [...items.slice(0, index + 1), { ...q, id: uid() }, ...items.slice(index + 1)])}
              onRemove={() => setQuestions(items => items.filter(item => item.id !== q.id))} />)}
            {questions.length < formLimits.questions && <div className="form-add-question">
              <Field label="Loại câu muốn thêm"><select value={kind} onChange={event => setKind(event.target.value as FormQuestionType)}>
                {formQuestionTypes.map(type => <option key={type} value={type}>{typeLabels[type]}</option>)}
              </select></Field>
              <Button variant="secondary" onClick={() => setQuestions(items => [...items, newQuestion(kind, mode)])}>
                <Plus size={16} aria-hidden="true" /> Thêm câu hỏi
              </Button>
            </div>}
          </>}
        </div>
        <div className="work-editor-fields work-editor-settings">
          {!locked && <>
            <Field label="Gửi đến">
              <select value={audience} onChange={event => setAudience(event.target.value as FormAudience)}>
                <option value="all">Tất cả thành viên</option>
                <option value="members">Thành viên được chọn</option>
                {mode === "quiz" && <option value="meeting">Người đăng ký họp</option>}
              </select>
            </Field>
            {audience === "meeting" && <>
              <Field label="Buổi họp" hint="Gửi cho người đăng ký tham gia hoặc vắng có phép">
                <select name="week" required defaultValue={existing?.attendance?.week ??
                  eligibleWeeks.find(week => week.id === selectedWeek)?.id ?? eligibleWeeks[0]?.id ?? ""}>
                  {eligibleWeeks.length === 0 && <option value="">Chưa có buổi họp còn hạn ghi điểm</option>}
                  {eligibleWeeks.map(week => <option key={week.id} value={week.id}>{dateLabel(week.meetingDate, true)} · {week.time}</option>)}
                </select>
              </Field>
              <Field label="Số câu đúng để đạt phiếu điểm danh" hint={`${count} câu trong Form được tự chấm`}>
                <input name="threshold" type="number" min={1} max={count} defaultValue={existing?.attendance?.threshold ?? 1} required />
              </Field>
            </>}
            {audience === "members" && <>
              <Field label="Tìm người nhận"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
              <fieldset className="form-recipient-list">
                <legend>Người nhận · {picked.length} đã chọn</legend>
                {visible.map(member => <label key={member.id}><input type="checkbox" checked={picked.includes(member.id)}
                  onChange={event => {
                    const checked = event.target.checked;
                    setPicked(current => checked ? [...current, member.id] : current.filter(id => id !== member.id));
                  }} /> {member.name}</label>)}
                {!visible.length && <p className="hint">Không tìm thấy thành viên</p>}
              </fieldset>
            </>}
          </>}
          <DateTimeInput name="opensAt" label="Mở nhận bài" hint="Để trống để mở ngay" defaultValue={localTime(existing?.opensAt)} />
          <DateTimeInput name="endsAt" label="Dừng nhận bài" hint="Để trống để BĐH tự đóng" defaultValue={localTime(existing?.endsAt)} />
          {mode === "quiz" && <label className="form-answer-option">
            <input type="checkbox" name="showResults" defaultChecked={existing?.showResults !== false} /> Cho người nộp xem điểm và nhận xét
          </label>}
        </div>
      </div>
      {error && <p className="notice amber" role="alert">{error}</p>}
      <FormFooter label={existing ? "Lưu Form" : "Gửi Form"} onCancel={onClose} busy={busy} />
    </form>
  </section>;
}

function QuestionEditor({ q, index, mode, total, onChange, onRemove, onCopy, onMove }: {
  q: Draft;
  index: number;
  mode: FormMode;
  total: number;
  onChange: (values: Partial<Draft>) => void;
  onRemove: () => void;
  onCopy: () => void;
  onMove: (direction: number) => void;
}) {
  const type = questionType(q);
  const auto = mode === "quiz" && q.score === "auto";
  const removeOption = (choice: number) => onChange({
    options: q.options.filter((_, item) => item !== choice),
    correct: q.correct === undefined || q.correct === choice ? undefined : q.correct - Number(q.correct > choice),
    correctOptions: q.correctOptions?.filter(item => item !== choice).map(item => item - Number(item > choice)),
  });
  return <fieldset className="club-form-question form-question-editor">
    <legend>Câu {index + 1}</legend>
    <div className="form-question-toolbar">
      <Field label="Loại câu hỏi"><select value={type} onChange={event => {
        const value = event.target.value as FormQuestionType;
        const defaults = newQuestion(value, mode);
        onChange({ type: value, options: hasOptions(value) && q.options.length ? q.options : defaults.options,
          correct: undefined, correctOptions: undefined, answerLines: undefined, scale: defaults.scale, score: defaults.score, points: defaults.points });
      }}>{formQuestionTypes.map(kind => <option value={kind} key={kind}>{typeLabels[kind]}</option>)}</select></Field>
      <div className="form-question-tools">
        <Button variant="secondary" aria-label="Đưa câu lên" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={16} /></Button>
        <Button variant="secondary" aria-label="Đưa câu xuống" disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown size={16} /></Button>
        <Button variant="secondary" aria-label="Nhân bản câu" disabled={total >= formLimits.questions} onClick={onCopy}><Copy size={16} /></Button>
        <Button variant="secondary" aria-label="Xóa câu" disabled={total === 1} onClick={onRemove}><Trash2 size={16} /></Button>
      </div>
    </div>
    <Field label="Nội dung câu hỏi">
      <input value={q.prompt} maxLength={formLimits.question} required onChange={event => onChange({ prompt: event.target.value })} />
    </Field>
    {hasOptions(type) && <>
      {auto && <p className="hint form-question-hint">Đánh dấu phương án đúng</p>}
      {q.options.map((value, choice) => <div className="form-option-edit" key={choice}>
        {auto && <input type={type === "multiple" ? "checkbox" : "radio"} name={q.id}
          aria-label={`Phương án ${choice + 1} đúng`} checked={type === "multiple" ? q.correctOptions?.includes(choice) ?? false : q.correct === choice}
          onChange={event => onChange(type === "multiple" ? {
            correctOptions: event.target.checked ? [...(q.correctOptions ?? []), choice] : q.correctOptions?.filter(item => item !== choice),
          } : { correct: choice })} />}
        <input aria-label={`Phương án ${choice + 1}`} value={value} required maxLength={formLimits.option}
          placeholder={`Phương án ${choice + 1}`} onChange={event => {
            const value = event.target.value;
            onChange({ options: q.options.map((option, i) => i === choice ? value : option) });
          }} />
        {q.options.length > 2 && <Button variant="secondary" aria-label={`Xóa phương án ${choice + 1}`} onClick={() => removeOption(choice)}>
          <Trash2 size={15} />
        </Button>}
      </div>)}
      {q.options.length < formLimits.options && <div><Button variant="secondary" onClick={() => onChange({ options: [...q.options, ""] })}>
        <Plus size={15} aria-hidden="true" /> Thêm phương án
      </Button></div>}
    </>}
    {type === "rating" && <Field label="Số mức đánh giá"><select value={q.scale ?? 5} onChange={event => onChange({ scale: Number(event.target.value), correct: undefined })}>
      {[3, 4, 5, 6, 7, 8, 9, 10].map(scale => <option key={scale}>{scale}</option>)}
    </select></Field>}
    <div className="form-question-flags">
      <label className="form-answer-option"><input type="checkbox" checked={q.required !== false}
        onChange={event => onChange({ required: event.target.checked })} /> Bắt buộc</label>
      {type === "text" && <label className="form-answer-option"><input type="checkbox" checked={!!q.longAnswer}
        onChange={event => onChange({ longAnswer: event.target.checked })} /> Trả lời dài</label>}
    </div>
    {mode === "quiz" && <>
      <div className="form-grid">
        <Field label="Cách chấm"><select value={q.score ?? ""} onChange={event => onChange({
          score: (event.target.value || undefined) as Draft["score"],
        })}>
          <option value="">Không tính điểm</option>
          {type !== "ranking" && <option value="auto">Tự chấm</option>}
          <option value="manual">BĐH chấm</option>
        </select></Field>
        {q.score && <Field label="Điểm tối đa"><input type="number" min={1} max={100} value={q.points || ""} required
          onChange={event => onChange({ points: Number(event.target.value) })} /></Field>}
      </div>
      {auto && type === "text" && <Field label="Đáp án chấp nhận" hint="Mỗi đáp án một dòng">
        <textarea value={q.answerLines ?? ""} rows={2} onChange={event => onChange({ answerLines: event.target.value })} required />
      </Field>}
      {auto && type === "date" && <Field label="Ngày đúng"><input type="date" value={q.answerLines ?? ""}
        onChange={event => onChange({ answerLines: event.target.value })} required /></Field>}
      {auto && type === "rating" && <Field label="Mức đúng"><select value={q.correct ?? ""} required
        onChange={event => onChange({ correct: Number(event.target.value) })}>
        <option value="">Chọn mức đúng</option>
        {Array.from({ length: q.scale ?? 5 }, (_, i) => i + 1).map(value => <option key={value}>{value}</option>)}
      </select></Field>}
    </>}
    <details className="form-answer-key" open={q.section ? true : undefined}>
      <summary>Tiêu đề phần</summary>
      <Field label="Bắt đầu phần mới tại câu này">
        <input value={q.section ?? ""} maxLength={formLimits.section} onChange={event => onChange({ section: event.target.value })} />
      </Field>
    </details>
  </fieldset>;
}
