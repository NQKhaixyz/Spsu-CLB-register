import { isMemberOnDate, type Member, type Week } from "./club";
import { committeeKinds, isCommitteeKind, memberCommittees, type CommitteeKind } from "./committees";

export type WorkAudience = "members" | "all" | "committees" | "meetingAbsent";
export const canReceiveWork = (member: Member) => member.role === "member" && member.active && !!member.userId;

export function selectedWorkCommittees(value: unknown): CommitteeKind[] {
  if (!Array.isArray(value) || !value.length || !value.every(isCommitteeKind)) throw new Error("Chọn ít nhất một ban hợp lệ");
  return committeeKinds.filter(kind => value.includes(kind));
}

export function workGroupMembers(members: Member[], committees?: readonly CommitteeKind[]) {
  return members.filter(member => canReceiveWork(member) &&
    (!committees || memberCommittees(member).some(kind => committees.includes(kind))));
}

export function meetingAbsenceRecipients(members: Member[], weeks: Week[], weekId: string | undefined,
  existing?: { audience?: string; recipientWeek?: string; recipients?: string[]; draft?: boolean }) {
  if (!weekId) return;
  if (existing?.audience === "meetingAbsent" && existing.recipientWeek === weekId && !existing.draft && existing.recipients)
    return existing.recipients;
  const week = weeks.find(item => item.id === weekId);
  if (!week?.meetingDate || week.cancelled) return;
  const excused = new Set(week.entries.filter(entry => entry.status === "absent" && entry.excused).map(entry => entry.memberId));
  return members.filter(member => excused.has(member.id) && canReceiveWork(member) && isMemberOnDate(member, week.meetingDate))
    .map(member => member.id);
}
