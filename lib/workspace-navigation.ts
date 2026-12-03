export const sidebarTabLabels = {
  bulletin: "Bảng tin",
  activity: "Hoạt động",
  assignments: "Bài tập",
  scoreboard: "Bảng điểm",
  personal: "Góc của tôi",
  members: "Thành viên",
} as const;

export type SidebarTab = keyof typeof sidebarTabLabels;
export const sidebarTabs = Object.keys(sidebarTabLabels) as SidebarTab[];

const formerGroupedTabs = ["bulletin", "activity", "scoreboard", "connection"] as const;
const formerTeamTabs = sidebarTabs.filter(tab => tab !== "assignments");
const formerSeparateTabs = [...formerTeamTabs, "feedback"] as const;
export type StoredSidebarTab = SidebarTab | "connection" | "feedback";

export function teamSidebarOrder(saved: readonly unknown[] = []): SidebarTab[] {
  const order = new Set<SidebarTab>();
  for (const item of saved) {
    if (item === "connection") {
      order.add("personal");
      order.add("members");
      continue;
    }
    const tab = item === "feedback" ? "personal" : sidebarTabs.find(current => current === item);
    if (tab) order.add(tab);
  }
  for (const tab of formerTeamTabs) order.add(tab);
  const result = [...order];
  if (!order.has("assignments")) result.splice(result.indexOf("activity") + 1, 0, "assignments");
  return result;
}

export function parseTeamSidebarOrder(value: unknown): SidebarTab[] | undefined {
  if (!Array.isArray(value)) return;
  const submitted = new Set<unknown>(value);
  if (![sidebarTabs, formerTeamTabs, formerGroupedTabs, formerSeparateTabs].some(tabs =>
    value.length === tabs.length && tabs.every(tab => submitted.has(tab)))) return;
  return teamSidebarOrder(value);
}
