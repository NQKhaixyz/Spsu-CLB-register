import { activityKinds, activityScoreFor, attendanceScoreCapAdjustment, type ActivityScoreIndex, type ActivityRates, type ActivityRegistration, type ManualActivity, type ClubEvent, type PointDeduction, type CommitteeRates } from "./activity";
import type { WorkFile } from "./work-files";
import type { StoredActivityNotice, StoredDirectNotice, StoredEventAnnouncement } from "./notification-types";
import type { GamesState } from "./games";
import type { CityState } from "./nhip-pho";
import type { CreditExchangePointEntry, MonthlyCreditAward, MonthlyCreditUse } from "./credit-exchange";
import type { DecemberCreditReset } from "./december-credit-reset";
import type { ClubForm, ClubFormView } from "./club-forms";
import type { FormTemplateRecord } from "./form-templates";
import type { ClubAssignment, ClubAssignmentView } from "./club-assignments";
import type { SharedLink } from "./shared-links";
import type { BulletinPost, BulletinView } from "./bulletin";
import type { BulletinMonthScores } from "./bulletin-score";
import type { BulletinUpload } from "./bulletin-media";
import { executivePenaltyStartDate, matchesCommittee, wasOnExecutiveCommittee, type CommitteeKind, type CommitteeMembership } from "./committees";
import type { FontId } from "./interface-fonts";
import type { InterfaceTheme } from "./interface-themes";
import type { StoredSidebarTab } from "./workspace-navigation";
import type { MeetingColumn } from "./meeting-columns";
import type { ScoreColumnPeriod } from "./score-columns";
import type { MemberPosition } from "./member-positions";
import type { HustAcademicUnit } from "./hust-academic-units";
import { dutyRegistrationStart, dutyShiftsOverlap, dutySlots, type DutySlot } from "./duty-slots";
import type { DutySwapRequest } from "./duty-registration";
import type { DutySupport, DutySupportCategory } from "./duty-support";
import { applyDutyTimes, historicalDutyMorningCutoff, initializeDutyTimeInheritance, type DutyWeekTimes, type HistoricalDutyMorningCorrection } from "./duty-times";
import type { FeedbackResetReceipt, FeedbackView, StoredFeedback } from "./feedback";
import type { ScoreStanding } from "./score-ranks";
import type { SemesterScoreRange } from "./semester-scores";
import type { MonthlyScoreAdjustment } from "./monthly-score-import";
import type { RatedActivityKind, ScoreCriterion } from "./score-criteria";
import { canChangeScoreThrough, scoreChangeThrough } from "./score-deadlines";
import { parseVietnamDateTime } from "./vietnam-date-time";
import { assignmentActivityTotal, type AssignmentActivityRecord } from "./assignment-activity";
import { roundSharingScore, sharingAdjustmentFor, sharingScoreBook, type SharingScoreIndex } from "./sharing-scores";
import type { SharingAdjustment, SharingAmounts, SharingState } from "./sharing-types";
import {
  academicWeekFor,
  activeAvailabilityDatasetFor,
  createDutyAvailability,
  dutyAcademicWeek,
} from "./availability";
export type Registration = "unregistered" | "attending" | "absent" | "pending";
export type DutyResult =
  | "unverified"
  | "completed"
  | "unexcused"
  | "excused"
  | "cancelled";
