"use client";

import { ClipboardList, FileText, Library } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormTemplateSummary, SavedFormTemplate } from "../lib/form-templates";
import { loadFormResults } from "./club-forms";
import { Button, Dialog } from "./ui";

export type NewWork = { mode: "assignment" } | { mode: "form"; template?: SavedFormTemplate };

export function WorkTypeDialog({ onChoose, onClose }: { onChoose: (choice: NewWork) => void; onClose: () => void }) {
  const [library, setLibrary] = useState(false);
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

  async function useTemplate(id: string) {
    setError("");
    setOpening(id);
    try {
      const template = await loadFormResults<SavedFormTemplate>("/api/form-templates?" + new URLSearchParams({ id }));
      onChoose({ mode: "form", template });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa mở được mẫu Form");
      setOpening(undefined);
    }
  }
  return <Dialog portal focusDialog title={library ? "Thư viện Form" : "Giao bài"} busy={!!opening} onClose={onClose}>
    {library ? <>
      {error && <p className="notice amber" role="alert">{error}</p>}
      {!templates && !error && <p role="status">Đang tải mẫu Form</p>}
      {!templates && error && <Button variant="secondary" onClick={() => { setError(""); setRetry(n => n + 1); }}>Thử lại</Button>}
      {templates?.length === 0 && <div><strong>Chưa có mẫu đã lưu</strong><p>Khi soạn Form, bấm <strong>Lưu mẫu</strong> để thêm vào thư viện</p></div>}
      {!!templates?.length && <ul className="club-form-list">{templates.map(item => <li key={item.id}>
        <button className="club-form-link" type="button" disabled={!!opening} aria-label={"Dùng mẫu " + item.title} onClick={() => void useTemplate(item.id)}>
          <ClipboardList size={18} aria-hidden="true" /><span><strong>{item.title}</strong>
            <small>{item.mode === "survey" ? "Khảo sát" : "Bài kiểm tra"} · {item.questionCount} câu</small></span>
          <span className="form-list-status">{opening === item.id ? "Đang mở" : "Dùng mẫu"}</span>
        </button>
      </li>)}</ul>}
      <div className="form-footer"><Button variant="secondary" disabled={!!opening} onClick={() => { setError(""); setLibrary(false); }}>Quay lại</Button></div>
    </> : <div className="work-type-options" role="group" aria-label="Loại bài tập">
      <Button variant="secondary" onClick={() => onChoose({ mode: "assignment" })}><FileText size={18} aria-hidden="true" /> Bài tập thường</Button>
      <Button variant="secondary" onClick={() => onChoose({ mode: "form" })}><ClipboardList size={18} aria-hidden="true" /> Form</Button>
      <Button variant="secondary" onClick={() => { setTemplates(undefined); setLibrary(true); }}><Library size={18} aria-hidden="true" /> Thư viện Form</Button>
    </div>}
  </Dialog>;
}
