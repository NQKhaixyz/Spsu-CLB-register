"use client";

import { ArrowLeft, CalendarDays, ClipboardList, Clock, ListChecks, Plus } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { assignmentDeadline, assignmentMissingFrom, canReceiveAssignment, type AssignmentReceipt, type AssignmentStatus, type ClubAssignmentView } from "../lib/club-assignments";
import { assignmentActivityReason, assignmentActivityScoreLabel } from "../lib/assignment-activity";
import { dateLabel, monthLabel, type Member, type Week } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { formatScore } from "../lib/score-format";
import { workFileUrl } from "../lib/work-files";
import { assignedWorkList, type WorkFocus, type WorkListEntry } from "../lib/work-list";
import { AssignmentComposer } from "./assignment-composer";
import AssignmentGradingRules from "./assignment-grading-rules";
import { AssignmentActivityDialog, AssignmentGradeDialog, AssignmentSolutionDialog, AssignmentSubmissionContent, AssignmentSubmissionForm } from "./assignment-submission";
import { notificationClock } from "./feedback-notifications";
import FormDetail from "./club-forms";
import { FormComposer, type FormAct } from "./form-composer";
import { MemberName } from "./member-identity";
import { Badge, Button, Dialog, Empty, PanelHead } from "./ui";
import { WorkFileLinks } from "./work-file-fields";
import { WorkTypeDialog, type NewWork } from "./work-type-dialog";
import { WorkText } from "./work-text";

function dueLabel(work: ClubAssignmentView) {
  const deadline = assignmentDeadline(work);
  if (work.dueOn && work.dueAt === undefined) return dateLabel(work.dueOn, true);
  return deadline === undefined ? undefined : notificationClock.format(deadline);
}
const statusLabels: Record<AssignmentStatus, string> = {
  missing: "Quá hạn · Chưa nộp", notSubmitted: "Chưa nộp", submitted: "Đã nộp", late: "Nộp muộn",
  graded: "Đã chấm nháp", returned: "Đã trả bài", revision: "Cần nộp lại", resubmitted: "Đã nộp lại",
};
const missingStatus = (work: ClubAssignmentView) => work.pastDue || work.closed ? "missing" : "notSubmitted";

export default function ClubAssignments({ assignments, forms, members, weeks, selectedWeek, isAdmin, busy, focus, onAction, onNavigate, onSubmitted }: {
  assignments: ClubAssignmentView[];
  forms: ClubFormView[];
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  isAdmin: boolean;
  busy: boolean;
  focus?: WorkFocus;
  onAction: FormAct;
  onNavigate: (target?: WorkFocus) => void;
  onSubmitted: () => Promise<void>;
}) {
  const [compose, setCompose] = useState<NewWork | { mode: "choose" | "library" | "edit" }>();
  const work = focus?.area === "assignment" ? assignments.find(item => item.id === focus.id) : undefined;
  const form = focus?.area === "form" ? forms.find(item => item.id === focus.id) : undefined;
  if (isAdmin && compose) {
    const close = () => setCompose(undefined);
    if (compose.mode === "form") return <FormComposer members={members} weeks={weeks} selectedWeek={selectedWeek}
      template={compose.template} editTemplate={compose.editTemplate} busy={busy}
      onClose={compose.editTemplate ? () => setCompose({ mode: "library" }) : close} onAction={onAction} />;
    if (compose.mode === "assignment" || (compose.mode === "edit" && work)) {
      const existing = compose.mode === "edit" ? work : undefined;
      const attached = new Set(assignments.filter(item => item.id !== existing?.id).map(item => item.formId));
      const availableForms = forms.filter(item => !attached.has(item.id) && !item.draft && !item.settings?.anyone && item.settings?.recordName !== false);
      return <AssignmentComposer weeks={weeks} selectedWeek={selectedWeek} members={members.filter(member =>
        canReceiveAssignment(member) || existing?.recipients?.includes(member.id) || existing?.graders?.includes(member.id))} busy={busy} existing={existing}
        availableForms={availableForms}
        onClose={close} onAction={onAction} />;
    }
  }
  if (work) return <AssignmentDetail key={work.id} work={work} form={forms.find(item => item.id === work.formId)}
    isAdmin={isAdmin} busy={busy} onBack={() => onNavigate()} onEdit={() => setCompose({ mode: "edit" })}
    onOpenForm={id => onNavigate({ area: "form", id, returnTo: work.id })} onRefresh={onSubmitted} onAction={onAction} />;
  if (form) {
    const linkedWork = assignments.find(item => item.formId === form.id);
    const parent = linkedWork && linkedWork.id === focus?.returnTo ? linkedWork : undefined;
    return <FormDetail key={form.id} form={form} linkedWork={linkedWork} members={members} weeks={weeks}
      selectedWeek={selectedWeek} busy={busy} isAdmin={isAdmin} onAction={onAction} onRefresh={onSubmitted}
      backToWork={!!parent} onBack={() => onNavigate(parent ? { area: "assignment", id: parent.id } : undefined)}
      onDeleted={() => onNavigate()} />;
  }
  const entries = assignedWorkList(assignments, forms);
  return <section className="panel club-forms-panel">
    <PanelHead title={isAdmin ? "Bài đã giao" : "Bài được giao"} action={isAdmin &&
      <Button onClick={() => setCompose({ mode: "choose" })} disabled={busy}><Plus size={16} aria-hidden="true" /> Giao bài</Button>} />
    {entries.length ? <ul className="club-form-list">
      {entries.map(entry => <WorkRow key={entry.area + "/" + entry.item.id} entry={entry} isAdmin={isAdmin} onNavigate={onNavigate} />)}
    </ul> : <Empty title={isAdmin ? "Chưa giao bài tập" : "Bạn chưa được giao bài tập"} />}
    {isAdmin && (compose?.mode === "choose" || compose?.mode === "library") && <WorkTypeDialog
      startInLibrary={compose.mode === "library"} onAction={onAction} onChoose={setCompose} onClose={() => setCompose(undefined)} />}
  </section>;
}

