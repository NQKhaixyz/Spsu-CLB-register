"use client";

import { useState, type FormEvent } from "react";
import { addDays, dateLabel, today, type Shift } from "../lib/club";
import { dutyRegistrationStart, dutyShiftLabel, dutySlots } from "../lib/duty-slots";
import { dutySplitTimes, parseDutySlotTimes, parseDutyTimes, type DutySlotTimes, type DutyTimes, type DutyWeekTimes } from "../lib/duty-times";
import { Button, Field } from "./ui";
import { TimeInput } from "./time-input";

type SaveTimes = (times: DutyTimes | null, expectedTimes: DutyTimes | null, onError: (message: string) => void) => Promise<boolean>;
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
    <p>Giờ chung áp dụng cho tuần này và các tuần sau cho đến khi lưu giờ mới. Giờ riêng chỉ áp dụng cho ngày đã chọn. Tất cả theo giờ Việt Nam.</p>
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