export type Member = CommitteeMembership & {
  id: string;
  name: string;
  studentId: string;
  userId?: string;
  email?: string;
  role: "admin" | "member";
  position?: MemberPosition;
  academicUnit?: HustAcademicUnit;
  avatarId?: string;
  fontPreference?: FontId;
  themePreference?: InterfaceTheme;
  sidebarOrder?: (StoredSidebarTab | "overview")[];
  active: boolean;
  joined: string;
  left?: string;
  pastPauses?: { pausedOn: string; resumedOn: string }[];
  availability: string[];
  availabilityOverrides?: Record<string, boolean>;
  extraDuties: boolean;
  needsStudentId?: boolean;
  loginName?: string;
};
export type Entry = {
  memberId: string;
  status: Registration;
  reason: string;
  request?: string;
  decision?: string;
  absent?: boolean;
  excused: boolean;
  passed: boolean;
  formPassed?: true;
  attendanceVerified?: boolean;
};
export type Week = {
  id: string;
  meetingDate: string;
  time: string;
  location: string;
  meetingSetupSaved?: true;
  cancelled: boolean;
  closed: boolean;
  entries: Entry[];
  closingSnapshot?: { before: Entry[]; after: Entry[] };
  reopenedForCorrection?: boolean;
  autoClosedAt?: number;
  autoClosePaused?: true;
};
export type Assignment = {
  memberId: string;
  manual?: boolean;
  selfRegistered?: true;
  originalId?: string;
  result: DutyResult;
  attendanceVerifiedByAdmin?: true;
  late?: boolean;
  lateSetByAdmin?: true;
  firstEvidenceSubmittedAt?: number;
  missedDutySubmissions?: "photo" | "recap" | "both";
  availabilityNote?: string;
  note?: string;
  recap?: { text: string; submittedAt?: string; updatedAt: string; images?: WorkFile[] };
};
export type DutyStaffing = { capacity: number; mode: "signup" | "auto" };
export type Shift = {
  id: string;
  date: string;
  period: "am" | "pm";
  slot?: DutySlot;
  assignments: Assignment[];
  capacity?: number;
  staffing?: DutyStaffing;
  support?: DutySupport;
  draft?: boolean;
  withdrawnOn?: string;
  wasPublished?: true;
  startTime?: string;
  endTime?: string;
  originalTimes?: { startTime?: string; endTime?: string; slot?: DutySlot };
  location?: string;
  academicWeek?: number;
  cancelled?: boolean;
  cancelReason?: string;
  cancelledByDutyPeriod?: true;
  cancelledAt?: string;
  cancellationSnapshot?: Assignment[];
};
export type Schedule = {
  month: string;
  peoplePerShift?: number;
  published: boolean;
  shifts: Shift[];
  pendingDutyWeek?: string;
  availabilityVersion?: string;
  sourceFilename?: string;
};
export const dutyLocationLimit = 160;
export type DutyWeekLocation = { default?: string; days?: Record<string, string> };
export type Rule = {
  activities?: ActivityRates;
  committees?: CommitteeRates;
  month: string;
  A: number;
  B: number;
  C: number;
  D: number;
  lateAttendancePenalty?: number;
  E?: number;
  F?: number;
  monthlyMeetingBonus?: number;
  executivePenaltyMultiplier?: number;
};
const defaultExecutivePenaltyMultiplier = 2;
export type AvailabilityDetail = {
  sourceRow: number;
  name: string;
  day: string;
  period: string;
  weeks: string;
  note: string;
};
export type AvailabilityDataset = {
  filename: string;
  importedAt: string;
  importedBy: string;
  rows: AvailabilityDetail[];
  settings?: AvailabilitySettings;
  memberLinks?: Record<string, string>;
};
export type AcademicWeekAnchor = { anchorDate: string; anchorWeek: number };
export type AvailabilitySettings = AcademicWeekAnchor & {
  startDate: string;
  amStart: string;
  amEnd: string;
  pmStart: string;
  pmEnd: string;
  allowedLateMinutes: number;
  ignoreSourceNotes: boolean;
};
export type Club = {
  ownerId: string;
  sidebarOrder?: StoredSidebarTab[];
  meetingColumns?: MeetingColumn[];
  scoreColumnOrders?: Partial<Record<ScoreColumnPeriod, string[]>>;
  semesterScoreRange?: SemesterScoreRange;
  semesterScoreDraft?: SemesterScoreRange;
  academicWeekAnchors?: AcademicWeekAnchor[];
  name: string;
  demo: boolean;
  members: Member[];
  weeks: Week[];
  standardMeetingSetupApplied?: true;
  schedules: Schedule[];
  dutyLocations?: Record<string, DutyWeekLocation>;
  dutyTimes?: Record<string, DutyWeekTimes>;
  dutyCheckInGraceMinutes?: number;
  dutySupportCategories?: DutySupportCategory[];
  archivedDutySupportCategoryIds?: string[];
  dutyCancellations?: { dates: string[]; weeks: string[] };
  dutyTimeInheritanceSince?: string;
  historicalDutyMorningCorrection?: HistoricalDutyMorningCorrection;
  dutyPhotoTimestampsMigrated?: true;
  links?: SharedLink[];
  bulletinPosts?: BulletinPost[];
  bulletinMonthScores?: BulletinMonthScores;
  activityNotices?: StoredActivityNotice[];
  eventAnnouncements?: StoredEventAnnouncement[];
  dismissedNoticeIds?: Record<string, string[]>;
  roundEventNoticesSince?: number;
  directNotices?: StoredDirectNotice[];
  memberFeedback?: StoredFeedback[];
  sharing?: SharingState;
  creditSharingSince?: number;
  monthlyCreditUses?: MonthlyCreditUse[];
  monthlyCreditAwards?: MonthlyCreditAward[];
  decemberCreditReset?: DecemberCreditReset;
  forms?: ClubForm[];
  formTemplates?: FormTemplateRecord[];
  clubAssignments?: ClubAssignment[];
  games?: GamesState;
  feedbackResetReceipt?: FeedbackResetReceipt;
  bulletinUploads?: BulletinUpload[];
  rules: Rule[];
  activityRegistrations?: ActivityRegistration[];
  events?: ClubEvent[];
  publishedDailyQuestEventId?: string;
  pointDeductions?: PointDeduction[];
  manualActivities?: ManualActivity[];
  scoreCriteria?: ScoreCriterion[];
  retiredRatedActivities?: Partial<Record<RatedActivityKind, string>>;
  peerSupportRestored?: { previouslyRetired: boolean };
  monthlyScoreAdjustments?: MonthlyScoreAdjustment[];
  assignmentActivityRecords?: AssignmentActivityRecord[];
  decemberAssignmentRatesApplied?: true;
  cityGame?: CityState;
  days: number[];
  peoplePerShift?: number;
  availabilityVersion: string;
  dutySignupWeeks?: Record<string, { published?: true; autoFilledAt?: number; reopenedAt?: number; draftClearance?: { at: number; count: number } }>;
  dutySignupOverrides?: Record<string, "open" | "closed">;
  dutySignupDayOverrides?: Record<string, "open" | "closed">;
  dutySwapRequests?: DutySwapRequest[];
  deletedWeeks?: string[];
  deletedDutyDates?: string[];
  deletedMeetingWeeks?: string[];
  dutyWithdrawal?: { week: string; count: number };
  availabilityDataset?: AvailabilityDataset;
  activeAvailabilityDataset?: AvailabilityDataset;
  testAccountsDisabled?: boolean;
  testDataCleanedAt?: string;
  officialSince?: string;
  demoArchive?: {
    archivedAt: string;
    members: Member[];
    weeks: Week[];
    schedules: Schedule[];
  };
  logs: { at: string; actor: string; actorId?: string; text: string }[];
};
export type View = {
  club: Club;
  me: Member | null;
  isAdmin: boolean;
  identity: { name: string; email: string };
  setup: boolean;
  revision: number;
  weeklyScores?: WeeklyScore[];
  equippedGameTitles?: Record<string, import("./game-titles").GameTitleId>;
  monthlyAvatarRanks?: { month: string; memberIds: string[] };
  currentMonthScores?: { month: string; rows: ScoreStanding[] };
  creditExchangePoints?: CreditExchangePointEntry[];
  feedback?: FeedbackView[];
  sharingReport?: { adjustments: SharingAdjustment[]; lockedManualKeys: string[] };
  personalMonthlyScores?: Record<string, ReturnType<typeof scoreFor>>;
  directoryAvailability?: Record<string, Pick<AvailabilityDetail, "day" | "period" | "weeks" | "note">[]>;
  currentAcademicWeek?: number;
  bulletin?: BulletinView;
  forms?: ClubFormView[];
  assignments?: ClubAssignmentView[];
  eventRoster?: import("./activity").EventRoster;
};
export const statusNames: Record<Registration, string> = {
  unregistered: "Chưa đăng ký",
  attending: "Tham gia",
  absent: "Xin vắng",
  pending: "Chưa xử lý",
};
export const dutyNames: Record<DutyResult, string> = {
  unverified: "Chưa xác minh",
  completed: "Đã trực",
  unexcused: "Vắng không phép",
  excused: "Vắng có phép",
  cancelled: "Kíp đã hủy",
};
export const uid = () => crypto.randomUUID();
const vietnamDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});
export function today(now = new Date()) {
  return vietnamDay.format(now);
}
export function addDays(date: string, amount: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}
export function weekday(date: string) {
  return new Date(date + "T12:00:00Z").getUTCDay();
}
export function weekId(date = today()) {
  return addDays(date, -((weekday(date) + 6) % 7));
}
export function weeklyScoreEditUntil(week: string) {
  return scoreChangeThrough(addDays(week, 6));
}
export function canEditWeeklyScore(week: string, now = new Date()) {
  return week <= today(now) && canChangeScoreThrough(addDays(week, 6), now);
}
export function dutyWeekLocationFor(club: Pick<Club, "dutyLocations">, week: string) {
  let latest: { week: string; location: string } | undefined;
  for (const [start, settings] of Object.entries(club.dutyLocations ?? {})) {
    if (settings.default && start <= week && (!latest || start > latest.week)) {
      latest = { week: start, location: settings.default };
    }
  }
  return latest;
}

