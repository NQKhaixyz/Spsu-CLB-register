import { personKey } from "./availability";
import type { Assignment, AvailabilityDataset, Club, Member, Shift } from "./club";
import { eventPhotoId } from "./event-evidence";
import { bulletinAuthorId } from "./bulletin";
import { eraseFeedbackMembers } from "./feedback";
import { eraseSharingMembers } from "./sharing";
import { dropMemberFromGames } from "./games";
import { eraseCityMember } from "./nhip-pho";
import type { LockedShare } from "./sharing-types";

export function canDeleteMember(club: Club, admin: Member, target: Member) {
  return admin.active && admin.role === "admin" && target.id !== admin.id &&
    target.userId !== club.ownerId;
}

type MemberHistory = Partial<Pick<Club,
  "members" | "weeks" | "schedules" | "events" | "activityRegistrations" | "manualActivities" | "pointDeductions"
>> & { shifts?: Shift[]; registrations?: Club["activityRegistrations"] };

function dropAssignments(shift: Shift, id: string) {
  function clean(rows: Assignment[]) {
    return rows.filter(row => row.memberId !== id).map(row => {
      if (row.originalId === id) delete row.originalId;
      return row;
    });
  }
  shift.assignments = clean(shift.assignments);
  if (shift.cancellationSnapshot) shift.cancellationSnapshot = clean(shift.cancellationSnapshot);
}

function removeFromHistory(history: MemberHistory, id: string, eventPhotos: Set<string>) {
  if (history.members) history.members = history.members.filter(member => member.id !== id);
  for (const week of history.weeks ?? []) {
    week.entries = week.entries.filter(entry => entry.memberId !== id);
    if (week.closingSnapshot) {
      week.closingSnapshot.before = week.closingSnapshot.before.filter(entry => entry.memberId !== id);
      week.closingSnapshot.after = week.closingSnapshot.after.filter(entry => entry.memberId !== id);
    }
  }
  for (const shift of history.shifts ?? []) dropAssignments(shift, id);
  for (const schedule of history.schedules ?? []) {
    for (const shift of schedule.shifts) dropAssignments(shift, id);
  }
  for (const event of history.events ?? []) {
    if (event.createdBy === id) event.createdBy = "";
    if (event.supportMemberIds) event.supportMemberIds = event.supportMemberIds.filter(memberId => memberId !== id);
  }
  for (const field of ["activityRegistrations", "registrations"] as const) {
    if (!history[field]) continue;
    history[field] = history[field].filter(row => {
      if (row.memberId === id) {
        if (row.evidence && !row.evidence.linkUrl && eventPhotoId.test(row.evidence.id)) eventPhotos.add(row.evidence.id);
        return false;
      }
      if (row.reviewedBy === id) delete row.reviewedBy;
      return true;
    });
  }
  if (history.manualActivities) {
    history.manualActivities = history.manualActivities.filter(row => row.memberId !== id);
    for (const row of history.manualActivities) {
      if (row.updatedBy === id) row.updatedBy = "";
    }
  }
  if (history.pointDeductions) {
    history.pointDeductions = history.pointDeductions.filter(row => row.memberId !== id);
    for (const row of history.pointDeductions) {
      if (row.createdBy === id) row.createdBy = "";
      if (row.cancelledBy === id) delete row.cancelledBy;
    }
  }
}

type WeekArchive = MemberHistory & { active?: MemberHistory | null; demoArchive?: MemberHistory | null; lockedShares?: LockedShare[] };

export function scrubWeekArchive(archive: WeekArchive, memberId: string, eventPhotos: Set<string>) {
  removeFromHistory(archive, memberId, eventPhotos);
  if (archive.active) removeFromHistory(archive.active, memberId, eventPhotos);
  if (archive.demoArchive) removeFromHistory(archive.demoArchive, memberId, eventPhotos);
  if (archive.lockedShares) archive.lockedShares = archive.lockedShares
    .filter(row => row.sourceMemberId !== memberId)
    .map(row => ({ ...row, memberIds: row.memberIds.filter(id => id !== memberId) }))
    .filter(row => row.memberIds.length);
}

function removeAvailability(dataset: AvailabilityDataset, member: Member, uniqueName: boolean) {
  const links = dataset.memberLinks ?? {};
  const names = new Set(Object.entries(links).filter(([, id]) => id === member.id).map(([name]) => name));
  const name = personKey(member.name);
  if (uniqueName && !links[name]) names.add(name);
  dataset.rows = dataset.rows.filter(row => !names.has(personKey(row.name)));
  for (const key of names) delete links[key];
  if (dataset.importedBy && names.has(personKey(dataset.importedBy))) dataset.importedBy = "";
}

