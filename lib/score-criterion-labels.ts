import { dateLabel } from "./club";
import { scoreCriterionNameKey, type ScoreCriterion } from "./score-criteria";

type CriterionHeading = Pick<ScoreCriterion, "id" | "name" | "startsOn">;

export function scoreCriterionColumnLabels(criteria: readonly CriterionHeading[], reservedLabels: readonly string[] = []) {
  const occupied = new Set(reservedLabels.map(scoreCriterionNameKey));
  const nameCounts = new Map<string, number>();
  for (const { name } of criteria) {
    const key = scoreCriterionNameKey(name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const { id, name, startsOn } of criteria) {
    const repeated = (nameCounts.get(scoreCriterionNameKey(name)) ?? 0) > 1;
    const title = repeated ? `${name} (${dateLabel(startsOn, true)})` : name;
    let label = title;
    for (let order = 2; occupied.has(scoreCriterionNameKey(label)); order++) {
      label = `${title} (${order})`;
    }
    occupied.add(scoreCriterionNameKey(label));
    labels.set(id, label);
  }
  return labels;
}
