"use client";

import { useEffect, useState, type FormEvent } from "react";
import { addDays, dateLabel, monthLabel, uid } from "../lib/club";
import { isEventRoundQuantity, isPointAmount } from "../lib/activity";
import { formatBoardScore, formatScore, parseScoreInput } from "../lib/score-format";
import type { ScoreDetail, ScoreDetailPeriod, ScorePointEdit } from "../lib/score-details";
import { ScoreInput } from "./score-input";
import { Button, Dialog, Empty, Field, FormFooter } from "./ui";

export type SaveScoreDetail = (action: string, data: Record<string, unknown>, onError: (message: string) => void) => Promise<boolean>;
const editKey = (edit: ScorePointEdit) => `${edit.kind}:${edit.id}`;

function ScorePointForm({ edit, memberId, saving, onSave, onCancel }: {
  edit: ScorePointEdit; memberId: string; saving: boolean; onSave: SaveScoreDetail; onCancel: () => void;
}) {
  const [value, setValue] = useState(() => formatScore(edit.amount));
  const [reason, setReason] = useState(edit.reason);
  const [operationId] = useState(uid);
  const [error, setError] = useState("");
  const clearing = edit.kind === "monthly" && !value.trim();
  const reasonRequired = !clearing && (edit.kind === "deduction" || edit.kind === "monthly" && !edit.countBased);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const amount = parseScoreInput(value);
    if (!clearing && (!(edit.countBased ? isEventRoundQuantity(amount) : isPointAmount(amount)) || edit.kind === "deduction" && amount === 0)) {
      setError(edit.countBased ? "Nhập số lượt nguyên từ 0 đến 10.000." : edit.kind === "deduction"
        ? "Nhập số điểm trừ lớn hơn 0, tối đa hai chữ số thập phân." : "Nhập điểm từ 0 đến 100.000, tối đa hai chữ số thập phân.");
      return;
    }
    if (reasonRequired && reason.trim().length < 3) {
      setError("Nhập lý do từ 3 ký tự.");
      return;
    }
    setError("");
    const common = { memberId, month: edit.month };
    const points = edit.countBased ? { quantity: amount } : { points: amount };
    if (edit.kind === "monthly") {
      await onSave("saveMonthlyPoints", { ...common, mode: edit.mode, scope: edit.scope, operationId, expectedRevision: edit.revision,
        ...(clearing ? { clear: true } : { ...points, reason: reason.trim() }) }, setError);
    } else {
      const dated = { ...common, date: edit.date, committee: edit.committee, individual: edit.individual, time: edit.time };
      if (edit.kind === "manual") {
        await onSave("saveManualActivity", { ...dated, ...points, kind: edit.activityKind, criterionId: edit.criterionId,
          note: reason.trim(), previousEntryId: edit.id, expectedUpdatedAt: edit.revision, entryId: operationId }, setError);
      } else {
        await onSave("deductPoints", { ...dated, ...points, reason: reason.trim(), replacesId: edit.id,
          expectedCreatedAt: edit.revision, id: operationId }, setError);
      }
    }
  }
  return <form className="score-point-edit" onSubmit={submit}>
    <Field label={edit.countBased ? "Số lượt" : "Số điểm"} hint={edit.kind === "monthly" ? "Để trống để xóa tổng đã nhập." : undefined}>
      {edit.countBased ? <input type="number" min={0} max={10000} step={1} value={value} disabled={saving}
        onChange={event => setValue(event.currentTarget.value)} />
        : <ScoreInput value={value} disabled={saving} onChange={event => setValue(event.currentTarget.value)} />}
    </Field>
    <Field label="Lý do"><textarea rows={2} maxLength={500} required={reasonRequired} disabled={saving}
      value={reason} onChange={event => setReason(event.currentTarget.value)} /></Field>
    {error && <p className="form-error" role="alert">{error}</p>}
    <FormFooter label={clearing ? "Xóa tổng đã nhập" : "Lưu điểm"} busy={saving} onCancel={onCancel} />
  </form>;
}

export function ScoreDetailsDialog({ member, period, onClose, onEdit }: {
  member: { memberId: string; name: string }; period: ScoreDetailPeriod; onClose: () => void; onEdit?: SaveScoreDetail;
}) {
  const [result, setResult] = useState<ScoreDetail | { error: string }>();
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<string>();
  const [saving, setSaving] = useState(false);
  const query = new URLSearchParams({ member: member.memberId, ...period }).toString();
  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/scores/detail?${query}`, { cache: "no-store", signal: abort.signal })
      .then(async response => {
        const data = await response.json() as ScoreDetail | { error: string };
        if (!abort.signal.aborted) setResult(data);
      })
      .catch(() => { if (!abort.signal.aborted) setResult({ error: "Không tải được chi tiết điểm." }); });
    return () => abort.abort();
  }, [query, attempt]);

  const label = "week" in period ? `Tuần ${dateLabel(period.week)} – ${dateLabel(addDays(period.week, 6), true)}`
    : "month" in period ? monthLabel(period.month) : `${monthLabel(period.from)} đến ${monthLabel(period.through)}`;
  const save: SaveScoreDetail = async (action, data, onError) => {
    if (!onEdit || saving) return false;
    setSaving(true);
    try {
      if (!await onEdit(action, data, onError)) return false;
      setEditing(undefined);
      setResult(undefined);
      setAttempt(value => value + 1);
      return true;
    } finally { setSaving(false); }
  };
  return <Dialog title={`Chi tiết điểm · ${member.name}`} description={label} onClose={onClose} busy={saving} portal>
    {!result ? <p className="hint" role="status">Đang tải chi tiết điểm…</p> : "error" in result ?
      <div className="notice amber" role="alert">{result.error}
        <Button variant="secondary" onClick={() => { setResult(undefined); setAttempt(value => value + 1); }}>Thử lại</Button>
      </div> : <>
        <p className="score-detail-total"><strong>Tổng điểm {formatBoardScore(result.points)}</strong></p>
        {result.lines.length ? <ul className="score-detail-lines">
          {result.lines.map((line, index) => <li key={`${line.date ?? ""}:${line.label}:${index}`}>
            <div className="score-detail-row">
              <div>
                <strong>{line.label}</strong>
                {(line.month || line.date || line.reason) && <small>{[line.month && monthLabel(line.month),
                  line.date && dateLabel(line.date, true), line.reason].filter(Boolean).join(" · ")}</small>}
              </div>
              <b className={line.points < 0 ? "score-negative" : undefined}>{line.points > 0 ? "+" : ""}{formatScore(line.points)}</b>
            </div>
            {onEdit && line.edits?.map(edit => editing === editKey(edit)
              ? <ScorePointForm key={editKey(edit)} edit={edit} memberId={member.memberId} saving={saving} onSave={save} onCancel={() => setEditing(undefined)} />
              : <Button key={editKey(edit)} variant="secondary" disabled={saving}
                aria-label={`Sửa ${line.label} · ${dateLabel(edit.date, true)}`} onClick={() => setEditing(editKey(edit))}>
                {line.edits!.length === 1 ? "Sửa" : `Sửa · ${dateLabel(edit.date, true)} · ${formatScore(edit.amount)} ${edit.countBased ? "lượt" : "điểm"}`}
              </Button>)}
          </li>)}
        </ul> : <Empty title="Chưa có khoản điểm trong kỳ này" />}
      </>}
  </Dialog>;
}
