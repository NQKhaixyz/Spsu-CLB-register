"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { monthLabel, type Member } from "../lib/club";
import { committeeKinds, committeeLabels, matchesCommittee, type CommitteeFilter } from "../lib/committees";
import { MemberOption } from "./member-identity";
import { Field, FormFooter } from "./ui";

export function DutyAssigneeForm({ candidates, counts, month, name, label, busy, children, onCancel, onSubmit }: {
  candidates: readonly Member[];
  counts: ReadonlyMap<string, number>;
  month: string;
  name: "memberId" | "replacementId";
  label: string;
  busy: boolean;
  children?: ReactNode;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [committee, setCommittee] = useState<CommitteeFilter>("all");
  const [selected, setSelected] = useState("");
  const members = candidates.filter(member => matchesCommittee(member, committee));

  return <form onSubmit={onSubmit}>
    <Field label="Lọc theo ban">
      <select value={committee} onChange={event => {
        setCommittee(event.currentTarget.value as CommitteeFilter);
        setSelected("");
      }}>
        <option value="all">Tất cả ban</option>
        {committeeKinds.map(kind => <option key={kind} value={kind}>{committeeLabels[kind]}</option>)}
        <option value="unassigned">Chưa phân ban</option>
      </select>
    </Field>
    <Field label="Thành viên" hint={`Số kíp đã trực trong ${monthLabel(month).toLocaleLowerCase("vi")}`}>
      <select name={name} value={selected} onChange={event => setSelected(event.currentTarget.value)}
        disabled={!members.length} required>
        <option value="" disabled>Chọn thành viên</option>
        {members.map(member => <MemberOption key={member.id} memberId={member.id}>
          {` · ${counts.get(member.id) ?? 0} kíp đã trực`}{member.studentId ? ` · ${member.studentId}` : ""}
        </MemberOption>)}
      </select>
    </Field>
    {!members.length && <p className="hint" role="status">
      {committee === "all" ? "Không có thành viên rảnh và đủ điều kiện cho kíp này" : "Không có thành viên phù hợp trong ban đã chọn"}
    </p>}
    {children}
    <FormFooter label={label} onCancel={onCancel} busy={busy} disabled={!selected || !members.length} />
  </form>;
}
