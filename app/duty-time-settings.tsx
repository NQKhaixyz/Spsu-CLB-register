"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { addDays, dateLabel, shiftCapacity, today, type Club, type DutyStaffing, type Shift } from "../lib/club";
import { dutyRegistrationStart, dutyShiftLabel, dutySlots } from "../lib/duty-slots";
import { dutySplitTimes, parseDutySlotTimes, parseDutyTimes, type DutySlotTimes, type DutyTimes, type DutyWeekTimes } from "../lib/duty-times";
import { Button, Field } from "./ui";
import { TimeInput } from "./time-input";

type SaveTimes = (times: DutyTimes | null, expectedTimes: DutyTimes | null, onError: (message: string) => void) => Promise<boolean>;
type SaveStaffing = (shifts: readonly Shift[], staffing: DutyStaffing, onError: (message: string) => void) => Promise<boolean>;
type SlotTimeChange = { shift: Shift; times: DutySlotTimes };
type SaveSlotTimes = (changes: SlotTimeChange[], onError: (message: string) => void) => Promise<boolean>;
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

function DutyChoices({ label, options, selected, disabled, onChange }: {
  label: string; options: readonly { id: string; label: string }[]; selected: readonly string[];
  disabled: boolean; onChange: (ids: string[]) => void;
}) {
  return <fieldset className="duty-time-fieldset" disabled={disabled}>
    <legend>{label}</legend>
    <div className="duty-setting-choices">
      {options.map(option => <label key={option.id} className="duty-setting-choice" data-selected={selected.includes(option.id) || undefined}>
        <input type="checkbox" checked={selected.includes(option.id)} onChange={event => {
          onChange(event.currentTarget.checked ? [...selected, option.id] : selected.filter(id => id !== option.id));
        }} />
        <span>{option.label}</span>
      </label>)}
    </div>
  </fieldset>;
}

function DutyDateChoices({ dates, selected, disabled, onChange }: {
  dates: readonly string[]; selected: readonly string[]; disabled: boolean; onChange: (ids: string[]) => void;
}) {
  return <DutyChoices label="Chọn ngày" options={dates.map(date => ({ id: date, label: dateLabel(date, true) }))}
    selected={selected} disabled={disabled} onChange={onChange} />;
}

function DutyShiftChoices({ options, focusShiftId, disabled, children }: {
  options: readonly Shift[]; focusShiftId?: string; disabled: boolean; children: (shifts: Shift[]) => ReactNode;
}) {
  const initial = options.find(shift => shift.id === focusShiftId) ?? options[0];
  const [dates, setDates] = useState(() => initial ? [initial.date] : []);
  const [shiftIds, setShiftIds] = useState(() => initial ? [initial.id] : []);
  const days = [...new Set(options.map(shift => shift.date))];
  const visibleDays = days.filter(date => dates.includes(date));
  const selected = options.filter(shift => visibleDays.includes(shift.date) && shiftIds.includes(shift.id));

  return <div className="duty-settings-stack">
    <DutyDateChoices dates={days} selected={dates} disabled={disabled} onChange={setDates} />
    {visibleDays.map(date => {
      const shifts = options.filter(shift => shift.date === date);
      const ids = new Set(shifts.map(shift => shift.id));
      return <DutyChoices key={date} label={`Chọn kíp ngày ${dateLabel(date, true)}`}
        options={shifts.map(shift => ({ id: shift.id, label: dutyShiftLabel(shift) }))}
        selected={shiftIds.filter(id => ids.has(id))} disabled={disabled}
        onChange={next => setShiftIds([...shiftIds.filter(id => !ids.has(id)), ...next])} />;
    })}
    {selected.length ? children(selected) : <p className="hint">Chọn ít nhất một kíp</p>}
  </div>;
}

