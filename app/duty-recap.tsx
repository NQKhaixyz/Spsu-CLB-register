"use client";

import { NotebookPen } from "lucide-react";
import { useState } from "react";
import type { Assignment } from "../lib/club";
import { dutyRecapLimit } from "../lib/duty-evidence";
import { Button, Dialog, Field, FormFooter } from "./ui";

export type SaveDutyRecap = (data: {
  month: string; shiftId: string; text: string; expected: string | null;
}, onError: (message: string) => void) => Promise<boolean>;

export default function DutyRecap({ month, shiftId, recap, save, description }: {
  month: string; shiftId: string; recap?: Assignment["recap"]; save?: SaveDutyRecap; description?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [expected, setExpected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!save && !recap) return null;
  return <>
    <Button variant="secondary" onClick={() => {
      setDraft(recap?.text ?? "");
      setExpected(recap?.updatedAt ?? null);
      setError("");
      setOpen(true);
    }}>
      <NotebookPen size={16} aria-hidden="true" /> {save && !recap ? "Viết recap" : "Xem recap"}
    </Button>
    {open && <Dialog title="Recap ca trực" description={description} wide portal focusDialog={!save}
      className="duty-recap-dialog" onClose={() => setOpen(false)} busy={busy}>
      {save ? <form className="duty-recap-form" onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          if (await save({ month, shiftId, text: draft, expected }, setError)) setOpen(false);
        } finally {
          setBusy(false);
        }
      }}>
        <Field label="Hôm nay bạn đã làm và hỗ trợ những gì?">
          <textarea rows={8} maxLength={dutyRecapLimit} value={draft} disabled={busy}
            placeholder="Ghi ngắn gọn công việc đã làm và việc cần bàn giao"
            onChange={event => setDraft(event.currentTarget.value)} />
        </Field>
        <div className="duty-recap-meta">
          <p>Recap hiển thị cho bạn và BĐH</p>
          <span>{draft.length}/{dutyRecapLimit}</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <FormFooter label="Lưu recap" busy={busy} onCancel={() => setOpen(false)} />
      </form> : <p className="duty-recap-text">{recap?.text}</p>}
    </Dialog>}
  </>;
}
