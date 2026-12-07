import { today, type Club } from "./club";

export type ScoreCriterion = {
  id: string;
  name: string;
  pointsPerOccurrence: number;
  startsOn: string;
  retiredOn?: string;
};

export const scoreCriterionNameLimit = 80;
export const retiredScoreCriteriaKey = "retired-score-criteria";
export const retiredScoreCriteriaLabel = "Điểm đã chốt từ tiêu chí đã xóa";
export const peerSupportReportStart = "2026-11";

export const ratedActivityKinds = ["initiative", "ddv"] as const;
export type RatedActivityKind = (typeof ratedActivityKinds)[number];

export const isRatedActivityKind = (id: unknown): id is RatedActivityKind =>
  ratedActivityKinds.some(kind => kind === id);

export const isRetiredRatedActivity = (club: Pick<Club, "retiredRatedActivities">, id: unknown) =>
  isRatedActivityKind(id) && club.retiredRatedActivities?.[id] !== undefined;

export const activeRatedActivities = (club: Pick<Club, "retiredRatedActivities">) =>
  ratedActivityKinds.filter(kind => !isRetiredRatedActivity(club, kind));

export const isPeerSupportBeforeRestoration = (club: Pick<Club, "peerSupportRestored">, kind: unknown, date: string) =>
  kind === "ddv" && club.peerSupportRestored?.previouslyRetired === true && date.slice(0, 7) < peerSupportReportStart;

export const isScoreCriterionId = (id: unknown): id is string =>
  typeof id === "string" && id !== retiredScoreCriteriaKey && /^[a-zA-Z0-9_-]{8,80}$/.test(id) &&
  !Object.hasOwn(Object.prototype, id);

export const scoreCriterionNameKey = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("vi").replace(/đ/g, "d").trim().replace(/\s+/g, " ");

export function activeScoreCriteria(club: Pick<Club, "scoreCriteria">, date = today()) {
  return (club.scoreCriteria ?? []).filter(criterion =>
    criterion.startsOn <= date && (criterion.retiredOn === undefined || criterion.retiredOn > date));
}

export function scoreCriteriaForRange(club: Pick<Club, "scoreCriteria">, from: string, through: string) {
  return (club.scoreCriteria ?? []).filter(criterion => scoreCriterionOverlaps(criterion, from, through));
}

export function visibleScoreCriteriaForRange(club: Pick<Club, "scoreCriteria">, from: string, through: string) {
  return scoreCriteriaForRange(club, from, through).filter(criterion => criterion.retiredOn === undefined);
}

export const scoreCriterionOverlaps = (criterion: ScoreCriterion, from: string, through: string) =>
  criterion.startsOn <= through && (criterion.retiredOn === undefined || criterion.retiredOn >= from);
