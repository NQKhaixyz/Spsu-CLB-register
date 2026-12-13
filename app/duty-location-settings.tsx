"use client";

import { useState, type FormEvent } from "react";
import { addDays, dateLabel, dutyLocationLimit, today, type DutyWeekLocation } from "../lib/club";
import { Button, Field } from "./ui";

type SaveLocation = (location: string, expectedLocation: string, onError: (message: string) => void) => Promise<boolean>;

const days = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];

function LocationForm({ value, initial = value, label, placeholder, button, busy, onSave }: {
  value: string; initial?: string; label: string; placeholder: string; button: string; busy: boolean; onSave: SaveLocation;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const location = new FormData(event.currentTarget).get("location");
    if (typeof location !== "string" || busy) return;
    setError("");
    void onSave(location, value, setError);
  }
  return <form className="duty-location-scope-form" onSubmit={submit}>
    <Field label={label}>
      <input name="location" defaultValue={initial} maxLength={dutyLocationLimit} placeholder={placeholder} disabled={busy} />
    </Field>
    <Button type="submit" variant="secondary" disabled={busy}>{button}</Button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}

export default function DutyLocationSettings({ week, value, inherited, busy, onSaveWeek, onSaveDay }: {
  week: string;
  value?: DutyWeekLocation;
  inherited?: { week: string; location: string };
  busy: boolean;
  onSaveWeek: SaveLocation;
  onSaveDay: (date: string, ...args: Parameters<SaveLocation>) => Promise<boolean>;
}) {
  const dates = days.map((label, index) => ({ label, date: addDays(week, index) }));
  const [date, setDate] = useState(() => {
    const current = today();
    return dates.some(day => day.date === current) ? current : week;
  });
  const weekLocation = value?.default ?? "";
  const effectiveLocation = weekLocation || inherited?.location || "";
  const dayLocation = value?.days?.[date] ?? "";
  return <div className="duty-location-settings">
    <p>Lưu địa điểm chung một lần để áp dụng từ tuần này đến khi bạn đổi. Địa điểm riêng chỉ áp dụng cho ngày hoặc kíp đã chọn.</p>
    {inherited && <p className="hint">Đang dùng địa điểm chung từ tuần {dateLabel(inherited.week, true)}</p>}
    <div className="duty-location-settings-grid">
      <div className="duty-location-scope">
        <LocationForm key={JSON.stringify([weekLocation, effectiveLocation])} value={weekLocation} initial={effectiveLocation} label="Địa điểm chung của tuần"
          placeholder="Nhập địa điểm cho cả tuần" button="Lưu địa điểm tuần" busy={busy} onSave={onSaveWeek} />
      </div>
      <div className="duty-location-scope">
        <Field label="Chọn ngày chỉnh địa điểm">
          <select value={date} onChange={event => setDate(event.currentTarget.value)} disabled={busy}>
            {dates.map(day => <option key={day.date} value={day.date}>{day.label} · {dateLabel(day.date, true)}</option>)}
          </select>
        </Field>
        <LocationForm key={date + ":" + dayLocation} value={dayLocation} label="Địa điểm riêng của ngày"
          placeholder={effectiveLocation || "Theo địa điểm tuần"} button="Lưu địa điểm ngày" busy={busy}
          onSave={(location, expected, onError) => onSaveDay(date, location, expected, onError)} />
        <p className="hint">Bỏ trống để dùng địa điểm tuần</p>
      </div>
    </div>
  </div>;
}
