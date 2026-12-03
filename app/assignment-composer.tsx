"use client";

import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { assignmentLimits, defaultAssignmentPoints } from "../lib/club-assignments";
import { uid, type Member } from "../lib/club";
import type { ClubFormView } from "../lib/club-forms";
import { parseScoreInput } from "../lib/score-format";
import type { FormAct } from "./form-composer";
import { ScoreInput } from "./score-input";
import { DateTimeInput } from "./time-input";
import { Button, Field, FormFooter, PanelHead } from "./ui";

export function AssignmentComposer({ members, availableForms, busy, onClose, onAction }: {
  members: Member[];
  availableForms: ClubFormView[];
  busy: boolean;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [id] = useState(uid);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [formId, setFormId] = useState("");
  const [error, setError] = useState("");
  const query = search.trim().toLocaleLowerCase("vi");
  const visible = members.filter(member => (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(query));
  const form = availableForms.find(item => item.id === formId);
  const formRecipients = new Set(form?.recipients);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    if (await onAction("assignClubWork", {
      id, title: fields.get("title"), instructions: fields.get("instructions"), dueAt: fields.get("dueAt"),
      closesAt: fields.get("closesAt"), maxPoints, formId, recipients,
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
          <Field label="Hướng dẫn"><textarea name="instructions" rows={5} maxLength={assignmentLimits.instructions} /></Field>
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
          <Field label="Điểm tối đa"><ScoreInput name="maxPoints" defaultValue={defaultAssignmentPoints} required /></Field>
          <DateTimeInput label="Hạn nộp" name="dueAt" hint="Giờ Việt Nam" />
          <DateTimeInput label="Đóng bài" name="closesAt" hint="Để trống nếu đóng ngay khi hết hạn nộp" />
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
      <FormFooter label="Giao bài" onCancel={onClose} busy={busy} />
    </form>
  </section>;
}
