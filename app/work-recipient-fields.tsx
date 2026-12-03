"use client";

import { useState } from "react";
import type { Member } from "../lib/club";
import type { FormAudience } from "../lib/club-forms";
import { committeeKinds, committeeLabels, type CommitteeKind } from "../lib/committees";
import { workGroupMembers } from "../lib/work-audience";
import { Field } from "./ui";

export function WorkRecipientFields({ audience, onAudience, members, committees, onCommittees, picked, onPicked,
  allowMeeting, eligibleIds, groupCount, label = "Gửi đến" }: {
  audience: FormAudience;
  onAudience: (audience: FormAudience) => void;
  members: Member[];
  committees: CommitteeKind[];
  onCommittees: (committees: CommitteeKind[]) => void;
  picked: string[];
  onPicked: (ids: string[]) => void;
  allowMeeting?: boolean;
  eligibleIds?: ReadonlySet<string>;
  groupCount?: number;
  label?: string;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("vi");
  const visible = audience === "members" ? members.filter(member =>
    (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(query)) : [];
  return <>
    <Field label={label}>
      <select aria-label={label} value={audience} onChange={event => onAudience(event.target.value as FormAudience)}>
        <option value="all">Tất cả thành viên</option>
        <option value="committees">Theo ban</option>
        <option value="members">Thành viên được chọn</option>
        {allowMeeting && <option value="meeting">Người đăng ký họp</option>}
      </select>
    </Field>
    {audience === "committees" && <fieldset className="form-recipient-list">
      <legend>Chọn một hoặc nhiều ban</legend>
      {committeeKinds.map(kind => <label key={kind}><input type="checkbox" checked={committees.includes(kind)}
        onChange={event => onCommittees(event.target.checked ? [...committees, kind] : committees.filter(item => item !== kind))} />
        {committeeLabels[kind]}</label>)}
    </fieldset>}
    {(audience === "all" || audience === "committees") && <p className="hint" role="status">
      {groupCount ?? workGroupMembers(members, audience === "committees" ? committees : undefined).length} người nhận
    </p>}
    {audience === "members" && <>
      <Field label="Tìm thành viên"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
      <fieldset className="form-recipient-list">
        <legend>Người nhận · {picked.length} đã chọn</legend>
        {visible.map(member => {
          const checked = picked.includes(member.id);
          const unavailable = eligibleIds && !eligibleIds.has(member.id);
          return <label key={member.id}><input type="checkbox" checked={checked} disabled={unavailable && !checked}
            onChange={event => onPicked(event.target.checked ? [...picked, member.id] : picked.filter(id => id !== member.id))} />
            {member.name}{unavailable && <small className="hint">Chưa nhận Form</small>}</label>;
        })}
        {!visible.length && <p className="hint">Không tìm thấy thành viên</p>}
      </fieldset>
    </>}
  </>;
}
