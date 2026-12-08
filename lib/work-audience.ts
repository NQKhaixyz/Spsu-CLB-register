import { isMeetingPresent, isMemberOnDate, meetingResultEntry, type Member, type Week } from "./club";
import { committeeKinds, isCommitteeKind, memberCommittees, type CommitteeKind } from "./committees";

export const meetingAudienceLabels = {
  meetingAll: "Tất cả trong danh sách họp",
  meeting: "Đăng ký dự họp hoặc xin vắng có phép",
  meetingRegistered: "Đã đăng ký dự họp",
  meetingPresent: "Có mặt",
  meetingAbsent: "Đã xin vắng",
  meetingAllAbsent: "Tất cả trường hợp vắng",
  meetingExcused: "Vắng có phép",
  meetingUnexcused: "Vắng không phép",
  meetingUnregistered: "Chưa đăng ký",
  meetingPending: "Chưa xử lý",
} as const;
export type MeetingAudience = keyof typeof meetingAudienceLabels;
export type WorkAudience = "members" | "all" | "committees" | MeetingAudience;
export const isMeetingAudience = (value: unknown): value is MeetingAudience =>
  typeof value === "string" && Object.hasOwn(meetingAudienceLabels, value);
export const isWorkAudience = (value: unknown): value is WorkAudience =>
  value === "all" || value === "committees" || value === "members" || isMeetingAudience(value);
export const canReceiveWork = (member: Member) => member.role === "member" && member.active && !!member.userId;
export const defaultsToMeetingAttendance = (audience: WorkAudience) =>
  audience === "meeting" || audience === "meetingAbsent" || audience === "meetingExcused";

export function selectedWorkCommittees(value: unknown): CommitteeKind[] {
  if (!Array.isArray(value) || !value.length || !value.every(isCommitteeKind)) throw new Error("Chọn ít nhất một ban hợp lệ");
  return committeeKinds.filter(kind => value.includes(kind));
}

export function workGroupMembers(members: Member[], committees?: readonly CommitteeKind[]) {
  return members.filter(member => canReceiveWork(member) &&
    (!committees || memberCommittees(member).some(kind => committees.includes(kind))));
}

export function meetingWorkRecipients(members: Member[], weeks: Week[], audience: MeetingAudience, weekId: string | undefined,
  existing?: { audience?: WorkAudience; recipientWeek?: string; attendance?: { week: string }; recipients?: string[]; draft?: boolean }) {
  if (!weekId) return;
  if (existing?.audience === audience && (existing.recipientWeek ?? existing.attendance?.week) === weekId &&
      !existing.draft && existing.recipients)
    return existing.recipients;
  const week = weeks.find(item => item.id === weekId);
  if (!week?.meetingDate || week.cancelled) return;
  const savedRegistrations = new Map(week.closingSnapshot?.before.map(entry => [entry.memberId, entry]));
  const recipients = new Set(week.entries.filter(entry => {
    const registration = savedRegistrations.get(entry.memberId) ?? entry;
    const outcome = meetingResultEntry(week, entry);
    const absent = outcome.absent || outcome.status === "absent";
    const requestedAbsence = registration.status === "absent" && registration.excused;
    switch (audience) {
      case "meetingAll": return true;
      case "meeting": return registration.status === "attending" || requestedAbsence;
      case "meetingRegistered": return registration.status === "attending";
      case "meetingPresent": return isMeetingPresent(week, entry);
      case "meetingAbsent": return requestedAbsence;
      case "meetingAllAbsent": return absent;
      case "meetingExcused": return absent && outcome.excused;
      case "meetingUnexcused": return absent && !outcome.excused;
      case "meetingUnregistered": return registration.status === "unregistered";
      case "meetingPending": return registration.status === "pending";
    }
  }).map(entry => entry.memberId));
  return members.filter(member => recipients.has(member.id) && canReceiveWork(member) && isMemberOnDate(member, week.meetingDate))
    .map(member => member.id);
}
