export const sidebarTabLabels = {
  bulletin: "Bảng tin",
  activity: "Hoạt động",
  scoreboard: "Bảng điểm",
  personal: "Góc của tôi",
  members: "Thành viên",
} as const;

export type SidebarTab = keyof typeof sidebarTabLabels;
export const sidebarTabs = Object.keys(sidebarTabLabels) as SidebarTab[];

const formerGroupedTabs = ["bulletin", "activity", "scoreboard", "connection"] as const;
const formerSeparateTabs = [...sidebarTabs, "feedback"] as const;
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
  for (const tab of sidebarTabs) order.add(tab);
  return [...order];
}

export function parseTeamSidebarOrder(value: unknown): SidebarTab[] | undefined {
  if (!Array.isArray(value)) return;
  const expected = [sidebarTabs, formerGroupedTabs, formerSeparateTabs].find(tabs => value.length === tabs.length);
  const submitted = new Set<unknown>(value);
  if (!expected || !expected.every(tab => submitted.has(tab))) return;
  return teamSidebarOrder(value);
}
