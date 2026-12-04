"use client";

import { useState } from "react";
import { correctQuestionAnswer, formLimits, formatFormAnswer, parseFormAnswers, questionPoints, questionType, type FormAnswer, type FormQuestion } from "../lib/form-questions";
import { shuffledIndices, type AdvancedFormSettings } from "../lib/form-settings";
import { workFileUrl } from "../lib/work-files";
import { Button } from "./ui";
import { WorkText } from "./work-text";
import { workFileAccept } from "./work-file-fields";

export type FormInput = { answers: FormAnswer[]; uploads: [string, File][]; keepFiles: string[] };

function readInputs(questions: FormQuestion[], fields: FormData, incomplete: boolean, initial?: FormAnswer[]): FormInput {
  const uploads: [string, File][] = [];
  const keepFiles = fields.getAll("keepFile").map(String);
  const answers = questions.map((question, index) => {
    const field = `answer-${index}`;
    const type = questionType(question);
    if (type === "upload") {
      const files = fields.getAll(field).filter((value): value is File => value instanceof File && !!value.name);
      const retained = initial?.[index];
      const old = retained && typeof retained === "object" && !Array.isArray(retained)
        ? retained.files.filter(file => keepFiles.includes(file.id)) : [];
      if (old.length + files.length > 5) throw new Error("Mỗi câu nhận tối đa 5 tệp");
      uploads.push(...files.map((file): [string, File] => [field, file]));
      return files.length || old.length ? { files: [...old, ...files.map(file => ({ id: "local", type: file.type, name: file.name, bytes: file.size }))] } : null;
    }
    if (type === "likert") {
      const options = (question.statements ?? []).map((_, row) => fields.get(`${field}-${row}`));
      if (options.some(value => value === null)) return null;
      return options.map(Number);
    }
    if (type === "multiple" || type === "ranking") {
      const values = fields.getAll(field).filter(Boolean).map(Number);
      return type === "ranking" && values.length !== question.options.length ? null : values;
    }
    const answer = fields.get(field);
    return type === "choice" || type === "rating" ? (answer === null ? null : Number(answer)) : answer;
  });
  return { answers: parseFormAnswers(questions, answers, incomplete), uploads, keepFiles };
}

export function FormAnswerFields({ questions, busy = false, onAnswer, onDraft, onChange, preview = false, formId, attempt,
  settings, initial, imageUrls }: {
  questions: FormQuestion[];
  busy?: boolean;
  onAnswer?: (value: FormInput) => Promise<void>;
  onDraft?: (value: FormInput) => Promise<void>;
  onChange?: (value: FormInput) => void;
  preview?: boolean;
  formId?: string;
  attempt?: string;
  settings?: AdvancedFormSettings;
  initial?: FormAnswer[];
  imageUrls?: ReadonlyMap<number, string>;
}) {
  const [message, setMessage] = useState("");
  const [trial, setTrial] = useState(false);
  const [answered, setAnswered] = useState(initial?.filter(value => value !== null).length ?? 0);
  const indices = settings?.shuffle && attempt ? shuffledIndices(questions.length, attempt, settings.shuffle === "locked" ?
    { from: settings.lockFrom ?? 1, to: settings.lockTo ?? 1 } : undefined) : questions.map((_, index) => index);
  return <form className="club-form-composer" onChange={event => {
    try {
      const draft = readInputs(questions, new FormData(event.currentTarget), true, initial);
      setAnswered(draft.answers.filter(value => value !== null).length);
      onChange?.(draft);
    } catch { /* A field can be incomplete while the person is typing. */ }
  }} onSubmit={async event => {
    event.preventDefault();
    setMessage("");
    setTrial(false);
    const values = new FormData(event.currentTarget);
    try {
      const draft = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "draft";
      const answers = readInputs(questions, values, draft, initial);
      if (preview) setTrial(true);
      else if (draft) await onDraft?.(answers);
      else await onAnswer?.(answers);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Kiểm tra lại các câu trả lời.");
    }
  }}>
    {settings?.progress && <label className="form-progress">Đã trả lời {answered}/{questions.length} câu
      <progress max={questions.length} value={answered} /></label>}
    {indices.map((index, displayIndex) => {
      const question = questions[index];
      const options = question.shuffleOptions && attempt ? shuffledIndices(question.options.length, `${attempt}/${index}`) : undefined;
      const image = imageUrls?.get(index) ?? (question.image && formId ? workFileUrl(question.image.id, { form: formId }) : undefined);
      return <div key={index} className="form-answer-group">
      {question.section && <h3 className="form-section-title">{question.section}</h3>}
      <fieldset className="club-form-question">
        <legend>{!settings?.hideNumbers && `${displayIndex + 1}. `}<WorkText text={question.prompt || "Câu hỏi"} emphasis={question.promptEmphasis} />{question.required !== false &&
          <span className="form-required" aria-label="Bắt buộc"> *</span>}</legend>
        {image && <img src={image} alt="Ảnh minh họa câu hỏi" className="form-question-image" loading="lazy" />}
        {questionPoints(question) > 0 && <p className="hint form-question-hint">{questionPoints(question)} điểm</p>}
        <QuestionInput question={question} index={index} value={initial?.[index]} options={options} />
        {settings?.practice && correctQuestionAnswer(question) !== null && <details className="form-answer-key">
          <summary>Xem đáp án</summary><p>{formatFormAnswer(question, correctQuestionAnswer(question))}</p>
          {question.explanation && <p>{question.explanation}</p>}
        </details>}
      </fieldset>
    </div>;
    })}
    {message && <p className="notice amber" role="alert">{message}</p>}
    {trial && <p className="notice" role="status">Đã kiểm tra các câu trả lời trong bản xem trước</p>}
    <div className="form-footer">
      {onDraft && <Button type="submit" variant="secondary" value="draft" formNoValidate disabled={busy}>Lưu tiến độ</Button>}
      <Button type="submit" disabled={busy}>{preview ? "Thử nộp" : "Nộp Form"}</Button>
    </div>
  </form>;
}