export function dutyLocationFor(club: Pick<Club, "dutyLocations">, shift: Pick<Shift, "date" | "location">) {
  if (shift.location) return shift.location;
  const week = weekId(shift.date);
  return club.dutyLocations?.[week]?.days?.[shift.date] || dutyWeekLocationFor(club, week)?.location;
}
export function dutyLocationLabel(
  shift: Pick<Shift, "location"> & Partial<Pick<Shift, "date">>,
  club?: Pick<Club, "dutyLocations">,
) {
  return ((club && shift.date ? dutyLocationFor(club, { date: shift.date, location: shift.location }) : shift.location) ||
    "Chưa cập nhật địa điểm");
}
export function monthDays(month: string) {
  const result: string[] = [];
  for (let d = month + "-01"; d.slice(0, 7) === month; d = addDays(d, 1))
    result.push(d);
  return result;
}
const shortDate = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
export function dateLabel(date: string, year = false) {
  if (!date) return "Chưa đặt ngày";
  return (year ? fullDate : shortDate).format(new Date(date + "T12:00:00Z"));
}
export function monthLabel(month: string) {
  return `Tháng ${Number(month.slice(5))}, ${month.slice(0, 4)}`;
}
export function monthlyCreditPointCents(club: Club, memberId: string, month: string) {
  return (club.monthlyCreditAwards ?? []).reduce((points, award) =>
    award.memberId === memberId && award.month === month ? points + award.pointCents : points, 0);
}
export function monthlyPointsSpentOnCredits(club: Club, memberId: string, month: string) {
  const units = (club.monthlyCreditUses ?? []).reduce((sum, use) =>
    use.memberId === memberId && use.month === month ? sum + use.units : sum, 0);
  return units / 20;
}
export const meetingSlipPolicyStartMonth = "2026-12";
export const meetingSlipPolicyApplies = (date: string) => date >= meetingSlipPolicyStartMonth + "-01";
export const requiredMeetingSlipStartDate = "2026-12-20";
export const requiresMeetingSlip = (date: string) => date >= requiredMeetingSlipStartDate;
export const defaultLateAttendancePenalty = 0.5;
export const fixedAbsencePenalty = 1;
const fixedAttendancePenaltyMonth = "2026-12";
export const usesFixedAttendancePenalties = (dateOrMonth: string) => dateOrMonth >= fixedAttendancePenaltyMonth;

export function rulesFor(club: Club, month: string) {
  const applicable = club.rules
    .filter((r) => r.month <= month)
    .sort((a, b) => b.month.localeCompare(a.month));
  const rule: Rule = applicable[0] ?? { month, A: 0, B: 0, C: 0, D: 0 };
  // Rule snapshots created before the attendance bonus may omit it.
  const E = rule.E ?? applicable.find(r => typeof r.E === "number")?.E ?? 0;
  const F = applicable.find(r => r.month >= meetingSlipPolicyStartMonth && typeof r.F === "number")?.F;
  const monthlyMeetingBonus = month < meetingSlipPolicyStartMonth ? 0 :
    applicable.find(r => r.month >= meetingSlipPolicyStartMonth && typeof r.monthlyMeetingBonus === "number")?.monthlyMeetingBonus ?? 0.5;
  const executivePenaltyMultiplier = applicable.find(r => typeof r.executivePenaltyMultiplier === "number")?.executivePenaltyMultiplier
    ?? defaultExecutivePenaltyMultiplier;
  const fixedAttendance = usesFixedAttendancePenalties(month);
  const configuredLatePenalty = applicable.find(r =>
    usesFixedAttendancePenalties(r.month) && typeof r.lateAttendancePenalty === "number")?.lateAttendancePenalty;
  return { ...rule, E, F, monthlyMeetingBonus, executivePenaltyMultiplier,
    B: fixedAttendance ? fixedAbsencePenalty : rule.B,
    D: fixedAttendance ? configuredLatePenalty ?? defaultLateAttendancePenalty : rule.D };
}
export function createClub(ownerId: string): Club {
  return {
    ownerId,
    name: "Nhịp Đội",
    demo: false,
    members: [],
    weeks: [],
    schedules: [],
    rules: [{ month: "2000-01", A: 0, B: 0, C: 0, D: 0 }],
    days: [1, 2, 3, 4, 5],
    availabilityVersion: "",
    logs: [],
  };
}
export const isRosterMember = (member: Member) => member.role === "member";
export const adminMemberIds = (club: Pick<Club, "members">) =>
  new Set(club.members.filter(member => !isRosterMember(member)).map(member => member.id));
export const rosterAssignments = (rows: Assignment[], adminIds: ReadonlySet<string>) =>
  rows.filter(row => !adminIds.has(row.memberId));

const standardMeetingWeek = "2026-12-21";
const standardMeetingSetup = { time: "18:00", location: "Phòng sinh hoạt Đội" };
const legacyDefaultMeetingTime = "18:30";

function defaultMeetingSetup(week: string) {
  return week >= standardMeetingWeek ? standardMeetingSetup : { ...standardMeetingSetup, time: legacyDefaultMeetingTime };
}

function replaceLegacyMeetingSetup(setup: Pick<Week, "time" | "location">) {
  return {
    time: setup.time === "17:50" ? standardMeetingSetup.time : setup.time,
    location: /^(?:phòng\s+)?d[68][\s.\-–]*105$/iu.test(setup.location?.trim() ?? "") ? standardMeetingSetup.location : setup.location,
  };
}

function hasMeetingSetup(week: Week) {
  const defaults = defaultMeetingSetup(week.id);
  return week.meetingDate || week.meetingSetupSaved ||
    (week.time && week.time !== defaults.time && week.time !== legacyDefaultMeetingTime) ||
    (week.location && week.location !== defaults.location);
}

export function meetingSetupFor(weeks: readonly Week[], week: Week) {
  if (week.closed || hasMeetingSetup(week)) return { time: week.time, location: week.location };
  const defaults = defaultMeetingSetup(week.id);
  if (week.cancelled) return defaults;
  let previous: Week | undefined;
  for (const candidate of weeks) {
    if (candidate.id < week.id && (!previous || candidate.id > previous.id) &&
        !candidate.cancelled && candidate.time && hasMeetingSetup(candidate)) previous = candidate;
  }
  if (!previous) return defaults;
  if (week.id >= standardMeetingWeek && previous.id < standardMeetingWeek) return replaceLegacyMeetingSetup(previous);
  return { time: previous.time, location: previous.location };
}

export function applyStandardMeetingSetup(club: Club, at: number) {
  if (club.standardMeetingSetupApplied || today(new Date(at)) < standardMeetingWeek) return false;
  for (const week of club.weeks) {
    if (week.id < standardMeetingWeek || week.closed) continue;
    const startsAt = week.meetingDate && parseVietnamDateTime(`${week.meetingDate}T${week.time}`);
    if (typeof startsAt === "number" && startsAt <= at) continue;
    Object.assign(week, replaceLegacyMeetingSetup(week));
  }
  club.standardMeetingSetupApplied = true;
  return true;
}

