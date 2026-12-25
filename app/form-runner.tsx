"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormResult } from "../lib/club-forms";
import type { FormEntryView } from "../lib/form-entry";
import { formClosureLabel } from "../lib/form-schedule";
import { correctFormAnswer, correctQuestionAnswer, formatFormAnswer, questionScore, type FormAnswer, type FormQuestion } from "../lib/form-questions";
import { formatScore } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { FormAnswerFields, type FormInput } from "./form-answer-fields";
import { cacheFormProgress, clearFormProgress, recoverFormProgress, textFormProgress, type PendingFormProgress } from "./form-progress";
import { Badge, Button, Empty, PanelHead } from "./ui";
import { WorkFileLinks } from "./work-file-fields";
import { WorkText } from "./work-text";
import AssignmentGradingRules from "./assignment-grading-rules";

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
      {result.attendancePassed ? "Đã ghi nhận có mặt" : "Chưa ghi nhận tham gia họp"}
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
  const [pendingFiles, setPendingFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [clock, setClock] = useState(0);
  const offset = useRef(0);
  const pending = useRef<Promise<void> | undefined>(undefined);
  const delayedSave = useRef<number | undefined>(undefined);
  const latest = useRef<PendingFormProgress | undefined>(undefined);
  const sent = useRef<string | undefined>(undefined);
  const liveView = useRef<FormEntryView | undefined>(undefined);
  const flush = useRef<() => void>(() => {});

  const display = useCallback((next: FormEntryView) => {
    offset.current = next.now - Date.now();
    liveView.current = next;
    setClock(next.now);
    setView(next);
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    const data = await response.json() as FormEntryView & { error?: string };
    if (!response.ok) throw new Error(data.error || "Chưa mở được Form");
    if (signal?.aborted) return;
    const previous = liveView.current?.session;
    if (previous && !data.session) {
      clearFormProgress(previous.id);
      latest.current = undefined;
      setPendingFiles(false);
      setStatus("");
    }
    const session = data.session;
    if (session && !previous) {
      const cached = recoverFormProgress(session.id, session.progressId);
      if (cached) {
        latest.current = cached;
        session.answers = cached.input.answers;
        delayedSave.current = window.setTimeout(() => flush.current(), 0);
      } else if (session.answers) setStatus("Đã khôi phục bài làm dở");
    }
    display(data);
    setError("");
  }, [display, endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    const leave = () => { if (document.visibilityState === "hidden") flush.current(); };
    const save = () => flush.current();
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", save);
    window.addEventListener("online", save);
    queueMicrotask(() => {
      if (!controller.signal.aborted) void refresh(controller.signal).catch(cause => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    });
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("online", save);
      save();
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

  async function send(action: "start" | "save" | "submit" | "edit", input?: FormInput, draft?: PendingFormProgress) {
    window.clearTimeout(delayedSave.current);
    const silent = !!draft;
    if (!silent) { setBusy(true); setStatus(""); }
    const waiting = pending.current;
    const task = (waiting?.catch(() => {}) ?? Promise.resolve()).then(async () => {
      const current = liveView.current;
      if (!current) return;
      const session = current.session;
      const responseId = action === "edit" ? detail?.result.id : session?.id ?? crypto.randomUUID();
      const cachedId = latest.current?.id;
      const progressId = action === "save" ? draft?.id ?? crypto.randomUUID() : undefined;
      if (action === "save" && session && progressId && latest.current) {
        sent.current = progressId;
        cacheFormProgress(session.id, session.progressId, latest.current, progressId);
        if (silent) setStatus("Đang tự lưu…");
      }
      const command = JSON.stringify({ action, responseId, progressId, expectedProgress: session ? session.progressId ?? null : undefined,
        version: current.version, answers: input?.answers, keepFiles: input?.keepFiles, expectedEdit: detail?.editedAt });
      const body = input?.uploads.length ? new FormData() : undefined;
      if (body) {
        body.set("command", command);
        for (const [field, file] of input?.uploads ?? []) body.append(field, file);
      }
      const response = await fetch(endpoint, { method: "POST", headers: body ? undefined : { "Content-Type": "application/json" },
        body: body ?? command, keepalive: silent && new Blob([command]).size < 60_000 });
      const next = await response.json() as FormEntryView & { error?: string };
      if (!response.ok) throw new Error(next.error || "Chưa lưu được Form");
      display(next);
      setError("");
      if (action === "save") {
        if (!draft || latest.current?.id === draft.id) latest.current = undefined;
        if (session && cachedId && !latest.current) clearFormProgress(session.id, cachedId);
        if (next.session && latest.current) cacheFormProgress(next.session.id, next.session.progressId, latest.current);
        setStatus(silent ? "Đã tự lưu bài làm dở" : "Đã lưu tiến độ");
        if (!silent) {
          setPendingFiles(false);
          setRevision(value => value + 1);
        }
      }
      if (action === "submit" || action === "edit") {
        if (session) clearFormProgress(session.id);
        setFreshResult(true);
        setDetail(undefined);
        setEditing(false);
        latest.current = undefined;
        setPendingFiles(false);
        await onSubmitted?.();
      }
    });
    pending.current = task;
    let failed = false;
    try { await task; } catch (cause) {
      failed = true;
      if (silent) setStatus("Chưa tự lưu lên máy chủ");
      setError(cause instanceof Error ? cause.message : "Chưa lưu được Form");
    } finally {
      if (pending.current === task) {
        pending.current = undefined;
        sent.current = undefined;
        if (!failed && latest.current) delayedSave.current = window.setTimeout(() => flush.current(), 0);
      }
      if (!silent) setBusy(false);
    }
  }

  useEffect(() => {
    flush.current = () => {
      window.clearTimeout(delayedSave.current);
      const draft = latest.current;
      if (draft && liveView.current?.session && !pending.current) void send("save", draft.input, draft);
    };
  });

  function changed(input: FormInput) {
    const session = liveView.current?.session;
    if (!session) return;
    latest.current = { id: crypto.randomUUID(), input: textFormProgress(input) };
    cacheFormProgress(session.id, session.progressId, latest.current, sent.current);
    setStatus("Có thay đổi chưa lưu…");
    setPendingFiles(input.uploads.length > 0);
    window.clearTimeout(delayedSave.current);
    delayedSave.current = window.setTimeout(() => flush.current(), 600);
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
  const attempts = results.reduce((latest, result) => Math.max(latest, result.attempt ?? 0), results.length);
  const remaining = session?.deadline === undefined ? undefined : Math.max(0, Math.ceil((session.deadline - clock) / 1000));
  const oldAnswers = settings.saveResponses !== false || settings.receipt || settings.editResponses;
  const canEdit = !view.closed && !view.scheduled && settings.editResponses && !settings.duration;
  const gradingPolicy = view.assignmentGradingPolicy ??
    (view.mode === "quiz" && view.maxPoints > 0 ? { mode: "numeric" as const, maxPoints: view.maxPoints } : undefined);
  const receipt = (value: EntryDetail) => {
    const content = [view.title, `Lần nộp ${value.result.attempt ?? 1} · ${resultTime.format(value.result.editedAt ?? value.result.submittedAt)}`,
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
    {view.assignmentDueAt !== undefined && <p className="hint">Hạn nộp bài tập {resultTime.format(view.assignmentDueAt)}</p>}
    {gradingPolicy && <AssignmentGradingRules policy={gradingPolicy} />}
    {error && <p className="notice amber" role="alert">{error}</p>}
    {status && <p className="hint" role="status">{status}</p>}
    {session && !editing && <>
      <p className="hint">Lần nộp {attempts + 1}</p>
      {pendingFiles && <p className="hint">Bấm Lưu tiến độ để lưu tệp vừa chọn.</p>}
      {remaining !== undefined && <p className="notice form-countdown" aria-label="Thời gian còn lại">
        Còn {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
      </p>}
      <FormAnswerFields key={session.id} inputVersion={revision} formId={id} attempt={session.id} questions={view.questions} settings={settings}
        initial={session.answers} busy={busy || remaining === 0 || view.closed} onAnswer={input => send("submit", input)} onDraft={input => send("save", input)}
        onChange={changed} />
    </>}
    {!session && !editing && <>
      {response && <div className="notice form-result-card" role="status">
        <strong>{settings.thankYou || "Đã nộp Form"}</strong>
        <span>Lần nộp {attempts}{response.late && " · Nộp muộn"}</span>
        {view.official && <EntryResult result={view.official} maximum={view.maxPoints} />}
      </div>}
      {response?.feedback && <p>{response.feedback}</p>}
      {oldAnswers && results.length > 0 && <ul className="club-form-results">
        {results.map((result, index) => <li key={result.id ?? index}>
          <span>Lần nộp {result.attempt ?? index + 1} · {resultTime.format(result.editedAt ?? result.submittedAt)}{result.late && " · Nộp muộn"}</span>
          <span><EntryResult result={result} maximum={view.maxPoints} />
            {result.id && <Button variant="secondary" onClick={() => void selectAttempt(result.id!)}>Xem bài</Button>}
            {canEdit && result.id && <Button variant="secondary" onClick={() => void selectAttempt(result.id!, true)}>Sửa</Button>}
          </span>
        </li>)}
      </ul>}
      {view.canStart && (!freshResult || !settings.hideAnother) && <Button disabled={busy} onClick={() => void send("start")}>
        {response ? "Gửi lượt khác" : settings.duration ? `Bắt đầu · ${settings.duration} phút` : "Bắt đầu trả lời"}
      </Button>}
      {!response && !view.canStart && <Empty title={view.scheduled ? "Form chưa mở" : formClosureLabel(view.closure)} />}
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
