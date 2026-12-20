import { eventScheduleLabel } from "./activity";
import { bulletinAuthorId, isBulletinConfirmed, isBulletinPublished, type BulletinPost } from "./bulletin";
import { dutyLocationFor, isRosterMember, isShiftPublished, today, weekId, type Club, type Member } from "./club";
import { legacyEventNoticeScore } from "./event-notice-score";
import { gameChatMentionsMember, isRetainedChatMessage } from "./game-chat";
import {
  canReceiveDirectNotice, isNoticeId, noticeBodyLimit, noticeTitleLimit,
  type ActivityNoticeDraft, type WorkspaceNotification,
} from "./notification-types";

export function workspaceNotificationsFor(club: Club, viewerId: string, now = Date.now()): WorkspaceNotification[] {
  const viewer = club.members.find(member => member.id === viewerId && member.active);
  if (!viewer) return [];
  const notifications: WorkspaceNotification[] = [];
  for (const post of club.bulletinPosts ?? []) {
    const notice = post.notice;
    if (!notice || notice.appearsAt > now || !isBulletinPublished(post, now) ||
      viewer.joined > today(new Date(notice.appearsAt))) continue;
    const actorId = bulletinAuthorId(club, post);
    if (actorId === viewerId) continue;
    const confirmed = isBulletinConfirmed(post, viewerId) ? true : undefined;
    notifications.push({ id: notice.id, createdAt: notice.appearsAt, actorId, confirmed,
      read: confirmed || notice.readBy?.includes(viewerId) ? true : undefined, kind: "bulletin", postId: post.id, postTitle: post.title });
  }
  for (const { recipients, readBy, audience: _audience, ...notice } of club.directNotices ?? []) {
    if (!recipients.includes(viewerId)) continue;
    notifications.push({ ...notice, kind: "direct", read: readBy?.includes(viewerId) ? true : undefined });
  }
  for (const message of club.games?.chat ?? []) {
    if (message.at > now || !isRetainedChatMessage(message, now) ||
      !gameChatMentionsMember(message, viewerId) || viewer.joined > today(new Date(message.at))) continue;
    notifications.push({
      id: message.id,
      createdAt: message.at,
      actorId: message.memberId,
      read: message.mentionReadBy?.includes(viewerId) ? true : undefined,
      kind: "chat",
      title: message.mentions?.some(mention => !mention.memberId) ? "@ALL trong Chat" : "Bạn được nhắc trong Chat",
      body: message.text,
    });
  }
  const events = new Map(club.events?.map(event => [event.id, event]));
  for (const { id, eventId, createdAt, readBy } of club.eventAnnouncements ?? []) {
    const event = events.get(eventId);
    if (!event || createdAt > now || viewer.joined > today(new Date(createdAt))) continue;
    notifications.push({ id, createdAt, actorId: event.createdBy, read: readBy?.includes(viewerId) ? true : undefined,
      kind: "activity", title: "Sự kiện mới · " + event.name,
      body: [eventScheduleLabel(event), event.location, event.dailyQuestEvent ? event.description : undefined].filter(Boolean).join("\n"),
      target: { area: "event", eventId } });
  }
  const roster = isRosterMember(viewer);
  for (const { memberId, ...notice } of club.activityNotices ?? []) {
    if (memberId !== viewerId || notice.createdAt > now) continue;
    if (!roster && !(notice.kind === "activity" && notice.target.area === "duty" && notice.target.swapRequestId)) continue;
    if (notice.kind === "score" && notice.eventId && !events.has(notice.eventId)) continue;
    if (notice.kind !== "duty") {
      if (notice.kind === "activity" && notice.target.area === "event") {
        const event = events.get(notice.target.eventId);
        if (!event) continue;
        if (!notice.eventScore && notice.title === "Kết quả sự kiện đã cập nhật") {
          const eventScore = legacyEventNoticeScore(club, event, memberId, notice.body);
          if (eventScore) {
            notifications.push({ ...notice, title: "Sự kiện đã duyệt", eventScore });
            continue;
          }
        }
      }
      notifications.push(notice);
      continue;
    }
    const { month, hours, ...details } = notice;
    const schedule = club.schedules.find(item => item.month === month);
    const shift = schedule?.shifts.find(item => item.id === details.shiftId);
    // Earlier assignments did not store a time snapshot.
    const entry = hours ?? (schedule && shift && !shift.cancelled && isShiftPublished(schedule, shift) &&
      shift.assignments.some(item => item.memberId === viewerId && item.result !== "cancelled") ? shift : undefined);
    if (!entry) continue;
    const { date, period, slot, startTime, endTime } = entry;
    const location = hours ? hours.location : shift && dutyLocationFor(club, shift);
    notifications.push({ ...details, week: weekId(date), date, period, ...(slot ? { slot } : {}),
      startTime, endTime, ...(location ? { location } : {}) });
  }
  return notifications;
}

