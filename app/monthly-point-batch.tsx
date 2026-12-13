"use client";

import { useId, useState, type FormEvent } from "react";
import { activityLabels, criterionPointScope, isEventRoundQuantity, isPointAmount, isRatedPointScope, monthlyPointBatchLimit, monthlyPointsFor,
  type MonthlyPointBatchRow, type MonthlyPointMode, type MonthlyPointScope } from "../lib/activity";
import { isMemberOnDate, monthDays, monthLabel, today, uid, type Club, type Member } from "../lib/club";
import { committeeKinds, committeeLabels, matchesCommittee, type CommitteeFilter } from "../lib/committees";
import { activeRatedActivities, activeScoreCriteria, isPeerSupportBeforeRestoration } from "../lib/score-criteria";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { MemberName } from "./member-identity";
import { ScoreInput } from "./score-input";
import { Button, Dialog, Field, FormFooter } from "./ui";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "../components/ui/select";

const editClock = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
});

type Batch = { month: string; mode: MonthlyPointMode; scope: MonthlyPointScope; operationId: string; rows: MonthlyPointBatchRow[] };
type Props = {
  club: Club;
  month: string;
  roster: Member[];
  busy: boolean;
  onSave: (batch: Batch, onError: (message: string) => void) => Promise<boolean>;
};
type DraftEntry = { selected?: boolean; value?: string; reason?: string; expectedRevision?: string };
type Preview = { operationId: string; rows: { update: MonthlyPointBatchRow; name: string; previous: number }[] };

