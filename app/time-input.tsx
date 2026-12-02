"use client";

import { useId, useState, type ComponentPropsWithoutRef } from "react";

const clockPattern = "(?:[01][0-9]|2[0-3]):[0-5][0-9]";
const clock = new RegExp(`^${clockPattern}$`);

type TimeInputProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "inputMode" | "pattern" | "maxLength" | "min" | "max" | "step"> & {
  min?: string;
};

export function TimeInput({ min, onChange, ...props }: TimeInputProps) {
  const validateMinimum = (input: HTMLInputElement) => {
    const beforeMinimum = min && clock.test(min) && clock.test(input.value) && input.value < min;
    input.setCustomValidity(beforeMinimum ? `Chọn giờ từ ${min}` : "");
  };

  return <input
    placeholder="HH:mm"
    title="Nhập giờ theo dạng 24h, ví dụ 18:30"
    {...props}
    ref={input => { if (input) validateMinimum(input); }}
    type="text"
    inputMode="numeric"
    pattern={clockPattern}
    maxLength={5}
    onChange={event => {
      const input = event.currentTarget;
      const deleting = (event.nativeEvent as InputEvent).inputType?.startsWith("delete");
      if (!deleting && /^[0-9]{4}$/.test(input.value)) {
        input.value = input.value.slice(0, 2) + ":" + input.value.slice(2);
      } else if (/^[0-9]:[0-9]{2}$/.test(input.value)) {
        input.value = "0" + input.value;
      }
      validateMinimum(input);
      onChange?.(event);
    }}
  />;
}

export function DateTimeInput({ label, name, hint, defaultValue = "" }: {
  label: string;
  name: string;
  hint: string;
  defaultValue?: string;
}) {
  const id = useId();
  const [date, setDate] = useState(() => defaultValue.split("T")[0] ?? "");
  const [time, setTime] = useState(() => defaultValue.split("T")[1] ?? "");

  return <div className="field date-time-input" role="group" aria-labelledby={id}>
    <span id={id}>{label}</span>
    <div className="date-time-parts">
      <input type="date" aria-label={`${label} · Ngày`} value={date} required={!!time}
        onChange={event => {
          setDate(event.currentTarget.value);
          if (!event.currentTarget.value) setTime("");
        }} />
      <TimeInput aria-label={`${label} · Giờ`} value={time} required={!!date}
        onChange={event => setTime(event.currentTarget.value)} />
    </div>
    <input type="hidden" name={name} value={date && time ? `${date}T${time}` : ""} />
    <small>{hint}</small>
  </div>;
}
