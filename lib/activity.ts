import { addDays, canEditWeeklyScore, dateLabel, fixedAbsencePenalty, isMemberOnDate, monthDays, monthlyCreditPointCents, monthlyPointsSpentOnCredits, rulesFor, scorePenaltyMultiplier, today, uid, usesFixedAttendancePenalties, weekId, type Club, type Member } from "./club";
import { bulletinRichText, normalizeBulletinRichDocument, type BulletinRichDocument } from "./bulletin-rich";
import { bulletinScoreActivities, bulletinScoreLabel } from "./bulletin-score";
import { committeeKinds, committeeLabels, committeeScoreLabel, isCommitteeKind, type CommitteeKind, type CommitteePoints } from "./committees";
import {
  activeRatedActivities, activeScoreCriteria, isPeerSupportBeforeRestoration, isRatedActivityKind, isRetiredRatedActivity,
  isScoreCriterionId, retiredScoreCriteriaKey, retiredScoreCriteriaLabel,
  peerSupportReportStart, scoreCriterionNameKey, scoreCriterionNameLimit, scoreCriterionOverlaps, type RatedActivityKind,
} from "./score-criteria";
import { canChangeMonthlyScore, canChangeScoreThrough, scoreChangeCutoff, scoreChangeThrough } from "./score-deadlines";
import { formatScore } from "./score-format";
import { attendanceColumnLabels } from "./score-columns";
import { sharingSourceKey } from "./sharing-types";
import { vietnameseUppercase } from "./text-case";

export const activityLabels = {
  lecture: "Hoạt động giảng đường",
  c2: "Hoạt động C2",
  ddv: "Hỗ trợ đồng đẳng",
  project: "Hoạt động dự án",
  initiative: "Sáng kiến",
  special: "Điểm riêng",
  event: "Sự kiện",
  deduction: "Điểm trừ",
  committee: "Điểm theo ban",
} as const;
export type ActivityKind = keyof typeof activityLabels;
export const activityKinds = Object.keys(activityLabels) as ActivityKind[];
// Keep legacy kinds readable in stored records. Only these columns count in reports.
export const visibleActivityKinds = ["initiative", "ddv", "event", "committee", "special", "deduction"] as const;
export { ratedActivityKinds } from "./score-criteria";
export const manualKinds = ["initiative", "ddv", "special", "committee"] as const;
export type ManualActivityKind = (typeof manualKinds)[number] | "criterion";
export const isManualActivityKind = (kind: unknown): kind is ManualActivityKind =>
  kind === "criterion" || manualKinds.some(activeKind => activeKind === kind);
export const attendanceScoreLabel = "Điểm chuyên cần";
export const attendanceScoreMonthlyLimit = 2;
const attendanceNetPolicyFromMonth = "2026-12";
export const attendanceScoreFormula = "Điểm đổi từ hạt dẻ + điểm bài tập + điểm bảng tin − điểm đã đổi lấy hạt dẻ";
export const attendanceScoreRange = `Từ −${attendanceScoreMonthlyLimit} đến +${attendanceScoreMonthlyLimit} điểm mỗi tháng`;
export const attendanceCreditPolicy = "Đổi 5.555 hạt dẻ được 0,25 điểm mỗi lượt, tối đa 4 lượt (1 điểm) mỗi tháng.";
export const attendanceCreditSpendPolicy = "Đổi theo bội số của 0,25 điểm khi còn đủ điểm chuyên cần. Mỗi 0,25 điểm đổi được 4.500 hạt dẻ sau phí.";
export const attendanceAssignmentPolicy = "Tính theo quy định riêng của từng bài. Mặc định bài không lỗi được cộng 0,5 điểm. Khi người chấm bật Trừ điểm, mỗi lỗi bị trừ 0,25 điểm, tối đa 2,5 điểm theo số lỗi.";
type AttendanceScoreParts = {
  creditPoints: number; bulletinPoints?: number; assignmentActivityPoints?: number; attendancePointsSpent?: number;
};
function attendanceScoreSubtotal(score?: AttendanceScoreParts) {
  return Number(((score?.creditPoints ?? 0) + (score?.bulletinPoints ?? 0) +
    (score?.assignmentActivityPoints ?? 0)).toFixed(10));
}
export function attendanceScorePoints(score?: AttendanceScoreParts, month = attendanceNetPolicyFromMonth) {
  const subtotal = attendanceScoreSubtotal(score);
  const earned = month < attendanceNetPolicyFromMonth ? Math.min(attendanceScoreMonthlyLimit, subtotal) : subtotal;
  const balance = earned - (score?.attendancePointsSpent ?? 0);
  return Number(Math.max(-attendanceScoreMonthlyLimit, Math.min(attendanceScoreMonthlyLimit, balance)).toFixed(10));
}
export function attendanceScoreCapAdjustment(score: AttendanceScoreParts, month: string) {
  return Number((attendanceScorePoints(score, month) - attendanceScoreSubtotal(score) + (score.attendancePointsSpent ?? 0)).toFixed(10));
}
const reservedScoreCriterionNames = new Set([
  ...activityKinds.filter(kind => !isRatedActivityKind(kind)).map(kind => activityLabels[kind]),
  ...committeeKinds.map(committeeScoreLabel),
  retiredScoreCriteriaLabel, attendanceScoreLabel, "Điểm tích cực", "Điểm bài tập", "Trực đủ", "Vắng trực", "Vắng họp", "Đi muộn", "Có mặt", "Phiếu điểm danh",
  "Vắng trực không phép", "Vắng họp không phép", "Có mặt tại họp", "Đạt phiếu điểm danh", "Trừ đi muộn", "Thành viên", "Hạng", "MSSV",
  ...Object.values(attendanceColumnLabels), "Điểm tham gia trực", "Điểm tham gia họp",
  "Tổng điểm", "Tổng điểm tuần", "Tổng điểm tháng", "Điều chỉnh tháng", "Điều chỉnh Cupid", "Điều chỉnh Bang hội",
].map(scoreCriterionNameKey));
// Historical awards can still reference a retired committee and its rate.
type StoredCommitteeKind = CommitteeKind | "dh" | "hc";
export type CommitteeRates = Partial<Record<StoredCommitteeKind, number>>;
export type ActivityRates = Partial<Record<ActivityKind, number>>;
export const eventDescriptionLimit = 1000;
export const eventLocationLimit = 200;
export const defaultEventPoints = 0.25;
export const defaultEventLateMultiplier = 2;
export const dailyQuestEventPointLimit = 1;
export const eventQuantityPoints = (points: number, count: number) => Math.round(points * 100) * count / 100;
export function eventPointsForRounds(event: Pick<ClubEvent, "points" | "dailyQuestEvent">, count: number) {
  const points = eventQuantityPoints(event.points, count);
  return event.dailyQuestEvent ? Math.min(points, dailyQuestEventPointLimit) : points;
}
export const eventRoundQuantityLimit = 10000;
export const isEventRoundQuantity = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= eventRoundQuantityLimit;
export const eventScoringLabels = {
  single: "Tính theo 1 lượt",
  perRound: "Tính theo số lượt",
  contribution: "Tính theo đóng góp",
} as const;
export type EventScoringMode = keyof typeof eventScoringLabels;
const isEventScoringMode = (value: unknown): value is EventScoringMode =>
  typeof value === "string" && Object.hasOwn(eventScoringLabels, value);
export type ClubEvent = {
  id: string;
  name: string;
  description?: string;
  descriptionFormat?: "emphasis";
  richDescription?: BulletinRichDocument;
  location?: string;
  requiresEvidence?: boolean;
  scoringMode?: EventScoringMode;
  dailyQuestEvent?: true;
  participationMultiplier?: number;
  points: number;
  absencePointsPerRound?: number;
  lateMultiplier?: number;
  startDate: string;
  startTime?: string;
  endDate: string;
  endTime?: string;
  createdAt: string;
  createdBy: string;
  cancelledAt?: string;
  /** Legacy selection before absences were recorded from registrations. */
  supportMemberIds?: string[];
};
type MonthlyPointEdit = {
  operationId: string; at: string; actorId: string; points: number; quantity?: number; reason: string; effectiveDeduction?: number;
  cleared?: true;
};
export type PointDeduction = {
  id: string;
  memberId: string;
  week: string;
  date: string;
  time?: string;
  individual?: true;
  points: number;
  reason: string;
  personal?: true;
  eventId?: string;
  absenceRounds?: number;
  /** Per-round deduction after applying the penalty multiplier. */
  eventAbsenceRateOverride?: number;
  committee?: CommitteeKind;
  ratedScope?: RatedPointScope;
  replacesId?: string;
  createdAt: string;
  createdBy: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  monthlyPointEdits?: MonthlyPointEdit[];
};
export type ActivityRegistration = {
  id: string;
  memberId: string;
  week: string;
  date: string;
  kind: "event" | "lecture" | "c2";
  eventId?: string;
  quantity: number;
  note: string;
  status: "pending" | "confirmed" | "declined" | "withdrawn";
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  autoDeclinedAt?: number;
  decision?: string;
  registeredByMember?: boolean;
  confirmedDirectly?: true;
  supersededBy?: string;
  contributionPoints?: number;
  late?: true;
  lateRounds?: number;
  absenceRounds?: number;
  absenceReason?: string;
  absenceRecordedAt?: string;
  evidence?: {
    id: string;
    submittedAt: number;
    linkUrl?: string;
    review?: { status: "attached" | "approved" | "rejected"; at?: string; note?: string };
  };
};
export type EventRosterStatus = Exclude<ActivityRegistration["status"], "withdrawn">;
export type EventRoster = Record<string, { memberId: string; statuses: EventRosterStatus[] }[]>;

export function eventRosterForTeam(club: Club, adminIds: ReadonlySet<string>): EventRoster {
  const events = new Set((club.events ?? []).filter(event => !event.dailyQuestEvent).map(event => event.id));
  const entries = new Map<string, Map<string, Set<EventRosterStatus>>>();
  for (const row of club.activityRegistrations ?? []) {
    if (row.kind !== "event" || !row.eventId || !events.has(row.eventId) || adminIds.has(row.memberId) ||
      row.supersededBy || row.status === "withdrawn") continue;
    const event = entries.get(row.eventId) ?? new Map<string, Set<EventRosterStatus>>();
    const statuses = event.get(row.memberId) ?? new Set<EventRosterStatus>();
    statuses.add(row.status);
    event.set(row.memberId, statuses);
    entries.set(row.eventId, event);
  }
  const statusOrder: EventRosterStatus[] = ["pending", "confirmed", "declined"];
  return Object.fromEntries([...entries].map(([eventId, people]) => [eventId, [...people].map(([memberId, statuses]) =>
    ({ memberId, statuses: statusOrder.filter(status => statuses.has(status)) }))]));
}

export type ManualActivity = {
  id: string;
  memberId: string;
  week: string;
  date: string;
  time?: string;
  individual?: true;
  kind: ManualActivityKind | "project";
  quantity: number;
  points?: number;
  pointsPerOccurrence?: number;
  committee?: StoredCommitteeKind;
  criterionId?: string;
  voidedByCriterionRetirement?: true;
  note: string;
  updatedAt: string;
  updatedBy: string;
  monthlyPointEdits?: MonthlyPointEdit[];
};
export const activityStatusLabels = {
  pending: "Chờ duyệt",
  confirmed: "Tham gia",
  declined: "Không duyệt",
  withdrawn: "Đã rút đăng ký",
};
export const registrationStatusLabel = (row: ActivityRegistration) =>
  row.status === "confirmed" && row.quantity === 0 ? "Đã ghi nhận 0 lượt"
    : row.status === "declined" && row.absenceRounds ? "Vắng"
    : activityStatusLabels[row.status];
export const activityRate = (club: Club, kind: ActivityKind, date: string) =>
  rulesFor(club, date.slice(0, 7)).activities?.[kind] ?? 0;

export function restorePeerSupportCriterion(club: Club, now = new Date()) {
  if (club.peerSupportRestored) return false;
  const previouslyRetired = isRetiredRatedActivity(club, "ddv");
  club.peerSupportRestored = { previouslyRetired };
  if (previouslyRetired) delete club.retiredRatedActivities!.ddv;

  const date = today(now);
  const matchingCriteria = activeScoreCriteria(club, date).filter(criterion =>
    ["ho tro dong dang", "dong dang vien"].includes(scoreCriterionNameKey(criterion.name)));
  const latest = matchingCriteria.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn)).at(-1);
  const records = club.manualActivities ?? [];
  if (previouslyRetired) {
    for (const row of records) {
      if (row.kind === "ddv" && row.date.slice(0, 7) >= peerSupportReportStart)
        delete row.voidedByCriterionRetirement;
    }
  }
  if (latest) {
    const month = latest.startsOn.slice(0, 7);
    const rule = rulesFor(club, month);
    if ((rule.activities?.ddv ?? 0) !== latest.pointsPerOccurrence) {
      const historicRates = records.filter(row => row.kind === "ddv" && row.pointsPerOccurrence === undefined)
        .map(row => ({ row, rate: activityRate(club, "ddv", row.date) }));
      const updated = { ...rule, month, activities: { ...rule.activities, ddv: latest.pointsPerOccurrence } };
      club.rules = [...club.rules.filter(item => item.month !== month), updated].sort((a, b) => a.month.localeCompare(b.month));
      for (const { row, rate } of historicRates) {
        if (activityRate(club, "ddv", row.date) !== rate) row.pointsPerOccurrence = rate;
      }
    }
    const criteriaById = new Map(matchingCriteria.map(criterion => [criterion.id, criterion]));
    for (const row of records) {
      if (row.kind !== "criterion" || !row.criterionId || row.date.slice(0, 7) < peerSupportReportStart) continue;
      const criterion = criteriaById.get(row.criterionId);
      if (!criterion || row.date < criterion.startsOn) continue;
      row.kind = "ddv";
      row.pointsPerOccurrence = criterion.pointsPerOccurrence;
      delete row.criterionId;
    }
    for (const criterion of matchingCriteria) criterion.retiredOn = date;
  }
  if (previouslyRetired || latest) club.logs.unshift({
    at: now.toISOString(), actor: "Hệ thống", text: "Khôi phục mục Hỗ trợ đồng đẳng từ tháng 11/2026",
  });
  return true;
}

