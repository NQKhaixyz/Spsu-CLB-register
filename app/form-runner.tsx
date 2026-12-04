"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormResult } from "../lib/club-forms";
import type { FormEntryView } from "../lib/form-entry";
import { correctFormAnswer, correctQuestionAnswer, formatFormAnswer, questionScore, type FormAnswer, type FormQuestion } from "../lib/form-questions";
import { formatScore } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { FormAnswerFields, type FormInput } from "./form-answer-fields";
import { Badge, Button, Empty, PanelHead } from "./ui";
import { WorkFileLinks } from "./work-file-fields";
import { WorkText } from "./work-text";

type EntryDetail = { answers: FormAnswer[]; questions: FormQuestion[]; result: FormResult; editedAt: number };
const resultLabels = { pass: "Đạt", fail: "Chưa đạt", pending: "Chờ chấm" };
const resultTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short", hourCycle: "h23" });

export function EntryResult({ result, maximum }: { result: FormResult; maximum: number }) {
  return <>
    {result.points !== undefined && <span>{result.pending ? "Điểm tạm tính " : "Điểm "}<strong>{formatScore(result.points)}/{formatScore(maximum)}</strong></span>}
    {result.correct !== undefined && <span>Đúng {result.correct} · Sai {result.incorrect ?? 0}</span>}
    {!!result.pending && <span>Chờ chấm {result.pending} câu</span>}
    {result.pass && <Badge status={result.pass === "pass" ? "attending" : result.pass === "fail" ? "absent" : "neutral"}>{resultLabels[result.pass]}</Badge>}
    {result.attendancePassed !== undefined && <Badge status={result.attendancePassed ? "attending" : "absent"}>
      {result.attendancePassed ? "Đạt phiếu điểm danh" : "Chưa đạt phiếu điểm danh"}
    </Badge>}
  </>;
}

export function AnswerItems({ formId, attempt, questions, answers }: { formId: string; attempt?: string; questions: FormQuestion[]; answers: FormAnswer[] }) {
  return <ol className="form-answer-key">
    {questions.map((question, index) => {
      const answer = answers[index] ?? null;
      const expected = correctQuestionAnswer(question);
      const files = answer && typeof answer === "object" && !Array.isArray(answer) ? answer.files : undefined;
      const feedback = expected !== null && (correctFormAnswer(question, answer) ? question.correctFeedback : question.incorrectFeedback);
      return <li key={index}>
        <span className="work-question-title"><WorkText text={question.prompt} emphasis={question.promptEmphasis} /></span>
        {files?.length ? <WorkFileLinks files={files} href={id => workFileUrl(id, { form: formId, attempt })} />
          : <p className="assignment-text">{formatFormAnswer(question, answer) || "Bỏ trống"}</p>}
        {expected !== null && questionScore(question) === "auto" && <p className="hint">Đáp án · {formatFormAnswer(question, expected)}</p>}
        {question.explanation && <p className="assignment-text">{question.explanation}</p>}
        {feedback && <p className="hint">{feedback}</p>}
      </li>;
    })}
  </ol>;
}

