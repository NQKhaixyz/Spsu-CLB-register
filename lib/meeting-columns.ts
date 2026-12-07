export const meetingColumnLabels = {
  member: "Thành viên",
  studentId: "MSSV",
  status: "Trạng thái",
  absent: "Vắng",
  excused: "Có phép",
  participation: "Tham gia họp",
} as const;

export type MeetingColumn = keyof typeof meetingColumnLabels;
const defaultOrder = Object.keys(meetingColumnLabels) as MeetingColumn[];

export function parseMeetingColumnOrder(value: unknown): MeetingColumn[] | undefined {
  if (!Array.isArray(value) || value.length !== defaultOrder.length ||
      !defaultOrder.every(column => value.includes(column))) return;
  return value;
}

export function meetingColumnOrder(saved: readonly MeetingColumn[] | undefined): MeetingColumn[] {
  return parseMeetingColumnOrder(saved) ?? defaultOrder;
}