export function syncWeeks(club: Club, date = today()) {
  const current = weekId(date);
  const members = club.members.filter(isRosterMember);
  const adminIds = adminMemberIds(club);
  let changed = initializeDutyTimeInheritance(club, current);
  const latest = [...club.weeks].sort((a, b) => b.id.localeCompare(a.id))[0]
    ?.id;
  // Catch up after downtime without losing unregistered members in skipped weeks.
  if (latest)
    for (let id = addDays(latest, 7); id <= current; id = addDays(id, 7)) {
      if (club.deletedWeeks?.includes(id) || club.deletedMeetingWeeks?.includes(id)) continue;
      club.weeks.push({
        id,
        meetingDate: "",
        ...defaultMeetingSetup(id),
        closed: false,
        cancelled: false,
        entries: members
          .filter(
            (m) => m.joined <= addDays(id, 6) && !pausedForScoreWeek(m, id),
          )
          .map((m) => newEntry(m.id)),
      });
      changed = true;
    }
  const now = new Date();
  const actualDate = today(now);
  for (const w of club.weeks)
    if (!w.closed && addDays(w.id, 7) <= date && (!w.reopenedForCorrection || date > weeklyScoreEditUntil(w.id))) {
      if (date === actualDate && (meetingAutoCloseAt(w) ?? 0) > now.getTime()) continue;
      closeWeek(w, adminIds);
      club.logs.unshift({
        at: new Date().toISOString(),
        actor: "Hệ thống",
        text: `Tự chốt tuần ${w.id}`,
      });
      changed = true;
    }
  if (!club.weeks.some((w) => w.id === current)) {
    club.weeks.push({
      id: current,
      meetingDate: "",
      ...defaultMeetingSetup(current),
      closed: false,
      cancelled: false,
      entries: members
        .filter((m) => m.active && m.joined <= date)
        .map((m) => newEntry(m.id)),
    });
    changed = true;
  }
  const w = club.weeks.find((w) => w.id === current)!;
  if (!w.closed) {
    if (w.meetingDate) {
      const entries = w.entries.filter((e) => {
        const member = club.members.find((m) => m.id === e.memberId);
        return (
          e.status !== "unregistered" ||
          e.attendanceVerified ||
          !member ||
          isMemberOnDate(member, w.meetingDate)
        );
      });
      if (entries.length !== w.entries.length) {
        w.entries = entries;
        changed = true;
      }
    }
    for (const m of members.filter(
      (m) =>
        m.active &&
        m.joined <= date &&
        (!w.meetingDate || isMemberOnDate(m, w.meetingDate)),
    ))
      if (!w.entries.some((e) => e.memberId === m.id)) {
        w.entries.push(newEntry(m.id));
        changed = true;
      }
  }
  return changed;
}
export function isMemberOnDate(member: Member, date: string) {
  return member.joined <= date && (!member.left || member.left >= date) &&
    !member.pastPauses?.some(pause => pause.pausedOn < date && date < pause.resumedOn);
}
export const canAssignDutyMember = (member: Member, date: string) =>
  member.active && isRosterMember(member) && isMemberOnDate(member, date);

export function setMemberActive(member: Member, active: boolean, date = today()) {
  if (member.active === active) return;
  if (active && member.left && member.left < date)
    (member.pastPauses ??= []).push({ pausedOn: member.left, resumedOn: date });
  member.left = active ? undefined : date;
  member.active = active;
}
// Weeks are identified by their Monday. Include both the week of the pause and the week of return.
export function pausedForScoreWeek(member: Member, monday: string, through?: string) {
  return (!!member.left && member.left < monday) ||
    !!member.pastPauses?.some(pause => pause.pausedOn < monday && (through ?? addDays(monday, 6)) < pause.resumedOn);
}
export function monthlyReportRoster(club: Club, month: string, asOf = today()) {
  const end = monthDays(month).at(-1)!;
  const through = asOf.slice(0, 7) === month ? asOf : end;
  const monday = weekId(through);
  const hidden = new Set(club.members.filter(m => m.role === "admin" || pausedForScoreWeek(m, monday, through)).map(m => m.id));
  const assigned = new Set(club.schedules.filter(s => s.month === month).flatMap(s =>
    s.shifts.filter(shift => isDutyReportShift(s, shift) && !shift.cancelled)
      .flatMap(shift => shift.assignments.map(a => a.memberId)),
  ));
  return { hidden, members: club.members.filter(m => !hidden.has(m.id) && (assigned.has(m.id) || m.joined <= end)) };
}
export function reportMembers(club: Club, month: string, asOf = today()) {
  return monthlyReportRoster(club, month, asOf).members;
}
export function newEntry(memberId: string): Entry {
  return {
    memberId,
    status: "unregistered",
    reason: "",
    excused: false,
    passed: false,
  };
}
export function closeWeek(week: Week, adminIds?: ReadonlySet<string>) {
  if (week.closed) return;
  const before = structuredClone(week.entries);
  for (const e of week.entries) {
    if (adminIds?.has(e.memberId)) continue;
    if (e.status === "pending") {
      e.decision = "Chưa được duyệt khi chốt";
      e.status = "absent";
      e.absent = true;
    }
    if (e.status === "unregistered") {
      e.status = "absent";
      e.absent = true;
      e.excused = false;
    }
    if (e.status === "absent") e.absent = true;
    if (e.absent && !meetingSlipPolicyApplies(week.meetingDate)) e.passed = false;
  }
  week.closed = true;
  week.closingSnapshot = { before, after: structuredClone(week.entries) };
  delete week.reopenedForCorrection;
  delete week.autoClosePaused;
}

export function meetingAutoCloseAt(week: Pick<Week, "meetingDate" | "time" | "cancelled">) {
  if (!week.meetingDate || week.cancelled) return;
  const startsAt = parseVietnamDateTime(`${week.meetingDate}T${week.time}`);
  if (startsAt !== undefined && Number.isFinite(startsAt)) return startsAt + 30 * 60_000;
}

export function settleScheduledMeetings(club: Club, at = Date.now()) {
  const now = new Date(at);
  const due = club.weeks.flatMap(week => {
    if (week.closed || week.reopenedForCorrection || week.autoClosePaused) return [];
    const deadline = meetingAutoCloseAt(week);
    return deadline !== undefined && deadline <= at && canChangeScoreThrough(addDays(week.id, 6), now) ? [{ week, deadline }] : [];
  });
  if (!due.length) return false;
  const adminIds = adminMemberIds(club);
  for (const { week, deadline } of due) {
    closeWeek(week, adminIds);
    week.autoClosedAt = deadline;
    club.logs.unshift({ at: now.toISOString(), actor: "Hệ thống", text: `Tự chốt cuộc họp tuần ${week.id}` });
  }
  return true;
}
export function reopenWeek(week: Week) {
  // Undo only the automatic close changes; preserve any subsequent BĐH edits.
  const snapshot = week.closingSnapshot;
  if (snapshot) {
    week.entries = week.entries.map((entry) => {
      const before = snapshot.before.find((e) => e.memberId === entry.memberId);
      const after = snapshot.after.find((e) => e.memberId === entry.memberId);
      if (!before || !after || entry.attendanceVerified) return entry;
      const { formPassed, ...attendance } = entry;
      const { formPassed: _closedForm, ...closedAttendance } = after;
      if (JSON.stringify(attendance) !== JSON.stringify(closedAttendance)) return entry;
      const restored = structuredClone(before);
      if (formPassed) restored.formPassed = true;
      else delete restored.formPassed;
      return restored;
    });
  }
  week.closed = false;
  if (week.id < weekId()) week.reopenedForCorrection = true;
  const deadline = meetingAutoCloseAt(week);
  if (deadline !== undefined && deadline <= Date.now()) week.autoClosePaused = true;
  delete week.autoClosedAt;
  delete week.closingSnapshot;
}
export const shiftCapacity = (shift: Shift) => shift.staffing?.capacity ?? (shift.slot ? 1 : shift.capacity ?? 2);
export const isShiftPublished = (schedule: Schedule, shift: Shift) =>
  schedule.published && !shift.draft;
export const isDutyReportShift = (schedule: Schedule, shift: Shift) =>
  isShiftPublished(schedule, shift) || shift.wasPublished === true;
