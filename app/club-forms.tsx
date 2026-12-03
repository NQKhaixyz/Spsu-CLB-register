"use client";

import { ArrowLeft, BookOpen, ClipboardList, Download, Link2, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { dateLabel, type Member, type Week } from "../lib/club";
import { canReceiveForm, type ClubFormView, type FormResult } from "../lib/club-forms";
import { formLimits, questionPoints, questionType, type FormAnswer, type FormQuestion } from "../lib/form-questions";
import { displayMessage } from "../lib/display-message";
import { notificationClock } from "./feedback-notifications";
import FormRunner, { AnswerItems, EntryResult } from "./form-runner";
import { FormComposer, type FormAct, type FormTemplate } from "./form-composer";
import type { ClubAssignmentView } from "../lib/club-assignments";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Badge, Button, Dialog, Empty, Field, PanelHead } from "./ui";

export const formResultsUrl = (formId: string, options: Record<string, string> = {}) =>
  "/api/form-results?" + new URLSearchParams({ id: formId, ...options });
export type AnswerDetail = { answers: FormAnswer[]; result: FormResult; questions: FormQuestion[]; editedAt: number; toGrade?: number[]; marks?: Record<number, number> };
type Summary = { questions: { answered: number; counts: number[]; correctRate?: number; statements?: number[][] }[];
  stats: { submissions: number; participants: number; assignedSubmitted: number; average: number | null; high: number | null;
    low: number | null; pass: number; fail: number } };

export async function loadFormResults<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Chưa tải được kết quả Form.");
  return data;
}

