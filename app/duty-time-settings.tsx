"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { addDays, dateLabel, shiftCapacity, today, type DutyStaffing, type Shift } from "../lib/club";
import { dutyRegistrationStart, dutyShiftLabel, dutySlots } from "../lib/duty-slots";
import { dutySplitTimes, parseDutySlotTimes, parseDutyTimes, type DutySlotTimes, type DutyTimes, type DutyWeekTimes } from "../lib/duty-times";
import { Button, Field } from "./ui";
import { TimeInput } from "./time-input";

type SaveTimes = (times: DutyTimes | null, expectedTimes: DutyTimes | null, onError: (message: string) => void) => Promise<boolean>;
type SaveStaffing = (shift: Shift, staffing: DutyStaffing, onError: (message: string) => void) => Promise<boolean>;
const fields = [
  { key: "amStart", label: "Bắt đầu kíp sáng" },
  { key: "amEnd", label: "Kết thúc kíp sáng" },
  { key: "pmStart", label: "Bắt đầu kíp chiều" },
  { key: "pmEnd", label: "Kết thúc kíp chiều" },
] as const;

const numberedFields = [
  { key: "amStart", label: "Bắt đầu kíp 1" },
  { key: "amFirstEnd", label: "Kết thúc kíp 1" },
  { key: "amSecondStart", label: "Bắt đầu kíp 2" },
  { key: "amEnd", label: "Kết thúc kíp 2" },
  { key: "pmStart", label: "Bắt đầu kíp 3" },
  { key: "pmFirstEnd", label: "Kết thúc kíp 3" },
  { key: "pmSecondStart", label: "Bắt đầu kíp 4" },
  { key: "pmEnd", label: "Kết thúc kíp 4" },
] as const;
const defaultHours = {
  amStart: dutySlots[0].startTime, amEnd: dutySlots[1].endTime,
  pmStart: dutySlots[2].startTime, pmEnd: dutySlots[3].endTime,
};

function SlotTimesForm({ shift, disabled, onSave }: {
  shift: Shift; disabled: boolean; onSave: (times: DutySlotTimes, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const times = parseDutySlotTimes(Object.fromEntries(new FormData(event.currentTarget)));
    if (!times) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }
    setError("");
    void onSave(times, setError);
  }
  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset" disabled={disabled}>
      <div className="duty-time-fields">
        <Field label="Giờ bắt đầu"><TimeInput name="startTime" defaultValue={shift.startTime ?? ""} required /></Field>
        <Field label="Giờ kết thúc"><TimeInput name="endTime" defaultValue={shift.endTime ?? ""} required /></Field>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls"><Button type="submit">Lưu giờ kíp</Button></div>
    </fieldset>
  </form>;
}

export function DutySlotTimeSettings({ shifts, focusShiftId, busy, editable, onSave }: {
  shifts: readonly Shift[]; focusShiftId?: string; busy: boolean; editable: boolean;
  onSave: (shift: Shift, times: DutySlotTimes, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [shiftId, setShiftId] = useState(focusShiftId);
  const options = shifts.filter(shift => shift.slot && !shift.cancelled)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 0) - (b.slot ?? 0));
  const shift = options.find(option => option.id === shiftId) ?? options[0];
  if (!shift) return <p role="status">Tuần này chưa có kíp trực để chỉnh giờ</p>;
  return <div className="duty-location-settings duty-time-settings">
    <Field label="Chọn kíp trực">
      <select value={shift.id} onChange={event => setShiftId(event.currentTarget.value)} disabled={busy}>
        {options.map(option => <option key={option.id} value={option.id}>{dateLabel(option.date, true)} · {dutyShiftLabel(option)}</option>)}
      </select>
    </Field>
    {!editable && <p className="duty-time-deadline">Đã hết hạn chỉnh giờ trực của tuần này</p>}
    <SlotTimesForm key={JSON.stringify([shift.id, shift.startTime, shift.endTime])} shift={shift} disabled={busy || !editable}
      onSave={(times, onError) => onSave(shift, times, onError)} />
  </div>;
}

