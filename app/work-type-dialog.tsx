"use client";

import { ClipboardList, FileText, Library, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormTemplateSummary, SavedFormTemplate } from "../lib/form-templates";
import { formTypeLabel } from "../lib/form-questions";
import { loadFormResults } from "./club-forms";
import type { FormAct } from "./form-composer";
import { Button, Dialog } from "./ui";

export type NewWork = { mode: "assignment" } | { mode: "form"; template?: SavedFormTemplate; editTemplate?: boolean };

export function WorkTypeDialog({ startInLibrary, onChoose, onClose, onAction }: {
  startInLibrary?: boolean;
  onChoose: (choice: NewWork) => void;
  onClose: () => void;
  onAction: FormAct;
}) {
  const [library, setLibrary] = useState(!!startInLibrary);
  const [deletion, setDeletion] = useState<{ items: FormTemplateSummary[]; all: boolean }>();
  const [deleting, setDeleting] = useState(false);
  const [templates, setTemplates] = useState<FormTemplateSummary[]>();
  const [opening, setOpening] = useState<string>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!library) return;
    const controller = new AbortController();
    loadFormResults<FormTemplateSummary[]>("/api/form-templates", controller.signal)
      .then(items => { if (!controller.signal.aborted) setTemplates(items); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Chưa tải được thư viện Form"); });
    return () => controller.abort();
  }, [library, retry]);

  async function openTemplate(id: string, editTemplate = false) {
    setError("");
    setOpening(id);
    try {
      const template = await loadFormResults<SavedFormTemplate>("/api/form-templates?" + new URLSearchParams({ id }));
      onChoose({ mode: "form", template, editTemplate });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa mở được mẫu Form");
      setOpening(undefined);
    }
  }
  async function confirmDeletion() {
    if (!deletion || deleting) return;
    setDeleting(true);
    setError("");
    try {
      const accepted = await onAction("deleteFormTemplates", {
        templates: deletion.items.map(({ id, version }) => ({ id, version })), all: deletion.all,
      }, deletion.all ? "Đã xóa toàn bộ mẫu Form" : "Đã xóa mẫu Form", false, setError);
      if (accepted) {
        const ids = new Set(deletion.items.map(item => item.id));
        setTemplates(current => current?.filter(item => !ids.has(item.id)));
        setDeletion(undefined);
        setRetry(n => n + 1);
      }
    } finally { setDeleting(false); }
  }

  return <Dialog portal focusDialog title={deletion ? "Xóa mẫu Form" : library ? "Thư viện Form" : "Giao bài"}
    busy={!!opening || deleting} onClose={onClose}>
    {deletion ? <>
      <p>{deletion.all ? `Xóa ${deletion.items.length} mẫu khỏi Thư viện Form?` : `Xóa mẫu “${deletion.items[0].title}” khỏi Thư viện Form?`}</p>
      <p className="hint">Thao tác này chỉ áp dụng cho mẫu. Bài đã giao và bài đã nộp vẫn dùng được.</p>
      {error && <p className="notice amber" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" disabled={deleting} onClick={() => { setError(""); setDeletion(undefined); setRetry(n => n + 1); }}>Quay lại</Button>
        <Button variant="danger" disabled={deleting} onClick={() => void confirmDeletion()}>{deletion.all ? "Xóa tất cả mẫu" : "Xóa mẫu"}</Button>
      </div>
    </> : library ? <>
      {error && <p className="notice amber" role="alert">{error}</p>}
      {!templates && !error && <p role="status">Đang tải mẫu Form</p>}
      {!templates && error && <Button variant="secondary" onClick={() => { setError(""); setRetry(n => n + 1); }}>Thử lại</Button>}
      {templates?.length === 0 && <div><strong>Chưa có mẫu đã lưu</strong><p>Khi soạn Form, bấm <strong>Lưu mẫu</strong> để thêm vào thư viện</p></div>}
      {!!templates?.length && <ul className="club-form-list form-template-list">{templates.map(item => <li key={item.id}>
        <button className="club-form-link" type="button" disabled={!!opening} aria-label={"Dùng mẫu " + item.title} onClick={() => void openTemplate(item.id)}>
          <ClipboardList size={18} aria-hidden="true" /><span><strong>{item.title}</strong>
            <small>{formTypeLabel(item)} · {item.questionCount} câu</small></span>
          <span className="form-list-status">{opening === item.id ? "Đang mở" : "Dùng mẫu"}</span>
        </button>
        <div className="form-template-actions">
          <Button variant="secondary" disabled={!!opening} aria-label={"Sửa mẫu " + item.title} title="Sửa mẫu"
            onClick={() => void openTemplate(item.id, true)}><Pencil size={16} aria-hidden="true" /></Button>
          <Button variant="secondary" disabled={!!opening} aria-label={"Xóa mẫu " + item.title} title="Xóa mẫu"
            onClick={() => { setError(""); setDeletion({ items: [item], all: false }); }}><Trash2 size={16} aria-hidden="true" /></Button>
        </div>
      </li>)}</ul>}
      <div className="form-footer">
        <Button variant="secondary" disabled={!!opening} onClick={() => { setError(""); setLibrary(false); }}>Quay lại</Button>
        {!!templates?.length && <Button variant="secondary" disabled={!!opening}
          onClick={() => { setError(""); setDeletion({ items: templates, all: true }); }}>Xóa tất cả mẫu</Button>}
      </div>
    </> : <div className="work-type-options" role="group" aria-label="Loại bài tập">
      <Button variant="secondary" onClick={() => onChoose({ mode: "assignment" })}><FileText size={18} aria-hidden="true" /> Bài tập thường</Button>
      <Button variant="secondary" onClick={() => onChoose({ mode: "form" })}><ClipboardList size={18} aria-hidden="true" /> Form</Button>
      <Button variant="secondary" onClick={() => { setTemplates(undefined); setLibrary(true); }}><Library size={18} aria-hidden="true" /> Thư viện Form</Button>
    </div>}
  </Dialog>;
}
