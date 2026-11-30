"use client";
import { useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { interfaceThemePalette, interfaceThemes, parseInterfaceTheme, type InterfaceTheme } from "../lib/interface-themes";
import { Button, PanelHead } from "./ui";

export function InterfaceThemeSettings({ current, busy, onSave }: {
  current: InterfaceTheme;
  busy: boolean;
  onSave: (theme: InterfaceTheme) => void;
}) {
  const [selected, setSelected] = useState(current);
  const palette = interfaceThemePalette(selected);
  return (
    <section className="panel settings-card interface-theme-settings" aria-label="Màu giao diện">
      <PanelHead title="Màu giao diện" description="Chọn màu yêu thích hoặc tự phối màu cho tài khoản của bạn" />
      <form onSubmit={event => { event.preventDefault(); onSave(selected); }}>
        <fieldset className="theme-options" aria-label="Chọn màu giao diện" disabled={busy}>
          {interfaceThemes.map(theme => (
            <label key={theme.value} className="theme-option">
              <span className="theme-swatch" style={{ backgroundColor: theme.color }} aria-hidden="true" />
              <span>{theme.label}</span>
              <input type="radio" name="interfaceTheme" value={theme.value} checked={selected === theme.value}
                aria-label={theme.label} onChange={() => setSelected(theme.value)} />
            </label>
          ))}
          <label className="theme-option theme-custom">
            <span>Màu tùy chọn</span>
            <input type="color" aria-label="Màu tùy chọn" value={palette.color}
              onChange={event => {
                const value = parseInterfaceTheme(event.currentTarget.value);
                if (value) setSelected(value);
              }} />
          </label>
        </fieldset>
        <div className="theme-preview" style={{
          "--theme-swatch": palette.color, "--theme-accent": palette.accent,
        } as CSSProperties}>
          <div><small>Xem trước</small><strong>Lịch trực</strong></div>
          <span>Xem lịch</span>
        </div>
        <Button type="submit" disabled={busy || selected === current}>
          <Check size={16} /> Lưu màu giao diện
        </Button>
      </form>
    </section>
  );
}
