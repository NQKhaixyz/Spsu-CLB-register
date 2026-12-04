"use client";

import { useState } from "react";
import type { AdvancedFormSettings } from "../lib/form-settings";
import { Button, Field } from "./ui";

const switches = [
  ["recordName", "Ghi tên tài khoản người trả lời", true],
  ["oneResponse", "Mỗi người chỉ nộp một lượt", true],
  ["hideNumbers", "Ẩn số thứ tự câu", false],
  ["progress", "Hiện thanh tiến trình", false],
  ["hideAnother", "Ẩn nút gửi lượt khác", false],
  ["saveResponses", "Cho người nộp xem lại câu trả lời", true],
  ["editResponses", "Cho sửa câu trả lời khi Form còn mở", false],
  ["receipt", "Cho tải bản xác nhận đã nộp", false],
  ["email", "Gửi email cho BĐH khi có lượt nộp", false],
] as const;

export function readFormSettings(fields: FormData, quiz: boolean, meeting: boolean) {
  const advanced: Record<string, unknown> = Object.fromEntries(switches.map(([key]) => [key, fields.has(key)]));
  const shuffle = fields.get("shuffle");
  Object.assign(advanced, { anyone: !meeting && fields.get("access") === "anyone", recordName: meeting || fields.has("recordName"),
    duration: fields.get("duration") ? Number(fields.get("duration")) : undefined,
    shuffle: shuffle || undefined, lockFrom: Number(fields.get("lockFrom")), lockTo: Number(fields.get("lockTo")),
    thankYou: fields.get("thankYou"),
  });
  if (quiz) {
    advanced.practice = !meeting && fields.has("practice");
    advanced.method = fields.get("method");
    const lists = fields.getAll("passQuestions");
    advanced.passRules = fields.getAll("passMinimum").map((raw, index) => {
      const text = String(lists[index] ?? "").trim();
      const questions = text ? text.split(/\s*,\s*/).flatMap(part => {
        const match = /^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/.exec(part);
        if (!match) throw new Error("Nhập số câu hoặc khoảng câu, ví dụ 1, 3-5");
        const start = Number(match[1]), end = Number(match[2] ?? match[1]);
        if (start < 1 || end < start || end > 30) throw new Error("Khoảng câu phải từ 1 đến 30");
        return Array.from({ length: end - start + 1 }, (_, offset) => start + offset - 1);
      }) : undefined;
      return { minimum: Number(raw), ...(questions ? { questions } : {}) };
    });
  }
  return advanced;
}

export function FormSettingsFields({ settings, quiz, meeting, assignedOnly, count }: {
  settings?: AdvancedFormSettings;
  quiz: boolean;
  meeting: boolean;
  assignedOnly?: boolean;
  count: number;
}) {
  const [shuffle, setShuffle] = useState<string>(settings?.shuffle ?? "");
  const [rules, setRules] = useState(() => (settings?.passRules ?? []).map((rule, index) => ({
    id: index, minimum: String(rule.minimum), questions: rule.questions?.map(index => index + 1).join(", ") ?? "",
  })));
  return <>
    <details className="advanced-form-settings">
      <summary>Quyền trả lời và hiển thị</summary>
      {!meeting && !assignedOnly && <Field label="Ai có thể trả lời"><select name="access" defaultValue={settings?.anyone ? "anyone" : "team"}>
        <option value="team">Thành viên được giao</option><option value="anyone">Bất kỳ ai có liên kết</option>
      </select></Field>}
      {switches.map(([key, label, initial]) => !(meeting && key === "recordName") && <label key={key} className="form-answer-option">
        <input type="checkbox" name={key} defaultChecked={settings?.[key] ?? initial} /> {label}
      </label>)}
      <small className="hint">Email gửi đến địa chỉ trong hồ sơ của người tạo Form khi dịch vụ email đã được kết nối</small>
      <Field label="Lời nhắn sau khi nộp"><textarea name="thankYou" maxLength={1000} rows={3} defaultValue={settings?.thankYou} /></Field>
    </details>
    <details className="advanced-form-settings">
      <summary>Thời lượng và thứ tự</summary>
      <Field label="Thời lượng làm bài (phút)" hint="Để trống nếu không giới hạn">
        <input type="number" name="duration" min={1} max={300} defaultValue={settings?.duration} />
      </Field>
      <Field label="Xáo trộn câu hỏi"><select name="shuffle" value={shuffle} onChange={event => setShuffle(event.target.value)}>
        <option value="">Giữ thứ tự</option><option value="all">Xáo tất cả</option><option value="locked">Giữ một khoảng câu</option>
      </select></Field>
      {shuffle === "locked" && <div className="form-grid">
        <Field label="Giữ từ câu"><input type="number" name="lockFrom" min={1} max={count} defaultValue={settings?.lockFrom ?? 1} required /></Field>
        <Field label="Đến câu"><input type="number" name="lockTo" min={1} max={count} defaultValue={settings?.lockTo ?? 1} required /></Field>
      </div>}
    </details>
    {quiz && <details className="advanced-form-settings">
      <summary>Tính điểm và điều kiện đạt</summary>
      {!meeting && <label className="form-answer-option"><input type="checkbox" name="practice" defaultChecked={settings?.practice} /> Chế độ luyện tập</label>}
      <Field label="Điểm chính thức"><select name="method" defaultValue={settings?.method ?? "highest"}>
        <option value="highest">Điểm cao nhất</option><option value="first">Lượt đầu</option>
        <option value="last">Lượt cuối</option><option value="average">Điểm trung bình</option>
      </select></Field>
      {rules.map((rule, index) => <fieldset className="club-form-question" key={rule.id}>
        <legend>Điều kiện {index + 1}</legend>
        <Field label="Áp dụng cho các câu" hint="Để trống để tính tổng điểm · Ví dụ 1, 3-5">
          <input name="passQuestions" defaultValue={rule.questions} maxLength={150} />
        </Field>
        <Field label="Điểm tối thiểu"><input type="number" name="passMinimum" min="0.01" step="0.01" defaultValue={rule.minimum} required /></Field>
        <Button variant="secondary" onClick={() => setRules(items => items.filter(item => item.id !== rule.id))}>Bỏ điều kiện</Button>
      </fieldset>)}
      {rules.length <= count && <Button variant="secondary" onClick={() => setRules(items => [...items, {
        id: (items.at(-1)?.id ?? -1) + 1, minimum: "1", questions: "",
      }])}>Thêm điều kiện đạt</Button>}
    </details>}
  </>;
}