function WorkRow({ entry, isAdmin, onNavigate }: { entry: WorkListEntry; isAdmin: boolean; onNavigate: (target: WorkFocus) => void }) {
  let description: string;
  let status: string;
  if (entry.area === "form") {
    const item = entry.item;
    const type = item.attendance ? "Tham gia họp" : item.mode === "survey" ? "Khảo sát" : "Bài kiểm tra";
    description = `Form · ${type} · ${item.questions.length} câu`;
    status = isAdmin ? item.draft ? "Bản nháp" : `${item.results?.length ?? 0} lượt nộp`
      : item.result ? "Đã nộp" : item.closed ? "Đã đóng" : item.scheduled ? "Chưa mở" : "Chưa nộp";
  } else {
    const item = entry.item;
    const due = dueLabel(item);
    description = [item.formId ? "Nộp qua Form" : "Bài tập thường", due && "Hạn nộp " + due].filter(Boolean).join(" · ");
    status = isAdmin ? item.draft ? "Bản nháp" : (item.opensAt ?? 0) > Date.now() ? "Đã hẹn giờ"
      : `${item.submissions?.length ?? 0}/${item.recipients?.length ?? 0} đã nộp`
      : item.canGrade && item.canSubmit === undefined ? "Được phân công chấm"
      : item.submitted?.grade && item.submitted.status === "returned" ? `${formatScore(item.submitted.grade.points)}/${formatScore(item.maxPoints)} điểm`
        : item.savedDraft && !item.submitted && !item.closed ? "Đã lưu nháp" : statusLabels[item.submitted?.status ?? missingStatus(item)];
  }
  const Icon = entry.area === "form" ? ListChecks : ClipboardList;
  return <li><button type="button" className="club-form-link" onClick={() => onNavigate({ area: entry.area, id: entry.item.id })}>
    <Icon size={20} aria-hidden="true" />
    <span><strong>{entry.item.title || "Form chưa có tên"}</strong><small>{description}</small></span>
    <span className="form-list-status">{status}</span>
  </button></li>;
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
  const [activityMember, setActivityMember] = useState<string>();
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState(false);
  const review = work.history?.find(submission => submission.id === reviewId);
  const grade = work.submitted?.grade;
  const canGrade = isAdmin || work.canGrade === true;
  const assignedToMe = !isAdmin && work.canSubmit !== undefined;
  const canPostSolution = isAdmin && !work.draft && !work.formId;
  const ownHistory = work.history?.filter(row => row.memberId === work.submitted?.memberId);
  const myActivity = work.ownActivityScore;
  const activitySubmission = work.submissions?.find(row => row.memberId === activityMember);
  const submittedAt = work.submitted?.submittedAt;
  const due = assignmentDeadline(work);
  const dueText = dueLabel(work);
  const closed = work.closed || form?.closed === true;
  const late = work.submitted?.late ?? (submittedAt !== undefined && due !== undefined && submittedAt >= due);
  const nextChange = closed ? undefined : (work.pastDue ? work.closesAt : due ?? work.closesAt);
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
          {assignedToMe ? statusLabels[work.submitted?.status ?? missingStatus(work)] : canGrade ? "Được phân công chấm" : ""}
        </Badge>
        {submittedAt !== undefined && <time dateTime={new Date(submittedAt).toISOString()}>
          {late && work.submitted?.status !== "late" ? "Nộp muộn " : "Nộp "}{notificationClock.format(submittedAt)}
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
          <span>{work.resubmissionAllowed ? "Cho phép nộp lại" : "Không cho phép nộp lại"}</span>
          {!!work.graders?.length && <span className="assignment-graders">Người chấm {work.graders.map((id, index) =>
            <Fragment key={id}>{index > 0 && ", "}<MemberName memberId={id} /></Fragment>)}</span>}
        </div>
      </header>
      {work.activityRule ? <aside className="assignment-points" aria-label={assignmentActivityScoreLabel}>
        {(!work.gradingPolicy || grade || myActivity) && <h3>{assignmentActivityScoreLabel}</h3>}
        {!work.gradingPolicy && <p className="hint">{monthLabel(work.activityRule.month)}</p>}
        {grade && <div>
          <p className="hint">Điểm đã trả trước khi chuyển cách chấm {formatScore(grade.points)}/{formatScore(work.maxPoints)}</p>
          {grade.feedback && <p className="assignment-text">{grade.feedback}</p>}
          <WorkFileLinks files={grade.files} href={id => workFileUrl(id, { assignment: work.id })} />
        </div>}
        {myActivity && <div>
          <p className="assignment-points-value"><strong>{myActivity.points > 0 ? "+" : ""}{formatScore(myActivity.points)}</strong> điểm</p>
          <p>{assignmentActivityReason[myActivity.reason]}{myActivity.errors === undefined ? "" : ` · ${myActivity.errors} lỗi`}</p>
          {myActivity.feedback && <p className="assignment-text">{myActivity.feedback}</p>}
        </div>}
        {work.gradingPolicy && <AssignmentGradingRules policy={work.gradingPolicy} />}
      </aside> : <aside className="assignment-points" aria-label={grade ? "Điểm và nhận xét" : "Điểm bài tập"}>
        {!grade && work.gradingPolicy ? <AssignmentGradingRules policy={work.gradingPolicy} /> : <>
          <h3>{grade ? "Điểm của bạn" : "Điểm tối đa"}</h3>
          <p className="assignment-points-value">
            <strong>{formatScore(grade?.points ?? work.maxPoints)}</strong>
            {grade && <span> / {formatScore(work.maxPoints)}</span>} <span>điểm</span>
          </p>
        </>}
        {grade?.feedback && <p className="assignment-text">{grade.feedback}</p>}
        <WorkFileLinks files={grade?.files} href={id => workFileUrl(id, { assignment: work.id })} />
        {grade
          ? <time className="hint" dateTime={new Date(grade.returnedAt).toISOString()}>Trả lúc {notificationClock.format(grade.returnedAt)}</time>
          : !isAdmin && submittedAt !== undefined && <p className="hint">Chờ chấm</p>}
      </aside>}
      <div className="assignment-detail-body">
        {submittedMessage && <p role="status" className="hint">Đã nộp bài thành công</p>}
        {work.submitted?.revisionRequest && <section className="notice amber">
          <h3>Người chấm yêu cầu sửa bài</h3>
          {work.submitted.revisionRequest.note && <p>{work.submitted.revisionRequest.note}</p>}
        </section>}
        {work.instructions && <section>
          <h3>Hướng dẫn</h3>
          <p className="assignment-text"><WorkText text={work.instructions} emphasis={work.instructionsEmphasis} /></p>
        </section>}
        {!!work.materials?.length && <section className="assignment-answer">
          <h3>Tài liệu</h3><WorkFileLinks files={work.materials} href={id => workFileUrl(id, { assignment: work.id })} />
        </section>}
        {(canPostSolution || work.solution) && <section className="assignment-answer" aria-label="Đáp án">
          <div className="assignment-solution-heading">
            <h3>Đáp án</h3>
            {canPostSolution && <Button variant="secondary" disabled={busy} onClick={() => setSolutionOpen(true)}>
              {work.solution ? "Sửa đáp án" : "Đăng đáp án"}
            </Button>}
          </div>
          {work.solution && <time className="hint" dateTime={new Date(work.solution.updatedAt).toISOString()}>
            Cập nhật {notificationClock.format(work.solution.updatedAt)}
          </time>}
          {work.solution?.text && <p className="assignment-text">{work.solution.text}</p>}
          <WorkFileLinks files={work.solution?.files} href={id => workFileUrl(id, { assignment: work.id })} />
        </section>}
        {work.formId && (isAdmin || assignedToMe) && <section>
          <h3>{isAdmin ? "Form đính kèm" : "Bài làm của tôi"}</h3>
          {form ? <button type="button" className="assignment-form-link" onClick={() => onOpenForm(form.id)}>
            <ClipboardList size={22} aria-hidden="true" />
            <span><strong>{form.title}</strong><small>{work.submitted ? `Lần nộp ${work.submitted.attempt}` : "Mở Form"}</small></span>
          </button> : <p className="hint">Chưa mở được Form của bài tập này</p>}
        </section>}
        {assignedToMe && !work.formId && <section>
          <h3>Bài làm của tôi</h3>
          {work.submitted && <p className="hint">Lần nộp {work.submitted.attempt}</p>}
          {submittedAt !== undefined && !editing && <AssignmentSubmissionContent key={work.submitted?.id} workId={work.id} submissionId={work.submitted?.id} />}
          {closed && submittedAt === undefined && <p className="notice amber">Bài tập đã đóng nhận bài</p>}
          {work.canSubmit && submittedAt !== undefined && !editing && <Button variant="secondary" onClick={() => setEditing(true)}>
            {work.savedDraft ? "Mở bản nháp" : "Sửa và nộp lại"}
          </Button>}
          {work.canSubmit && (submittedAt === undefined || editing) && <AssignmentSubmissionForm work={work} onSaved={async draft => {
            await onRefresh();
            if (!draft) { setEditing(false); setSubmittedMessage(true); }
          }} />}
        </section>}
        {assignedToMe && !work.formId && (ownHistory?.length ?? 0) > 1 && <section>
          <h3>Các lần đã nộp</h3>
          {ownHistory?.slice().reverse().map(row => <details key={row.id}>
            <summary>Lượt {row.attempt} · {notificationClock.format(row.submittedAt)} · {statusLabels[row.status]}</summary>
            <AssignmentSubmissionContent workId={work.id} submissionId={row.id} />
            {row.grade && <p>{formatScore(row.grade.points)}/{formatScore(work.maxPoints)} điểm · {row.grade.feedback}</p>}
          </details>)}
        </section>}
      </div>
    </div>
    {canGrade && <AssignmentResults work={work} onReview={setReviewId} onActivityReview={setActivityMember} />}
    {canGrade && review && <AssignmentGradeDialog key={review.id} work={work}
      allowRevision={isAdmin && !closed && work.allowResubmit !== false}
      submission={review} busy={busy} onAction={onAction} onClose={() => setReviewId(undefined)} />}
    {canGrade && work.activityRule && activityMember && <AssignmentActivityDialog key={activityMember}
      work={work} memberId={activityMember} submission={activitySubmission}
      busy={busy} onAction={onAction} onClose={() => setActivityMember(undefined)} />}
    {canPostSolution && solutionOpen && <AssignmentSolutionDialog work={work} busy={busy}
      onAction={onAction} onClose={() => setSolutionOpen(false)} />}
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

function AssignmentResults({ work, onReview, onActivityReview }: {
  work: ClubAssignmentView;
  onReview: (submissionId: string) => void;
  onActivityReview: (memberId: string) => void;
}) {
  const submissions = new Map(work.submissions?.map(submission => [submission.memberId, submission]));
  const attempts = new Map<string, number>();
  for (const receipt of work.history ?? []) {
    attempts.set(receipt.memberId, Math.max(attempts.get(receipt.memberId) ?? 0, receipt.attempt));
  }
  const recipients = work.recipients ?? [];
  const activityScores = new Map(work.activityScores?.map(row => [row.memberId, row]));
  const missingAfter = assignmentMissingFrom(work);
  const canReviewMissing = missingAfter !== undefined && Date.now() >= missingAfter;
  return <section className="assignment-results">
    <h3>Bài nộp · {submissions.size}/{recipients.length}</h3>
    <ul className="club-form-results">
      {recipients.map(memberId => {
        const submission: AssignmentReceipt | undefined = submissions.get(memberId);
        const activity = activityScores.get(memberId);
        if (work.activityRule) return <li key={memberId}>
          <MemberName memberId={memberId} />
          <span className="assignment-result-meta">
            <span>{submission ? `${statusLabels[submission.status]} · Lần nộp ${attempts.get(memberId) ?? submission.attempt}` : statusLabels[missingStatus(work)]}</span>
            {activity && <strong>{activity.points > 0 ? "+" : ""}{formatScore(activity.points)} điểm</strong>}
            {(submission || canReviewMissing) && <Button variant="secondary" onClick={() => onActivityReview(memberId)}>
              {activity ? "Xem điểm" : submission ? "Chấm bài" : "Duyệt chưa nộp"}
            </Button>}
          </span>
        </li>;
        return <li key={memberId}>
          <MemberName memberId={memberId} />
          {submission ? <span className="assignment-result-meta">
            <time dateTime={new Date(submission.submittedAt).toISOString()}>
              Lần nộp {submission.attempt} · {submission.late && "Nộp muộn · "}{notificationClock.format(submission.submittedAt)}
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
