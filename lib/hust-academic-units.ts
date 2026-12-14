// https://hust.edu.vn/vi/co-cau-to-chuc-bai-viet/truong-khoa-vien-dao-tao.html
export const hustAcademicUnitLabels = {
  sme: "Trường Cơ khí",
  soict: "Trường Công nghệ Thông tin và Truyền thông",
  seee: "Trường Điện - Điện tử",
  scls: "Trường Hoá và Khoa học Sự sống",
  smse: "Trường Vật liệu",
  sem: "Trường Kinh tế",
  fed: "Khoa Khoa học và Công nghệ Giáo dục",
  sofl: "Khoa Ngoại ngữ",
  fami: "Khoa Toán - Tin",
  sep: "Khoa Vật lý Kỹ thuật",
} as const;

export type HustAcademicUnit = keyof typeof hustAcademicUnitLabels;
export type HustAcademicUnitFilter = HustAcademicUnit | "all" | "unassigned";
export const hustAcademicUnits = Object.keys(hustAcademicUnitLabels) as HustAcademicUnit[];

export function isHustAcademicUnit(value: unknown): value is HustAcademicUnit {
  return typeof value === "string" && Object.hasOwn(hustAcademicUnitLabels, value);
}

export function matchesHustAcademicUnit(unit: unknown, filter: HustAcademicUnitFilter) {
  return filter === "all" || (filter === "unassigned" ? !isHustAcademicUnit(unit) : unit === filter);
}
