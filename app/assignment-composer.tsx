"use client";

import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { assignmentDeadline, assignmentLimits, canReceiveAssignment, defaultAssignmentPoints, type ClubAssignmentView } from "../lib/club-assignments";
import { today, uid, type Member, type Week } from "../lib/club";
import { cbhtActivityRule, type AssignmentActivityRule } from "../lib/assignment-activity";
import type { ClubFormView } from "../lib/club-forms";
import type { CommitteeKind } from "../lib/committees";
import { meetingAbsenceRecipients, workGroupMembers, type WorkAudience } from "../lib/work-audience";
import { parseScoreInput } from "../lib/score-format";
import { vietnamInputTime } from "../lib/vietnam-date-time";
import type { FormAct } from "./form-composer";
import { ScoreInput } from "./score-input";
import type { WorkTextValue } from "../lib/work-emphasis";
import { WorkTextField } from "./work-text";
import { DateTimeInput } from "./time-input";
import { Button, Field, PanelHead } from "./ui";
import { selectedWorkFiles, WorkFileField } from "./work-file-fields";
import { AbsenceRecipientFields, WorkPeoplePicker, WorkRecipientFields } from "./work-recipient-fields";

const activityPointFields = [
  { name: "bonus", label: "Thưởng khi không có lỗi" },
  { name: "perError", label: "Trừ mỗi lỗi" },
  { name: "maxDeduction", label: "Trừ theo lỗi tối đa" },
  { name: "missingPenalty", label: "Trừ khi không nộp" },
  { name: "latePenalty", label: "Trừ khi nộp muộn" },
] as const;

