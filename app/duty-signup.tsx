"use client";

import { useState, type FormEvent } from "react";
import { addDays, canAssignDutyMember, dateLabel, isUpcomingShift, shiftCapacity, type Club, type Member } from "../lib/club";
import { canRegisterForDuty, type DutySignupChoice } from "../lib/duty-registration";
import { dutyShiftLabel } from "../lib/duty-slots";
import { Badge, Button, Dialog, Field } from "./ui";

const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" });

export default function DutySignup({ club, member, week, title, description, now, busy, readOnly, onClose, onBook }: {
  club: Club;
  member: Member;
  week: string;
  title: string;
  description: string;
  now: Date;
  busy: boolean;
  readOnly: boolean;
  onClose: () => void;
  onBook: (choices: DutySignupChoice[], onError: (message: string) => void) => Promise<boolean>;
}) {
  const [day, setDay] = useState<string>();
  const [selections, setSelections] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<{ text: string; error?: true }>();
  const end = addDays(week, 6);
  const entries = club.schedules.flatMap(schedule => schedule.shifts
    .filter(shift => shift.date >= week && shift.date <= end).map(shift => ({ schedule, shift })));
  const days = [...new Set(entries.map(({ shift }) => shift.date))].sort();
  const firstUpcomingDay = !readOnly && days.find(date => entries.some(({ shift }) =>
    shift.date === date && !shift.cancelled && isUpcomingShift(shift, now)));
  const visibleDay = day && days.includes(day) ? day : firstUpcomingDay || days[0];
  const choices = entries.filter(({ shift }) => shift.date === visibleDay)
    .sort((a, b) => a.shift.startTime?.localeCompare(b.shift.startTime ?? "") || a.shift.id.localeCompare(b.shift.id))
    .map(({ schedule, shift }) => {
      const own = shift.assignments.find(assignment => assignment.memberId === member.id);
      const booked = own?.selfRegistered === true && own.result === "unverified";
      const full = shift.assignments.length >= shiftCapacity(shift);
      const open = !readOnly && canRegisterForDuty(club, schedule, shift, now);
      const canChoose = open && (booked || (!own && !full));
      const issue = canChoose && !booked && !canAssignDutyMember(member, shift.date) ? "Bạn chưa thể đăng ký trực vào ngày này" : undefined;
      return { shift, booked, available: canChoose && !issue, issue,
        status: shift.cancelled ? "Đã hủy" : booked ? "Bạn đã đăng ký" : own ? "Bạn được phân"
          : full ? "Đã có người" : !isUpcomingShift(shift, now) ? "Đã bắt đầu" : open ? "Còn trống" : "Chưa phân công" };
    });
  const selected = choices.filter(choice => Object.hasOwn(selections, choice.shift.id) && selections[choice.shift.id] !== choice.booked)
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
      <Field label="Ngày trực">
        <select value={visibleDay} disabled={busy} onChange={event => {
          setDay(event.currentTarget.value);
          setSelections({});
          setStatus(undefined);
        }}>
          {days.map(date => <option key={date} value={date}>{weekday.format(new Date(`${date}T12:00:00Z`))} · {dateLabel(date)}</option>)}
        </select>
      </Field>
      <fieldset className="duty-signup-slots">
        <legend>{readOnly ? "Các kíp trực" : "Chọn kíp trực"}</legend>
        {choices.map(({ shift, available, booked, issue, status: slotStatus }) => <label key={shift.id}
          className="duty-signup-slot" data-selected={(selections[shift.id] ?? booked) || undefined}>
          {!readOnly && <input type="checkbox" name="duty-slot" value={shift.id} disabled={busy || !available}
            checked={selections[shift.id] ?? booked} onChange={event => {
              const checked = event.currentTarget.checked;
              setSelections(current => ({ ...current, [shift.id]: checked }));
              setStatus(undefined);
            }} />}
          <span className="duty-signup-slot-time">
            <strong>{dutyShiftLabel(shift)}</strong>
            {shift.startTime && <span>{[shift.startTime, shift.endTime].filter(Boolean).join("–")}</span>}
            {issue && <small>{issue}</small>}
          </span>
          <Badge status={booked ? "attending" : available ? "pending" : "neutral"}>{slotStatus}</Badge>
        </label>)}
      </fieldset>
      {status && <p role={status.error ? "alert" : "status"} className={status.error ? "form-error" : "duty-signup-confirmation"}>{status.text}</p>}
      {!readOnly && <div className="form-footer">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Đóng</Button>
        <Button type="submit" disabled={busy || !selected.length}>Lưu đăng ký{selected.length ? ` · ${selected.length} kíp` : ""}</Button>
      </div>}
    </form> : <p className="dialog-copy">Chưa có kíp trực nào trong tuần này</p>}
  </Dialog>;
}
