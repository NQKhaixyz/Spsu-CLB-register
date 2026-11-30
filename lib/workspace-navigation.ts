export const sidebarTabLabels = {
  bulletin: "Bảng tin",
  activity: "Hoạt động",
  scoreboard: "Bảng điểm",
  connection: "Kết nối",
} as const;

export type SidebarTab = keyof typeof sidebarTabLabels;
export const sidebarTabs = Object.keys(sidebarTabLabels) as SidebarTab[];

const formerConnectionTabs = ["feedback", "personal", "members"] as const;
const formerSidebarTabs = ["bulletin", "activity", "scoreboard", ...formerConnectionTabs] as const;
export type StoredSidebarTab = SidebarTab | (typeof formerConnectionTabs)[number];

export function teamSidebarOrder(saved: readonly unknown[] = []): SidebarTab[] {
  const order = new Set<SidebarTab>();
  for (const item of saved) {
    const tab = formerConnectionTabs.some(former => former === item)
      ? "connection" : sidebarTabs.find(current => current === item);
    if (tab) order.add(tab);
  }
  for (const tab of sidebarTabs) order.add(tab);
  return [...order];
}

export function parseTeamSidebarOrder(value: unknown): SidebarTab[] | undefined {
  if (!Array.isArray(value)) return;
  const expected = value.length === sidebarTabs.length ? sidebarTabs : formerSidebarTabs;
  const submitted = new Set<unknown>(value);
  if (value.length !== expected.length || !expected.every(tab => submitted.has(tab))) return;
  return teamSidebarOrder(value);
}
