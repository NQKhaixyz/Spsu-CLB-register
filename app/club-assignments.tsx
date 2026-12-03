"use client";

import { ArrowLeft, CalendarDays, ClipboardList, Clock, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { assignmentClosingTime, assignmentDeadline, canReceiveAssignment, type AssignmentReceipt, type ClubAssignmentView } from "../lib/club-assignments";
import { dateLabel, type Member } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { formatScore } from "../lib/score-format";
import { AssignmentComposer } from "./assignment-composer";
import { AssignmentGradeDialog, AssignmentSubmissionContent, AssignmentSubmissionForm } from "./assignment-submission";
import { notificationClock } from "./feedback-notifications";
import type { FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { Badge, Button, Empty, PanelHead } from "./ui";

const dueLabel = (work: ClubAssignmentView) => work.dueAt !== undefined ? notificationClock.format(work.dueAt)
  : work.dueOn ? dateLabel(work.dueOn, true) : undefined;

export default function ClubAssignments({ assignments, forms, members, isAdmin, busy, focusId, onAction, onView, onOpenForm, onSubmitted }: {
  assignments: ClubAssignmentView[];
  forms: ClubFormView[];
  members: Member[];
  isAdmin: boolean;
  busy: boolean;
  focusId?: string;
  onAction: FormAct;
  onView: (id: string) => void;
  onOpenForm: (formId: string, assignmentId: string) => void;
  onSubmitted: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(focusId);
  const [compose, setCompose] = useState(false);
  const work = assignments.find(item => item.id === selected);
  if (compose) {
    const attached = new Set(assignments.map(item => item.formId));
    return <AssignmentComposer members={members.filter(canReceiveAssignment)} busy={busy}
      availableForms={forms.filter(form => !attached.has(form.id))} onClose={() => setCompose(false)} onAction={onAction} />;
  }
  if (work) return <AssignmentDetail key={work.id} work={work} form={forms.find(item => item.id === work.formId)}
    isAdmin={isAdmin} busy={busy} onBack={() => setSelected(undefined)}
    onOpenForm={formId => onOpenForm(formId, work.id)} onRefresh={onSubmitted} onAction={onAction} />;

  return <section className="panel club-forms-panel">
    <PanelHead title={isAdmin ? "Bài đã giao" : "Bài được giao"} action={isAdmin &&
      <Button onClick={() => setCompose(true)}><Plus size={16} aria-hidden="true" /> Giao bài</Button>} />
    {assignments.length ? <ul className="club-form-list">
      {assignments.map(item => {
        const due = dueLabel(item);
        return <li key={item.id}>
          <button type="button" className="club-form-link" onClick={() => { setSelected(item.id); onView(item.id); }}>
            <ClipboardList size={20} aria-hidden="true" />
            <span><strong>{item.title}</strong>{due && <small>Hạn nộp {due}</small>}</span>
            <span className="form-list-status">{isAdmin ? `${item.submissions?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
              : item.submitted?.grade ? `${formatScore(item.submitted.grade.points)}/${formatScore(item.maxPoints)} điểm`
                : item.submitted ? "Đã nộp" : item.closed ? "Đã đóng" : item.pastDue ? "Quá hạn" : "Chưa nộp"}</span>
          </button>
        </li>;
      })}
    </ul> : <Empty title={isAdmin ? "Chưa giao bài tập" : "Bạn chưa được giao bài tập"} />}
  </section>;
}

function AssignmentDetail({ work, form, isAdmin, busy, onBack, onOpenForm, onRefresh, onAction }: {
  work: ClubAssignmentView;
  form?: ClubFormView;
  isAdmin: boolean;
  busy: boolean;
  onBack: () => void;
  onOpenForm: (formId: string) => void;
  onRefresh: () => Promise<void>;
  onAction: FormAct;
}) {
  const [reviewId, setReviewId] = useState<string>();
  const [receivedAt, setReceivedAt] = useState<number>();
  const review = work.submissions?.find(submission => submission.memberId === reviewId);
  const grade = work.submitted?.grade;
  const submittedAt = work.submitted?.submittedAt ?? receivedAt;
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
      {!isAdmin && <div className="assignment-status" role="status">
        <Badge status={submittedAt === undefined ? "neutral" : late ? "absent" : "attending"}>
          {grade ? "Đã trả bài" : submittedAt !== undefined ? late ? "Nộp muộn" : "Đã nộp"
            : closed ? "Đã đóng" : form?.scheduled ? "Chưa mở Form" : work.pastDue ? "Đang nhận bài muộn" : "Chưa nộp"}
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
          {dueText && <span><CalendarDays size={15} aria-hidden="true" /> Hạn nộp {dueText}</span>}
          {work.closesAt !== undefined && <span><Clock size={15} aria-hidden="true" /> Đóng bài {notificationClock.format(work.closesAt)}</span>}
          <span>1 lượt nộp</span>
        </div>
      </header>
      <aside className="assignment-points" aria-label={grade ? "Điểm và nhận xét" : "Điểm tối đa"}>
        <h3>{grade ? "Điểm của bạn" : "Điểm tối đa"}</h3>
        <p className="assignment-points-value">
          <strong>{formatScore(grade?.points ?? work.maxPoints)}</strong>
          {grade && <span> / {formatScore(work.maxPoints)}</span>} <span>điểm</span>
        </p>
        {grade?.feedback && <p className="assignment-text">{grade.feedback}</p>}
        {grade
          ? <time className="hint" dateTime={new Date(grade.returnedAt).toISOString()}>Trả lúc {notificationClock.format(grade.returnedAt)}</time>
          : !isAdmin && submittedAt !== undefined && <p className="hint">Chờ BĐH chấm</p>}
      </aside>
      <div className="assignment-detail-body">
        {work.instructions && <section>
          <h3>Hướng dẫn</h3>
          <p className="assignment-text">{work.instructions}</p>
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
          {submittedAt !== undefined ? <AssignmentSubmissionContent workId={work.id} />
            : closed ? <p className="notice amber">Bài tập đã hết hạn nộp</p>
              : <AssignmentSubmissionForm workId={work.id} onSubmitted={at => {
                setReceivedAt(at);
                void onRefresh();
              }} />}
        </section>}
      </div>
    </div>
    {isAdmin && <AssignmentResults work={work} onReview={setReviewId} />}
    {review && <AssignmentGradeDialog key={review.memberId} work={work} form={form}
      submission={review} busy={busy} onAction={onAction} onClose={() => setReviewId(undefined)} />}
  </section>;
}

function AssignmentResults({ work, onReview }: {
  work: ClubAssignmentView;
  onReview: (memberId: string) => void;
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
            <strong>{submission.grade ? `${formatScore(submission.grade.points)}/${formatScore(work.maxPoints)} điểm` : "Chưa chấm"}</strong>
            <Button variant="secondary" onClick={() => onReview(memberId)}>{submission.grade ? "Xem điểm" : "Chấm bài"}</Button>
          </span> : <span className="assignment-result-meta">Chưa nộp</span>}
        </li>;
      })}
    </ul>
  </section>;
}
