import { today, type Club } from "./club";

export type ScoreCriterion = {
  id: string;
  name: string;
  pointsPerOccurrence: number;
  startsOn: string;
  retiredOn?: string;
};

export const scoreCriterionNameLimit = 80;

export const isScoreCriterionId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(id) && !Object.hasOwn(Object.prototype, id);

export const scoreCriterionNameKey = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("vi").replace(/đ/g, "d").trim().replace(/\s+/g, " ");

export function activeScoreCriteria(club: Pick<Club, "scoreCriteria">, date = today()) {
  return (club.scoreCriteria ?? []).filter(criterion =>
    criterion.startsOn <= date && (criterion.retiredOn === undefined || criterion.retiredOn > date));
}

export function scoreCriteriaForRange(club: Pick<Club, "scoreCriteria">, from: string, through: string) {
  return (club.scoreCriteria ?? []).filter(criterion => scoreCriterionOverlaps(criterion, from, through));
}

export const scoreCriterionOverlaps = (criterion: ScoreCriterion, from: string, through: string) =>
  criterion.startsOn <= through && (criterion.retiredOn === undefined || criterion.retiredOn >= from);