export const isDutyWeekBlocked = (club: Club, week: string) =>
  !!(club.deletedWeeks?.includes(week) || club.dutyCancellations?.weeks.includes(week));
export const isDutyDateBlocked = (club: Club, date: string) =>
  !!(club.deletedDutyDates?.includes(date) || club.dutyCancellations?.dates.includes(date) || isDutyWeekBlocked(club, weekId(date)));
export function isUpcomingShift(shift: Shift, now = new Date()) {
  const date = today(now);
  return shift.date > date || (
    shift.date === date && !!shift.startTime &&
    Date.parse(shift.date + "T" + shift.startTime + ":00+07:00") > now.getTime()
  );
}
const isUnverifiedDutyAssignment = (assignment: Assignment) => assignment.result === "unverified" && !assignment.late;
const inactiveDutyMemberIds = (club: Club) => new Set(club.members.filter(member => !member.active).map(member => member.id));

export function removeInactiveDutyAssignments(club: Club, now = new Date()) {
  const inactive = inactiveDutyMemberIds(club);
  if (!inactive.size) return false;
  const date = today(now);
  let changed = false;
  for (const schedule of club.schedules) {
    for (const shift of schedule.shifts) {
      if (shift.date < date || (shift.date === date && !isUpcomingShift(shift, now))) continue;
      const originals = shift.cancellationSnapshot ?? shift.assignments;
      const removed = new Set(originals.filter(a => inactive.has(a.memberId) && isUnverifiedDutyAssignment(a)).map(a => a.memberId));
      if (!removed.size) continue;
      shift.assignments = shift.assignments.filter(a => !removed.has(a.memberId));
      if (shift.cancellationSnapshot) shift.cancellationSnapshot = shift.cancellationSnapshot.filter(a => !removed.has(a.memberId));
      changed = true;
    }
  }
  return changed;
}
const isUnverifiedDutyShift = (shift: Shift, adminIds?: ReadonlySet<string>) =>
  !shift.cancelled && shift.assignments.every(assignment =>
    adminIds?.has(assignment.memberId) || isUnverifiedDutyAssignment(assignment),
  );
export const canReplanDutyShift = (schedule: Schedule, shift: Shift, adminIds?: ReadonlySet<string>) =>
  !isShiftPublished(schedule, shift) && isUnverifiedDutyShift(shift, adminIds);

export function canWithdrawDutyShift(schedule: Schedule, shift: Shift, from: string, adminIds?: ReadonlySet<string>) {
  return isShiftPublished(schedule, shift) && isUnverifiedDutyShift(shift, adminIds) &&
    shift.date >= from && shift.date <= addDays(weekId(from), 6);
}

export function canEditDutyDraft(shift: Shift, now = new Date(), adminIds?: ReadonlySet<string>) {
  if (!shift.draft || !isUnverifiedDutyShift(shift, adminIds)) return false;
  if (!shift.withdrawnOn) return isUpcomingShift(shift, now);
  const end = addDays(weekId(shift.withdrawnOn), 6);
  return today(now) <= end && shift.date >= shift.withdrawnOn && shift.date <= end;
}
export const isChargeableLate = (a: Assignment) =>
  !!a.late && !["unexcused", "excused", "cancelled"].includes(a.result);
export const scorePenaltyMultiplier = (member: Member | undefined, date: string, multiplier = defaultExecutivePenaltyMultiplier) =>
  date >= executivePenaltyStartDate && member?.role === "member" && wasOnExecutiveCommittee(member, date) ? multiplier : 1;
const dutyPenaltyMultiplier = (rule: Rule, member: Member | undefined, date: string) =>
  usesFixedAttendancePenalties(date) ? 1 : scorePenaltyMultiplier(member, date, rule.executivePenaltyMultiplier);
export const latePenaltyFor = (a: Assignment, rule: Rule, member?: Member, date = "") =>
  isChargeableLate(a) ? (rule.D ?? 0) * scorePenaltyMultiplier(member, date, rule.executivePenaltyMultiplier) : 0;
export const dutyPointsFor = (a: Assignment, rule: Rule, member?: Member, date = "") =>
  (a.result === "completed" ? rule.A : a.result === "unexcused" ? -rule.B * dutyPenaltyMultiplier(rule, member, date) : 0) -
  latePenaltyFor(a, rule, member, date);

type AttendancePoints = Record<"completed" | "dutyMissed" | "meetingMissed" | "lateCount" | "passed", number>;

export const meetingAbsence = (closed: boolean, entry?: Entry) => !!(closed && entry?.absent && !entry.excused);
export function meetingConfirmation(week: Pick<Week, "meetingDate" | "cancelled" | "closed">, entry: Entry, change: Record<string, unknown>) {
  if (change.status !== undefined || change.absent !== undefined) return;
  if (change.passed === true && change.excused === undefined) return "passed";
  if (change.excused === true && change.passed === undefined && meetingResultEntry(week, entry).absent) return "excused";
}
export function canConfirmMeetingParticipation(entry: Entry, meetingDate: string) {
  if (requiresMeetingSlip(meetingDate)) return !!entry.formPassed;
  return meetingSlipPolicyApplies(meetingDate) || (!entry.absent && entry.status === "attending");
}
export function meetingPass(entry: Entry | undefined, meetingDate: string) {
  if (!entry) return false;
  if (requiresMeetingSlip(meetingDate)) return entry.formPassed === true;
  if (!meetingSlipPolicyApplies(meetingDate)) return entry.passed && !entry.absent;
  return entry.passed || !!entry.formPassed;
}
export function meetingPassPoints(entry: Entry, rule: Pick<Rule, "E" | "F">, meetingDate: string) {
  if (!meetingPass(entry, meetingDate)) return 0;
  if (requiresMeetingSlip(meetingDate) && (entry.absent || entry.status !== "attending")) return 0;
  const excusedRate = entry.absent && entry.excused ? rule.F : undefined;
  return excusedRate ?? rule.E ?? 0;
}

export function isMeetingPresent(week: Pick<Week, "meetingDate" | "cancelled" | "closed">, entry: Entry) {
  if (week.cancelled) return false;
  if (requiresMeetingSlip(week.meetingDate)) return entry.status === "attending" && !entry.absent && !!entry.formPassed;
  if (meetingSlipPolicyApplies(week.meetingDate)) return meetingPass(entry, week.meetingDate);
  return (week.closed || !!entry.attendanceVerified) && entry.status === "attending" && !entry.absent;
}

export function meetingParticipationConfirmed(week: Pick<Week, "meetingDate" | "cancelled" | "closed">, entry: Entry) {
  return requiresMeetingSlip(week.meetingDate) ? isMeetingPresent(week, entry) : meetingPass(entry, week.meetingDate);
}

export function meetingNeedsSlip(week: Pick<Week, "meetingDate" | "cancelled">, entry: Entry) {
  const registered = entry.status === "attending" && !entry.absent;
  const requestedAbsence = entry.excused && (entry.status === "absent" || entry.absent);
  return meetingSlipPolicyApplies(week.meetingDate) && !week.cancelled &&
    (registered || (requiresMeetingSlip(week.meetingDate) && !!requestedAbsence)) && !meetingPass(entry, week.meetingDate);
}