export function removeEventNotices(club: Club, eventId: string) {
  const removed = new Set<string>();
  if (club.eventAnnouncements) club.eventAnnouncements = club.eventAnnouncements.filter(notice => {
    if (notice.eventId !== eventId) return true;
    removed.add(notice.id);
    return false;
  });
  if (club.activityNotices) club.activityNotices = club.activityNotices.filter(notice => {
    const matches = notice.kind === "score" ? notice.eventId === eventId
      : notice.kind === "activity" && notice.target.area === "event" && notice.target.eventId === eventId;
    if (matches) removed.add(notice.id);
    return !matches;
  });
  if (!removed.size || !club.dismissedNoticeIds) return;
  for (const [memberId, ids] of Object.entries(club.dismissedNoticeIds)) {
    club.dismissedNoticeIds[memberId] = ids.filter(id => !removed.has(id));
  }
}

function withReader(readBy: string[] | undefined, memberId: string) {
  return readBy?.includes(memberId) ? readBy : [...(readBy ?? []), memberId];
}

export function confirmBulletinNotice(post: BulletinPost, memberId: string) {
  if (!post.notice) return;
  post.notice.confirmedBy = withReader(post.notice.confirmedBy, memberId);
  post.notice.readBy = withReader(post.notice.readBy, memberId);
}

export function readWorkspaceNotifications(club: Club, viewerId: string, ids: ReadonlySet<string>) {
  for (const { notice } of club.bulletinPosts ?? []) {
    if (notice && ids.has(notice.id)) notice.readBy = withReader(notice.readBy, viewerId);
  }
  for (const notice of club.eventAnnouncements ?? []) {
    if (ids.has(notice.id)) notice.readBy = withReader(notice.readBy, viewerId);
  }
  for (const notice of club.directNotices ?? []) {
    if (ids.has(notice.id) && notice.recipients.includes(viewerId)) notice.readBy = withReader(notice.readBy, viewerId);
  }
  for (const notice of club.activityNotices ?? []) {
    if (ids.has(notice.id) && notice.memberId === viewerId) notice.read = true;
  }
  for (const message of club.games?.chat ?? []) {
    if (ids.has(message.id) && gameChatMentionsMember(message, viewerId)) {
      message.mentionReadBy = withReader(message.mentionReadBy, viewerId);
    }
  }
}

export function markWorkspaceNotificationRead(club: Club, viewerId: string, id: string, now = Date.now()) {
  if (!workspaceNotificationsFor(club, viewerId, now).some(item => item.id === id)) return false;
  readWorkspaceNotifications(club, viewerId, new Set([id]));
  return true;
}

export function appendActivityNotices(club: Club, actorId: string | undefined, items: ActivityNoticeDraft[], createdAt: number) {
  if (!items.length) return;
  (club.activityNotices ??= []).unshift(...items.map(item => ({ ...item, id: crypto.randomUUID(), actorId, createdAt })));
}

export function sendDirectNotice(club: Club, admin: Member, data: Record<string, unknown>, createdAt = Date.now()) {
  if (!admin.active || admin.role !== "admin") throw new Error("Chỉ BĐH được gửi thông báo trực tiếp");
  if (!isNoticeId(data.id)) throw new Error("Mã thông báo không hợp lệ");
  const id = data.id.toLowerCase();
  const title = typeof data.title === "string" ? data.title.trim() : "";
  const body = typeof data.body === "string" ? data.body.trim() : "";
  const audience = data.audience;
  if (!title || title.length > noticeTitleLimit || !body || body.length > noticeBodyLimit)
    throw new Error("Nhập tiêu đề và nội dung trong giới hạn cho phép");
  if (audience !== "all" && audience !== "members") throw new Error("Chọn người nhận thông báo");
  const requested: unknown[] = audience === "members" && Array.isArray(data.recipientIds) ? data.recipientIds : [];
  if (audience === "members" && (!requested.length || requested.some(id => typeof id !== "string")))
    throw new Error("Chọn ít nhất một người nhận hợp lệ");
  const recipientIds = [...new Set(requested as string[])].sort();
  const existing = club.directNotices?.find(item => item.id === id);
  if (existing) {
    const sameRecipients = audience === "all" || existing.recipients.every(memberId => recipientIds.includes(memberId)) &&
      existing.recipients.length === recipientIds.length;
    if (existing.actorId !== admin.id || existing.title !== title || existing.body !== body || existing.audience !== audience || !sameRecipients)
      throw new Error("Thông báo này đã được lưu với nội dung khác");
    return;
  }
  const available = new Set(club.members.filter(member => canReceiveDirectNotice(member, admin.id)).map(member => member.id));
  const recipients = audience === "all" ? [...available] : recipientIds;
  if (!recipients.length || recipients.some(memberId => !available.has(memberId)))
    throw new Error("Người nhận phải là tài khoản đang hoạt động");
  (club.directNotices ??= []).push({ id, actorId: admin.id, title, body, audience, recipients, createdAt });
}
