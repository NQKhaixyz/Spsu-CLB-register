"use client";

import { Copy } from "lucide-react";
import { useRef, useState } from "react";
import { addDays, dateLabel, isShiftPublished, today, type Club, type Shift } from "../lib/club";
import { dutyShiftLabel } from "../lib/duty-slots";
import { dutyDailyMessage, dutySupportCategories, dutySupportCountLimit, dutySupportLabelLimit, type DutySupportCounts } from "../lib/duty-support";
import { Button, Dialog, Field } from "./ui";

export function DutySupportSettings({ club, busy, onAdd }: {
  club: Club; busy: boolean;
  onAdd: (label: string, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  return <div className="duty-support-settings">
    <form onSubmit={async event => {
      event.preventDefault();
      setError("");
      if (await onAdd(label, setError)) setLabel("");
    }}>
      <Field label="Tên loại ca hỗ trợ">
        <input value={label} required maxLength={dutySupportLabelLimit} disabled={busy}
          onChange={event => setLabel(event.target.value)} />
      </Field>
      <Button type="submit" disabled={busy || !label.trim()}>Thêm loại</Button>
    </form>
    {error && <p className="activity-panel-message" role="alert">{error}</p>}
    <ul className="duty-support-categories" aria-label="Các loại ca hỗ trợ">
      {dutySupportCategories(club).map(category => <li key={category.id}>{category.label}</li>)}
    </ul>
  </div>;
}

export function DutySupportDialog({ club, shift, busy, onSave, onClose }: {
  club: Club; shift: Shift; busy: boolean;
  onSave: (counts: DutySupportCounts, expectedVersion: number, onError: (message: string) => void) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(shift.support?.counts ?? {})
    .map(([id, count]) => [id, String(count)])));
  const [expectedVersion] = useState(shift.support?.version ?? 0);
  const [error, setError] = useState("");
  return <Dialog title="Số ca hỗ trợ" description={`${dateLabel(shift.date, true)} · ${dutyShiftLabel(shift)}`}
    onClose={onClose} busy={busy} focusDialog>
    <form onSubmit={async event => {
      event.preventDefault();
      setError("");
      const counts = Object.fromEntries(Object.entries(draft).map(([id, value]) => [id, Number(value)]));
      if (await onSave(counts, expectedVersion, setError)) onClose();
    }}>
      <div className="duty-support-counts">
        {dutySupportCategories(club).map(category => <Field key={category.id} label={category.label}>
          <input type="number" min={0} max={dutySupportCountLimit} step={1} inputMode="numeric" placeholder="0"
            disabled={busy} value={draft[category.id] ?? ""}
            onChange={event => {
              const value = event.target.value;
              setDraft(previous => ({ ...previous, [category.id]: value }));
            }} />
        </Field>)}
      </div>
      {error && <p className="activity-panel-message" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" disabled={busy} onClick={onClose}>Hủy</Button>
        <Button type="submit" disabled={busy}>Lưu số ca</Button>
      </div>
    </form>
  </Dialog>;
}

export function DutyDailyMessageDialog({ club, week, onClose }: { club: Club; week: string; onClose: () => void }) {
  const day = today();
  const weekEnd = addDays(week, 6);
  const dates = [...new Set(club.schedules.flatMap(schedule => schedule.shifts.filter(shift =>
    shift.date >= week && shift.date <= weekEnd && shift.date <= day &&
    !shift.cancelled && isShiftPublished(schedule, shift)).map(shift => shift.date)))].sort();
  const [selected, setSelected] = useState(() => dates.at(-1) ?? "");
  const [status, setStatus] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const message = selected ? dutyDailyMessage(club, selected) : "";
  return <Dialog title="Tổng kết ngày" onClose={onClose} focusDialog>
    {dates.length > 0 && <Field label="Ngày trực">
      <select value={selected} onChange={event => { setSelected(event.target.value); setStatus(""); }}>
        {dates.map(date => <option key={date} value={date}>{dateLabel(date, true)}</option>)}
      </select>
    </Field>}
    {message ? <Field label="Tin nhắn">
      <textarea ref={field} readOnly rows={4} value={message} />
    </Field> : <p className="hint">{dates.length ? "Chưa nhập số ca hỗ trợ cho ngày này." : "Chưa có ngày trực đã công bố trong tuần."}</p>}
    <div className="form-footer">
      <span className="hint" role="status">{status}</span>
      <Button disabled={!message} onClick={async () => {
        try {
          await navigator.clipboard.writeText(message);
          setStatus("Đã sao chép");
        } catch {
          field.current?.focus();
          field.current?.select();
          setStatus("Hãy sao chép nội dung đã chọn");
        }
      }}><Copy size={16} aria-hidden="true" /> Sao chép</Button>
    </div>
  </Dialog>;
}