function StaffingForm({ shift, busy, onSave }: { shift: Shift; busy: boolean; onSave: SaveStaffing }) {
  const [mode, setMode] = useState<DutyStaffing["mode"]>(shift.staffing?.mode ?? "signup");
  const [error, setError] = useState("");
  const assigned = shift.assignments.length;
  const min = Math.max(1, assigned);
  const currentCapacity = shiftCapacity(shift);
  const available = currentCapacity - assigned;
  const staffingStatus = shift.staffing?.mode === "auto" && available > 0
    ? `Đã có ${assigned} người · Còn ${available} chỗ trống` : `Đã có ${assigned}/${currentCapacity} người`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const capacity = Number(new FormData(event.currentTarget).get("capacity"));
    if (!Number.isInteger(capacity) || capacity < min || capacity > 50) {
      setError(`Nhập số người trực từ ${min} đến 50.`);
      return;
    }
    setError("");
    void onSave(shift, { capacity, mode }, setError);
  }

  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset" disabled={busy}>
      <div className="duty-time-fields duty-staffing-fields">
        <Field label="Số người trực"><input name="capacity" type="number" min={min} max={50} step={1} required
          defaultValue={Math.max(min, currentCapacity)} /></Field>
        <Field label="Cách phân công">
          <select value={mode} onChange={event => setMode(event.currentTarget.value === "auto" ? "auto" : "signup")}>
            <option value="signup">Mở cho thành viên đăng ký</option>
            <option value="auto">Hệ thống xếp lịch</option>
          </select>
        </Field>
      </div>
      <p className="hint" role="status">{staffingStatus}</p>
      <p className="hint">{mode === "signup" ? "Mở riêng kíp này đến khi kíp bắt đầu hoặc BĐH công bố lịch."
        : "Xếp các chỗ còn trống theo lịch rảnh và giữ người đã có trong kíp."}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls">
        <Button type="submit">{mode === "signup" ? "Lưu và mở đăng ký" : "Lưu và xếp kíp"}</Button>
      </div>
    </fieldset>
  </form>;
}

function DutyStaffingSettings({ options, focusShiftId, busy, onSave }: {
  options: readonly Shift[]; focusShiftId?: string; busy: boolean; onSave: SaveStaffing;
}) {
  const initial = options.find(shift => shift.id === focusShiftId) ?? options[0];
  const [date, setDate] = useState(initial?.date ?? "");
  const [shiftId, setShiftId] = useState<string | undefined>(initial?.id);
  const days = [...new Set(options.map(shift => shift.date))];
  const selectedDate = days.includes(date) ? date : days[0];
  const shifts = options.filter(shift => shift.date === selectedDate);
  const selected = shifts.find(shift => shift.id === shiftId) ?? shifts[0];
  if (!selected) return <p className="dialog-copy">Chỉ chỉnh số người cho kíp trực trong bản nháp và chưa bắt đầu.</p>;

  return <div className="duty-location-scope duty-time-settings">
    <div className="duty-time-fields duty-staffing-fields">
      <Field label="Chọn ngày">
        <select value={selectedDate} disabled={busy} onChange={event => {
          setDate(event.currentTarget.value);
          setShiftId(undefined);
        }}>
          {days.map(day => <option key={day} value={day}>{dateLabel(day, true)}</option>)}
        </select>
      </Field>
      <Field label="Chọn kíp">
        <select value={selected.id} disabled={busy} onChange={event => setShiftId(event.currentTarget.value)}>
          {shifts.map(shift => <option key={shift.id} value={shift.id}>
            {dutyShiftLabel(shift)}{shift.startTime && shift.endTime ? ` · ${shift.startTime}–${shift.endTime}` : ""}
          </option>)}
        </select>
      </Field>
    </div>
    <StaffingForm key={JSON.stringify([selected.id, selected.staffing])} shift={selected} busy={busy} onSave={onSave} />
  </div>;
}

export function DutyTimeOptions({ options, focusShiftId, busy, onSaveStaffing, children }: {
  options: readonly Shift[]; focusShiftId?: string; busy: boolean; onSaveStaffing: SaveStaffing; children: ReactNode;
}) {
  const [staffing, setStaffing] = useState(false);
  return <>
    <div className="duty-time-modes" role="group" aria-label="Cài đặt kíp trực">
      <Button variant={staffing ? "secondary" : "primary"} disabled={busy} aria-pressed={!staffing} onClick={() => setStaffing(false)}>Giờ trực</Button>
      <Button variant={staffing ? "primary" : "secondary"} disabled={busy} aria-pressed={staffing} onClick={() => setStaffing(true)}>Số người theo kíp</Button>
    </div>
    {staffing ? <DutyStaffingSettings options={options} focusShiftId={focusShiftId} busy={busy} onSave={onSaveStaffing} /> : children}
  </>;
}

