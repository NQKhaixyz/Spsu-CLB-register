import { applyActivityAction, type ActivityRates } from "./activity";
import { activeRatedActivities } from "./score-criteria";
import { clubAdministratorLabel, isDesignatedAdministrator } from "./access";
import { AuthError } from "./password";
import { dropMemberFromGames } from "./games";
import {
  addDays,
  adminMemberIds,
  canAssignDutyMember,
  canEditWeeklyScore,
  canConfirmMeetingParticipation,
  dateLabel,
  meetingConfirmation,
  closeWeek,
  reopenWeek,
  shiftCapacity,
  canReplanDutyShift,
  createClub,
  createDutyShiftSlots,
  demoClub,
  dutyLocationLimit,
  dutyWeekLocationFor,
  makeSchedule,
  fillDutyShifts,
  canEditDutyDraft,
  canWithdrawDutyShift,
  isDutyDateBlocked,
  isDutyWeekBlocked,
  isDutyReportShift,
  isShiftPublished,
  isRosterMember,
  isUpcomingShift,
  meetingNeedsSlip,
  meetingPass,
  meetingSlipPolicyApplies,
  meetingSlipPolicyStartMonth,
  requiresMeetingSlip,
  newEntry,
  monthDays,
  removeInactiveDutyAssignments,
  rosterAssignments,
  rulesFor,
  usesFixedAttendancePenalties,
  scoreFor,
  syncWeeks,
  setMemberActive,
  today,
  uid,
  weekId,
  weekday,
  type Club,
  type DutyStaffing,
  type Member,
  type Schedule,
  type Shift,
  type DutyResult,
  type AvailabilityDetail,
} from "./club";
import {
  activeAvailabilityDatasetFor,
  availabilityForDuty,
  clockMinutes,
  personKey,
  validateDetailRows,
  setProfileAvailability,
  syncProfileTicks,
  applyAvailabilityOverrides,
} from "./availability";
import { syncAvailabilityProfiles } from "./availability-profile-import";
import { sharedLinkTitle, sharedLinkUrl } from "./shared-links";
import { editMemberFeedback, eraseFeedbackMembers, recallMemberFeedback, replyToFeedback, sendMemberFeedback, setFeedbackConsent } from "./feedback";
import { endSharingForMember, eraseSharingMembers, isRetiredSharingAction } from "./sharing";
import { semesterMonthLimit, validSemesterScoreRange } from "./semester-scores";
import { saveMonthlyScoreImport } from "./monthly-score-import";
import { archiveBulletin, bulletinArchiveAt, bulletinArchivedAt, bulletinAuthorId, bulletinCommentLimit, bulletinContentLimit, bulletinTitleLimit, canManageBulletin, isBulletinConfirmationMode, isBulletinId, isBulletinPublished, parseBulletinDate } from "./bulletin";
import { bulletinRichText, normalizeBulletinRichDocument } from "./bulletin-rich";
import { vietnameseUppercase } from "./text-case";
import { bulletinMediaLimit, isBulletinMediaId, type BulletinMedia } from "./bulletin-media";
import { committeeKinds, committeeLabels, isCommitteeKind, memberCommittees, recordExecutiveCommitteeChange } from "./committees";
import { isFontId } from "./interface-fonts";
import { parseInterfaceTheme } from "./interface-themes";
import { isMemberPosition } from "./member-positions";
import { isHustAcademicUnit } from "./hust-academic-units";
import { parseTeamSidebarOrder, teamSidebarOrder } from "./workspace-navigation";
import { meetingColumnOrder, parseMeetingColumnOrder } from "./meeting-columns";
import { isScoreColumnPeriod, parseScoreColumnOrder, scoreColumnPeriodLabels } from "./score-columns";
import { allocateDutyDraftShifts, canFillDutyDraft, dutyPublicationChangesScore, planDutyWeek } from "./duty-week-plan";
import { applyDutyRegistrationAction, dutyPlacementError, settleDutySwapRequests } from "./duty-registration";
import { clearDutySignupDayOverrides, dutyStaffingOptions, ensureDutySignupSlots, hasPublishedDutyWeek, prepareDutySignupWeek } from "./duty-scheduling";
import { dutyEditTargets, dutyRegistrationStart, dutyShiftLabel, dutyShiftsOverlap, dutySlots } from "./duty-slots";
import { canChangeScoreThrough } from "./score-deadlines";
import { saveDutyRecap } from "./duty-recaps";
import { addDutySupportCategory, removeDutySupportCategory, saveDutySupport } from "./duty-support";
import { canSplitDutyTimes, dutySplitTimes, dutyWeekTimesFor, parseDutySlotTimes, parseDutyTimes, refreshDutyTimes, sameDutyTimes } from "./duty-times";
import { dutyCheckInGraceMinutes } from "./duty-evidence";
import { captureWorkspaceNotifications } from "./activity-notifications";
import { confirmBulletinNotice, sendDirectNotice } from "./workspace-notifications";
import { closeClubForm, deleteClubForm, gradeClubForm, publishClubForm, reopenClubForm, submitClubForm, updateClubForm } from "./club-forms";
import { assignClubWork, deleteClubAssignment, publishAssignmentSolution, requestAssignmentRevision, returnAssignmentActivityGrade, returnAssignmentGrade } from "./club-assignments";
import type { AvailabilitySettings } from "./club";

export type Identity = { userId: string; email: string; displayName: string };
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const str = (value: unknown, max = 500) =>
  String(value ?? "")
    .trim()
    .slice(0, max);
function changesLockedWeeklyScores(club: Club, rules: Club["rules"], month: string, now: Date) {
  const currentWeek = weekId(today(now));
  const weeks = [...new Set(monthDays(month).map(date => weekId(date)))];
  const protectedWeeks = weeks.filter(week => week < currentWeek && !canEditWeeklyScore(week, now));
  if (!protectedWeeks.length) return false;

  const proposed = { ...club, rules };
  const noSharing = new Map();
  return protectedWeeks.some(week => club.members.some(member => {
    const old = scoreFor(club, member.id, month, week, noSharing);
    const updated = scoreFor(proposed, member.id, month, week, noSharing);
    return JSON.stringify(old.attendancePoints) !== JSON.stringify(updated.attendancePoints) ||
      JSON.stringify(old.activityPoints) !== JSON.stringify(updated.activityPoints) ||
      JSON.stringify(old.criterionPoints) !== JSON.stringify(updated.criterionPoints);
  }));
}
function bulletinCommentContent(value: unknown) {
  const content = typeof value === "string" ? value.trim() : "";
  check(content.length > 0 && content.length <= bulletinCommentLimit, `Nhập bình luận từ 1 đến ${bulletinCommentLimit} ký tự.`);
  return content;
}
const checkStudentId = (studentId: string) =>
  check(!["admin", "member"].includes(studentId.toLowerCase()), "MSSV trùng tên đăng nhập dành riêng. Vui lòng nhập MSSV khác.");
const validDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(date)) &&
  new Date(date + "T12:00:00Z").toISOString().slice(0, 10) === date;
function dutyLocationInput(value: unknown) {
  const location = typeof value === "string" ? value.trim() : null;
  check(location !== null && location.length <= dutyLocationLimit && !/[\x00-\x1f\x7f]/.test(location),
    `Nhập địa điểm trên một dòng, tối đa ${dutyLocationLimit} ký tự.`);
  return location;
}
function requireDutyResultChange(date: string) {
  check(canChangeScoreThrough(addDays(weekId(date), 6)), "Đã hết hạn chỉnh kết quả trực của tuần này.");
}
function cancelDutyShift(shift: Shift, reason: string, now = new Date()) {
  shift.cancellationSnapshot = structuredClone(shift.assignments);
  shift.cancelled = true;
  shift.cancelReason = reason;
  shift.cancelledAt = now.toISOString();
  for (const assignment of shift.assignments) {
    assignment.result = "cancelled";
    assignment.late = false;
  }
}
function dutyRestoreSnapshot(club: Club, shift: Shift) {
  const snapshot = shift.cancellationSnapshot;
  check(shift.cancelled && snapshot, "Kíp này chưa bị hủy hoặc không có dữ liệu để khôi phục.");
  if (shift.date >= dutyRegistrationStart) for (const assignment of snapshot) {
    if (assignment.result === "cancelled" || !club.members.some(m => m.id === assignment.memberId && m.active)) continue;
    const error = dutyPlacementError(club, assignment.memberId, shift);
    check(!error, error ?? "");
  }
  return snapshot;
}
function restoreDutyShift(shift: Shift, snapshot: Shift["assignments"]) {
  shift.assignments = structuredClone(snapshot);
  delete shift.cancelled;
  delete shift.cancelReason;
  delete shift.cancelledAt;
  delete shift.cancellationSnapshot;
  delete shift.cancelledByDutyPeriod;
}
export function applyAction(
  club: Club,
  identity: Identity,
  action: string,
  data: Record<string, any>,
) {
  const member = club.members.find(entry => entry.userId === identity.userId);
  if (member?.role === "admin" && !isDesignatedAdministrator(club, member))
    throw new AuthError("Tài khoản không có quyền Quản trị viên.", 403);
  const updateNotices = captureWorkspaceNotifications(club, member, action, data);
  const result = applyClubAction(club, identity, action, data, member);
  updateNotices?.();
  if (result && "approveDutyEvidence" in result) return result;
}