function SlotTimesForm({ shifts, disabled, onSave }: { shifts: readonly Shift[]; disabled: boolean; onSave: SaveSlotTimes }) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = new FormData(event.currentTarget);
    const changes: SlotTimeChange[] = [];
    for (const shift of shifts) {
      const times = parseDutySlotTimes({ startTime: form.get(`${shift.id}-start`), endTime: form.get(`${shift.id}-end`) });
      if (!times) {
        setError(`${dutyShiftLabel(shift)} ngày ${dateLabel(shift.date, true)} cần có giờ kết thúc sau giờ bắt đầu.`);
        return;
      }
      changes.push({ shift, times });
    }
    setError("");
    void onSave(changes, setError);
  }
  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset duty-settings-stack" disabled={disabled}>
      {shifts.map(shift => <fieldset className="duty-time-fieldset" key={JSON.stringify([shift.id, shift.startTime, shift.endTime])}>
        <legend>{dutyShiftLabel(shift)} · {dateLabel(shift.date, true)}</legend>
        <div className="duty-time-fields">
          <Field label="Giờ bắt đầu"><TimeInput name={`${shift.id}-start`} defaultValue={shift.startTime ?? ""} required /></Field>
          <Field label="Giờ kết thúc"><TimeInput name={`${shift.id}-end`} defaultValue={shift.endTime ?? ""} required /></Field>
        </div>
      </fieldset>)}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls"><Button type="submit">{shifts.length > 1 ? `Lưu giờ ${shifts.length} kíp` : "Lưu giờ kíp"}</Button></div>
    </fieldset>
  </form>;
}

export function DutySlotTimeSettings({ shifts, focusShiftId, busy, editable, onSave }: {
  shifts: readonly Shift[]; focusShiftId?: string; busy: boolean; editable: boolean; onSave: SaveSlotTimes;
}) {
  const options = shifts.filter(shift => !shift.cancelled)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 0) - (b.slot ?? 0) || a.period.localeCompare(b.period));
  if (!options.length) return <p role="status">Tuần này chưa có kíp trực để chỉnh giờ</p>;
  const disabled = busy || !editable;
  return <div className="duty-location-settings duty-time-settings">
    {!editable && <p className="duty-time-deadline">Đã hết hạn chỉnh giờ trực của tuần này</p>}
    <DutyShiftChoices options={options} focusShiftId={focusShiftId} disabled={busy}>
      {selected => <SlotTimesForm shifts={selected} disabled={disabled} onSave={onSave} />}
    </DutyShiftChoices>
  </div>;
}

function staffingStatus(shift: Shift) {
  const assigned = shift.assignments.length;
  const currentCapacity = shiftCapacity(shift);
  const available = currentCapacity - assigned;
  return shift.staffing?.mode === "auto" && available > 0
    ? `Đã có ${assigned} người · Còn ${available} chỗ trống` : `Đã có ${assigned}/${currentCapacity} người`;
}

function StaffingForm({ shifts, busy, onSave }: { shifts: Shift[]; busy: boolean; onSave: SaveStaffing }) {
  const modes = new Set(shifts.map(shift => shift.staffing?.mode ?? "signup"));
  const [mode, setMode] = useState<DutyStaffing["mode"] | "">(modes.size === 1 ? modes.values().next().value ?? "" : "");
  const [error, setError] = useState("");
  const min = Math.max(1, ...shifts.map(shift => shift.assignments.length));
  const capacities = new Set(shifts.map(shiftCapacity));
  const capacityValue = capacities.size === 1 ? Math.max(min, shiftCapacity(shifts[0])) : "";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !mode) return;
    const capacity = Number(new FormData(event.currentTarget).get("capacity"));
    if (!Number.isInteger(capacity) || capacity < min || capacity > 50) {
      setError(`Nhập số người trực từ ${min} đến 50.`);
      return;
    }
    setError("");
    void onSave(shifts, { capacity, mode }, setError);
  }

  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset" disabled={busy}>
      <div className="duty-time-fields duty-staffing-fields">
        <Field label="Số người trực"><input name="capacity" type="number" min={min} max={50} step={1} required
          defaultValue={capacityValue} /></Field>
        <Field label="Cách phân công">
          <select value={mode} required onChange={event => setMode(event.currentTarget.value as typeof mode)}>
            <option value="" disabled>Chọn cách phân công</option>
            <option value="signup">Mở cho thành viên đăng ký</option>
            <option value="auto">Hệ thống xếp lịch</option>
          </select>
        </Field>
      </div>
      <div role="status">
        {shifts.map(shift => <p className="hint" key={shift.id}>
          {shifts.length > 1 && `${dutyShiftLabel(shift)} · ${dateLabel(shift.date)} · `}{staffingStatus(shift)}
        </p>)}
      </div>
      {mode && <p className="hint">{mode === "signup" ? "Mở đăng ký các kíp đã chọn đến khi kíp bắt đầu hoặc BĐH công bố lịch."
        : "Xếp chỗ trống theo lịch rảnh và giữ người đã có trong kíp."}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls">
        <Button type="submit" disabled={!mode}>{mode === "signup" ? "Lưu và mở đăng ký" : mode === "auto" ? "Lưu và xếp kíp" : "Lưu"}
          {shifts.length > 1 && ` · ${shifts.length} kíp`}
        </Button>
      </div>
    </fieldset>
  </form>;
}