function priorTimes(shifts: readonly Shift[], date: string, fallback?: DutyTimes): Partial<DutyTimes> {
  const day = shifts.filter(shift => shift.date === date).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  const am = day.filter(shift => shift.period === "am");
  const pm = day.filter(shift => shift.period === "pm");
  return {
    amStart: am[0]?.startTime ?? fallback?.amStart,
    amEnd: am.at(-1)?.endTime ?? fallback?.amEnd,
    pmStart: pm[0]?.startTime ?? fallback?.pmStart,
    pmEnd: pm.at(-1)?.endTime ?? fallback?.pmEnd,
    amFirstEnd: day.find(shift => shift.slot === 1)?.endTime,
    amSecondStart: day.find(shift => shift.slot === 2)?.startTime,
    pmFirstEnd: day.find(shift => shift.slot === 3)?.endTime,
    pmSecondStart: day.find(shift => shift.slot === 4)?.startTime,
  };
}

function TimesForm({ value, initial, label, button, reset, disabled, numbered, onSave }: {
  value?: DutyTimes; initial: Partial<DutyTimes>; label: string; button: string; reset: string; disabled: boolean; numbered: boolean; onSave: SaveTimes;
}) {
  const [error, setError] = useState("");
  const displayed = numbered ? { ...initial, ...dutySplitTimes(initial) } : initial;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const times = parseDutyTimes(Object.fromEntries(new FormData(event.currentTarget)));
    if (!times) {
      setError("Nhập đủ giờ theo thứ tự. Các kíp không được trùng giờ.");
      return;
    }
    setError("");
    void onSave(times, value ?? null, setError);
  }
  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset" disabled={disabled}>
      <legend>{label}</legend>
      <div className="duty-time-fields">
        {(numbered ? numberedFields : fields).map(field => <Field key={field.key} label={field.label}>
          <TimeInput name={field.key} defaultValue={displayed[field.key] ?? ""} required />
        </Field>)}
      </div>
      <div className="duty-time-controls">
        <Button type="submit" variant="secondary">{button}</Button>
        {value && <Button variant="secondary" onClick={() => {
          setError("");
          void onSave(null, value, setError);
        }}>{reset}</Button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </fieldset>
  </form>;
}

export default function DutyTimeSettings({ week, value, inherited, shifts, fallback, busy, editable, onSaveWeek, onSaveDay }: {
  week: string; value?: DutyWeekTimes; shifts: readonly Shift[]; fallback?: DutyTimes; busy: boolean; editable: boolean;
  inherited?: { week: string; times: DutyTimes };
  onSaveWeek: SaveTimes;
  onSaveDay: (date: string, ...args: Parameters<SaveTimes>) => Promise<boolean>;
}) {
  const dates = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const [date, setDate] = useState(() => {
    const current = today();
    return dates.includes(current) ? current : week;
  });
  const weekly = value?.default;
  const daily = value?.days?.[date];
  const inheritedHours = weekly ?? inherited?.times;
  const withoutDayOverride = shifts.find(shift => !value?.days?.[shift.date])?.date ?? "";
  const numbered = week >= dutyRegistrationStart || shifts.some(shift => shift.slot);
  const initialFallback = fallback ?? (numbered ? defaultHours : undefined);
  const weekInitial = inheritedHours ?? priorTimes(shifts, withoutDayOverride, initialFallback);
  const dayInitial = daily ?? inheritedHours ?? priorTimes(shifts, date, initialFallback);
  const disabled = busy || !editable;
  return <div className="duty-location-settings duty-time-settings">
    <p>Lưu giờ chung một lần để áp dụng từ tuần này đến khi bạn đổi. Giờ riêng chỉ áp dụng cho ngày đã chọn. Tất cả theo giờ Việt Nam.</p>
    {inherited && <p className="hint">Đang dùng giờ chung từ tuần {dateLabel(inherited.week, true)}</p>}
    {!editable && <p className="duty-time-deadline">Đã hết hạn chỉnh giờ trực của tuần này</p>}
    <div className="duty-location-settings-grid">
      <div className="duty-location-scope">
        <TimesForm key={JSON.stringify([weekly, weekInitial])} value={weekly} initial={weekInitial}
          label="Giờ chung của tuần" button="Lưu giờ tuần" reset="Bỏ giờ chung"
          disabled={disabled} numbered={numbered} onSave={onSaveWeek} />
      </div>
      <div className="duty-location-scope">
        <Field label="Chọn ngày chỉnh giờ trực">
          <select value={date} onChange={event => setDate(event.currentTarget.value)} disabled={busy}>
            {dates.map(day => <option key={day} value={day}>{dateLabel(day, true)}</option>)}
          </select>
        </Field>
        <TimesForm key={JSON.stringify([date, daily, dayInitial])} value={daily} initial={dayInitial}
          label="Giờ riêng của ngày" button="Lưu giờ ngày" reset="Dùng giờ chung"
          disabled={disabled} numbered={numbered} onSave={(times, expected, onError) => onSaveDay(date, times, expected, onError)} />
      </div>
    </div>
  </div>;
}
