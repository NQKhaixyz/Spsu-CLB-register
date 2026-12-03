import type { Member } from "./club";
import { committeeKinds, isCommitteeKind, memberCommittees, type CommitteeKind } from "./committees";

export type WorkAudience = "members" | "all" | "committees";
export const canReceiveWork = (member: Member) => member.role === "member" && member.active && !!member.userId;

export function selectedWorkCommittees(value: unknown): CommitteeKind[] {
  if (!Array.isArray(value) || !value.length || !value.every(isCommitteeKind)) throw new Error("Chọn ít nhất một ban hợp lệ");
  return committeeKinds.filter(kind => value.includes(kind));
}

export function workGroupMembers(members: Member[], committees?: readonly CommitteeKind[]) {
  return members.filter(member => canReceiveWork(member) &&
    (!committees || memberCommittees(member).some(kind => committees.includes(kind))));
}
