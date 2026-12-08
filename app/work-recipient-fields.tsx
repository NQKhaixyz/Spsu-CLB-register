"use client";

import { useState } from "react";
import { dateLabel, type Member, type Week } from "../lib/club";
import { committeeKinds, committeeLabels, type CommitteeKind } from "../lib/committees";
import { isMeetingAudience, meetingAudienceLabels, workGroupMembers, type MeetingAudience, type WorkAudience } from "../lib/work-audience";
import { Button, Field } from "./ui";

const absenceAudiences = ["meetingAllAbsent", "meetingAbsent", "meetingExcused", "meetingUnexcused"] as const;
const meetingGroups: { value: MeetingAudience; label: string }[] = [
  { value: "meetingAll", label: meetingAudienceLabels.meetingAll },
  { value: "meeting", label: meetingAudienceLabels.meeting },
  { value: "meetingRegistered", label: meetingAudienceLabels.meetingRegistered },
  { value: "meetingPresent", label: meetingAudienceLabels.meetingPresent },
  { value: "meetingAllAbsent", label: "Vắng" },
  { value: "meetingUnregistered", label: meetingAudienceLabels.meetingUnregistered },
  { value: "meetingPending", label: meetingAudienceLabels.meetingPending },
];

export function WorkRecipientFields({ audience, onAudience, members, committees, onCommittees, picked, onPicked,
  eligibleIds, groupCount, label = "Gửi đến" }: {
  audience: WorkAudience;
  onAudience: (audience: WorkAudience) => void;
  members: Member[];
  committees: CommitteeKind[];
  onCommittees: (committees: CommitteeKind[]) => void;
  picked: string[];
  onPicked: (ids: string[]) => void;
  eligibleIds?: ReadonlySet<string>;
  groupCount?: number;
  label?: string;
}) {
  const byMeeting = isMeetingAudience(audience);
  const byAbsence = absenceAudiences.some(value => value === audience);
  return <>
    <Field label={label}>
      <select aria-label={label} value={byMeeting ? "meetingAll" : audience} onChange={event => onAudience(event.target.value as WorkAudience)}>
        <option value="all">Tất cả thành viên</option>
        <option value="committees">Theo ban</option>
        <option value="members">Thành viên được chọn</option>
        <option value="meetingAll">Theo buổi họp</option>
      </select>
    </Field>
    {byMeeting && <Field label="Nhóm trong buổi họp">
      <select value={byAbsence ? "meetingAllAbsent" : audience} onChange={event => onAudience(event.target.value as MeetingAudience)}>
        {meetingGroups.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Field>}
    {byAbsence && <Field label="Loại vắng">
      <select value={audience} onChange={event => onAudience(event.target.value as MeetingAudience)}>
        {absenceAudiences.map(value => <option key={value} value={value}>{meetingAudienceLabels[value]}</option>)}
      </select>
    </Field>}
    {audience === "committees" && <fieldset className="form-recipient-list">
      <legend>Chọn một hoặc nhiều ban</legend>
      {committeeKinds.map(kind => <label key={kind}><input type="checkbox" checked={committees.includes(kind)}
        onChange={event => onCommittees(event.target.checked ? [...committees, kind] : committees.filter(item => item !== kind))} />
        {committeeLabels[kind]}</label>)}
    </fieldset>}
    {(audience === "all" || audience === "committees") && <p className="hint" role="status">
      {groupCount ?? workGroupMembers(members, audience === "committees" ? committees : undefined).length} người nhận
    </p>}
    {audience === "members" && <WorkPeoplePicker label="Người nhận" members={members} picked={picked} onPicked={onPicked}
      eligibleIds={eligibleIds} unavailableLabel="Chưa nhận Form" />}
  </>;
}

export function WorkPeoplePicker({ label, members, picked, onPicked, eligibleIds, unavailableLabel }: {
  label: string; members: Member[]; picked: string[]; onPicked: (ids: string[]) => void;
  eligibleIds?: ReadonlySet<string>; unavailableLabel?: string;
}) {
  const [search, setSearch] = useState("");
  const matching = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d");
  const query = matching(search.trim());
  const visible = members.filter(member => matching(member.name + " " + member.studentId).includes(query));
  const chosen = new Set(picked);
  const eligible = members.filter(member => !eligibleIds || eligibleIds.has(member.id)).map(member => member.id);
  return <>
    <Field label="Tìm thành viên"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
    <div className="work-select-actions">
      <Button variant="secondary" onClick={() => onPicked([...new Set([...picked, ...eligible])])} disabled={eligible.every(id => chosen.has(id))}>
        Chọn tất cả
      </Button>
      <Button variant="secondary" onClick={() => onPicked([])} disabled={!chosen.size}>Bỏ chọn tất cả</Button>
    </div>
    <fieldset className="form-recipient-list">
      <legend>{label} · {chosen.size} đã chọn</legend>
      {visible.map(member => {
        const checked = chosen.has(member.id);
        const unavailable = eligibleIds && !eligibleIds.has(member.id);
        return <label key={member.id}>
          <input type="checkbox" checked={checked} disabled={unavailable && !checked}
            onChange={event => onPicked(event.target.checked ? [...picked, member.id] : picked.filter(id => id !== member.id))} />
          {member.name}{unavailable && unavailableLabel && <small className="hint">{unavailableLabel}</small>}
        </label>;
      })}
      {!visible.length && <p className="hint">Không tìm thấy thành viên</p>}
    </fieldset>
  </>;
}

export function MeetingRecipientFields({ weeks, weekId, onWeek, members, recipientIds }: {
  weeks: Week[]; weekId: string; onWeek: (id: string) => void; members: Member[]; recipientIds?: string[];
}) {
  const meetings = weeks.filter(week => week.meetingDate && !week.cancelled).sort((a, b) => b.id.localeCompare(a.id));
  const savedWeek = !!weekId && !!recipientIds && !meetings.some(week => week.id === weekId);
  const recipients = new Set(recipientIds);
  return <>
    <Field label="Buổi họp">
      <select name="week" aria-label="Buổi họp" required value={recipientIds !== undefined ? weekId : ""} onChange={event => onWeek(event.target.value)}>
        <option value="" disabled>{meetings.length ? "Chọn buổi họp" : "Chưa có buổi họp"}</option>
        {savedWeek && <option value={weekId}>Tuần {dateLabel(weekId, true)} · Đã giao</option>}
        {meetings.map(week => <option key={week.id} value={week.id}>{dateLabel(week.meetingDate, true)}{week.time && " · " + week.time}</option>)}
      </select>
    </Field>
    {recipientIds && (recipients.size ? <details className="advanced-form-settings">
      <summary>{recipients.size} người nhận</summary>
      <ul>{members.filter(member => recipients.has(member.id)).map(member => <li key={member.id}>{member.name}</li>)}</ul>
    </details> : <p className="hint" role="status">Nhóm này chưa có người nhận</p>)}
  </>;
}