export function AssignmentComposer({ members, weeks, selectedWeek, availableForms, existing, busy, onClose, onAction }: {
  members: Member[];
  weeks: Week[];
  selectedWeek: string;
  availableForms: ClubFormView[];
  existing?: ClubAssignmentView;
  busy: boolean;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [id] = useState(() => existing?.id ?? uid());
  const [audience, setAudience] = useState<WorkAudience>(existing?.audience ?? "members");
  const [committees, setCommittees] = useState<CommitteeKind[]>(existing?.committees ?? []);
  const [picked, setPicked] = useState<string[]>(existing?.recipients ?? []);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [instructions, setInstructions] = useState<WorkTextValue>(() => ({ text: existing?.instructions ?? "", emphasis: existing?.instructionsEmphasis }));
  const [recipientWeek, setRecipientWeek] = useState(existing?.recipientWeek ?? selectedWeek);
  const [formId, setFormId] = useState(existing?.formId ?? "");
  const [graders, setGraders] = useState(existing?.graders ?? []);
  const [activityMode, setActivityMode] = useState(!!existing?.activityRule);
  const [scoreDefaults, setScoreDefaults] = useState(() => existing?.activityRule ?? { ...cbhtActivityRule, month: today().slice(0, 7) });
  const [ruleRevision, setRuleRevision] = useState(0);
  const [exceptions, setExceptions] = useState<Pick<AssignmentActivityRule, "lateExempt" | "missingExempt" | "resubmit">>({
    lateExempt: existing?.activityRule?.lateExempt ?? [],
    missingExempt: existing?.activityRule?.missingExempt ?? [],
    resubmit: existing?.activityRule?.resubmit ?? [],
  });
  const [error, setError] = useState("");
  const sameGroup = existing && !existing.draft && existing.audience === audience &&
    (audience === "all" || (audience === "committees" && existing.committees?.length === committees.length &&
      committees.every(kind => existing.committees?.includes(kind))));
  const absentees = audience === "meetingAbsent" ? meetingAbsenceRecipients(members, weeks, recipientWeek, existing) : undefined;
  const recipients = audience === "meetingAbsent" ? absentees ?? [] : audience === "members" ? picked : sameGroup ? existing.recipients ?? []
    : workGroupMembers(members, audience === "committees" ? committees : undefined).map(member => member.id);
  const form = availableForms.find(item => item.id === formId);
  const formRecipients = new Set(form?.recipients);
  const initialDue = existing ? vietnamInputTime(assignmentDeadline(existing)) : "";
  const exceptionCandidates = members.filter(member => recipients.includes(member.id));
  const graderCandidates = members.filter(member => canReceiveAssignment(member) || graders.includes(member.id));

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fields = new FormData(event.currentTarget);
    setError("");
    const draft = submitter?.value === "draft";
    if (audience === "meetingAbsent" && !absentees) return setError("Chọn buổi họp đã đặt lịch và chưa hủy");
    if (!recipients.length && !(draft && audience === "meetingAbsent")) return setError(audience === "meetingAbsent"
      ? "Buổi họp này chưa có thành viên xin vắng để giao bài" : "Chọn ít nhất một thành viên để giao bài");
    if (formId && !form) return setError("Form đã thay đổi, hãy chọn lại cách nộp");
    if (form && recipients.some(memberId => !formRecipients.has(memberId))) {
      return setError("Gửi Form cho tất cả người nhận bài tập trước khi liên kết");
    }
    const maxPoints = activityMode ? existing?.maxPoints ?? defaultAssignmentPoints : parseScoreInput(fields.get("maxPoints"));
    if (!Number.isFinite(maxPoints) || maxPoints <= 0 || maxPoints > assignmentLimits.maxPoints) {
      return setError("Kiểm tra lại mức điểm tối đa");
    }
    const activityRule = activityMode ? {
      month: fields.get("activityMonth"),
      ...Object.fromEntries(activityPointFields.map(field => [field.name, parseScoreInput(fields.get(field.name))])),
      lateExempt: exceptions.lateExempt.filter(memberId => recipients.includes(memberId)),
      missingExempt: exceptions.missingExempt.filter(memberId => recipients.includes(memberId)),
      resubmit: exceptions.resubmit.filter(memberId => recipients.includes(memberId)),
    } : null;
    const keepMaterials = fields.getAll("keepMaterials");
    const dueAt = fields.get("dueAt");
    const dueOn = dueAt === initialDue ? existing?.dueOn : undefined;
    try {
      const files = selectedWorkFiles(fields, "file", keepMaterials.length);
      if (await onAction(existing ? "editClubAssignment" : "assignClubWork", {
        id, version: existing?.version ?? 0, title: fields.get("title"), instructions: instructions.text, instructionsEmphasis: instructions.emphasis,
        dueOn, dueAt: dueOn ? "" : dueAt, opensAt: fields.get("opensAt"), closesAt: fields.get("closesAt"),
        allowLate: fields.has("allowLate"), allowResubmit: fields.has("allowResubmit"),
        maxPoints, formId, audience, committees, recipients, graders, activityRule,
        week: audience === "meetingAbsent" ? recipientWeek : undefined, draft, keepMaterials,
      }, draft ? "Đã lưu nháp" : existing && !existing.draft ? "Đã lưu bài tập" : "Đã đăng bài tập", false, setError,
      files.map(file => ["file", file]))) onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Chưa lưu được bài tập"); }
  }

  return <section className="panel club-forms-panel work-editor">
    <div className="form-detail-header">
      <Button variant="secondary" onClick={onClose} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> {existing ? "Về bài tập" : "Danh sách bài tập"}</Button>
    </div>
    <PanelHead title={existing ? "Sửa bài tập" : "Giao bài"} />
    <form onSubmit={assign}>
      <div className="work-editor-layout">
        <div className="work-editor-fields">
          <Field label="Tiêu đề"><input name="title" value={title} onChange={event => setTitle(event.target.value)} maxLength={assignmentLimits.title} required /></Field>
          <WorkTextField label="Hướng dẫn" value={instructions} onChange={setInstructions} limit={assignmentLimits.instructions} busy={busy} />
          <WorkFileField label="Tài liệu đính kèm" files={existing?.materials} keepName="keepMaterials" />
          {availableForms.length > 0 && <Field label="Cách nộp" hint={form ? "Giao cho những người đã nhận Form này" : undefined}>
            <select value={formId} onChange={event => {
              const next = availableForms.find(item => item.id === event.target.value);
              setFormId(event.target.value);
              if (!existing && next) {
                if (!title.trim() || title === form?.title) setTitle(next.title.slice(0, assignmentLimits.title));
                if (audience === "members" && !picked.length) {
                  const ids = new Set(next.recipients);
                  setPicked(members.filter(member => ids.has(member.id)).map(member => member.id));
                }
              }
            }}>
              <option value="">Nội dung, link hoặc tệp</option>
              <optgroup label="Nộp qua Form">
                {availableForms.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>
            </select>
          </Field>}
        </div>
        <div className="work-editor-fields work-editor-settings">
          <Field label="Cách chấm">
            <select value={activityMode ? "activity" : "numeric"} onChange={event => setActivityMode(event.target.value === "activity")}>
              <option value="numeric">Điểm thông thường</option>
              <option value="activity">Cộng hoặc trừ điểm hoạt động tháng</option>
            </select>
          </Field>
          {activityMode ? <section className="work-activity-rule">
            <Button variant="secondary" onClick={() => { setScoreDefaults(cbhtActivityRule); setRuleRevision(value => value + 1); }}>
              Dùng mức điểm CBHT tháng 12
            </Button>
            <div className="work-activity-rule-fields" key={ruleRevision}>
              <Field label="Tháng ghi điểm"><input name="activityMonth" type="month" defaultValue={scoreDefaults.month} required /></Field>
              {activityPointFields.map(field => <Field key={field.name} label={field.label}>
                <ScoreInput name={field.name} defaultValue={scoreDefaults[field.name]} required />
              </Field>)}
            </div>
            <p className="hint">Nộp muộn chưa được duyệt lý do sẽ áp dụng mức trừ nộp muộn. Mỗi người tính lần nộp đầu, trừ người được phép nộp lại.</p>
          </section> : <Field label="Điểm tối đa"><ScoreInput name="maxPoints" defaultValue={existing?.maxPoints ?? defaultAssignmentPoints} required /></Field>}
          <DateTimeInput label="Thời gian giao bài" name="opensAt" hint="Để trống để giao ngay · Giờ Việt Nam" defaultValue={vietnamInputTime(existing?.opensAt)} />
          <DateTimeInput label="Hạn nộp" name="dueAt" hint="Giờ Việt Nam" defaultValue={initialDue} />
          <DateTimeInput label="Đóng bài" name="closesAt" hint="Giờ cuối cùng được nộp bài" defaultValue={vietnamInputTime(existing?.closesAt)} />
          <label><input type="checkbox" name="allowLate" defaultChecked={existing?.allowLate ?? (existing?.closesAt !== undefined)} /> Cho phép nộp muộn</label>
          {!activityMode && <label><input type="checkbox" name="allowResubmit" defaultChecked={existing?.allowResubmit} /> Cho phép nộp lại</label>}
          <WorkRecipientFields label="Giao cho" audience={audience} onAudience={value => { if (value !== "meeting") setAudience(value); }}
            members={members} picked={picked} onPicked={setPicked} committees={committees} onCommittees={setCommittees}
            eligibleIds={form ? formRecipients : undefined} groupCount={recipients.length} />
          {audience === "meetingAbsent" && <AbsenceRecipientFields weeks={weeks} weekId={recipientWeek} onWeek={setRecipientWeek}
            members={members} recipientIds={absentees} />}
          <details className="advanced-form-settings">
            <summary>Người chấm · {graders.length} đã chọn</summary>
            <WorkPeoplePicker label="Người chấm" members={graderCandidates} picked={graders} onPicked={setGraders} />
          </details>
          {activityMode && ([
            { name: "lateExempt", label: "Miễn phạt nộp muộn" },
            { name: "missingExempt", label: "Miễn phạt không nộp" },
            { name: "resubmit", label: "Cho phép nộp lại" },
          ] as const).map(({ name, label }) => {
            const picked = exceptions[name].filter(memberId => recipients.includes(memberId));
            return <details className="advanced-form-settings" key={name}>
              <summary>{label} · {picked.length}</summary>
              <WorkPeoplePicker label={label} members={exceptionCandidates} picked={picked}
                onPicked={ids => setExceptions(previous => ({ ...previous, [name]: ids }))} />
            </details>;
          })}
        </div>
      </div>
      {error && <p className="notice amber" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
        {(!existing || existing.draft) && <Button variant="secondary" type="submit" value="draft" disabled={busy}>Lưu nháp</Button>}
        <Button type="submit" disabled={busy}>{existing && !existing.draft ? "Lưu thay đổi" : "Đăng bài"}</Button>
      </div>
    </form>
  </section>;
}
