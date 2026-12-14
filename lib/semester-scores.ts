import { indexActivityScores, type ActivityScoreIndex } from "./activity";
import { monthLabel, reportMembers, scoreFor, today, type Club } from "./club";
import { memberCommitteeNames } from "./committees";
import { orderedScoreColumns } from "./score-columns";
import { rankScoreRows } from "./score-ranks";
import { roundSharingScore, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import { sharingKinds, sharingScoreLabels, type SharingAmounts } from "./sharing-types";

export type SemesterScoreRange = { from: string; through: string };
export const semesterMonthLimit = 48;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export function validSemesterScoreRange(from: unknown, through: unknown): boolean {
  const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return typeof from === "string" && typeof through === "string" && monthPattern.test(from) && monthPattern.test(through) &&
    from <= through && monthIndex(through) - monthIndex(from) < semesterMonthLimit;
}

type SemesterMember = {
  memberId: string;
  name: string;
  committeeNames: string;
  points: number;
  creditPoints: number;
  byMonth: Record<string, number>;
  sharingAdjustment?: SharingAmounts;
};

export function semesterMonths(from: string, through: string) {
  const months: string[] = [];
  if (validSemesterScoreRange(from, through)) {
    const end = Date.parse(through + "-01T00:00:00Z");
    for (const date = new Date(from + "-01T00:00:00Z"); date.getTime() <= end; date.setUTCMonth(date.getUTCMonth() + 1)) {
      months.push(date.toISOString().slice(0, 7));
    }
  }
  return months;
}

export function semesterScores(club: Club, from: string, through: string, asOf = today(),
  sharingIndex: SharingScoreIndex = sharingScoreBook(club).index, activityIndex: ActivityScoreIndex = indexActivityScores(club)) {
  const months = semesterMonths(from, through);
  const totals = new Map<string, SemesterMember>();
  for (const month of months) {
    for (const member of reportMembers(club, month, asOf)) {
      const row = totals.get(member.id) ?? {
        memberId: member.id, name: member.name, committeeNames: memberCommitteeNames(member), points: 0, creditPoints: 0, byMonth: {},
      };
      const score = scoreFor(club, member.id, month, undefined, sharingIndex, activityIndex);
      row.byMonth[month] = score.points;
      row.points += score.pointsBeforeSharing;
      row.creditPoints += score.creditPoints;
      if (score.sharingAdjustment.cupid || score.sharingAdjustment.guild) {
        const adjustment = row.sharingAdjustment ??= { cupid: 0, guild: 0 };
        adjustment.cupid += score.sharingAdjustment.cupid;
        adjustment.guild += score.sharingAdjustment.guild;
      }
      totals.set(member.id, row);
    }
  }
  const rows = rankScoreRows([...totals.values()].map(row => ({ ...row,
    creditPoints: roundSharingScore(row.creditPoints),
    points: roundSharingScore(row.points + (row.sharingAdjustment?.cupid ?? 0) + (row.sharingAdjustment?.guild ?? 0)),
  })));
  return { months, rows };
}

export type SemesterScoreRow = ReturnType<typeof semesterScores>["rows"][number];

export function semesterScoreColumns({ months, rows }: ReturnType<typeof semesterScores>, columnOrder?: readonly string[]) {
  const sharingColumns = sharingKinds.filter(kind => rows.some(row => row.sharingAdjustment?.[kind]));
  return orderedScoreColumns([
    { key: "total", label: "Tổng điểm học kỳ", value: (row: SemesterScoreRow) => row.points },
    ...months.map(month => ({ key: `month:${month}`, label: monthLabel(month), value: (row: SemesterScoreRow) => row.byMonth[month] })),
    ...sharingColumns.map(kind => ({ key: kind, label: sharingScoreLabels[kind], value: (row: SemesterScoreRow) => row.sharingAdjustment?.[kind] ?? 0 })),
  ], columnOrder);
}

export function publishedSemesterScores(club: Club, asOf = today()) {
  const range = club.semesterScoreRange;
  return range && validSemesterScoreRange(range.from, range.through)
    ? { range, ...semesterScores(club, range.from, range.through, asOf) }
    : null;
}