function QuestionInput({ question, index, value, options = question.options.map((_, index) => index) }: {
  question: FormQuestion; index: number; value?: FormAnswer; options?: number[];
}) {
  const name = `answer-${index}`;
  const type = questionType(question);
  const required = question.required !== false;
  if (type === "text") return question.longAnswer
    ? <textarea name={name} defaultValue={typeof value === "string" ? value : ""} aria-label={question.prompt} maxLength={formLimits.text} required={required} rows={4} />
    : <input name={name} defaultValue={typeof value === "string" ? value : ""} aria-label={question.prompt} maxLength={formLimits.text} required={required} />;
  if (type === "date") return <input name={name} defaultValue={typeof value === "string" ? value : ""} aria-label={question.prompt} type="date" required={required} />;
  if (type === "upload") return <>
    <input name={name} type="file" aria-label={question.prompt} accept={workFileAccept} multiple />
    {value && typeof value === "object" && !Array.isArray(value) && value.files.map(file => <label className="work-keep-file" key={file.id}>
      <input name="keepFile" type="checkbox" defaultChecked value={file.id} /> Giữ {file.name}
    </label>)}
  </>;
  if (type === "likert") return <div className="form-ranking">
    {question.statements?.map((statement, row) => <label className="field" key={row}>
      <span>{statement}</span><select name={`${name}-${row}`} required={required} defaultValue={Array.isArray(value) ? value[row] : ""}>
        <option value="" disabled>Chọn mức độ</option>
        {options.map(choice => <option key={choice} value={choice}>{question.options[choice]}</option>)}
      </select>
    </label>)}
  </div>;
  if (type === "ranking") return <RankingInput name={name} options={question.options} order={options} required={required} initial={Array.isArray(value) ? value : []} />;
  if (type === "rating") return <div className="form-ratings">
    {Array.from({ length: question.scale ?? 5 }, (_, i) => i + 1).map(rating => <label key={rating}>
      <input name={name} type="radio" value={rating} required={required} defaultChecked={value === rating} /> <span>{rating}</span>
    </label>)}
  </div>;
  return <>
    {type === "multiple" && <p className="hint form-question-hint">Có thể chọn nhiều đáp án</p>}
    {options.map(choice => <label key={choice} className="form-answer-option">
      <input type={type === "multiple" ? "checkbox" : "radio"} name={name} value={choice}
        required={type === "choice" && required} defaultChecked={Array.isArray(value) ? value.includes(choice) : value === choice} />
      <span>{question.options[choice]}</span>
    </label>)}
  </>;
}

function RankingInput({ name, options, order, required, initial }: { name: string; options: string[]; order: number[]; required: boolean; initial: number[] }) {
  const [ranking, setRanking] = useState<string[]>(() => options.map((_, index) => String(initial[index] ?? "")));
  const filled = ranking.some(Boolean);
  return <div className="form-ranking">
    {options.map((_, index) => <label className="field" key={index}>
      <span>Hạng {index + 1}</span>
      <select name={name} aria-label={`Hạng ${index + 1}`} value={ranking[index]} required={required || filled}
        onChange={event => {
          const value = event.currentTarget.value;
          setRanking(current => current.map((choice, i) => i === index ? value : choice));
        }}>
        <option value="">Chọn phương án</option>
        {order.map(i => <option key={i} value={i}
          disabled={ranking.some((choice, position) => position !== index && choice === String(i))}>{options[i]}</option>)}
      </select>
    </label>)}
  </div>;
}
