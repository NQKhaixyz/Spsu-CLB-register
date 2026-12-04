import type { ClubAssignmentView } from "./club-assignments";
import type { ClubFormView } from "./club-forms";

export type WorkFocus = { area: "assignment" | "form"; id: string; returnTo?: string };
export type WorkListEntry = { area: "assignment"; item: ClubAssignmentView } | { area: "form"; item: ClubFormView };

// Both inputs are scoped to the viewer. A Form may also have recipients outside its linked assignment.
export function assignedWorkList(assignments: ClubAssignmentView[], forms: ClubFormView[]): WorkListEntry[] {
  const attached = new Set(assignments.map(work => work.formId));
  const entries: WorkListEntry[] = assignments.map(item => ({ area: "assignment", item }));
  for (const item of forms) if (!attached.has(item.id)) entries.push({ area: "form", item });
  return entries.sort((a, b) => b.item.createdAt - a.item.createdAt || a.item.id.localeCompare(b.item.id));
}