function personalTokens(member: Member, uniqueName: boolean) {
  const identifiers = [member.id, member.studentId, member.email, member.loginName, member.userId]
    .filter((value): value is string => !!value && value.length > 2);
  if (uniqueName && member.name.length >= 2) identifiers.push(member.name);
  return identifiers.map(value => personKey(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

export function eraseMemberData(club: Club, admin: Member, member: Member) {
  const sameName = [...club.members, ...(club.demoArchive?.members ?? [])].some(other =>
    other.id !== member.id && personKey(other.name) === personKey(member.name),
  );
  const eventPhotos = new Set<string>();
  eraseSharingMembers(club, new Set([member.id]));
  dropMemberFromGames(club, member.id, true);
  eraseCityMember(club.cityGame, member.id);
  if (club.monthlyCreditUses) club.monthlyCreditUses = club.monthlyCreditUses.filter(use => use.memberId !== member.id);
  if (club.monthlyCreditAwards) club.monthlyCreditAwards = club.monthlyCreditAwards.filter(award => award.memberId !== member.id);
  if (club.decemberCreditReset) club.decemberCreditReset.awards = club.decemberCreditReset.awards.filter(award => award.memberId !== member.id);
  for (const form of club.forms ?? []) {
    if (form.authorId === member.id) {
      delete form.authorId;
      form.responses.forEach(response => { delete response.emailJob; });
    }
    form.recipients = form.recipients.filter(id => id !== member.id);
    form.responses = form.responses.filter(response => response.memberId !== member.id);
    form.sessions = form.sessions?.filter(session => session.memberId !== member.id);
  }
  for (const assignment of club.clubAssignments ?? []) {
    if (assignment.assignedBy === member.id) delete assignment.assignedBy;
    assignment.recipients = assignment.recipients.filter(id => id !== member.id);
    assignment.graders = assignment.graders?.filter(id => id !== member.id);
    const rule = assignment.activityRule;
    if (rule) {
      rule.lateExempt = rule.lateExempt.filter(id => id !== member.id);
      rule.missingExempt = rule.missingExempt.filter(id => id !== member.id);
      if (rule.resubmit) rule.resubmit = rule.resubmit.filter(id => id !== member.id);
    }
    assignment.submissions = assignment.submissions.filter(response => response.memberId !== member.id);
    assignment.drafts = assignment.drafts?.filter(response => response.memberId !== member.id);
    assignment.gradeDrafts = assignment.gradeDrafts?.filter(grade => grade.memberId !== member.id);
    assignment.revisionRequests = assignment.revisionRequests?.filter(request => request.memberId !== member.id);
    if (assignment.grades) assignment.grades = assignment.grades.filter(grade => grade.memberId !== member.id).map(grade => {
      if (grade.returnedBy === member.id) delete grade.returnedBy;
      return grade;
    });
  }
  if (club.assignmentActivityRecords) {
    club.assignmentActivityRecords = club.assignmentActivityRecords.filter(row => row.memberId !== member.id);
    for (const record of club.assignmentActivityRecords)
      for (const change of record.history) if (change.reviewerId === member.id) change.reviewerId = "";
  }
  if (club.monthlyScoreAdjustments) club.monthlyScoreAdjustments = club.monthlyScoreAdjustments.filter(row => row.memberId !== member.id);
  const bulletinScores = club.bulletinMonthScores;
  if (bulletinScores) {
    for (const [month, results] of Object.entries(bulletinScores)) {
      bulletinScores[month] = results.filter(row => row.memberId !== member.id);
    }
  }
  removeFromHistory(club, member.id, eventPhotos);
  eraseFeedbackMembers(club, new Set([member.id]));
  if (club.dismissedNoticeIds) delete club.dismissedNoticeIds[member.id];
  for (const notice of club.eventAnnouncements ?? []) {
    if (notice.readBy) notice.readBy = notice.readBy.filter(id => id !== member.id);
  }
  if (club.activityNotices) {
    club.activityNotices = club.activityNotices.filter(item => item.memberId !== member.id).map(item =>
      item.actorId === member.id ? { ...item, actorId: undefined } : item);
  }
  if (club.directNotices) {
    club.directNotices = club.directNotices.filter(item => item.actorId !== member.id).map(item => ({
      ...item, recipients: item.recipients.filter(id => id !== member.id),
      readBy: item.readBy?.filter(id => id !== member.id),
    })).filter(item => item.recipients.length);
  }
  if (club.bulletinPosts) club.bulletinPosts = club.bulletinPosts.filter(post => bulletinAuthorId(club, post) !== member.id);
  if (club.bulletinUploads) club.bulletinUploads = club.bulletinUploads.filter(upload => upload.uploaderId !== member.id);
  for (const post of club.bulletinPosts ?? []) {
    if (post.likedBy) post.likedBy = post.likedBy.filter(id => id !== member.id);
    if (post.savedBy) post.savedBy = post.savedBy.filter(id => id !== member.id);
    if (post.notice?.readBy) post.notice.readBy = post.notice.readBy.filter(id => id !== member.id);
    if (post.notice?.confirmedBy) post.notice.confirmedBy = post.notice.confirmedBy.filter(id => id !== member.id);
    if (post.comments) {
      const removed = new Set(post.comments.filter(comment => comment.memberId === member.id).map(comment => comment.id));
      post.comments = post.comments.filter(comment => !removed.has(comment.id));
      for (const comment of post.comments) {
        if (comment.likedBy) comment.likedBy = comment.likedBy.filter(id => id !== member.id);
        if (comment.replyTo && removed.has(comment.replyTo)) delete comment.replyTo;
      }
    }
  }
  if (club.demoArchive) removeFromHistory(club.demoArchive, member.id, eventPhotos);
  for (const dataset of new Set([club.availabilityDataset, club.activeAvailabilityDataset])) {
    if (dataset) removeAvailability(dataset, member, !sameName);
  }
  const tokens = personalTokens(member, !sameName);
  const identifiesMember = tokens.length ? new RegExp(`(^|[^\\p{L}\\p{N}])(?:${tokens.join("|")})(?=$|[^\\p{L}\\p{N}])`, "u") : null;
  club.logs = club.logs.filter(log => log.actorId !== member.id &&
    !identifiesMember?.test(personKey(log.actor + " " + log.text)));
  club.logs.unshift({ at: new Date().toISOString(), actor: admin.name, actorId: admin.id, text: "Xóa vĩnh viễn một hồ sơ thành viên và dữ liệu liên quan." });
  club.logs = club.logs.slice(0, 2000);
  if (member.userId === "native:test-member") club.testAccountsDisabled = true;
  return eventPhotos;
}