export default function FormRunner({ id, publicPage = false, onSubmitted }: { id: string; publicPage?: boolean; onSubmitted?: () => Promise<void> }) {
  const endpoint = `/api/form-entry?id=${encodeURIComponent(id)}`;
  const [view, setView] = useState<FormEntryView>();
  const [detail, setDetail] = useState<EntryDetail>();
  const [editing, setEditing] = useState(false);
  const [freshResult, setFreshResult] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [clock, setClock] = useState(0);
  const offset = useRef(0);
  const pending = useRef<Promise<void> | undefined>(undefined);
  const delayedSave = useRef<number | undefined>(undefined);
  const latest = useRef<FormInput | undefined>(undefined);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    const data = await response.json() as FormEntryView & { error?: string };
    if (!response.ok) throw new Error(data.error || "Chưa mở được Form");
    if (signal?.aborted) return;
    offset.current = data.now - Date.now();
    setClock(data.now);
    setView(data);
    setError("");
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => {
      controller.abort();
      window.clearTimeout(delayedSave.current);
    };
  }, [refresh]);

  const nextChange = view?.session?.deadline ?? (view?.scheduled ? view.opensAt : view?.closed ? undefined : view?.endsAt);
  useEffect(() => {
    if (nextChange === undefined) return;
    let refreshed = false;
    const sync = () => {
      const now = Date.now() + offset.current;
      setClock(now);
      if (now >= nextChange && !refreshed) {
        refreshed = true;
        void refresh().then(async () => {
          if (view?.session?.deadline) { setFreshResult(true); await onSubmitted?.(); }
        }).catch(cause => { refreshed = false; setError(cause.message); });
      }
    };
    const timer = window.setInterval(sync, view?.session?.deadline ? 500 : 1000);
    return () => window.clearInterval(timer);
  }, [nextChange, refresh, view?.session?.deadline, onSubmitted]);

  async function send(action: "start" | "save" | "submit" | "edit", input?: FormInput, silent = false) {
    if (!view) return;
    if (action !== "save") window.clearTimeout(delayedSave.current);
    if (pending.current) await pending.current.catch(() => {});
    if (!silent) { setBusy(true); setStatus(""); }
    const run = async () => {
      const responseId = action === "edit" ? detail?.result.id : view.session?.id ?? crypto.randomUUID();
      const command = JSON.stringify({ action, responseId, version: view.version, answers: input?.answers,
        keepFiles: input?.keepFiles, expectedEdit: detail?.editedAt });
      const body = input?.uploads.length ? new FormData() : undefined;
      if (body) {
        body.set("command", command);
        for (const [field, file] of input?.uploads ?? []) body.append(field, file);
      }
      const response = await fetch(endpoint, { method: "POST", headers: body ? undefined : { "Content-Type": "application/json" }, body: body ?? command });
      const next = await response.json() as FormEntryView & { error?: string };
      if (!response.ok) throw new Error(next.error || "Chưa lưu được Form");
      offset.current = next.now - Date.now();
      setView(next);
      setError("");
      if (action === "save" && !silent) {
        setStatus("Đã lưu tiến độ");
        latest.current = undefined;
        setRevision(value => value + 1);
      }
      if (action === "submit" || action === "edit") {
        setFreshResult(true);
        setDetail(undefined);
        setEditing(false);
        latest.current = undefined;
        await onSubmitted?.();
      }
    };
    const task = run();
    pending.current = task;
    try { await task; } catch (cause) {
      if (!silent) setError(cause instanceof Error ? cause.message : "Chưa lưu được Form");
    } finally {
      if (pending.current === task) pending.current = undefined;
      if (!silent) setBusy(false);
    }
  }

  async function selectAttempt(attempt: string, edit = false) {
    setError("");
    try {
      const response = await fetch(`${endpoint}&attempt=${encodeURIComponent(attempt)}`, { cache: "no-store" });
      const content = await response.json() as EntryDetail & { error?: string };
      if (!response.ok) throw new Error(content.error || "Chưa mở được câu trả lời");
      setDetail(content);
      setEditing(edit);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa mở được câu trả lời"); }
  }

  if (!view) return error ? <Empty title={error} action={<Button variant="secondary" onClick={() => void refresh().catch(cause => setError(cause.message))}>Thử lại</Button>} />
    : <p className="hint" role="status">Đang mở Form</p>;
  const { session, results, settings } = view;
  const response = results.at(-1);
  const remaining = session?.deadline === undefined ? undefined : Math.max(0, Math.ceil((session.deadline - clock) / 1000));
  const oldAnswers = settings.saveResponses !== false || settings.receipt || settings.editResponses;
  const canEdit = !view.closed && !view.scheduled && settings.editResponses && !settings.duration;
  const receipt = (value: EntryDetail) => {
    const content = [view.title, `Nộp lúc ${resultTime.format(value.result.submittedAt)}`,
      ...value.questions.map((question, index) => `${index + 1}. ${question.prompt}\n${formatFormAnswer(question, value.answers[index] ?? null)}`)].join("\n\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ban-xac-nhan-form.txt";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="form-runner">
    {publicPage && <><PanelHead title={view.title} />{view.description && <p className="assignment-text">
      <WorkText text={view.description} emphasis={view.descriptionEmphasis} /></p>}</>}
    {error && <p className="notice amber" role="alert">{error}</p>}
    {status && <p className="hint" role="status">{status}</p>}
    {session && !editing && <>
      {remaining !== undefined && <p className="notice form-countdown" aria-label="Thời gian còn lại">
        Còn {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
      </p>}
      <FormAnswerFields key={`${session.id}/${revision}`} formId={id} attempt={session.id} questions={view.questions} settings={settings}
        initial={session.answers} busy={busy || remaining === 0 || view.closed} onAnswer={input => send("submit", input)} onDraft={input => send("save", input)}
        onChange={remaining === undefined ? undefined : (input => {
          latest.current = input;
          window.clearTimeout(delayedSave.current);
          if (input.uploads.length) return;
          delayedSave.current = window.setTimeout(() => { if (latest.current) void send("save", latest.current, true); }, 700);
        })} />
    </>}
    {!session && !editing && <>
      {response && <div className="notice form-result-card" role="status">
        <strong>{settings.thankYou || "Đã nộp Form"}</strong>
        {view.official && <EntryResult result={view.official} maximum={view.maxPoints} />}
      </div>}
      {response?.feedback && <p>{response.feedback}</p>}
      {oldAnswers && results.length > 0 && <ul className="club-form-results">
        {results.map((result, index) => <li key={result.id ?? index}>
          <span>Lượt {index + 1} · {resultTime.format(result.submittedAt)}</span>
          <span><EntryResult result={result} maximum={view.maxPoints} />
            {result.id && <Button variant="secondary" onClick={() => void selectAttempt(result.id!)}>Xem bài</Button>}
            {canEdit && result.id && <Button variant="secondary" onClick={() => void selectAttempt(result.id!, true)}>Sửa</Button>}
          </span>
        </li>)}
      </ul>}
      {view.canStart && (!freshResult || !settings.hideAnother) && <Button disabled={busy} onClick={() => void send("start")}>
        {response ? "Gửi lượt khác" : settings.duration ? `Bắt đầu · ${settings.duration} phút` : "Bắt đầu trả lời"}
      </Button>}
      {!response && !view.canStart && <Empty title={view.scheduled ? "Form chưa mở" : "Form đã đóng"} />}
    </>}
    {detail && <section className="club-form-question">
      <div className="form-detail-header"><h3>{editing ? "Sửa lượt đã nộp" : "Câu trả lời đã nộp"}</h3>
        <Button variant="secondary" onClick={() => { setDetail(undefined); setEditing(false); }}>Đóng</Button>
      </div>
      {editing ? <FormAnswerFields formId={id} attempt={detail.result.id} questions={view.questions} settings={settings}
        initial={detail.answers} busy={busy} onAnswer={input => send("edit", input)} /> : <>
        <AnswerItems formId={id} attempt={detail.result.id} questions={detail.questions} answers={detail.answers} />
        {settings.receipt && <Button variant="secondary" onClick={() => receipt(detail)}>Tải bản xác nhận</Button>}
      </>}
    </section>}
  </div>;
}