export function meetingResultEntry(week: Pick<Week, "meetingDate" | "cancelled" | "closed">, entry: Entry): Entry {
  if (week.cancelled) return entry;
  if (requiresMeetingSlip(week.meetingDate)) {
    if (week.closed && meetingNeedsSlip(week, entry))
      return { ...entry, status: "absent", absent: true, excused: false, reason: "Chưa đạt phiếu điểm danh" };
    if (entry.formPassed) return { ...entry, attendanceVerified: true };
    return entry;
  }
  // Preserve the original registration so a Form correction can undo its attendance result.
  if (meetingSlipPolicyApplies(week.meetingDate) && meetingPass(entry, week.meetingDate)) {
    return { ...entry, status: "attending", absent: false, excused: false, reason: "", attendanceVerified: true };
  }
  if (week.closed && meetingNeedsSlip(week, entry)) {
    return { ...entry, status: "absent", absent: true, excused: false, reason: "Chưa xác nhận tham gia họp" };
  }
  return entry;
}

export function scoreDutyEntries(club: Club, member: Member | undefined, month: string, onlyWeek?: string) {
  if (!member || member.role === "admin") return [];
  return club.schedules
    .filter((s) => s.month === month)
    .flatMap((s) =>
      s.shifts
        .filter((t) => isDutyReportShift(s, t) && !t.cancelled && (!onlyWeek || weekId(t.date) === onlyWeek))
        .flatMap((shift) => shift.assignments.filter((a) => a.memberId === member.id)
          .map(assignment => ({ assignment, shift, date: shift.date }))),
    );
}

function meetingWeeksFor(club: Club, member: Member, month: string, onlyWeek?: string) {
  return club.weeks.filter(
    (w) =>
      !w.cancelled &&
      w.meetingDate.slice(0, 7) === month &&
      (!onlyWeek || weekId(w.meetingDate) === onlyWeek) &&
      isMemberOnDate(member, w.meetingDate),
  );
}

export function scoreMeetingEntries(club: Club, member: Member | undefined, month: string, onlyWeek?: string) {
  if (!member || member.role === "admin") return [];
  return meetingWeeksFor(club, member, month, onlyWeek).flatMap(week => {
    const entry = week.entries.find(item => item.memberId === member.id);
    return entry ? [{ week, entry, outcome: meetingResultEntry(week, entry) }] : [];
  });
}

export function scoreFor(club: Club, memberId: string, month: string, onlyWeek?: string, sharingIndex?: SharingScoreIndex,
  activityIndex?: ActivityScoreIndex) {
  const rule = rulesFor(club, month);
  const member = club.members.find((m) => m.id === memberId);
  const duties = scoreDutyEntries(club, member, month, onlyWeek);
  const entries = scoreMeetingEntries(club, member, month, onlyWeek);
  const completed = duties.filter(({ assignment }) => assignment.result === "completed").length;
  const missedDuties = duties.filter(({ assignment }) => assignment.result === "unexcused");
  const dutyMissed = missedDuties.length;
  const { eventLateCount, eventLatePoints, ...activities } = activityScoreFor(club, memberId, month, false, onlyWeek, activityIndex);
  const lateCount = duties.filter(({ assignment }) => isChargeableLate(assignment)).length + eventLateCount;
  const lateDeduction = duties.reduce((sum, { assignment, date }) => sum + latePenaltyFor(assignment, rule, member, date), eventLatePoints);
  const missedMeetings = entries.filter(({ week, outcome }) => meetingAbsence(week.closed, outcome));
  const meetingMissed = missedMeetings.length;
  const attended = entries.filter(
    ({ week, entry }) => (week.closed || meetingSlipPolicyApplies(week.meetingDate)) && isMeetingPresent(week, entry),
  ).length;
  const passed = entries.filter(({ week, entry }) => meetingParticipationConfirmed(week, entry)).length;
  const attendancePoints: AttendancePoints = {
    completed: completed * rule.A,
    dutyMissed: missedDuties.reduce((sum, { assignment, date }) => sum + dutyPointsFor(assignment, rule, member, date), 0),
    meetingMissed: missedMeetings.reduce((sum, { week }) => sum - rule.C * scorePenaltyMultiplier(member, week.meetingDate, rule.executivePenaltyMultiplier), 0),
    lateCount: -lateDeduction || 0,
    passed: entries.reduce((points, { week, entry }) => points + meetingPassPoints(entry, rule, week.meetingDate), 0),
  };
  const monthlyAdjustment = onlyWeek || member?.role !== "member" ? undefined :
    club.monthlyScoreAdjustments?.find(row => row.month === month && row.memberId === memberId)?.delta;
  const assignmentActivityPoints = onlyWeek || member?.role !== "member" ? undefined :
    assignmentActivityTotal(club.assignmentActivityRecords, memberId, { month });
  const monthlyMeetingBonus = !onlyWeek && member?.role === "member" && rule.monthlyMeetingBonus > 0 &&
    month < today().slice(0, 7) && entries.length > 0 && entries.length === meetingWeeksFor(club, member, month).length &&
    entries.every(({ week, entry }) => week.closed && isMeetingPresent(week, entry)) ? rule.monthlyMeetingBonus : undefined;
  const attendanceAdjustment = onlyWeek ? 0 : attendanceScoreCapAdjustment({
    ...activities, assignmentActivityPoints, monthlyMeetingBonus,
  }, month);
  const pointsBeforeSharing = Object.values(attendancePoints).reduce((sum, value) => sum + value, 0) +
    activities.activityTotal + (monthlyAdjustment ?? 0) + (assignmentActivityPoints ?? 0) + (monthlyMeetingBonus ?? 0) + attendanceAdjustment;
  const sharingAdjustment = sharingAdjustmentFor(sharingIndex ?? sharingScoreBook(club).index, memberId, month, onlyWeek);
  return {
    ...activities,
    attendancePoints,
    completed,
    dutyMissed,
    meetingMissed,
    attended,
    passed,
    lateCount,
    lateDeduction,
    pointsBeforeSharing,
    ...(monthlyAdjustment === undefined ? {} : { monthlyAdjustment }),
    ...(assignmentActivityPoints === undefined ? {} : { assignmentActivityPoints }),
    ...(monthlyMeetingBonus === undefined ? {} : { monthlyMeetingBonus }),
    sharingAdjustment,
    points: roundSharingScore(pointsBeforeSharing + sharingAdjustment.cupid + sharingAdjustment.guild),
  };
}
export function createDutyShiftSlots(club: Club, month: string, peoplePerShift: number): Shift[] {
  const detailSettings = activeAvailabilityDatasetFor(club)?.settings;
  const existing = club.schedules.find(schedule => schedule.month === month);
  const legacyDays = new Set(existing?.shifts.filter(shift => !shift.slot &&
    (isDutyReportShift(existing, shift) || shift.withdrawnOn || shift.cancelled || shift.assignments.length > 0))
    .map(shift => shift.date));
  return monthDays(month)
    .filter(
      (d) =>
        club.days.includes(weekday(d)) &&
        !isDutyDateBlocked(club, d) &&
        (!detailSettings || d >= detailSettings.startDate),
    )
    .flatMap((date) => {
      const academicWeek = dutyAcademicWeek(club, {
        date, academicWeek: detailSettings ? academicWeekFor(date, detailSettings) : undefined,
      });
      if (date >= dutyRegistrationStart && !legacyDays.has(date)) {
        return dutySlots.map(slot => applyDutyTimes(club, { ...slot, id: `${date}-ca${slot.slot}`, date,
          assignments: [], capacity: 1, ...(academicWeek === undefined ? {} : { academicWeek }) }));
      }
      return (["am", "pm"] as const).map((period) => applyDutyTimes(club, {
        id: `${date}-${period}`,
        date,
        period,
        assignments: [] as Assignment[],
        capacity: peoplePerShift,
        ...(detailSettings
          ? {
              startTime:
                period === "am"
                  ? detailSettings.amStart
                  : detailSettings.pmStart,
              endTime:
                period === "am" ? detailSettings.amEnd : detailSettings.pmEnd,
            }
          : {}),
        ...(academicWeek === undefined ? {} : { academicWeek }),
      }));
    });
}