const committeeRate = (club: Club, committee: StoredCommitteeKind, date: string) =>
  rulesFor(club, date.slice(0, 7)).committees?.[committee] ?? 0;
export const eventForActivity = (club: Club, row: { kind: ActivityKind | "criterion"; eventId?: string }) =>
  row.kind === "event" ? club.events?.find(event => event.id === row.eventId) : undefined;
export function eventStartsAt(event: Pick<ClubEvent, "startDate" | "startTime">) {
  return Date.parse(`${event.startDate}T${event.startTime || "00:00"}:00+07:00`);
}

export function eventEndsAt(event: Pick<ClubEvent, "endDate" | "endTime">) {
  return event.endTime ? Date.parse(`${event.endDate}T${event.endTime}:00+07:00`)
    : Date.parse(`${addDays(event.endDate, 1)}T00:00:00+07:00`);
}

export const isEventOpen = (event: ClubEvent, current: string | Date) =>
  !event.cancelledAt && (typeof current === "string" ? event.endDate >= current : current.getTime() < eventEndsAt(event));

export function removeWithdrawnEventRegistrations(club: Club) {
  const rows = club.activityRegistrations;
  if (!rows?.some(row => row.kind === "event" && row.status === "withdrawn" && !row.supersededBy)) return false;
  club.activityRegistrations = rows.filter(row => row.kind !== "event" || row.status !== "withdrawn" || row.supersededBy);
  return true;
}

export function settleEndedEventRegistrations(club: Club, now = Date.now(), eventId?: string) {
  const events = new Map((club.events ?? []).filter(event => !event.cancelledAt && (!eventId || event.id === eventId))
    .map(event => [event.id, eventEndsAt(event)]));
  let changed = false;
  for (const row of club.activityRegistrations ?? []) {
    if (row.kind !== "event" || !row.eventId || row.supersededBy) continue;
    const endedAt = events.get(row.eventId);
    if (endedAt === undefined || !Number.isFinite(endedAt)) continue;
    if (row.status === "pending" && now >= endedAt) {
      row.status = "declined";
      row.autoDeclinedAt = endedAt;
      row.decision = "Sự kiện đã kết thúc khi lượt này còn chờ duyệt";
      changed = true;
    } else if (row.status === "declined" && row.autoDeclinedAt !== undefined && now < endedAt) {
      row.status = "pending";
      delete row.autoDeclinedAt;
      delete row.decision;
      changed = true;
    }
  }
  return changed;
}

export function compareEventEnd(a: ClubEvent, b: ClubEvent) {
  return a.endDate.localeCompare(b.endDate) ||
    (a.endTime || "23:59").localeCompare(b.endTime || "23:59") ||
    a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id);
}
export function eventScheduleLabel(
  { startDate, startTime, endDate, endTime }: Pick<ClubEvent, "startDate" | "startTime" | "endDate" | "endTime">,
) {
  const date = dateLabel(startDate, true);
  if (startDate !== endDate) {
    const from = startTime ? `${date} ${startTime}` : date;
    const until = dateLabel(endDate, true) + (endTime ? ` ${endTime}` : "");
    return `${from} – ${until}`;
  }
  if (startTime && endTime) return `${date} · ${startTime} – ${endTime}`;
  if (startTime) return `${date} · Bắt đầu ${startTime}`;
  if (endTime) return `${date} · Kết thúc ${endTime}`;
  return date;
}
export const canAttendEvent = (member: Member, event: ClubEvent) =>
  (member.active || !!member.left) && isMemberOnDate(member, event.endDate);
export const allowsMultipleEventRounds = (event?: Pick<ClubEvent, "scoringMode" | "participationMultiplier">) =>
  !!event && event.scoringMode === undefined && event.participationMultiplier !== undefined;
export const canChangeEventScores = (event: Pick<ClubEvent, "endDate">, now?: Date) =>
  canChangeScoreThrough(event.endDate, now);

export const eventScoreLockedMessage = (event: Pick<ClubEvent, "endDate">) =>
  `Sự kiện đã chốt điểm. Hạn duyệt và chỉnh điểm là hết ngày ${dateLabel(scoreChangeThrough(event.endDate), true)} theo giờ Việt Nam.`;

export const eventEvidenceUploadExpiry = (event: Pick<ClubEvent, "endDate">) =>
  Date.parse(addDays(event.endDate, 3) + "T00:00:00+07:00");

export const eventEvidenceExpiry = (event: Pick<ClubEvent, "endDate">) => scoreChangeCutoff(event.endDate);

type EventHistory = {
  events?: ClubEvent[];
  activityRegistrations?: ActivityRegistration[];
  registrations?: ActivityRegistration[];
  pointDeductions?: PointDeduction[];
};

export function eraseEventFromHistory(history: EventHistory, eventId: string) {
  const photoIds: string[] = [];
  if (history.events) history.events = history.events.filter(event => event.id !== eventId);
  if (history.pointDeductions) history.pointDeductions = history.pointDeductions.filter(row => row.eventId !== eventId);
  for (const field of ["activityRegistrations", "registrations"] as const) {
    if (!history[field]) continue;
    history[field] = history[field].filter(row => {
      if (row.kind !== "event" || row.eventId !== eventId) return true;
      if (row.evidence && !row.evidence.linkUrl) photoIds.push(row.evidence.id);
      return false;
    });
  }
  return photoIds;
}

type ActivityPointRow = {
  kind: ActivityKind | "criterion"; date: string; id?: string; memberId?: string; eventId?: string; points?: number;
  committee?: StoredCommitteeKind; contributionPoints?: number; criterionId?: string; pointsPerOccurrence?: number; source?: "bulletin";
  personal?: true;
  monthlyPointEdits?: MonthlyPointEdit[];
  ratedScope?: RatedPointScope;
  absenceRounds?: number;
  eventAbsenceRateOverride?: number;
};

function eventRoundCents(event: Pick<ClubEvent, "points" | "participationMultiplier">, round: number) {
  if (event.points === 0) return 0;
  const cents = Math.round(event.points * 100) * (event.participationMultiplier ?? 1) ** (round - 1);
  return Math.round(cents + cents * Number.EPSILON);
}

export function eventRounds(club: Club, eventId: string, memberId: string) {
  return memberEventRegistrations(club, eventId, memberId).filter(row => !row.supersededBy && row.status === "confirmed");
}

export function memberEventRegistrations(club: Club, eventId: string, memberId: string) {
  return (club.activityRegistrations ?? []).filter(row =>
    row.kind === "event" && row.eventId === eventId && row.memberId === memberId);
}

function recordedEventAbsence(club: Club, eventId: string, memberId: string) {
  return club.pointDeductions?.find(row => row.eventId === eventId && row.memberId === memberId && !row.cancelledAt);
}

export function eventAbsenceDeduction(club: Club, eventId: string, memberId: string) {
  const saved = recordedEventAbsence(club, eventId, memberId);
  const event = club.events?.find(item => item.id === eventId);
  if (saved || !event) return saved;
  const rows = memberEventRegistrations(club, eventId, memberId);
  if (!eventRoundRegistration(rows)?.absenceRecordedAt &&
      club.pointDeductions?.some(row => row.eventId === eventId && row.memberId === memberId)) return;
  return eventAbsenceFromRounds(event, rows);
}

export function eventAbsenceRate(event: ClubEvent) {
  return usesFixedAttendancePenalties(event.endDate) ? fixedAbsencePenalty : event.absencePointsPerRound ?? 0;
}

export function canEditEventAbsenceRounds(event: ClubEvent, row: ActivityRegistration, rows: readonly ActivityRegistration[], now = Date.now()) {
  if (row.id !== eventRoundRegistration(rows)?.id || row.status === "withdrawn" || row.supersededBy) return false;
  if (event.scoringMode === "perRound" && usesFixedAttendancePenalties(event.endDate)) {
    return row.status === "confirmed" || (now >= eventStartsAt(event) && hasMemberEventRegistration(rows));
  }
  return hasMemberEventRegistration(rows) && now >= eventStartsAt(event);
}

function eventAbsenceFromRounds(event: ClubEvent, rows: readonly ActivityRegistration[]): PointDeduction | undefined {
  if (event.cancelledAt || event.dailyQuestEvent) return;
  const row = eventRoundRegistration(rows.filter(item => item.status !== "withdrawn"));
  if (!row?.absenceRounds) return;
  const absenceRounds = row.absenceRounds;
  return {
    id: `auto-absence-${row.id}`, eventId: event.id, memberId: row.memberId,
    week: weekId(event.endDate), date: event.endDate, time: event.endTime, absenceRounds,
    points: eventQuantityPoints(eventAbsenceRate(event), absenceRounds),
    reason: `Vắng sự kiện ${event.name} · ${absenceRounds} lượt${row.absenceReason ? " · " + row.absenceReason : ""}`,
    createdAt: row.absenceRecordedAt ?? row.reviewedAt ?? event.endDate + "T" + (event.endTime ?? "23:59") + ":00+07:00", createdBy: "",
  };
}

function eventAbsencesFromRounds(club: Club) {
  const tracked = new Map<string, boolean>();
  for (const row of club.pointDeductions ?? []) {
    if (!row.eventId) continue;
    const key = `${row.eventId}:${row.memberId}`;
    tracked.set(key, !row.cancelledAt || tracked.get(key) === true);
  }
  const events = new Map((club.events ?? []).filter(event => !event.cancelledAt && !event.dailyQuestEvent && eventAbsenceRate(event) > 0)
    .map(event => [event.id, event]));
  const groups = new Map<string, ActivityRegistration[]>();
  for (const row of club.activityRegistrations ?? []) {
    if (!row.eventId || !events.has(row.eventId)) continue;
    const key = `${row.eventId}:${row.memberId}`;
    if (tracked.get(key)) continue;
    const rows = groups.get(key) ?? [];
    if (!rows.length) groups.set(key, rows);
    rows.push(row);
  }
  return [...groups].flatMap(([key, rows]) => {
    const event = events.get(rows[0].eventId!)!;
    if (tracked.has(key) && !eventRoundRegistration(rows)?.absenceRecordedAt) return [];
    const absence = eventAbsenceFromRounds(event, rows);
    return absence?.points ? [absence] : [];
  });
}

export function hasMemberEventRegistration(rows: readonly ActivityRegistration[]) {
  return rows.some(row => !row.supersededBy && row.status !== "withdrawn") &&
    rows.some(row => row.status !== "withdrawn" && (row.registeredByMember ?? !row.confirmedDirectly));
}

// Build from the fields shared by the admin view and storage. Notes and proof
// links can be changed or redacted during view projection.
export function eventMemberResultVersion(event: ClubEvent, rows: readonly ActivityRegistration[]) {
  return JSON.stringify([
    event.id, event.startDate, event.startTime, event.endDate, event.endTime, event.scoringMode, event.points, event.participationMultiplier,
    !!event.requiresEvidence, event.cancelledAt, event.absencePointsPerRound, event.lateMultiplier,
    [...rows].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(row => [
      row.id, row.status, row.quantity, row.contributionPoints, row.submittedAt, row.reviewedAt,
      row.reviewedBy, row.autoDeclinedAt, row.confirmedDirectly, row.supersededBy, row.evidence?.id, row.evidence?.submittedAt,
      row.late, row.lateRounds, row.absenceRounds, row.absenceReason, row.absenceRecordedAt,
      row.evidence?.review?.status, row.evidence?.review?.at,
    ]),
  ]);
}

export function hasEventCorrectionEvidence(rows: readonly ActivityRegistration[]) {
  return rows.some(row => row.status !== "withdrawn" && (row.evidence || row.confirmedDirectly));
}

export function recordedEventQuantity(rows: readonly ActivityRegistration[]) {
  return rows.reduce((total, row) => total + (!row.supersededBy && row.status === "confirmed" ? row.quantity : 0), 0);
}

export function eventAbsenceReady(event: ClubEvent, rows: readonly ActivityRegistration[], now = Date.now()) {
  return now >= eventEndsAt(event) || (now >= eventStartsAt(event) &&
    rows.some(row => !row.supersededBy && row.status === "confirmed" && row.quantity === 0));
}

export function eventRoundRegistration(rows: readonly ActivityRegistration[]) {
  const active = rows.filter(row => !row.supersededBy);
  return active.find(row => row.status === "confirmed")
    ?? active.find(row => row.status === "pending" && row.evidence)
    ?? active.find(row => row.status === "pending")
    ?? active.find(row => row.status === "declined")
    ?? active[0];
}

function checkEventPointsFit(event: Pick<ClubEvent, "points" | "participationMultiplier">, count: number) {
  if (event.participationMultiplier === undefined) return;
  let cents = 0;
  for (let round = 1; round <= count; round++) {
    cents += eventRoundCents(event, round);
    requireValue(Number.isSafeInteger(cents), "Điểm của sự kiện vượt giới hạn tính toán. Hãy giảm điểm hoặc hệ số nhân.");
  }
}

