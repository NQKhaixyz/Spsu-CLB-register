"use client";

import { useState } from "react";
import { monthLabel } from "../lib/club";
import { previewMonthlyScoreImport, type MonthlyScoreImportRow } from "../lib/monthly-score-import";
import { formatScore } from "../lib/score-format";
import { Button, Dialog, Field, FormFooter } from "./ui";

type ScoreRow = { memberId: string; name: string; points: number };

export default function MonthlyScoreImport({ month, rows, onApply, busy }: {
  month: string; rows: ScoreRow[]; busy: boolean;
  onApply: (changes: MonthlyScoreImportRow[], onError: (message: string) => void) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof previewMonthlyScoreImport>>();
  const [error, setError] = useState("");
  const changed = preview?.rows.filter(row => row.points !== row.previous) ?? [];
  const close = () => {
    setOpen(false);
    setPreview(undefined);
    setDraft("");
    setError("");
  };
  return <>
    <Button variant="secondary" disabled={busy} onClick={() => setOpen(true)}>Đối chiếu điểm tháng</Button>
    {open && <Dialog title="Đối chiếu điểm tháng" description={monthLabel(month)} onClose={close} busy={busy} portal>
      <form onSubmit={async event => {
        event.preventDefault();
        setError("");
        if (preview) {
          if (changed.length && await onApply(changed, setError)) close();
          return;
        }
        try {
          setPreview(previewMonthlyScoreImport(draft, rows));
        } catch (error) {
          setError(error instanceof Error ? error.message : "Bản nhập chưa hợp lệ");
        }
      }}>
        <Field label="Họ tên và tổng điểm">
          <textarea required rows={7} maxLength={50000} disabled={busy} value={draft} onChange={event => {
            setDraft(event.currentTarget.value);
            setPreview(undefined);
            setError("");
          }} placeholder="Dán hai cột họ tên và tổng điểm từ bảng tính" />
        </Field>
        <p className="hint">Mỗi dòng gồm họ tên và tổng điểm được ngăn bằng phím Tab</p>
        {preview && <section className="month-import-result" aria-label="Bản đối chiếu">
          <p role="status">{preview.rows.length} tên khớp · {changed.length} điểm cần đổi</p>
          {preview.unmatched.length > 0 && <p>Không tìm thấy tên duy nhất trong bảng tháng, bỏ qua {preview.unmatched.join(", ")}</p>}
          {changed.length > 0 && <ul>{changed.map(row => <li key={row.memberId}>
            {rows.find(member => member.memberId === row.memberId)?.name} · {formatScore(row.previous)} → {formatScore(row.points)}
          </li>)}</ul>}
        </section>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {preview && !changed.length ? <Button variant="secondary" onClick={close}>Đóng</Button> :
          <FormFooter label={preview ? "Lưu điểm đã đối chiếu" : "Kiểm tra dữ liệu"} onCancel={close} busy={busy} />}
      </form>
    </Dialog>}
  </>;
}