export function makeSchedule(club: Club, month: string, peoplePerShift = club.peoplePerShift ?? 2): Schedule {
  if (!Number.isInteger(peoplePerShift) || peoplePerShift < 1 || peoplePerShift > 50)
    throw new Error("Số người mỗi buổi trực phải là số nguyên từ 1–50.");
  const dataset = activeAvailabilityDatasetFor(club);
  const keyFor = (shift: Shift) => `${shift.date}:${shift.slot ?? shift.period}`;
  const previous = new Map(club.schedules.find(s => s.month === month)?.shifts.map(shift => [keyFor(shift), shift]));
  const shifts = createDutyShiftSlots(club, month, peoplePerShift).map((shift) => {
    const prior = previous.get(keyFor(shift));
    if (prior?.cancelled || (prior && shift.date >= dutyRegistrationStart)) return structuredClone(prior);
    shift.assignments = structuredClone(prior?.assignments.filter(a => a.manual) ?? []);
    if (prior?.location) shift.location = prior.location;
    if (club.historicalDutyMorningCorrection && shift.period === "am" && shift.date < historicalDutyMorningCutoff &&
        prior?.startTime === "08:00" && !shift.originalTimes) {
      shift.startTime = prior.startTime;
      if (prior.endTime === undefined) delete shift.endTime;
      else shift.endTime = prior.endTime;
    }
    return shift;
  });
  const generated = new Set(shifts.map(keyFor));
  for (const [key, shift] of previous) {
    if ((shift.date >= dutyRegistrationStart || shift.cancelledByDutyPeriod) && !generated.has(key)) shifts.push(structuredClone(shift));
  }
  const fixed = shifts.filter(shift => shift.date >= dutyRegistrationStart && shift.assignments.length);
  const assigned = new Set(fixed);
  fillDutyShifts(club, month, shifts.filter(shift => !assigned.has(shift)), fixed);
  return {
    month,
    peoplePerShift,
    published: false,
    shifts,
    availabilityVersion: club.availabilityVersion,
    ...(dataset?.settings ? { sourceFilename: dataset.filename } : {}),
  };
}

export function fillDutyShifts(club: Club, month: string, shifts: Shift[], fixedShifts: Shift[] = [], committee?: CommitteeKind) {
  const availableFor = createDutyAvailability(club);
  const adminIds = adminMemberIds(club);
  const inactive = inactiveDutyMemberIds(club);
  const targets = shifts.filter(shift => shift.staffing?.mode !== "signup");
  for (const shift of targets) {
    if (!shift.cancelled) shift.assignments = rosterAssignments(shift.assignments, adminIds)
      .filter(assignment => !inactive.has(assignment.memberId) || !isUnverifiedDutyAssignment(assignment));
  }
  const members = club.members.filter(
    (m) => isRosterMember(m) && m.active && m.joined <= monthDays(month).at(-1)! && matchesCommittee(m, committee ?? "all"),
  );
  const counts = new Map(members.map((m) => [m.id, 0]));
  const allShifts = [...shifts, ...fixedShifts];
  for (const shift of allShifts) {
    if (shift.cancelled) continue;
    for (const { memberId, result } of shift.assignments) {
      if (result === "cancelled") continue;
      const count = counts.get(memberId);
      if (count !== undefined) counts.set(memberId, count + 1);
    }
  }
  const canFill = (member: Member, shift: Shift) =>
    canAssignDutyMember(member, shift.date) && availableFor(member, shift.date, shift.period, shift).available &&
    !shift.assignments.some(a => a.memberId === member.id) &&
    (shift.date < dutyRegistrationStart || !allShifts.some(other => other !== shift && !other.cancelled && dutyShiftsOverlap(other, shift) &&
      other.assignments.some(a => a.memberId === member.id && a.result !== "cancelled")));
  const available = (shift: Shift) => members.filter(member => canFill(member, shift));
  const sorted = targets.sort(
    (a, b) =>
      available(a).length - available(b).length || a.id.localeCompare(b.id),
  );
  const assign = (shift: Shift, member: Member) => {
    shift.assignments.push({
      memberId: member.id,
      result: "unverified",
      late: false,
      availabilityNote: availableFor(member, shift.date, shift.period, shift).note,
    });
    counts.set(member.id, counts.get(member.id)! + 1);
  };
  // Reassigning an earlier match helps people with fewer available slots get a shift.
  const seats = sorted
    .filter((shift) => !shift.cancelled)
    .flatMap((shift) => Array.from({ length: Math.max(0, shiftCapacity(shift) - shift.assignments.length) }, (_, position) => ({ shift, position })));
  const seatsByMember = new Map(
    members.map((member) => [
      member.id,
      seats.filter(({ shift }) => canFill(member, shift)),
    ]),
  );
  const firstAssignments = new Map<(typeof seats)[number], Member>();
  const placeFirst = (
    member: Member,
    visited: Set<(typeof seats)[number]>,
  ): boolean => {
    for (const seat of seatsByMember.get(member.id) ?? []) {
      if (visited.has(seat)) continue;
      visited.add(seat);
      const current = firstAssignments.get(seat);
      if (!current || placeFirst(current, visited)) {
        firstAssignments.set(seat, member);
        return true;
      }
    }
    return false;
  };
  const firstCandidates = members.filter((member) => counts.get(member.id) === 0).sort(
    (a, b) =>
      seatsByMember.get(a.id)!.length - seatsByMember.get(b.id)!.length ||
      a.id.localeCompare(b.id),
  );
  for (const member of firstCandidates) placeFirst(member, new Set());
  for (const seat of seats) {
    const member = firstAssignments.get(seat);
    if (member) assign(seat.shift, member);
  }
  for (const shift of sorted) {
    if (shift.cancelled) continue;
    for (let seat = shift.assignments.length; seat < shiftCapacity(shift); seat++) {
      const candidates = available(shift).filter(
        (m) => !shift.assignments.some((a) => a.memberId === m.id),
      );
      candidates.sort((a, b) => {
        const ac = counts.get(a.id)!,
          bc = counts.get(b.id)!;
        if (shift.date >= dutyRegistrationStart && ac !== bc) return ac - bc;
        const bandA = ac < 2 ? ac : a.extraDuties ? 2 : 3;
        const bandB = bc < 2 ? bc : b.extraDuties ? 2 : 3;
        const sameDay = (id: string) =>
          allShifts.some(
            (s) =>
              s !== shift &&
              !s.cancelled &&
              s.date === shift.date &&
              s.assignments.some((a) => a.memberId === id),
          )
            ? 1
            : 0;
        return (
          (shift.date < dutyRegistrationStart ? bandA - bandB : 0) ||
          sameDay(a.id) - sameDay(b.id) ||
          ac - bc ||
          a.id.localeCompare(b.id)
        );
      });
      const m = candidates[0];
      if (m) assign(shift, m);
    }
  }
}
export function demoClub(ownerId: string, owner?: Member): Club {
  const club = createClub(ownerId);
  club.demo = true;
  const names = [
    "Nguyễn Minh Anh",
    "Trần Hoàng Nam",
    "Lê Phương Thảo",
    "Phạm Đức Huy",
    "Vũ Ngọc Linh",
    "Đặng Tuấn Kiệt",
    "Bùi Hà My",
    "Đỗ Quang Minh",
    "Ngô Khánh Vy",
    "Hoàng Gia Bảo",
    "Đinh Thu Hà",
    "Võ Nhật Long",
    "Nguyễn Hải Yến",
    "Trần Bảo Ngọc",
    "Lê Minh Khang",
    "Phan Anh Thư",
    "Dương Quốc Anh",
    "Mai Thùy Dương",
    "Hồ Đức Anh",
    "Vũ Thanh Tâm",
    "Lý Gia Hân",
    "Nguyễn Hữu Phúc",
    "Trịnh Bảo Châu",
    "Đoàn Thành Đạt",
  ];
  const current = weekId();
  const month = today().slice(0, 7);
  club.members = names.map((name, i) => ({
    id: `demo-${i}`,
    name,
    studentId: `2024${String(1001 + i)}`,
    role: "member",
    active: true,
    joined: `${month.slice(0, 4)}-01-01`,
    extraDuties: i % 4 === 0,
    availability: [1, 2, 3, 4, 5].flatMap((d) =>
      (["am", "pm"] as const)
        .filter((_, p) => (i + d + p) % 4 !== 0)
        .map((p) => `${d}-${p}`),
    ),
  }));
  if (owner)
    club.members.unshift({
      ...owner,
      joined: `${month.slice(0, 4)}-01-01`,
      availability: [1, 2, 3, 4, 5].flatMap((d) => [`${d}-am`, `${d}-pm`]),
    });
  syncWeeks(club);
  const w = club.weeks.find((w) => w.id === current)!;
  w.meetingDate = addDays(current, 5);
  w.location = "Phòng C1.203 · Cơ sở C1";
  w.entries.forEach((e, i) => {
    e.status =
      i < 17
        ? "attending"
        : i < 20
          ? "absent"
          : i < 22
            ? "pending"
            : "unregistered";
    e.reason = ["absent", "pending"].includes(e.status)
      ? i % 2
        ? "Em có lịch học bù vào thời gian họp."
        : "Em có việc gia đình, xin phép vắng buổi này."
      : "";
    e.excused = !!e.reason;
    e.request =
      e.status === "pending"
        ? "Em đã sắp xếp lại lịch, xin đăng ký tham gia ạ."
        : undefined;
    e.passed = i < 9;
  });
  club.availabilityVersion = today();
  club.rules = [{ month: "2000-01", A: 10, B: 15, C: 5, D: 0 }];
  const schedule = makeSchedule(club, month);
  schedule.published = true;
  schedule.shifts.forEach((s) =>
    s.assignments.forEach((a) => {
      if (s.date < today()) a.result = "completed";
    }),
  );
  club.schedules.push(schedule);
  return club;
}

