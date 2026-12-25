"use client";
import Activities from "./activities";
import { activityLabels, attendanceAssignmentPolicy, attendanceCreditPolicy, attendanceCreditSpendPolicy, attendanceScoreFormula, attendanceScoreRange, canChangeEventScores, eventForActivity, fullMeetingAttendanceLabel } from "../lib/activity";
import { eventEvidenceView } from "../lib/event-evidence";
import { canDeleteMember } from "../lib/member-deletion";
import { committeeKinds, committeeLabels, executivePenaltyStartDate, memberCommittees, memberCommitteeNames, matchesCommittee, type CommitteeFilter } from "../lib/committees";
import { hustAcademicUnitLabels, hustAcademicUnits, isHustAcademicUnit, matchesHustAcademicUnit, type HustAcademicUnitFilter } from "../lib/hust-academic-units";
import { availableDays, MemberProfileDialog } from "./member-profile";
import { MemberIdentityContext, MemberName, MemberNames, MemberOption } from "./member-identity";
import { formatBoardScore, formatScore, formatSignedBoardScore, parseScoreInput } from "../lib/score-format";
import { activeRatedActivities, activeScoreCriteria, scoreCriterionNameLimit, visibleScoreCriteriaForRange, type ScoreCriterion } from "../lib/score-criteria";
import { canChangeMonthlyScore, canChangeScoreThrough, scoreChangeThrough } from "../lib/score-deadlines";
import { displayMessage } from "../lib/display-message";
import { vietnamInputTime } from "../lib/vietnam-date-time";
import { resolveFont } from "../lib/interface-fonts";
import { defaultInterfaceTheme, interfaceThemePalette, resolveInterfaceTheme } from "../lib/interface-themes";
import { sidebarTabs, sidebarTabLabels, teamSidebarOrder, type SidebarTab } from "../lib/workspace-navigation";
import { meetingColumnLabels, meetingColumnOrder, type MeetingColumn } from "../lib/meeting-columns";
import type { ScoreColumnPeriod } from "../lib/score-columns";
import { isMemberPosition, memberPositions, memberPositionLabels, memberRoleLabel } from "../lib/member-positions";
import { FontSettings } from "./font-settings";
import { InterfaceThemeSettings } from "./interface-theme-settings";
import { AvatarEditor } from "./avatar-editor";
import { MemberMonthlyScoreboard, Scoreboard, ScorePageHeader, type ScoreScope } from "./scoreboard";
import MonthlyScoreImport from "./monthly-score-import";
import MonthlyPointBatch from "./monthly-point-batch";
import { ActivityHistory, ActivityHistoryList } from "./activity-history";
import { ScoreInput } from "./score-input";
import { TimeInput } from "./time-input";
import SemesterScoreboard, { MemberSemesterScoreboard } from "./semester-scoreboard";
import type { SemesterScoreRange } from "../lib/semester-scores";
import CreditsLeaderboard from "./credits-leaderboard";
import Login from "./login";
import MusicPlayer from "./music-player";
import AvailabilityPage, { AvailabilityPreview } from "./availability";
import DutyDistribution from "./duty-distribution";
import { DutyAssigneeForm } from "./duty-assignee-form";
import DutyRegister from "./duty-register";
import DutySignup, { DutySignupSettings, type DutySignupFocus } from "./duty-signup";
import { dutyDraftResetPreview } from "../lib/duty-draft-clearance";
import DutyEvidenceAction from "./duty-evidence";
import DutyWeekActions from "./duty-week-actions";
import DutySwapRequests, { DutySwapForm } from "./duty-swap-requests";
import { canRegisterForDuty, completedDutyCounts, dutyPlacementError, monthlyDutyCount } from "../lib/duty-registration";
import { dutyCheckInGraceMinutes } from "../lib/duty-evidence";
import { dutyAutofillAt, dutySignupClosed, dutySignupOpensAt, dutySignupUntilPublished, dutySignupWindowOpen, dutyStaffingOptions, openDutySignupWeeks } from "../lib/duty-scheduling";
import { dutyAutofillTime, dutyRegistrationStart, dutyShiftLabel } from "../lib/duty-slots";
import DutyLocationSettings from "./duty-location-settings";
import DutyTimeSettings, { DutyCancellationSettings, DutyCheckInSettings, DutySlotTimeSettings, DutyStaffingSettings } from "./duty-time-settings";
import DutyRecap, { DutyRecapSchedules, type SaveDutyRecap } from "./duty-recap";
import { DutyDailyMessages, DutySupportDialog, DutySupportSettings } from "./duty-support";
import { canEditDutySupport } from "../lib/duty-support";
import SharedLinks from "./shared-links";
import BulletinBoard from "./bulletin-board";
import ClubAssignments from "./club-assignments";
import type { WorkFocus } from "../lib/work-list";
import { FeedbackPage, type EditFeedback, type FeedbackConversationActions, type RecallFeedback, type SubmitFeedback } from "./feedback";
import WorkspaceNotifications, { NotificationDetail, notificationClock, notificationCopy } from "./feedback-notifications";
import { DirectNoticeComposer } from "./direct-notice-composer";
import GamesPage from "./games";
import GameLobby, { gameWorldName } from "./game-lobby";
import GameTopBar, { type GameNavTab } from "./game-topbar";
import { isPartyGame, partyGameIds } from "../lib/party-game-info";
import GameChat from "./game-chat";
import { useGameTheme } from "./game-theme";
import CreditExchange from "./credit-exchange";
import { gameplayEnabled, isRetiredGame, MYSTERY_BOX_GAME_TITLE } from "../lib/games-availability";
import CreditLoans from "./credit-loans";
import CreditItems from "./credit-items";
import { sidebarNoticeCounts, useWorkspaceNotifications } from "./use-workspace-notifications";
import type { InboxNotification } from "../lib/feedback-notifications";
import { AcademicWeekSettings } from "./academic-week-settings";
import { ItemOrderForm, TeamSidebarSettings } from "./team-sidebar-settings";
import { indexSharingAdjustments } from "../lib/sharing-scores";
import { isBulletinId } from "../lib/bulletin";
import { bulletinScorePolicy } from "../lib/bulletin-score";
import { evidenceSubmissionOpen } from "../lib/duty-evidence";
import { missedDutySubmissionLabels } from "../lib/duty-submissions";
import { canFillDutyDraft, dutyPublicationChangesScore } from "../lib/duty-week-plan";
import { dutyWeekTimesFor } from "../lib/duty-times";
import { academicWeekForClub, activeAvailabilityDatasetFor, createDutyAvailability, profileAvailability, profileAvailabilityRows } from "../lib/availability";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  Check,
  ClipboardList,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FileSpreadsheet,
  Gamepad2,
  ImagePlus,
  Leaf,
  ListFilter,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunset,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import {
  addDays,
  canAssignDutyMember,
  canConfirmMeetingParticipation,
  meetingConfirmation,
  dateLabel,
  dutyLocationFor,
  dutyLocationLabel,
  dutyLocationLimit,
  dutyWeekLocationFor,
  dutyNames,
  isMeetingPresent,
  monthDays,
  monthLabel,
  meetingAutoCloseAt,
  meetingNeedsSlip,
  meetingParticipationConfirmed,
  meetingPass,
  meetingResultEntry,
  meetingSetupFor,
  meetingSlipPolicyApplies,
  meetingSlipPolicyStartMonth,
  requiresMeetingSlip,
  reportMembers,
  rulesFor,
  usesFixedAttendancePenalties,
  latePenaltyFor,
  scoreFor,
  shiftCapacity,
  canReplanDutyShift,
  createDutyShiftSlots,
  isDutyReportShift,
  isRosterMember,
  isShiftPublished,
  isUpcomingShift,
  statusNames,
  today,
  uid,
  weekId,
  weekday,
  type Entry,
  type Member,
  type Registration,
  type Shift,
  type View,
  type Week,
} from "../lib/club";
import {
  Avatar,
  Badge,
  Brand,
  Button,
  Dialog,
  Empty,
  Field,
  FormFooter,
  LinkButton,
  Loading,
  PanelHead,
  Stat,
} from "./ui";

type Tab =
  | "meetings"
  | "requests"
  | "assignments"
  | "duties"
  | "bulletin"
  | "bulletinArchive"
  | "links"
  | "feedback"
  | GameNavTab
  | "members"
  | "reports"
  | "semesterScores"
  | "settings"
  | "preferences"
  | "personal";
type Modal = {
  title: ReactNode;
  description?: ReactNode;
  wide?: boolean;
  focusDialog?: boolean;
  className?: string;
  content: ReactNode;
};
const sidebarGroups: Record<SidebarTab, { icon: LucideIcon; sections: readonly [Tab, ...Tab[]] }> = {
  scoreboard: { icon: ClipboardCheck, sections: ["reports", "semesterScores"] },
  activity: { icon: CalendarDays, sections: ["meetings", "duties", "requests"] },
  assignments: { icon: ClipboardList, sections: ["assignments"] },
  bulletin: { icon: Newspaper, sections: ["bulletin", "links", "bulletinArchive"] },
  personal: { icon: UserRound, sections: gameplayEnabled ? ["personal", "feedback"] : ["personal", "feedback", "creditLoans"] },
  members: { icon: Users, sections: ["members"] },
};
const gameTabs: readonly Tab[] = ["games", "tien-len", "nhip-pho", "co-ca-ngua", "mystery-box", "wheel", "xo", "co-vua", "noi-cap", ...partyGameIds,
  "exchange", "creditLoans", "creditItems", "creditsRank"];
const CoCaNgua = lazy(() => import("./co-ca-ngua"));
const NhipPho = lazy(() => import("./nhip-pho"));
const TienLen = lazy(() => import("./tien-len"));
const MysteryBox = lazy(() => import("./mystery-box"));
const PartyGamePage = lazy(() => import("./party-game-page"));
const ForestPairs = lazy(() => import("./forest-pairs"));
const CoVua = lazy(() => import("./co-vua"));
const getForm = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const scoreRateFields = [
  ["A", "Cộng mỗi kíp đã tham gia trực"],
  ["B", "Trừ mỗi kíp trực hoặc buổi hỗ trợ vắng không phép"],
  ["D", "Trừ mỗi kíp trực hoặc buổi hỗ trợ muộn quá 30 phút"],
] as const;
const meetingRateFields = [
  ["E", "Tham gia họp · Điểm cộng"],
  ["F", "Tham gia họp sau khi xin vắng có phép · Điểm cộng"],
  ["monthlyMeetingBonus", fullMeetingAttendanceLabel + " · Điểm chuyên cần"],
  ["C", "Vắng không phép · Điểm trừ"],
] as const;
const digits = (number: number) => String(number).padStart(2, "0");
const meetingFilterOrder: readonly Registration[] = ["attending", "absent", "unregistered", "pending"];
const meetingRegistrationOrder: readonly Registration[] = ["absent", "pending", "unregistered", "attending"];
const hustAcademicUnitOptions = hustAcademicUnits.map(unit => <option key={unit} value={unit}>{hustAcademicUnitLabels[unit]}</option>);
function meetingRegistrationStatus(week: Week, entry: Entry): Registration {
  const result = meetingResultEntry(week, entry);
  return result.absent ? "absent" : result.status;
}