export default function ClubForms({ forms, assignments, members, weeks, selectedWeek, focusId, isAdmin, busy, onAction, onView, onRefresh, onBackToAssignment }: {
  forms: ClubFormView[];
  assignments: ClubAssignmentView[];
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
  const [editor, setEditor] = useState<"new" | "edit" | "template">();
  const [template, setTemplate] = useState<FormTemplate>();
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState("");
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
  async function openTemplate() {
    setTemplateError("");
    if (template) { setEditor("template"); return; }
    setLoadingTemplate(true);
    try {
      setTemplate(await loadFormResults<FormTemplate>("/api/form-template"));
      setEditor("template");
    } catch (failure) { setTemplateError(failure instanceof Error ? failure.message : "Chưa tải được mẫu Quy chế"); }
    finally { setLoadingTemplate(false); }
  }
  if (editor) return <FormComposer members={members.filter(canReceiveForm)} weeks={weeks} selectedWeek={selectedWeek}
    busy={busy} existing={editor === "edit" ? form : undefined} template={editor === "template" ? template : undefined}
    onClose={() => setEditor(undefined)} onAction={onAction} />;
  if (form) return <section className="panel club-forms-panel" key={form.id}>
    <div className="form-detail-header">
      <Button variant="secondary" onClick={onBackToAssignment ?? (() => setSelected(undefined))}>
        <ArrowLeft size={16} aria-hidden="true" /> {onBackToAssignment ? "Về bài tập" : "Danh sách Form"}
      </Button>
      <Badge status={form.closed || form.scheduled ? "neutral" : "attending"}>
        {form.draft ? "Bản nháp" : form.closed ? "Đã đóng" : form.scheduled ? "Chưa mở" : "Đang nhận bài"}
      </Badge>
    </div>
    <PanelHead title={form.title || "Form chưa có tên"} />
    {form.description && <p className="assignment-text">{form.description}</p>}
    <div className="form-status-details">
      {form.attendance && <span>Phiếu điểm danh {meeting?.meetingDate && " · " + dateLabel(meeting.meetingDate, true)} · {form.settings?.passRules?.length
        ? "Tính theo điều kiện đạt" : `Đạt từ ${form.attendance.threshold}/${form.autoCount} câu tự chấm`}</span>}
      {form.scheduled && form.opensAt !== undefined && <span>Mở lúc {notificationClock.format(form.opensAt)}</span>}
      {form.endsAt !== undefined && <span>Hạn nộp {notificationClock.format(form.endsAt)}</span>}
    </div>
    {isAdmin
      ? <AdminFormResults form={form} linkedWork={assignments.find(work => work.formId === form.id)} busy={busy}
          onAction={onAction} onEdit={() => setEditor("edit")} onDelete={() => setSelected(undefined)} />
      : <FormRunner key={form.id} id={form.id} onSubmitted={onRefresh} />}
  </section>;

  return <section className="panel club-forms-panel">
    <PanelHead title="Form" action={isAdmin && <div className="form-question-tools">
      <Button variant="secondary" onClick={() => void openTemplate()} disabled={loadingTemplate || busy}>
        <BookOpen size={16} aria-hidden="true" /> {loadingTemplate ? "Đang mở mẫu" : "Dùng mẫu Quy chế"}
      </Button>
      <Button onClick={() => setEditor("new")} disabled={loadingTemplate || busy}><Plus size={16} aria-hidden="true" /> Tạo Form</Button>
    </div>} />
    {templateError && <p className="notice amber" role="alert">{templateError}</p>}
    {forms.length ? <ul className="club-form-list">
      {forms.map(item => <li key={item.id}>
        <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
          <ClipboardList size={20} aria-hidden="true" />
          <span><strong>{item.title || "Form chưa có tên"}</strong><small>{item.attendance ? "Phiếu điểm danh" : item.mode === "survey" ? "Khảo sát" : "Bài kiểm tra"} · {item.questions.length} câu</small></span>
          <span className="form-list-status">{isAdmin ? item.draft ? "Bản nháp" : `${item.results?.length ?? 0} lượt nộp`
            : item.result ? "Đã nộp" : item.closed ? "Đã đóng" : item.scheduled ? "Chưa mở" : "Chưa nộp"}</span>
        </button>
      </li>)}
    </ul> : <Empty title={isAdmin ? "Chưa tạo Form nào" : "Bạn chưa có Form cần trả lời"} />}
  </section>;
}

function AdminFormResults({ form, linkedWork, busy, onAction, onEdit, onDelete }: {
  form: ClubFormView;
  linkedWork?: ClubAssignmentView;
  busy: boolean;
  onAction: FormAct;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [review, setReview] = useState<string>();
  const [summary, setSummary] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [deleteTarget, setDeleteTarget] = useState<{ workId?: string; workTitle?: string; deleteWork: boolean }>();
  const [deleteError, setDeleteError] = useState("");
  const names = useMemberIdentity()?.members;
  const history = form.results ?? [];
  const submitted = new Set(history.map(row => row.memberId).filter(Boolean));
  const official = new Map(form.officialResults?.filter(row => row.memberId).map(row => [row.memberId, row]));
  const rows = [
    ...history.map((result, index) => ({ key: result.id ?? String(index), memberId: result.memberId, result })),
    ...(form.settings?.recordName === false ? [] : (form.recipients ?? []).filter(id => !submitted.has(id))
      .map(id => ({ key: id, memberId: id, result: undefined }))),
  ].filter(({ memberId, result }) => {
    const person = names?.get(memberId);
    if (!((person ? `${person.name} ${person.studentId}` : "Ẩn danh").toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")))) return false;
    if (filter === "missing") return !result;
    if (filter === "submitted") return !!result;
    if (filter === "pending") return !!result?.pending;
    if (filter === "pass") return result?.pass === "pass" || result?.attendancePassed === true;
    if (filter === "fail") return result?.pass === "fail" || result?.attendancePassed === false;
    return true;
  }).sort((left, right) => sort === "score" ? (right.result?.points ?? -1) - (left.result?.points ?? -1)
    : sort === "name" ? (names?.get(left.memberId)?.name ?? "").localeCompare(names?.get(right.memberId)?.name ?? "", "vi")
      : (right.result?.submittedAt ?? 0) - (left.result?.submittedAt ?? 0));
  const toggleClosed = () => {
    setError("");
    void onAction(form.closed ? "reopenForm" : "closeForm", { id: form.id },
      form.closed ? "Đã mở lại Form" : "Đã đóng Form", false, setError);
  };
  return <>
    <div className="form-admin-toolbar">
      <strong>{history.length} lượt · {form.officialResults?.length ?? submitted.size} người đã nộp</strong>
      <div className="form-question-tools">
        <Button variant="secondary" disabled={busy} onClick={onEdit}>{form.draft ? "Mở bản nháp" : "Sửa Form"}</Button>
        {form.settings?.anyone && !form.draft && <a className="btn secondary" href={`/bieu-mau/${form.id}`} target="_blank" rel="noopener noreferrer">
          <Link2 size={16} aria-hidden="true" /> Link công khai
        </a>}
        {!form.draft && <>
        <Button variant="secondary" disabled={busy} aria-pressed={summary} onClick={() => setSummary(value => !value)}>
          {summary ? "Người nộp" : "Tổng hợp"}
        </Button>
        {(!form.closed || form.closedAt !== undefined) && <Button variant="secondary" disabled={busy} onClick={toggleClosed}>
          {form.closed ? "Mở lại Form" : "Đóng Form"}
        </Button>}
        <a className="btn secondary" href={formResultsUrl(form.id, { format: "xlsx" })} download>
          <Download size={16} aria-hidden="true" /> Xuất Excel
        </a>
        <a className="btn secondary" href={formResultsUrl(form.id, { format: "csv" })} download>CSV</a>
        </>}
        <Button variant="danger" disabled={busy} onClick={() => {
          setDeleteError("");
          setDeleteTarget({ workId: linkedWork?.id, workTitle: linkedWork?.title, deleteWork: !!linkedWork?.history?.length });
        }}>Xóa Form</Button>
      </div>
    </div>
    {error && <p className="notice amber" role="alert">{error}</p>}
    {!form.draft && (summary ? <FormSummary form={form} /> : <>
      <div className="form-results-filters">
        <Field label="Tìm người nộp"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Trạng thái"><select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">Tất cả</option><option value="submitted">Đã nộp</option><option value="missing">Chưa nộp</option>
          <option value="pending">Chờ chấm</option><option value="pass">Đạt</option><option value="fail">Chưa đạt</option>
        </select></Field>
        <Field label="Sắp xếp"><select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">Nộp gần đây</option><option value="score">Điểm cao trước</option><option value="name">Theo tên</option>
        </select></Field>
      </div>
      <ul className="club-form-results">
      {rows.map(({ key, memberId, result }) => {
        const aggregate = official.get(memberId);
        return <li key={key}>
          <div>{memberId ? <MemberName memberId={memberId} /> : "Ẩn danh"}
            {result && <small className="hint">{notificationClock.format(result.submittedAt)}</small>}</div>
          <span className="assignment-result-meta">
            {result ? <><EntryResult result={result} maximum={form.maxPoints} />
              {aggregate?.points !== undefined && <small title={aggregate.metrics ?
                `Lần đầu ${aggregate.metrics.first} · Lần cuối ${aggregate.metrics.last} · Cao nhất ${aggregate.metrics.highest} · Trung bình ${aggregate.metrics.average}` : undefined}>
                Chính thức {aggregate.points}
              </small>}
              <Button variant="secondary" onClick={() => setReview(key)}>Xem bài</Button></> : "Chưa nộp"}
          </span>
        </li>;
      })}
      </ul>
      {rows.length === 0 && <Empty title="Không có lượt phù hợp" />}
    </>)}
    {review && <ReviewAnswer key={review} form={form} attempt={review} busy={busy} onAction={onAction} onClose={() => setReview(undefined)} />}
    {deleteTarget && <Dialog portal focusDialog title="Xóa Form" description={form.title} busy={busy} onClose={() => setDeleteTarget(undefined)}>
      <p>Toàn bộ câu trả lời và tệp của Form này sẽ bị xóa</p>
      {form.attendance && <p>Kết quả phiếu điểm danh của tuần còn hạn chỉnh sửa sẽ được tính lại</p>}
      {deleteTarget.workId && (deleteTarget.deleteWork
        ? <p>Bài tập liên kết <strong>{deleteTarget.workTitle}</strong> cùng các bài nộp và điểm chấm cũng sẽ bị xóa</p>
        : <p>Bài tập <strong>{deleteTarget.workTitle}</strong> sẽ tiếp tục nhận bài bằng nội dung, liên kết hoặc tệp</p>)}
      {deleteError && <p role="alert" className="notice amber">{deleteError}</p>}
      <div className="form-footer">
        <Button variant="secondary" disabled={busy} onClick={() => setDeleteTarget(undefined)}>Hủy</Button>
        <Button variant="danger" disabled={busy} onClick={async () => {
          if (await onAction("deleteForm", { id: form.id, confirm: form.id, confirmAssignment: deleteTarget.workId, deleteLinkedAssignment: deleteTarget.deleteWork },
            "Đã xóa Form", false, setDeleteError)) onDelete();
        }}>{deleteTarget.deleteWork ? "Xóa cả Form và bài tập" : "Xác nhận xóa"}</Button>
      </div>
    </Dialog>}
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
  const { stats } = result;
  return <>
    <dl className="form-summary-stats">
      <div><dt>Lượt nộp</dt><dd>{stats.submissions}</dd></div><div><dt>Người tham gia</dt><dd>{stats.participants}</dd></div>
      <div><dt>Trung bình</dt><dd>{stats.average ?? "—"}</dd></div><div><dt>Cao nhất</dt><dd>{stats.high ?? "—"}</dd></div>
      <div><dt>Thấp nhất</dt><dd>{stats.low ?? "—"}</dd></div><div><dt>Đạt</dt><dd>{stats.pass}</dd></div>
      <div><dt>Chưa đạt</dt><dd>{stats.fail}</dd></div>
    </dl>
    <ol className="form-summary">
    {form.questions.map((question, index) => {
      const row = result.questions[index];
      if (!row) return null;
      return <li key={index}>
        <strong>{question.prompt}</strong>
        <p className="hint">{row.answered}/{count} người trả lời</p>
        {row.correctRate !== undefined && <p className="hint">Tỷ lệ đúng {Math.round(row.correctRate * 100)}%</p>}
        {row.counts.map((responses, choice) => {
          const label = questionType(question) === "rating" ? "Mức " + (choice + 1) : question.options[choice];
          return <div className="form-distribution" key={choice}>
            <span>{label}</span>
            <meter aria-label={label} max={Math.max(row.answered, 1)} value={responses} />
            <strong>{responses}</strong>
          </div>;
        })}
        {row.statements?.map((choices, i) => <p className="hint" key={i}>{question.statements?.[i]} · {choices.map((total, option) => `${question.options[option]} ${total}`).join(" · ")}</p>)}
      </li>;
    })}
  </ol></>;
}

function ReviewAnswer({ form, attempt, busy, onAction, onClose }: {
  form: ClubFormView;
  attempt: string;
  busy: boolean;
  onAction?: FormAct;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<AnswerDetail>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void loadFormResults<AnswerDetail>(formResultsUrl(form.id, { attempt }), controller.signal).then(data => {
      if (!controller.signal.aborted) setDetail(data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(displayMessage(error.message));
    });
    return () => controller.abort();
  }, [form.id, attempt]);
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
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "publish";
    if (await onAction(publish ? "publishFormResult" : "gradeForm", { id: form.id, responseId: attempt, expectedEdit: detail?.editedAt,
      marks, feedback: fields.get("feedback") }, publish ? "Đã công bố kết quả" : "Đã lưu điểm", false, setError)) onClose();
  }
  return <Dialog portal wide focusDialog title="Câu trả lời" description={detail?.result.memberId ? <MemberName memberId={detail.result.memberId} /> : ""}
    busy={busy} onClose={onClose}>
    {!error && !detail && <p className="hint" role="status">Đang tải bài nộp</p>}
    {error && <p className="notice amber" role="alert">{error}</p>}
    {detail && <form onSubmit={save} className="club-form-composer">
      <div className="form-status-details">
        <time dateTime={new Date(detail.result.submittedAt).toISOString()}>{notificationClock.format(detail.result.submittedAt)}</time>
        <EntryResult result={detail.result} maximum={form.maxPoints} />
      </div>
      <AnswerItems formId={form.id} attempt={attempt} questions={detail.questions} answers={detail.answers} />
      {detail.toGrade?.map(index => <Field key={index} label={`Điểm câu ${index + 1} · ${form.questions[index].prompt}`}>
        <input name={"mark-" + index} type="number" min={0} max={questionPoints(form.questions[index])} defaultValue={detail.marks?.[index]} />
      </Field>)}
      {onAction && form.mode === "quiz" && <>
        <Field label="Nhận xét"><textarea name="feedback" rows={3} maxLength={formLimits.description} defaultValue={detail.result.feedback} /></Field>
        <div className="form-footer">
          <Button variant="secondary" type="submit" disabled={busy}>Lưu điểm</Button>
          <Button type="submit" value="publish" disabled={busy}>Công bố kết quả</Button>
        </div>
      </>}
    </form>}
  </Dialog>;
}
