"use client";

import { ArrowLeft, CalendarDays, ClipboardList, Clock, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { assignmentClosingTime, assignmentDeadline, canReceiveAssignment, type AssignmentReceipt, type AssignmentStatus, type ClubAssignmentView } from "../lib/club-assignments";
import { dateLabel, type Member, type Week } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { formatScore } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { AssignmentComposer } from "./assignment-composer";
import { AssignmentGradeDialog, AssignmentSubmissionContent, AssignmentSubmissionForm } from "./assignment-submission";
import { notificationClock } from "./feedback-notifications";
import type { FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { Badge, Button, Dialog, Empty, PanelHead } from "./ui";
import { WorkFileLinks } from "./work-file-fields";

const dueLabel = (work: ClubAssignmentView) => work.dueAt !== undefined ? notificationClock.format(work.dueAt)
  : work.dueOn ? dateLabel(work.dueOn, true) : undefined;
const statusLabels: Record<AssignmentStatus, string> = {
  missing: "Quá hạn · Chưa nộp", notSubmitted: "Chưa nộp", submitted: "Đã nộp", late: "Nộp muộn",
  graded: "Đã chấm nháp", returned: "Đã trả bài", revision: "Cần nộp lại", resubmitted: "Đã nộp lại",
};
const missingStatus = (work: ClubAssignmentView) => work.pastDue || work.closed ? "missing" : "notSubmitted";

export default function ClubAssignments({ assignments, forms, members, weeks, selectedWeek, isAdmin, busy, focusId, onAction, onView, onOpenForm, onSubmitted }: {
  assignments: ClubAssignmentView[];
  forms: ClubFormView[];
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  isAdmin: boolean;
  busy: boolean;
  focusId?: string;
  onAction: FormAct;
  onView: (id: string) => void;
  onOpenForm: (formId: string, assignmentId: string) => void;
  onSubmitted: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(focusId);
  const [compose, setCompose] = useState<"new" | "edit">();
  const work = assignments.find(item => item.id === selected);
  if (compose) {
    const attached = new Set(assignments.filter(item => compose !== "edit" || item.id !== selected).map(item => item.formId));
    return <AssignmentComposer weeks={weeks} selectedWeek={selectedWeek} members={members.filter(member => canReceiveAssignment(member) ||
      (compose === "edit" && work?.recipients?.includes(member.id)))} busy={busy} existing={compose === "edit" ? work : undefined}
      availableForms={forms.filter(form => !attached.has(form.id) && !form.draft && !form.settings?.anyone)}
      onClose={() => setCompose(undefined)} onAction={onAction} />;
  }
  if (work) return <AssignmentDetail key={work.id} work={work} form={forms.find(item => item.id === work.formId)}
    isAdmin={isAdmin} busy={busy} onBack={() => setSelected(undefined)}
    onEdit={() => setCompose("edit")}
    onOpenForm={formId => onOpenForm(formId, work.id)} onRefresh={onSubmitted} onAction={onAction} />;

  return <section className="panel club-forms-panel">
    <PanelHead title={isAdmin ? "Bài đã giao" : "Bài được giao"} action={isAdmin &&
      <Button onClick={() => setCompose("new")}><Plus size={16} aria-hidden="true" /> Giao bài</Button>} />
    {assignments.length ? <ul className="club-form-list">
      {assignments.map(item => {
        const due = dueLabel(item);
        return <li key={item.id}>
          <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
            <ClipboardList size={20} aria-hidden="true" />
            <span><strong>{item.title}</strong>{due && <small>Hạn nộp {due}</small>}</span>
            <span className="form-list-status">{isAdmin ? item.draft ? "Bản nháp" : (item.opensAt ?? 0) > Date.now()
              ? "Đã hẹn giờ" : `${item.submissions?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
              : item.submitted?.grade && item.submitted.status === "returned" ? `${formatScore(item.submitted.grade.points)}/${formatScore(item.maxPoints)} điểm`
                : item.savedDraft && !item.submitted && !item.closed ? "Đã lưu nháp" : statusLabels[item.submitted?.status ?? missingStatus(item)]}</span>
          </button>
        </li>;
      })}
    </ul> : <Empty title={isAdmin ? "Chưa giao bài tập" : "Bạn chưa được giao bài tập"} />}
  </section>;
}

function AssignmentDetail({ work, form, isAdmin, busy, onBack, onEdit, onOpenForm, onRefresh, onAction }: {
  work: ClubAssignmentView;
  form?: ClubFormView;
  isAdmin: boolean;
  busy: boolean;
  onBack: () => void;
  onEdit: () => void;
  onOpenForm: (formId: string) => void;
  onRefresh: () => Promise<void>;
  onAction: FormAct;
}) {
  const [reviewId, setReviewId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState(false);
  const review = work.history?.find(submission => submission.id === reviewId);
  const grade = work.submitted?.grade;
  const submittedAt = work.submitted?.submittedAt;
  const due = assignmentDeadline(work);
  const close = assignmentClosingTime(work);
  const dueText = dueLabel(work);
  const closed = work.closed || form?.closed === true;
  const late = work.submitted?.late ?? (submittedAt !== undefined && due !== undefined && submittedAt >= due);
  const nextChange = work.closed ? undefined : work.pastDue ? close : due ?? close;
  useEffect(() => {
    if (nextChange === undefined) return;
    const delay = nextChange - Date.now();
    if (delay > 2_147_483_647) return;
    const timer = window.setTimeout(() => { void onRefresh(); }, Math.max(200, delay + 120));
    return () => window.clearTimeout(timer);
  }, [nextChange, onRefresh]);
  return <section className="panel club-forms-panel assignment-detail">
    <div className="assignment-toolbar">
      <Button variant="secondary" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" /> Danh sách bài tập
      </Button>
      {isAdmin ? <div className="assignment-status">
        <Button variant="secondary" onClick={onEdit} disabled={busy}>{work.draft ? "Mở bản nháp" : "Sửa"}</Button>
        <Button variant="danger" onClick={() => setDeleteOpen(true)} disabled={busy}>Xóa bài tập</Button>
      </div> : <div className="assignment-status" role="status">
        <Badge status={submittedAt === undefined ? "neutral" : late ? "absent" : "attending"}>
          {statusLabels[work.submitted?.status ?? missingStatus(work)]}
        </Badge>
        {submittedAt !== undefined && <time dateTime={new Date(submittedAt).toISOString()}>
          {late && grade ? "Nộp muộn " : "Nộp "}{notificationClock.format(submittedAt)}
        </time>}
      </div>}
    </div>
    <div className="assignment-detail-grid">
      <header className="assignment-heading">
        <h2>{work.title}</h2>
        <div className="assignment-dates">
          {work.opensAt !== undefined && <span><Clock size={15} aria-hidden="true" /> Giao bài {notificationClock.format(work.opensAt)}</span>}
          {dueText && <span><CalendarDays size={15} aria-hidden="true" /> Hạn nộp {dueText}</span>}
          {work.closesAt !== undefined && <span><Clock size={15} aria-hidden="true" /> Đóng bài {notificationClock.format(work.closesAt)}</span>}
          <span>{work.allowResubmit ? "Cho nộp lại" : "1 lượt nộp"}</span>
        </div>
      </header>
      <aside className="assignment-points" aria-label={grade ? "Điểm và nhận xét" : "Điểm tối đa"}>
        <h3>{grade ? "Điểm của bạn" : "Điểm tối đa"}</h3>
        <p className="assignment-points-value">
          <strong>{formatScore(grade?.points ?? work.maxPoints)}</strong>
          {grade && <span> / {formatScore(work.maxPoints)}</span>} <span>điểm</span>
        </p>
        {grade?.feedback && <p className="assignment-text">{grade.feedback}</p>}
        <WorkFileLinks files={grade?.files} href={id => workFileUrl(id, { assignment: work.id })} />
        {grade
          ? <time className="hint" dateTime={new Date(grade.returnedAt).toISOString()}>Trả lúc {notificationClock.format(grade.returnedAt)}</time>
          : !isAdmin && submittedAt !== undefined && <p className="hint">Chờ BĐH chấm</p>}
      </aside>
      <div className="assignment-detail-body">
        {submittedMessage && <p role="status" className="hint">Đã nộp bài thành công</p>}
        {work.submitted?.revisionRequest && <section className="notice amber">
          <h3>BĐH yêu cầu sửa bài</h3>
          {work.submitted.revisionRequest.note && <p>{work.submitted.revisionRequest.note}</p>}
        </section>}
        {work.instructions && <section>
          <h3>Hướng dẫn</h3>
          <p className="assignment-text">{work.instructions}</p>
        </section>}
        {!!work.materials?.length && <section className="assignment-answer">
          <h3>Tài liệu</h3><WorkFileLinks files={work.materials} href={id => workFileUrl(id, { assignment: work.id })} />
        </section>}
        {work.formId && <section>
          <h3>{isAdmin ? "Form đính kèm" : "Bài làm của tôi"}</h3>
          {form ? <button type="button" className="assignment-form-link" onClick={() => onOpenForm(form.id)}>
            <ClipboardList size={22} aria-hidden="true" />
            <span><strong>{form.title}</strong><small>{submittedAt !== undefined ? "Xem bài đã nộp" : "Mở Form"}</small></span>
          </button> : <p className="hint">Chưa mở được Form của bài tập này</p>}
        </section>}
        {!isAdmin && !work.formId && <section>
          <h3>Bài làm của tôi</h3>
          {submittedAt !== undefined && !editing && <AssignmentSubmissionContent key={work.submitted?.id} workId={work.id} submissionId={work.submitted?.id} />}
          {closed && submittedAt === undefined && <p className="notice amber">Bài tập đã hết hạn nộp</p>}
          {work.canSubmit && submittedAt !== undefined && !editing && <Button variant="secondary" onClick={() => setEditing(true)}>
            {work.savedDraft ? "Mở bản nháp" : "Sửa và nộp lại"}
          </Button>}
          {work.canSubmit && (submittedAt === undefined || editing) && <AssignmentSubmissionForm work={work} onSaved={async draft => {
            await onRefresh();
            if (!draft) { setEditing(false); setSubmittedMessage(true); }
          }} />}
        </section>}
        {!isAdmin && !form && (work.history?.length ?? 0) > 1 && <section>
          <h3>Các lần đã nộp</h3>
          {work.history?.slice().reverse().map(row => <details key={row.id}>
            <summary>Lượt {row.attempt} · {notificationClock.format(row.submittedAt)} · {statusLabels[row.status]}</summary>
            <AssignmentSubmissionContent workId={work.id} submissionId={row.id} />
            {row.grade && <p>{formatScore(row.grade.points)}/{formatScore(work.maxPoints)} điểm · {row.grade.feedback}</p>}
          </details>)}
        </section>}
      </div>
    </div>
    {isAdmin && <AssignmentResults work={work} onReview={setReviewId} />}
    {review && <AssignmentGradeDialog key={review.id} work={work} form={form}
      submission={review} busy={busy} onAction={onAction} onClose={() => setReviewId(undefined)} />}
    {deleteOpen && <Dialog portal title="Xóa bài tập" description={work.title} onClose={() => setDeleteOpen(false)} busy={busy}>
      <p>Bài tập, tài liệu và bài nộp sẽ bị xóa.</p>
      {deleteError && <p role="alert" className="notice amber">{deleteError}</p>}
      <div className="form-footer">
        <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={busy}>Hủy</Button>
        <Button variant="danger" disabled={busy} onClick={async () => {
          if (await onAction("deleteClubAssignment", { id: work.id, confirm: work.id }, "Đã xóa bài tập", false, setDeleteError)) onBack();
        }}>Xác nhận xóa</Button>
      </div>
    </Dialog>}
  </section>;
}

function AssignmentResults({ work, onReview }: {
  work: ClubAssignmentView;
  onReview: (submissionId: string) => void;
}) {
  const submissions = new Map(work.submissions?.map(submission => [submission.memberId, submission]));
  const recipients = work.recipients ?? [];
  return <section className="assignment-results">
    <h3>Bài nộp · {submissions.size}/{recipients.length}</h3>
    <ul className="club-form-results">
      {recipients.map(memberId => {
        const submission: AssignmentReceipt | undefined = submissions.get(memberId);
        return <li key={memberId}>
          <MemberName memberId={memberId} />
          {submission ? <span className="assignment-result-meta">
            <time dateTime={new Date(submission.submittedAt).toISOString()}>
              {submission.late && "Nộp muộn · "}{notificationClock.format(submission.submittedAt)}
            </time>
            <strong>{statusLabels[submission.status]}</strong>
            {submission.grade && <span>{formatScore(submission.grade.points)}/{formatScore(work.maxPoints)} điểm</span>}
            <Button variant="secondary" onClick={() => onReview(submission.id)}>{submission.grade || submission.gradeDraft ? "Xem điểm" : "Chấm bài"}</Button>
            {submission.attempt > 1 && <select aria-label="Xem lần nộp cũ" value="" onChange={event => onReview(event.target.value)}>
              <option value="">Bài cũ</option>
              {work.history?.filter(row => row.memberId === memberId && row.id !== submission.id)
                .map(row => <option key={row.id} value={row.id}>Lần {row.attempt}</option>)}
            </select>}
          </span> : <span className="assignment-result-meta">{statusLabels[missingStatus(work)]}</span>}
        </li>;
      })}
    </ul>
  </section>;
}
