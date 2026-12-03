"use client";

import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { assignmentDeadline, assignmentLimits, defaultAssignmentPoints, type ClubAssignmentView } from "../lib/club-assignments";
import { uid, type Member } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { parseScoreInput } from "../lib/score-format";
import { vietnamInputTime } from "../lib/vietnam-date-time";
import type { FormAct } from "./form-composer";
import { ScoreInput } from "./score-input";
import { DateTimeInput } from "./time-input";
import { Button, Field, PanelHead } from "./ui";
import { selectedWorkFiles, WorkFileField } from "./work-file-fields";

export function AssignmentComposer({ members, availableForms, existing, busy, onClose, onAction }: {
  members: Member[];
  availableForms: ClubFormView[];
  existing?: ClubAssignmentView;
  busy: boolean;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [id] = useState(() => existing?.id ?? uid());
  const [recipients, setRecipients] = useState<string[]>(existing?.recipients ?? []);
  const [search, setSearch] = useState("");
  const [formId, setFormId] = useState(existing?.formId ?? "");
  const [error, setError] = useState("");
  const query = search.trim().toLocaleLowerCase("vi");
  const visible = members.filter(member => (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(query));
  const form = availableForms.find(item => item.id === formId);
  const formRecipients = new Set(form?.recipients);
  const initialDue = existing ? vietnamInputTime(assignmentDeadline(existing)) : "";

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fields = new FormData(event.currentTarget);
    setError("");
    if (!recipients.length) return setError("Chọn ít nhất một thành viên để giao bài");
    if (form && recipients.some(memberId => !formRecipients.has(memberId))) {
      return setError("Gửi Form cho tất cả người nhận bài tập trước khi liên kết");
    }
    const maxPoints = parseScoreInput(fields.get("maxPoints"));
    if (!Number.isFinite(maxPoints) || maxPoints <= 0 || maxPoints > assignmentLimits.maxPoints) {
      return setError("Kiểm tra lại mức điểm tối đa");
    }
    const draft = submitter?.value === "draft";
    const keepMaterials = fields.getAll("keepMaterials");
    const dueAt = fields.get("dueAt");
    const dueOn = dueAt === initialDue ? existing?.dueOn : undefined;
    try {
      const files = selectedWorkFiles(fields, "file", keepMaterials.length);
      if (await onAction(existing ? "editClubAssignment" : "assignClubWork", {
        id, version: existing?.version ?? 0, title: fields.get("title"), instructions: fields.get("instructions"),
        dueOn, dueAt: dueOn ? "" : dueAt, opensAt: fields.get("opensAt"), closesAt: fields.get("closesAt"),
        allowLate: fields.has("allowLate"), allowResubmit: fields.has("allowResubmit"),
        maxPoints, formId, recipients, draft, keepMaterials,
      }, draft ? "Đã lưu nháp" : existing && !existing.draft ? "Đã lưu bài tập" : "Đã đăng bài tập", false, setError,
      files.map(file => ["file", file]))) onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Chưa lưu được bài tập"); }
  }

  return <section className="panel club-forms-panel work-editor">
    <div className="form-detail-header">
      <Button variant="secondary" onClick={onClose} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Bài đã giao</Button>
    </div>
    <PanelHead title={existing ? "Sửa bài tập" : "Giao bài"} />
    <form onSubmit={assign}>
      <div className="work-editor-layout">
        <div className="work-editor-fields">
          <Field label="Tiêu đề"><input name="title" defaultValue={existing?.title} maxLength={assignmentLimits.title} required /></Field>
          <Field label="Hướng dẫn"><textarea name="instructions" rows={5} defaultValue={existing?.instructions} maxLength={assignmentLimits.instructions} /></Field>
          <WorkFileField label="Tài liệu đính kèm" files={existing?.materials} keepName="keepMaterials" />
          {availableForms.length > 0 && <Field label="Cách nộp" hint={form ? "Giao cho những người đã nhận Form này" : undefined}>
            <select value={formId} onChange={event => setFormId(event.target.value)}>
              <option value="">Nội dung, link hoặc tệp</option>
              <optgroup label="Nộp qua Form">
                {availableForms.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </optgroup>
            </select>
          </Field>}
        </div>
        <div className="work-editor-fields work-editor-settings">
          <Field label="Điểm tối đa"><ScoreInput name="maxPoints" defaultValue={existing?.maxPoints ?? defaultAssignmentPoints} required /></Field>
          <DateTimeInput label="Thời gian giao bài" name="opensAt" hint="Để trống để giao ngay · Giờ Việt Nam" defaultValue={vietnamInputTime(existing?.opensAt)} />
          <DateTimeInput label="Hạn nộp" name="dueAt" hint="Giờ Việt Nam" defaultValue={initialDue} />
          <DateTimeInput label="Đóng bài" name="closesAt" hint="Giờ cuối cùng được nộp bài" defaultValue={vietnamInputTime(existing?.closesAt)} />
          <label><input type="checkbox" name="allowLate" defaultChecked={existing?.allowLate ?? (existing?.closesAt !== undefined)} /> Cho phép nộp muộn</label>
          <label><input type="checkbox" name="allowResubmit" defaultChecked={existing?.allowResubmit} /> Cho phép nộp lại</label>
          <Field label="Tìm thành viên"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
          <fieldset className="form-recipient-list">
            <legend>Giao cho · {recipients.length} người đã chọn</legend>
            {visible.length === 0 && <p className="hint">Không tìm thấy thành viên</p>}
            {visible.map(member => {
              const checked = recipients.includes(member.id);
              const ineligible = !!form && !formRecipients.has(member.id);
              return <label key={member.id}>
                <input type="checkbox" checked={checked} disabled={ineligible && !checked} onChange={event => {
                  const selected = event.target.checked;
                  setRecipients(current => selected ? [...current, member.id] : current.filter(person => person !== member.id));
                }} /> {member.name}{ineligible && <small className="hint">Chưa nhận Form</small>}
              </label>;
            })}
          </fieldset>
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
