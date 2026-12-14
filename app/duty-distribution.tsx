"use client";

import { useState } from "react";
import { activeAvailabilityDatasetFor, profileAvailability } from "../lib/availability";
import { addDays, monthLabel, type Club, type Member } from "../lib/club";
import { monthlyDutyCount } from "../lib/duty-registration";
import { MemberName } from "./member-identity";
import { Avatar, Field, PanelHead } from "./ui";

export default function DutyDistribution({ club, members, week }: { club: Club; members: Member[]; week: string }) {
  const startingMonth = week.slice(0, 7);
  const [month, setMonth] = useState(startingMonth);
  const months = [...new Set([startingMonth, addDays(week, 6).slice(0, 7), month,
    ...club.schedules.map(schedule => schedule.month)])].sort().reverse();
  const activeDataset = activeAvailabilityDatasetFor(club);
  const linkedIds = activeDataset && new Set(Object.values(activeDataset.memberLinks ?? {}));
  const counts = members.map(member => ({ member, count: monthlyDutyCount(club, member.id, month) }))
    .filter(({ member, count }) => !linkedIds || count > 0 || linkedIds.has(member.id) || profileAvailability(club, member).length > 0)
    .sort((a, b) => b.count - a.count);

  return <aside className="panel distribution">
    <PanelHead title="Phân bổ kíp trực" />
    <div className="distribution-filter">
      <Field label="Phân công theo tháng">
        <select value={month} onChange={event => setMonth(event.currentTarget.value)}>
          {months.map(value => <option key={value} value={value}>{monthLabel(value)}</option>)}
        </select>
      </Field>
    </div>
    <div className="distribution-list">
      {counts.map(({ member, count }, index) => <div key={member.id}>
        <Avatar memberId={member.id} name={member.name} photoId={member.avatarId} size="small" index={index} />
        <span><MemberName memberId={member.id} /></span>
        <strong>{count}</strong>
      </div>)}
    </div>
    <p className="distribution-note">Tính cả kíp đã công bố và kíp nháp có phân công.</p>
  </aside>;
}