function BatchEditor({ club, month, roster, busy, onSave, onClose }: Props & { onClose: () => void }) {
  const scopeLabelId = useId();
  const [mode, setMode] = useState<MonthlyPointMode>("add");
  const [scope, setScope] = useState<MonthlyPointScope>("personal");
  const [committeeFilter, setCommitteeFilter] = useState<CommitteeFilter>("all");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Record<string, DraftEntry>>>({});
  const [commonAmount, setCommonAmount] = useState("");
  const [commonReason, setCommonReason] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const adding = mode === "add";
  const committee = committeeKinds.find(kind => kind === scope);
  const memberFilter = committee ?? committeeFilter;
  const key = `${mode}:${scope}:${memberFilter}`;
  const draft = drafts[key] ?? {};
  const countBased = adding && isRatedPointScope(scope);
  const unit = countBased ? "lượt" : "điểm";
  const actionLabel = adding ? "Cộng điểm" : "Trừ điểm";
  const day = today();
  const dates = monthDays(month).filter(date => date <= day);
  const rated = activeRatedActivities(club).filter(kind => !isPeerSupportBeforeRestoration(club, kind, month + "-01"));
  const criteria = activeScoreCriteria(club, day).filter(criterion => criterion.startsOn <= (dates.at(-1) ?? ""));
  const criterion = criteria.find(item => criterionPointScope(item.id) === scope);
  const category = rated.find(kind => kind === scope);
  const eligibleDates = criterion ? dates.filter(date => date >= criterion.startsOn) : dates;
  const eligible = roster.filter(member => member.role === "member" && matchesCommittee(member, memberFilter) &&
    eligibleDates.some(date => isMemberOnDate(member, date)));
  const filtered = eligible.filter(member => `${member.name} ${member.studentId}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  const entered = eligible.filter(member => draft[member.id]?.selected);
  const allFilteredSelected = filtered.length > 0 && filtered.every(member => draft[member.id]?.selected);
  const scopeLabel = criterion?.name ?? (committee ? committeeLabels[committee] : category ? activityLabels[category]
    : scope === "" ? "Điểm chung" : activityLabels.special);

  function pointFields(member: Member) {
    const entry = draft[member.id];
    const saved = monthlyPointsFor(club, member.id, month, mode, scope);
    const previous = countBased ? saved.quantity : saved.points;
    const savedValue = saved.hasSaved ? formatScore(previous) : "";
    const value = entry?.selected ? entry.value ?? (commonAmount.trim() || savedValue) : savedValue;
    const reason = entry?.reason ?? (commonReason.trim() || saved.reason);
    return { entry, saved, previous, value, reason };
  }

  function changeEntry(memberId: string, entry: DraftEntry) {
    setError("");
    setDrafts(current => {
      const existing = current[key]?.[memberId];
      return { ...current, [key]: { ...current[key], [memberId]: { ...existing, ...entry,
        expectedRevision: existing?.expectedRevision ?? entry.expectedRevision } } };
    });
  }

  function selectFiltered(selected: boolean) {
    setError("");
    setDrafts(current => {
      const entries = { ...current[key] };
      for (const member of filtered) entries[member.id] = { ...entries[member.id], selected };
      return { ...current, [key]: entries };
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (preview) {
      if (await onSave({ month, mode, scope, operationId: preview.operationId, rows: preview.rows.map(row => row.update) }, setError)) onClose();
      return;
    }
    if (!entered.length || entered.length > monthlyPointBatchLimit) {
      setError(`Chọn từ 1 đến ${monthlyPointBatchLimit} thành viên.`);
      return;
    }
    const rows: Preview["rows"] = [];
    for (const member of entered) {
      const { entry, saved, previous, value, reason: pointReason } = pointFields(member);
      const expectedRevision = entry?.expectedRevision ?? saved.revision;
      if (expectedRevision !== saved.revision) {
        setError(`${member.name} · Điểm vừa thay đổi. Mở lại Nhập điểm để lấy giá trị mới nhất.`);
        return;
      }
      const base = { memberId: member.id, expectedRevision };
      if (entry?.value !== undefined && !value.trim() && saved.hasSaved) {
        rows.push({ name: member.name, previous, update: { ...base, clear: true } });
        continue;
      }
      const amount = parseScoreInput(value);
      const reason = pointReason.trim();
      if (saved.hasSaved && amount === previous && reason === saved.reason.trim()) continue;
      if (!(countBased ? isEventRoundQuantity(amount) : isPointAmount(amount))) {
        setError(`${member.name} · ${countBased ? "Nhập số lượt nguyên từ 0 đến 10.000." : "Nhập điểm từ 0 đến 100.000, tối đa hai chữ số thập phân."}`);
        return;
      }
      if (!countBased && reason.length < 3) {
        setError(`${member.name} · Nhập lý do từ 3 ký tự.`);
        return;
      }
      rows.push({ name: member.name, previous, update: { ...base, amount, reason } });
    }
    if (!rows.length) {
      setError("Chưa có thay đổi về số điểm hoặc lý do.");
      return;
    }
    setPreview({ operationId: uid(), rows });
  }

  return <Dialog title="Nhập điểm" description={monthLabel(month)} onClose={onClose} busy={busy} wide portal className="monthly-point-batch">
    <form onSubmit={submit}>
      {preview ? <section className="month-import-result" aria-label="Điểm chuẩn bị lưu">
        <p role="status"><strong>{actionLabel} · {scopeLabel} · {preview.rows.length} thành viên</strong></p>
        <ul>{preview.rows.map(({ name, previous, update }) => <li key={update.memberId}>
          <strong>{name}</strong> · {update.clear ? `Xóa tổng ${formatScore(previous)} ${unit} đã nhập` : `${formatScore(previous)} → ${formatScore(update.amount)} ${unit}`}
          {update.reason && <small>{update.reason}</small>}
        </li>)}</ul>
      </section> : <>
        <div className="form-grid">
          <Field label="Thao tác"><select value={mode} onChange={event => {
            const next = event.currentTarget.value as MonthlyPointMode;
            setMode(next);
            setScope(next === "add" ? "personal" : "");
            setCommonAmount("");
            setError("");
          }}>
            <option value="add">Cộng điểm</option>
            <option value="deduct">Trừ điểm</option>
          </select></Field>
          <div className="field">
            <span id={scopeLabelId}>Phạm vi điểm</span>
            <Select value={scope || "general"} disabled={busy} onValueChange={value => {
              setScope(value === "general" ? "" : value as MonthlyPointScope);
              setCommonAmount("");
              setQuery("");
              setError("");
            }}>
              <SelectTrigger aria-labelledby={scopeLabelId} className="point-scope-trigger"><SelectValue /></SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={4} className="point-scope-popup">
                {adding ? (rated.length > 0 || criteria.length > 0) && <SelectGroup>
                  <SelectLabel>Điểm chung</SelectLabel>
                  {rated.map(kind => <SelectItem key={kind} value={kind}>{activityLabels[kind]}</SelectItem>)}
                  {criteria.map(item => <SelectItem key={item.id} value={criterionPointScope(item.id)}>{item.name}</SelectItem>)}
                </SelectGroup> : <SelectItem className="point-scope-section" value="general">Điểm chung</SelectItem>}
                {(!adding || rated.length > 0 || criteria.length > 0) && <SelectSeparator className="point-scope-divider" />}
                <SelectGroup>
                  <SelectLabel>Điểm theo ban</SelectLabel>
                  {committeeKinds.map(kind => <SelectItem key={kind} value={kind}>{committeeLabels[kind]}</SelectItem>)}
                </SelectGroup>
                <SelectSeparator className="point-scope-divider" />
                <SelectItem className="point-scope-section" value="personal">{activityLabels.special}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="form-grid">
          {!committee && <Field label="Ban thành viên"><select value={committeeFilter} onChange={event => {
            setCommitteeFilter(event.currentTarget.value as CommitteeFilter);
            setQuery("");
            setError("");
          }}>
            <option value="all">Tất cả các ban</option>
            {committeeKinds.map(kind => <option key={kind} value={kind}>{committeeLabels[kind]}</option>)}
            <option value="unassigned">Chưa phân ban</option>
          </select></Field>}
          <Field label="Tìm thành viên"><input type="search" placeholder="Tìm tên hoặc MSSV" value={query} onChange={event => setQuery(event.currentTarget.value)} /></Field>
        </div>
        {filtered.length > 0 && <label className="monthly-batch-checkbox monthly-batch-select-all">
          <input type="checkbox" checked={allFilteredSelected} onChange={event => selectFiltered(event.currentTarget.checked)} />
          Chọn tất cả trong danh sách
        </label>}
        <ul className="monthly-point-batch-list" aria-label="Thành viên nhập điểm">
          {filtered.map(member => {
            const { saved, entry, value, reason } = pointFields(member);
            const editedAt = Date.parse(saved.lastEditedAt ?? "");
            const entryLabel = `Tổng ${unit} · ${member.name}`;
            const inputHint = `Tổng ${unit}`;
            const editValue = (next: string) => changeEntry(member.id, { value: next, selected: true, expectedRevision: saved.revision });
            return <li key={member.id}>
              <label className="monthly-batch-checkbox">
                <input type="checkbox" checked={!!entry?.selected} onChange={event => changeEntry(member.id, { selected: event.currentTarget.checked })} />
                <span><MemberName as="strong" memberId={member.id} name={member.name} />
                  <small>{member.studentId}</small>
                  <small>{Number.isFinite(editedAt) ? <>Sửa gần nhất <time dateTime={saved.lastEditedAt}>{editClock.format(editedAt)}</time></>
                    : saved.hasSaved ? "Chưa có thời gian sửa" : "Chưa nhập điểm"}</small>
                </span>
              </label>
              <div className="monthly-point-batch-entry">
                <div className="field">
                  {countBased ? <input aria-label={entryLabel} placeholder={inputHint} type="number" min={0} max={10000} step={1}
                    inputMode="numeric" value={value} disabled={busy} onChange={event => editValue(event.currentTarget.value)} /> :
                    <ScoreInput aria-label={entryLabel} placeholder={inputHint} value={value} disabled={busy}
                      onChange={event => editValue(event.currentTarget.value)} />}
                </div>
                {entry?.selected && <Field label="Lý do riêng"><input aria-label={`Lý do riêng · ${member.name}`} maxLength={500}
                  value={reason} disabled={busy} onChange={event => changeEntry(member.id, { reason: event.currentTarget.value, expectedRevision: saved.revision })} /></Field>}
              </div>
            </li>;
          })}
        </ul>
        {!filtered.length && <p className="hint" role="status">Không có thành viên phù hợp</p>}
        <div className="form-grid">
          <Field label={`Tổng ${unit} tháng cho mỗi người đã chọn`} hint="Xóa giá trị trong ô của một thành viên để xóa tổng đã nhập của người đó.">
            {countBased ? <input type="number" min={0} max={10000} step={1} inputMode="numeric" value={commonAmount}
              onChange={event => setCommonAmount(event.currentTarget.value)} /> :
              <ScoreInput value={commonAmount} onChange={event => setCommonAmount(event.currentTarget.value)} />}
          </Field>
          <Field label="Lý do chung"><input maxLength={500} value={commonReason} onChange={event => setCommonReason(event.currentTarget.value)} /></Field>
        </div>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {preview ? <div className="form-footer">
        <Button variant="secondary" onClick={() => { setPreview(undefined); setError(""); }} disabled={busy}>Quay lại</Button>
        <Button type="submit" disabled={busy}>Lưu điểm cho {preview.rows.length} thành viên</Button>
      </div> : <FormFooter label={`Kiểm tra · ${entered.length} thành viên`} onCancel={onClose} busy={busy} disabled={!entered.length} />}
    </form>
  </Dialog>;
}

export default function MonthlyPointBatch(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="secondary" aria-haspopup="dialog" disabled={props.busy} onClick={() => setOpen(true)}>Nhập điểm</Button>
    {open && <BatchEditor {...props} onClose={() => setOpen(false)} />}
  </>;
}