export default function Workspace() {
  const [view, setView] = useState<View | null>(null);
  const { theme: gameTheme } = useGameTheme();
  const savedFont = resolveFont(view?.me?.fontPreference);
  const savedTheme = resolveInterfaceTheme(view?.me?.themePreference);
  useLayoutEffect(() => {
    document.documentElement.dataset.font = savedFont;
  }, [savedFont]);
  useLayoutEffect(() => {
    if (savedTheme === defaultInterfaceTheme) return;
    const root = document.documentElement;
    const palette = interfaceThemePalette(savedTheme);
    root.dataset.interfaceTheme = savedTheme;
    root.style.setProperty("--theme-swatch", palette.color);
    root.style.setProperty("--theme-accent", palette.accent);
    return () => {
      delete root.dataset.interfaceTheme;
      root.style.removeProperty("--theme-swatch");
      root.style.removeProperty("--theme-accent");
    };
  }, [savedTheme]);
  const [loading, setLoading] = useState(true);
  const [auth, setAuth] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("bulletin");
  const [focusGameRoom, setFocusGameRoom] = useState<string>();
  const [linkedBulletin, setLinkedBulletin] = useState<string>();
  const [eventFocus, setEventFocus] = useState<{ id: string }>();
  const [dutyFocus, setDutyFocus] = useState<{ id: string }>();
  const [meetingFocusWeek, setMeetingFocusWeek] = useState<string>();
  const [focusedWork, setFocusedWork] = useState<WorkFocus>();
  const [composingNotice, setComposingNotice] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<{ id: string }>();
  const [loadedFeedbackTarget, setLoadedFeedbackTarget] = useState<{ id: string }>();
  const [memberSection, setMemberSection] = useState<"profiles" | "availability">("profiles");
  const [committeeFilter, setCommitteeFilter] = useState<CommitteeFilter>("all");
  const [academicUnitFilter, setAcademicUnitFilter] = useState<HustAcademicUnitFilter>("all");
  const [scoreScope, setScoreScope] = useState<ScoreScope>("team");
  const [mobileNav, setMobileNav] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState(weekId);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [dutyWeek, setDutyWeek] = useState(weekId);
  const [dutySignup, setDutySignup] = useState<{ initialChoice?: DutySignupFocus }>();
  const [dutySettings, setDutySettings] = useState<"location" | "time" | "slotTimes" | "staffing" | "checkIn" | "cancel" | "signup" | "support" | "daily">();
  const [dutySupportShiftId, setDutySupportShiftId] = useState<string>();
  const [dutyTimeFocus, setDutyTimeFocus] = useState<string>();
  const [activityHistoryOpen, setActivityHistoryOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [profile, setProfile] = useState<{ memberId: string; scheduleOnly: boolean } | null>(null);
  const profileId = profile?.memberId;
  const openProfile = useCallback((memberId: string, scheduleOnly = false) => setProfile({ memberId, scheduleOnly }), []);
  const closeProfile = useCallback(() => setProfile(null), []);
  const currentDate = today();
  const currentMonday = weekId(currentDate);
  const currentMonth = currentDate.slice(0, 7);
  const notificationState = useWorkspaceNotifications(view?.me?.active ? view.me.id : undefined);
  const { notifications, read: readNotices, refresh: refreshNotices } = notificationState;
  const noticeCounts = useMemo(() => sidebarNoticeCounts(notifications), [notifications]);
  const sharingIndex = useMemo(() => indexSharingAdjustments(view?.sharingReport?.adjustments), [view?.sharingReport?.adjustments]);
  const memberIdentity = useMemo(() => {
    const members = new Map((view?.club.members ?? []).map(member => [member.id, member]));
    const monthRanking = view?.monthlyAvatarRanks;
    const monthlyRanks = new Map((monthRanking?.month === currentMonth ? monthRanking.memberIds : [])
      .map((id, index) => [id, index + 1]));
    const monthScores = view?.currentMonthScores;
    const monthlyScores = new Map((monthScores?.month === currentMonth ? monthScores.rows : []).map(row => [row.memberId, row]));
    return { members, monthlyRanks, monthlyScores, equippedGameTitles: view?.equippedGameTitles,
      rankMonth: currentMonth, openProfile };
  }, [view, currentMonth, openProfile]);
  const [avatarEditing, setAvatarEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(
    null,
  );
  const closeModal = useCallback(() => setModal(null), []);
  const closeAvatar = useCallback(() => setAvatarEditing(false), []);
  const notify = (text: string, error = false) => setToast({ text: displayMessage(text), error });
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch("/api/workspace", { cache: "no-store", signal });
      if (signal?.aborted) return;
      if (r.status === 401) {
        setView(null);
        setAuth(true);
        return;
      }
      const data = (await r.json()) as View & { error?: string };
      if (signal?.aborted) return;
      if (!r.ok) throw new Error(data.error || "Không tải được dữ liệu");
      setView(current => signal && current && current.revision > data.revision ? current : data);
      setAuth(false);
      setLoadError("");
    } catch (e) {
      if (!signal?.aborted) setLoadError(displayMessage(e instanceof Error ? e.message : "Không tải được dữ liệu"));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  const activeSession = Boolean(view?.me?.active);
  const visibleActivityWeek = tab === "duties" ? dutyWeek : tab === "meetings" ? meetingFocusWeek : undefined;
  const workspaceRevision = view?.revision;
  const noticeRevision = notificationState.revision;
  const followsWorkspaceUpdates = tab === "meetings" || tab === "duties" || tab === "assignments";
  useEffect(() => {
    if (!followsWorkspaceUpdates || !activeSession || busy || workspaceRevision === undefined ||
      noticeRevision === undefined || noticeRevision <= workspaceRevision) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [followsWorkspaceUpdates, activeSession, busy, workspaceRevision, noticeRevision, load]);
  useEffect(() => {
    if (view?.me?.role !== "member" || workspaceRevision === undefined ||
      noticeRevision === undefined || workspaceRevision < noticeRevision) return;
    const ids = notifications.flatMap(notice => {
      if (notice.read) return [];
      if (tab === "reports" && notice.kind === "score" && addDays(notice.week, 6).slice(0, 7) === month) return [notice.id];
      if (tab === "duties" && (notice.kind === "duty" && notice.week === dutyWeek ||
        notice.kind === "activity" && notice.target.area === "duty" && notice.target.week === dutyWeek)) return [notice.id];
      if (tab === "meetings" && notice.kind === "activity" && notice.target.area === "meeting" &&
        notice.target.week === (meetingFocusWeek ?? currentMonday)) return [notice.id];
      return [];
    });
    void readNotices(ids);
  }, [view?.me?.role, workspaceRevision, noticeRevision, notifications, tab, month, dutyWeek, meetingFocusWeek, currentMonday, readNotices]);
  useEffect(() => {
    if (!activeSession) return;
    const nextDay = Date.parse(`${addDays(currentDate, 1)}T00:00:00+07:00`);
    const timer = setTimeout(() => { void load(); }, Math.max(1_000, nextDay - Date.now() + 1_000));
    return () => clearTimeout(timer);
  }, [activeSession, currentDate, load]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const id = query.get("tin");
    const requestedGame = query.get("game");
    const retiredLink = isRetiredGame(requestedGame);
    const replacement = requestedGame === "meo-xi-khoi" ? "meo-no" : requestedGame === "bai-tay" ? "tien-len" : undefined;
    const game = replacement ?? (retiredLink ? "games" : gameTabs.find(item => item === requestedGame));
    if (isBulletinId(id)) {
      setLinkedBulletin(id);
      setTab("bulletin");
    } else if (game && (gameplayEnabled || game === "creditLoans")) {
      setTab(game);
      if (gameplayEnabled && !retiredLink && !replacement) setFocusGameRoom(query.get("room") ?? undefined);
    }
    if (requestedGame && (!gameplayEnabled || retiredLink || replacement)) {
      const url = new URL(window.location.href);
      if (gameplayEnabled) url.searchParams.set("game", game ?? "games");
      else url.searchParams.delete("game");
      for (const key of ["room", "phong"]) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  useEffect(() => {
    if ((tab === "bulletin" || tab === "bulletinArchive") && activeSession && !profileId) return;
    const controller = new AbortController();
    void load(controller.signal).then(() => {
      if (feedbackTarget && !controller.signal.aborted) setLoadedFeedbackTarget(feedbackTarget);
    });
    return () => controller.abort();
  }, [load, tab, profileId, feedbackTarget, activeSession, visibleActivityWeek]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 7500 : 4000);
    return () => clearTimeout(t);
  }, [toast]);
  async function logoutAccount() {
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } finally {
      setView(null);
      setAuth(true);
      closeModal();
      closeAvatar();
      closeProfile();
      setFeedbackTarget(undefined);
      setComposingNotice(false);
    }
  }
  async function savePassword(
    action: "account" | "password",
    data: Record<string, unknown>,
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = (await r.json()) as { error?: string; login?: string };
      if (!r.ok) throw new Error(result.error || "Không lưu được mật khẩu");
      closeModal();
      notify(
        result.login
          ? `Đã cấp mật khẩu, tên đăng nhập: ${result.login}`
          : "Đã đổi mật khẩu",
      );
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không lưu được mật khẩu", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function passwordDialog(member?: Member) {
    setModal({
      title: member ? <>Cấp mật khẩu · <MemberName memberId={member.id} /></> : "Đổi mật khẩu",
      description: member
        ? member.loginName
          ? `Tên đăng nhập: ${member.loginName}, thành viên cũng có thể dùng MSSV sau khi bổ sung hồ sơ`
          : "Thành viên đăng nhập bằng MSSV/tên đăng nhập được cấp, không cần tài khoản OpenAI"
        : "Mật khẩu mới cần ít nhất 8 ký tự",
      content: (
        <form
          onSubmit={(e) => {
            const f = getForm(e);
            if (f.password !== f.confirm) {
              notify("Hai mật khẩu chưa trùng nhau", true);
              return;
            }
            savePassword(member ? "account" : "password", {
              ...f,
              memberId: member?.id,
            });
          }}
        >
          {member?.needsStudentId && !member.loginName ? (
            <Field label="Tên đăng nhập được cấp">
              <input name="login" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9._-]+" placeholder="Ví dụ: lethutrang" autoComplete="username" />
            </Field>
          ) : null}
          {!member ? (
            <Field label="Mật khẩu hiện tại">
              <input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
          ) : null}
          <Field label="Mật khẩu mới">
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
            />
          </Field>
          <Field label="Nhập lại mật khẩu mới">
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
            />
          </Field>
          <FormFooter
            label={member ? "Cấp mật khẩu" : "Đổi mật khẩu"}
            onCancel={closeModal}
            busy={busy}
          />
        </form>
      ),
    });
  }
  function ownProfileDialog() {
    setModal({
      title: "Hồ sơ của tôi",
      description: "Cập nhật thông tin cá nhân, tên đăng nhập được cấp vẫn sử dụng được sau khi bổ sung MSSV",
      content: (
        <form onSubmit={(e) => act("profile", getForm(e), "Đã cập nhật hồ sơ")}>
          <Field label="Họ và tên"><input name="name" defaultValue={view?.me?.name} readOnly={view?.isAdmin} required minLength={2} maxLength={100} /></Field>
          <Field label="Mã số sinh viên"><input name="studentId" defaultValue={view?.me?.studentId} required minLength={3} maxLength={30} /></Field>
          <Field label="Email liên hệ (không bắt buộc)"><input name="email" type="email" defaultValue={view?.me?.email} maxLength={200} /></Field>
          <FormFooter onCancel={closeModal} busy={busy} />
        </form>
      ),
    });
  }
  async function act(
    action: string,
    data: Record<string, unknown>,
    message = "Đã lưu thay đổi",
    close = true,
    onError?: (message: string) => void,
    uploads?: readonly [string, File][],
  ) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const command = JSON.stringify({ action, data });
      const body = uploads?.length ? new FormData() : undefined;
      if (body) {
        body.set("command", command);
        for (const [field, file] of uploads ?? []) body.append(field, file);
      }
      const r = await fetch("/api/workspace", {
        method: "POST",
        headers: body ? undefined : { "Content-Type": "application/json" },
        body: body ?? command,
      });
      const result = (await r.json()) as View & { error?: string; notice?: string };
      if (!r.ok) throw new Error(result.error || "Không lưu được dữ liệu");
      setView(current => current && current.me?.id === result.me?.id && current.revision > result.revision ? current : result);
      if (action === "setBulletinLike" || action === "recallFeedback" || action === "replyToFeedback" ||
        action === "setFeedbackConsent" || action === "deleteBulletinPost") void refreshNotices();
      if (close) closeModal();
      notify(result.notice ?? message);
      return true;
    } catch (e) {
      const error = e instanceof Error ? e.message : "Không lưu được dữ liệu";
      if (onError) onError(displayMessage(error));
      else notify(error, true);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const submitFeedback: SubmitFeedback = (draft, onError) => act("sendFeedback", draft, "Đã gửi feedback", false, onError);
  const saveDutyRecap: SaveDutyRecap = (data, onError, files) =>
    act("saveDutyRecap", data, "Đã lưu recap kíp trực", false, onError, files.map(file => ["file", file]));
  const editFeedback: EditFeedback = (draft, onError) => act("editFeedback", draft, "Đã chỉnh sửa feedback", false, onError);
  const recallFeedback: RecallFeedback = (id, onError) => act("recallFeedback", { id }, "Đã xóa feedback", false, onError);
  const feedbackConversationActions: FeedbackConversationActions = {
    onReply: async (draft, onError) => {
      const saved = await act("replyToFeedback", draft, "Đã gửi phản hồi", false, onError);
      if (saved) readFeedbackNotices(draft.feedbackId);
      return saved;
    },
    onConsent: async (draft, onError) => {
      const saved = await act("setFeedbackConsent", draft,
        draft.approved ? "Đã ghi nhận đồng ý công khai" : "Đã rút đồng ý công khai", false, onError);
      if (saved) readFeedbackNotices(draft.feedbackId);
      return saved;
    },
    onOpen: readFeedbackNotices,
  };
  function readFeedbackNotices(id: string) {
    readMatchingNotices(notice => "feedbackId" in notice && notice.feedbackId === id);
  }
  function readMatchingNotices(matches: (notice: InboxNotification) => boolean) {
    const ids = notifications.filter(notice => !notice.read && matches(notice)).map(notice => notice.id);
    if (!ids.length) return;
    if (workspaceRevision !== undefined && noticeRevision !== undefined && workspaceRevision < noticeRevision)
      void load().then(() => readNotices(ids));
    else void readNotices(ids);
  }
  function dismissBulletinLink() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("tin")) return;
    url.searchParams.delete("tin");
    window.history.replaceState(window.history.state, "", url);
    setLinkedBulletin(undefined);
  }
  const go = (next: Tab, roomId?: string) => {
    if (!gameplayEnabled && gameTabs.includes(next) && next !== "creditLoans") return;
    if (next !== "bulletin") dismissBulletinLink();
    if (gameplayEnabled && (gameTabs.includes(next) || gameTabs.includes(tab))) {
      const url = new URL(window.location.href);
      if (gameTabs.includes(next)) url.searchParams.set("game", next);
      else url.searchParams.delete("game");
      if (roomId) url.searchParams.set("room", roomId);
      else url.searchParams.delete("room");
      if (tab !== next) url.searchParams.delete("phong");
      window.history.replaceState(window.history.state, "", url);
    }
    setFocusGameRoom(roomId);
    if (next === "duties" || sidebarGroups.assignments.sections.includes(next) ||
      (next === tab && (sidebarGroups.scoreboard.sections.includes(next) || sidebarGroups.activity.sections.includes(next)))) void load();
    setFeedbackTarget(undefined);
    setEventFocus(undefined);
    setDutyFocus(undefined);
    setDutySettings(undefined);
    setMeetingFocusWeek(undefined);
    setFocusedWork(undefined);
    setTab(next);
    setActivityHistoryOpen(false);
    setFilter("all");
    setSearch("");
    setPage(0);
    setMobileNav(false);
    window.scrollTo(0, 0);
  };
  function openFeedbackFromNotification(id: string) {
    closeProfile();
    go("feedback");
    setFeedbackTarget({ id });
  }
  function openBulletinFromNotification(id: string) {
    closeProfile();
    go("bulletin");
    const url = new URL(window.location.href);
    url.searchParams.set("tin", id);
    window.history.replaceState(window.history.state, "", url);
    setLinkedBulletin(id);
  }
  function openScoreFromNotification(week: string) {
    closeProfile();
    go("reports");
    setMonth(addDays(week, 6).slice(0, 7));
    setScoreScope("mine");
  }
  function openDutyFromNotification(week: string, shiftId: string) {
    closeProfile();
    go("duties");
    setDutyWeek(week);
    setDutyFocus({ id: shiftId });
    void load();
  }
  function showNoticeDetail(notice: InboxNotification, destination?: { label: string; open: () => void }) {
    closeProfile();
    setModal({
      title: notificationCopy(notice).title,
      description: <time dateTime={new Date(notice.createdAt).toISOString()}>{notificationClock.format(notice.createdAt)}</time>,
      content: <>
        <NotificationDetail notice={notice} />
        {destination && <div className="form-footer">
          <Button onClick={() => { closeModal(); destination.open(); }}>{destination.label}</Button>
        </div>}
      </>,
    });
  }
  function openWorkspaceNotification(notice: InboxNotification) {
    if ("sharingId" in notice) return;
    if ("feedbackId" in notice) return openFeedbackFromNotification(notice.feedbackId);
    if (notice.kind === "bulletin") return openBulletinFromNotification(notice.postId);
    if (notice.kind === "score") {
      const eventId = notice.eventId;
      return showNoticeDetail(notice, eventId ? { label: "Xem sự kiện", open: () => {
        go("requests");
        setEventFocus({ id: eventId });
      } } : { label: "Xem điểm tháng", open: () => openScoreFromNotification(notice.week) });
    }
    if (notice.kind === "duty") return openDutyFromNotification(notice.week, notice.shiftId);
    if (notice.kind === "chat") {
      closeProfile();
      window.dispatchEvent(new CustomEvent("nhipdoi:open-game-chat", { detail: { messageId: notice.id } }));
      return;
    }
    if (notice.kind === "activity") {
      const { target } = notice;
      if (target.area === "form" || target.area === "assignment") {
        closeProfile();
        go("assignments");
        setFocusedWork({ area: target.area, id: target.area === "form" ? target.formId : target.assignmentId });
        return;
      }
      if (target.area === "duty") return openDutyFromNotification(target.week, target.shiftId);
      if (target.area === "event" && !target.deleted) {
        return showNoticeDetail(notice, { label: "Xem sự kiện", open: () => {
          go("requests");
          setEventFocus({ id: target.eventId });
        } });
      }
      if (target.area === "meeting") {
        closeProfile();
        go("meetings");
        setMeetingFocusWeek(target.week);
        return;
      }
    }
    showNoticeDetail(notice);
  }
  if (loading) return <Loading />;
  if (auth) return <Login onSuccess={load} />;
  if (!view)
    return (
      <div className="welcome">
        <Brand />
        <Empty title="Chưa kết nối được dữ liệu">{loadError}</Empty>
        <Button onClick={() => void load()}>
          <RefreshCw size={16} /> Thử lại
        </Button>
      </div>
    );
  const { club, me, isAdmin } = view;
  if (view.setup || (me?.active && me.needsStudentId && !isAdmin))
    return (
      <div className="welcome setup">
        <Brand />
        <span className="eyebrow">BẮT ĐẦU MỘT NHỊP MỚI</span>
        <h1>Hoàn tất hồ sơ của bạn</h1>
        <p>Bổ sung MSSV để bắt đầu, lịch trực đã được gắn với hồ sơ của bạn</p>
        <form
          onSubmit={(e) => {
            const f = getForm(e);
            act("profile", f, "Chào mừng bạn đến với Đội");
          }}
        >
          <Field label="Họ và tên">
            <input
              name="name"
              defaultValue={
                me?.name ?? (view.identity.name.includes("@") ? "" : view.identity.name)
              }
              placeholder="Nguyễn Minh Anh"
              required
              minLength={2}
              maxLength={100}
            />
          </Field>
          <Field label="Mã số sinh viên">
            <input
              name="studentId"
              defaultValue={me?.studentId}
              placeholder="Nhập MSSV của bạn"
              required
              minLength={3}
              maxLength={30}
            />
          </Field>
          <Field label="Email liên hệ (không bắt buộc)">
            <input name="email" type="email" defaultValue={me?.email} maxLength={200} placeholder="Nhập email liên hệ nếu có" />
          </Field>
          <div className="identity-note">
            <ShieldCheck size={16} />
            <span>Tên đăng nhập được cấp: {me?.loginName || me?.studentId || view.identity.email}</span>
          </div>
          <Button type="submit" disabled={busy}>
            Vào Nhịp Đội <ArrowRight size={16} />
          </Button>
        </form>
        <Button variant="secondary" onClick={logoutAccount}>Đăng xuất</Button>
        {toast ? (
          <div className={`toast ${toast.error ? "error" : ""}`} role="alert">
            {toast.text}
          </div>
        ) : null}
      </div>
    );
  if (!me?.active)
    return (
      <div className="welcome">
        <Brand />
        <Empty title="Tài khoản đã ngừng hoạt động">
          Liên hệ BĐH để mở lại tài khoản của bạn
        </Empty>
        <Button variant="secondary" onClick={logoutAccount}>
          Đăng xuất
        </Button>
      </div>
    );
  const activeTab = isAdmin && !gameplayEnabled && tab === "creditLoans" ? "personal" : tab;
  const activeSidebarTab = sidebarTabs.find(id => sidebarGroups[id].sections.includes(activeTab));
  const navigationOrder = teamSidebarOrder(club.sidebarOrder);
  const inGames = gameplayEnabled && gameTabs.includes(activeTab);
  const headerTitle = activeSidebarTab ? sidebarTabLabels[activeSidebarTab]
    : inGames ? gameWorldName : activeTab === "settings" ? "Cài đặt Đội" : "Cài đặt cá nhân";
  const accountRole = memberRoleLabel(me);
  const week =
    club.weeks.find((w) => w.id === selectedWeek) ?? club.weeks.at(-1)!;
  const meetingResultThrough = addDays(week.id, 6);
  const canEditMeetingResult = canChangeScoreThrough(meetingResultThrough);
  const currentWeek = club.weeks.find((w) => w.id === currentMonday) ?? club.weeks.at(-1)!;
  const findMember = (id: string) => memberIdentity.members.get(id);
  const profileMember = profileId ? findMember(profileId) : undefined;
  const profileRows = profileMember ? view.directoryAvailability?.[profileMember.id] ?? profileAvailabilityRows(club, profileMember) : [];
  const pending = club.weeks.flatMap((w) =>
    !w.closed && !w.cancelled && canChangeScoreThrough(addDays(w.id, 6))
      ? w.entries
          .filter((e) => e.status === "pending")
          .map((e) => ({ week: w, entry: e }))
      : [],
  );
  const currentDay = today();
  const pendingEventKeys = new Set((club.activityRegistrations ?? []).flatMap(row => {
    if (row.kind !== "event" || row.supersededBy) return [];
    const event = eventForActivity(club, row);
    if (!event || event.cancelledAt || !(event.requiresEvidence ? eventEvidenceView(row, event, me).canReview
      : row.status === "pending" && canChangeEventScores(event))) return [];
    return [event.scoringMode === "perRound" ? `${event.id}:${row.memberId}` : row.id];
  }));
  const activityPending = pendingEventKeys.size;
  const pendingTotal = pending.length + activityPending;
  const sectionOptions: { id: Tab; label: string; pending?: number; unread?: number }[] = activeSidebarTab === "bulletin" ? [
    { id: "bulletin", label: "Bài đăng" },
    { id: "links", label: "Link" },
    { id: "bulletinArchive", label: "Lưu trữ" },
  ] : activeSidebarTab === "scoreboard" ? [
    { id: "reports", label: "Điểm tháng" },
    { id: "semesterScores", label: "Học kỳ" },
  ] : activeSidebarTab === "activity" ? [
    { id: "meetings", label: "Lịch họp", pending: pending.length },
    { id: "duties", label: "Lịch trực" },
    { id: "requests", label: isAdmin ? "Tạo sự kiện" : "Sự kiện", pending: activityPending },
  ] : activeSidebarTab === "personal" ? [
    { id: "personal", label: "Cá nhân" },
    { id: "feedback", label: "Feedback", unread: noticeCounts.feedback },
    ...(!gameplayEnabled && !isAdmin ? [
      { id: "creditLoans" as const, label: "Khoản vay" },
    ] : []),
  ] : [];
  const count = (s: Registration) =>
    week.entries.filter((e) => e.status === s).length;
  const liveMembers = club.members.filter((m) => m.active);
  const dutyMembers = liveMembers.filter(isRosterMember);
  const ownEntry = currentWeek.entries.find((e) => e.memberId === me!.id);
  const activeDataset = activeAvailabilityDatasetFor(club);

  function editMeeting() {
    const setup = meetingSetupFor(club.weeks, week);
    setModal({
      title: week.closed ? "Bổ sung ngày họp" : "Lịch họp tuần này",
      description:
        "Tuần tự mở từ thứ Hai đến Chủ nhật, ngày họp quyết định tháng thống kê",
      content: (
        <form
          onSubmit={(e) => {
            const f = getForm(e);
            act(
              "meeting",
              { ...f, week: week.id, cancelled: f.cancelled === "on" },
              "Đã cập nhật lịch họp",
            );
          }}
        >
          <div className="form-grid">
            <Field label="Ngày họp">
              <input
                name="meetingDate"
                type="date"
                min={week.id}
                max={addDays(week.id, 6)}
                defaultValue={week.meetingDate}
                required={week.closed}
              />
            </Field>
            <Field label="Giờ họp">
              <TimeInput
                name="time"
                defaultValue={setup.time}
                required
                disabled={week.closed}
              />
            </Field>
          </div>
          <Field label="Địa điểm">
            <input
              name="location"
              defaultValue={setup.location}
              disabled={week.closed}
              placeholder="Phòng C1.203"
            />
          </Field>
          <label className="checkbox-label">
            <input
              name="cancelled"
              type="checkbox"
              defaultChecked={week.cancelled}
              disabled={week.closed}
            />{" "}
            Tuần này không tổ chức họp
          </label>
          {week.closed ? (
            <Field label="Lý do bổ sung ngày họp">
              <textarea name="note" required minLength={3} placeholder="Ghi lý do để lưu vào nhật ký" />
            </Field>
          ) : null}
          <FormFooter busy={busy} onCancel={closeModal} />
        </form>
      ),
    });
  }
  function closeWeekDialog() {
    const noSlipCount = week.entries.filter(entry => meetingNeedsSlip(week, entry)).length;
    const pendingCount = week.entries.filter(entry => meetingRegistrationStatus(week, entry) === "pending").length;
    const unregisteredCount = week.entries.filter(entry => meetingRegistrationStatus(week, entry) === "unregistered").length;
    const n = pendingCount + unregisteredCount + noSlipCount;
    setModal({
      title: "Chốt cuộc họp",
      description: `Tuần ${dateLabel(week.id)} – ${dateLabel(addDays(week.id, 6), true)}`,
      content: (
        <>
          <div className="notice amber">
            <Clock3 size={20} />
            <div>
              <strong>{n} thành viên sẽ chuyển sang vắng</strong>
              <p>
                Gồm {pendingCount} yêu cầu chưa xử lý và{" "}
                {unregisteredCount} người chưa đăng ký
              </p>
              {noSlipCount > 0 && <p>{noSlipCount} người {requiresMeetingSlip(week.meetingDate) ? "chưa đạt phiếu điểm danh" :
                "chưa xác nhận tham gia họp"} sẽ được ghi vắng không phép</p>}
            </div>
          </div>
          <p className="dialog-copy">
            Rà soát trạng thái và kết quả tham gia họp trước khi chốt.
          </p>
          <div className="form-footer">
            <Button variant="secondary" onClick={closeModal}>
              Quay lại kiểm tra
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                act("close", { week: week.id }, "Đã chốt cuộc họp")
              }
            >
              <CheckCheck size={16} /> Chốt cuộc họp
            </Button>
          </div>
        </>
      ),
    });
  }
  function reopenWeekDialog() {
    setModal({
      title: "Hủy chốt cuộc họp",
      description: `Tuần ${dateLabel(week.id)} – ${dateLabel(addDays(week.id, 6), true)}`,
      content: (
        <form onSubmit={(e) => act("reopen", { ...getForm(e), week: week.id }, "Đã hủy chốt cuộc họp")}>
          <p className="dialog-copy">
            Cuộc họp sẽ mở lại để điều chỉnh, điểm vắng họp tạm ngừng tính cho đến khi chốt lại
            {week.closingSnapshot
              ? " Các đăng ký chưa được BĐH sửa sẽ được khôi phục về trước khi chốt; kết quả BĐH đã xác minh được giữ lại"
              : " Cuộc họp này chưa có bản lưu trước khi chốt; dữ liệu điểm danh hiện tại sẽ được giữ nguyên để BĐH rà soát"}
            {" BĐH chốt lại sau khi rà soát xong."}
          </p>
          <Field label="Lý do hủy chốt">
            <textarea name="note" required minLength={3} maxLength={500} placeholder="Ví dụ: Cần rà soát lại danh sách điểm danh" />
          </Field>
          <div className="form-footer">
            <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
            <Button type="submit" disabled={busy}>Hủy chốt cuộc họp</Button>
          </div>
        </form>
      ),
    });
  }
  function scheduleDialog(weekTitle: string, replan: boolean, capacity?: number) {
    const numbered = dutyWeek >= dutyRegistrationStart;
    setModal({
      title: numbered ? "Xếp lịch nháp" : replan ? "Xếp lại kíp nháp trong tuần" : "Xếp lịch trực tuần",
      description: weekTitle,
      content: (
        <form onSubmit={(e) => act("schedule", { ...getForm(e), week: dutyWeek }, "Đã xếp lịch nháp trong tuần")}>
          {!numbered && <Field label="Số người mỗi kíp trực">
            <input name="peoplePerShift" type="number" min={1} max={50} step={1} required defaultValue={capacity ?? club.peoplePerShift ?? 2} />
          </Field>}
          <Field label="Xếp theo ban">
            <select name="committee" defaultValue="all">
              <option value="all">Tất cả ban</option>
              {committeeKinds.map(kind => <option key={kind} value={kind}>{committeeLabels[kind]}</option>)}
            </select>
          </Field>
          <p className="hint">Điền kíp trống theo lịch rảnh của thành viên thuộc ban đã chọn.</p>
          <div className="form-footer">
            <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
            <Button type="submit" disabled={busy}>Xếp lịch nháp</Button>
          </div>
        </form>
      ),
    });
  }
  function review(w: Week, entry: Entry, approved: boolean) {
    if (approved) {
      act(
        "review",
        { week: w.id, memberId: entry.memberId, approved: true },
        "Đã duyệt chuyển sang tham gia",
        false,
      );
      return;
    }
    setModal({
      title: "Từ chối yêu cầu",
      description: <>Thành viên · <MemberName memberId={entry.memberId} /></>,
      content: (
        <form
          onSubmit={(e) =>
            act(
              "review",
              {
                ...getForm(e),
                week: w.id,
                memberId: entry.memberId,
                approved: false,
              },
              "Đã từ chối yêu cầu",
            )
          }
        >
          <Field label="Lý do từ chối">
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={500}
              placeholder="Nhập lời nhắn để thành viên biết lý do…"
            />
          </Field>
          <FormFooter label="Gửi kết quả" onCancel={closeModal} busy={busy} />
        </form>
      ),
    });
  }
  function updateEntry(entry: Entry, data: Record<string, unknown>) {
    if (week.closed && !meetingConfirmation(week, entry, data)) {
      setModal({
        title: "Sửa kết quả đã chốt",
        description: <MemberName memberId={entry.memberId} />,
        content: (
          <form
            onSubmit={(e) =>
              act(
                "entry",
                {
                  ...getForm(e),
                  ...data,
                  week: week.id,
                  memberId: entry.memberId,
                },
                "Đã cập nhật kết quả và lưu lịch sử",
              )
            }
          >
            <Field label="Lý do điều chỉnh">
              <textarea
                name="note"
                required
                minLength={3}
                placeholder="Ghi lý do sửa kết quả…"
              />
            </Field>
            <FormFooter onCancel={closeModal} />
          </form>
        ),
      });
    } else
      act(
        "entry",
        { ...data, week: week.id, memberId: entry.memberId },
        "Đã cập nhật điểm danh",
        false,
      );
  }
  function registerDialog(status: "absent" | "pending") {
    setModal({
      title:
        status === "absent" ? "Xin vắng buổi họp" : "Xin chuyển sang tham gia",
      description:
        status === "absent"
          ? "Lý do sẽ được gửi riêng đến BĐH"
          : "Yêu cầu được đưa vào nhóm chưa xử lý để BĐH duyệt",
      content: (
        <form
          onSubmit={(e) =>
            act(
              "register",
              { ...getForm(e), status },
              status === "absent"
                ? "Đã ghi nhận đăng ký xin vắng"
                : "Đã gửi yêu cầu đến BĐH",
            )
          }
        >
          <Field
            label={
              status === "absent" ? "Lý do xin vắng *" : "Lời nhắn gửi BĐH *"
            }
          >
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={500}
              defaultValue={status === "absent" ? ownEntry?.reason : ""}
              placeholder={
                status === "absent"
                  ? "Ví dụ: Em có lịch học bù…"
                  : "Em đã sắp xếp lại lịch và có thể tham gia…"
              }
            />
          </Field>
          <FormFooter label="Gửi đăng ký" onCancel={closeModal} busy={busy} />
        </form>
      ),
    });
  }
  function editMember(member?: Member) {
    const administrator = member?.role === "admin";
    const selectedCommittees = member ? memberCommittees(member) : [];
    const detailedAvailability = member ? profileAvailabilityRows(club, member) : [];
    const selectedAvailability = member ? profileAvailability(club, member, detailedAvailability) : [];
    setModal({
      title: member ? "Hồ sơ thành viên" : "Thêm thành viên",
      description:
        "Email là thông tin liên hệ, thành viên dùng MSSV và mật khẩu để đăng nhập",
      wide: true,
      content: (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const f = Object.fromEntries(form);
            act(
              "member",
              {
                ...f,
                memberId: member?.id,
                committees: form.getAll("committees"),
                position: isMemberPosition(f.position) ? f.position : "",
                ...(member ? { active: f.active === "true" } : {}),
                ...(member ? { availability: form.getAll("availability") } : {}),
              },
              "Đã lưu thành viên",
            );
          }}
        >
          <div className="form-grid">
            <Field label="Họ và tên">
              <input
                name="name"
                required
                minLength={2}
                defaultValue={member?.name}
                readOnly={administrator}
              />
            </Field>
            <Field label="MSSV">
              <input
                name="studentId"
                required
                minLength={3}
                defaultValue={member?.studentId}
                readOnly={!!member && !member.needsStudentId}
              />
            </Field>
          </div>
          <Field label="Email đăng nhập">
            <input
              name="email"
              type="email"
              defaultValue={member?.email}
              placeholder="Email liên hệ của thành viên"
            />
          </Field>
          <Field label="Trường/Khoa (HUST)">
            <select name="academicUnit" defaultValue={isHustAcademicUnit(member?.academicUnit) ? member.academicUnit : ""}>
              <option value="">Chưa xác định</option>
              {hustAcademicUnitOptions}
            </select>
          </Field>
          <fieldset className="member-committees">
            <legend className="field-label">Ban của thành viên</legend>
            <p className="hint">Có thể chọn nhiều ban, để trống nếu chưa phân ban</p>
            <div className="committee-options">
              {committeeKinds.map(kind => (
                <label key={kind}>
                  <input type="checkbox" name="committees" value={kind} defaultChecked={selectedCommittees.includes(kind)} />
                  {committeeLabels[kind]}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Vai trò">
            {administrator && member ? <input value={memberRoleLabel(member)} readOnly /> : (
              <select name="position" defaultValue={member?.position ?? ""}>
                <option value="">Thành viên</option>
                {memberPositions.map(position => <option key={position} value={position}>{memberPositionLabels[position]}</option>)}
              </select>
            )}
          </Field>
          {member ? (
            <Field label="Trạng thái hoạt động">
              <select name="active" defaultValue={String(member.active)}>
                <option value="true">Đang hoạt động</option>
                <option value="false">Tạm nghỉ</option>
              </select>
              <small className="hint">Từ thứ Hai kế tiếp sau khi tạm nghỉ, thành viên sẽ được ẩn khỏi bảng điểm và Excel</small>
            </Field>
          ) : null}
          {member ? (
            <div className="availability-editor">
              <span className="field-label">Lịch rảnh sáng / chiều</span>
              <p className="hint">Tích hoặc bỏ tích rồi lưu để cập nhật dữ liệu xếp lịch, các khung từ Excel áp dụng theo giờ và tuần học trong file</p>
              <div className="availability-grid">
                <span />
                <strong>Sáng</strong>
                <strong>Chiều</strong>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <div className="availability-row" key={d}>
                    <span>{d === 0 ? "Chủ nhật" : `Thứ ${d + 1}`}</span>
                    {["am", "pm"].map((p) => (
                      <label key={p}>
                        <input
                          aria-label={`${d === 0 ? "Chủ nhật" : `Thứ ${d + 1}`} ${p === "am" ? "sáng" : "chiều"}`}
                          type="checkbox"
                          name="availability"
                          value={`${d}-${p}`}
                          defaultChecked={selectedAvailability.includes(
                            `${d}-${p}`,
                          )}
                        />
                      </label>
                    ))}
                  </div>
                ))}
              </div>
              {detailedAvailability.length ? (
                <details className="hint">
                  <summary>Lịch rảnh theo Excel</summary>
                  <ul>
                    {detailedAvailability.map((row, index) => (
                      <li key={`${row.sourceRow}-${index}`}>
                        {row.day} · {row.period} · {row.weeks ? `Tuần ${row.weeks}` : "Chưa ghi tuần học"}
                        {row.note ? ` · ${row.note}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ) : null}
          <FormFooter onCancel={closeModal} busy={busy} />
        </form>
      ),
    });
  }
  function importMembersDialog() {
    setModal({
      title: "Nhập danh sách thành viên",
      description: "Dùng file .xlsx theo mẫu để hệ thống ghép đúng MSSV",
      content: (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const file = (
              e.currentTarget.elements.namedItem("file") as HTMLInputElement
            ).files?.[0];
            if (!file) return;
            try {
              const { readImport } = await import("../lib/excel");
              const rows = await readImport(file, "members");
              await act(
                "import",
                { kind: "members", rows },
                `Đã nhập ${rows.length} thành viên`,
              );
            } catch (e) {
              notify(
                e instanceof Error ? e.message : "Không đọc được file",
                true,
              );
            }
          }}
        >
          <div className="upload-zone">
            <Upload size={30} />
            <strong>Chọn file Excel của bạn</strong>
            <span>Tối đa 3 MB · 1.500 thành viên</span>
            <input
              name="file"
              type="file"
              accept=".xlsx"
              required
              aria-label="Chọn file Excel"
            />
          </div>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                const { downloadTemplate } = await import("../lib/excel");
                await downloadTemplate("members");
              } catch {
                notify("Chưa tải được file mẫu", true);
              }
            }}
          >
            <ArrowDownToLine size={16} /> Tải file mẫu
          </Button>
          <FormFooter label="Nhập dữ liệu" onCancel={closeModal} busy={busy} />
        </form>
      ),
    });
  }
  function importAvailabilityDialog() {
    setModal({ title: "Nhập lịch rảnh", description: "Chọn file .xlsx theo mẫu lịch rảnh chi tiết.", content: (
      <form onSubmit={async event => {
        event.preventDefault();
        const file = new FormData(event.currentTarget).get("file");
        if (!(file instanceof File) || !file.size) return;
        try {
          const { readAvailabilityUpload } = await import("../lib/excel");
          const upload = await readAvailabilityUpload(file);
          if (upload.format !== "details") throw new Error("Dùng mẫu lịch rảnh có các cột Họ và tên, Thứ, Buổi, Tuần học.");
          setModal({ title: "Xem trước lịch rảnh", description: upload.filename, wide: true, content: <>
            <AvailabilityPreview rows={upload.rows} />
            <div className="form-footer">
              <Button variant="secondary" onClick={importAvailabilityDialog}>Chọn tệp khác</Button>
              <Button disabled={busy} onClick={() => act("importAvailabilityDetails", { filename: upload.filename, rows: upload.rows },
                `Đã lưu ${upload.rows.length} dòng lịch rảnh`)}>Lưu lịch rảnh</Button>
            </div>
          </> });
        } catch (error) {
          notify(error instanceof Error ? error.message : "Không đọc được file lịch rảnh", true);
        }
      }}>
        <Field label="File Excel lịch rảnh" hint="Tối đa 3 MB và 5.000 dòng.">
          <input name="file" type="file" accept=".xlsx" required />
        </Field>
        <FormFooter label="Xem trước" onCancel={closeModal} busy={busy} />
      </form>
    ) });
  }

  async function downloadAvailabilityTemplate() {
    try {
      const { makeAvailabilityTemplate, saveFile } = await import("../lib/excel");
      await saveFile(await makeAvailabilityTemplate(), "mau-lich-ranh.xlsx");
    } catch {
      notify("Chưa tải được mẫu Excel lịch rảnh", true);
    }
  }

  async function exportReport(selection?: string | SemesterScoreRange) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { makeDutyWeekReport, makeReport, makeSemesterScoreReport, saveFile } = await import("../lib/excel");
      if (typeof selection === "string") {
        await saveFile(await makeDutyWeekReport(club, selection), `Lịch-trực-${selection}.xlsx`);
        notify("Đã xuất Excel lịch trực");
        return;
      }
      if (selection) {
        await saveFile(await makeSemesterScoreReport(club, selection, today(), sharingIndex, view?.creditExchangePoints),
          `Điểm-học-kỳ-${selection.from}-${selection.through}.xlsx`);
        notify("Đã xuất Excel điểm học kỳ");
        return;
      }
      const { buffer, warnings } = await makeReport(club, month, today(), sharingIndex, view?.creditExchangePoints);
      await saveFile(
        buffer,
        `Nhịp-Đội-${month}${warnings.length ? "-ban-tam" : ""}.xlsx`,
      );
      notify(
        warnings.length
          ? `Đã xuất bản tạm: ${warnings.join("; ")}`
          : "Đã xuất báo cáo Excel",
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "Không xuất được Excel", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function availableDutyMembers(shift: Shift, keepPosition?: number) {
    const availability = createDutyAvailability(club);
    const assigned = new Set(shift.assignments.filter((_, index) => index !== keepPosition)
      .map(assignment => assignment.memberId));
    return dutyMembers.filter(member => !assigned.has(member.id) && canAssignDutyMember(member, shift.date) &&
      availability(member, shift.date, shift.period, shift).available && !dutyPlacementError(club, member.id, shift))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }
  function changeAssignment(shift: Shift, shiftMonth: string, position: number) {
    const current = shift.assignments[position];
    const candidates = availableDutyMembers(shift, shift.slot ? undefined : position);
    setModal({
      title: current ? "Đổi người phụ trách kíp" : "Bổ sung người trực",
      description: `${dateLabel(shift.date, true)} · ${dutyShiftLabel(shift)}, người thay được cộng điểm khi đã xác minh đi trực`,
      content: (
        <DutyAssigneeForm candidates={candidates} counts={completedDutyCounts(club, shiftMonth)} month={shiftMonth}
          name="replacementId" label="Lưu phân công" onCancel={closeModal} busy={busy}
          onSubmit={(e) =>
            act(
              "shift",
              { ...getForm(e), month: shiftMonth, shiftId: shift.id, position, assignmentMemberId: current?.memberId ?? null },
              "Đã cập nhật người trực",
            )
          }
        />
      ),
    });
  }
  function addDutyMember(shift: Shift, shiftMonth: string, published: boolean) {
    const candidates = availableDutyMembers(shift);
    setModal({
      title: "Thêm người vào kíp",
      description: `${dateLabel(shift.date, true)} · ${dutyShiftLabel(shift)}`,
      content: (
        <DutyAssigneeForm candidates={candidates} counts={completedDutyCounts(club, shiftMonth)} month={shiftMonth}
          name="memberId" label="Thêm người" onCancel={closeModal} busy={busy} onSubmit={e => act(
          "addDutyMember",
          { ...getForm(e), month: shiftMonth, shiftId: shift.id, expectedPublished: published },
          "Đã thêm người vào kíp",
        )}>
          {published && <Field label="Ghi nhận">
            <select name="result" defaultValue="unverified">
              <option value="unverified">Phân công trực</option>
              <option value="completed">Đã trực</option>
            </select>
          </Field>}
        </DutyAssigneeForm>
      ),
    });
  }
  function confirmDutyMemberRemoval(shift: Shift, shiftMonth: string, memberId: string, memberName: string) {
    const period = dutyShiftLabel(shift);
    setModal(previous => ({
      title: "Gỡ người khỏi kíp",
      description: <><MemberName memberId={memberId} name={memberName} /> · {period} {dateLabel(shift.date, true)}</>,
      content: (
        <>
          <p className="dialog-copy">
            Phân công, điểm đã ghi và ảnh minh chứng của kíp trực này sẽ bị xóa
          </p>
          <div className="form-footer">
            <Button variant="secondary" onClick={() => setModal(previous)}>Quay lại</Button>
            <Button variant="danger" onClick={() => act(
              "removeDutyMember",
              { month: shiftMonth, shiftId: shift.id, memberId, confirm: memberId },
              "Đã gỡ người khỏi kíp",
            )}>Xác nhận gỡ</Button>
          </div>
        </>
      ),
    }));
  }
  function confirmMemberDeletion(member: Member) {
    setModal({
      title: "Xóa vĩnh viễn thành viên",
      description: <><MemberName memberId={member.id} />{member.studentId && ` · ${member.studentId}`}</>,
      content: (
        <>
          <p className="dialog-copy">
            Hồ sơ, tài khoản, lịch trực, điểm, đăng ký và minh chứng của <MemberName memberId={member.id} /> sẽ bị xóa, thao tác này không thể hoàn tác
          </p>
          <div className="form-footer">
            <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
            <Button variant="danger" onClick={() => act("deleteMember", { memberId: member.id, confirm: member.id }, "Đã xóa thành viên và dữ liệu liên quan")}>
              <Trash2 size={16} /> Xóa vĩnh viễn
            </Button>
          </div>
        </>
      ),
    });
  }
  const weekSelect = (value: string, onSelect: (id: string) => void) => (
    <select
      className="week-select meeting-week-select"
      aria-label="Chọn tuần"
      value={value}
      onChange={(e) => onSelect(e.target.value)}
    >
      {[...club.weeks].reverse().map((w) => (
        <option key={w.id} value={w.id}>
          {dateLabel(w.id)} – {dateLabel(addDays(w.id, 6), true)}
        </option>
      ))}
    </select>
  );
  const monthChoices = [...new Set([
    ...Array.from({ length: 48 }, (_, i) =>
      new Date(Date.UTC(Number(currentDay.slice(0, 4)) - 1, i, 1)).toISOString().slice(0, 7)),
    ...club.schedules.map(schedule => schedule.month),
    ...club.weeks.map(w => (w.meetingDate || w.id).slice(0, 7)),
    ...(club.manualActivities ?? []).map(row => row.date.slice(0, 7)),
    ...(club.activityRegistrations ?? []).map(row => row.date.slice(0, 7)),
    ...(club.pointDeductions ?? []).map(row => row.date.slice(0, 7)),
    ...(club.monthlyScoreAdjustments ?? []).map(row => row.month),
    month,
  ])].filter(value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)).sort().reverse();
  const monthSelect = (
    <label className="month-select">
      <CalendarDays size={16} />
      <select
        aria-label="Chọn tháng"
        value={month}
        onChange={(e) => setMonth(e.target.value)}
      >
        {monthChoices.map(value => <option key={value} value={value}>{monthLabel(value)}</option>)}
      </select>
    </label>
  );
  function meetingActivityFacts(w: Week) {
    const { time, location } = meetingSetupFor(club.weeks, w);
    return <div className="activity-meta">
      <span><CalendarDays size={17} aria-hidden="true" />
        {w.meetingDate ? dateLabel(w.meetingDate, true) : "Chưa đặt ngày họp"}
        {time ? ` · ${time}` : ""}
      </span>
      <span><MapPin size={17} aria-hidden="true" /> {location || "Chưa cập nhật địa điểm"}</span>
    </div>;
  }

  function requestsPanel(full = false) {
    const items = full ? pending : pending.slice(0, 2);
    return (
      <section className="panel requests-panel" id={full ? "meeting-requests" : undefined} tabIndex={full ? -1 : undefined}>
        <PanelHead
          title={full ? "Đăng ký họp chờ duyệt" : "Cần bạn xử lý"}
          action={<span className="count-pill">{pending.length}</span>}
        />
        {items.length ? (
          <div className="request-list">
            {items.map(({ week: w, entry: e }, i) => (
              <div className="request-item" key={`${w.id}-${e.memberId}`}>
                <div className="request-person">
                  <Avatar
                    memberId={e.memberId}
                    name={findMember(e.memberId)?.name ?? "Thành viên"}
                    photoId={findMember(e.memberId)?.avatarId}
                    index={i + 2}
                  />
                  <div>
                    <MemberName as="strong" memberId={e.memberId} />
                    <span>Xin chuyển sang tham gia</span>
                  </div>
                  <span className="request-week">{dateLabel(w.id)}</span>
                </div>
                {full ? (
                  <div className="request-details">
                    <p>
                      <span>Lý do vắng trước đó:</span> {e.reason}
                    </p>
                    <p>
                      <span>Lời nhắn:</span> {e.request}
                    </p>
                  </div>
                ) : null}
                <div className="request-actions">
                  <button disabled={busy} onClick={() => review(w, e, true)}>
                    <Check size={15} /> Chấp thuận
                  </button>
                  <button disabled={busy} onClick={() => review(w, e, false)}>
                    <X size={15} /> Từ chối
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Đã xử lý hết rồi" icon={CheckCheck}>
            Mọi yêu cầu đã được cập nhật
          </Empty>
        )}
        {!full && pending.length ? (
          <div className="panel-link">
            <LinkButton onClick={() => go("meetings")}>
              Xem tất cả yêu cầu
            </LinkButton>
          </div>
        ) : null}
      </section>
    );
  }
  function meetingTable(preview = false) {
    const columnOrder = meetingColumnOrder(club.meetingColumns);
    const searchText = search.trim().toLocaleLowerCase("vi");
    const result = week.entries.filter((e) => {
      const m = findMember(e.memberId);
      return (
        (filter === "all" || meetingRegistrationStatus(week, e) === filter) &&
        (!searchText ||
          `${m?.name} ${m?.studentId}`
            .toLocaleLowerCase("vi")
            .includes(searchText))
      );
    }).sort((a, b) => meetingRegistrationOrder.indexOf(meetingRegistrationStatus(week, a)) -
      meetingRegistrationOrder.indexOf(meetingRegistrationStatus(week, b)));
    const perPage = preview ? 5 : 10;
    const pages = Math.max(1, Math.ceil(result.length / perPage));
    const safePage = Math.min(page, pages - 1);
    const rows = result.slice(safePage * perPage, (safePage + 1) * perPage);
    return (
      <section className="panel meeting-table">
        <PanelHead
          title="Danh sách đăng ký"
          description={`${week.entries.length} thành viên · Tuần ${dateLabel(week.id)} – ${dateLabel(addDays(week.id, 6))}`}
          action={
            preview ? (
              <LinkButton onClick={() => go("meetings")}>
                Xem danh sách
              </LinkButton>
            ) : (
              <div className="activity-actions">
                <Button variant="secondary" onClick={() => setModal({
                  title: "Thứ tự cột danh sách họp",
                  className: "item-order-dialog",
                  content: <ItemOrderForm order={columnOrder} labels={meetingColumnLabels} busy={busy}
                    onSave={order => act("setMeetingColumnOrder", { order }, "Đã lưu thứ tự cột")} />,
                })}>Thứ tự cột</Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMonth((week.meetingDate || week.id).slice(0, 7));
                    go("reports");
                  }}
                >
                  <FileSpreadsheet size={16} /> Báo cáo
                </Button>
              </div>
            )
          }
        />
        <div className="table-toolbar">
          <div className="table-tabs">
            {[
              ["all", "Tất cả", week.entries.length],
              ...meetingFilterOrder.map(status => [
                status,
                status === "absent" ? "Vắng" : statusNames[status],
                week.entries.filter(entry => meetingRegistrationStatus(week, entry) === status).length,
              ] as const),
            ].map(([id, label, n]) => (
              <button
                key={id}
                className={filter === id ? "selected" : ""}
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(String(id));
                  setPage(0);
                }}
              >
                {label}
                <span>{n}</span>
              </button>
            ))}
          </div>
          <label className="table-search">
            <Search size={16} />
            <input
              aria-label="Tìm thành viên trong buổi họp"
              value={search}
              placeholder="Tìm tên, MSSV…"
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </label>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th className="number-cell">STT</th>
                {columnOrder.map(column => <th key={column} scope="col"
                  className={column === "absent" || column === "participation" ? "center" : undefined}>
                  {meetingColumnLabels[column]}
                </th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => {
                const m = findMember(e.memberId);
                if (!m) return null;
                const outcome = meetingResultEntry(week, e);
                const status = outcome.absent ? "absent" : outcome.status;
                const recorded = week.closed || outcome.attendanceVerified;
                const statusLabel = isMeetingPresent(week, e) ? "Có mặt"
                  : recorded && status === "absent" ? (outcome.excused ? "Vắng có phép" : "Vắng không phép") : statusNames[status];
                const reason = status === "pending" ? e.request || e.reason : status === "absent" ? outcome.reason : "";
                const needsConfirmation = meetingSlipPolicyApplies(week.meetingDate) && !meetingPass(e, week.meetingDate);
                const requiresSlip = requiresMeetingSlip(week.meetingDate);
                const cannotMarkPresent = requiresSlip && !e.formPassed;
                const requestedExcuse = requiresSlip ? e.excused : outcome.excused;
                const cells: Record<MeetingColumn, ReactNode> = {
                  member: <td key="member">
                    <div className="person-cell">
                      <Avatar memberId={m.id} name={m.name} photoId={m.avatarId} index={club.members.indexOf(m)} />
                      <span>
                        <MemberName as="strong" memberId={m.id} />
                        <small>{memberRoleLabel(m)}</small>
                      </span>
                    </div>
                  </td>,
                  studentId: <td key="studentId" className="muted mono">{m.studentId}</td>,
                  status: <td key="status">
                    <Badge status={status}>{statusLabel}</Badge>
                    {reason && <small className="meeting-status-reason" title={reason}>{reason}</small>}
                  </td>,
                  absent: <td key="absent" className="center">
                    <input
                      type="checkbox"
                      aria-label={`Vắng: ${m.name}`}
                      checked={!!outcome.absent}
                      disabled={busy || week.cancelled || !canEditMeetingResult || (outcome.absent && week.closed && needsConfirmation)}
                      title={outcome.absent && week.closed && needsConfirmation
                        ? requiresSlip ? "Cần đạt phiếu điểm danh" : "Tích Tham gia họp để ghi nhận có mặt" : undefined}
                      onChange={(ev) => updateEntry(e, { absent: ev.target.checked })}
                    />
                  </td>,
                  participation: <td key="participation" className="center">
                    <input
                      type="checkbox"
                      aria-label={`Tham gia họp: ${m.name}`}
                      checked={meetingParticipationConfirmed(week, outcome)}
                      disabled={busy || week.cancelled || !canEditMeetingResult || requiresSlip || !canConfirmMeetingParticipation(e, week.meetingDate)}
                      onChange={(ev) => updateEntry(e, { passed: ev.target.checked })}
                    />
                  </td>,
                };
                return (
                  <tr key={e.memberId}>
                    <td className="number-cell">{digits(safePage * perPage + i + 1)}</td>
                    {columnOrder.map(column => cells[column])}
                    <td>
                      <button
                        className="icon-button"
                        aria-label={`Chi tiết: ${m.name}`}
                        onClick={() =>
                          setModal({
                            title: <MemberName memberId={m.id} />,
                            description: `${m.studentId} · ${statusLabel}`,
                            content: (
                              <>
                                <div className="detail-lines">
                                  <p>
                                    <span>Lý do vắng</span>
                                    {e.reason || outcome.reason || "Chưa có"}
                                  </p>
                                  <p>
                                    <span>Yêu cầu đổi đăng ký</span>
                                    {e.request || "Chưa có"}
                                  </p>
                                  <p>
                                    <span>Kết quả xử lý</span>
                                    {e.decision || "Chưa có"}
                                  </p>
                                </div>
                                <div className="form-footer">
                                  {canEditMeetingResult && !week.cancelled && (outcome.absent || outcome.status === "pending") && (
                                    <Button variant="secondary" disabled={busy} onClick={() => {
                                      closeModal();
                                      updateEntry(e, { excused: !requestedExcuse });
                                    }}>
                                      {requestedExcuse ? "Bỏ phép vắng" : "Xác nhận vắng có phép"}
                                    </Button>
                                  )}
                                  <Button
                                    onClick={() => {
                                      closeModal();
                                      updateEntry(e, {
                                        status: "attending",
                                        absent: false,
                                        ...(needsConfirmation ? { passed: true } : {}),
                                      });
                                    }}
                                    disabled={busy || week.cancelled || !canEditMeetingResult || cannotMarkPresent}
                                  >
                                    {needsConfirmation ? "Xác nhận tham gia họp" : "Ghi nhận có mặt"}
                                  </Button>
                                </div>
                              </>
                            ),
                          })
                        }
                      >
                        <MoreHorizontal size={19} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length ? (
            <Empty title="Chưa có thành viên phù hợp" icon={Users}>
              Thử bộ lọc khác hoặc thêm thành viên vào Đội
            </Empty>
          ) : null}
        </div>
        <div className="table-footer">
          <span>
            Hiển thị {result.length ? safePage * perPage + 1 : 0}–
            {Math.min((safePage + 1) * perPage, result.length)} trên{" "}
            {result.length} thành viên
          </span>
          <div className="pagination">
            <button
              aria-label="Trang trước"
              disabled={safePage === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>{safePage + 1}</span>
            <button
              aria-label="Trang sau"
              disabled={safePage + 1 >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    );
  }
  function requestDutySwap(from: Shift, published: boolean) {
    setModal({ title: "Đổi người trực", className: "duty-transfer-dialog", focusDialog: true,
      content: <DutySwapForm key={from.id} shift={from} published={published} onCancel={closeModal}
        onSend={(toMemberId, onError) => act("requestDutySwap", { fromShiftId: from.id, toMemberId },
          "Đã gửi yêu cầu trực thay", true, onError)} /> });
  }

  function duties() {
    const now = new Date();
    const at = now.getTime();
    const thisDutyWeek = weekId(today(now));
    const dutyWeekEnd = addDays(dutyWeek, 6);
    const canEditDutyResults = canChangeScoreThrough(dutyWeekEnd);
    const registrationWeek = dutyWeek >= dutyRegistrationStart;
    const published = dutySignupClosed(club, dutyWeek);
    const opensAt = dutySignupOpensAt(dutyWeek);
    const closesAt = dutyAutofillAt(dutyWeek);
    const untilPublished = dutySignupUntilPublished(dutyWeek, at);
    const signupWindow = dutySignupWindowOpen(dutyWeek, at);
    const signupOverride = club.dutySignupOverrides?.[dutyWeek] ?? "auto";
    const signupTime = (timestamp: number) => `${dutyAutofillTime} thứ Năm ${dateLabel(today(new Date(timestamp)))}`;
    const weekLabel = (start: string) => `${dateLabel(start)} – ${dateLabel(addDays(start, 6), true)}`;
    const savedWeekNumbers = new Map(club.schedules.flatMap(schedule => schedule.shifts.flatMap(shift =>
      shift.academicWeek === undefined ? [] : [[weekId(shift.date), shift.academicWeek] as const])));
    const numberedWeek = (start: string, prefix = "tuần") => {
      const number = savedWeekNumbers.get(start) ?? academicWeekForClub(club, start);
      if (number >= 1 && number <= 53) return `${prefix} ${number}`;
      const thursday = addDays(start, 3);
      const daysSinceNewYear = (Date.parse(thursday) - Date.parse(`${thursday.slice(0, 4)}-01-01`)) / 86_400_000;
      return `${prefix} ${Math.ceil((daysSinceNewYear + 1) / 7)}`;
    };
    const signupWeeks = !isAdmin && me?.active ? openDutySignupWeeks(club, at) : [];
    const canBookThisWeek = signupWeeks.includes(dutyWeek);
    function openDutySignup(week: string, initialChoice?: DutySignupFocus) {
      setDutyWeek(week);
      setDutySignup({ initialChoice });
      void load();
    }
    const weeks = [...new Set([
      dutyWeek,
      ...Array.from({ length: 25 }, (_, i) => addDays(thisDutyWeek, (i - 12) * 7)),
      ...Object.keys(club.dutyLocations ?? {}),
      ...Object.keys(club.dutySignupOverrides ?? {}),
      ...Object.keys(club.dutySignupDayOverrides ?? {}).map(weekId),
      ...(club.dutyCancellations?.weeks ?? []),
      ...(club.dutyCancellations?.dates ?? []).map(weekId),
      ...club.schedules.flatMap(s => [
        ...s.shifts.map(shift => weekId(shift.date)),
        ...(s.pendingDutyWeek ? [s.pendingDutyWeek] : []),
      ]),
    ])].sort().reverse();
    const weeklySchedules = club.schedules
      .map(schedule => ({ ...schedule, shifts: schedule.shifts.filter(shift => shift.date >= dutyWeek && shift.date <= dutyWeekEnd) }))
      .filter(schedule => schedule.shifts.length);
    const entries = weeklySchedules.flatMap(schedule => schedule.shifts.map(shift => ({ schedule, shift })));
    const dutySupportEntry = dutySupportShiftId ? entries.find(({ shift }) => shift.id === dutySupportShiftId) : undefined;
    const visibleShifts = entries.map(({ shift }) => shift);
    const draftEntries = entries.filter(({ schedule, shift }) => !isShiftPublished(schedule, shift));
    const publishedCount = entries.length - draftEntries.length;
    const cancelledWeek = !!club.dutyCancellations?.weeks.includes(dutyWeek);
    const customSignup = entries.some(({ schedule, shift }) => shift.staffing?.mode === "signup" && canRegisterForDuty(club, schedule, shift, now));
    const daySignup = entries.some(({ schedule, shift }) => club.dutySignupDayOverrides?.[shift.date] === "open" && canRegisterForDuty(club, schedule, shift, now));
    const registrationMessage = cancelledWeek ? "Lịch trực tuần này đã hủy." : published ? (publishedCount > 0
      ? "Lịch đã công bố. Đổi người trực cần người nhận đồng ý và BĐH duyệt."
      : "Đã đóng đăng ký kíp trực. Thành viên có thể xem bản nháp.")
      : daySignup && signupOverride !== "open" ? "BĐH đã mở đăng ký riêng theo ngày. Xem các kíp đang mở."
      : signupOverride === "closed" ? "BĐH đã đóng đăng ký kíp trực của tuần này."
      : signupOverride === "open" ? "BĐH đã mở đăng ký cho các kíp còn trống và chưa bắt đầu."
      : customSignup ? "Kíp mở riêng nhận đăng ký đến khi bắt đầu hoặc BĐH công bố lịch."
      : untilPublished ? (signupWindow ? "Tự chọn kíp còn trống đến khi BĐH công bố lịch." : "Đã qua tuần trực. Xem các kíp trong bản nháp.")
      : at < opensAt ? `Mở đăng ký lúc ${signupTime(opensAt)}.`
      : at >= closesAt ? `Đã hết hạn đăng ký lúc ${signupTime(closesAt)}. Xem các kíp trong bản nháp.`
      : `Đăng ký từ ${signupTime(opensAt)} đến ${signupTime(closesAt)}.`;
    const draftReset = isAdmin ? dutyDraftResetPreview(club, dutyWeek, now) : undefined;
    const automaticReset = draftReset && dutyDraftResetPreview(club, dutyWeek, now, "automatic");
    const effectiveWeekLocation = dutyWeekLocationFor(club, dutyWeek);
    const inheritedLocation = effectiveWeekLocation?.week !== dutyWeek ? effectiveWeekLocation : undefined;
    const weekTimes = club.dutyTimes?.[dutyWeek];
    const effectiveWeekTimes = dutyWeekTimesFor(club, dutyWeek);
    const inheritedTimes = effectiveWeekTimes?.week !== dutyWeek ? effectiveWeekTimes : undefined;
    const canPublish = !cancelledWeek && (canEditDutyResults || !draftEntries.some(({ schedule, shift }) => dutyPublicationChangesScore(schedule, shift)));
    const dutyMonths = [...new Set([dutyWeek.slice(0, 7), dutyWeekEnd.slice(0, 7)])];
    const missingSlots = dutyMonths.some(month =>
      !weeklySchedules.some(schedule => schedule.month === month) &&
      createDutyShiftSlots(club, month, club.peoplePerShift ?? 2)
        .some(shift => weekId(shift.date) === dutyWeek && (!registrationWeek || isUpcomingShift(shift, now))),
    );
    const canPlan = missingSlots || draftEntries.some(({ schedule, shift }) => registrationWeek
      ? canFillDutyDraft(schedule, shift, now) : canReplanDutyShift(schedule, shift));
    const publishShortage = draftEntries.map(({ shift }) => shift).filter(shift => !shift.cancelled)
      .reduce((n, shift) => n + Math.max(0, shiftCapacity(shift) - shift.assignments.length), 0);
    const activeShifts = visibleShifts.filter((t) => !t.cancelled),
      cancelledCount = visibleShifts.length - activeShifts.length;
    const seats = activeShifts.flatMap((t) => t.assignments).length;
    const shortage = activeShifts.reduce((n, t) => n + Math.max(0, shiftCapacity(t) - t.assignments.length), 0);
    const capacity = new Set(activeShifts.map(shiftCapacity));
    const capacityLabel = capacity.size > 1 ? "Số người theo từng kíp"
      : `${capacity.values().next().value ?? (registrationWeek ? 1 : club.peoplePerShift ?? 2)} người mỗi kíp`;
    const distribution = isAdmin && <DutyDistribution key={dutyWeek} club={club} members={dutyMembers} week={dutyWeek} />;
    const settingsTabs = [
      { id: "time", label: "Giờ trực", available: true },
      { id: "daily", label: "Tổng kết ngày", available: true },
      { id: "support", label: "Ca hỗ trợ", available: true },
      { id: "slotTimes", label: "Giờ từng kíp", available: registrationWeek || visibleShifts.length > 0 },
      { id: "staffing", label: "Số người theo kíp", available: registrationWeek },
      { id: "signup", label: "Đăng ký", available: registrationWeek },
      { id: "location", label: "Địa điểm", available: true },
      { id: "checkIn", label: "Minh chứng", available: true },
      { id: "cancel", label: "Hủy lịch", available: true },
    ] as const;
    return (
      <>
        <section className="panel activity-panel duty-schedule-header" aria-labelledby="duty-schedule-title">
          <div className="activity-panel-title">
            <div className="duty-heading-title">
              <h1 id="duty-schedule-title">Lịch trực</h1>
              <button type="button" className="btn secondary duty-setting-icon" aria-label="Cài đặt lịch trực"
                title="Cài đặt lịch trực" aria-haspopup="dialog" onClick={() => {
                  setDutyTimeFocus(undefined);
                  setDutySettings(isAdmin ? "time" : "daily");
                }}>
                <Settings2 size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="heading-actions">
              <select className="week-select duty-week-select" aria-label="Chọn tuần trực" value={dutyWeek} onChange={e => setDutyWeek(e.target.value)}>
                {weeks.map(start => <option key={start} value={start}>{weekLabel(start)} · {numberedWeek(start, "Tuần")}</option>)}
              </select>
              {isAdmin && draftEntries.length > 0 && <Button disabled={busy || !canPublish} aria-haspopup="dialog"
                onClick={() => setModal({
                  title: "Công bố tuần trực",
                  description: weekLabel(dutyWeek),
                  content: <>
                    {publishShortage > 0 && <p className="dialog-copy">Lịch tuần này còn thiếu {publishShortage} lượt phân công</p>}
                    <div className="form-footer">
                      <Button variant="secondary" onClick={closeModal}>Kiểm tra lại</Button>
                      <Button disabled={busy} onClick={() => act("publish", { week: dutyWeek }, "Đã công bố tuần trực")}>
                        <CheckCheck size={16} /> Công bố tuần
                      </Button>
                    </div>
                  </>,
                })}>
                Công bố tuần <ArrowRight size={16} />
              </Button>}
              {signupWeeks.map((week, index) => <Button key={week} aria-haspopup="dialog"
                variant={week === dutyWeek || !canBookThisWeek && index === 0 ? "primary" : "secondary"}
                onClick={() => openDutySignup(week)}>Đăng ký {numberedWeek(week)}</Button>)}
            </div>
          </div>
          {(isAdmin || registrationWeek) && <div className="duty-schedule-context">
            <div className="duty-schedule-notes">
              {isAdmin && <p className="activity-action-hint">
                {canEditDutyResults
                  ? `BĐH có thể chỉnh kết quả trực đến hết ${dateLabel(scoreChangeThrough(dutyWeekEnd), true)} theo giờ Việt Nam`
                  : "Đã hết hạn chỉnh kết quả trực của tuần này"}
              </p>}
              {(registrationWeek || cancelledWeek) && <div className="activity-meta">
                <p className="activity-action-hint">{registrationMessage}</p>
                {!isAdmin && !cancelledWeek && !published && !canBookThisWeek && !signupWindow && at >= closesAt && entries.length > 0 &&
                  <LinkButton onClick={() => openDutySignup(dutyWeek)}>Xem kíp {numberedWeek(dutyWeek)}</LinkButton>}
              </div>}
              {registrationWeek && !isAdmin && <p className="activity-action-hint">
                {dutyMonths.map(month => `${monthLabel(month)} · ${monthlyDutyCount(club, me!.id, month)} kíp`).join(" · ")}
              </p>}
            </div>
            {isAdmin &&
              <div className="activity-primary-actions duty-publication-actions" role="group" aria-label="Quản lý lịch trực">
                <Button disabled={busy || !canPlan} aria-haspopup="dialog"
                  onClick={() => scheduleDialog(numberedWeek(dutyWeek, "Tuần"), visibleShifts.length > 0, draftEntries[0]?.shift.capacity)}>
                  {registrationWeek || !visibleShifts.length ? "Xếp lịch nháp" : "Xếp lại kíp nháp"}
                </Button>
                {draftReset && <Button variant="secondary" aria-haspopup="dialog" disabled={busy || draftReset.count === 0} onClick={() => {
                  const options = [
                    { scope: "all", preview: draftReset, operationId: uid(), label: "Xóa toàn bộ phân công",
                      hint: "Gồm phân công và kíp thành viên tự đăng ký trong bản nháp tuần này." },
                    { scope: "automatic", preview: automaticReset, operationId: uid(), label: "Xóa phân công hệ thống",
                      hint: "Giữ kíp thành viên tự đăng ký và phân công của BĐH." },
                  ];
                  setModal({ title: "Xóa phân công nháp", description: weekLabel(dutyWeek), content: <>
                    <div className="duty-reset-options">
                      {options.map(({ scope, preview, operationId, label, hint }) => <div key={scope}>
                        <Button variant="danger" disabled={busy || !preview?.count} onClick={() => act("resetDutyDraft", {
                          week: dutyWeek, expected: preview?.expected, scope, operationId,
                        }, "Đã xóa phân công nháp")}>{label} · {preview?.count ?? 0}</Button>
                        <p className="hint">{hint}</p>
                      </div>)}
                    </div>
                    <div className="form-footer">
                      <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
                    </div>
                  </> });
                }}><Trash2 size={16} aria-hidden="true" /> Xóa phân công nháp</Button>}
                {publishedCount > 0 && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setModal({
                      title: "Hủy công bố tuần",
                      description: weekLabel(dutyWeek),
                      content: (
                        <>
                          <p className="dialog-copy">
                            Đưa {publishedCount} kíp đã công bố về bản nháp để thành viên xem. Điểm đã xác minh được giữ.
                          </p>
                          <div className="form-footer">
                            <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
                            <Button
                              variant="danger"
                              disabled={busy}
                              onClick={() => act("withdrawDutyWeek", { week: dutyWeek }, "Đã hủy công bố tuần trực")}
                            >
                              Hủy công bố tuần
                            </Button>
                          </div>
                        </>
                      ),
                    })}
                  >
                    <XCircle size={16} /> Hủy công bố tuần
                  </Button>
                )}
                {visibleShifts.length > 0 && <Button variant="secondary" disabled={busy} onClick={() => exportReport(dutyWeek)}>
                  <ArrowDownToLine size={16} aria-hidden="true" /> Xuất Excel lịch trực
                </Button>}
              </div>}
          </div>}
        </section>
        {dutySupportEntry && <DutySupportDialog key={dutySupportEntry.shift.id} club={club} shift={dutySupportEntry.shift} busy={busy}
          onClose={() => setDutySupportShiftId(undefined)}
          onSave={(counts, expectedVersion, onError) => act("saveDutySupport", {
            month: dutySupportEntry.schedule.month, shiftId: dutySupportEntry.shift.id, counts, expectedVersion,
          }, "Đã lưu số ca hỗ trợ", false, onError)} />}
        {!isAdmin && dutySignup && <DutySignup key={dutyWeek} club={club} member={me!} week={dutyWeek} initialChoice={dutySignup.initialChoice}
          title={`${canBookThisWeek ? "Đăng ký" : "Xem kíp"} ${numberedWeek(dutyWeek)}`}
          description={`${weekLabel(dutyWeek)} · ${canBookThisWeek ? (daySignup || signupOverride === "open" || customSignup
            ? "Xem chỗ trống từng kíp" : untilPublished ? "Đến khi BĐH công bố" : `Đến ${signupTime(closesAt)}`)
            : published ? "Đã công bố" : "Đã đóng đăng ký"}`}
          now={now} busy={busy} readOnly={!canBookThisWeek} onClose={() => setDutySignup(undefined)}
          onBook={async (choices, onError) => {
            const success = await act("saveDutySignup", { choices }, "Đã cập nhật đăng ký kíp trực", false, onError);
            if (!success) void load();
            return success;
          }} />}
        {dutySettings && (isAdmin || dutySettings === "daily") && <Dialog title="Cài đặt lịch trực"
          description={dutySettings === "daily" ? undefined : `Tuần ${weekLabel(dutyWeek)}`} className="duty-settings-dialog" wide focusDialog busy={busy}
          onClose={() => setDutySettings(undefined)}>
          <div className="duty-time-modes" role="group" aria-label="Cài đặt kíp trực">
            {settingsTabs.filter(option => option.available && (isAdmin || option.id === "daily")).map(({ id, label }) => <Button key={id}
              variant={dutySettings === id ? "primary" : "secondary"} aria-pressed={dutySettings === id}
              disabled={busy} onClick={() => setDutySettings(id)}>{label}</Button>)}
          </div>
          {dutySettings === "daily" && <DutyDailyMessages key={dutyWeek} club={club} week={dutyWeek} />}
          {dutySettings === "location" && <DutyLocationSettings key={dutyWeek} week={dutyWeek} value={club.dutyLocations?.[dutyWeek]}
            inherited={inheritedLocation} busy={busy}
            onSaveWeek={(location, expectedLocation, onError) => act("setDutyWeekLocation",
              { week: dutyWeek, location, expectedLocation }, "Đã lưu địa điểm tuần", false, onError)}
            onSaveDay={(date, location, expectedLocation, onError) => act("setDutyDayLocation",
              { date, location, expectedLocation }, "Đã lưu địa điểm ngày", false, onError)} />}
          {dutySettings === "time" && <DutyTimeSettings key={dutyWeek} week={dutyWeek} value={weekTimes} inherited={inheritedTimes}
            shifts={visibleShifts} fallback={activeDataset?.settings} busy={busy} editable={canEditDutyResults}
            onSaveWeek={(times, expectedTimes, onError) => act("setDutyWeekTimes",
              { week: dutyWeek, times, expectedTimes }, "Đã lưu giờ trực của tuần", false, onError)} />}
          {dutySettings === "checkIn" && <DutyCheckInSettings key={club.dutyCheckInGraceMinutes ?? dutyCheckInGraceMinutes}
            minutes={club.dutyCheckInGraceMinutes ?? dutyCheckInGraceMinutes} busy={busy}
            onSave={(minutes, expectedMinutes, onError) => act("setDutyCheckInGrace",
              { minutes, expectedMinutes }, "Đã lưu mốc đi muộn", false, onError)} />}
          {dutySettings === "support" && <DutySupportSettings club={club} busy={busy}
            onAdd={(label, onError) => act("addDutySupportCategory", { label }, "Đã thêm loại ca hỗ trợ", false, onError)}
            onRemove={(id, onError) => act("removeDutySupportCategory", { id }, "Đã xóa loại ca hỗ trợ", false, onError)} />}
          {dutySettings === "signup" && <DutySignupSettings key={dutyWeek} club={club} week={dutyWeek} now={now}
            published={publishedCount > 0} busy={busy}
            onSave={(date, mode, onError) => act("setDutySignupOverride", { week: dutyWeek, date, mode },
              `Đã lưu đăng ký ${date ? "ngày" : "tuần"}`, false, onError)} />}
          {dutySettings === "cancel" && <DutyCancellationSettings key={dutyWeek} week={dutyWeek} cancellations={club.dutyCancellations}
            busy={busy} onSave={(scope, date, cancelled, onError) => act("setDutyPeriodCancellation",
              { scope, date, cancelled }, cancelled ? "Đã hủy lịch trực" : "Đã khôi phục lịch trực", false, onError)} />}
          {dutySettings === "slotTimes" && <DutySlotTimeSettings key={`${dutyWeek}:${dutyTimeFocus ?? ""}`} shifts={visibleShifts}
            focusShiftId={dutyTimeFocus} busy={busy} editable={canEditDutyResults}
            onSave={(changes, onError) => act("setDutySlotTimes", { targets: changes.map(({ shift, times }) => ({
              month: shift.date.slice(0, 7), shiftId: shift.id, times,
              expectedStartTime: shift.startTime ?? "", expectedEndTime: shift.endTime ?? "",
            })) }, `Đã lưu giờ trực cho ${changes.length} kíp`, false, onError)} />}
          {dutySettings === "staffing" && registrationWeek && <DutyStaffingSettings key={`${dutyWeek}:${dutyTimeFocus ?? ""}`}
              options={dutyStaffingOptions(club, dutyWeek, now)} focusShiftId={dutyTimeFocus} busy={busy}
              onSave={(shifts, { capacity, mode }, onError) => act("setDutyStaffing", {
                targets: shifts.map(shift => ({ date: shift.date, slot: shift.slot, expectedStaffing: shift.staffing ?? null })), capacity, mode,
              }, mode === "signup" ? `Đã mở đăng ký ${shifts.length} kíp trực` : `Đã lưu cách xếp ${shifts.length} kíp trực`, false, onError)} />}
        </Dialog>}
        <DutySwapRequests club={club} memberId={me!.id} isAdmin={isAdmin} week={dutyWeek} busy={busy}
          onDecide={(request, decision) => {
            const messages = {
              approved: "Đã duyệt và cập nhật người trực",
              accepted: request.published ? "Đã đồng ý trực thay, đang chờ BĐH duyệt" : "Đã cập nhật người trực",
              declined: request.status === "awaitingAdmin" ? "Đã rút đồng ý trực thay" : "Đã từ chối yêu cầu",
              rejected: "Đã từ chối yêu cầu trực thay",
              withdrawn: "Đã rút yêu cầu",
            };
            return act("resolveDutySwap", { id: request.id, decision }, messages[decision], false);
          }} />
        {!isAdmin && (publishedCount > 0 || visibleShifts.some(shift => shift.assignments.some(row => row.memberId === me!.id))) &&
            <DutyWeekActions key={dutyWeek} week={dutyWeek} entries={entries} club={club} me={me!}
            focusShift={dutyFocus} saveRecap={saveDutyRecap} onSupport={setDutySupportShiftId} onSwap={requestDutySwap} />}
        {visibleShifts.length ? (
          <>
            <div className="schedule-summary">
              <div>
                <Badge status={publishedCount && !draftEntries.length ? "attending" : "pending"}>
                  {draftEntries.length ? (publishedCount ? `${publishedCount} kíp đã công bố · ${draftEntries.length} kíp nháp` : "Bản nháp tuần") : "Tuần đã công bố"}
                </Badge>
                <span>
                  {activeShifts.length} kíp hoạt động{draftEntries.length > 0 && ` · ${capacityLabel}`}
                  {cancelledCount
                    ? ` · ${cancelledCount} kíp đã hủy`
                    : ""} · {seats} phân công
                  {shortage
                    ? ` · Còn thiếu ${shortage} người`
                    : " · Đã đủ người"}
                </span>
              </div>
            </div>
            <div className="duty-layout">
              <section className="panel duty-calendar">
                <div className="calendar-day-labels">
                  {[
                    "Thứ Hai",
                    "Thứ Ba",
                    "Thứ Tư",
                    "Thứ Năm",
                    "Thứ Sáu",
                    "Thứ Bảy",
                    "Chủ nhật",
                  ].map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="calendar-grid">
                  {Array.from({ length: 7 }, (_, i) => addDays(dutyWeek, i)).map((date) => {
                    const shifts = entries.filter(({ shift }) => shift.date === date).sort((a, b) => (a.shift.slot ?? 0) - (b.shift.slot ?? 0));
                    const cancelledDate = cancelledWeek || club.dutyCancellations?.dates.includes(date);
                    return (
                      <div
                        key={date}
                        className={`calendar-cell ${date === today() ? "today" : ""} ${!shifts.length ? "offday" : ""}`}
                      >
                        <span className="calendar-number">
                          {dateLabel(date)}
                          {cancelledDate ? <small>Đã hủy</small> : date === today() ? <small>Hôm nay</small> : null}
                        </span>
                        {shifts.map(({ schedule, shift }) => {
                          const location = dutyLocationFor(club, shift);
                          const hours = shift.startTime && [shift.startTime, shift.endTime].filter(Boolean).join("–");
                          const label = dutyShiftLabel(shift);
                          const myAssignment = shift.assignments.find(a => a.memberId === me!.id);
                          const myBooking = myAssignment?.selfRegistered && myAssignment.result === "unverified";
                          const capacity = shiftCapacity(shift);
                          const signup = !isAdmin && canRegisterForDuty(club, schedule, shift, now) &&
                            (myBooking || !myAssignment && shift.assignments.length < capacity);
                          const signupError = signup && !myBooking ? (canAssignDutyMember(me!, shift.date)
                            ? dutyPlacementError(club, me!.id, shift) : "Bạn chưa thể đăng ký trực vào ngày này") : undefined;
                          const published = isShiftPublished(schedule, shift);
                          const canEditShift = canEditDutyResults || !isDutyReportShift(schedule, shift);
                          const showAddMember = isAdmin && published && !shift.cancelled;
                          return <button
                            className={`calendar-shift ${shift.period} ${shift.cancelled ? "cancelled" : ""}`}
                            aria-label={`${label} ngày ${dateLabel(date, true)}${shift.cancelled ? " · Đã hủy" : ""}${signup && !myBooking ? " · Đăng ký" : !isShiftPublished(schedule, shift) ? " · Bản nháp" : ""}${hours ? ` · ${hours}` : ""}${location ? ` · ${location}` : ""}`}
                            title={location}
                            key={shift.id}
                            onClick={() =>
                              setModal({
                                title: `Kíp trực · ${dateLabel(date, true)}`,
                                description: `${label}${hours ? ` ${hours}` : ""}${shift.academicWeek ? ` · Tuần học ${shift.academicWeek}` : ""} · ${shift.cancelled ? "Đã hủy" : published ? "Đã công bố" : "Bản nháp"}${shift.staffing && !shift.cancelled ? ` · ${shift.assignments.length}/${capacity} người` : ""}`,
                                className: showAddMember ? "duty-shift-dialog" : undefined,
                                content: (<>
                                  <div className="shift-detail">
                                    {canEditDutySupport(schedule, shift, me, isAdmin, new Date()) &&
                                      <Button variant="secondary" aria-haspopup="dialog" onClick={() => {
                                        closeModal();
                                        setDutySupportShiftId(shift.id);
                                      }}>{shift.support ? "Sửa số ca hỗ trợ" : "Nhập số ca hỗ trợ"}</Button>}
                                    {isAdmin && !shift.cancelled && canEditDutyResults &&
                                      <Button variant="secondary" onClick={() => {
                                        closeModal();
                                        setDutyTimeFocus(shift.id);
                                        setDutySettings("slotTimes");
                                      }}><Clock3 size={16} aria-hidden="true" /> Sửa giờ kíp</Button>}
                                    {isAdmin && !shift.cancelled ? (
                                      <form className="duty-location-form" onSubmit={(event) => act(
                                        "setDutyLocation",
                                        { ...getForm(event), month: schedule.month, shiftId: shift.id, expectedLocation: shift.location ?? "" },
                                        "Đã lưu địa điểm trực",
                                      )}>
                                        <Field label="Địa điểm trực">
                                          <input name="location" maxLength={dutyLocationLimit} defaultValue={shift.location ?? ""}
                                            placeholder={dutyLocationFor(club, { date }) || "Theo địa điểm của ngày hoặc tuần"} />
                                        </Field>
                                        <Button type="submit" variant="secondary" disabled={busy}>Lưu địa điểm</Button>
                                        <small className="duty-location-inheritance">Bỏ trống để dùng địa điểm của ngày hoặc tuần</small>
                                      </form>
                                    ) : (
                                      <div className="activity-meta duty-shift-location">
                                        <span><MapPin size={16} aria-hidden="true" /> {dutyLocationLabel(shift, club)}</span>
                                      </div>
                                    )}
                                    {shift.cancelled ? (
                                      <div className="notice neutral">
                                        Kíp này đã hủy cho tất cả người được phân công, không
                                        cộng/trừ điểm {shift.cancelReason}
                                      </div>
                                    ) : null}
                                    {Array.from({ length: Math.max(shiftCapacity(shift), shift.assignments.length) }, (_, position) => {
                                      const a = shift.assignments[position],
                                        m = a ? findMember(a.memberId) : null;
                                      const addToVacantSlot = !!shift.slot && !a;
                                      const canAssign = canEditShift && !shift.cancelled && (addToVacantSlot ||
                                        isShiftPublished(schedule, shift) || canReplanDutyShift(schedule, shift) || a?.manual);
                                      return (
                                        <div
                                          className="shift-person"
                                          key={position}
                                        >
                                          {m ? (
                                            <div className="person-cell">
                                              <Avatar
                                                memberId={m.id}
                                                name={m.name}
                                                photoId={m.avatarId}
                                                index={position + 1}
                                              />
                                              <div>
                                                <MemberName as="strong" memberId={m.id} />
                                                <small>
                                                  {a.result === "completed" && a.attendanceVerifiedByAdmin ? "BĐH ghi nhận đã trực" : a.originalId &&
                                                  a.originalId !== a.memberId
                                                    ? <>Thay <MemberName memberId={a.originalId} /></>
                                                    : a.selfRegistered ? "Tự đăng ký" : a.manual ? "Thêm thủ công" : "Thành viên phụ trách"}
                                                </small>
                                              </div>
                                            </div>
                                          ) : (
                                            <p className="muted">
                                              Vị trí chưa được phân công
                                            </p>
                                          )}
                                          {a?.availabilityNote ? (
                                            <p className="assignment-note">
                                              {a.availabilityNote}
                                            </p>
                                          ) : null}
                                          {a?.note ? (
                                            <p className="assignment-note">
                                              BĐH: {a.note}
                                            </p>
                                          ) : null}
                                          {a && !shift.cancelled && a.result !== "cancelled" &&
                                           isShiftPublished(schedule, shift) && (isAdmin || a.memberId === me!.id) ? (
                                            <div className="duty-action-controls" key={a.memberId}>
                                              <DutyEvidenceAction
                                                target={{ month: schedule.month, shiftId: shift.id, memberId: a.memberId }}
                                                canSend={a.memberId === me!.id && evidenceSubmissionOpen(shift)}
                                                isAdmin={isAdmin}
                                                inline={isAdmin}
                                                onSaved={() => { void load(); }}
                                              />
                                              <DutyRecap month={schedule.month} shift={shift} memberId={a.memberId}
                                                description={`${dateLabel(date, true)} · ${dutyLocationLabel(shift, club)}`}
                                                save={isAdmin ? undefined : saveDutyRecap} />
                                            </div>
                                          ) : null}
                                          {isAdmin ? (
                                            <>
                                              {a?.result === "unexcused" && a.missedDutySubmissions &&
                                                <p className="hint">{missedDutySubmissionLabels[a.missedDutySubmissions]}</p>}
                                              {(!published || a) && <div className="shift-assignment-actions">
                                                <Button
                                                  variant="secondary"
                                                  disabled={busy || !canAssign}
                                                  onClick={() => addToVacantSlot
                                                    ? addDutyMember(shift, schedule.month, false)
                                                    : changeAssignment(shift, schedule.month, position)}
                                                >
                                                  {a ? "Đổi người" : addToVacantSlot ? "Thêm người" : "Chọn người"}
                                                </Button>
                                                {a && (
                                                  <Button
                                                    variant="secondary"
                                                    disabled={busy || !canEditShift}
                                                    aria-label={`Gỡ ${m?.name ?? "thành viên"} khỏi kíp`}
                                                    onClick={() => confirmDutyMemberRemoval(shift, schedule.month, a.memberId, m?.name ?? "Thành viên")}
                                                  >
                                                    <Trash2 size={15} aria-hidden="true" /> Gỡ khỏi kíp
                                                  </Button>
                                                )}
                                              </div>}
                                              {a && isShiftPublished(schedule, shift) ? (
                                                <Field label="Kết quả xác minh">
                                                  <select
                                                    disabled={
                                                      busy || !canEditDutyResults || shift.cancelled
                                                    }
                                                    defaultValue={a.result}
                                                    onChange={(e) =>
                                                      act(
                                                        "shift",
                                                        {
                                                          month: schedule.month,
                                                          shiftId: shift.id,
                                                          position,
                                                          assignmentMemberId: a.memberId,
                                                          result:
                                                            e.target.value,
                                                        },
                                                        "Đã ghi nhận kết quả trực",
                                                      )
                                                    }
                                                  >
                                                    {Object.entries(dutyNames)
                                                      .filter(
                                                        ([key]) =>
                                                          key !== "cancelled" ||
                                                          a.result ===
                                                            "cancelled",
                                                      )
                                                      .map(([key, name]) => (
                                                        <option
                                                          key={key}
                                                          value={key}
                                                        >
                                                          {name}
                                                        </option>
                                                      ))}
                                                  </select>
                                                </Field>
                                              ) : null}
                                              {a && isShiftPublished(schedule, shift) ? (
                                                <label className="checkbox-label">
                                                  <input
                                                    type="checkbox"
                                                    aria-label={`Đến muộn: ${m?.name}`}
                                                    aria-describedby={`duty-late-hint-${shift.id}-${position}`}
                                                    defaultChecked={!!a.late}
                                                    disabled={busy || !canEditDutyResults || shift.cancelled || [
                                                      "unexcused",
                                                      "excused",
                                                      "cancelled",
                                                    ].includes(a.result)}
                                                    onChange={(e) =>
                                                      act(
                                                        "shift",
                                                        {
                                                          month: schedule.month,
                                                          shiftId: shift.id,
                                                          position,
                                                          assignmentMemberId: a.memberId,
                                                          late: e.target
                                                            .checked,
                                                        },
                                                        "Đã ghi nhận đến muộn",
                                                      )
                                                    }
                                                  />{" "}
                                                  Đến muộn{" "}
                                                  <small id={`duty-late-hint-${shift.id}-${position}`}>
                                                    Tích ô này trừ{" "}
                                                    {formatScore(latePenaltyFor({ ...a, late: true },
                                                      rulesFor(club, schedule.month), m ?? undefined, shift.date))}{" "}
                                                    điểm. Bỏ tích nếu có lý do hợp lệ
                                                  </small>
                                                </label>
                                              ) : null}
                                              {a ? (
                                                <form
                                                  className="duty-shift-note-form"
                                                  onSubmit={(e) =>
                                                    act(
                                                      "shift",
                                                      {
                                                        ...getForm(e),
                                                        month: schedule.month,
                                                        shiftId: shift.id,
                                                        position,
                                                        assignmentMemberId: a.memberId,
                                                      },
                                                      "Đã lưu ghi chú kíp trực",
                                                    )
                                                  }
                                                >
                                                  <Field
                                                    label={<>Ghi chú BĐH · <MemberName memberId={a.memberId} /></>}
                                                  >
                                                    <textarea
                                                      name="note"
                                                      maxLength={1000}
                                                      defaultValue={
                                                        a.note ?? ""
                                                      }
                                                      placeholder="Ví dụ: Có ca học tan lúc 14:30"
                                                    />
                                                  </Field>
                                                  <Button
                                                    type="submit"
                                                    variant="secondary"
                                                    disabled={
                                                      busy || shift.cancelled
                                                    }
                                                  >
                                                    Lưu ghi chú
                                                  </Button>
                                                </form>
                                              ) : null}
                                            </>
                                          ) : a?.memberId === me!.id ? (
                                            <Badge
                                              status={
                                                a.result === "completed"
                                                  ? "attending"
                                                  : "neutral"
                                              }
                                            >
                                              {dutyNames[a.result]}
                                            </Badge>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                    {signup && <div className="duty-signup-action">
                                      {signupError && <p className="hint">{signupError}</p>}
                                      <Button variant={myBooking ? "secondary" : "primary"} disabled={busy || !!signupError}
                                        onClick={() => {
                                          closeModal();
                                          openDutySignup(dutyWeek, { shiftId: shift.id, date: shift.date, book: !myBooking });
                                        }}>
                                        {myBooking ? "Bỏ chọn kíp này" : "Chọn kíp này"}
                                      </Button>
                                    </div>}
                                    {isAdmin && !published && !shift.cancelled && !shift.slot && (
                                      <Button variant="secondary" disabled={busy || !canEditShift} onClick={() => addDutyMember(shift, schedule.month, false)}>
                                        Thêm người
                                      </Button>
                                    )}
                                    {isAdmin && !cancelledDate ? (
                                      <Button
                                        variant={
                                          shift.cancelled
                                            ? "secondary"
                                            : "danger"
                                        }
                                        disabled={busy || !canEditShift}
                                        onClick={() =>
                                          act(
                                            shift.cancelled
                                              ? "restoreShift"
                                              : "cancelShift",
                                            { month: schedule.month, shiftId: shift.id },
                                            shift.cancelled
                                              ? "Đã khôi phục cả kíp"
                                              : "Đã hủy kíp cho tất cả người được phân công, điểm của kíp đã được bỏ",
                                          )
                                        }
                                      >
                                        {shift.cancelled
                                          ? "Khôi phục kíp"
                                          : "Hủy cả kíp"}
                                      </Button>
                                    ) : null}
                                    {isAdmin &&
                                    !isShiftPublished(schedule, shift) && !shift.wasPublished && !shift.withdrawnOn &&
                                    !shift.cancelled ? (
                                      <Button
                                        variant="danger"
                                        onClick={() =>
                                          act(
                                            "shift",
                                            {
                                              month: schedule.month,
                                              shiftId: shift.id,
                                              position: 0,
                                              remove: true,
                                            },
                                            "Đã bỏ kíp khỏi lịch nháp",
                                          )
                                        }
                                      >
                                        Bỏ kíp này khỏi lịch
                                      </Button>
                                    ) : null}
                                  </div>
                                  {showAddMember && <div className="duty-shift-footer">
                                    <Button aria-haspopup="dialog" disabled={busy || !canEditShift}
                                      onClick={() => addDutyMember(shift, schedule.month, true)}>Thêm người trực</Button>
                                  </div>}
                                </>),
                              })
                            }
                          >
                            {shift.period === "am" ? (
                              <Sun size={12} />
                            ) : (
                              <Sunset size={12} />
                            )}
                            <span className="calendar-shift-content">
                              <span>
                                {shift.slot ? `${label} · ` : !isShiftPublished(schedule, shift) ? "Nháp · " : ""}
                                {shift.cancelled
                                  ? shift.slot ? "Đã hủy" : `${label} · Đã hủy`
                                  : <MemberNames memberIds={shift.assignments.map(a => a.memberId)} short fallback={signup ? "Đăng ký" : "Chưa phân công"} />}
                              </span>
                              {(hours || location) && <small>{[hours, location].filter(Boolean).join(" · ")}</small>}
                              {shift.staffing && !shift.cancelled && <small>{shift.assignments.length}/{capacity} người</small>}
                            </span>
                            {!shift.cancelled &&
                            shift.assignments.length < shiftCapacity(shift) ? (
                              <i />
                            ) : null}
                          </button>;
                        })}
                      </div>
                    );
                  })}
                </div>
              </section>
              {distribution}
            </div>
            {isAdmin && weeklySchedules.map(schedule => (
              <DutyRegister
                key={`${dutyWeek}-${schedule.month}`}
                schedule={schedule}
                members={club.members}
                busy={busy}
                onUpdate={(data) =>
                  act("shift", data, "Đã lưu kết quả kíp trực", false)
                }
                rule={rulesFor(club, schedule.month)}
              />
            ))}
          </>
        ) : (
          <div className="duty-layout">
            <section className="panel">
              <Empty title={cancelledWeek ? "Tuần này đã hủy lịch trực" : "Chưa có lịch trực tuần này"} icon={CalendarDays}>
                {!cancelledWeek && (isAdmin ? "Bấm Xếp lịch nháp để phân công kíp trống" : "BĐH sẽ công bố lịch trực sau khi kiểm tra bản nháp")}
              </Empty>
            </section>
            {distribution}
          </div>
        )}
      </>
    );
  }

  function memberAvailability() {
    return (
            <AvailabilityPage
              dataset={club.availabilityDataset}
              peoplePerShift={club.peoplePerShift ?? 2}
              onDuty={() => go("duties")}
              onDownloadTemplate={downloadAvailabilityTemplate}
              onImport={importAvailabilityDialog}
              busy={busy}
              onActivate={async (data) => {
                if (
                  await act(
                    "activateAvailabilityDetails",
                    data,
                    "Đã áp dụng lịch rảnh và xếp bản nháp",
                    false,
                  )
                ) {
                  setMonth(String(data.month));
                  const plannedMonth = String(data.month);
                  setDutyWeek(plannedMonth === today().slice(0, 7) ? weekId() : weekId(plannedMonth + "-01"));
                  go("duties");
                  return true;
                }
                return false;
              }}
              official={!club.demo}
              onOfficial={() =>
                act(
                  "activateOfficialRoster",
                  { latePenalty: 5 },
                  "Đã chuyển danh sách sang chính thức và đặt mức trừ đi muộn 5 điểm",
                  false,
                )
              }
            />
    );
  }

  function scoreColumnSettings(period: ScoreColumnPeriod) {
    return {
      columnOrder: club.scoreColumnOrders?.[period],
      orderBusy: busy,
      onColumnOrderChange: isAdmin
        ? (order: string[]) => act("setScoreColumnOrder", { period, order }, "Đã lưu thứ tự cột điểm", false)
        : undefined,
    };
  }

  function committeeSelect() {
    return (
      <label className="member-filter">
        Lọc theo ban
        <select className="week-select" value={committeeFilter} onChange={e => setCommitteeFilter(e.target.value as CommitteeFilter)}>
          <option value="all">Tất cả ban</option>
          {committeeKinds.map(kind => <option key={kind} value={kind}>{committeeLabels[kind]}</option>)}
          <option value="unassigned">Chưa phân ban</option>
        </select>
      </label>
    );
  }

  function members() {
    const scheduleOnly = !isAdmin && memberSection === "availability";
    const query = search.trim().toLocaleLowerCase("vi");
    const result = club.members.filter(m => matchesCommittee(m, committeeFilter) &&
      matchesHustAcademicUnit(m.academicUnit, academicUnitFilter) &&
      `${m.name} ${m.studentId}`
        .toLocaleLowerCase("vi")
        .includes(query),
    );
    return (
      <>
        <section className="panel activity-panel page-header-panel" aria-labelledby="members-heading">
          <div className="activity-panel-title">
            <div>
              <span className="eyebrow">MỖI NGƯỜI LÀ MỘT PHẦN CỦA TẬP THỂ</span>
              <h1 id="members-heading">Những người cùng nhịp</h1>
              <p className="activity-action-hint">
                {liveMembers.length} thành viên đang hoạt động · {isAdmin ? "Quản lý hồ sơ và lịch rảnh tại đây" : "Tra cứu hồ sơ và lịch rảnh của toàn Đội"}
              </p>
              {isAdmin && !club.demo && club.officialSince ? (
                <Badge status="attending">
                  Danh sách chính thức ·{" "}
                  {
                    Object.keys(activeDataset?.memberLinks ?? {})
                      .length
                  }{" "}
                  người từ file lịch rảnh
                </Badge>
              ) : null}
            </div>
            {isAdmin && memberSection === "profiles" ? <div className="heading-actions">
              <Button variant="secondary" onClick={importMembersDialog}>
                <Upload size={16} /> Nhập danh sách Excel
              </Button>
              <Button onClick={() => editMember()}>
                <Plus size={16} /> Thêm thành viên
              </Button>
            </div> : null}
          </div>
        </section>
        <div className="member-section-tools">
          <nav className="member-section-nav" aria-label="Các mục thành viên">
            {([["profiles", "Hồ sơ"], ["availability", "Lịch rảnh"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={`btn ${memberSection === id ? "primary" : "secondary"}`}
                aria-pressed={memberSection === id} onClick={() => setMemberSection(id)}>{label}</button>
            ))}
          </nav>
          {(!isAdmin || memberSection === "profiles") && <div className="member-filters">
            {committeeSelect()}
            <label className="member-filter">
              Lọc theo trường/khoa
              <select className="week-select" value={academicUnitFilter} onChange={e => setAcademicUnitFilter(e.target.value as HustAcademicUnitFilter)}>
                <option value="all">Tất cả trường/khoa</option>
                {hustAcademicUnitOptions}
                <option value="unassigned">Chưa xác định</option>
              </select>
            </label>
          </div>}
        </div>
        {isAdmin && memberSection === "availability" ? <>
          <p className="notice neutral">Sửa lịch rảnh của từng người trong <button className="text-button" onClick={()=>setMemberSection("profiles")}>Hồ sơ → Chỉnh sửa</button></p>
          {memberAvailability()}
        </> : <section className="panel">
          <div className="members-toolbar">
            <span>{result.length} thành viên</span>
            <label className="table-search">
              <Search size={16} />
              <input
                aria-label="Tìm thành viên"
                placeholder="Tìm tên hoặc MSSV…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>THÀNH VIÊN</th>
                  <th>MSSV</th>
                  <th>BAN</th>
                  {scheduleOnly ? <><th>RẢNH BUỔI SÁNG</th><th>RẢNH BUỔI CHIỀU</th></> : <>
                  <th>VAI TRÒ</th>
                  <th>LỊCH RẢNH</th>
                  <th>TRẠNG THÁI</th>
                  </>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {result.map((m, i) => (
                  <tr key={m.id}>
                    <td>
                      <div className="person-cell">
                        <Avatar memberId={m.id} name={m.name} photoId={m.avatarId} index={i} />
                        <span>
                          <MemberName as="strong" memberId={m.id} />
                          <small className="member-academic-unit">{isHustAcademicUnit(m.academicUnit)
                            ? hustAcademicUnitLabels[m.academicUnit] : "Chưa xác định trường/khoa"}</small>
                        </span>
                      </div>
                    </td>
                    <td className="mono muted">
                      {m.studentId || "Chờ bổ sung MSSV"}
                    </td>
                    <td className="member-committee-cell">{memberCommitteeNames(m)}</td>
                    {scheduleOnly ? <>
                      <td className="member-committee-cell">{availableDays(m.availability, "am")}</td>
                      <td className="member-committee-cell">{availableDays(m.availability, "pm")}</td>
                    </> : <>
                    <td>
                      {m.role === "admin" ? (
                        <span className="role-tag">
                          <ShieldCheck size={13} /> {memberRoleLabel(m)}
                        </span>
                      ) : (
                        memberRoleLabel(m)
                      )}
                    </td>
                    <td>
                      {profileAvailability(club, m).length} buổi đã chọn
                    </td>
                    <td>
                      <Badge status={m.active ? "attending" : "neutral"}>
                        {m.active ? "Hoạt động" : "Tạm nghỉ"}
                      </Badge>
                    </td>
                    </>}
                    <td>
                      {isAdmin ? <>
                      <button
                        className="text-button"
                        onClick={() => editMember(m)}
                      >
                        Chỉnh sửa <ChevronRight size={14} />
                      </button>
                      <button
                        className="text-button member-password-action"
                        onClick={() => passwordDialog(m)}
                        title={
                          m.needsStudentId
                            ? "Cấp tên đăng nhập và mật khẩu để thành viên tự bổ sung MSSV"
                            : undefined
                        }
                      >
                        Mật khẩu
                      </button>
                      {canDeleteMember(club, me!, m) && (
                        <Button variant="danger" aria-label={`Xóa thành viên ${m.name}`} disabled={busy} onClick={() => confirmMemberDeletion(m)}>
                          <Trash2 size={15} /> Xóa
                        </Button>
                      )}
                      </> : <button className="text-button" onClick={() => openProfile(m.id, scheduleOnly)}>
                        {scheduleOnly ? "Xem lịch rảnh" : "Xem hồ sơ"} <ChevronRight size={14} />
                      </button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!result.length && club.members.length > 0 ? (
            <Empty title="Không có thành viên phù hợp" icon={Users}>
              Đổi bộ lọc hoặc từ khóa tìm kiếm
            </Empty>
          ) : !result.length ? (
            <Empty
              title="Danh sách đang chờ những cái tên đầu tiên"
              icon={Users}
              action={isAdmin &&
                <Button onClick={() => editMember()}>
                  <Plus size={16} /> Thêm thành viên
                </Button>
              }
            >
              {isAdmin && "Thêm thủ công hoặc nhập danh sách từ Excel"}
            </Empty>
          ) : null}
        </section>}
      </>
    );
  }

  function reports() {
    const participants = reportMembers(club, month, currentDay);
    const participantIds = new Set(participants.map(m => m.id));
    const total = participants.map((m) => ({
      memberId: m.id,
      name: m.name,
      committeeNames: memberCommitteeNames(m),
      studentId: m.studentId,
      avatarId: m.avatarId,
      ...scoreFor(club, m.id, month, undefined, sharingIndex),
    }));
    const rule = rulesFor(club, month);
    const waiting = club.schedules
      .filter((s) => s.month === month)
      .flatMap((s) => s.shifts.filter((t) => isDutyReportShift(s, t)).flatMap((t) => t.assignments))
      .filter((a) => participantIds.has(a.memberId) && a.result === "unverified").length;
    const reportSupport = (
      <div className="monthly-score-support">
        <div className="stats-grid">
          <Stat
            title="Điểm tham gia trực"
            value={formatBoardScore(total.reduce((sum, row) => sum + row.attendancePoints.completed, 0))}
            description="Đã được BĐH xác minh"
            icon={CalendarCheck2}
          />
          <Stat
            title="Điểm tham gia họp"
            value={formatBoardScore(total.reduce((sum, row) => sum + row.attendancePoints.passed, 0))}
            description="Theo kết quả tham gia họp"
            icon={ClipboardCheck}
            color="amber"
          />
          <Stat
            title="Trực chưa xác minh"
            value={waiting}
            description="Chưa tính A/B; đi muộn do BĐH tích được tính riêng"
            icon={Clock3}
            color="rose"
          />
        </div>
        <div className="formula-bar">
          <span>
            <Sparkles size={18} /> Công thức điểm tháng
          </span>
          <strong>
            <i>A</i> × tham gia trực − <i>B</i> × vắng trực − <i>C</i> × vắng họp −{" "}
            điểm đi muộn + điểm tham gia họp + điểm sáng kiến + điểm hỗ trợ đồng đẳng + điểm sự kiện + điểm theo ban + điểm chuyên cần + điểm riêng − điểm trừ
            {total.some(row => row.monthlyAdjustment !== undefined) && " + điểm đối chiếu tháng"}
          </strong>
          <span>
            A = {formatScore(rule.A)} · B = {formatScore(rule.B)} · C = {formatScore(rule.C)} · D = {formatScore(rule.D ?? 0)} · E = {formatScore(rule.E)}
          </span>
          <span>Điểm chuyên cần = {attendanceScoreFormula.toLocaleLowerCase("vi")}. {attendanceScoreRange}.</span>
          <span>{attendanceCreditPolicy}</span>
          <span>{attendanceCreditSpendPolicy}</span>
          <span>{attendanceAssignmentPolicy}</span>
          <span>{bulletinScorePolicy}</span>
          {month >= executivePenaltyStartDate.slice(0, 7) &&
            <span>Hệ số trừ điểm ban Điều hành tháng này ×{formatScore(rule.executivePenaltyMultiplier)}</span>}
          <button className="text-button" onClick={() => go("settings")}>
            Điều chỉnh <Settings2 size={14} />
          </button>
        </div>
      </div>
    );
    return (
      <>
        <Scoreboard title={monthLabel(month)} reportMonth={month} rows={total} adminReport
          pageActions={<>
            {monthSelect}
            {canChangeMonthlyScore(month, currentDay) && <MonthlyPointBatch key={`batch-${month}`} club={club} month={month} roster={participants} busy={busy}
              onSave={async (batch, onError) => {
                const saved = await act("saveMonthlyPointsBatch", batch, `Đã lưu điểm cho ${batch.rows.length} thành viên`, false, onError);
                if (!saved) void load();
                return saved;
              }} />}
            {canChangeMonthlyScore(month, currentDay) && <MonthlyScoreImport key={month} month={month} rows={total} busy={busy}
              onApply={(rows, onError) => act("reconcileMonthlyScores", { month, rows }, "Đã đối chiếu điểm tháng", false, onError)} />}
            <Button disabled={busy} onClick={() => exportReport()}>
              <ArrowDownToLine size={16} aria-hidden="true" /> Xuất Excel điểm tháng
            </Button>
          </>}
          criteria={visibleScoreCriteriaForRange(club, month + "-01", monthDays(month).at(-1) ?? month + "-01")}
          rated={activeRatedActivities(club)}
          scope={scoreScope} onScopeChange={setScoreScope} {...scoreColumnSettings("monthly")} />
        {reportSupport}
      </>
    );
  }

  function addScoreCriterion() {
    const id = uid();
    setModal({
      title: "Thêm tiêu chí",
      description: "Tiêu chí áp dụng từ hôm nay theo giờ Việt Nam. BĐH nhập số lượt trong Điểm tháng → Cộng điểm → Theo tiêu chí",
      content: <form onSubmit={event => {
        const fields = getForm(event);
        const pointsPerOccurrence = parseScoreInput(fields.pointsPerOccurrence);
        if (!(pointsPerOccurrence >= 0 && pointsPerOccurrence <= 100000)) {
          notify("Nhập điểm mỗi lượt từ 0 đến 100000, ví dụ 0.25", true);
          return;
        }
        void act("addScoreCriterion", { id, name: fields.name, pointsPerOccurrence }, "Đã thêm tiêu chí");
      }}>
        <Field label="Tên tiêu chí"><input name="name" required maxLength={scoreCriterionNameLimit} /></Field>
        <Field label="Điểm mỗi lượt"><ScoreInput name="pointsPerOccurrence" placeholder="0.25" required /></Field>
        <FormFooter label="Thêm tiêu chí" busy={busy} onCancel={closeModal} />
      </form>,
    });
  }

  function confirmScoreCriterionRemoval(criterion: Pick<ScoreCriterion, "id" | "name">, builtIn = false) {
    setModal({
      title: "Xóa tiêu chí",
      description: `Xóa “${criterion.name}” khỏi nhập điểm, bảng điểm và Excel. Điểm của các tuần còn trong hạn sẽ bị bỏ. Điểm đã khóa vẫn được tính vào tổng`,
      content: <div className="form-footer">
        <Button variant="secondary" onClick={closeModal}>Quay lại</Button>
        <Button variant="danger" disabled={busy} onClick={() => void act(
          "retireScoreCriterion", { id: criterion.id, builtIn }, "Đã xóa tiêu chí",
        )}>Xóa tiêu chí</Button>
      </div>,
    });
  }

  function scoreRules() {
    const rule = rulesFor(club, month);
    const meetingPolicy = month >= meetingSlipPolicyStartMonth;
    const criteria = visibleScoreCriteriaForRange(club, month + "-01", monthDays(month).at(-1)!);
    const rates = [...scoreRateFields, ...meetingRateFields.filter(([key]) => meetingPolicy || (key !== "F" && key !== "monthlyMeetingBonus"))].map(([key, label]) => ({
      id: key,
      label,
      value: `${formatScore(rule[key] ?? (key === "F" ? rule.E : 0))} điểm`,
    }));
    return (
      <>
        <div className="page-heading"><h1>Cài đặt Đội</h1></div>
        <section className="panel public-score-rules" aria-label="Hệ số điểm">
          <PanelHead title="Hệ số điểm" action={monthSelect} />
          <table aria-label={`Hệ số điểm · ${monthLabel(month)}`}>
            <thead><tr><th scope="col">Hạng mục</th><th scope="col">Mức áp dụng</th></tr></thead>
            <tbody>
              {rates.map(({ id, label, value }) => (
                <tr key={id}><th scope="row">{label}</th><td>{value}</td></tr>
              ))}
              {meetingPolicy && <tr><th scope="row">Vắng có phép</th><td>0 điểm</td></tr>}
              {month >= executivePenaltyStartDate.slice(0, 7) && (
                <tr>
                  <th scope="row">Hệ số trừ điểm ban Điều hành</th>
                  <td>×{formatScore(rule.executivePenaltyMultiplier)}</td>
                </tr>
              )}
              {activeRatedActivities(club).map(kind => (
                <tr key={kind}><th scope="row">{activityLabels[kind]}</th><td>{formatScore(rule.activities?.[kind] ?? 0)} điểm/lượt</td></tr>
              ))}
              {criteria.map(criterion => (
                <tr key={criterion.id}>
                  <th scope="row">
                    {criterion.name}
                    {criterion.startsOn.startsWith(month) && <small>Từ {dateLabel(criterion.startsOn, true)}</small>}
                  </th>
                  <td>{formatScore(criterion.pointsPerOccurrence)} điểm/lượt</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="formula-bar">
            <strong>Điểm chuyên cần</strong>
            <span>{attendanceScoreFormula}. {attendanceScoreRange}.</span>
            <span>{attendanceCreditPolicy}</span>
            <span>{attendanceCreditSpendPolicy}</span>
            <span>{attendanceAssignmentPolicy}</span>
            <span>{bulletinScorePolicy}</span>
          </div>
        </section>
      </>
    );
  }

  function settings() {
    const ruleMonth = month;
    const historicalRule = ruleMonth < currentMonth;
    const meetingPolicy = ruleMonth >= meetingSlipPolicyStartMonth;
    const meetingFields = meetingRateFields.filter(([key]) => meetingPolicy || (key !== "F" && key !== "monthlyMeetingBonus"));
    const rule = rulesFor(club, ruleMonth);
    const criteria = activeScoreCriteria(club);
    const rated = activeRatedActivities(club);
    return (
      <>
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              THIẾT LẬP CHO MỘT NHỊP VẬN HÀNH TỐT HƠN
            </span>
            <h1>
              Cài đặt Đội
            </h1>
            <p>
              Điều chỉnh lịch trực và hệ số điểm phù hợp với quy định của Đội
            </p>
          </div>
        </div>
        <div className="settings-layout">
          <TeamSidebarSettings key={navigationOrder.join(":")} order={navigationOrder} busy={busy}
            onSave={order => act("setTeamSidebarOrder", { order }, "Đã lưu thứ tự các tab", false)} />
          <AcademicWeekSettings club={club} busy={busy}
            onSave={(date, weekNumber) => act("setAcademicWeekAnchor", { date, weekNumber }, "Đã lưu mốc tuần học", false)} />
          <section className="panel settings-card">
            <PanelHead title="Thông tin & ngày trực" />
            <form
              onSubmit={(e) => {
                const f = getForm(e);
                const days = [
                  ...e.currentTarget.querySelectorAll<HTMLInputElement>(
                    'input[name="day"]:checked',
                  ),
                ].map((i) => Number(i.value));
                act(
                  "settings",
                  { name: f.name, days },
                  "Đã lưu cấu hình",
                  false,
                );
              }}
            >
              <Field label="Tên Đội">
                <input
                  name="name"
                  defaultValue={club.name}
                  required
                  maxLength={80}
                />
              </Field>
              <span className="field-label">Ngày có kíp trực trong tuần</span>
              <div className="day-options">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <label key={d}>
                    <input
                      type="checkbox"
                      name="day"
                      value={d}
                      defaultChecked={club.days.includes(d)}
                    />
                    {d === 0 ? "CN" : `T${d + 1}`}
                  </label>
                ))}
              </div>
              <p className="hint">
                Lịch tự đăng ký có 4 kíp mỗi ngày, mặc định 1 người mỗi kíp. Chỉnh số người từng kíp trong Giờ trực.
                Ngày trực mới áp dụng cho lần xếp lịch nháp tiếp theo.
              </p>
              <Button type="submit" disabled={busy}>
                <Check size={16} /> Lưu cấu hình
              </Button>
            </form>
          </section>
          <section className="panel settings-card">
            <PanelHead
              title="Hệ số điểm"
              description="Mức điểm cho kết quả trực, hỗ trợ và họp"
            />
            <form
              onSubmit={(e) => {
                const f = getForm(e);
                if (historicalRule) return;
                const coefficients = Object.fromEntries([...scoreRateFields, ...meetingFields]
                  .map(([key]) => [key, parseScoreInput(f[key])]));
                const activities = Object.fromEntries(rated.map(k => [k, parseScoreInput(f["activity-" + k])]));
                const executivePenaltyMultiplier = parseScoreInput(f.executivePenaltyMultiplier);
                if (![...Object.values(coefficients), ...Object.values(activities), executivePenaltyMultiplier].every(value => value >= 0 && value <= 100000)) {
                  notify("Nhập hệ số điểm từ 0 đến 100000, ví dụ 0.25", true);
                  return;
                }
                act(
                  "settings",
                  { rule: { month: ruleMonth, ...coefficients, activities, executivePenaltyMultiplier } },
                  "Đã lưu hệ số điểm",
                  false,
                );
              }}
            >
              <Field label="Tháng áp dụng" hint={historicalRule ? "Đang xem hệ số của tháng đã qua" : undefined}>
                <input
                  type="month"
                  value={ruleMonth}
                  onChange={event => {
                    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.currentTarget.value)) setMonth(event.currentTarget.value);
                  }}
                  required
                />
              </Field>
              <fieldset className="score-rule-editor" key={JSON.stringify([ruleMonth, rule, rated])} disabled={busy || historicalRule}>
                <div className="rule-fields">
                  {scoreRateFields.map(([key, label]) => (
                    <Field key={key} label={`${key} · ${label}`}>
                      <ScoreInput name={key} defaultValue={rule[key] ?? 0} required readOnly={key === "B" && usesFixedAttendancePenalties(ruleMonth)} />
                    </Field>
                  ))}
                </div>
                <h3>Họp</h3>
                <div className="rule-fields">
                  {meetingFields.map(([key, label]) => (
                    <Field key={key} label={label} hint={key === "monthlyMeetingBonus" ? "Tính một lần khi hết tháng và đã xác nhận đủ các buổi họp." : undefined}>
                      <ScoreInput name={key} defaultValue={rule[key] ?? (key === "F" ? rule.E : 0)} required />
                    </Field>
                  ))}
                </div>
                {meetingPolicy && <p className="hint">Với lịch họp áp dụng quy định mới, đạt phiếu mới ghi nhận có mặt hoặc vắng có phép. Vắng có phép tính 0 điểm.</p>}
                <Field label="Hệ số trừ điểm ban Điều hành" hint={usesFixedAttendancePenalties(ruleMonth)
                  ? "Áp dụng khi đi trực hoặc hỗ trợ muộn, vắng họp không phép, vắng sự kiện và các khoản trừ vi phạm."
                  : "Áp dụng khi thành viên ban Điều hành vắng trực, vắng họp, đi muộn hoặc bị trừ điểm do vi phạm."}>
                  <ScoreInput name="executivePenaltyMultiplier" defaultValue={rule.executivePenaltyMultiplier} required />
                </Field>
                <h3>Điểm theo lượt</h3>
                {rated.length > 0 && <>
                  <div className="form-grid">
                    {rated.map(kind => <div className="score-rated-rule" key={kind}>
                      <Field label={activityLabels[kind]}>
                        <ScoreInput name={`activity-${kind}`} defaultValue={rule.activities?.[kind] ?? 0} required />
                      </Field>
                      <Button variant="secondary" disabled={busy || historicalRule} aria-label={`Xóa tiêu chí ${activityLabels[kind]}`}
                        onClick={() => confirmScoreCriterionRemoval({ id: kind, name: activityLabels[kind] }, true)}>
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>)}
                  </div>
                  <p className="hint">Điểm theo lượt bằng số lượt nhân với mức điểm tương ứng</p>
                </>}
                <Button type="submit" disabled={busy || historicalRule}>
                  <Check size={16} /> Lưu hệ số
                </Button>
              </fieldset>
            </form>
            <section className="score-criteria-settings" aria-label="Tiêu chí bổ sung">
              <Button variant="secondary" disabled={busy} onClick={addScoreCriterion}>
                <Plus size={16} aria-hidden="true" /> Thêm tiêu chí
              </Button>
              {criteria.length > 0 && <ul className="score-criteria-list">
                {criteria.map(criterion => <li key={criterion.id}>
                  <div>
                    <strong>{criterion.name}</strong>
                    <small>{formatScore(criterion.pointsPerOccurrence)} điểm/lượt · Từ {dateLabel(criterion.startsOn, true)}</small>
                  </div>
                  <Button variant="secondary" disabled={busy} aria-label={`Xóa tiêu chí ${criterion.name}`}
                    onClick={() => confirmScoreCriterionRemoval(criterion)}><Trash2 size={16} aria-hidden="true" /> Xóa</Button>
                </li>)}
              </ul>}
            </section>
          </section>
          <section className="panel settings-card">
            <PanelHead title="Dữ liệu & lịch sử" />
            <div className="settings-actions">
              <Button variant="secondary" aria-haspopup="dialog" onClick={() => setActivityHistoryOpen(true)}>
                <Clock3 size={16} aria-hidden="true" /> Xem lịch sử thao tác
              </Button>
              <Button
                variant="secondary"
                onClick={importMembersDialog}
              >
                <Users size={16} /> Nhập thành viên
              </Button>
              {club.demo ? (
                <Button
                  variant="danger"
                  onClick={() =>
                    setModal({
                      title: "Bắt đầu dữ liệu thật",
                      description:
                        "Xóa các thành viên, lịch trực và hoạt động mẫu, giữ lại tài khoản của bạn",
                      content: (
                        <form
                          onSubmit={(e) =>
                            act(
                              "resetDemo",
                              getForm(e),
                              "Đã chuyển sang dữ liệu thật",
                            )
                          }
                        >
                          <Field label="Nhập BAT DAU để xác nhận">
                            <input
                              name="confirm"
                              required
                              pattern="BAT DAU"
                              placeholder="BAT DAU"
                            />
                          </Field>
                          <FormFooter
                            label="Bắt đầu dữ liệu thật"
                            onCancel={closeModal}
                          />
                        </form>
                      ),
                    })
                  }
                >
                  Xóa dữ liệu mẫu
                </Button>
              ) : club.members.length === 1 && !club.schedules.length ? (
                <Button
                  variant="secondary"
                  onClick={() => act("demo", {}, "Đã nạp dữ liệu mẫu", false)}
                >
                  <Sparkles size={16} /> Nạp dữ liệu mẫu
                </Button>
              ) : null}
            </div>
            <ActivityHistoryList entries={club.logs.slice(0, 10)} />
            {activityHistoryOpen && <ActivityHistory entries={club.logs} onClose={() => setActivityHistoryOpen(false)} />}
          </section>
        </div>
      </>
    );
  }

  function meetingRegistration(insidePersonal = false) {
    const Heading = insidePersonal ? "h2" : "h1";
    const meeting = (!insidePersonal && club.weeks.find(item => item.id === meetingFocusWeek)) || currentWeek;
    const registration = meeting.entries.find(entry => entry.memberId === me!.id);
    const ownEntry = registration && meetingResultEntry(meeting, registration);
    const isCurrent = meeting.id === currentWeek.id;
    const { closed, cancelled } = meeting;
    const recorded = closed || ownEntry?.attendanceVerified;
    const canRegister = isCurrent && !cancelled && !recorded && !!ownEntry;
    const needsAttendanceSlip = !cancelled && !!registration && requiresMeetingSlip(meeting.meetingDate) && meetingNeedsSlip(meeting, registration);
    const attendanceSlip = needsAttendanceSlip && view?.forms?.find(form => form.attendance?.week === meeting.id && !form.closed && !form.scheduled);
    return <section className="panel activity-panel meeting-action-panel" id="personal-registration">
      <div className="activity-panel-title">
        <Heading>{insidePersonal ? "Đăng ký họp" : "Lịch họp"}</Heading>
        <Badge status={cancelled || closed ? "neutral" : "attending"}>
          {cancelled ? "Không tổ chức họp" : closed ? "Đã chốt" : isCurrent ? "Đang mở đăng ký" : "Tuần đã chọn"}
        </Badge>
      </div>
      {!isCurrent && <div className="meeting-own-status">
        <span>Tuần {dateLabel(meeting.id, true)}</span>
        <Button variant="secondary" onClick={() => setMeetingFocusWeek(undefined)}>Về tuần này</Button>
      </div>}
      {!cancelled && meetingActivityFacts(meeting)}
      {!cancelled && ownEntry && (
        <div className="meeting-own-status">
          {isMeetingPresent(meeting, ownEntry) ? <Badge status="attending">Có mặt</Badge>
            : recorded && ownEntry.absent ? <Badge status="absent">{ownEntry.excused ? "Vắng có phép" : "Vắng không phép"}</Badge>
            : <Badge status={ownEntry.status} />}
          {ownEntry.reason && <span>{ownEntry !== registration ? ownEntry.reason : `Lý do xin vắng đã gửi: ${ownEntry.reason}`}</span>}
        </div>
      )}
      {needsAttendanceSlip && <div className="meeting-own-status">
        <span>Cần đạt phiếu điểm danh để ghi nhận có mặt hoặc vắng có phép.</span>
        {attendanceSlip && <Button variant="secondary" onClick={() => {
          go("assignments");
          setFocusedWork({ area: "form", id: attendanceSlip.id });
        }}>Mở phiếu điểm danh</Button>}
      </div>}
      {canRegister ? <div className="activity-primary-actions meeting-primary-actions">
        {ownEntry.status === "absent" ? <>
          <Button disabled={busy} onClick={() => registerDialog("pending")}>
            <MessageSquare size={16} aria-hidden="true" /> Xin chuyển sang tham gia
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => registerDialog("absent")}>Sửa lý do vắng</Button>
        </> : ownEntry.status === "pending" ? <>
          <span className="activity-action-hint">Yêu cầu đang chờ BĐH duyệt</span>
          <Button variant="secondary" disabled={busy}
            onClick={() => act("register", { status: "withdraw" }, "Đã rút yêu cầu", false)}>Rút yêu cầu</Button>
        </> : <>
          {ownEntry.status !== "attending" && <Button disabled={busy}
            onClick={() => act("register", { status: "attending" }, "Đã đăng ký tham gia", false)}>
            Tôi tham gia
          </Button>}
          <Button variant="secondary" disabled={busy} onClick={() => registerDialog("absent")}>
            Tôi xin vắng
          </Button>
        </>}
      </div> : isCurrent && !cancelled && <p className="activity-action-hint">
        {ownEntry ? "Kết quả đã được ghi nhận, liên hệ BĐH nếu cần điều chỉnh" : "Liên hệ BĐH nếu cần bổ sung vào danh sách họp tuần này"}
      </p>}
      {ownEntry?.decision && <p className="activity-action-hint">Kết quả xử lý: {ownEntry.decision}</p>}
    </section>;
  }

  function meetingManagement() {
    const editingAfterClose = week.reopenedForCorrection || week.autoClosePaused;
    const closesAt = !week.closed && !editingAfterClose ? vietnamInputTime(meetingAutoCloseAt(week)) : "";
    return <>
      <section className="panel activity-panel meeting-action-panel">
        <div className="activity-panel-title">
          <h1>Lịch họp</h1>
          {weekSelect(week.id, id => { setSelectedWeek(id); setPage(0); })}
        </div>
        {meetingActivityFacts(week)}
        <div className="meeting-own-status">
          <Badge status={week.cancelled || week.closed ? "neutral" : "attending"}>
            {week.cancelled ? "Không tổ chức họp" : week.autoClosedAt ? "Đã tự chốt" : week.closed ? "Đã chốt" : "Đang mở đăng ký"}
          </Badge>
          {!week.cancelled && <span>{count("attending")} thành viên đã đăng ký</span>}
          {closesAt && <span>Tự chốt lúc {closesAt.slice(11)}{closesAt.slice(0, 10) === week.meetingDate ? "" :
            ` ngày ${dateLabel(closesAt.slice(0, 10), true)}`}</span>}
        </div>
        <p className="activity-action-hint">
          {canEditMeetingResult
            ? `BĐH có thể chỉnh kết quả họp đến hết ${dateLabel(scoreChangeThrough(meetingResultThrough), true)} theo giờ Việt Nam`
            : "Đã hết hạn chỉnh kết quả họp của tuần này"}
        </p>
        <div className="activity-primary-actions">
          {(!week.closed || !week.meetingDate) && <Button disabled={busy || !canEditMeetingResult}
            variant={week.meetingDate ? "secondary" : "primary"} onClick={editMeeting}>
            <CalendarDays size={16} aria-hidden="true" /> {week.closed ? "Bổ sung ngày họp" : "Đặt lịch"}
          </Button>}
          {week.closed ? (
            <Button disabled={busy || !canEditMeetingResult} variant="secondary" onClick={reopenWeekDialog}>
              <RefreshCw size={16} aria-hidden="true" /> Hủy chốt cuộc họp
            </Button>
          ) : (
            <Button disabled={busy || !canEditMeetingResult} variant={week.meetingDate ? "primary" : "secondary"} onClick={closeWeekDialog}>
              <CheckCheck size={16} aria-hidden="true" /> Chốt cuộc họp
            </Button>
          )}
          {pending.length > 0 && <Button variant="secondary" onClick={() => {
            const requests = document.getElementById("meeting-requests");
            requests?.focus({ preventScroll: true });
            requests?.scrollIntoView({ block: "start" });
          }}>Yêu cầu chờ duyệt <span className="activity-count">{pending.length}</span></Button>}
        </div>
        {editingAfterClose && !week.closed && <p className="activity-action-hint">
          Tuần đã mở lại để chỉnh sửa, BĐH cần chốt lại khi hoàn tất
        </p>}
      </section>
      {pending.length > 0 && requestsPanel(true)}
      {meetingTable()}
    </>;
  }

  function personal() {
    const heading = (<>
      <section className="panel activity-panel page-header-panel" aria-labelledby="personal-heading">
        <div className="activity-panel-title">
          <div className="personal-identity">
            <Avatar memberId={me!.id} name={me!.name} photoId={me!.avatarId} size="large" />
            <div>
              <MemberName className="eyebrow" memberId={me!.id} />
              <h1 id="personal-heading">Góc của tôi</h1>
              <p className="activity-action-hint">
                {isAdmin ? "Quản lý hồ sơ và ảnh đại diện của bạn" : "Đăng ký họp và xem những đóng góp của bạn tại đây"}
              </p>
            </div>
          </div>
          <div className="heading-actions">
            <Badge status="neutral">MSSV {me!.studentId}</Badge>
            {!isAdmin && <Button variant="secondary" onClick={() => { setScoreScope("team"); go("reports"); }}>Xem điểm toàn Đội</Button>}
          </div>
        </div>
      </section>
      <section className="panel personal-account">
        <PanelHead title="Tài khoản" action={
          <div className="heading-actions">
            <Button variant="secondary" onClick={ownProfileDialog}>
              <UserRound size={16} aria-hidden="true" /> Hồ sơ của tôi
            </Button>
            <Button variant="secondary" onClick={() => setAvatarEditing(true)}>
              <ImagePlus size={16} aria-hidden="true" /> Đổi ảnh đại diện
            </Button>
            <Button variant="secondary" onClick={() => passwordDialog()}>
              <ShieldCheck size={16} aria-hidden="true" /> Đổi mật khẩu
            </Button>
          </div>
        } />
      </section>
    </>);
    if (isAdmin) return heading;
    const mine = view?.personalMonthlyScores?.[month] ?? scoreFor(club, me!.id, month);
    const shifts = club.schedules
      .filter((s) => s.published)
      .flatMap((s) => s.shifts.filter((t) => isShiftPublished(s, t)))
      .filter(
        (t) =>
          t.date >= weekId() && t.assignments.some((a) => a.memberId === me!.id),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    return (
      <>
        {heading}
        {meetingRegistration(true)}
        <div className="personal-bottom">
          <section className="panel">
            <PanelHead
              title="Kíp trực của tôi"
              action={
                <LinkButton onClick={() => go("duties")}>
                  Xem lịch chung
                </LinkButton>
              }
            />
            {shifts.slice(0, 5).map((shift) => (
              <div className="upcoming-row" key={shift.id}>
                <div className="date-tile">
                  <span>THÁNG {Number(shift.date.slice(5, 7))}</span>
                  <strong>{shift.date.slice(8)}</strong>
                </div>
                <div>
                  <strong>
                    {dutyShiftLabel(shift)}
                  </strong>
                  <span className="duty-shift-location">{dutyLocationLabel(shift, club)}</span>
                  <span>
                    Cùng{" "}
                    <MemberNames memberIds={shift.assignments.filter(a => a.memberId !== me!.id).map(a => a.memberId)}
                      fallback="thành viên sẽ bổ sung" />
                  </span>
                </div>
                <Badge status="neutral">
                  {dutyNames[shift.assignments.find((a) => a.memberId === me!.id)!.result]}
                </Badge>
                {evidenceSubmissionOpen(shift) && shift.assignments.some(a => a.memberId === me!.id && a.result !== "cancelled") ? (
                  <DutyEvidenceAction
                    target={{ month: shift.date.slice(0, 7), shiftId: shift.id, memberId: me!.id }}
                    canSend
                    isAdmin={false}
                  />
                ) : null}
              </div>
            ))}
            {!shifts.length ? (
              <Empty title="Bạn chưa có kíp trực từ tuần này" icon={CalendarDays}>
                Theo dõi tại đây sau khi BĐH công bố lịch
              </Empty>
            ) : null}
          </section>
          <section className="panel personal-score">
            <PanelHead title="Đóng góp tháng này" action={monthSelect} />
            <div className="my-score">
              <span>TỔNG ĐIỂM THÁNG</span>
              <strong>{formatSignedBoardScore(mine.points)}</strong>
              <p>
                Tham gia trực {formatSignedBoardScore(mine.attendancePoints.completed)} điểm · Tham gia họp {formatSignedBoardScore(mine.attendancePoints.passed)} điểm
              </p>
              <p>
                Vắng trực không phép {formatSignedBoardScore(mine.attendancePoints.dutyMissed)} điểm ·{" "}
                Vắng họp không phép {formatSignedBoardScore(mine.attendancePoints.meetingMissed)} điểm
              </p>
              <p>
                Đi muộn {formatSignedBoardScore(mine.attendancePoints.lateCount)} điểm
              </p>
              <LinkButton onClick={() => go("requests")}>Đăng ký sự kiện</LinkButton>
            </div>
            <p className="hint">
              Điểm trực tính theo kết quả xác minh. Điểm họp tính theo kết quả chốt. Đi muộn tính theo lịch đã công bố.
            </p>
          </section>
        </div>
        <section className="panel">
          <PanelHead title="Lịch sử đăng ký" />
          <div className="history-list">
            {[...club.weeks].reverse().map((w) => {
              const entry = w.entries.find((e) => e.memberId === me!.id);
              const e = entry && meetingResultEntry(w, entry);
              return e ? (
                <div key={w.id}>
                  <CalendarCheck2 size={20} />
                  <div>
                    <strong>
                      Tuần {dateLabel(w.id)} – {dateLabel(addDays(w.id, 6))}
                    </strong>
                    <span>
                      {w.meetingDate
                        ? `Họp ngày ${dateLabel(w.meetingDate)}`
                        : "Chưa đặt ngày họp"}
                      {w.closed ? " · Đã chốt" : ""}
                    </span>
                  </div>
                  {w.cancelled ? (
                    <Badge status="neutral">Không tổ chức họp</Badge>
                  ) : isMeetingPresent(w, e) ? (
                    <Badge status="attending">Có mặt</Badge>
                  ) : (w.closed || e.attendanceVerified) && e.absent ? (
                    <Badge status="absent">{e.excused ? "Vắng có phép" : "Vắng không phép"}</Badge>
                  ) : (
                    <Badge status={e.status} />
                  )}
                </div>
              ) : null;
            })}
          </div>
        </section>
      </>
    );
  }

  return (
    <MemberIdentityContext.Provider value={memberIdentity}>
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside id="primary-sidebar" className={`sidebar ${mobileNav ? "mobile-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="sidebar-identity">
            <Brand />
            <strong className="sidebar-team-name">{club.name}</strong>
          </div>
          <button
            type="button"
            className="icon-button mobile-close"
            onClick={() => setMobileNav(false)}
            aria-label="Đóng menu"
          >
            <X size={19} />
          </button>
        </div>
        <nav aria-label="Điều hướng chính">
          {navigationOrder.map(id => {
            const { icon: Icon, sections } = sidebarGroups[id];
            const active = id === activeSidebarTab;
            const count = id === "members" ? 0 : noticeCounts[id === "personal" ? "feedback" : id];
            const pending = id === "activity" && isAdmin ? pendingTotal : 0;
            const hasBadge = count > 0 || pending > 0;
            const description = [count ? count + (id === "bulletin" ? " bài chưa xác nhận" : " thông báo chưa đọc") : "",
              pending ? pending + " đăng ký chờ xử lý" : ""].filter(Boolean).join(", ");
            return (
              <button key={id} type="button" className={active ? "active" : ""}
                aria-current={active ? "page" : undefined}
                aria-label={sidebarTabLabels[id]}
                aria-description={description || undefined}
                onClick={() => go(active ? activeTab : sections[0])}>
                <Icon size={19} aria-hidden="true" />
                <span>{sidebarTabLabels[id]}</span>
                {hasBadge && (
                  <span className="sidebar-notice-badges" aria-hidden="true">
                    {count > 0 && <span className="sidebar-notice-count" data-notice-count={id}>{count > 99 ? "99+" : count}</span>}
                    {pending > 0 && <span className="sidebar-notice-count" data-pending-count>{pending > 99 ? "99+" : pending}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <button className={activeTab === "preferences" ? "active" : ""} onClick={() => go("preferences")}>
            <Settings2 size={18} />
            <span>Cài đặt cá nhân</span>
          </button>
          <button className={activeTab === "settings" ? "active" : ""} onClick={() => go("settings")}>
            <Settings2 size={18} />
            <span>Cài đặt Đội</span>
          </button>
          <div className="sidebar-user">
            <Avatar memberId={me.id} name={me.name} photoId={me.avatarId} />
            <div>
              <MemberName as="strong" memberId={me.id} />
              <span>{accountRole}</span>
            </div>
            <button
              title="Đăng xuất"
              aria-label="Đăng xuất"
              onClick={logoutAccount}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      {mobileNav ? (
        <button
          className="mobile-scrim"
          aria-label="Đóng menu"
          onClick={() => setMobileNav(false)}
        />
      ) : null}
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Mở menu"
              aria-expanded={mobileNav}
              aria-controls="primary-sidebar"
              onClick={() => setMobileNav(true)}
            >
              <Menu size={22} />
            </button>
            <strong title={headerTitle}>{headerTitle}</strong>
          </div>
          <details className="topbar-calendar"
            onBlur={event => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
            }}
            onKeyDown={event => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}>
            <summary>
              <CalendarDays size={16} aria-hidden="true" />
              <time dateTime={currentDate}>{dateLabel(currentDate, true)}</time>
              <strong>{view.currentAcademicWeek == null ? "Tuần này" : `Tuần ${view.currentAcademicWeek}`}</strong>
              <ChevronDown size={13} className="topbar-calendar-chevron" aria-hidden="true" />
            </summary>
            <div className="topbar-calendar-detail">
              <strong>{dateLabel(currentMonday)} – {dateLabel(addDays(currentMonday, 6))}</strong>
              <span>{currentWeek.closed ? "Đã chốt đăng ký" : "Đăng ký đến hết Chủ nhật"}</span>
              <progress aria-label="Tiến độ tuần hiện tại" value={(weekday(currentDate) + 6) % 7 + 1} max={7} />
            </div>
          </details>
          <div className="topbar-right">
            <MusicPlayer obscured={Boolean(modal || profileMember) || avatarEditing} />
            {gameplayEnabled && <button type="button" className="icon-button header-games-button" aria-label="Trò chơi" title="Trò chơi"
              aria-current={inGames ? "page" : undefined} onClick={() => go("games")}>
              <Gamepad2 size={19} aria-hidden="true" />
            </button>}
            <button
              className="icon-button"
              aria-label="Cập nhật dữ liệu"
              title="Cập nhật dữ liệu"
              onClick={async () => {
                await load();
                notify("Dữ liệu đã được cập nhật");
              }}
            >
              <RefreshCw size={17} className={busy ? "spin" : ""} />
            </button>
            <WorkspaceNotifications key={me.id} state={notificationState} pending={isAdmin ? pendingTotal : 0}
              onOpenPending={() => go(pending.length ? "meetings" : "requests")}
              onOpenNotice={openWorkspaceNotification} onCompose={isAdmin ? () => setComposingNotice(true) : undefined} />
            <span className="topbar-divider" />
            <Avatar memberId={me.id} name={me.name} photoId={me.avatarId} size="small" />
            <span className="topbar-role">
              {accountRole}
              <ChevronDown size={13} />
            </span>
          </div>
        </header>
        <main id="main-content" className="main-content">
          {club.demo &&
          !(activeTab === "members" && memberSection === "availability") &&
          !(activeTab === "duties" && club.schedules.some(schedule => schedule.sourceFilename &&
            schedule.shifts.some(shift => weekId(shift.date) === dutyWeek))) &&
          activeTab !== "links" ? (
            <div className="demo-banner">
              <Sparkles size={15} />
              <span>
                Đang xem dữ liệu mẫu · Mọi thao tác đều được lưu để bạn trải
                nghiệm
              </span>
              {isAdmin ? (
                <button onClick={() => go("settings")}>
                  Bắt đầu dữ liệu thật <ArrowRight size={14} />
                </button>
              ) : null}
            </div>
          ) : isAdmin && club.members.length === 1 && !club.schedules.length ? (
            <div className="demo-banner welcome-banner">
              <Leaf size={16} />
              <span>
                Không gian đã sẵn sàng, thêm thành viên hoặc xem bản mẫu để làm
                quen
              </span>
              <button
                disabled={busy}
                onClick={() => act("demo", {}, "Đã nạp dữ liệu mẫu", false)}
              >
                Xem dữ liệu mẫu <ArrowRight size={14} />
              </button>
            </div>
          ) : null}
          {loadError ? <div className="notice amber">{loadError}</div> : null}
          {sectionOptions.length > 0 && (
            <nav className={`workspace-section-nav${activeSidebarTab === "bulletin" ? " bulletin-section-nav" : ""}`}
              aria-label={`Mục trong ${headerTitle}`}>
              {sectionOptions.map(({ id, label, pending, unread }) => (
                <button key={id} type="button" aria-current={activeTab === id ? "page" : undefined}
                  aria-description={unread ? `${unread} thông báo chưa đọc` : undefined} onClick={() => go(id)}>
                  <span>{label}</span>
                  {!!unread && <small aria-hidden="true">{unread > 99 ? "99+" : unread}</small>}
                  {isAdmin && !!pending && <small aria-hidden="true">{pending}</small>}
                </button>
              ))}
            </nav>
          )}
          {inGames ? (
            <div className="casino-lounge" data-game-view={activeTab} data-game-theme={gameTheme}>
              {activeTab !== "games" && (
                <GameTopBar activeTab={activeTab as GameNavTab} isAdmin={isAdmin} onSelect={go} />
              )}
              {activeTab === "games" ? (
                <GameLobby key={me.id} memberId={me.id} isAdmin={isAdmin} onOpen={go} />
              ) : isPartyGame(activeTab) ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở trò chơi</p>}>
                  <PartyGamePage key={me.id + activeTab} game={activeTab} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "xo" || activeTab === "wheel" ? (
                <GamesPage key={`${me.id}:${activeTab}`} tab={activeTab} memberId={me.id} focusRoomId={focusGameRoom} />
              ) : activeTab === "co-vua" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở Cờ vua</p>}>
                  <CoVua key={`${me.id}:${focusGameRoom ?? ""}`} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "noi-cap" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở Nối Cặp Rừng Nhỏ</p>}>
                  <ForestPairs key={me.id} />
                </Suspense>
              ) : activeTab === "tien-len" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở bàn Tiến Lên Miền Nam</p>}>
                  <TienLen key={me.id} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "nhip-pho" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở Phố Mèo tỷ phú</p>}>
                  <NhipPho key={me.id} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "co-ca-ngua" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở Cờ Cá Ngựa Cute</p>}>
                  <CoCaNgua key={me.id} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "mystery-box" ? (
                <Suspense fallback={<p className="games-loading" role="status">Đang mở {MYSTERY_BOX_GAME_TITLE}</p>}>
                  <MysteryBox key={me.id} memberId={me.id} focusRoomId={focusGameRoom} />
                </Suspense>
              ) : activeTab === "exchange" ? (
                <CreditExchange key={me.id} onExchanged={() => { void load(); }} onOpenLoans={() => go("creditLoans")} />
              ) : activeTab === "creditLoans" ? (
                <CreditLoans key={me.id} />
              ) : activeTab === "creditItems" ? (
                <CreditItems key={me.id} memberId={me.id} />
              ) : (
                <CreditsLeaderboard key={me.id} memberId={me.id} workspaceRevision={view.revision} onTitleChange={() => void load()} />
              )}
            </div>
          ) : activeTab === "exchange" || activeTab === "creditLoans" ? (
            activeTab === "exchange"
              ? <CreditExchange key={me.id} onExchanged={() => { void load(); }} onOpenLoans={() => go("creditLoans")} />
              : <CreditLoans key={me.id} />
          ) : activeTab === "meetings" ? (
            isAdmin ? meetingManagement() : meetingRegistration()
          ) : activeTab === "requests" ? (
            <Activities club={club} me={me} eventRoster={view.eventRoster} isAdmin={isAdmin} busy={busy} onAction={act} onEvidenceSaved={load} focusEvent={eventFocus}
              onOpenQuests={gameplayEnabled ? () => go("games") : undefined}
              onViewEvent={eventId => readMatchingNotices(notice => notice.kind === "activity" &&
                notice.target.area === "event" && notice.target.eventId === eventId)} />
          ) : activeTab === "duties" ? (
            duties()
          ) : activeTab === "assignments" ? (
            <ClubAssignments key={focusedWork ? focusedWork.area + "/" + focusedWork.id : "list"}
              assignments={view.assignments ?? []} forms={view.forms ?? []} members={club.members} weeks={club.weeks}
              selectedWeek={week.id} focus={focusedWork} isAdmin={isAdmin} busy={busy} onAction={act} onSubmitted={load}
              onNavigate={target => {
                setFocusedWork(target);
                if (target) readMatchingNotices(notice => notice.kind === "activity" && (
                  (target.area === "assignment" && notice.target.area === "assignment" && notice.target.assignmentId === target.id) ||
                  (target.area === "form" && notice.target.area === "form" && notice.target.formId === target.id)));
                window.scrollTo(0, 0);
              }} />
          ) : activeTab === "bulletin" || activeTab === "bulletinArchive" ? (
            <BulletinBoard key={activeTab === "bulletinArchive" ? "archive" : linkedBulletin ?? "feed"}
              posts={(activeTab === "bulletinArchive" ? view.bulletin?.archive : view.bulletin?.posts) ?? []}
              archived={activeTab === "bulletinArchive"} nextChangeAt={view.bulletin?.nextChangeAt}
              me={me} isAdmin={isAdmin} busy={busy} linkedPostId={activeTab === "bulletin" ? linkedBulletin : undefined} onDismissLink={dismissBulletinLink}
              onViewPost={activeTab === "bulletin"
                ? postId => readMatchingNotices(notice => notice.kind === "bulletin" && notice.postId === postId)
                : undefined}
              onOpen={load} onAction={(action, data, message) => act(action, data, message, false)} />
          ) : activeTab === "links" ? (
            <section className="bulletin-links" aria-label="Danh sách liên kết">
              <SharedLinks links={club.links ?? []} isAdmin={isAdmin} busy={busy}
                onAction={(action, data) => act(action, data, action === "deleteSharedLink" ? "Đã xóa link" : action === "moveSharedLink" ? "Đã đổi thứ tự link" : "Đã lưu link", false)} />
            </section>
          ) : activeTab === "feedback" ? (
            <FeedbackPage key={feedbackTarget?.id ?? "list"} entries={view.feedback ?? []} busy={busy}
              onSubmit={submitFeedback} onEdit={editFeedback} onRecall={recallFeedback} conversationActions={feedbackConversationActions}
              focusId={feedbackTarget?.id} focusPending={feedbackTarget !== loadedFeedbackTarget} focusError={loadError}
              onBack={() => go("feedback")} />
          ) : activeTab === "members" ? (
            members()
          ) : activeTab === "semesterScores" ? (
            isAdmin ? <SemesterScoreboard club={club} monthChoices={monthChoices} initialMonth={month} busy={busy} sharingIndex={sharingIndex}
              onSave={range => act("setSemesterScoreRange", range, "Đã công bố kỳ tổng kết", false)}
              onUnpublish={range => act("unpublishSemesterScoreRange", range, "Đã hủy công bố kỳ tổng kết", false)}
              onExport={exportReport}
              {...scoreColumnSettings("semester")} />
              : <MemberSemesterScoreboard key={view.revision} columnOrder={club.scoreColumnOrders?.semester} />
          ) : activeTab === "reports" ? (
            isAdmin ? reports() : <>
              <ScorePageHeader title="Điểm tháng" actions={monthSelect} />
              <MemberMonthlyScoreboard key={`${me.id}:${month}:${view.revision}`} month={month} memberId={me.id} avatarForMember={id => findMember(id)?.avatarId}
                criteria={visibleScoreCriteriaForRange(club, month + "-01", monthDays(month).at(-1) ?? month + "-01")}
                rated={activeRatedActivities(club)}
                scope={scoreScope} onScopeChange={setScoreScope} {...scoreColumnSettings("monthly")} />
            </>
          ) : activeTab === "preferences" ? (
            <>
              <div className="page-heading"><h1>Cài đặt cá nhân</h1></div>
              <div className="personal-preferences">
                <InterfaceThemeSettings key={me.id + savedTheme} current={savedTheme} busy={busy}
                  onSave={theme => { void act("setMyTheme", { theme }, "Đã lưu màu giao diện của bạn", false); }} />
                <FontSettings key={me.id + savedFont} current={savedFont} busy={busy}
                  onSave={font => { void act("setMyFont", { font }, "Đã lưu phông chữ của bạn", false); }} />
              </div>
            </>
          ) : activeTab === "settings" ? (
            isAdmin ? settings() : scoreRules()
          ) : (
            personal()
          )}
          <footer className="page-footer">
            <span>
              <Leaf size={13} /> nhịp · Cùng nhau giữ nhịp hoạt động
            </span>
            <span>Tuần từ thứ Hai đến Chủ nhật · Giờ Việt Nam</span>
          </footer>
        </main>
      </div>
      <GameChat key={me.id} memberId={me.id} members={club.members} currentGame={inGames ? activeTab : undefined} />
      {isAdmin && composingNotice && <DirectNoticeComposer senderId={me.id} people={club.members} busy={busy}
        onSend={(draft, onError) => act("sendDirectNotice", draft, "Đã gửi thông báo", false, onError)}
        onClose={() => setComposingNotice(false)} />}
      {modal ? (
        <Dialog
          title={modal.title}
          description={modal.description}
          wide={modal.wide}
          className={modal.className}
          focusDialog={modal.focusDialog}
          onClose={closeModal}
          busy={busy}
        >
          <DutyRecapSchedules.Provider value={club.schedules}>{modal.content}</DutyRecapSchedules.Provider>
        </Dialog>
      ) : null}
      {profile && profileMember && <MemberProfileDialog
        key={profileMember.id}
        member={isAdmin ? { ...profileMember, availability: profileAvailability(club, profileMember) } : profileMember}
        details={profileRows}
        scheduleOnly={profile.scheduleOnly}
        feedback={(view.feedback ?? []).filter(item => item.recipientIds.includes(profileMember.id))}
        busy={busy}
        onSubmitFeedback={submitFeedback}
        onEditFeedback={editFeedback}
        onRecallFeedback={recallFeedback}
        conversationActions={feedbackConversationActions}
        onClose={closeProfile}
        onEditAvatar={profileMember.id === me.id ? () => { closeProfile(); setAvatarEditing(true); } : undefined}
      />}
      {avatarEditing && (
        <AvatarEditor
          key={me.id}
          member={me}
          onClose={closeAvatar}
          onRefresh={load}
          onSaved={(updated, message) => {
            setView(current => current && current.me?.id === updated.me?.id && current.revision <= updated.revision ? updated : current);
            closeAvatar();
            notify(message);
          }}
        />
      )}
      {toast ? (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <XCircle size={19} /> : <Check size={19} />}
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Đóng thông báo">
            <X size={15} />
          </button>
        </div>
      ) : null}
      {busy ? (
        <div className="saving-indicator" role="status">
          <LoaderCircle className="spin" size={15} /> Đang lưu…
        </div>
      ) : null}
    </div>
    </MemberIdentityContext.Provider>
  );
}