export function activityUnitPoints(club: Club, row: ActivityPointRow) {
  const member = row.memberId ? club.members.find(member => member.id === row.memberId) : undefined;
  if (member?.role === "admin") return 0;
  if (row.kind === "criterion") {
    const criterion = club.scoreCriteria?.find(item => item.id === row.criterionId);
    return criterion && scoreCriterionOverlaps(criterion, row.date, row.date) ? criterion.pointsPerOccurrence : 0;
  }
  if (row.kind === "committee") {
    // Older records store only the selected ban and use its historical rate.
    return row.points ?? (row.committee ? committeeRate(club, row.committee, row.date) : 0);
  }
  if (row.kind === "special" && row.points !== undefined) return row.points;
  if (row.kind === "ddv" && row.pointsPerOccurrence !== undefined) return row.pointsPerOccurrence;
  if (row.kind === "deduction") {
    if (row.source === "bulletin") return -1;
    if (row.eventId) {
      if (!club.events?.some(event => event.id === row.eventId && !event.cancelledAt)) return 0;
      if (row.eventAbsenceRateOverride !== undefined) return -row.eventAbsenceRateOverride || 0;
    }
    const rule = rulesFor(club, row.date.slice(0, 7));
    return -scorePenaltyMultiplier(member, row.date, rule.executivePenaltyMultiplier);
  }
  if (row.kind === "event") {
    const event = eventForActivity(club, row);
    if (!event || event.cancelledAt) return 0;
    if (event.scoringMode === "contribution") return row.contributionPoints ?? 0;
    if (event.scoringMode || event.participationMultiplier === undefined || !row.memberId || !row.id) return event.points;
    const round = eventRounds(club, event.id, row.memberId).findIndex(approved => approved.id === row.id) + 1;
    return round > 0 ? eventRoundCents(event, round) / 100 : event.points;
  }
  return activityRate(club, row.kind, row.date);
}

export function activityPointsFor(club: Club, row: ActivityPointRow & { quantity: number }) {
  if (row.kind === "deduction" && row.eventId && row.eventAbsenceRateOverride !== undefined) {
    return eventQuantityPoints(activityUnitPoints(club, row), row.absenceRounds ?? (row.quantity > 0 ? 1 : 0)) || 0;
  }
  if (row.kind === "deduction" && row.eventId && usesFixedAttendancePenalties(row.date)) {
    return activityUnitPoints(club, row) * eventQuantityPoints(fixedAbsencePenalty, row.absenceRounds ?? (row.quantity > 0 ? 1 : 0)) || 0;
  }
  const effectiveDeduction = row.monthlyPointEdits?.at(-1)?.effectiveDeduction;
  if (row.kind === "deduction" && effectiveDeduction !== undefined) return -effectiveDeduction || 0;
  const unit = activityUnitPoints(club, row);
  if ((row.kind === "committee" || row.kind === "special") && row.points !== undefined) return unit;
  if (row.kind === "event") {
    const points = eventQuantityPoints(unit, row.quantity);
    const event = eventForActivity(club, row);
    const rowId = row.id;
    if (!points || !event?.dailyQuestEvent || !row.memberId || !rowId) return points;
    const earlier = eventRounds(club, event.id, row.memberId)
      .filter(approved => approved.date < row.date || (approved.date === row.date && approved.id < rowId));
    const before = recordedEventQuantity(earlier);
    return eventPointsForRounds(event, before + row.quantity) - eventPointsForRounds(event, before);
  }
  return row.kind === "criterion" ? eventQuantityPoints(unit, row.quantity) : row.quantity * unit;
}

export function eventLateRounds(row: ActivityRegistration) {
  if (row.status !== "confirmed" || row.supersededBy || row.quantity <= 0) return 0;
  return Math.min(row.quantity, row.lateRounds ?? (row.late ? 1 : 0));
}

export function canSetEventLate(event: ClubEvent, row: ActivityRegistration) {
  return row.status === "confirmed" && row.quantity > 0 || !event.requiresEvidence;
}

export function eventLatePenalty(club: Club, row: ActivityRegistration) {
  const event = eventForActivity(club, row);
  const late = eventLateRounds(row);
  if (!late || !event || event.cancelledAt || event.dailyQuestEvent) return 0;
  const rule = rulesFor(club, row.date.slice(0, 7));
  const member = club.members.find(member => member.id === row.memberId);
  const multiplier = scorePenaltyMultiplier(member, row.date, rule.executivePenaltyMultiplier);
  const base = usesFixedAttendancePenalties(row.date) ? eventQuantityPoints(rule.D, late)
    : Math.round(Math.max(0, activityPointsFor(club, row)) * (event.lateMultiplier ?? defaultEventLateMultiplier) * 100) / 100;
  return base * multiplier;
}

export function activeScoreCommittee(committee?: StoredCommitteeKind): CommitteeKind | undefined {
  return committee === "dh" ? "cs" : isCommitteeKind(committee) ? committee : undefined;
}

export function activityName(club: Club, row: Pick<ActivityPointRow, "kind" | "eventId" | "committee" | "criterionId" | "source" | "ratedScope" | "personal"> &
  Partial<Pick<ActivityPointRow, "date">>) {
  if (row.source === "bulletin") return bulletinScoreLabel;
  const { kind, criterionId } = scoreCategory(row);
  if (isRetiredRatedActivity(club, kind) || (row.date && isPeerSupportBeforeRestoration(club, kind, row.date))) return retiredScoreCriteriaLabel;
  if (kind === "criterion") {
    const criterion = club.scoreCriteria?.find(item => item.id === criterionId);
    return criterion?.retiredOn !== undefined ? retiredScoreCriteriaLabel : criterion?.name ?? "Tiêu chí tính điểm";
  }
  if (kind === "committee" || kind === "deduction") {
    const committee = activeScoreCommittee(row.committee);
    if (committee) return committeeLabels[committee];
    if (kind === "deduction" && row.personal) return activityLabels.special;
  }
  if (kind === "event") return eventForActivity(club, row)?.name ?? "Sự kiện";
  return activityLabels[kind];
}

export function editableManualActivities(
  club: Club, memberId: string, period: { week: string } | { month: string }, kind: ManualActivityKind,
  locked: ReadonlySet<string>, criterionId?: string,
) {
  if (isRetiredRatedActivity(club, kind)) return [];
  return (club.manualActivities ?? []).filter(row => row.memberId === memberId && row.kind === kind &&
    ("month" in period ? row.date.startsWith(period.month + "-") : row.week === period.week) &&
    (row.kind !== "criterion" || row.criterionId === criterionId) &&
    !row.monthlyPointEdits && !row.individual && !locked.has(sharingSourceKey("manual", row.id)));
}

export type MonthlyPointMode = "add" | "deduct";
type RatedPointScope = RatedActivityKind | `criterion:${string}`;
export type MonthlyPointScope = CommitteeKind | RatedPointScope | "personal" | "";
export type MonthlyPointBatchRow = { memberId: string; expectedRevision: string } & (
  { amount: number; reason: string; clear?: false } | { clear: true; amount?: never; reason?: never }
);
export const monthlyPointBatchLimit = 500;
export const criterionPointScope = (id: string) => `criterion:${id}` as const;
const pointScopeCriterionId = (value: unknown) =>
  typeof value === "string" && value.startsWith("criterion:") ? value.slice("criterion:".length) : undefined;
export const isRatedPointScope = (value: unknown): value is RatedPointScope =>
  isRatedActivityKind(value) || isScoreCriterionId(pointScopeCriterionId(value));

function scoreCategory({ kind, criterionId, ratedScope }: Pick<ActivityPointRow, "kind" | "criterionId" | "ratedScope">) {
  if (kind !== "deduction" || !ratedScope) return { kind, criterionId };
  return isRatedActivityKind(ratedScope) ? { kind: ratedScope, criterionId: undefined }
    : { kind: "criterion" as const, criterionId: pointScopeCriterionId(ratedScope) };
}

export function monthlyPointScope(row: {
  kind?: string; committee?: StoredCommitteeKind; eventId?: string; individual?: boolean; source?: string;
  criterionId?: string; ratedScope?: RatedPointScope; personal?: boolean;
}): MonthlyPointScope | undefined {
  if (row.eventId || row.individual || row.source) return;
  const kind = row.kind ?? "deduction";
  if (kind === "deduction" && row.ratedScope) return row.ratedScope;
  if (isRatedActivityKind(kind)) return kind;
  if (kind === "criterion" && isScoreCriterionId(row.criterionId)) return criterionPointScope(row.criterionId);
  if (!row.committee && kind === "special") return "personal";
  if (!row.committee && kind === "deduction") return row.personal ? "personal" : "";
  if (kind === "committee" || kind === "deduction") return activeScoreCommittee(row.committee);
}

export function pointRecordedAt(row: {
  date: string; updatedAt?: string; createdAt?: string; monthlyPointEdits?: MonthlyPointEdit[];
}) {
  return row.monthlyPointEdits?.at(-1)?.at || row.updatedAt || row.createdAt || row.date + "T00:00:00+07:00";
}

export function monthlyPointsFor(club: Club, memberId: string, month: string, mode: MonthlyPointMode, scope: MonthlyPointScope = "") {
  const candidates: (ManualActivity | PointDeduction)[] = mode === "add"
    ? (club.manualActivities ?? []).filter(row => (row.quantity > 0 || row.monthlyPointEdits) && !row.voidedByCriterionRetirement)
    : (club.pointDeductions ?? []).filter(row => !row.cancelledAt);
  const bucket = mode === "add" && scope === "" ? "personal" : scope;
  const rows = candidates.filter(row => row.memberId === memberId && row.date.startsWith(month + "-") && monthlyPointScope(row) === bucket);
  const statement = rows.find(row => row.monthlyPointEdits);
  const lastEdit = statement?.monthlyPointEdits?.at(-1);
  const active = statement ? lastEdit?.cleared ? [] : [statement] : rows;
  const latest = active.reduce<(typeof rows)[number] | undefined>((recent, row) =>
    !recent || Date.parse(pointRecordedAt(row)) >= Date.parse(pointRecordedAt(recent)) ? row : recent, undefined);
  const pointsFor = (row: (typeof rows)[number]) => "kind" in row ? activityPointsFor(club, row) : row.points;
  const points = Number(active.reduce((total, row) => total + pointsFor(row), 0).toFixed(10));
  const quantity = active.reduce((total, row) => total + ("quantity" in row ? row.quantity : 0), 0);
  const applied = mode === "deduct" ? -Number(active.reduce((total, row) => total +
    ("reason" in row ? activityPointsFor(club, { ...row, kind: "deduction", quantity: row.points }) : 0), 0).toFixed(10)) || 0 : points;
  const revision = lastEdit?.operationId ??
    JSON.stringify(rows.map(row => [row.id, row.date, pointRecordedAt(row), pointsFor(row),
      ...(isRatedPointScope(scope) && "quantity" in row ? [row.quantity] : [])]));
  return {
    points, quantity, applied, revision, statement, hasSaved: latest !== undefined, recordedAt: latest && pointRecordedAt(latest),
    reason: latest ? ("reason" in latest ? latest.reason : latest.note) : "",
  };
}

function requireUnconsolidatedPoints(club: Club, memberId: string, date: string, mode: MonthlyPointMode, scope: MonthlyPointScope | undefined) {
  if (scope !== undefined) {
    requireValue(!monthlyPointsFor(club, memberId, date.slice(0, 7), mode, scope).statement,
      "Cập nhật tổng điểm trong mục " + (isCommitteeKind(scope) ? committeeScoreLabel(scope) : scope === "personal" ? activityLabels.special : "Điểm chung") + ".");
  }
}

export function creditedActivities(club: Club) {
  const eventIds = new Set((club.events ?? []).filter(event => !event.cancelledAt).map(event => event.id));
  const criteria = new Map((club.scoreCriteria ?? []).map(criterion => [criterion.id, criterion]));
  return [
    ...(club.activityRegistrations ?? []).filter(r => r.kind === "event" && !r.supersededBy && r.status === "confirmed" && eventIds.has(r.eventId ?? "")),
    ...(club.manualActivities ?? []).filter(row => {
      if (!isManualActivityKind(row.kind) || (row.quantity <= 0 && !row.monthlyPointEdits) || row.voidedByCriterionRetirement) return false;
      if (row.kind !== "criterion") return true;
      const criterion = row.criterionId && isScoreCriterionId(row.criterionId) ? criteria.get(row.criterionId) : undefined;
      return !!criterion && scoreCriterionOverlaps(criterion, row.date, row.date);
    }),
    ...[...(club.pointDeductions ?? []), ...eventAbsencesFromRounds(club)].filter(r => !r.cancelledAt && (!r.eventId || (r.points > 0 && eventIds.has(r.eventId))))
      .map(r => ({ ...r, kind: "deduction" as const, quantity: r.points })),
    ...bulletinScoreActivities(club),
  ];
}
export type CreditedActivity = ReturnType<typeof creditedActivities>[number];
export type ActivityScoreIndex = ReadonlyMap<string, readonly CreditedActivity[]>;

export function isMonthlyPointEntry(row: CreditedActivity): row is CreditedActivity & { monthlyPointEdits: MonthlyPointEdit[] } {
  return "monthlyPointEdits" in row && !!row.monthlyPointEdits;
}