export type WeeklyScore = Omit<ReturnType<typeof activityScoreFor>, "eventLateCount" | "eventLatePoints"> & {
  week: string;
  memberId: string;
  completed: number;
  dutyMissed: number;
  meetingMissed: number;
  attended: number;
  passed: number;
  lateCount: number;
  attendancePoints: AttendancePoints;
  assignmentActivityPoints?: number;
  sharingAdjustment?: SharingAmounts;
  points: number;
};
export type ScoreboardRow = Omit<WeeklyScore, "week" | "activityTotal"> & {
  name: string;
  committeeNames?: string;
  monthlyAdjustment?: number;
  monthlyMeetingBonus?: number;
};

export function weeklyScoreFor(club: Club, memberId: string, week: string, sharingIndex = sharingScoreBook(club).index,
  activityIndex?: ActivityScoreIndex): WeeklyScore {
  const months = [...new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)])];
  const parts = months.map(month => scoreFor(club, memberId, month, week, sharingIndex, activityIndex));
  const assignmentActivityPoints = club.members.find(member => member.id === memberId)?.role === "member"
    ? assignmentActivityTotal(club.assignmentActivityRecords, memberId, { week }) : undefined;
  const { activityCounts, activityPoints, committeePoints, criterionCounts, criterionPoints, creditPoints, bulletinPoints } =
    activityScoreFor(club, memberId, week, true, undefined, activityIndex);
  for (const kind of activityKinds) {
    activityPoints[kind] = Number(parts.reduce((sum, score) => sum + score.activityPoints[kind], 0).toFixed(10));
  }
  const sumPoints = (kind: keyof AttendancePoints) =>
    Number(parts.reduce((sum, score) => sum + score.attendancePoints[kind], 0).toFixed(10));
  const sharingAdjustment = parts.reduce((sum, score) => ({
    cupid: sum.cupid + score.sharingAdjustment.cupid,
    guild: sum.guild + score.sharingAdjustment.guild,
  }), { cupid: 0, guild: 0 });
  return {
    week,
    memberId,
    activityCounts,
    activityPoints,
    ...(committeePoints ? { committeePoints } : {}),
    criterionCounts,
    criterionPoints,
    creditPoints,
    ...(bulletinPoints ? { bulletinPoints } : {}),
    ...(assignmentActivityPoints === undefined ? {} : { assignmentActivityPoints }),
    activityTotal: Number(parts.reduce((sum, score) => sum + score.activityTotal, 0).toFixed(10)),
    completed: parts.reduce((sum, score) => sum + score.completed, 0),
    dutyMissed: parts.reduce((sum, score) => sum + score.dutyMissed, 0),
    meetingMissed: parts.reduce((sum, score) => sum + score.meetingMissed, 0),
    attended: parts.reduce((sum, score) => sum + score.attended, 0),
    passed: parts.reduce((sum, score) => sum + score.passed, 0),
    lateCount: parts.reduce((sum, score) => sum + score.lateCount, 0),
    attendancePoints: {
      completed: sumPoints("completed"),
      dutyMissed: sumPoints("dutyMissed"),
      meetingMissed: sumPoints("meetingMissed"),
      lateCount: sumPoints("lateCount"),
      passed: sumPoints("passed"),
    },
    sharingAdjustment,
    points: roundSharingScore(parts.reduce((sum, score) => sum + score.pointsBeforeSharing, 0) + (assignmentActivityPoints ?? 0) +
      sharingAdjustment.cupid + sharingAdjustment.guild),
  };
}
