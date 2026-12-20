"use client";

import { useState, type FormEvent } from "react";
import { addDays, canAssignDutyMember, dateLabel, isDutyDateBlocked, isDutyWeekBlocked, isUpcomingShift, shiftCapacity, today, type Club, type Member } from "../lib/club";
import { canRegisterForDuty, type DutySignupChoice } from "../lib/duty-registration";
import { dutySignupOverrideFor } from "../lib/duty-scheduling";
import { dutyShiftLabel } from "../lib/duty-slots";
import { Badge, Button, Dialog, Field } from "./ui";

const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" });
const dayLabel = (date: string) => `${weekday.format(new Date(`${date}T12:00:00Z`))} · ${dateLabel(date)}`;
export type DutySignupFocus = DutySignupChoice & { date: string };

export function DutySignupSettings({ club, week, now, published, busy, onSave }: {
  club: Club; week: string; now: Date; published: boolean; busy: boolean;
  onSave: (date: string | undefined, mode: string, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const dates = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const mode = (date ? club.dutySignupDayOverrides?.[date] : club.dutySignupOverrides?.[week]) ?? "auto";
  const canOpen = !published && (date ? today(now) <= date && !isDutyDateBlocked(club, date)
    : today(now) <= addDays(week, 6) && !isDutyWeekBlocked(club, week));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("mode");
    if (busy || typeof value !== "string") return;
    setError("");
    void onSave(date || undefined, value, setError);
  }

  return <form className="duty-location-scope" onSubmit={submit}>
    <Field label="Phạm vi đăng ký" hint={date ? undefined : "Lưu cho cả tuần sẽ áp dụng lại cho tất cả các ngày."}>
      <select value={date} disabled={busy} onChange={event => {
        setDate(event.currentTarget.value);
        setError("");
      }}>
        <option value="">Cả tuần</option>
        {dates.map(day => <option key={day} value={day}>{dayLabel(day)}</option>)}
      </select>
    </Field>
    <Field label="Trạng thái đăng ký" hint={published ? "Hủy công bố tuần nếu cần mở lại đăng ký." : undefined}>
      <select key={`${date}:${mode}`} name="mode" defaultValue={mode} disabled={busy}>
        <option value="auto">{date ? "Theo trạng thái của tuần" : "Theo thời hạn mặc định"}</option>
        <option value="open" disabled={!canOpen}>Mở đăng ký</option>
        <option value="closed">Đóng đăng ký</option>
      </select>
    </Field>
    {error && <p className="form-error" role="alert">{error}</p>}
    <Button disabled={busy} type="submit">Lưu đăng ký {date ? "ngày" : "tuần"}</Button>
  </form>;
}

export default function DutySignup({ club, member, week, title, description, now, busy, readOnly, initialChoice, onClose, onBook }: {
  club: Club;
  member: Member;
  week: string;
  title: string;
  description: string;
  now: Date;
  busy: boolean;
  readOnly: boolean;
  initialChoice?: DutySignupFocus;
  onClose: () => void;
  onBook: (choices: DutySignupChoice[], onError: (message: string) => void) => Promise<boolean>;
}) {
  const [day, setDay] = useState(initialChoice?.date ?? "");
  const [selections, setSelections] = useState<Record<string, boolean>>(() => initialChoice ? { [initialChoice.shiftId]: initialChoice.book } : {});
  const [status, setStatus] = useState<{ text: string; error?: true }>();
  const end = addDays(week, 6);
  const entries = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= week && shift.date <= end).map(shift => ({ schedule, shift })));
  const days = [...new Set(entries.map(({ shift }) => shift.date))].sort();
  const visibleDay = days.includes(day) ? day : "";
  const choices = entries.sort((a, b) => a.shift.date.localeCompare(b.shift.date) ||
      (a.shift.startTime ?? "").localeCompare(b.shift.startTime ?? "") || a.shift.id.localeCompare(b.shift.id))
    .map(({ schedule, shift }) => {
      const own = shift.assignments.find(assignment => assignment.memberId === member.id);
      const booked = own?.selfRegistered === true && own.result === "unverified";
      const remaining = shiftCapacity(shift) - shift.assignments.length;
      const full = remaining <= 0;
      const open = !readOnly && canRegisterForDuty(club, schedule, shift, now);
      const canChoose = open && (booked || (!own && !full));
      const issue = canChoose && !booked && !canAssignDutyMember(member, shift.date) ? "Bạn chưa thể đăng ký trực vào ngày này" : undefined;
      const pending = !shift.cancelled && Object.hasOwn(selections, shift.id) && selections[shift.id] !== booked;
      return { shift, booked, pending, available: canChoose && !issue, issue,
        status: shift.cancelled ? "Đã hủy" : booked ? "Bạn đã đăng ký" : own ? "Bạn được phân"
          : full ? "Đã đủ người" : !isUpcomingShift(shift, now) ? "Đã bắt đầu" : open ? `Còn ${remaining} chỗ`
          : shift.staffing?.mode === "auto" ? "Hệ thống xếp lịch" : "Chưa phân công" };
    });
  const selected = choices.filter(choice => choice.pending)
    .map(({ shift }) => ({ shiftId: shift.id, book: selections[shift.id] }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.length || busy) return;
    setStatus(undefined);
    if (await onBook(selected, text => setStatus({ text, error: true }))) {
      setSelections({});
      setStatus({ text: `Đã cập nhật đăng ký cho ${selected.length} kíp trực.` });
    }
  }

  return <Dialog title={title} description={description} onClose={onClose} busy={busy} portal className="duty-signup-dialog">
    {days.length ? <form onSubmit={submit}>
      {days.length > 1 && <Field label="Ngày trực">
        <select value={visibleDay} disabled={busy} onChange={event => {
          setDay(event.currentTarget.value);
        }}>
          <option value="">Tất cả các ngày</option>
          {days.map(date => <option key={date} value={date}>{dayLabel(date)}</option>)}
        </select>
      </Field>}
      <div className="duty-signup-choices" role="region" aria-label="Các kíp trực trong tuần" tabIndex={0}>
        {days.filter(date => !visibleDay || date === visibleDay).map(date => <fieldset key={date} className="duty-signup-slots">
          <legend>{dayLabel(date)}{dutySignupOverrideFor(club, date) === "closed" && " · Đóng đăng ký"}</legend>
          {choices.filter(choice => choice.shift.date === date).map(({ shift, available, booked, pending, issue, status: slotStatus }) => <label key={shift.id}
            className="duty-signup-slot" data-selected={(pending ? selections[shift.id] : booked) || undefined}>
            {!readOnly && <input type="checkbox" name="duty-slot" value={shift.id} disabled={busy || (!available && !pending)}
              checked={pending ? selections[shift.id] : booked} onChange={event => {
                const checked = available ? event.currentTarget.checked : booked;
                setSelections(current => ({ ...current, [shift.id]: checked }));
                setStatus(undefined);
              }} />}
            <span className="duty-signup-slot-time">
              <strong>{dutyShiftLabel(shift)}</strong>
              {shift.startTime && <span>{[shift.startTime, shift.endTime].filter(Boolean).join("–")}</span>}
              {shift.staffing && <small>{shift.assignments.length}/{shiftCapacity(shift)} người</small>}
              {issue && <small>{issue}</small>}
            </span>
            <Badge status={booked ? "attending" : available ? "pending" : "neutral"}>{slotStatus}</Badge>
          </label>)}
        </fieldset>)}
      </div>
      {status && <p role={status.error ? "alert" : "status"} className={status.error ? "form-error" : "duty-signup-confirmation"}>{status.text}</p>}
      {!readOnly && <div className="form-footer">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Đóng</Button>
        <Button type="submit" disabled={busy || !selected.length}>Lưu đăng ký{selected.length ? ` · ${selected.length} kíp` : ""}</Button>
      </div>}
    </form> : <p className="dialog-copy">Chưa có kíp trực nào trong tuần này</p>}
  </Dialog>;
}
