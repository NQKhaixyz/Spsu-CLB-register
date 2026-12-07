export const meetingColumnLabels = {
  member: "Thành viên",
  studentId: "MSSV",
  status: "Trạng thái",
  absent: "Vắng",
  participation: "Tham gia họp",
} as const;

export type MeetingColumn = keyof typeof meetingColumnLabels;
const defaultOrder = Object.keys(meetingColumnLabels) as MeetingColumn[];

export function parseMeetingColumnOrder(value: unknown): MeetingColumn[] | undefined {
  if (!Array.isArray(value)) return;
  const order = value.filter(column => column !== "excused");
  if (order.length !== defaultOrder.length || !defaultOrder.every(column => order.includes(column))) return;
  return order;
}

export function meetingColumnOrder(saved: readonly MeetingColumn[] | undefined): MeetingColumn[] {
  return parseMeetingColumnOrder(saved) ?? defaultOrder;
}
