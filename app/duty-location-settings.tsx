"use client";

import { MapPin } from "lucide-react";
import { useState, type FormEvent } from "react";
import { addDays, dateLabel, dutyLocationLimit, today, type DutyWeekLocation } from "../lib/club";
import { Button, Field } from "./ui";

type SaveLocation = (location: string, expectedLocation: string, onError: (message: string) => void) => Promise<boolean>;

const days = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];

function LocationForm({ value, label, placeholder, button, busy, onSave }: {
  value: string; label: string; placeholder: string; button: string; busy: boolean; onSave: SaveLocation;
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
      <input name="location" defaultValue={value} maxLength={dutyLocationLimit} placeholder={placeholder} disabled={busy} />
    </Field>
    <Button type="submit" variant="secondary" disabled={busy}>{button}</Button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}

export default function DutyLocationSettings({ week, value, busy, onSaveWeek, onSaveDay }: {
  week: string;
  value?: DutyWeekLocation;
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
  const dayLocation = value?.days?.[date] ?? "";
  return <section className="panel activity-panel duty-location-settings" aria-label="Địa điểm trực">
    <h2><MapPin size={19} aria-hidden="true" /> Địa điểm trực</h2>
    <p>Địa điểm chung áp dụng cho các ca trong tuần. Nếu một ngày hoặc một ca có địa điểm riêng, lịch sẽ hiện địa điểm đó.</p>
    <div className="duty-location-settings-grid">
      <div className="duty-location-scope">
        <LocationForm key={weekLocation} value={weekLocation} label="Địa điểm chung của tuần"
          placeholder="Nhập địa điểm cho cả tuần" button="Lưu địa điểm tuần" busy={busy} onSave={onSaveWeek} />
      </div>
      <div className="duty-location-scope">
        <Field label="Chọn ngày chỉnh địa điểm">
          <select value={date} onChange={event => setDate(event.currentTarget.value)} disabled={busy}>
            {dates.map(day => <option key={day.date} value={day.date}>{day.label} · {dateLabel(day.date, true)}</option>)}
          </select>
        </Field>
        <LocationForm key={date + ":" + dayLocation} value={dayLocation} label="Địa điểm riêng của ngày"
          placeholder={weekLocation || "Theo địa điểm tuần"} button="Lưu địa điểm ngày" busy={busy}
          onSave={(location, expected, onError) => onSaveDay(date, location, expected, onError)} />
        <p className="hint">Bỏ trống để dùng địa điểm tuần</p>
      </div>
    </div>
  </section>;
}
