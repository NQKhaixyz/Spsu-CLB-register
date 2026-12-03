"use client";

import { useState } from "react";
import { formLimits, parseFormAnswers, questionPoints, questionType, type FormAnswer, type FormQuestion } from "../lib/form-questions";
import { Button } from "./ui";

export function FormAnswerFields({ questions, busy = false, onAnswer, preview = false }: {
  questions: FormQuestion[];
  busy?: boolean;
  onAnswer?: (answers: FormAnswer[]) => Promise<void>;
  preview?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [trial, setTrial] = useState(false);
  return <form className="club-form-composer" onSubmit={async event => {
    event.preventDefault();
    setMessage("");
    setTrial(false);
    const values = new FormData(event.currentTarget);
    try {
      const answers = parseFormAnswers(questions, questions.map((question, index) => {
        const field = `answer-${index}`;
        const type = questionType(question);
        if (type === "multiple" || type === "ranking") return values.getAll(field).filter(Boolean).map(Number);
        const answer = values.get(field);
        return type === "choice" || type === "rating" ? (answer === null ? null : Number(answer)) : answer;
      }));
      if (preview) setTrial(true);
      else await onAnswer?.(answers);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Kiểm tra lại các câu trả lời.");
    }
  }}>
    {questions.map((question, index) => <div key={index} className="form-answer-group">
      {question.section && <h3 className="form-section-title">{question.section}</h3>}
      <fieldset className="club-form-question">
        <legend>{index + 1}. {question.prompt || "Câu hỏi"}{question.required !== false &&
          <span className="form-required" aria-label="Bắt buộc"> *</span>}</legend>
        {questionPoints(question) > 0 && <p className="hint form-question-hint">{questionPoints(question)} điểm</p>}
        <QuestionInput question={question} index={index} />
      </fieldset>
    </div>)}
    {message && <p className="notice amber" role="alert">{message}</p>}
    {trial && <p className="notice" role="status">Đã kiểm tra các câu trả lời trong bản xem trước</p>}
    <div><Button type="submit" disabled={busy}>{preview ? "Thử nộp" : "Nộp Form"}</Button></div>
  </form>;
}

function QuestionInput({ question, index }: { question: FormQuestion; index: number }) {
  const name = `answer-${index}`;
  const type = questionType(question);
  const required = question.required !== false;
  if (type === "text") return question.longAnswer
    ? <textarea name={name} aria-label={question.prompt} maxLength={formLimits.text} required={required} rows={4} />
    : <input name={name} aria-label={question.prompt} maxLength={formLimits.text} required={required} />;
  if (type === "date") return <input name={name} aria-label={question.prompt} type="date" required={required} />;
  if (type === "ranking") return <RankingInput name={name} options={question.options} required={required} />;
  if (type === "rating") return <div className="form-ratings">
    {Array.from({ length: question.scale ?? 5 }, (_, i) => i + 1).map(value => <label key={value}>
      <input name={name} type="radio" value={value} required={required} /> <span>{value}</span>
    </label>)}
  </div>;
  return <>
    {type === "multiple" && <p className="hint form-question-hint">Có thể chọn nhiều đáp án</p>}
    {question.options.map((option, choice) => <label key={choice} className="form-answer-option">
      <input type={type === "multiple" ? "checkbox" : "radio"} name={name} value={choice}
        required={type === "choice" && required} />
      <span>{option}</span>
    </label>)}
  </>;
}

function RankingInput({ name, options, required }: { name: string; options: string[]; required: boolean }) {
  const [ranking, setRanking] = useState<string[]>(() => options.map(() => ""));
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
        {options.map((option, i) => <option key={i} value={i}
          disabled={ranking.some((choice, position) => position !== index && choice === String(i))}>{option}</option>)}
      </select>
    </label>)}
  </div>;
}