function applyClubAction(
  club: Club,
  identity: Identity,
  action: string,
  data: Record<string, any>,
  initialMember: Member | undefined,
) {
  let me = initialMember;
  const admin = !!me?.active && isDesignatedAdministrator(club, me);
  const note = (text: string) => {
    club.logs.unshift({
      at: new Date().toISOString(),
      actor: me?.name ?? identity.displayName,
      actorId: me?.id,
      text,
    });
    club.logs = club.logs.slice(0, 2000);
  };
  if (action === "profile") {
    check(!me || me.active, "Tài khoản đã ngừng hoạt động.");
    const name = str(data.name, 100),
      studentId = str(data.studentId, 30);
    const email = data.email === undefined ? (me?.email ?? identity.email) : str(data.email, 200);
    check(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Email liên hệ chưa hợp lệ.");
    checkStudentId(studentId);
    check(
      name.length >= 2 && /^[a-zA-Z0-9._-]{3,30}$/.test(studentId),
      "Nhập họ tên và MSSV hợp lệ (3–30 ký tự).",
    );
    const existing = club.members.find(
      (m) =>
        m.studentId.toLowerCase() === studentId.toLowerCase() &&
        m.id !== me?.id,
    );
    if (existing) {
      throw new Error(
        "MSSV đã có trong danh sách. Nhờ BĐH cấp tài khoản cho hồ sơ này.",
      );
    } else if (me) {
      me.name = admin ? clubAdministratorLabel : name;
      me.studentId = studentId;
      me.email = email;
      me.needsStudentId = false;
    } else {
      if (!club.ownerId || identity.userId !== club.ownerId)
        throw new AuthError("Nhờ Quản trị viên tạo hồ sơ thành viên.", 403);
      me = {
        id: uid(),
        name: clubAdministratorLabel,
        studentId,
        email,
        userId: identity.userId,
        role: "admin",
        active: true,
        joined: today(),
        availability: [],
        extraDuties: false,
      };
      club.members.push(me);
    }
    syncWeeks(club);
    note("Cập nhật hồ sơ thành viên");
    return;
  }
  check(me?.active, "Tài khoản chưa có hồ sơ hoặc đã ngừng hoạt động.");
  if (action === "publishForm") return publishClubForm(club, me, data);
  if (action === "updateForm") return updateClubForm(club, me, data);
  if (action === "deleteForm") return deleteClubForm(club, me, data);
  if (action === "submitForm") return submitClubForm(club, me, data);
  if (action === "closeForm") return closeClubForm(club, me, data.id);
  if (action === "reopenForm") return reopenClubForm(club, me, data.id);
  if (action === "gradeForm") return gradeClubForm(club, me, data);
  if (action === "publishFormResult") return gradeClubForm(club, me, data, true);
  if (action === "assignClubWork") return assignClubWork(club, me, data);
  if (action === "editClubAssignment") return assignClubWork(club, me, data, Date.now(), true);
  if (action === "deleteClubAssignment") return deleteClubAssignment(club, me, data);
  if (action === "publishAssignmentSolution") return publishAssignmentSolution(club, me, data);
  if (action === "returnAssignmentActivityGrade") return returnAssignmentActivityGrade(club, me, data);
  if (action === "returnAssignmentGrade") return returnAssignmentGrade(club, me, data);
  if (action === "saveAssignmentGrade") return returnAssignmentGrade(club, me, data, Date.now(), true);
  if (action === "requestAssignmentRevision") return requestAssignmentRevision(club, me, data);
  if (isRetiredSharingAction(action)) throw new Error("Cupid và Bang hội đã ngừng hoạt động.");
  if (action === "sendDirectNotice") {
    sendDirectNotice(club, me, data);
    return;
  }
  if (action === "sendFeedback") {
    sendMemberFeedback(club, me, data);
    return;
  }
  if (action === "editFeedback") {
    editMemberFeedback(club, me, data);
    return;
  }
  if (action === "recallFeedback") {
    recallMemberFeedback(club, me, data.id);
    return;
  }
  if (action === "replyToFeedback") {
    replyToFeedback(club, me, data);
    return;
  }
  if (action === "setFeedbackConsent") {
    setFeedbackConsent(club, me, data);
    return;
  }
  if (action === "setMyFont") {
    check(data.memberId === undefined || data.memberId === me.id, "Bạn chỉ có thể đổi phông chữ cho tài khoản của mình.");
    check(isFontId(data.font), "Phông chữ không hợp lệ.");
    me.fontPreference = data.font;
    return;
  }
  if (action === "setMyTheme") {
    check(data.memberId === undefined || data.memberId === me.id, "Bạn chỉ có thể đổi màu giao diện cho tài khoản của mình.");
    const theme = parseInterfaceTheme(data.theme);
    check(theme, "Màu giao diện không hợp lệ.");
    me.themePreference = theme;
    return;
  }
  if (action === "register") {
    check(isRosterMember(me), "Đăng ký họp dành cho tài khoản thành viên.");
    check(!me.needsStudentId, "Vui lòng bổ sung MSSV trong hồ sơ trước khi đăng ký họp.");
    const w = club.weeks.find((w) => w.id === weekId());
    check(
      w && !w.closed && !w.cancelled,
      "Tuần này đã chốt hoặc không tổ chức họp.",
    );
    const e = w.entries.find((e) => e.memberId === me.id);
    check(e, "Bạn chưa có trong danh sách tuần này.");
    check(
      !e.attendanceVerified && !(meetingSlipPolicyApplies(w.meetingDate) && meetingPass(e, w.meetingDate)),
      "Kết quả đã được BĐH ghi nhận. Liên hệ BĐH nếu cần điều chỉnh.",
    );
    if (data.status === "attending") {
      check(
        e.status === "unregistered" || e.status === "attending",
        "Đăng ký vắng cần gửi yêu cầu để BĐH duyệt.",
      );
      e.status = "attending";
      e.absent = false;
      e.excused = false;
      e.reason = "";
      delete e.request;
      delete e.decision;
    } else if (data.status === "absent") {
      check(e.status !== "pending", "Hãy rút yêu cầu đang chờ trước.");
      const reason = str(data.reason);
      check(reason.length >= 3, "Vui lòng nhập lý do xin vắng.");
      e.status = "absent";
      e.reason = reason;
      e.excused = true;
      e.absent = true;
      e.passed = false;
      delete e.request;
      delete e.decision;
    } else if (data.status === "pending") {
      check(e.status === "absent", "Chỉ gửi yêu cầu khi đang đăng ký vắng.");
      const request = str(data.reason);
      check(request.length >= 3, "Nhập lời nhắn gửi BĐH.");
      e.status = "pending";
      e.absent = undefined;
      e.request = request;
      e.decision = "";
    } else if (data.status === "withdraw") {
      check(e.status === "pending", "Yêu cầu đã được xử lý.");
      e.status = "absent";
      e.absent = true;
      delete e.request;
      delete e.decision;
    } else throw new Error("Lựa chọn không hợp lệ.");
    note(`Đăng ký họp: ${e.status}`);
    return;
  }
  if (action === "preferences") {
    me.extraDuties = !!data.extraDuties;
    note("Cập nhật nguyện vọng trực thêm");
    return;
  }
  if (["setBulletinLike", "setBulletinSaved", "commentOnBulletin", "setBulletinCommentLike", "editBulletinComment", "deleteBulletinComment"].includes(action)) {
    const post = club.bulletinPosts?.find(item => item.id === data.postId);
    const now = Date.now();
    check(post && isBulletinPublished(post, now), "Bài đăng chưa đăng hoặc đã lưu trữ.");
    if (action === "commentOnBulletin") {
      const { id, replyTo } = data;
      const content = bulletinCommentContent(data.content);
      check(isBulletinId(id), "Mã bình luận không hợp lệ.");
      const existing = post.comments?.find(comment => comment.id === id);
      if (existing) {
        check(existing.memberId === me.id && existing.replyTo === replyTo &&
          (existing.content === content || existing.editedAt !== undefined || existing.deletedAt !== undefined),
        "Bình luận đã được lưu với nội dung khác.");
        return;
      }
      check(replyTo === undefined || (isBulletinId(replyTo) && post.comments?.some(comment => comment.id === replyTo && comment.deletedAt === undefined)),
        "Không tìm thấy bình luận bạn đang trả lời.");
      (post.comments ??= []).push({ id, memberId: me.id, content, createdAt: now, replyTo });
    } else if (action === "editBulletinComment" || action === "deleteBulletinComment") {
      const comment = post.comments?.find(item => item.id === data.commentId);
      check(comment?.memberId === me.id, "Bạn chỉ có thể quản lý bình luận của mình.");
      if (action === "deleteBulletinComment" && comment.deletedAt !== undefined) return;
      check(comment.deletedAt === undefined, "Bình luận đã bị xóa.");
      const content = action === "editBulletinComment" ? bulletinCommentContent(data.content) : "";
      if (action === "editBulletinComment" && content === comment.content) return;
      check(data.previousEditedAt === comment.editedAt, "Bình luận vừa được chỉnh sửa. Cập nhật dữ liệu rồi thử lại.");
      if (action === "editBulletinComment") {
        comment.content = content;
        comment.editedAt = Math.max(now, (comment.editedAt ?? comment.createdAt) + 1);
      } else {
        // Retain the ID for existing replies and retries of the original send.
        comment.content = "";
        comment.deletedAt = now;
        delete comment.editedAt;
        delete comment.likedBy;
      }
    } else {
      const selected = (ids: string[] | undefined, enabled: unknown) => {
        check(typeof enabled === "boolean", "Thao tác với bài đăng không hợp lệ.");
        const members = new Set(ids);
        if (enabled) members.add(me.id);
        else members.delete(me.id);
        return [...members];
      };
      if (action === "setBulletinLike") {
        const alreadyLiked = post.likedBy?.includes(me.id);
        post.likedBy = selected(post.likedBy, data.liked);
        if (!post.confirmation && (data.liked || alreadyLiked)) confirmBulletinNotice(post, me.id);
      }
      else if (action === "setBulletinSaved") post.savedBy = selected(post.savedBy, data.saved);
      else {
        const comment = post.comments?.find(item => item.id === data.commentId);
        check(comment && comment.deletedAt === undefined, "Không tìm thấy bình luận.");
        comment.likedBy = selected(comment.likedBy, data.liked);
      }
    }
    return;
  }
  if (["saveBulletinPost", "deleteBulletinPost", "archiveBulletinPost", "restoreBulletinPost"].includes(action)) {
    const { id, revision } = data;
    check(isBulletinId(id), "Mã bài đăng không hợp lệ. Mở lại hộp thoại rồi thử lại.");
    const post = club.bulletinPosts?.find(item => item.id === id);
    check(!post || canManageBulletin(club, post, me), "Bạn chỉ có thể quản lý bài đăng của mình.");
    if (action === "deleteBulletinPost") {
      if (!post) return;
      check(revision === post.revision, "Bài đăng vừa được cập nhật. Tải lại để kiểm tra trước khi xóa.");
      club.bulletinPosts = club.bulletinPosts?.filter(item => item.id !== post.id);
      note(`Xóa bài đăng ${post.title}`);
      return;
    }
    const now = Date.now();
    if (action === "archiveBulletinPost" || action === "restoreBulletinPost") {
      check(post, "Không tìm thấy bài đăng.");
      const archive = action === "archiveBulletinPost";
      const archivedAt = bulletinArchivedAt(post, now);
      if (archive === (archivedAt !== undefined)) return;
      check(revision === post.revision, "Bài đăng vừa được cập nhật. Tải lại để kiểm tra trước khi thực hiện.");
      if (archive) {
        archiveBulletin(club, post, now);
      } else {
        if (post.confirmation && archivedAt !== undefined && archivedAt <= post.confirmation.startsAt)
          post.confirmation.startsAt = now;
        delete post.archivedAt;
        delete post.archiveAt;
        delete post.deleteAt;
        if (post.publishAt !== undefined && post.publishAt > now) delete post.publishAt;
        if (post.notice && post.notice.appearsAt > now) post.notice.appearsAt = now;
      }
      post.revision++;
      note(`${archive ? "Lưu trữ" : "Khôi phục"} bài đăng ${post.title}`);
      return;
    }

    check(!post || bulletinArchivedAt(post, now) === undefined, "Khôi phục bài đăng đang lưu trữ trước khi chỉnh sửa.");
    check(admin || (data.publishAt === undefined && data.archiveAt === undefined && data.deleteAt === undefined),
      "Chỉ BĐH được hẹn giờ bài đăng.");
    const requestedConfirmation = data.confirmationMode;
    check(admin || requestedConfirmation === undefined, "Chỉ BĐH được đặt cách xác nhận bài đăng.");
    check(requestedConfirmation === undefined || requestedConfirmation === "" || isBulletinConfirmationMode(requestedConfirmation),
      "Chọn cách xác nhận bài đăng hợp lệ.");
    const confirmationMode = requestedConfirmation === undefined ? post?.confirmation?.mode : requestedConfirmation || undefined;
    check(data.archiveAt === undefined || data.deleteAt === undefined, "Giờ lưu trữ được gửi nhiều lần.");
    const enteredTitle = typeof data.title === "string" ? data.title.trim() : "";
    const title = post?.title === enteredTitle ? enteredTitle : vietnameseUppercase(enteredTitle);
    const inputText = typeof data.content === "string" ? data.content.trim() : "";
    check(data.contentFormat === undefined || data.contentFormat === "emphasis", "Định dạng bài đăng không hợp lệ.");
    const richContent = data.richContent === undefined
      ? (post?.content === inputText ? post.richContent : undefined)
      : normalizeBulletinRichDocument(data.richContent);
    check(data.richContent === undefined || richContent !== undefined, "Định dạng bài đăng không hợp lệ.");
    const content = richContent ? bulletinRichText(richContent).trim() : inputText;
    const contentFormat = richContent ? undefined : data.contentFormat ?? post?.contentFormat;
    check(title.length > 0 && title.length <= bulletinTitleLimit, `Nhập tiêu đề từ 1 đến ${bulletinTitleLimit} ký tự.`);
    const previousMedia = post?.media ?? [];
    const mediaIds: unknown = data.mediaIds === undefined ? previousMedia.map(file => file.id) : data.mediaIds;
    check(Array.isArray(mediaIds) && mediaIds.length <= bulletinMediaLimit &&
      mediaIds.every(isBulletinMediaId) && new Set(mediaIds).size === mediaIds.length, "Danh sách tệp đính kèm không hợp lệ.");
    const media: BulletinMedia[] = mediaIds.map(fileId => {
      const file = previousMedia.find(item => item.id === fileId) ?? club.bulletinUploads?.find(upload =>
        upload.id === fileId && upload.postId === id && upload.uploaderId === me.id && upload.expiresAt > now,
      );
      check(file, "Tệp đính kèm không còn dùng được. Chọn lại tệp rồi thử lưu.");
      return { id: file.id, type: file.type, bytes: file.bytes, ...(file.name ? { name: file.name } : {}) };
    });
    check(content.length <= bulletinContentLimit, `Nội dung tối đa ${bulletinContentLimit} ký tự.`);
    check(content || media.length, "Nhập nội dung hoặc thêm tệp đính kèm.");

    const publishAt = data.publishAt === undefined ? post?.publishAt : parseBulletinDate(data.publishAt);
    const requestedArchive = data.archiveAt === undefined ? data.deleteAt : data.archiveAt;
    const archiveAt = requestedArchive === undefined ? (post && bulletinArchiveAt(post)) : parseBulletinDate(requestedArchive);
    check(!Number.isNaN(publishAt) && !Number.isNaN(archiveAt), "Giờ hẹn không hợp lệ. Dùng giờ Việt Nam.");
    check(archiveAt === undefined || archiveAt > Math.max(now, publishAt ?? now), "Giờ lưu trữ phải sau thời điểm đăng và sau hiện tại.");
    const previousStart = post?.confirmation?.startsAt;
    // Once visible, an edit to the publishing schedule does not count this announcement in a second month.
    const startsAt = previousStart !== undefined && previousStart <= now ? previousStart : Math.max(now, publishAt ?? now);
    const confirmation = confirmationMode ? { mode: confirmationMode, startsAt } : undefined;
    const fields = { title, content, contentFormat, richContent, publishAt, archiveAt, confirmation, media: media.length ? media : undefined };
    if (post) {
      const sameMedia = previousMedia.length === media.length && previousMedia.every((file, index) => file.id === media[index].id);
      if (sameMedia && post.title === title && post.content === content && post.contentFormat === contentFormat &&
        JSON.stringify(post.richContent) === JSON.stringify(richContent) &&
        post.publishAt === publishAt && bulletinArchiveAt(post) === archiveAt && post.confirmation?.mode === confirmationMode) return;
      check(revision === post.revision, "Bài đăng vừa được cập nhật. Tải lại để xem nội dung mới.");
      if (post.createdBy === undefined) post.createdBy = bulletinAuthorId(club, post) ?? null;
      if (post.notice && post.notice.appearsAt > now) {
        post.notice.appearsAt = Math.max(now, publishAt ?? now);
      }
      Object.assign(post, fields, { revision: post.revision + 1 });
      delete post.deleteAt;
    } else {
      check(revision === undefined, "Không tìm thấy bài đăng cần sửa.");
      (club.bulletinPosts ??= []).unshift({
        id, ...fields, createdAt: now, createdBy: me.id, revision: 1,
        notice: { id: crypto.randomUUID(), appearsAt: Math.max(now, publishAt ?? now) },
      });
    }
    if (club.bulletinUploads && media.length)
      club.bulletinUploads = club.bulletinUploads.filter(upload => !mediaIds.includes(upload.id));
    note(`${post ? "Cập nhật bài đăng" : "Đăng bài"} ${title}`);
    return;
  }
  if (action === "saveDutyRecap") return saveDutyRecap(club, me, data, data.recapImages);
  if (action === "saveDutySupport") {
    const shift = saveDutySupport(club, me, admin, data);
    if (shift) note(`Cập nhật số ca hỗ trợ ngày ${dateLabel(shift.date, true)}`);
    return;
  }
  if (applyDutyRegistrationAction(club, me, action, data, note) || applyActivityAction(club, me, action, data, note)) return;
  check(admin, "Chỉ BĐH được thực hiện thao tác này.");
  if (action === "addDutySupportCategory") {
    note(`Thêm loại ca hỗ trợ ${addDutySupportCategory(club, data.label)}`);
    return;
  }
  if (action === "removeDutySupportCategory") {
    const label = removeDutySupportCategory(club, data.id);
    if (label) note(`Xóa loại ca hỗ trợ ${label}`);
    return;
  }
  if (action === "reconcileMonthlyScores") {
    const count = saveMonthlyScoreImport(club, data.month, data.rows);
    if (count) note(`Đối chiếu bảng điểm tháng ${data.month} cho ${count} thành viên`);
    return;
  }
  if (action === "setTeamSidebarOrder") {
    const order = parseTeamSidebarOrder(data.order);
    check(order, "Thứ tự tab chưa hợp lệ. Hãy tải lại trang.");
    const current = teamSidebarOrder(club.sidebarOrder);
    if (order.every((tab, index) => tab === current[index])) return;
    club.sidebarOrder = order;
    note("Đổi thứ tự các tab của Đội");
    return;
  }
  if (action === "setMeetingColumnOrder") {
    const order = parseMeetingColumnOrder(data.order);
    check(order, "Thứ tự cột chưa hợp lệ. Hãy tải lại trang.");
    const current = meetingColumnOrder(club.meetingColumns);
    if (order.every((column, index) => column === current[index])) return;
    club.meetingColumns = order;
    note("Đổi thứ tự cột danh sách họp");
    return;
  }
  if (action === "setScoreColumnOrder") {
    const { period } = data;
    const order = parseScoreColumnOrder(data.order);
    check(isScoreColumnPeriod(period) && order, "Thứ tự cột điểm chưa hợp lệ.");
    const previous = club.scoreColumnOrders?.[period] ?? [];
    const visible = new Set(order);
    let index = 0;
    const merged = previous.map(key => visible.has(key) ? order[index++] : key).concat(order.slice(index));
    if (merged.length === previous.length && merged.every((key, position) => key === previous[position])) return;
    (club.scoreColumnOrders ??= {})[period] = merged;
    note(`Đổi thứ tự cột ${scoreColumnPeriodLabels[period]}`);
    return;
  }
  if (action === "setSemesterScoreRange") {
    const from = typeof data.from === "string" ? data.from : "";
    const through = typeof data.through === "string" ? data.through : "";
    check(validSemesterScoreRange(from, through), `Chọn khoảng tháng hợp lệ, tối đa ${semesterMonthLimit} tháng.`);
    if (club.semesterScoreRange?.from === from && club.semesterScoreRange.through === through) return;
    club.semesterScoreRange = { from, through };
    delete club.semesterScoreDraft;
    note(`Công bố bảng điểm học kỳ ${from} – ${through}`);
    return;
  }
  if (action === "unpublishSemesterScoreRange") {
    const published = club.semesterScoreRange;
    if (!published) return;
    check(published.from === data.from && published.through === data.through,
      "Kỳ đang công bố vừa thay đổi. Cập nhật dữ liệu rồi thử lại.");
    club.semesterScoreDraft = published;
    delete club.semesterScoreRange;
    note(`Hủy công bố bảng điểm học kỳ ${published.from} – ${published.through}`);
    return;
  }
  if (action === "setAcademicWeekAnchor") {
    const date = typeof data.date === "string" ? data.date : "";
    const anchorWeek = typeof data.weekNumber === "number" || typeof data.weekNumber === "string" ? Number(data.weekNumber) : NaN;
    check(validDate(date), "Chọn ngày hợp lệ để đặt mốc tuần học");
    check(Number.isInteger(anchorWeek) && anchorWeek >= 1 && anchorWeek <= 53, "Số tuần học phải là số nguyên từ 1 đến 53");
    const anchorDate = weekId(date);
    check(validDate(anchorDate), "Ngày bắt đầu tuần không hợp lệ");
    const anchors = club.academicWeekAnchors ?? [];
    if (anchors.find(anchor => anchor.anchorDate === anchorDate)?.anchorWeek === anchorWeek) return;
    club.academicWeekAnchors = [...anchors.filter(anchor => anchor.anchorDate !== anchorDate), { anchorDate, anchorWeek }]
      .sort((a, b) => a.anchorDate.localeCompare(b.anchorDate));
    note(`Đặt mốc tuần ${anchorWeek} từ ${anchorDate}`);
    return;
  }
  const getWeek = () => {
    const w = club.weeks.find((w) => w.id === data.week);
    check(w, "Không tìm thấy tuần.");
    check(canChangeScoreThrough(addDays(w.id, 6)), "Đã hết hạn chỉnh kết quả họp của tuần này.");
    return w;
  };
  const getMember = () => {
    const m = club.members.find((m) => m.id === data.memberId);
    check(m, "Không tìm thấy thành viên.");
    return m;
  };
  const getCapacity = () => {
    const value = Number(data.peoplePerShift ?? club.peoplePerShift ?? 2);
    check(Number.isInteger(value) && value >= 1 && value <= 50,
      "Số người mỗi buổi trực phải là số nguyên từ 1–50.");
    return value;
  };
  if (action === "moveSharedLink") {
    const links = club.links ?? [];
    const index = links.findIndex(link => link.id === data.id);
    const offset = data.offset;
    check(index >= 0 && (offset === -1 || offset === 1), "Không tìm thấy vị trí của link.");
    const link = links[index], neighbor = links[index + offset];
    check(neighbor && neighbor.id === data.neighborId, "Thứ tự link vừa thay đổi. Tải lại danh sách để thử lại.");
    links[index] = neighbor;
    links[index + offset] = link;
    note(`Đổi vị trí link ${link.title}`);
  } else if (action === "saveSharedLink" || action === "deleteSharedLink") {
    const links = club.links ??= [];
    const existing = data.id ? links.find(link => link.id === data.id) : undefined;
    check(!data.id || existing, "Link này đã bị xóa hoặc không còn tồn tại.");
    if (existing) {
      check(data.updatedAt === existing.updatedAt, "Link vừa được cập nhật. Tải lại để xem nội dung mới.");
    }
    if (action === "deleteSharedLink") {
      check(existing, "Không tìm thấy link cần xóa.");
      club.links = links.filter(link => link.id !== existing.id);
      note(`Xóa link ${existing.title}`);
    } else {
      const title = sharedLinkTitle(str(data.title, 120));
      const description = str(data.description, 1500);
      const url = sharedLinkUrl(str(data.url, 2048));
      check(title, "Nhập tên link.");
      check(url, "Nhập đường dẫn bắt đầu bằng https:// hoặc http://.");
      const fields = { title, description, url, updatedAt: new Date().toISOString() };
      if (existing) Object.assign(existing, fields);
      else links.unshift({ id: uid(), ...fields });
      note(`${existing ? "Cập nhật" : "Thêm"} link ${title}`);
    }
  } else if (action === "meeting") {
    const w = getWeek();
    const date = str(data.meetingDate, 10);
    check(
      !date || (validDate(date) && date >= w.id && date <= addDays(w.id, 6)),
      "Ngày họp phải nằm trong tuần đang chọn.",
    );
    if (w.closed) {
      check(
        !w.meetingDate && date,
        "Tuần đã chốt, chỉ được bổ sung ngày họp còn thiếu.",
      );
      const reason = str(data.note);
      check(reason.length >= 3, "Cần ghi lý do bổ sung ngày họp đã chốt.");
      w.meetingDate = date;
      note(`Bổ sung ngày họp tuần ${w.id}: ${date}; ${reason}`);
      return;
    }
    check(/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time), "Giờ họp không hợp lệ.");
    if (date !== w.meetingDate || data.time !== w.time) {
      delete w.reopenedForCorrection;
      delete w.autoClosePaused;
    }
    Object.assign(w, {
      meetingDate: date,
      time: data.time,
      location: str(data.location, 200),
      meetingSetupSaved: true,
      cancelled: !!data.cancelled,
    });
    note(`Cập nhật lịch họp tuần ${w.id}`);
  } else if (action === "close") {
    const w = getWeek();
    check(
      w.meetingDate || w.cancelled,
      "Hãy đặt ngày họp trước khi chốt để thống kê đúng tháng.",
    );
    closeWeek(w, adminMemberIds(club));
    note(`Chốt cuộc họp tuần ${w.id}`);
  } else if (action === "reopen") {
    const w = getWeek();
    check(w.closed, "Cuộc họp chưa được chốt.");
    const reason = str(data.note);
    check(reason.length >= 3, "Cần ghi lý do hủy chốt cuộc họp.");
    reopenWeek(w);
    note(`Hủy chốt cuộc họp tuần ${w.id}: ${reason}`);
  } else if (action === "review") {
    const w = getWeek();
    const member = getMember();
    check(isRosterMember(member), "Danh sách họp dành cho tài khoản thành viên.");
    check(!w.closed, "Tuần đã chốt.");
    const e = w.entries.find((e) => e.memberId === data.memberId);
    check(e?.status === "pending", "Yêu cầu đã được xử lý.");
    check(data.approved || str(data.reason).length >= 3, "Nhập lý do từ chối.");
    e.status = data.approved ? "attending" : "absent";
    e.absent = !data.approved;
    e.decision = data.approved ? "BĐH chấp thuận" : str(data.reason);
    if (data.approved) e.excused = false;
    note(
      `${data.approved ? "Duyệt" : "Từ chối"} yêu cầu của ${member.name}`,
    );
  } else if (action === "entry") {
    const w = getWeek();
    const member = getMember();
    check(isRosterMember(member), "Điểm danh họp dành cho tài khoản thành viên.");
    check(!w.cancelled, "Tuần không tổ chức họp.");
    const e = w.entries.find((e) => e.memberId === data.memberId);
    check(e, "Không tìm thấy đăng ký.");
    const requiresSlip = requiresMeetingSlip(w.meetingDate);
    const confirmation = meetingConfirmation(w, e, data);
    if (w.closed && !confirmation)
      check(str(data.note).length >= 3, "Cần ghi lý do sửa kết quả đã chốt.");
    if (w.closed && data.excused === true && data.absent === undefined && data.status === undefined && meetingNeedsSlip(w, e)) {
      e.absent = true;
      e.status = "absent";
    }
    if (data.status) {
      check(
        ["attending", "absent"].includes(data.status),
        "Trạng thái không hợp lệ.",
      );
      e.status = data.status;
      e.absent = data.status === "absent";
      if (data.status === "attending") e.excused = false;
    }
    if (typeof data.absent === "boolean") {
      e.absent = data.absent;
      e.status = data.absent ? "absent" : "attending";
      if (!data.absent) e.excused = false;
    }
    if (typeof data.excused === "boolean") e.excused = data.excused;
    if (typeof data.passed === "boolean") {
      check(
        !data.passed || canConfirmMeetingParticipation(e, w.meetingDate),
        requiresSlip ? "Thành viên cần đạt phiếu điểm danh trước khi ghi có mặt." :
          "Chỉ xác nhận tham gia họp cho người có mặt trong buổi họp này.",
      );
      e.passed = data.passed;
      if (!requiresSlip) delete e.formPassed;
    }
    if (data.passed !== true && (data.status === "absent" || data.absent === true || data.excused === true)) {
      e.passed = false;
      if (!requiresSlip) delete e.formPassed;
    }
    check(!(w.closed && (data.status === "attending" || data.absent === false) && meetingNeedsSlip(w, e)),
      requiresSlip ? "Thành viên cần đạt phiếu điểm danh trước khi ghi có mặt." : "Cần xác nhận tham gia họp trước khi ghi có mặt.");
    if (
      data.status !== undefined ||
      typeof data.absent === "boolean" ||
      typeof data.excused === "boolean" ||
      typeof data.passed === "boolean"
    )
      e.attendanceVerified = true;
    const attendanceNote = confirmation === "passed"
      ? `Xác nhận tham gia họp cho ${member.name}`
      : confirmation === "excused" ? `Xác nhận vắng có phép cho ${member.name}` : `Cập nhật điểm danh ${member.name}`;
    note(attendanceNote + (data.note ? `: ${str(data.note)}` : ""));
  } else if (action === "schedule") {
    if (data.month === undefined) {
      const week = str(data.week, 10);
      check(validDate(week) && weekId(week) === week, "Chọn tuần trực hợp lệ.");
      const committee: unknown = data.committee === "all" ? undefined : data.committee;
      check(committee === undefined || isCommitteeKind(committee), "Chọn ban xếp lịch hợp lệ.");
      const capacity = week >= dutyRegistrationStart ? 1 : getCapacity();
      const count = planDutyWeek(club, week, capacity, new Date(), committee);
      check(count > 0, "Tuần này không còn kíp nháp trống để xếp.");
      club.peoplePerShift = capacity;
      note(`Xếp ${count} kíp nháp tuần ${week}${committee ? ` · Ban ${committeeLabels[committee]}` : ""}${week < dutyRegistrationStart ? ` · ${capacity} người/kíp trực` : ""}`);
      return;
    }
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month), "Tháng không hợp lệ.");
    const old = club.schedules.find((s) => s.month === data.month);
    if (data.week !== undefined) {
      check(old?.published, "Không tìm thấy lịch tháng đã công bố.");
      const now = new Date();
      if (old.pendingDutyWeek && old.pendingDutyWeek === data.week) {
        check(!old.shifts.some((shift) => weekId(shift.date) === data.week), "Tuần này đã có kíp trực. Tải lại trang để xem lịch.");
        const capacity = getCapacity();
        const shifts = createDutyShiftSlots(club, old.month, capacity)
          .filter((shift) => weekId(shift.date) === data.week && isUpcomingShift(shift, now))
          .map((shift) => ({ ...shift, draft: true }));
        check(shifts.length > 0, "Tuần này không còn kíp trực sắp tới để xếp.");
        fillDutyShifts(club, old.month, shifts, old.shifts);
        old.shifts = [...old.shifts, ...shifts].sort((a, b) => a.id.localeCompare(b.id));
        delete old.pendingDutyWeek;
        note(`Xếp mới ${shifts.length} kíp nháp tuần ${data.week}: ${capacity} người/kíp trực`);
        return;
      }
      const adminIds = adminMemberIds(club);
      const editable = old.shifts.filter((shift) => weekId(shift.date) === data.week &&
        (shift.date >= dutyRegistrationStart ? canFillDutyDraft(old, shift, now) : canEditDutyDraft(shift, now, adminIds)));
      check(editable.length > 0, "Tuần này không còn kíp nháp để xếp.");
      const capacity = getCapacity();
      allocateDutyDraftShifts(club, old, editable, capacity);
      note(`Xếp ${editable.length} kíp nháp tuần ${data.week}: ${capacity} người/kíp trực`);
      return;
    }
    check(
      !old?.published,
      "Lịch đã công bố. Hãy sửa từng kíp để giữ kết quả đã xác minh.",
    );
    const capacity = getCapacity();
    const next = makeSchedule(club, data.month, capacity);
    club.peoplePerShift = capacity;
    club.schedules = club.schedules.filter((s) => s.month !== data.month);
    club.schedules.push(next);
    note(`Xếp lịch nháp tháng ${data.month}: ${capacity} người/kíp trực`);
  } else if (action === "withdrawDutyWeek") {
    if (data.week !== undefined) {
      const week = str(data.week, 10);
      check(validDate(week) && weekId(week) === week, "Chọn tuần trực hợp lệ.");
      const shifts = club.schedules.flatMap(schedule => schedule.shifts.filter(shift =>
        weekId(shift.date) === week && isShiftPublished(schedule, shift),
      ));
      check(shifts.length > 0, "Tuần này chưa có lịch được công bố.");
      for (const shift of shifts) {
        shift.draft = true;
        shift.wasPublished = true;
      }
      settleDutySwapRequests(club);
      note(`Hủy công bố ${shifts.length} kíp trực tuần ${week}`);
      return;
    }
    const from = today();
    check(data.from === from, "Ngày đã đổi. Tải lại lịch trực để chọn đúng phạm vi.");
    const adminIds = adminMemberIds(club);
    const shifts = club.schedules.flatMap((schedule) =>
      schedule.shifts.filter((shift) => canWithdrawDutyShift(schedule, shift, from, adminIds)),
    );
    check(shifts.length > 0, "Từ hôm nay đến hết tuần không còn kíp đã công bố có thể rút về nháp.");
    for (const shift of shifts) {
      shift.draft = true;
      shift.withdrawnOn = from;
    }
    settleDutySwapRequests(club);
    note(`Hủy công bố ${shifts.length} kíp trực từ ${from} đến ${addDays(weekId(from), 6)}`);
  } else if (action === "publish") {
    const week = str(data.week, 10);
    check(validDate(week) && weekId(week) === week, "Chọn tuần cần công bố.");
    check(!club.dutyCancellations?.weeks.includes(week), "Khôi phục lịch trực của tuần trước khi công bố.");
    if (club.schedules.some(schedule => schedule.shifts.some(shift =>
      weekId(shift.date) === week && dutyPublicationChangesScore(schedule, shift)))) {
      requireDutyResultChange(week);
    }
    let count = 0;
    for (const schedule of club.schedules) {
      const shifts = schedule.shifts.filter(shift => weekId(shift.date) === week && !isShiftPublished(schedule, shift));
      if (!shifts.length) continue;
      if (!schedule.published) {
        for (const shift of schedule.shifts) shift.draft = true;
        schedule.published = true;
      }
      for (const shift of shifts) {
        delete shift.draft;
        delete shift.withdrawnOn;
        delete shift.wasPublished;
      }
      count += shifts.length;
    }
    check(count > 0, "Tuần này không có kíp nháp để công bố.");
    if (week >= dutyRegistrationStart) ((club.dutySignupWeeks ??= {})[week] ??= {}).published = true;
    if (club.dutySignupOverrides) delete club.dutySignupOverrides[week];
    clearDutySignupDayOverrides(club, week);
    settleDutySwapRequests(club);
    note(`Công bố ${count} kíp trực tuần ${week}`);
  } else if (action === "setDutySignupOverride") {
    const week = str(data.week, 10);
    const date: unknown = data.date;
    const mode: unknown = data.mode;
    check(validDate(week) && weekId(week) === week && week >= dutyRegistrationStart, "Chọn tuần đăng ký hợp lệ.");
    const end = addDays(week, 6);
    check(date === undefined || (typeof date === "string" && validDate(date) && date >= week && date <= end),
      "Chọn ngày đăng ký trong tuần đang chọn.");
    check(mode === "open" || mode === "closed" || mode === "auto", "Chọn cách mở đăng ký hợp lệ.");
    const current = (date === undefined ? club.dutySignupOverrides?.[week] : club.dutySignupDayOverrides?.[date]) ?? "auto";
    const resetDays = date === undefined && Object.keys(club.dutySignupDayOverrides ?? {}).some(day => day >= week && day <= end);
    if (mode === current && !resetDays) return;
    if (mode === "open") {
      check(!hasPublishedDutyWeek(club, week), "Hủy công bố tuần trước khi mở lại đăng ký.");
      check(date === undefined ? !isDutyWeekBlocked(club, week) && today() <= end :
        !isDutyDateBlocked(club, date) && today() <= date,
      date === undefined ? "Tuần trực đã qua hoặc đã hủy." : "Ngày trực đã qua hoặc đã hủy.");
      const now = new Date();
      ensureDutySignupSlots(club, week, shift => (date === undefined || shift.date === date) && isUpcomingShift(shift, now));
    }
    const overrides = date === undefined ? club.dutySignupOverrides ??= {} : club.dutySignupDayOverrides ??= {};
    const key = date ?? week;
    if (resetDays) clearDutySignupDayOverrides(club, week);
    if (mode === "auto") delete overrides[key];
    else overrides[key] = mode;
    const label = mode === "open" ? "Mở" : mode === "closed" ? "Đóng" : "Đặt lại";
    note(`${label} đăng ký lịch trực ${date === undefined ? "tuần" : "ngày"} ${key}`);
  } else if (action === "setDutyStaffing") {
    const { capacity, mode } = data;
    check(typeof capacity === "number" && Number.isInteger(capacity) && capacity >= 1 && capacity <= 50,
      "Số người trực phải là số nguyên từ 1 đến 50.");
    check(mode === "signup" || mode === "auto", "Chọn cách phân công kíp trực.");
    const targets = dutyEditTargets(data);
    check(targets.length, "Chọn các kíp cần cập nhật.");
    const now = new Date();
    const weeklyOptions = new Map<string, Shift[]>();
    const selectedShifts = new Set<Shift>();
    const plan = targets.map(target => {
      const { date, slot } = target;
      check(typeof date === "string" && validDate(date) && dutySlots.some(item => item.slot === slot), "Chọn ngày và kíp trực hợp lệ.");
      const week = weekId(date);
      const options = weeklyOptions.get(week) ?? dutyStaffingOptions(club, week, now);
      weeklyOptions.set(week, options);
      const selected = options.find(shift => shift.date === date && shift.slot === slot);
      check(selected, "Chỉ chỉnh được kíp trong bản nháp và chưa bắt đầu.");
      check(!selectedShifts.has(selected), "Mỗi kíp chỉ được chọn một lần.");
      selectedShifts.add(selected);
      const expected = target.expectedStaffing as DutyStaffing | null | undefined;
      const previous = selected.staffing;
      const unchanged = previous?.capacity === capacity && previous.mode === mode;
      check(unchanged || (previous ? expected?.capacity === previous.capacity && expected?.mode === previous.mode : expected === null),
        "Thiết lập của kíp vừa thay đổi. Tải lại lịch trực để xem bản mới.");
      const label = `${dutyShiftLabel(selected)} ngày ${dateLabel(date, true)}`;
      check(capacity >= selected.assignments.length, `${label} đã có ${selected.assignments.length} người. Hãy nhập số người từ mức này trở lên.`);
      const month = date.slice(0, 7);
      const schedule = club.schedules.find(item => item.month === month);
      return { date, slot, week, month, unchanged, label, needsDraft: !schedule?.shifts.includes(selected) };
    });
    for (const week of new Set(plan.filter(item => item.needsDraft).map(item => item.week))) prepareDutySignupWeek(club, week, now);
    const entries = plan.map(item => {
      const schedule = club.schedules.find(row => row.month === item.month);
      const shift = schedule?.shifts.find(row => row.date === item.date && row.slot === item.slot);
      check(schedule && shift, "Kíp chưa có trong lịch nháp. Tải lại lịch trực để thử lại.");
      return { ...item, schedule, shift, assigned: shift.assignments.length };
    });
    const auto = new Map<Schedule, Shift[]>();
    for (const { schedule, shift } of entries) {
      shift.staffing = { capacity, mode };
      if (mode !== "auto" || !canFillDutyDraft(schedule, shift, now)) continue;
      const shifts = auto.get(schedule) ?? [];
      shifts.push(shift);
      auto.set(schedule, shifts);
    }
    for (const [schedule, shifts] of auto) allocateDutyDraftShifts(club, schedule, shifts, capacity);
    for (const { shift, assigned, unchanged, label } of entries) {
      if (unchanged && assigned === shift.assignments.length) continue;
      note(mode === "signup" ? `Mở đăng ký ${label} · ${capacity} người`
        : `Xếp nháp ${label} · ${shift.assignments.length}/${capacity} người`);
    }
  } else if (action === "setDutyCheckInGrace") {
    const { minutes, expectedMinutes } = data;
    check(typeof minutes === "number" && Number.isSafeInteger(minutes) && minutes >= 0, "Nhập số phút nguyên từ 0 trở lên.");
    const current = club.dutyCheckInGraceMinutes ?? dutyCheckInGraceMinutes;
    if (current === minutes) return;
    check(expectedMinutes === current, "Mốc đi muộn vừa thay đổi. Mở lại cài đặt để xem bản mới.");
    if (minutes === dutyCheckInGraceMinutes) delete club.dutyCheckInGraceMinutes;
    else club.dutyCheckInGraceMinutes = minutes;
    note(`Đặt mốc đi muộn kíp trực sau ${minutes} phút`);
  } else if (action === "setDutySlotTimes") {
    const targets = dutyEditTargets(data);
    check(targets.length, "Chọn các kíp cần chỉnh giờ.");
    const selected = new Set<Shift>();
    const changes = targets.flatMap(target => {
      const schedule = club.schedules.find(item => item.month === target.month);
      const shift = schedule?.shifts.find(item => item.id === target.shiftId);
      check(schedule && shift && !shift.cancelled, "Kíp trực đã hủy hoặc không còn tồn tại.");
      check(!selected.has(shift), "Mỗi kíp chỉ được chọn một lần.");
      selected.add(shift);
      const times = parseDutySlotTimes(target.times);
      check(times, "Giờ kết thúc phải sau giờ bắt đầu và có dạng HH:mm.");
      if (times.startTime === shift.startTime && times.endTime === shift.endTime) return [];
      check(canChangeScoreThrough(addDays(weekId(shift.date), 6)), "Đã hết hạn chỉnh giờ trực của tuần này.");
      check(target.expectedStartTime === (shift.startTime ?? "") && target.expectedEndTime === (shift.endTime ?? ""),
        "Giờ kíp vừa thay đổi. Tải lại lịch trực để xem bản mới.");
      return [{ schedule, shift, times }];
    });
    const timesAfter = new Map(changes.map(({ shift, times }) => [shift, times]));
    // Check the final timetable so two adjoining kíp can move their boundary in one save.
    for (const { schedule, shift, times } of changes) {
      const overlap = schedule.shifts.find(other => other !== shift && !other.cancelled &&
        dutyShiftsOverlap({ ...shift, ...times }, { ...other, ...timesAfter.get(other) }));
      check(!overlap, overlap ? `${dutyShiftLabel(shift)} ngày ${dateLabel(shift.date, true)} trùng giờ với ${dutyShiftLabel(overlap).toLowerCase()}.` : "");
    }
    for (const { shift, times } of changes) {
      Object.assign(shift, times);
      note(`Cập nhật giờ ${dutyShiftLabel(shift).toLowerCase()} ngày ${shift.date} · ${times.startTime}–${times.endTime}`);
    }
  } else if (action === "setDutyWeekTimes" || action === "setDutyDayTimes") {
    const wholeWeek = action === "setDutyWeekTimes";
    const targets = wholeWeek ? [{ date: data.week, expectedTimes: data.expectedTimes }] : dutyEditTargets(data);
    check(targets.length && targets.length <= 7, "Chọn từ một đến bảy ngày để chỉnh giờ trực.");
    const times = data.times === null ? null : parseDutyTimes(data.times);
    check(times !== undefined, "Nhập đủ giờ bắt đầu và kết thúc. Kíp sáng và kíp chiều không được trùng giờ.");
    const selected = new Set<string>();
    const changes = targets.flatMap(({ date, expectedTimes }) => {
      check(typeof date === "string" && validDate(date), wholeWeek ? "Chọn tuần trực hợp lệ." : "Chọn ngày trực hợp lệ.");
      const week = weekId(date);
      check(!wholeWeek || date === week, "Chọn tuần trực hợp lệ.");
      check(!selected.has(date), "Mỗi ngày chỉ được chọn một lần.");
      selected.add(date);
      check(!times || (!wholeWeek && date < dutyRegistrationStart) || canSplitDutyTimes(times),
        "Mỗi buổi cần ít nhất hai phút để chia thành hai kíp.");
      const settings = club.dutyTimes?.[week];
      const previous = wholeWeek ? settings?.default : settings?.days?.[date];
      if (sameDutyTimes(times, previous)) return [];
      check(canChangeScoreThrough(addDays(week, 6)), "Đã hết hạn chỉnh giờ trực của tuần này.");
      const expected = expectedTimes === null ? null : parseDutyTimes(expectedTimes);
      check(expected !== undefined && sameDutyTimes(expected, previous), "Giờ trực vừa thay đổi. Mở lại lịch trực để xem bản mới.");
      if (wholeWeek && times && !previous) {
        const inherited = dutyWeekTimesFor(club, week)?.times;
        if (inherited && sameDutyTimes({ ...times, ...dutySplitTimes(times) }, { ...inherited, ...dutySplitTimes(inherited) })) return [];
      }
      return [{ date, week }];
    });
    if (!changes.length) return;
    const scopes = (club.dutyTimes ??= {});
    for (const { date, week } of changes) {
      const settings = scopes[week] ?? {};
      if (wholeWeek) {
        if (times) settings.default = times;
        else delete settings.default;
      } else if (times) {
        (settings.days ??= {})[date] = times;
      } else {
        delete settings.days?.[date];
        if (!Object.keys(settings.days ?? {}).length) delete settings.days;
      }
      if (settings.default || settings.days) scopes[week] = settings;
      else delete scopes[week];
      note(`Cập nhật giờ trực ${wholeWeek ? "tuần" : "ngày"} ${date}`);
    }
    if (!Object.keys(scopes).length) delete club.dutyTimes;
    if (wholeWeek) club.dutyTimeInheritanceSince ??= weekId();
    const dates = new Set(changes.map(item => item.date));
    const week = changes[0].week;
    refreshDutyTimes(club, shift => {
      if (!wholeWeek) return dates.has(shift.date);
      const shiftWeek = weekId(shift.date);
      if (shiftWeek < week || club.dutyTimes?.[shiftWeek]?.days?.[shift.date]) return false;
      const source = dutyWeekTimesFor(club, shiftWeek);
      return !source || source.week <= week;
    });
  } else if (action === "setDutyWeekLocation" || action === "setDutyDayLocation") {
    const wholeWeek = action === "setDutyWeekLocation";
    const date = wholeWeek ? data.week : data.date;
    const invalidDate = wholeWeek ? "Chọn tuần trực hợp lệ." : "Chọn ngày trực hợp lệ.";
    check(typeof date === "string" && validDate(date), invalidDate);
    const week = weekId(date);
    check(validDate(week) && (!wholeWeek || date === week), invalidDate);
    const location = dutyLocationInput(data.location);
    const settings = club.dutyLocations?.[week] ?? {};
    const previous = (wholeWeek ? settings.default : settings.days?.[date]) ?? "";
    if (location === previous) return;
    check(data.expectedLocation === previous, "Địa điểm vừa thay đổi. Mở lại lịch trực để xem bản mới.");

    if (wholeWeek && !previous && location === dutyWeekLocationFor(club, week)?.location) return;
    if (wholeWeek) {
      if (location) settings.default = location;
      else delete settings.default;
    } else if (location) {
      (settings.days ??= {})[date] = location;
    } else {
      delete settings.days?.[date];
      if (settings.days && !Object.keys(settings.days).length) delete settings.days;
    }
    const locations = (club.dutyLocations ??= {});
    if (settings.default || settings.days) locations[week] = settings;
    else delete locations[week];
    if (!Object.keys(locations).length) delete club.dutyLocations;
    note(`Cập nhật địa điểm ${wholeWeek ? "tuần" : "ngày"} ${date}`);
  } else if (action === "setDutyLocation") {
    const schedule = club.schedules.find(item => item.month === data.month);
    const shift = schedule?.shifts.find(item => item.id === data.shiftId);
    check(shift && !shift.cancelled, "Kíp trực đã hủy hoặc không còn tồn tại.");
    const location = dutyLocationInput(data.location);
    const previous = shift.location ?? "";
    if (location === previous) return;
    check(data.expectedLocation === previous, "Địa điểm vừa thay đổi. Mở lại kíp để xem bản mới.");
    if (location) shift.location = location;
    else delete shift.location;
    note(`Cập nhật địa điểm kíp ${shift.id}`);
  } else if (action === "addDutyMember") {
    const schedule = club.schedules.find(item => item.month === data.month);
    const shift = schedule?.shifts.find(item => item.id === data.shiftId);
    check(schedule && shift && !shift.cancelled, "Kíp trực đã hủy hoặc không còn tồn tại.");
    const published = isShiftPublished(schedule, shift);
    check(data.expectedPublished === undefined || data.expectedPublished === published,
      "Trạng thái công bố vừa thay đổi. Mở lại kíp để thử lại.");
    if (isDutyReportShift(schedule, shift)) requireDutyResultChange(shift.date);
    const result = data.result ?? "unverified";
    check(result === "unverified" || result === "completed", "Kết quả trực không hợp lệ.");
    check(published || result === "unverified", "Công bố kíp trước khi ghi nhận đã trực.");
    const member = club.members.find(item => item.id === data.memberId && item.active && isRosterMember(item) &&
      (!shift.slot || canAssignDutyMember(item, shift.date)));
    check(member, "Chọn thành viên đang hoạt động.");
    check(!shift.assignments.some(a => a.memberId === member.id), "Thành viên đã có trong kíp này.");
    if (shift.slot && !published) {
      const capacity = shiftCapacity(shift);
      check(shift.assignments.length < capacity, `Kíp này đã đủ ${capacity === 1 ? "một" : capacity} người.`);
    }
    if (shift.date >= dutyRegistrationStart) {
      const error = dutyPlacementError(club, member.id, shift);
      check(!error, error ?? "");
    }
    shift.assignments.push({ memberId: member.id, manual: true, result,
      ...(result === "completed" ? { attendanceVerifiedByAdmin: true } : {}) });
    const description = result === "completed" ? "Thêm và ghi nhận đã trực kíp" : "Thêm người vào kíp";
    note(`${description} ${shift.id}: ${member.name}`);
  } else if (action === "setDutyPeriodCancellation") {
    const { scope, date, cancelled } = data;
    check((scope === "day" || scope === "week") && typeof date === "string" && validDate(date) &&
      (scope === "day" || weekId(date) === date) && typeof cancelled === "boolean", "Chọn ngày hoặc tuần trực hợp lệ.");
    const week = weekId(date);
    const field = scope === "week" ? "weeks" : "dates";
    const current = club.dutyCancellations ?? { dates: [], weeks: [] };
    if (current[field].includes(date) === cancelled) return;
    const next = { ...current, [field]: cancelled ? [...current[field], date] : current[field].filter(item => item !== date) };
    const updated = { ...club, dutyCancellations: next };
    const inScope = (shift: Shift) => scope === "week" ? weekId(shift.date) === week : shift.date === date;
    const changes = club.schedules.flatMap(schedule => schedule.shifts.filter(shift => inScope(shift) &&
      (cancelled ? !shift.cancelled : shift.cancelledByDutyPeriod && !isDutyDateBlocked(updated, shift.date)))
      .map(shift => ({ schedule, shift })));
    if (changes.some(({ schedule, shift }) => isDutyReportShift(schedule, shift))) requireDutyResultChange(date);
    const now = new Date();
    const label = scope === "week" ? `tuần từ ${dateLabel(week, true)}` : `ngày ${dateLabel(date, true)}`;
    if (cancelled) {
      for (const { shift } of changes) {
        cancelDutyShift(shift, `BĐH hủy lịch trực ${label}`, now);
        shift.cancelledByDutyPeriod = true;
      }
    } else {
      const restored = changes.map(({ shift }) => ({ shift, snapshot: dutyRestoreSnapshot(club, shift) }));
      for (const { shift, snapshot } of restored) restoreDutyShift(shift, snapshot);
      removeInactiveDutyAssignments(club, now);
    }
    if (next.dates.length || next.weeks.length) club.dutyCancellations = next;
    else delete club.dutyCancellations;
    if (!cancelled && club.dutySignupWeeks?.[week])
      ensureDutySignupSlots(club, week, shift => inScope(shift) && isUpcomingShift(shift, now));
    note(`${cancelled ? "Hủy" : "Khôi phục"} lịch trực ${label} · ${changes.length} kíp`);
  } else if (action === "cancelShift" || action === "restoreShift") {
    const schedule = club.schedules.find((s) => s.month === data.month),
      shift = schedule?.shifts.find((t) => t.id === data.shiftId);
    check(schedule && shift, "Không tìm thấy kíp trực.");
    if (isDutyReportShift(schedule, shift)) requireDutyResultChange(shift.date);
    if (action === "cancelShift") {
      check(!shift.cancelled, "Kíp này đã hủy.");
      cancelDutyShift(shift, str(data.reason, 500) || "BĐH hủy kíp trực");
      note(`Hủy cả kíp ${shift.id}: ${shift.cancelReason}`);
    } else {
      check(!isDutyDateBlocked(club, shift.date), "Khôi phục lịch trực theo ngày hoặc tuần trước khi khôi phục kíp.");
      restoreDutyShift(shift, dutyRestoreSnapshot(club, shift));
      removeInactiveDutyAssignments(club);
      note(`Khôi phục cả kíp ${shift.id}`);
    }
  } else if (action === "shift") {
    const s = club.schedules.find((s) => s.month === data.month);
    const shift = s?.shifts.find((s) => s.id === data.shiftId);
    check(s && shift, "Không tìm thấy kíp trực.");
    check(
      !shift.cancelled,
      "Kíp đã hủy. Khôi phục kíp trước khi sửa phân công hoặc kết quả.",
    );
    if (data.remove) {
      check(!isShiftPublished(s, shift) && !shift.wasPublished && !shift.withdrawnOn, "Chỉ bỏ kíp chưa từng công bố.");
      s.shifts = s.shifts.filter((t) => t.id !== shift.id);
      note(`Bỏ kíp ${shift.id}`);
      return;
    }
    if (data.result !== undefined || data.late !== undefined ||
        (data.replacementId !== undefined && isDutyReportShift(s, shift))) {
      requireDutyResultChange(shift.date);
    }
    const position = Number(data.position);
    const adminIds = adminMemberIds(club);
    // Current clients address the visible roster. Older callers without an
    // assignment ID still address the original positions in storage.
    const assignments = data.assignmentMemberId === undefined
      ? shift.assignments : rosterAssignments(shift.assignments, adminIds);
    check(
      Number.isInteger(position) && position >= 0 && position < Math.max(shiftCapacity(shift), assignments.length),
      "Vị trí không hợp lệ.",
    );
    let a = assignments[position];
    check(!a || !adminIds.has(a.memberId), "Phân công trực dành cho tài khoản thành viên.");
    if (data.assignmentMemberId !== undefined) {
      check((a?.memberId ?? null) === data.assignmentMemberId, "Phân công vừa thay đổi. Mở lại kíp để thử lại.");
    }
    if (data.replacementId !== undefined) {
      check(!shift.draft || canEditDutyDraft(shift, new Date(), adminIds) ||
        canReplanDutyShift(s, shift, adminIds) || a?.manual, "Công bố lại kíp trước khi đổi người đã xác minh.");
      const replacement = club.members.find(
        (m) => m.id === data.replacementId && canAssignDutyMember(m, shift.date),
      );
      check(
        replacement,
        "Thành viên chưa hoạt động vào ngày trực.",
      );
      if (!a && shift.slot) {
        const capacity = shiftCapacity(shift);
        check(shift.assignments.length < capacity, `Kíp này đã đủ ${capacity === 1 ? "một" : capacity} người.`);
      }
      if (shift.date >= dutyRegistrationStart && a?.memberId !== replacement.id) {
        const error = dutyPlacementError(club, replacement.id, shift);
        check(!error, error ?? "");
      }
      check(
        !shift.assignments.some(
          (other, i) => i !== position && other.memberId === replacement.id,
        ),
        "Thành viên đã có trong kíp này.",
      );
      const availability = availabilityForDuty(club, replacement, shift.date, shift.period, shift);
      check(shift.slot || availability.available, "Thành viên không rảnh trong kíp này theo dữ liệu hiện tại.");
      if (a) {
        if (a.memberId !== replacement.id) {
          delete a.selfRegistered;
          delete a.recap;
          delete a.firstEvidenceSubmittedAt;
          delete a.missedDutySubmissions;
          delete a.lateSetByAdmin;
        }
        a.originalId ??= a.memberId;
        if (shift.slot) a.manual = true;
        a.memberId = replacement.id;
        a.result = "unverified";
        delete a.attendanceVerifiedByAdmin;
        a.late = false;
        a.note = "";
        a.availabilityNote = availability.note;
      } else {
        a = {
          memberId: replacement.id,
          ...(shift.slot ? { manual: true } : {}),
          result: "unverified",
          late: false,
          availabilityNote: availability.note,
        };
        shift.assignments.push(a);
      }
      note(`Đổi người kíp ${shift.id}: ${replacement.name}`);
    }
    if (data.result !== undefined) {
      check(isShiftPublished(s, shift), "Công bố kíp trước khi ghi nhận kết quả.");
      check(a, "Kíp chưa có người.");
      check(
        [
          "unverified",
          "completed",
          "unexcused",
          "excused",
          "cancelled",
        ].includes(data.result),
        "Kết quả không hợp lệ.",
      );
      a.result = data.result as DutyResult;
      if (a.result !== "completed") delete a.attendanceVerifiedByAdmin;
      if (["unexcused", "excused", "cancelled"].includes(a.result)) {
        a.late = false;
      }
      note(`Xác minh kíp ${shift.id}: ${data.result}`);
    }
    if (data.late !== undefined) {
      check(
        isShiftPublished(s, shift) && a,
        "Công bố lịch và phân người trước khi ghi nhận đến muộn.",
      );
      check(typeof data.late === "boolean", "Ô đến muộn không hợp lệ.");
      check(
        !data.late || !["unexcused", "excused", "cancelled"].includes(a.result),
        "Người vắng hoặc kíp đã hủy không ghi nhận đến muộn.",
      );
      a.late = data.late;
      a.lateSetByAdmin = true;
      note(`Ghi nhận đến muộn kíp ${shift.id}: ${data.late ? "Có" : "Không"}`);
    }
    if (data.note !== undefined) {
      check(a, "Kíp chưa có người.");
      a.note = str(data.note, 1000);
      note(`Cập nhật ghi chú kíp ${shift.id}`);
    }
    if (data.result === "completed" && a) return {
      approveDutyEvidence: { shiftId: shift.id, memberId: a.memberId, reviewerId: me.id, at: Date.now() },
    };
  } else if (action === "member") {
    let m = data.memberId ? getMember() : null;
    const administrator = isDesignatedAdministrator(club, m);
    if (data.role !== undefined && data.role !== (administrator ? "admin" : "member"))
      throw new AuthError("Quyền Quản trị viên thuộc tài khoản đã được chỉ định.", 403);
    const { position, academicUnit } = data;
    check(position === undefined || position === "" || isMemberPosition(position), "Chức vụ không hợp lệ.");
    check(!isMemberPosition(position) || !administrator, "Chức vụ này chỉ dành cho tài khoản thành viên.");
    check(academicUnit === undefined || academicUnit === "" || isHustAcademicUnit(academicUnit), "Trường/Khoa không hợp lệ.");
    let selection: unknown = data.committees;
    if (selection === undefined && data.committee !== undefined) {
      // A single-select client cannot safely edit a profile with multiple committees.
      check(!m || memberCommittees(m).length <= 1, "Thành viên thuộc nhiều ban. Vui lòng tải lại trang để chỉnh sửa.");
      selection = data.committee === "" ? [] : [data.committee];
    }
    check(selection === undefined || (Array.isArray(selection) && selection.every(isCommitteeKind)), "Ban của thành viên không hợp lệ.");
    if (!m) {
      const studentId = str(data.studentId, 30),
        name = str(data.name, 100);
      checkStudentId(studentId);
      check(!club.members.some((existing) => existing.needsStudentId && personKey(existing.name) === personKey(name)), "Tên này đã có hồ sơ chờ MSSV. Hãy bổ sung MSSV tại hồ sơ hiện có.");
      check(
        name.length > 1 && /^[a-zA-Z0-9._-]{3,30}$/.test(studentId),
        "Nhập MSSV và họ tên hợp lệ.",
      );
      check(
        !club.members.some(
          (m) => m.studentId.toLowerCase() === studentId.toLowerCase(),
        ),
        "MSSV đã tồn tại.",
      );
      m = {
        id: uid(),
        name,
        studentId,
        email: str(data.email, 200),
        role: "member",
        active: true,
        joined: today(),
        availability: [],
        extraDuties: false,
      };
      club.members.push(m);
    } else {
      if (
        data.studentId !== undefined &&
        str(data.studentId, 30) !== m.studentId
      ) {
        const studentId = str(data.studentId, 30);
        checkStudentId(studentId);
        check(
          /^[a-zA-Z0-9._-]{3,30}$/.test(studentId),
          "MSSV cần có 3–30 ký tự hợp lệ.",
        );
        check(
          !club.members.some(
            (other) =>
              other.id !== data.memberId &&
              other.studentId.toLowerCase() === studentId.toLowerCase(),
          ),
          "MSSV đã tồn tại.",
        );
        m.studentId = studentId;
        m.needsStudentId = false;
      }
      if (data.name && !administrator) m.name = str(data.name, 100);
      if (data.email !== undefined) m.email = str(data.email, 200);
      if (data.active !== undefined && !!data.active !== m.active) {
        check(
          m.userId !== club.ownerId,
          "Không thể ngừng hoạt động tài khoản chủ quản trị.",
        );
        if (!data.active) {
          endSharingForMember(club, m.id);
          dropMemberFromGames(club, m.id);
        }
        setMemberActive(m, !!data.active);
        if (!m.active) removeInactiveDutyAssignments(club);
      }
    }
    if (administrator || position === "") delete m.position;
    else if (isMemberPosition(position)) m.position = position;
    if (academicUnit === "") delete m.academicUnit;
    else if (isHustAcademicUnit(academicUnit)) m.academicUnit = academicUnit;
    if (selection !== undefined) {
      const selected = committeeKinds.filter(kind => selection.includes(kind));
      recordExecutiveCommitteeChange(m, selected, today());
      delete m.committee;
      delete m.committees;
      if (selected.length === 1) m.committee = selected[0];
      if (selected.length > 1) m.committees = selected;
    }
    if (data.extraDuties !== undefined) m.extraDuties = !!data.extraDuties;
    if (data.availability) {
      check(
        Array.isArray(data.availability) &&
          data.availability.every((x: unknown) =>
            /^[0-6]-(am|pm)$/.test(String(x)),
          ),
        "Lịch rảnh không hợp lệ.",
      );
      setProfileAvailability(club, m, [...new Set<string>(data.availability)]);
    }
    syncWeeks(club);
    note(`Cập nhật thành viên ${m.name}`);
  } else if (action === "activateAvailabilityDetails") {
    const capacity = getCapacity();
    const dataset = club.availabilityDataset;
    check(dataset?.rows.length, "Chưa có file lịch rảnh chi tiết.");
    check(
      /^\d{4}-(0[1-9]|1[0-2])$/.test(data.month),
      "Tháng xếp lịch không hợp lệ.",
    );
    check(
      !club.schedules.find((s) => s.month === data.month)?.published,
      "Tháng này đã có lịch công bố. Không thể thay bằng bản nháp.",
    );
    const settings: AvailabilitySettings = {
      anchorDate: str(data.anchorDate, 10),
      anchorWeek: Number(data.anchorWeek),
      startDate: str(data.startDate, 10),
      amStart: str(data.amStart, 5),
      amEnd: str(data.amEnd, 5),
      pmStart: str(data.pmStart, 5),
      pmEnd: str(data.pmEnd, 5),
      allowedLateMinutes: Number(data.allowedLateMinutes),
      ignoreSourceNotes: true,
    };
    check(
      validDate(settings.anchorDate) && validDate(settings.startDate),
      "Mốc tuần học và ngày bắt đầu trực không hợp lệ.",
    );
    check(
      Number.isInteger(settings.anchorWeek) &&
        settings.anchorWeek >= 1 &&
        settings.anchorWeek <= 53,
      "Số tuần học phải từ 1–53.",
    );
    check(
      Number.isInteger(settings.allowedLateMinutes) &&
        settings.allowedLateMinutes >= 0 &&
        settings.allowedLateMinutes <= 60,
      "Mức đến muộn cho phép cần từ 0–60 phút.",
    );
    check(
      clockMinutes(settings.amStart) < clockMinutes(settings.amEnd) &&
        clockMinutes(settings.amEnd) <= clockMinutes(settings.pmStart) &&
        clockMinutes(settings.pmStart) < clockMinutes(settings.pmEnd),
      "Khung giờ kíp sáng và chiều không hợp lệ.",
    );
    validateDetailRows(dataset.rows, settings);
    const links: Record<string, string> = {};
    for (const row of dataset.rows) {
      const key = personKey(row.name);
      if (links[key]) continue;
      const linked = dataset.memberLinks?.[key];
      let member = linked
        ? club.members.find((m) => m.id === linked)
        : undefined;
      if (!member) {
        const matches = club.members.filter((m) => personKey(m.name) === key);
        check(
          matches.length <= 1,
          `Có nhiều hồ sơ trùng tên ${row.name}. BĐH cần phân biệt trước khi áp dụng.`,
        );
        member = matches[0];
      }
      if (!member) {
        member = {
          id: uid(),
          name: row.name,
          studentId: "",
          role: "member",
          active: true,
          joined: today(),
          availability: [],
          extraDuties: false,
          needsStudentId: true,
        };
        club.members.push(member);
      }
      links[key] = member.id;
    }
    dataset.settings = settings;
    dataset.memberLinks = links;
    club.activeAvailabilityDataset = structuredClone(dataset);
    syncProfileTicks(club, club.activeAvailabilityDataset, new Set(Object.values(links)));
    club.availabilityVersion = new Date().toISOString();
    syncWeeks(club);
    const draft = makeSchedule(club, data.month, capacity);
    club.peoplePerShift = capacity;
    club.schedules = club.schedules.filter((s) => s.month !== data.month);
    club.schedules.push(draft);
    note(
      `Áp dụng lịch rảnh theo tuần học từ ${settings.startDate}; ${Object.keys(links).length} người; cho phép đến muộn ${settings.allowedLateMinutes} phút`,
    );
  } else if (action === "importAvailabilityDetails") {
    check(
      Array.isArray(data.rows) &&
        data.rows.length > 0 &&
        data.rows.length <= 5000,
      "File cần có 1–5.000 dòng lịch rảnh.",
    );
    const rows: AvailabilityDetail[] = data.rows.map(
      (row: Record<string, unknown>) => {
        check(row && typeof row === "object", "Dòng lịch rảnh không hợp lệ.");
        const sourceRow = Number(row.sourceRow);
        check(
          Number.isInteger(sourceRow) && sourceRow >= 2 && sourceRow <= 5001,
          "Số dòng nguồn không hợp lệ.",
        );
        const name = str(row.name, 100),
          day = str(row.day, 30),
          period = str(row.period, 100),
          weeks = str(row.weeks, 200);
        check(
          name.length >= 2 && day && period && weeks,
          `Dòng ${sourceRow} thiếu họ tên, thứ, buổi hoặc tuần học.`,
        );
        return {
          sourceRow,
          name,
          day,
          period,
          weeks,
          note: str(row.note, 1000),
        };
      },
    );
    const activeDataset = activeAvailabilityDatasetFor(club);
    if (activeDataset && !club.activeAvailabilityDataset)
      club.activeAvailabilityDataset = structuredClone(activeDataset);
    club.availabilityDataset = {
      filename: str(data.filename, 200) || "Lịch rảnh chi tiết.xlsx",
      importedAt: new Date().toISOString(),
      importedBy: me.name,
      rows,
    };
    if (data.syncProfiles && activeDataset?.settings) {
      syncAvailabilityProfiles(club, club.availabilityDataset);
    }
    note(
      `Nhập lịch rảnh chi tiết: ${rows.length} dòng; giữ nguyên điều kiện tuần học và khung giờ`,
    );
  } else if (action === "import") {
    check(
      Array.isArray(data.rows) &&
        data.rows.length > 0 &&
        data.rows.length <= 1500,
      "File phải có 1–1500 thành viên.",
    );
    const ids = new Set();
    if (data.kind === "availability")
      for (const m of club.members) m.availability = applyAvailabilityOverrides(m, []);
    for (const row of data.rows) {
      const studentId = str(row.studentId, 30),
        name = str(row.name, 100);
      checkStudentId(studentId);
      check(
        /^[a-zA-Z0-9._-]{3,30}$/.test(studentId) && name.length > 1,
        `Dòng MSSV ${studentId || "trống"} thiếu dữ liệu hợp lệ.`,
      );
      check(
        !ids.has(studentId.toLowerCase()),
        `MSSV ${studentId} bị trùng trong file.`,
      );
      ids.add(studentId.toLowerCase());
      let m = club.members.find(
        (m) => m.studentId.toLowerCase() === studentId.toLowerCase(),
      );
      if (!m) {
        check(!club.members.some((existing) => existing.needsStudentId && personKey(existing.name) === personKey(name)), `Hồ sơ ${name} đang chờ MSSV. Hãy bổ sung MSSV trong danh sách thành viên trước khi nhập file để giữ lịch trực hiện có.`);
        m = {
          id: uid(),
          studentId,
          name,
          email: str(row.email, 200),
          active: true,
          joined: today(),
          role: "member",
          availability: [],
          extraDuties: false,
        };
        club.members.push(m);
      }
      m.name = name;
      if (row.email) m.email = str(row.email, 200);
      if (data.kind === "availability") {
        check(
          Array.isArray(row.availability) &&
            row.availability.every((x: unknown) =>
              /^[0-6]-(am|pm)$/.test(String(x)),
            ),
          "Lịch rảnh không hợp lệ.",
        );
        m.availability = applyAvailabilityOverrides(m, row.availability);
        m.extraDuties = !!row.extraDuties;
      }
    }
    if (data.kind === "availability") {
      delete club.activeAvailabilityDataset;
      if (club.availabilityDataset) {
        delete club.availabilityDataset.settings;
        delete club.availabilityDataset.memberLinks;
      }
      club.availabilityVersion = new Date().toISOString();
    }
    syncWeeks(club);
    note(
      `Nhập ${data.rows.length} dòng ${data.kind === "availability" ? "lịch rảnh" : "thành viên"}`,
    );
  } else if (action === "settings") {
    if (data.name) club.name = str(data.name, 80);
    if (data.days) {
      check(
        Array.isArray(data.days) &&
          data.days.length > 0 &&
          data.days.every(
            (d: unknown) =>
              Number.isInteger(d) && Number(d) >= 0 && Number(d) < 7,
          ),
        "Chọn ngày trực hợp lệ.",
      );
      club.days = [...new Set<number>(data.days)];
    }
    if (data.rule) {
      const r = data.rule;
      check(
        /^\d{4}-(0[1-9]|1[0-2])$/.test(r.month),
        "Tháng áp dụng không hợp lệ.",
      );
      check(
        r.month >= today().slice(0, 7),
        "Chỉ đổi hệ số từ tháng hiện tại trở đi.",
      );
      const previousRule = rulesFor(club, r.month);
      const fixedAttendance = usesFixedAttendancePenalties(r.month);
      const B = fixedAttendance ? previousRule.B : r.B;
      const D = r.D ?? previousRule.D ?? 0;
      const E = r.E ?? previousRule.E;
      const F = r.month >= meetingSlipPolicyStartMonth ? r.F ?? previousRule.F : undefined;
      const monthlyMeetingBonus = r.monthlyMeetingBonus ?? previousRule.monthlyMeetingBonus;
      for (const value of [r.A, B, r.C, D, E, F ?? 0, monthlyMeetingBonus])
        check(
          Number.isFinite(value) && value >= 0 && value <= 100000,
          "Hệ số điểm phải là số không âm.",
        );
      if (r.executivePenaltyMultiplier !== undefined) {
        const value = r.executivePenaltyMultiplier;
        check(typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000,
          "Hệ số trừ điểm ban Điều hành phải từ 0 đến 100000.");
      }
      const executivePenaltyMultiplier = r.executivePenaltyMultiplier ??
        club.rules.find(rule => rule.month === r.month)?.executivePenaltyMultiplier;
      const previous = previousRule.activities ?? {};
      const activities: ActivityRates = { ...previous };
      for (const kind of activeRatedActivities(club)) {
        const value = r.activities?.[kind] ?? previous[kind] ?? 0;
        check(typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000,
          "Điểm mỗi lượt phải là số không âm, tối đa 100.000.");
        activities[kind] = value;
      }
      const rules = [...club.rules.filter(rule => rule.month !== r.month),
        { month: r.month, A: r.A, B, C: r.C, D, E, F, monthlyMeetingBonus, activities, committees: previousRule.committees, executivePenaltyMultiplier,
          ...(fixedAttendance ? { lateAttendancePenalty: D } : {}) }];
      check(!changesLockedWeeklyScores(club, rules, r.month, new Date()),
        "Hệ số này sẽ đổi điểm của tuần đã hết hạn 14 ngày. Chọn tháng áp dụng tiếp theo.");
      club.rules = rules;
    }
    note("Cập nhật cấu hình Đội");
  } else if (action === "activateOfficialRoster") {
    const dataset = activeAvailabilityDatasetFor(club);
    const ids = new Set(
      Object.values(dataset?.memberLinks ?? {}),
    );
    check(ids.size > 0, "Chưa có danh sách được ghép từ file lịch rảnh.");
    check(
      [...ids].every((id) => club.members.some((m) => m.id === id)),
      "Có hồ sơ trong file chưa được lưu.",
    );
    const penalty = Number(data.latePenalty);
    check(
      Number.isFinite(penalty) && penalty >= 0 && penalty <= 100000,
      "Mức trừ đi muộn không hợp lệ.",
    );
    if (club.demo) {
      const sampleIds = new Set(
        club.members
          .filter(
            (m) => m.id.startsWith("demo-") && !ids.has(m.id) && !m.userId,
          )
          .map((m) => m.id),
      );
      const sampleSchedules = club.schedules.filter(
        (s) =>
          !s.sourceFilename &&
          s.shifts.some((t) =>
            t.assignments.some((a) => sampleIds.has(a.memberId)),
          ),
      );
      club.demoArchive = {
        archivedAt: new Date().toISOString(),
        members: club.members.filter((m) => sampleIds.has(m.id)),
        weeks: club.weeks,
        schedules: sampleSchedules,
      };
      eraseSharingMembers(club, sampleIds);
      club.members = club.members.filter((m) => !sampleIds.has(m.id));
      eraseFeedbackMembers(club, sampleIds);
      club.weeks = [];
      club.schedules = club.schedules.filter(
        (s) => !sampleSchedules.includes(s),
      );
      club.demo = false;
      syncWeeks(club);
    }
    club.officialSince ??= new Date().toISOString();
    const months = new Set([
      today().slice(0, 7),
      dataset?.settings?.startDate.slice(0, 7) ??
        today().slice(0, 7),
    ]);
    for (const month of months) {
      const current = rulesFor(club, month);
      const executivePenaltyMultiplier = club.rules.find(rule => rule.month === month)?.executivePenaltyMultiplier;
      club.rules = club.rules.filter((r) => r.month !== month);
      club.rules.push({ ...current, month, D: penalty, executivePenaltyMultiplier });
    }
    note(
      `Đưa ${ids.size} thành viên từ file vào hệ thống chính thức; mức trừ đi muộn D=${penalty}`,
    );
  } else if (action === "demo") {
    check(
      !club.demo &&
        club.members.length === 1 &&
        club.members[0].userId === identity.userId &&
        !club.schedules.length &&
        club.weeks.every(
          (w) =>
            !w.closed && w.entries.every((e) => e.status === "unregistered"),
        ),
      "Chỉ nạp mẫu khi chưa có dữ liệu hoạt động.",
    );
    Object.assign(club, demoClub(club.ownerId, me));
    note("Nạp dữ liệu mẫu để trải nghiệm");
  } else if (action === "resetDemo") {
    check(club.demo, "Chỉ có thể xóa dữ liệu mẫu.");
    check(data.confirm === "BAT DAU", "Chưa xác nhận bắt đầu dữ liệu thật.");
    const real = createClub(club.ownerId);
    const linkedIds = new Set(
      Object.values(activeAvailabilityDatasetFor(club)?.memberLinks ?? {}),
    );
    real.members = [
      { ...me, joined: today(), availability: [] },
      ...club.members.filter(
        (m) => m.id !== me.id && (!!m.userId || linkedIds.has(m.id)),
      ),
    ];
    if (club.availabilityDataset)
      real.availabilityDataset = club.availabilityDataset;
    if (club.activeAvailabilityDataset)
      real.activeAvailabilityDataset = club.activeAvailabilityDataset;
    const remaining = new Set(real.members.map(member => member.id));
    const removed = new Set(club.members.filter(member => !remaining.has(member.id)).map(member => member.id));
    eraseFeedbackMembers(club, removed);
    eraseSharingMembers(club, removed);
    Object.assign(club, real);
    syncWeeks(club);
    note("Bắt đầu dữ liệu thật");
  } else throw new Error("Thao tác không được hỗ trợ.");
}
