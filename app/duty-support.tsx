"use client";

import { Copy, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { addDays, dateLabel, isShiftPublished, today, weekId, type Club, type Shift } from "../lib/club";
import { dutyShiftLabel } from "../lib/duty-slots";
import { dutyDailyMessage, dutySupportCategories, dutySupportCountLimit, dutySupportLabelLimit, type DutySupportCounts } from "../lib/duty-support";
import { Button, Dialog, Field } from "./ui";

export function DutySupportSettings({ club, busy, onAdd, onRemove }: {
  club: Club; busy: boolean;
  onAdd: (label: string, onError: (message: string) => void) => Promise<boolean>;
  onRemove: (id: string, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const categories = dutySupportCategories(club);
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
    {categories.length ? <ul className="duty-support-categories" aria-label="Các loại ca hỗ trợ">
      {categories.map(category => <li key={category.id}>
        <span>{category.label}</span>
        <Button variant="secondary" disabled={busy} aria-label={`Xóa loại ${category.label}`} onClick={() => {
          setError("");
          void onRemove(category.id, setError);
        }}><Trash2 size={15} aria-hidden="true" /></Button>
      </li>)}
    </ul> : <p className="hint">Chưa có loại ca hỗ trợ.</p>}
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
  const categories = dutySupportCategories(club);
  const historic = dutySupportCategories(club, true).filter(category =>
    club.archivedDutySupportCategoryIds?.includes(category.id) && shift.support?.counts[category.id]);
  return <Dialog title="Số ca hỗ trợ" description={`${dateLabel(shift.date, true)} · ${dutyShiftLabel(shift)}`}
    onClose={onClose} busy={busy} focusDialog>
    <form onSubmit={async event => {
      event.preventDefault();
      setError("");
      const counts = Object.fromEntries(categories.map(({ id }) => [id, Number(draft[id] ?? 0)]));
      if (await onSave(counts, expectedVersion, setError)) onClose();
    }}>
      <div className="duty-support-counts">
        {categories.map(category => <Field key={category.id} label={category.label}>
          <input type="number" min={0} max={dutySupportCountLimit} step={1} inputMode="numeric" placeholder="0"
            disabled={busy} value={draft[category.id] ?? ""}
            onChange={event => {
              const value = event.target.value;
              setDraft(previous => ({ ...previous, [category.id]: value }));
            }} />
        </Field>)}
      </div>
      {historic.length > 0 && <p className="hint">Loại đã lưu trữ · {historic.map(category =>
        `${category.label} (${shift.support?.counts[category.id]} ca)`).join(", ")}</p>}
      {categories.length === 0 && <p className="hint">BĐH chưa mở loại ca hỗ trợ để nhập.</p>}
      {error && <p className="activity-panel-message" role="alert">{error}</p>}
      <div className="form-footer">
        <Button variant="secondary" disabled={busy} onClick={onClose}>Hủy</Button>
        <Button type="submit" disabled={busy || !categories.length}>Lưu số ca</Button>
      </div>
    </form>
  </Dialog>;
}

export function DutyDailyMessages({ club, week }: { club: Club; week: string }) {
  const day = today();
  const daysByWeek = new Map<string, Set<string>>([[week, new Set()]]);
  for (const schedule of club.schedules) for (const shift of schedule.shifts) {
    if (shift.date > day || shift.cancelled || !isShiftPublished(schedule, shift)) continue;
    const start = weekId(shift.date);
    const dates = daysByWeek.get(start) ?? new Set<string>();
    dates.add(shift.date);
    daysByWeek.set(start, dates);
  }
  const [showWeek, setShowWeek] = useState(week);
  const [selected, setSelected] = useState(() => {
    const last = [...(daysByWeek.get(week) ?? [])].sort().at(-1);
    return new Set(last ? [last] : []);
  });
  const [status, setStatus] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const displayWeek = daysByWeek.has(showWeek) ? showWeek : week;
  const dates = [...(daysByWeek.get(displayWeek) ?? [])].sort();
  const allSelected = dates.length > 0 && dates.every(date => selected.has(date));
  const messages = [...selected].sort().map(date => dutyDailyMessage(club, date)).filter(Boolean);
  const missing = selected.size - messages.length;
  const message = messages.join("\n\n");
  function setDays(values: readonly string[], include: boolean) {
    setStatus("");
    setSelected(previous => {
      const next = new Set(previous);
      for (const date of values) {
        if (include) next.add(date);
        else next.delete(date);
      }
      return next;
    });
  }
  return <section className="duty-daily-messages" aria-label="Tổng kết ngày">
    {daysByWeek.size > 1 && <Field label="Tuần tổng kết">
      <select value={displayWeek} onChange={event => setShowWeek(event.target.value)}>
        {[...daysByWeek.keys()].sort().reverse().map(start => <option key={start} value={start}>
          {dateLabel(start)} – {dateLabel(addDays(start, 6), true)}
        </option>)}
      </select>
    </Field>}
    {dates.length ? <fieldset className="duty-daily-days">
      <legend>Chọn ngày trực</legend>
      <div className="duty-daily-day-picker">
        {dates.map(date => <label key={date}>
          <input type="checkbox" checked={selected.has(date)} onChange={event => setDays([date], event.target.checked)} />
          {dateLabel(date, true)}
        </label>)}
      </div>
      {dates.length > 1 && <Button variant="secondary" onClick={() => setDays(dates, !allSelected)}>
        {allSelected ? "Bỏ chọn cả tuần" : "Chọn cả tuần"}
      </Button>}
    </fieldset> : <p className="hint">Chưa có ngày trực đã diễn ra trong tuần này.</p>}
    {message ? <Field label="Tin nhắn">
      <textarea ref={field} aria-label="Tin nhắn tổng kết" readOnly rows={Math.min(12, Math.max(4, messages.length * 3))} value={message} />
    </Field> : null}
    {missing > 0 && <p className="hint">Chưa nhập số ca hỗ trợ cho {missing} ngày đã chọn.</p>}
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
  </section>;
}
