export const committeeLabels = {
  tt: "Truyền thông",
  sk: "Sự kiện",
  cm: "Chuyên môn",
  cs: "Điều hành",
} as const;

export type CommitteeKind = keyof typeof committeeLabels;
export const committeeKinds = Object.keys(committeeLabels) as CommitteeKind[];
export const isCommitteeKind = (value: unknown): value is CommitteeKind =>
  committeeKinds.some(kind => kind === value);

export type CommitteeFilter = CommitteeKind | "all" | "unassigned";
export type CommitteePoints = Partial<Record<CommitteeKind, number>>;

export const committeeScoreLabel = (committee: CommitteeKind) => "Điểm ban " + committeeLabels[committee];

export function committeesInScores(rows: readonly ({ committeePoints?: CommitteePoints } | undefined)[]) {
  return committeeKinds.filter(kind => rows.some(row => row?.committeePoints?.[kind] !== undefined));
}

export type CommitteeMembership = {
  committee?: CommitteeKind;
  committees?: CommitteeKind[];
  executiveCommitteeHistory?: { date: string; included: boolean }[];
};

export const executivePenaltyStartDate = "2026-12-01";

export function memberCommittees({ committees, committee }: CommitteeMembership): CommitteeKind[] {
  if (Array.isArray(committees)) return committeeKinds.filter(kind => committees.includes(kind));
  return isCommitteeKind(committee) ? [committee] : [];
}

export function wasOnExecutiveCommittee(member: CommitteeMembership, date: string) {
  return member.executiveCommitteeHistory?.findLast(entry => entry.date <= date)?.included ??
    memberCommittees(member).includes("cs");
}

export function recordExecutiveCommitteeChange(member: CommitteeMembership, selection: readonly CommitteeKind[], date: string) {
  if (date < executivePenaltyStartDate) return;
  const previous = memberCommittees(member).includes("cs");
  const included = selection.includes("cs");
  if (previous === included) return;
  // A roster change takes effect on its Vietnamese calendar day. Keep earlier
  // dates intact even when the current committee is edited or cleared.
  const history = member.executiveCommitteeHistory ?? [{ date: executivePenaltyStartDate, included: previous }];
  if (history.at(-1)?.date === date) history.pop();
  if (history.at(-1)?.included !== included) history.push({ date, included });
  member.executiveCommitteeHistory = history;
}

export function matchesCommittee(member: CommitteeMembership, filter: CommitteeFilter) {
  if (filter === "all") return true;
  const committees = memberCommittees(member);
  return filter === "unassigned" ? committees.length === 0 : committees.includes(filter);
}

export function memberCommitteeNames(member?: CommitteeMembership) {
  if (!member) return "";
  return memberCommittees(member).map(kind => committeeLabels[kind]).join(", ") || "Chưa phân ban";
}