export function DutyStaffingSettings({ options, focusShiftId, busy, onSave }: {
  options: readonly Shift[]; focusShiftId?: string; busy: boolean; onSave: SaveStaffing;
}) {
  if (!options.length) return <p className="dialog-copy">Chỉ chỉnh số người cho kíp trực trong bản nháp và chưa bắt đầu.</p>;
  return <div className="duty-location-scope duty-time-settings">
    <DutyShiftChoices options={options} focusShiftId={focusShiftId} disabled={busy}>
      {shifts => <StaffingForm key={JSON.stringify(shifts.map(shift => [shift.id, shift.staffing]))} shifts={shifts} busy={busy} onSave={onSave} />}
    </DutyShiftChoices>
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

function TimesForm({ initial, label, button, reset, disabled, numbered, onSave }: {
  initial: Partial<DutyTimes>; label: string; button: string; reset?: string; disabled: boolean; numbered: boolean;
  onSave: (times: DutyTimes | null, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const times = parseDutyTimes(Object.fromEntries(new FormData(event.currentTarget)));
    if (!times) {
      setError("Nhập đủ giờ theo thứ tự. Các kíp không được trùng giờ.");
      return;
    }
    setError("");
    void onSave(times, setError);
  }
  return <form onSubmit={submit}>
    <fieldset className="duty-time-fieldset" disabled={disabled}>
      <legend>{label}</legend>
      <div className="duty-time-fields">
        {(numbered ? numberedFields : fields).map(field => <Field key={field.key} label={field.label}>
          <TimeInput name={field.key} defaultValue={initial[field.key] ?? ""} required />
        </Field>)}
      </div>
      <div className="duty-time-controls">
        <Button type="submit" variant="secondary">{button}</Button>
        {reset && <Button variant="secondary" onClick={() => {
          setError("");
          void onSave(null, setError);
        }}>{reset}</Button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </fieldset>
  </form>;
}

export default function DutyTimeSettings({ week, value, inherited, shifts, fallback, busy, editable, onSaveWeek }: {
  week: string; value?: DutyWeekTimes; shifts: readonly Shift[]; fallback?: DutyTimes; busy: boolean; editable: boolean;
  inherited?: { week: string; times: DutyTimes };
  onSaveWeek: SaveTimes;
}) {
  const weekly = value?.default;
  const inheritedHours = weekly ?? inherited?.times;
  const withoutDayOverride = shifts.find(shift => !value?.days?.[shift.date])?.date ?? "";
  const numbered = week >= dutyRegistrationStart || shifts.some(shift => shift.slot);
  const initialFallback = fallback ?? (numbered ? defaultHours : undefined);
  const displayTimes = (times: Partial<DutyTimes>) => numbered ? { ...times, ...dutySplitTimes(times) } : times;
  const weekInitial = displayTimes(inheritedHours ?? priorTimes(shifts, withoutDayOverride, initialFallback));
  const disabled = busy || !editable;
  return <div className="duty-location-settings duty-time-settings duty-settings-stack">
    <p>Giờ chung áp dụng từ tuần này đến lần chỉnh tiếp theo. Tất cả theo giờ Việt Nam.</p>
    {inherited && <p className="hint">Đang dùng giờ chung từ tuần {dateLabel(inherited.week, true)}</p>}
    {!editable && <p className="duty-time-deadline">Đã hết hạn chỉnh giờ trực của tuần này</p>}
    <div className="duty-location-scope">
      <TimesForm key={JSON.stringify([weekly, weekInitial])} initial={weekInitial}
        label="Giờ chung của tuần" button="Lưu giờ tuần" reset={weekly ? "Bỏ giờ chung" : undefined}
        disabled={disabled} numbered={numbered} onSave={(times, onError) => onSaveWeek(times, weekly ?? null, onError)} />
    </div>
  </div>;
}

export function DutyCheckInSettings({ minutes, busy, onSave }: {
  minutes: number; busy: boolean;
  onSave: (minutes: number, expectedMinutes: number, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const value = Number(new FormData(event.currentTarget).get("minutes"));
    if (!Number.isSafeInteger(value) || value < 0) {
      setError("Nhập số phút nguyên từ 0 trở lên.");
      return;
    }
    setError("");
    void onSave(value, minutes, setError);
  }
  return <form className="duty-location-scope duty-time-settings" onSubmit={submit}>
    <fieldset className="duty-time-fieldset duty-settings-stack" disabled={busy}>
      <Field label="Tính đi muộn sau bao nhiêu phút"
        hint="Tính từ giờ bắt đầu kíp và áp dụng cho các lần check-in mới.">
        <input name="minutes" type="number" min={0} step={1} defaultValue={minutes} required />
      </Field>
      <p className="hint">Thành viên vẫn gửi ảnh được sau mốc này. Hết hạn mà thiếu ảnh, hệ thống ghi nhận vắng.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls"><Button type="submit">Lưu mốc đi muộn</Button></div>
    </fieldset>
  </form>;
}

export function DutyCancellationSettings({ week, cancellations, busy, onSave }: {
  week: string; cancellations: Club["dutyCancellations"]; busy: boolean;
  onSave: (scope: "day" | "week", date: string, cancelled: boolean, onError: (message: string) => void) => Promise<boolean>;
}) {
  const dates = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const [scope, setScope] = useState<"day" | "week">("day");
  const [day, setDay] = useState(() => dates.includes(today()) ? today() : dates[0]);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const date = scope === "week" ? week : day;
  const cancelled = !!(scope === "week" ? cancellations?.weeks.includes(week) : cancellations?.dates.includes(day));
  const unit = scope === "week" ? "tuần" : "ngày";
  const label = scope === "week" ? `${dateLabel(week, true)} – ${dateLabel(dates[6], true)}` : dateLabel(day, true);
  function resetConfirmation() {
    setConfirming(false);
    setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!cancelled && !confirming) {
      setConfirming(true);
      return;
    }
    setError("");
    if (await onSave(scope, date, !cancelled, setError)) setConfirming(false);
  }
  return <form className="duty-location-scope duty-time-settings" onSubmit={submit}>
    <fieldset className="duty-time-fieldset duty-settings-stack" disabled={busy}>
      <div className="duty-time-fields duty-staffing-fields">
        <Field label="Phạm vi hủy">
          <select value={scope} onChange={event => {
            setScope(event.currentTarget.value as typeof scope);
            resetConfirmation();
          }}>
            <option value="day">Một ngày</option>
            <option value="week">Cả tuần</option>
          </select>
        </Field>
        {scope === "day" && <Field label="Ngày trực">
          <select value={day} onChange={event => {
            setDay(event.currentTarget.value);
            resetConfirmation();
          }}>
            {dates.map(date => <option value={date} key={date}>{dateLabel(date, true)}</option>)}
          </select>
        </Field>}
      </div>
      {cancelled && <p role="status">Đã hủy lịch trực {unit} {label}.</p>}
      {confirming && !cancelled && <p role="status">
        Hủy toàn bộ kíp trực {unit} {label} và đóng đăng ký? Điểm của các kíp này sẽ được bỏ khỏi bảng điểm đến khi khôi phục.
      </p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="duty-time-controls">
        {confirming && !cancelled && <Button variant="secondary" onClick={resetConfirmation}>Quay lại</Button>}
        <Button type="submit" variant={cancelled ? "secondary" : "danger"}>
          {cancelled ? `Khôi phục lịch ${unit}` : confirming ? `Xác nhận hủy ${unit}` : `Hủy toàn bộ ${unit}`}
        </Button>
      </div>
    </fieldset>
  </form>;
}
