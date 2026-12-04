"use client";

import { useState, type FormEvent } from "react";
import type { ClubFormView } from "../lib/club-forms";
import { loadFormResults } from "./club-forms";
import type { FormTemplate } from "./form-composer";
import { Button, Dialog, Field } from "./ui";

export type NewWork = { mode: "assignment"; formId?: string } | { mode: "form"; template?: FormTemplate };

export function WorkTypeDialog({ forms, onChoose, onClose }: {
  forms: ClubFormView[]; onChoose: (choice: NewWork) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState("assignment");
  const [source, setSource] = useState("new");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function proceed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === "assignment") return onChoose({ mode: "assignment" });
    if (source === "new") return onChoose({ mode: "form" });
    if (source !== "template") {
      if (forms.some(form => form.id === source)) return onChoose({ mode: "assignment", formId: source });
      return setError("Chọn lại Form để giao bài");
    }
    setLoading(true);
    setError("");
    try {
      const template = await loadFormResults<FormTemplate>("/api/form-template");
      onChoose({ mode: "form", template });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa tải được mẫu Quy chế");
      setLoading(false);
    }
  }
  return <Dialog portal focusDialog title="Giao bài" busy={loading} onClose={onClose}>
    <form onSubmit={proceed}>
      <Field label="Loại bài tập"><select aria-label="Loại bài tập" value={kind} disabled={loading} onChange={event => { setKind(event.target.value); setError(""); }}>
        <option value="assignment">Bài tập thường</option>
        <option value="form">Form</option>
      </select></Field>
      {kind === "form" && <Field label="Nguồn Form"><select aria-label="Nguồn Form" value={source} disabled={loading} onChange={event => { setSource(event.target.value); setError(""); }}>
        <option value="new">Soạn Form mới</option>
        <option value="template">Mẫu Quy chế</option>
        {forms.length > 0 && <optgroup label="Form đã có">{forms.map(form => <option key={form.id} value={form.id}>{form.title}</option>)}</optgroup>}
      </select></Field>}
      {error && <p className="notice amber" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" disabled={loading} onClick={onClose}>Hủy</Button>
        <Button type="submit" disabled={loading}>{loading ? "Đang mở mẫu" : "Tiếp tục"}</Button>
      </div>
    </form>
  </Dialog>;
}
