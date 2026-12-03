"use client";

import { ArrowLeft, ClipboardList, Download, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { bulletinDocumentAccept } from "../lib/bulletin-media";
import { assignmentLimits, canReceiveAssignment, type AssignmentAnswer, type ClubAssignmentView } from "../lib/club-assignments";
import { dateLabel, today, uid, type Member } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import { notificationClock } from "./feedback-notifications";
import { MemberName } from "./member-identity";
import { Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";

type Act = (action: string, data: Record<string, unknown>, message: string, close?: boolean, onError?: (message: string) => void) => Promise<boolean>;
const submissionUrl = (assignment: string, options: Record<string, string> = {}) =>
  "/api/assignment-submission?" + new URLSearchParams({ assignment, ...options });
const dueLabel = (dueOn?: string) => dueOn ? "Hạn nộp " + dateLabel(dueOn, true) : "Không có hạn nộp";

export default function ClubAssignments({ assignments, members, isAdmin, busy, focusId, onAction, onView, onSubmitted }: {
  assignments: ClubAssignmentView[];
  members: Member[];
  isAdmin: boolean;
  busy: boolean;
  focusId?: string;
  onAction: Act;
  onView: (id: string) => void;
  onSubmitted: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(focusId);
  const [compose, setCompose] = useState(false);
  const [answer, setAnswer] = useState<{ url: string; data: AssignmentAnswer; memberId?: string }>();
  const [opening, setOpening] = useState(false);
  const [requestError, setRequestError] = useState("");
  const work = assignments.find(item => item.id === selected);

  async function openAnswer(assignmentId: string, memberId?: string) {
    setOpening(true);
    setRequestError("");
    try {
      const url = submissionUrl(assignmentId, memberId ? { member: memberId } : {});
      const response = await fetch(url, { cache: "no-store" });
      const data = await response.json() as AssignmentAnswer & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Chưa tải được bài nộp.");
      setAnswer({ url, data, memberId });
    } catch (failure) {
      setRequestError(displayMessage(failure instanceof Error ? failure.message : "Chưa tải được bài nộp"));
    } finally {
      setOpening(false);
    }
  }

  if (compose) return <AssignmentComposer members={members.filter(canReceiveAssignment)} busy={busy}
    onClose={() => setCompose(false)} onAction={onAction} />;

  if (work) return <section className="panel club-forms-panel">
    <div className="form-detail-header">
      <Button variant="secondary" onClick={() => { setSelected(undefined); setRequestError(""); }}>
        <ArrowLeft size={16} aria-hidden="true" /> Danh sách bài tập
      </Button>
      <Badge status={work.pastDue ? "absent" : "neutral"}>{dueLabel(work.dueOn)}</Badge>
    </div>
    <PanelHead title={work.title} />
    <p className="assignment-text">{work.instructions}</p>
    {requestError && <p className="notice amber" role="alert">{requestError}</p>}
    {isAdmin
      ? <AssignmentResults work={work} opening={opening} onOpen={memberId => { void openAnswer(work.id, memberId); }} />
      : <MemberSubmission key={work.id} work={work} opening={opening}
        onSubmitted={onSubmitted} onOpen={() => { void openAnswer(work.id); }} />}
    {answer && <Dialog title="Bài đã nộp" description={answer.memberId ? <MemberName memberId={answer.memberId} /> : undefined}
      portal wide onClose={() => setAnswer(undefined)}>
      <div className="assignment-answer">
        {answer.data.text && <p className="assignment-text">{answer.data.text}</p>}
        {answer.data.link && <a className="assignment-answer-link" href={answer.data.link} target="_blank" rel="noopener noreferrer">
          {answer.data.link}
        </a>}
        {answer.data.file && <a className="assignment-answer-link" href={answer.url + "&file=1"} download={answer.data.file.name}>
          <Download size={17} aria-hidden="true" /> {answer.data.file.name}
        </a>}
      </div>
    </Dialog>}
  </section>;

  return <section className="panel club-forms-panel">
    <PanelHead title={isAdmin ? "Bài đã giao" : "Bài được giao"} action={isAdmin &&
      <Button onClick={() => setCompose(true)}><Plus size={16} aria-hidden="true" /> Giao bài</Button>} />
    {assignments.length ? <ul className="club-form-list">
      {assignments.map(item => <li key={item.id}>
        <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
          <ClipboardList size={20} aria-hidden="true" />
          <span><strong>{item.title}</strong><small>{dueLabel(item.dueOn)}</small></span>
          <span className="form-list-status">{isAdmin ? `${item.submissions?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
            : item.submitted ? "Đã nộp" : item.pastDue ? "Quá hạn" : "Chưa nộp"}</span>
        </button>
      </li>)}
    </ul> : <Empty title={isAdmin ? "Chưa giao bài tập" : "Bạn chưa được giao bài tập"} />}
  </section>;
}

function AssignmentComposer({ members, busy, onClose, onAction }: {
  members: Member[];
  busy: boolean;
  onClose: () => void;
  onAction: Act;
}) {
  const [id] = useState(uid);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const query = search.trim().toLocaleLowerCase("vi");
  const visible = members.filter(member => (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(query));

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    if (!recipients.length) return setError("Chọn ít nhất một thành viên để giao bài");
    if (await onAction("assignClubWork", {
      id, title: fields.get("title"), instructions: fields.get("instructions"), dueOn: fields.get("dueOn"), recipients,
    }, "Đã giao bài", false, setError)) onClose();
  }

  return <section className="panel club-forms-panel work-editor">
    <div className="form-detail-header">
      <Button variant="secondary" onClick={onClose} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Bài đã giao</Button>
    </div>
    <PanelHead title="Giao bài" />
    <form onSubmit={assign}>
      <div className="work-editor-layout">
        <div className="work-editor-fields">
          <Field label="Tiêu đề"><input name="title" maxLength={assignmentLimits.title} required /></Field>
          <Field label="Nội dung bài tập"><textarea name="instructions" rows={5} maxLength={assignmentLimits.instructions} required /></Field>
        </div>
        <div className="work-editor-fields work-editor-settings">
          <Field label="Hạn nộp tùy chọn" hint="Đến hết ngày đã chọn theo giờ Việt Nam">
            <input name="dueOn" type="date" min={today()} />
          </Field>
          <Field label="Tìm thành viên"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
          <fieldset className="form-recipient-list">
            <legend>Giao cho · {recipients.length} người đã chọn</legend>
            {visible.length === 0 && <p className="hint">Không tìm thấy thành viên</p>}
            {visible.map(member => <label key={member.id}>
              <input type="checkbox" checked={recipients.includes(member.id)} onChange={event => {
                const checked = event.target.checked;
                setRecipients(current => checked ? [...current, member.id] : current.filter(person => person !== member.id));
              }} /> {member.name}
            </label>)}
          </fieldset>
        </div>
      </div>
      {error && <p className="notice amber" role="alert">{error}</p>}
      <FormFooter label="Giao bài" onCancel={onClose} busy={busy} />
    </form>
  </section>;
}

function AssignmentResults({ work, opening, onOpen }: {
  work: ClubAssignmentView;
  opening: boolean;
  onOpen: (memberId: string) => void;
}) {
  const submissions = new Map(work.submissions?.map(submission => [submission.memberId, submission]));
  const recipients = work.recipients ?? [];
  return <section className="assignment-results">
    <h3>Bài nộp · {submissions.size}/{recipients.length}</h3>
    <ul className="club-form-results">
      {recipients.map(memberId => {
        const submission = submissions.get(memberId);
        return <li key={memberId}>
          <MemberName memberId={memberId} />
          {submission ? <span className="assignment-result-meta">
            <time dateTime={new Date(submission.submittedAt).toISOString()}>{notificationClock.format(submission.submittedAt)}</time>
            <Button variant="secondary" disabled={opening} onClick={() => onOpen(memberId)}>Xem bài</Button>
          </span> : <span className="assignment-result-meta">Chưa nộp</span>}
        </li>;
      })}
    </ul>
  </section>;
}

function MemberSubmission({ work, opening, onOpen, onSubmitted }: {
  work: ClubAssignmentView;
  opening: boolean;
  onOpen: () => void;
  onSubmitted: () => Promise<void>;
}) {
  const [request] = useState(uid);
  const [saving, setSaving] = useState(false);
  const [receivedAt, setReceivedAt] = useState<number>();
  const [error, setError] = useState("");
  const submittedAt = work.submitted?.submittedAt ?? receivedAt;
  if (submittedAt !== undefined) return <div className="form-detail-header" role="status">
    <span><Badge status="attending">Đã nộp</Badge> <time dateTime={new Date(submittedAt).toISOString()}>{notificationClock.format(submittedAt)}</time></span>
    <Button variant="secondary" disabled={opening} onClick={onOpen}>Xem bài đã nộp</Button>
  </div>;
  if (work.pastDue) return <p className="notice amber">Bài tập đã hết hạn nộp</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const body = new FormData(event.currentTarget);
    const file = body.get("file");
    if (file instanceof File && file.size > assignmentLimits.fileBytes) return setError("Tệp bài làm vượt quá 8 MB");
    setSaving(true);
    setError("");
    try {
      const response = await fetch(submissionUrl(work.id, { request }), { method: "POST", body });
      const receipt = await response.json() as { submittedAt?: number; error?: string };
      if (!response.ok || typeof receipt.submittedAt !== "number") throw new Error(receipt.error ?? "Chưa nộp được bài.");
      setReceivedAt(receipt.submittedAt);
      await onSubmitted();
    } catch (failure) {
      setError(displayMessage(failure instanceof Error ? failure.message : "Chưa nộp được bài"));
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} className="club-form-composer assignment-submit">
    <Field label="Bài làm" hint="Nhập nội dung, dán link hoặc đính kèm tệp">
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