export function creditedActivitiesForMonth(rows: readonly CreditedActivity[], month: string) {
  const inMonth = rows.filter(row => row.date.startsWith(month + "-"));
  const key = (row: CreditedActivity) => {
    const scope = monthlyPointScope(row);
    return scope === undefined ? undefined : `${row.memberId}:${row.kind}:${scope}`;
  };
  const statements = new Set(inMonth.filter(isMonthlyPointEntry).map(key));
  statements.delete(undefined);
  if (!statements.size) return inMonth;
  // A cleared total still supersedes the old dated entries in the same scope.
  return inMonth.filter(row => isMonthlyPointEntry(row) ? !row.monthlyPointEdits.at(-1)?.cleared : !statements.has(key(row)));
}
export function indexActivityScores(club: Club, includeUnsettledBulletin = true): ActivityScoreIndex {
  const members = new Map<string, ReturnType<typeof creditedActivities>>();
  for (const row of creditedActivities(club)) {
    if (!includeUnsettledBulletin && "provisional" in row && row.provisional) continue;
    const rows = members.get(row.memberId);
    if (rows) rows.push(row);
    else members.set(row.memberId, [row]);
  }
  return members;
}

export function activityScoreFor(club: Club, memberId: string, period: string, weekly = false, weekFilter?: string,
  index?: ActivityScoreIndex) {
  const counts = Object.fromEntries(activityKinds.map((kind) => [kind, 0])) as Record<ActivityKind, number>;
  const points = { ...counts };
  const committeePoints: CommitteePoints = {};
  const criterionCounts: Record<string, number> = {};
  const criterionPoints: Record<string, number> = {};
  let bulletinPoints = 0;
  let eventLateCount = 0;
  let eventLatePoints = 0;
  const retiredCriteria = new Set(club.scoreCriteria?.filter(criterion => criterion.retiredOn !== undefined).map(criterion => criterion.id));
  const admin = club.members.some(member => member.id === memberId && member.role === "admin");
  const entries = admin ? [] : index ? index.get(memberId) ?? [] : creditedActivities(club).filter(row => row.memberId === memberId);
  const rows = weekly || weekFilter ? entries.filter(row => !isMonthlyPointEntry(row)) : creditedActivitiesForMonth(entries, period);
  for (const row of rows) {
    if ((weekFilter && row.week !== weekFilter) || row.memberId !== memberId || (weekly ? row.week !== period : row.date.slice(0, 7) !== period)) continue;
    const value = activityPointsFor(club, row);
    if (row.kind === "event" && "status" in row) {
      eventLateCount += eventLateRounds(row);
      eventLatePoints += eventLatePenalty(club, row);
    }
    if ("source" in row && row.source === "bulletin") {
      bulletinPoints += value;
      continue;
    }
    const category = scoreCategory(row);
    const ratedDeduction = row.kind === "deduction" && category.kind !== "deduction";
    if (category.kind === "criterion" || isRetiredRatedActivity(club, category.kind) || isPeerSupportBeforeRestoration(club, category.kind, row.date)) {
      const criterionId = category.kind === "criterion" ? category.criterionId : undefined;
      const id = criterionId && !retiredCriteria.has(criterionId) ? criterionId : retiredScoreCriteriaKey;
      criterionCounts[id] = (criterionCounts[id] ?? 0) + (ratedDeduction ? 0 : row.quantity);
      criterionPoints[id] = Number(((criterionPoints[id] ?? 0) + value).toFixed(10));
      continue;
    }
    const committee = row.kind === "committee" && "committee" in row ? activeScoreCommittee(row.committee) : undefined;
    const kind = category.kind;
    if (committee) committeePoints[committee] = Number(((committeePoints[committee] ?? 0) + value).toFixed(10));
    const count = ratedDeduction ? 0 : kind === "deduction" ? -value : kind === "special" || kind === "committee" ? value : row.quantity;
    counts[kind] = Number((counts[kind] + count).toFixed(10));
    points[kind] = Number((points[kind] + value).toFixed(10));
  }
  let creditPoints = 0;
  const creditWeek = weekly ? period : weekFilter;
  if (!admin && creditWeek) {
    const start = Date.parse(creditWeek + "T00:00:00+07:00");
    const end = Date.parse(addDays(creditWeek, 7) + "T00:00:00+07:00");
    creditPoints = (club.games?.exchangeReceipts ?? []).reduce((points, row) =>
      "pointCents" in row && row.refundedAt === undefined && row.resetAt === undefined && row.memberId === memberId && row.at >= start && row.at < end &&
        (weekly || row.month === period) ? points + row.pointCents : points, 0) / 100;
  }
  const attendancePointsSpent = !admin && !weekly && !weekFilter ? monthlyPointsSpentOnCredits(club, memberId, period) : 0;
  if (!admin && !weekly && !weekFilter) {
    creditPoints = monthlyCreditPointCents(club, memberId, period) / 100;
  }
  const activityTotal = [...Object.values(points), ...Object.values(criterionPoints)].reduce((sum, n) => sum + n,
    creditPoints + bulletinPoints - attendancePointsSpent);
  return {
    activityCounts: counts, activityPoints: points, criterionCounts, criterionPoints, creditPoints, eventLateCount, eventLatePoints,
    ...(bulletinPoints ? { bulletinPoints } : {}),
    ...(attendancePointsSpent ? { attendancePointsSpent } : {}),
    ...(Object.keys(committeePoints).length ? { committeePoints } : {}),
    activityTotal: Number(activityTotal.toFixed(10)),
  };
}
function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function requireEditableEventScores(event: Pick<ClubEvent, "endDate">, now = Date.now()) {
  requireValue(canChangeEventScores(event, new Date(now)), eventScoreLockedMessage(event));
}
const text = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
function eventDescriptionFields(data: Record<string, unknown>, previous?: ClubEvent) {
  const { richDescription: postedRich, descriptionFormat: postedFormat } = data;
  requireValue(postedFormat === undefined || postedFormat === "emphasis", "Định dạng mô tả không hợp lệ.");

  const preserveRich = postedRich === undefined && postedFormat === undefined &&
    (data.description === undefined || data.description === previous?.description);
  const parsedRich = postedRich != null ? normalizeBulletinRichDocument(postedRich, eventDescriptionLimit) : undefined;
  requireValue(postedRich == null || parsedRich, `Mô tả sự kiện có định dạng không hợp lệ hoặc vượt quá ${eventDescriptionLimit} ký tự.`);
  const richDescription = preserveRich ? previous?.richDescription : parsedRich;
  const description = richDescription ? bulletinRichText(richDescription).trim()
    : previous && data.description === undefined ? previous.description ?? "" : text(data.description, eventDescriptionLimit);
  const descriptionFormat = richDescription ? undefined : postedFormat ?? previous?.descriptionFormat;
  return { description, descriptionFormat, richDescription };
}
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(date)) && new Date(date + "T12:00:00Z").toISOString().slice(0, 10) === date;
const optionalTime = (value: unknown): value is string =>
  typeof value === "string" && (value === "" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
function manualPointTime(value: unknown, previous?: string) {
  requireValue(value === undefined || optionalTime(value), "Giờ thực tế không hợp lệ.");
  return value === undefined ? previous : value || undefined;
}
function quantity(value: unknown, min: number) {
  requireValue(isEventRoundQuantity(value) && value >= min,
    `Số lượt phải là số nguyên từ ${min} đến 10.000.`);
  return value;
}
export const isPointAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000 &&
  Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
function pointAmount(value: unknown, message: string) {
  requireValue(isPointAmount(value), message);
  return value;
}
export const eventContributionError = "Nhập điểm đóng góp từ 0 đến 100.000, tối đa 2 chữ số thập phân.";
function requireEditablePointsWeek(week: string) {
  requireValue(canEditWeeklyScore(week), "Điểm tuần này đã khóa hoặc chưa đến hạn mở theo giờ Việt Nam.");
}
function datedWeek(club: Club, member: Member, data: Record<string, unknown>) {
  const { week, date } = data;
  requireValue(typeof week === "string" && club.weeks.some((w) => w.id === week), "Tuần hoạt động không hợp lệ.");
  requireEditablePointsWeek(week);
  requireValue(typeof date === "string" && validDate(date) && date >= week && date <= addDays(week, 6),
    "Ngày hoạt động phải nằm trong tuần đang chọn.");
  requireValue(isMemberOnDate(member, date), "Thành viên chưa hoạt động tại ngày này.");
  return { week, date };
}

function requireEditablePointsMonth(month: unknown): asserts month is string {
  requireValue(typeof month === "string" && canChangeMonthlyScore(month), "Tháng này đã khóa hoặc chưa mở ghi điểm theo giờ Việt Nam.");
}

function datedPoints(club: Club, member: Member, data: Record<string, unknown>) {
  const { month, date } = data;
  if (month === undefined) return { ...datedWeek(club, member, data), month: undefined };
  requireEditablePointsMonth(month);
  requireValue(typeof date === "string" && validDate(date) && date.startsWith(month + "-"),
    "Ngày ghi nhận phải nằm trong tháng đang chọn.");
  requireValue(isMemberOnDate(member, date), "Thành viên chưa hoạt động tại ngày này.");
  return { week: weekId(date), date, month };
}

function saveMonthlyPoints(club: Club, me: Member, data: Record<string, unknown>, log: (message: string) => void) {
  const { month, mode, operationId, expectedRevision, scope = data.committee ?? "" } = data;
  requireEditablePointsMonth(month);
  requireValue(mode === "add" || mode === "deduct", "Chọn cộng hoặc trừ điểm.");
  requireValue(scope === "" || scope === "personal" || isCommitteeKind(scope) || isRatedPointScope(scope), "Chọn phạm vi điểm hợp lệ.");
  requireValue(mode !== "deduct" || !isRatedPointScope(scope), "Chọn trừ điểm chung, theo ban hoặc điểm riêng.");
  const committee = isCommitteeKind(scope) ? scope : undefined;
  const ratedScope = isRatedPointScope(scope) ? scope : undefined;
  const criterionId = pointScopeCriterionId(ratedScope);
  const ratedKind = isRatedActivityKind(ratedScope) ? ratedScope : criterionId ? "criterion" : undefined;
  const isCount = mode === "add" && !!ratedKind;
  const member = club.members.find(row => row.id === data.memberId && row.role === "member");
  requireValue(member, "Không tìm thấy thành viên.");
  const clear = data.clear === true;
  requireValue((data.clear === undefined || typeof data.clear === "boolean") &&
    (!clear || data.points === undefined && data.quantity === undefined), "Thao tác xóa điểm không hợp lệ.");
  const amount = clear ? 0 : isCount ? quantity(data.quantity, 0)
    : pointAmount(data.points, "Nhập tổng điểm từ 0 đến 100.000, tối đa hai chữ số thập phân.");
  requireValue(typeof operationId === "string" && /^[\w-]{8,80}$/.test(operationId), "Mã cập nhật không hợp lệ.");
  const reason = clear ? "" : text(data.reason);
  requireValue(clear || isCount || reason.length >= 3, "Nhập lý do ghi điểm từ 3 ký tự.");
  const previous = monthlyPointsFor(club, member.id, month, mode, scope);
  const replay = previous.statement?.monthlyPointEdits?.find(edit => edit.operationId === operationId);
  if (replay) {
    requireValue(!!replay.cleared === clear && (isCount ? replay.quantity : replay.points) === amount && replay.reason === reason,
      "Lượt cập nhật đã được dùng cho nội dung khác.");
    return true;
  }
  requireValue(expectedRevision === previous.revision, "Điểm tháng vừa thay đổi. Tải lại để kiểm tra.");
  if (clear && !previous.hasSaved) return true;
  if (!clear && previous.statement && previous.hasSaved &&
      (isCount ? previous.quantity : previous.points) === amount && previous.reason === reason) return true;

  const now = new Date();
  const day = today(now);
  const criterion = criterionId && activeScoreCriteria(club, day).find(row => row.id === criterionId);
  requireValue((!criterionId || criterion) && !isRetiredRatedActivity(club, ratedKind), "Tiêu chí này đã ngừng sử dụng.");
  const date = previous.statement?.date ?? monthDays(month).findLast(date => date <= day && isMemberOnDate(member, date) &&
    (!criterion || criterion.startsOn <= date) && !isPeerSupportBeforeRestoration(club, ratedKind, date));
  requireValue(date, ratedScope ? "Tiêu chí chưa áp dụng cho thành viên trong tháng đã chọn." : "Thành viên chưa hoạt động trong tháng đã chọn.");
  const at = now.toISOString();
  const addKind = ratedKind ?? (committee ? "committee" : "special");
  const points = isCount ? activityPointsFor(club, { memberId: member.id, kind: addKind, date, criterionId, quantity: amount }) : amount;
  const effectiveDeduction = !clear && mode === "deduct" && amount === previous.points ? previous.applied : undefined;
  const edit: MonthlyPointEdit = { operationId, points, quantity: isCount ? amount : undefined, reason, at, actorId: me.id, effectiveDeduction,
    ...(clear ? { cleared: true } : {}) };
  const monthlyPointEdits = [...(previous.statement?.monthlyPointEdits ?? []), edit];
  const entry = { id: previous.statement?.id ?? uid(), memberId: member.id, week: weekId(date), date, committee, monthlyPointEdits };
  if (mode === "add") {
    const row: ManualActivity = { ...entry, kind: addKind, criterionId, quantity: isCount ? amount : clear ? 0 : 1, points: isCount ? undefined : amount,
      note: reason, updatedAt: at, updatedBy: me.id };
    if (previous.statement) Object.assign(previous.statement, row);
    else (club.manualActivities ??= []).push(row);
  } else {
    const original = previous.statement && "createdAt" in previous.statement ? previous.statement : undefined;
    const row: PointDeduction = { ...entry, personal: scope === "personal" ? true : undefined,
      points: amount, reason, createdAt: original?.createdAt ?? at, createdBy: original?.createdBy ?? me.id };
    if (original) Object.assign(original, row);
    else (club.pointDeductions ??= []).push(row);
  }
  const scopeLabel = committee ? committeeScoreLabel(committee) : criterion ? criterion.name
    : mode === "deduct" && scope === "" ? "Điểm chung" : activityLabels[isRatedActivityKind(ratedScope) ? ratedScope : "special"];
  const label = `tổng điểm ${mode === "add" ? "cộng" : "trừ"} tháng ${month} cho ${member.name} · ${scopeLabel}`;
  log(clear ? `Xóa ${label}` : `Cập nhật ${label} · ${formatScore(points)} điểm · ${reason}`);
  return true;
}

function saveMonthlyPointsBatch(club: Club, me: Member, data: Record<string, unknown>, log: (message: string) => void) {
  const { month, mode, scope, operationId, rows } = data;
  requireEditablePointsMonth(month);
  requireValue(mode === "add" || mode === "deduct", "Chọn cộng hoặc trừ điểm.");
  requireValue(Array.isArray(rows) && rows.length > 0 && rows.length <= monthlyPointBatchLimit,
    `Chọn từ 1 đến ${monthlyPointBatchLimit} thành viên để nhập điểm.`);
  const countBased = mode === "add" && isRatedPointScope(scope);
  const memberIds = new Set<string>();
  const names = new Map(club.members.map(member => [member.id, member.name]));
  const notes: string[] = [];
  const draft: Club = { ...club, ...(mode === "add"
    ? { manualActivities: club.manualActivities?.map(row => ({ ...row })) }
    : { pointDeductions: club.pointDeductions?.map(row => ({ ...row })) }) };
  for (const [index, row] of rows.entries()) {
    requireValue(row && typeof row === "object" && typeof row.memberId === "string" && !memberIds.has(row.memberId),
      `Thành viên ở dòng ${index + 1} không hợp lệ hoặc bị lặp.`);
    const clear = row.clear === true;
    requireValue(typeof row.expectedRevision === "string" && (clear
      ? row.amount === undefined && row.reason === undefined
      : (row.clear === undefined || row.clear === false) && typeof row.amount === "number" && typeof row.reason === "string" && row.reason.length <= 500),
      `Dữ liệu điểm ở dòng ${index + 1} không hợp lệ.`);
    memberIds.add(row.memberId);
    try {
      const values = clear ? { clear: true } : { reason: row.reason, ...(countBased ? { quantity: row.amount } : { points: row.amount }) };
      saveMonthlyPoints(draft, me, { month, mode, scope, operationId, memberId: row.memberId, expectedRevision: row.expectedRevision, ...values },
      message => notes.push(message));
    } catch (error) {
      throw new Error(`${names.get(row.memberId) ?? `Dòng ${index + 1}`} · ${error instanceof Error ? error.message : "Dữ liệu điểm không hợp lệ."}`);
    }
  }
  if (mode === "add") club.manualActivities = draft.manualActivities;
  else club.pointDeductions = draft.pointDeductions;
  notes.forEach(log);
  return true;
}

function newEventRegistration(event: ClubEvent, memberId: string, submittedAt: string, registeredByMember: boolean, id = uid()): ActivityRegistration {
  return { id, eventId: event.id, memberId, week: weekId(event.endDate), date: event.endDate,
    kind: "event", quantity: 1, note: "", status: "pending", submittedAt, registeredByMember };
}

function eventRegistration(club: Club, event: ClubEvent, memberId: string, id: unknown) {
  const rows = club.activityRegistrations ?? [];
  if (allowsMultipleEventRounds(event)) {
    requireValue(typeof id === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(id), "Mã lượt tham gia không hợp lệ. Tải lại rồi thử lại.");
    const existing = rows.find(row => row.id === id);
    requireValue(!existing || (existing.kind === "event" && existing.eventId === event.id && existing.memberId === memberId), "Mã lượt tham gia đã được sử dụng.");
    return existing;
  }
  const memberRows = memberEventRegistrations(club, event.id, memberId).filter(row => !row.supersededBy);
  if (event.scoringMode === "perRound") return eventRoundRegistration(memberRows);
  return memberRows.find(row => row.status !== "withdrawn") ?? memberRows[0];
}

function requireCurrentEventResult(event: ClubEvent, rows: readonly ActivityRegistration[], expected: unknown, required: boolean) {
  requireValue(!required && expected === undefined || expected === eventMemberResultVersion(event, rows),
    "Kết quả tham gia vừa thay đổi. Tải lại danh sách rồi thử lại.");
}

function eventDecisionReason(value: unknown) {
  requireValue(value == null || typeof value === "string", "Lý do điều chỉnh không hợp lệ.");
  return text(value);
}

function preserveEventProofReview(row: ActivityRegistration) {
  if (!row.evidence || row.evidence.review) return;
  if (row.status === "confirmed" && !row.confirmedDirectly) {
    row.evidence.review = { status: "approved", at: row.reviewedAt, note: row.decision };
  } else if (row.status === "declined") {
    row.evidence.review = { status: "rejected", at: row.reviewedAt, note: row.decision };
  } else {
    row.evidence.review = { status: "attached" };
  }
}

function writeEventDecision(row: ActivityRegistration, reviewer: Member, now: number, reason: string) {
  const previousAt = row.reviewedAt ? Date.parse(row.reviewedAt) : 0;
  row.reviewedAt = new Date(previousAt >= now ? previousAt + 1 : now).toISOString();
  row.reviewedBy = reviewer.id;
  delete row.autoDeclinedAt;
  row.decision = reason;
}

function revokeDeduction(row: PointDeduction, reviewer: Member, at: string, reason: string) {
  row.cancelledAt = at;
  row.cancelledBy = reviewer.id;
  row.cancelReason = reason;
}

function clearEventAbsence(club: Club, event: ClubEvent, member: Member, reviewer: Member, at: string,
  reason = "Đã xác nhận thành viên tham gia sự kiện") {
  const deduction = recordedEventAbsence(club, event.id, member.id);
  if (deduction) revokeDeduction(deduction, reviewer, at, reason);
}

function clearAbsenceDetails(row: ActivityRegistration) {
  delete row.absenceRounds;
  delete row.absenceReason;
  delete row.absenceRecordedAt;
}

function saveEventRoundCount(
  club: Club, reviewer: Member, event: ClubEvent, member: Member, data: Record<string, unknown>,
  log: (message: string) => void, source: "review" | "direct" | "photo", photoRow?: ActivityRegistration, now = Date.now(),
) {
  const records = memberEventRegistrations(club, event.id, member.id);
  const existing = photoRow ?? eventRoundRegistration(records);
  const count = quantity(data.quantity, source === "direct" || existing?.status === "declined" ? 1 : 0);
  const current = records.filter(row => !row.supersededBy && row.status !== "withdrawn");
  const previous = recordedEventQuantity(current);
  if (source !== "photo" && current.length === 1 && existing?.status === "confirmed" && existing.quantity === count) return;
  requireEditableEventScores(event, now);
  requireValue(data.previousQuantity === previous, "Số lượt đã thay đổi. Tải lại danh sách rồi thử lại.");
  requireValue(source !== "review" || !!existing && existing.status !== "withdrawn", "Không tìm thấy đăng ký đang xử lý.");
  const previouslyConfirmed = current.some(row => row.status === "confirmed");
  const correcting = source !== "photo" && (previouslyConfirmed || existing?.status === "declined");
  requireValue(source !== "review" || !event.requiresEvidence || previouslyConfirmed ||
    (existing?.status === "declined" && existing.autoDeclinedAt === undefined && hasEventCorrectionEvidence(records)),
    "Mở và duyệt minh chứng trước khi nhập số lượt.");
  requireValue(source !== "direct" || canAttendEvent(member, event), "Thành viên không hoạt động vào ngày tính điểm của sự kiện.");
  requireCurrentEventResult(event, records, data.previousResult, correcting);
  const reason = eventDecisionReason(data.reason);
  const at = new Date(now).toISOString();
  const row = existing ?? newEventRegistration(event, member.id, at, false);
  row.registeredByMember ??= !row.confirmedDirectly && row.status !== "withdrawn";
  if (source === "photo" && row.evidence) delete row.evidence.review;
  else preserveEventProofReview(row);
  Object.assign(row, { date: event.endDate, week: weekId(event.endDate), quantity: count, status: "confirmed" });
  if (!count) {
    delete row.late;
    delete row.lateRounds;
  } else if (row.lateRounds !== undefined) row.lateRounds = Math.min(row.lateRounds, count);
  writeEventDecision(row, reviewer, now, reason);
  if (source === "direct") row.confirmedDirectly = true;
  else if (source === "photo") delete row.confirmedDirectly;
  if (!existing) (club.activityRegistrations ??= []).push(row);
  // Keep original evidence and decisions for the old per-visit registrations.
  for (const other of current) if (other !== row) other.supersededBy = row.id;
  if (count > 0 && (!previous || !row.absenceRecordedAt)) {
    clearEventAbsence(club, event, member, reviewer, at);
    clearAbsenceDetails(row);
  }
  log(`Ghi số lượt ${event.name} · ${member.name} · ${previous} thành ${count} lượt${reason ? " · " + reason : ""}`);
}

function declineEventRoundResult(
  club: Club, reviewer: Member, event: ClubEvent, member: Member, data: Record<string, unknown>, log: (message: string) => void,
) {
  const records = memberEventRegistrations(club, event.id, member.id);
  const current = records.filter(row => !row.supersededBy && row.status !== "withdrawn");
  const row = eventRoundRegistration(current);
  requireValue(row, "Không tìm thấy đăng ký đang xử lý.");
  const clearAbsence = !!eventAbsenceDeduction(club, event.id, member.id);
  if (current.every(item => item.status === "declined") && !clearAbsence) return;
  const now = Date.now();
  requireEditableEventScores(event, now);
  requireCurrentEventResult(event, records, data.previousResult, true);
  const reason = eventDecisionReason(data.reason);

  preserveEventProofReview(row);
  row.status = "declined";
  delete row.late;
  delete row.lateRounds;
  writeEventDecision(row, reviewer, now, reason);
  if (clearAbsence) {
    clearEventAbsence(club, event, member, reviewer, new Date(now).toISOString(), "Chuyển kết quả sang Không duyệt");
    clearAbsenceDetails(row);
  }
  delete row.contributionPoints;
  for (const other of current) if (other !== row) other.supersededBy = row.id;
  log(`Không duyệt kết quả ${event.name} · ${member.name}${reason ? " · " + reason : ""}`);
}

export function reviewEventRegistration(
  club: Club, me: Member, data: Record<string, unknown>, log: (message: string) => void,
  checkedEvidence?: string, now = Date.now(),
) {
  requireValue(me.active && me.role === "admin", "Chỉ BĐH được duyệt đăng ký sự kiện.");
  const row = club.activityRegistrations?.find(r => r.id === data.id);
  requireValue(row, "Không tìm thấy đăng ký.");
  requireValue(row.kind === "event", "Mục hoạt động này đã ngừng dùng. Hãy ghi điểm qua Tạo sự kiện.");
  const member = club.members.find(item => item.id === row.memberId && item.role === "member");
  requireValue(member, "Chỉ duyệt đăng ký sự kiện của tài khoản thành viên.");
  const event = eventForActivity(club, row);
  requireValue(event, "Không tìm thấy sự kiện của đăng ký.");
  requireValue(!event.dailyQuestEvent, "Điểm sự kiện được ghi tự động theo nhiệm vụ hằng ngày.");
  requireValue(!event.cancelledAt, "Sự kiện đã hủy.");
  requireValue(typeof data.confirmed === "boolean", "Kết quả xác nhận không hợp lệ.");
  requireValue(!row.supersededBy && row.status !== "withdrawn", "Đăng ký này đã rút hoặc đã gộp vào kết quả.");
  requireValue(event.scoringMode !== "perRound" || checkedEvidence, "Nhập tổng số lượt ở kết quả của thành viên.");
  const next = data.confirmed ? "confirmed" : "declined";
  const onTime = next === "confirmed" && data.onTime === true && eventLateRounds(row) > 0;
  const clearAbsence = next === "declined" && !!eventAbsenceDeduction(club, event.id, member.id);
  const reviewingAutoDeclinedProof = !!checkedEvidence && row.status === "declined" && row.autoDeclinedAt !== undefined;
  if (row.status === next && !reviewingAutoDeclinedProof && !onTime && !clearAbsence) return;
  requireEditableEventScores(event, now);
  const correcting = row.status !== "pending" && !reviewingAutoDeclinedProof;
  requireCurrentEventResult(event, memberEventRegistrations(club, event.id, member.id), data.previousResult, correcting);
  const reason = eventDecisionReason(data.reason);
  if (event.requiresEvidence && !onTime && (next === "confirmed" || checkedEvidence)) {
    const availableCorrection = !checkedEvidence && correcting && row.autoDeclinedAt === undefined && hasEventCorrectionEvidence([row]);
    requireValue(availableCorrection || checkedEvidence && row.evidence?.id === checkedEvidence,
      "Mở và duyệt minh chứng trước khi xác nhận đăng ký này.");
  }
  if (event.scoringMode === "perRound" && data.confirmed) {
    saveEventRoundCount(club, me, event, member, data, log, "photo", row, now);
    return;
  }
  const contributionPoints = next === "confirmed" && event.scoringMode === "contribution"
    ? pointAmount(data.contributionPoints, eventContributionError) : undefined;
  if (next === "confirmed" && row.status !== "confirmed") checkEventPointsFit(event, eventRounds(club, event.id, row.memberId).length + 1);
  if (checkedEvidence && row.evidence) {
    row.registeredByMember ??= !row.confirmedDirectly;
    delete row.evidence.review;
    delete row.confirmedDirectly;
  } else if (correcting) preserveEventProofReview(row);
  row.status = next;
  if (next === "declined" || onTime) {
    delete row.late;
    delete row.lateRounds;
  }
  writeEventDecision(row, me, now, reason);
  if (contributionPoints === undefined) delete row.contributionPoints;
  else row.contributionPoints = contributionPoints;
  if (next === "confirmed" && row.quantity > 0 || clearAbsence) {
    clearEventAbsence(club, event, member, me, row.reviewedAt!, clearAbsence ? "Chuyển kết quả sang Không duyệt" : undefined);
    clearAbsenceDetails(row);
  }
  log(`${data.confirmed ? "Xác nhận tham gia" : "Không xác nhận"} ${event.name}: ${member.name}, ${row.quantity} lượt ngày ${row.date}${reason ? " · " + reason : ""}`);
}

function configureScoreCriterion(
  club: Club, me: Member, action: "addScoreCriterion" | "retireScoreCriterion",
  data: Record<string, unknown>, log: (message: string) => void,
) {
  requireValue(me.role === "admin", "Chỉ BĐH được quản lý tiêu chí tính điểm.");
  const { id } = data;
  const existing = club.scoreCriteria?.find(criterion => criterion.id === id);
  const ratedKind = action === "retireScoreCriterion" && isRatedActivityKind(id) && (data.builtIn === true || !existing) ? id : undefined;
  requireValue(ratedKind || (isScoreCriterionId(id) && (action === "retireScoreCriterion" || !isRatedActivityKind(id))),
    "Mã tiêu chí không hợp lệ. Tải lại trang và thử lại.");
  const now = new Date();
  const day = today(now);
  if (action === "retireScoreCriterion") {
    let name: string;
    if (ratedKind) {
      if (isRetiredRatedActivity(club, ratedKind)) return;
      (club.retiredRatedActivities ??= {})[ratedKind] = day;
      name = activityLabels[ratedKind];
    } else {
      requireValue(existing, "Không tìm thấy tiêu chí tính điểm.");
      if (existing.retiredOn !== undefined) return;
      existing.retiredOn = day;
      name = existing.name;
    }
    const locked = new Set(club.sharing?.locked.map(entry => entry.sourceKey));
    for (const row of club.manualActivities ?? []) {
      const matches = ratedKind ? row.kind === ratedKind : row.kind === "criterion" && row.criterionId === id;
      if (matches && !row.monthlyPointEdits && canEditWeeklyScore(row.week, now) &&
          !locked.has(sharingSourceKey("manual", row.id))) row.voidedByCriterionRetirement = true;
    }
    log(`Xóa tiêu chí ${name} và bỏ điểm của các tuần còn trong hạn`);
    return;
  }
  const rawName = data.name;
  const name = typeof rawName === "string" ? rawName.normalize("NFC").trim().replace(/\s+/g, " ") : "";
  const nameKey = scoreCriterionNameKey(name);
  requireValue(typeof rawName === "string" && !/[\x00-\x1f\x7f]/.test(rawName) &&
    nameKey.length > 0 && name.length <= scoreCriterionNameLimit,
  `Nhập tên tiêu chí trên một dòng, tối đa ${scoreCriterionNameLimit} ký tự.`);
  const pointsPerOccurrence = pointAmount(data.pointsPerOccurrence,
    "Điểm mỗi lượt phải từ 0 đến 100.000 và tối đa 2 chữ số thập phân.");
  if (existing) {
    requireValue(existing.name === name && existing.pointsPerOccurrence === pointsPerOccurrence,
      "Mã tiêu chí đã được lưu với nội dung khác. Tải lại trang.");
    return;
  }
  requireValue(isScoreCriterionId(id) && !reservedScoreCriterionNames.has(nameKey) &&
    !activeRatedActivities(club).some(kind => scoreCriterionNameKey(activityLabels[kind]) === nameKey) &&
    !activeScoreCriteria(club, day).some(criterion => scoreCriterionNameKey(criterion.name) === nameKey),
  "Tên này trùng với một mục điểm đang dùng.");
  (club.scoreCriteria ??= []).push({ id, name, pointsPerOccurrence, startsOn: day });
  log(`Thêm tiêu chí ${name} · ${pointsPerOccurrence} điểm/lượt`);
}

export function applyActivityAction(club: Club, me: Member, action: string, data: Record<string, unknown>, log: (message: string) => void): boolean {
  if (!["createEvent", "editEvent", "cancelEvent", "restoreEvent", "registerEvent", "addEventParticipant", "declineEventParticipant", "saveEventContribution", "saveEventRounds", "setEventAttendanceDetails", "registerActivity", "withdrawActivity", "reviewActivity", "saveManualActivity", "saveMonthlyCommonPoints", "saveMonthlyPoints", "saveMonthlyPointsBatch", "addPoints", "recordSignedPoints", "deductPoints", "cancelPointDeduction", "addScoreCriterion", "retireScoreCriterion"].includes(action)) return false;
  requireValue(me.active, "Tài khoản đã ngừng hoạt động.");
  if (action === "addScoreCriterion" || action === "retireScoreCriterion") {
    configureScoreCriterion(club, me, action, data, log);
    return true;
  }
  if (action === "createEvent" || action === "editEvent") {
    requireValue(me.role === "admin", "Chỉ BĐH được quản lý sự kiện.");
    const id = text(data.id, 80), enteredName = text(data.name, 160);
    requireValue(/^[a-zA-Z0-9_-]{8,80}$/.test(id), "Mã sự kiện không hợp lệ. Tải lại trang và thử lại.");
    const existing = club.events?.find(event => event.id === id);
    const name = existing?.name === enteredName ? enteredName : vietnameseUppercase(enteredName);
    requireValue(name.length >= 2 && name.length <= 160, "Nhập tên sự kiện từ 2 đến 160 ký tự.");
    if (action === "editEvent") requireValue(existing, "Không tìm thấy sự kiện.");
    const startDate = data.startDate === undefined && action === "editEvent" ? existing!.startDate : text(data.startDate, 10);
    const endDate = data.endDate === undefined && action === "editEvent" ? existing!.endDate : text(data.endDate, 10);
    requireValue(validDate(startDate) && validDate(endDate) && startDate <= endDate, "Ngày bắt đầu và kết thúc không hợp lệ.");
    requireValue(data.scoringMode === undefined || isEventScoringMode(data.scoringMode), "Chọn cách tính điểm sự kiện hợp lệ.");
    const scoringMode = data.scoringMode ?? existing?.scoringMode;
    const previousPoints = existing?.scoringMode === scoringMode ? existing?.points : undefined;
    const requestedPoints = data.points === undefined ? previousPoints ?? (scoringMode ? defaultEventPoints : undefined) : data.points;
    const points = scoringMode === "contribution" ? 0
      : pointAmount(requestedPoints, "Điểm sự kiện phải từ 0 đến 100.000, tối đa 2 chữ số thập phân.");
    const startTime = data.startTime === undefined ? existing?.startTime ?? "" : data.startTime;
    const endTime = data.endTime === undefined ? existing?.endTime ?? "" : data.endTime;
    requireValue(optionalTime(startTime) && optionalTime(endTime), "Giờ sự kiện phải theo dạng HH:mm.");
    requireValue(startDate !== endDate || !startTime || !endTime || startTime <= endTime,
      "Cùng ngày, giờ kết thúc phải từ giờ bắt đầu trở đi.");
    const schedule = { startDate, endDate, startTime: startTime || undefined, endTime: endTime || undefined };
    requireValue(data.requiresEvidence === undefined || typeof data.requiresEvidence === "boolean", "Chọn yêu cầu minh chứng hợp lệ.");
    const requiresEvidence = data.requiresEvidence ?? (action === "editEvent" && !!existing?.requiresEvidence);
    const body = eventDescriptionFields(data, action === "editEvent" ? existing : undefined);
    const location = action === "editEvent" && data.location === undefined
      ? existing?.location ?? ""
      : text(data.location, eventLocationLimit);
    const participationMultiplier = scoringMode ? undefined
      : data.participationMultiplier === undefined ? existing?.participationMultiplier
      : data.participationMultiplier === null ? undefined
      : pointAmount(data.participationMultiplier, "Hệ số nhân phải là số từ 1 đến 100.000, tối đa 2 chữ số thập phân.");
    requireValue(participationMultiplier === undefined || participationMultiplier >= 1, "Hệ số nhân phải từ 1 trở lên.");
    const fixedAttendance = usesFixedAttendancePenalties(endDate);
    const absencePointsPerRound = fixedAttendance || data.absencePointsPerRound === undefined ? existing?.absencePointsPerRound
      : pointAmount(data.absencePointsPerRound, "Điểm trừ mỗi lượt vắng phải từ 0 đến 100.000.");
    const lateMultiplier = fixedAttendance || data.lateMultiplier === undefined ? existing?.lateMultiplier
      : pointAmount(data.lateMultiplier, "Hệ số đi muộn phải từ 0 đến 100.000.");
    const scoring = { scoringMode, points, participationMultiplier, absencePointsPerRound, lateMultiplier };
    const scoringLabel = scoringMode === "contribution" ? eventScoringLabels.contribution
      : scoringMode ? `${eventScoringLabels[scoringMode]} · ${points} điểm` : `${points} điểm/lượt đầu`;
    if (existing) {
      const sameScoring = existing.points === points && !!existing.requiresEvidence === requiresEvidence &&
        existing.participationMultiplier === participationMultiplier &&
        existing.scoringMode === scoringMode && existing.absencePointsPerRound === absencePointsPerRound && existing.lateMultiplier === lateMultiplier;
      const sameSchedule = existing.startDate === startDate && existing.endDate === endDate &&
        (existing.startTime ?? "") === startTime && (existing.endTime ?? "") === endTime;
      requireValue(!existing.dailyQuestEvent || (sameScoring && sameSchedule),
        "Lịch và điểm của thử thách được ghi theo từng ngày nhiệm vụ.");
      const same = existing.name === name && (existing.description ?? "") === body.description &&
        existing.descriptionFormat === body.descriptionFormat &&
        JSON.stringify(existing.richDescription) === JSON.stringify(body.richDescription) &&
        (existing.location ?? "") === location && sameScoring && sameSchedule;
      if (same) return true;
      requireValue(action === "editEvent",
        "Sự kiện đã được lưu với nội dung khác. Tải lại trang.");
      const eventRows = (club.activityRegistrations ?? []).filter(row => row.kind === "event" && row.eventId === id);
      if (!sameScoring) {
        requireValue(!existing.cancelledAt, "Sự kiện đã hủy.");
        requireEditableEventScores({ endDate });
        const counts = new Map<string, number>();
        const multiple = scoringMode === "perRound" || allowsMultipleEventRounds(scoring);
        for (const row of eventRows) {
          if (row.supersededBy || row.status === "withdrawn" || (multiple && row.status !== "confirmed")) continue;
          const rounds = existing.scoringMode === "perRound" && row.status === "confirmed" ? Math.max(1, row.quantity) : 1;
          counts.set(row.memberId, (counts.get(row.memberId) ?? 0) + rounds);
        }
        for (const count of counts.values()) {
          requireValue(multiple || count <= 1, "Sự kiện đã có người đăng ký nhiều lượt. Chọn cách tính theo số lượt để giữ các đăng ký này.");
          checkEventPointsFit(scoring, count);
        }
        if (scoringMode !== existing.scoringMode) {
          const previousAwards = scoringMode === "contribution" ? eventRows.filter(row => !row.supersededBy && row.status === "confirmed").map(row => ({
            row, points: pointAmount(activityPointsFor(club, row), eventContributionError),
          })) : [];
          for (const row of eventRows) {
            delete row.contributionPoints;
            if (row.supersededBy || scoringMode === "perRound") continue;
            if (row.quantity === 0 && row.status === "confirmed" && scoringMode !== "contribution") row.status = "declined";
            row.quantity = 1;
          }
          for (const award of previousAwards) award.row.contributionPoints = award.points;
        }
        Object.assign(existing, { ...scoring, requiresEvidence });
      }
      if (existing.endDate !== endDate) {
        const week = weekId(endDate);
        for (const row of eventRows) Object.assign(row, { date: endDate, week });
      }
      Object.assign(existing, { name, ...body, location, ...schedule });
      if (!sameSchedule) {
        const now = Date.now();
        for (const deduction of club.pointDeductions ?? []) {
          if (deduction.eventId !== id || deduction.cancelledAt) continue;
          if (!eventAbsenceReady(existing, eventRows.filter(row => row.memberId === deduction.memberId), now))
            revokeDeduction(deduction, me, new Date(now).toISOString(), "Sự kiện đã được dời lịch");
          else Object.assign(deduction, { date: endDate, week: weekId(endDate), time: schedule.endTime });
        }
        settleEndedEventRegistrations(club, now, id);
      }
      log(`Sửa sự kiện ${name}: ${startDate} – ${endDate}${sameScoring ? "" : `, ${scoringLabel}`}`);
      return true;
    }
    requireValue(endDate >= today(), "Ngày kết thúc sự kiện không được trước hôm nay.");
    const createdAt = Date.now();
    (club.events ??= []).push({ id, name, ...body, location, ...schedule, ...scoring,
      requiresEvidence, createdAt: new Date(createdAt).toISOString(), createdBy: me.id });
    (club.eventAnnouncements ??= []).push({ id: crypto.randomUUID(), eventId: id, createdAt });
    log(`Tạo sự kiện ${name}: ${startDate} – ${endDate}, ${scoringLabel}`);
    return true;
  }
  if (action === "registerActivity") {
    throw new Error("Vui lòng đăng ký vào sự kiện do BĐH tạo.");
  }
  if (action === "registerEvent") {
    requireValue(me.role === "member", "Đăng ký sự kiện dành cho tài khoản thành viên.");
    requireValue(!me.needsStudentId, "Bổ sung MSSV trước khi đăng ký hoạt động.");
    const event = club.events?.find(event => event.id === data.eventId);
    requireValue(event, "Không tìm thấy sự kiện.");
    requireValue(!event.dailyQuestEvent, "Hoàn thành nhiệm vụ hằng ngày để tham gia sự kiện này.");
    requireValue(!event.cancelledAt, "Sự kiện đã hủy.");
    const rows = club.activityRegistrations ??= [];
    const existing = eventRegistration(club, event, me.id, data.registrationId);
    const multiple = allowsMultipleEventRounds(event);
    if (existing && (multiple || existing.status !== "withdrawn")) return true;
    requireValue(isEventOpen(event, new Date()), "Sự kiện đã kết thúc đăng ký.");
    requireValue(isMemberOnDate(me, today()) && isMemberOnDate(me, event.endDate), "Thành viên chưa hoạt động trong thời gian sự kiện.");
    if (existing) {
      existing.status = "pending";
      existing.quantity = 1;
      existing.submittedAt = new Date().toISOString();
      existing.registeredByMember = true;
      delete existing.confirmedDirectly;
      delete existing.reviewedAt;
      delete existing.reviewedBy;
      delete existing.decision;
      delete existing.evidence;
      delete existing.contributionPoints;
    } else {
      rows.push(newEventRegistration(event, me.id, new Date().toISOString(), true,
        multiple ? data.registrationId as string : undefined));
    }
    log(`Đăng ký sự kiện ${event.name}`);
    return true;
  }
  if (action === "withdrawActivity") {
    requireValue(me.role === "member", "Đăng ký sự kiện dành cho tài khoản thành viên.");
    const rows = club.activityRegistrations ?? [];
    const row = rows.find(r => r.id === data.id && r.memberId === me.id);
    requireValue(row?.status === "pending" && !row.supersededBy, "Chỉ rút đăng ký của bạn khi đang chờ xác nhận.");
    const event = eventForActivity(club, row);
    requireValue(!event?.cancelledAt, "Sự kiện đã hủy.");
    if (event) {
      requireEditableEventScores(event);
      requireValue(isEventOpen(event, new Date()), "Sự kiện đã kết thúc.");
    }
    const targets = event?.scoringMode === "perRound"
      ? memberEventRegistrations(club, event.id, me.id).filter(item => !item.supersededBy && item.status === "pending") : [row];
    const removed = new Set(targets.map(target => target.id));
    club.activityRegistrations = rows.filter(item => !removed.has(item.id));
    log(`Rút đăng ký ${activityName(club, row)} ngày ${row.date}`);
    return true;
  }
  requireValue(me.role === "admin", "Chỉ BĐH được xác nhận hoặc nhập điểm hoạt động.");
  if (action === "saveMonthlyPointsBatch") return saveMonthlyPointsBatch(club, me, data, log);
  if (action === "saveMonthlyPoints") return saveMonthlyPoints(club, me, data, log);
  if (action === "saveMonthlyCommonPoints") return saveMonthlyPoints(club, me, { ...data, scope: "" }, log);
  if (action === "addPoints" || action === "recordSignedPoints") {
    const { points, id, memberId, month, date, time, committee } = data;
    const reason = text(data.reason);
    requireValue(typeof points === "number" && points !== 0 && isPointAmount(action === "addPoints" ? points : Math.abs(points)),
      action === "addPoints" ? "Nhập số điểm cộng lớn hơn 0, tối đa hai chữ số thập phân." : "Nhập số điểm khác 0, tối đa hai chữ số thập phân.");
    requireValue(typeof id === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(id), "Mã khoản điểm không hợp lệ.");
    requireValue(reason.length >= 3, "Nhập lý do ghi điểm từ 3 ký tự.");
    requireValue(!(points > 0 ? club.pointDeductions : club.manualActivities)?.some(row => row.id === id), "Khoản điểm đã dùng mã này. Tải lại để kiểm tra.");
    const fields = { memberId, month, date, time, committee };
    return points < 0 ? applyActivityAction(club, me, "deductPoints", { ...fields, points: -points, id, reason }, log)
      : applyActivityAction(club, me, "saveManualActivity", { ...fields, kind: committee ? "committee" : "special",
        points, entryId: id, previousEntryId: null, note: reason }, log);
  }
  if (action === "setEventAttendanceDetails") {
    const row = club.activityRegistrations?.find(item => item.id === data.id);
    const event = row && eventForActivity(club, row);
    requireValue(row && !row.supersededBy && row.status !== "withdrawn" && event && !event.dailyQuestEvent && !event.cancelledAt,
      "Không tìm thấy lượt đăng ký còn hiệu lực.");
    const member = club.members.find(item => item.id === row.memberId && item.role === "member");
    requireValue(member, "Không tìm thấy thành viên.");
    const rows = memberEventRegistrations(club, event.id, row.memberId);
    requireEditableEventScores(event);
    requireCurrentEventResult(event, rows, data.previousResult, true);
    if (typeof data.late === "boolean" || data.lateRounds !== undefined) {
      const participating = row.status === "confirmed" && row.quantity > 0;
      requireValue(canSetEventLate(event, row), "Duyệt minh chứng trước khi ghi đi muộn.");
      const rounds = data.lateRounds ?? (data.late ? 1 : 0);
      const multiple = event.scoringMode === "perRound" && usesFixedAttendancePenalties(event.endDate);
      const max = multiple ? participating ? row.quantity : eventRoundQuantityLimit : 1;
      const min = participating ? 0 : 1;
      requireValue(isEventRoundQuantity(rounds) && rounds >= min && rounds <= max, `Chọn số lượt đi muộn từ ${min} đến ${max}.`);
      if (!participating && event.scoringMode === "perRound") {
        requireValue(eventRoundRegistration(rows)?.id === row.id, "Chọn kết quả chính của thành viên.");
        saveEventRoundCount(club, me, event, member, { ...data, previousQuantity: recordedEventQuantity(rows), quantity: rounds }, log, "review");
      } else if (!participating) {
        reviewEventRegistration(club, me, { ...data, confirmed: true }, log);
      }
      if (rounds === eventLateRounds(row)) return true;
      row.late = rounds ? true : undefined;
      row.lateRounds = rounds && multiple ? rounds : undefined;
      log(`Ghi ${rounds} lượt đi muộn ${event.name} · ${member.name}`);
      return true;
    }
    const old = recordedEventAbsence(club, event.id, member.id);
    const absentRounds = data.absenceRounds;
    const maxAbsent = event.scoringMode !== "perRound" && !allowsMultipleEventRounds(event) ? 1 : eventRoundQuantityLimit;
    requireValue(isEventRoundQuantity(absentRounds) && absentRounds <= maxAbsent && (canEditEventAbsenceRounds(event, row, rows) ||
      (old && eventRoundRegistration(rows)?.id === row.id && !recordedEventQuantity(rows))), `Chọn số lượt vắng từ 0 đến ${maxAbsent}.`);
    const reason = eventDecisionReason(data.reason);
    const now = Date.now();
    const at = new Date(now).toISOString();
    if (old) revokeDeduction(old, me, at, reason);
    if (event.scoringMode !== "perRound" && absentRounds > 0) {
      preserveEventProofReview(row);
      row.status = "declined";
      delete row.late;
      delete row.lateRounds;
      delete row.contributionPoints;
      writeEventDecision(row, me, now, reason);
    }
    row.absenceRounds = absentRounds;
    row.absenceReason = reason;
    row.absenceRecordedAt = at;
    log(`Sửa số lượt vắng ${event.name} · ${member.name} · ${absentRounds} lượt${reason ? " · " + reason : ""}`);
    return true;
  }
  if (action === "saveEventRounds" || action === "declineEventParticipant") {
    const event = club.events?.find(item => item.id === data.eventId);
    requireValue(event?.scoringMode === "perRound" && !event.cancelledAt, "Chỉ chỉnh kết quả lượt cho sự kiện đang tính theo số lượt.");
    requireValue(!event.dailyQuestEvent, "Điểm sự kiện được ghi tự động theo nhiệm vụ hằng ngày.");
    const member = club.members.find(item => item.id === data.memberId);
    requireValue(member, "Không tìm thấy thành viên.");
    requireValue(member.role === "member", "Điểm chỉ áp dụng cho tài khoản thành viên.");
    if (action === "declineEventParticipant") declineEventRoundResult(club, me, event, member, data, log);
    else saveEventRoundCount(club, me, event, member, data, log, "review");
    return true;
  }
  if (action === "saveEventContribution") {
    const row = club.activityRegistrations?.find(item => item.id === data.id);
    const event = row && eventForActivity(club, row);
    requireValue(row?.status === "confirmed" && !row.supersededBy && event?.scoringMode === "contribution" && !event.cancelledAt,
      "Chỉ chỉnh điểm đóng góp của thành viên đã được duyệt trong sự kiện đang áp dụng cách tính này.");
    const member = club.members.find(item => item.id === row.memberId && item.role !== "admin");
    requireValue(member, "Điểm chỉ áp dụng cho tài khoản thành viên.");
    const points = pointAmount(data.contributionPoints, eventContributionError);
    const onTime = data.onTime === true && eventLateRounds(row) > 0;
    if (row.contributionPoints === points && !onTime) return true;
    const now = Date.now();
    requireEditableEventScores(event, now);
    requireCurrentEventResult(event, memberEventRegistrations(club, event.id, member.id), data.previousResult, true);
    const reason = eventDecisionReason(data.reason);
    preserveEventProofReview(row);
    row.contributionPoints = points;
    if (onTime) {
      delete row.late;
      delete row.lateRounds;
    }
    writeEventDecision(row, me, now, reason);
    log(`Chỉnh điểm đóng góp ${event.name}: ${member.name} · ${points} điểm${reason ? " · " + reason : ""}`);
    return true;
  }
  if (action === "addEventParticipant") {
    const event = club.events?.find(item => item.id === data.eventId);
    requireValue(event, "Không tìm thấy sự kiện.");
    requireValue(!event.dailyQuestEvent, "Điểm sự kiện được ghi tự động theo nhiệm vụ hằng ngày.");
    requireValue(!event.cancelledAt, "Sự kiện đã hủy.");
    const member = club.members.find(item => item.id === data.memberId);
    requireValue(member && member.role !== "admin", "Chỉ thêm tài khoản thành viên vào danh sách tính điểm sự kiện.");
    if (event.scoringMode === "perRound") {
      saveEventRoundCount(club, me, event, member, data, log, "direct");
      return true;
    }
    const existing = eventRegistration(club, event, member.id, data.registrationId);
    if (existing?.status === "confirmed") return true;
    const now = Date.now();
    requireEditableEventScores(event, now);
    requireValue(canAttendEvent(member, event), "Thành viên không hoạt động vào ngày tính điểm của sự kiện.");
    requireCurrentEventResult(event, memberEventRegistrations(club, event.id, member.id), data.previousResult, false);
    if (existing?.status === "declined" || existing?.status === "withdrawn") {
      requireValue(data.previousStatus === existing.status && data.previousDecisionAt === (existing.reviewedAt ?? existing.submittedAt),
        "Đăng ký đã thay đổi. Tải lại danh sách trước khi xác nhận.");
    }
    const reason = eventDecisionReason(data.reason);
    const at = new Date(now).toISOString();
    const contributionPoints = event.scoringMode === "contribution"
      ? pointAmount(data.contributionPoints, eventContributionError) : undefined;
    checkEventPointsFit(event, eventRounds(club, event.id, member.id).length + 1);
    const row = existing ?? newEventRegistration(event, member.id, at, false,
      allowsMultipleEventRounds(event) ? data.registrationId as string : undefined);
    row.registeredByMember ??= !row.confirmedDirectly && row.status !== "withdrawn";
    // Confirm attendance without recording a photo approval the reviewer did not make.
    preserveEventProofReview(row);
    row.date = event.endDate;
    row.week = weekId(event.endDate);
    row.quantity = 1;
    row.status = "confirmed";
    row.confirmedDirectly = true;
    writeEventDecision(row, me, now, reason);
    if (contributionPoints !== undefined) row.contributionPoints = contributionPoints;
    if (!existing) (club.activityRegistrations ??= []).push(row);
    clearEventAbsence(club, event, member, me, at);
    clearAbsenceDetails(row);
    log(`Xác nhận trực tiếp ${member.name} đã tham gia ${event.name}${reason ? " · " + reason : ""}`);
    return true;
  }
  if (action === "cancelEvent") {
    const event = club.events?.find(event => event.id === data.id);
    requireValue(event, "Không tìm thấy sự kiện.");
    if (event.cancelledAt) return true;
    requireEditableEventScores(event);
    event.cancelledAt = new Date().toISOString();
    log(`Hủy sự kiện ${event.name}`);
    return true;
  }
  if (action === "restoreEvent") {
    const event = club.events?.find(event => event.id === data.id);
    requireValue(event, "Không tìm thấy sự kiện.");
    if (!event.cancelledAt) return true;
    requireEditableEventScores(event);
    requireValue(event.cancelledAt === data.cancelledAt, "Sự kiện vừa thay đổi. Tải lại và kiểm tra trước khi khôi phục.");
    delete event.cancelledAt;
    settleEndedEventRegistrations(club, Date.now(), event.id);
    log(`Khôi phục sự kiện ${event.name}`);
    return true;
  }
  if (action === "deductPoints") {
    const member = club.members.find(m => m.id === data.memberId);
    requireValue(member, "Không tìm thấy thành viên.");
    requireValue(member.role !== "admin", "Điểm chỉ áp dụng cho tài khoản thành viên.");
    const event = data.eventId === undefined ? undefined : club.events?.find(item => item.id === data.eventId);
    requireValue(data.eventId === undefined || event && !event.cancelledAt && !event.dailyQuestEvent, "Chọn sự kiện còn hiệu lực.");
    const records = event ? memberEventRegistrations(club, event.id, member.id) : [];
    const previousAbsence = event ? recordedEventAbsence(club, event.id, member.id) : undefined;
    if (event) {
      requireEditableEventScores(event);
      requireValue(hasMemberEventRegistration(records), "Chỉ ghi vắng cho thành viên đã đăng ký sự kiện.");
      requireValue(recordedEventQuantity(records) === 0, "Thành viên đã có lượt tham gia được duyệt.");
      requireValue(previousAbsence || eventAbsenceReady(event, records),
        "Chỉ ghi vắng sau khi sự kiện kết thúc hoặc khi sự kiện đang diễn ra và đã ghi nhận 0 lượt.");
    }
    const { week, date, month } = event ? { week: weekId(event.endDate), date: event.endDate, month: undefined } : datedPoints(club, member, data);
    const time = event ? event.endTime : manualPointTime(data.time);
    const individual = data.individual === true ? true : undefined;
    const rawCommittee = data.committee;
    requireValue(rawCommittee === undefined || rawCommittee === "" || isCommitteeKind(rawCommittee), "Chọn ban trừ điểm hợp lệ.");
    const committee = rawCommittee || undefined;
    requireValue(!event || !committee && !individual, "Điểm vắng sự kiện ghi vào Điểm trừ.");
    const { replacesId, expectedCreatedAt } = data;
    const editingDated = !event && typeof expectedCreatedAt === "string" && typeof replacesId === "string" && !!month;
    requireValue(expectedCreatedAt === undefined || editingDated, "Khoản trừ cần sửa không hợp lệ.");
    requireValue(replacesId === undefined || (typeof replacesId === "string" && !!(committee || event || editingDated)), "Chọn khoản trừ cần điều chỉnh.");
    const id = text(data.id, 80), note = text(data.reason);
    const reason = event ? `Vắng sự kiện ${event.name}${note ? " · " + note : ""}`.slice(0, 500) : note;
    requireValue(/^[a-zA-Z0-9_-]{8,80}$/.test(id), "Mã khoản trừ không hợp lệ. Tải lại trang và thử lại.");
    requireValue(isPointAmount(data.points) && (!!event || data.points > 0), event
      ? "Số điểm trừ từ 0 đến 100.000 và tối đa 2 chữ số thập phân."
      : "Số điểm trừ phải lớn hơn 0, tối đa 100.000 và tối đa 2 chữ số thập phân.");
    requireValue(reason.length >= 3, "Nhập lý do trừ điểm từ 3 ký tự.");
    const existing = club.pointDeductions?.find(r => r.id === id);
    if (existing) {
      requireValue(existing.memberId === member.id && existing.week === week && existing.date === date && existing.time === time &&
        existing.individual === individual && existing.points === data.points && existing.reason === reason &&
        existing.committee === committee && existing.replacesId === replacesId && existing.eventId === event?.id,
        "Khoản trừ đã được lưu với nội dung khác. Tải lại trang.");
      return true;
    }
    if (event) requireCurrentEventResult(event, records, data.previousResult, false);
    else if (!individual && !editingDated) requireUnconsolidatedPoints(club, member.id, date, "deduct", committee ?? "");
    const previous = event ? previousAbsence
      : replacesId === undefined ? undefined : club.pointDeductions?.find(row => row.id === replacesId);
    requireValue(event ? previous?.id === replacesId : replacesId === undefined ||
      (previous && !previous.eventId && previous.memberId === member.id && !previous.cancelledAt &&
        (editingDated ? !previous.monthlyPointEdits && previous.createdAt === expectedCreatedAt && previous.date === date &&
          activeScoreCommittee(previous.committee) === committee && previous.individual === individual : !!previous.committee) &&
        (month ? previous.date.startsWith(month + "-") : previous.week === week)),
      "Khoản trừ đã thay đổi hoặc không còn hợp lệ. Tải lại để kiểm tra.");
    if (previous && !event) requireUnconsolidatedPoints(club, member.id, previous.date, "deduct", monthlyPointScope(previous));
    const createdAt = new Date().toISOString();
    const row: PointDeduction = {
      id, memberId: member.id, week, date, time, individual, points: data.points, reason, createdAt, createdBy: me.id,
      ...(event ? { eventId: event.id } : {}),
      ...(committee ? { committee } : {}),
      ...(replacesId ? { replacesId } : {}),
      ...(editingDated && previous?.personal ? { personal: true } : {}),
      ...(editingDated && previous?.ratedScope ? { ratedScope: previous.ratedScope } : {}),
    };
    if (previous) revokeDeduction(previous, me, createdAt, "Đã điều chỉnh khoản trừ");
    (club.pointDeductions ??= []).push(row);
    const points = -activityPointsFor(club, { ...row, kind: "deduction", quantity: row.points });
    const scope = committee ? " · " + committeeScoreLabel(committee) : "";
    if (event && row.points === 0) log(`Ghi vắng: ${member.name}, ngày ${date}. Lý do: ${reason}`);
    else log(`${previous ? "Điều chỉnh trừ" : "Trừ"} ${formatScore(points)} điểm: ${member.name}${scope}, ngày ${date}. Lý do: ${reason}`);
    return true;
  }
  if (action === "cancelPointDeduction") {
    const row = club.pointDeductions?.find(r => r.id === data.id);
    requireValue(row, "Không tìm thấy khoản trừ điểm.");
    requireUnconsolidatedPoints(club, row.memberId, row.date, "deduct", monthlyPointScope(row));
    const event = row.eventId ? club.events?.find(item => item.id === row.eventId) : undefined;
    if (event) requireEditableEventScores(event);
    else if (data.month !== undefined) {
      requireEditablePointsMonth(data.month);
      requireValue(row.date.startsWith(data.month + "-"), "Khoản trừ không thuộc tháng đang chọn.");
    }
    else requireEditablePointsWeek(row.week);
    if (row.cancelledAt) return true;
    const reason = text(data.reason);
    requireValue(reason.length >= 3, event ? "Nhập lý do bỏ ghi vắng từ 3 ký tự." : "Nhập lý do hủy khoản trừ từ 3 ký tự.");
    revokeDeduction(row, me, new Date().toISOString(), reason);
    const member = club.members.find(m => m.id === row.memberId);
    const points = -activityPointsFor(club, { ...row, kind: "deduction", quantity: row.points });
    const scope = row.committee ? " · " + committeeScoreLabel(row.committee) : "";
    if (event) log(`Bỏ ghi vắng ${event.name} · ${member?.name ?? "Thành viên"} · ${reason}`);
    else log(`Hủy khoản trừ ${formatScore(points)} điểm: ${member?.name ?? "Thành viên"}${scope}, ngày ${row.date}. Lý do hủy: ${reason}`);
    return true;
  }
  if (action === "reviewActivity") {
    reviewEventRegistration(club, me, data, log);
    return true;
  }
  const member = club.members.find((m) => m.id === data.memberId);
  requireValue(member, "Không tìm thấy thành viên.");
  requireValue(member.role !== "admin", "Điểm chỉ áp dụng cho tài khoản thành viên.");
  const { week, date, month } = datedPoints(club, member, data);
  requireValue(isManualActivityKind(data.kind), "Chọn mục điểm hợp lệ. Các hoạt động khác được ghi qua Tạo sự kiện.");
  const kind = data.kind;
  requireValue(!isRetiredRatedActivity(club, kind), "Tiêu chí này đã ngừng sử dụng.");
  const day = today();
  const criterion = kind === "criterion" ? activeScoreCriteria(club, day).find(item => item.id === data.criterionId) : undefined;
  if (kind === "criterion") {
    requireValue(criterion && date >= criterion.startsOn, "Tiêu chí chưa có hiệu lực tại ngày ghi điểm hoặc đã ngừng sử dụng.");
    requireValue(date <= day, "Ngày ghi điểm tiêu chí không được sau hôm nay.");
  }
  const criterionId = criterion?.id;
  let count: number, points: number | undefined, committee: CommitteeKind | undefined;
  if (kind === "special") {
    points = pointAmount(data.points,
      "Điểm riêng phải từ 0 đến 100.000, tối đa 2 chữ số thập phân. Nhập số điểm trực tiếp.");
    count = points > 0 ? 1 : 0;
  } else if (kind === "committee") {
    requireValue(data.committee === "" || isCommitteeKind(data.committee), "Chọn một trong các ban đang hoạt động.");
    committee = data.committee || undefined;
    points = committee ? pointAmount(data.points, "Điểm theo ban phải từ 0 đến 100.000, tối đa 2 chữ số thập phân.") : 0;
    count = committee ? 1 : 0;
  } else {
    count = quantity(data.quantity, 0);
  }
  const rows = club.manualActivities ??= [];
  const individual = kind !== "criterion" && data.individual === true ? true : undefined;
  const locked = new Set(club.sharing?.locked.map(entry => entry.sourceKey).filter(key => key !== undefined));
  const replay = typeof data.entryId === "string" ? rows.find(row => row.id === data.entryId) : undefined;
  const note = text(data.note);
  if (replay) {
    const time = manualPointTime(data.time, replay.time);
    requireValue(replay.memberId === member.id && replay.week === week && replay.date === date && replay.kind === kind &&
      replay.quantity === count && replay.points === points && replay.committee === committee && replay.criterionId === criterionId && replay.time === time &&
      replay.individual === individual && replay.note === note, "Khoản điểm đã được lưu với nội dung khác. Tải lại trang.");
    return true;
  }
  const explicitIndividual = month && individual && typeof data.previousEntryId === "string"
    ? rows.find(row => row.id === data.previousEntryId && row.memberId === member.id && row.date === date && row.individual &&
      row.kind === kind && !row.monthlyPointEdits && !locked.has(sharingSourceKey("manual", row.id))) : undefined;
  const editable = individual ? explicitIndividual ? [explicitIndividual] : []
    : editableManualActivities(club, member.id, month ? { month } : { week }, kind, locked, criterionId);
  if (criterion && !month)
    requireValue(editable.length || !rows.some(row => row.memberId === member.id && row.week === week && row.kind === kind &&
      row.criterionId === criterionId), "Khoản điểm đã chốt. Chỉ có thể xem chi tiết.");
  if (kind === "committee" && !committee && !month)
    requireValue(editable.length <= 1, "Chọn ban và nhập 0 điểm để bỏ điểm của ban đó.");
  const sameKind = kind === "committee" && committee
    ? editable.filter(row => activeScoreCommittee(row.committee) === committee) : editable;
  const old = month ? sameKind.find(row => row.id === data.previousEntryId) : sameKind[0];
  if (!individual) {
    const scope = monthlyPointScope({ kind, criterionId, committee: committee ?? old?.committee });
    requireUnconsolidatedPoints(club, member.id, date, "add", scope);
  }
  requireValue(data.previousEntryId === undefined || data.previousEntryId === (old?.id ?? null),
    "Khoản điểm vừa thay đổi hoặc đã chốt. Tải lại trước khi nhập điểm.");
  const time = manualPointTime(data.time, old?.date === date ? old.time : undefined);
  if (month && old) {
    if (old.date === date && old.time === time && old.quantity === count && old.points === points && old.note === note) return true;
    requireValue(old.updatedAt === data.expectedUpdatedAt, "Khoản điểm vừa được cập nhật. Tải lại trước khi sửa.");
  }
  const entryId = typeof data.entryId === "string" && /^[\w-]{8,80}$/.test(data.entryId) ? data.entryId : uid();
  const row: ManualActivity = { id: old?.id ?? entryId, memberId: member.id, week, date, time, individual, kind, quantity: count, points,
    pointsPerOccurrence: old?.date === date ? old.pointsPerOccurrence : undefined,
    committee, criterionId, note, updatedAt: new Date().toISOString(), updatedBy: me.id };
  if (old) Object.assign(old, row); else rows.push(row);
  const value = kind === "special" ? `${points} điểm` : kind === "committee" ? (committee ? `${committeeLabels[committee]} · ${points} điểm` : "Bỏ điểm theo ban") : `${count} lượt`;
  const label = kind === "criterion" ? activityName(club, row) : activityLabels[kind];
  log(`${old ? "Sửa" : "Nhập"} ${label}: ${member.name}, ${value}, ngày ${date}${time ? ` lúc ${time}` : ""}${note ? ` · ${note}` : ""}`);
  return true;
}
