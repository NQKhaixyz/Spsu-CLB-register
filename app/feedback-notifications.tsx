"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bell, CalendarDays, Check, CheckCheck, ClipboardList, Heart, Mail, MessageSquare, MessageSquarePlus, Newspaper, Plus, Shield, Trash2, X } from "lucide-react";
import { activityLabels } from "../lib/activity";
import { dateLabel } from "../lib/club";
import type { InboxNotification } from "../lib/feedback-notifications";
import { sharingNoticeTitles } from "../lib/sharing-types";
import { MemberName } from "./member-identity";
import { formatScore } from "../lib/score-format";
import type { WorkspaceNotificationState } from "./use-workspace-notifications";

export const notificationClock = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
});

const feedbackCopy = {
  received: { title: "Feedback mới", body: "Bạn có một cuộc trao đổi mới", icon: MessageSquarePlus },
  reply: { title: "Phản hồi feedback mới", body: "Cuộc trao đổi có tin nhắn mới", icon: MessageSquare },
  consent: { title: "Đã đồng ý công khai feedback", body: "Quyền hiển thị cuộc trao đổi đã cập nhật", icon: CheckCheck },
};
const scoreNoticeOperations = {
  add: "Cộng điểm",
  deduct: "Trừ điểm",
  revoke: "Thu hồi điểm",
} as const;
const scoreDeltaText = (change: number) => (change < 0 ? "−" : change > 0 ? "+" : "") + formatScore(Math.abs(change)) + " điểm";

export function notificationCopy(notice: InboxNotification) {
  if ("sharingId" in notice) return {
    title: sharingNoticeTitles[notice.kind],
    body: notice.kind.startsWith("cupid") ? "Cập nhật Cupid trong Góc của tôi" : "Cập nhật Bang hội trong Góc của tôi",
    icon: notice.kind.startsWith("cupid") ? Heart : Shield,
  };
  if ("feedbackId" in notice) return feedbackCopy[notice.kind];
  switch (notice.kind) {
    case "chat": return { title: notice.title, body: notice.body, icon: MessageSquare };
    case "direct": return { title: notice.title, body: notice.body, icon: Mail };
    case "activity": {
      const score = notice.eventScore;
      const change = score?.change ?? score?.points;
      const eventTitle = change !== undefined && change < 0 ? "Trừ điểm sự kiện" : notice.title;
      const title = change === undefined ? eventTitle : eventTitle + " · " + scoreDeltaText(change) +
        (score?.current ? " hiện tại" : "");
      return { title, body: notice.body, icon: CalendarDays };
    }
    case "bulletin": return { title: "Bài đăng mới", body: notice.postTitle, icon: Newspaper };
    case "score": {
      const action = notice.changes?.length === 1 ? scoreNoticeOperations[notice.changes[0].operation] : "Cập nhật điểm";
      const changes = notice.changes?.map(item => item.change) ?? [notice.change];
      const added = changes.reduce((sum, value) => sum + Math.max(0, value), 0);
      const removed = changes.reduce((sum, value) => sum + Math.min(0, value), 0);
      return {
        title: [action, ...[added, removed].filter(Boolean).map(scoreDeltaText)].join(" · "),
        body: "Tuần " + dateLabel(notice.week, true),
        icon: ClipboardList,
      };
    }
    case "duty": {
      const title = notice.dutyChange === "cancelled" ? "Ca trực đã hủy"
        : notice.dutyChange === "removed" ? "Bạn đã được gỡ khỏi ca trực"
        : notice.dutyChange === "withdrawn" ? "Ca trực đã hủy công bố"
        : notice.dutyChange === "updated" ? "Lịch trực đã thay đổi" : "Bạn có lịch trực";
      const hours = [notice.startTime, notice.endTime].filter(Boolean).join(" – ");
      return { title, body: [notice.period === "am" ? "Ca sáng" : "Ca chiều", dateLabel(notice.date, true), hours, notice.location].filter(Boolean).join(" · "), icon: CalendarDays };
    }
  }
}

export function NotificationDetail({ notice }: { notice: InboxNotification }) {
  if (notice.kind === "activity" && notice.eventScore) {
    const { eventName, rounds, points } = notice.eventScore;
    return <dl className="notification-event-details">
      <div><dt>Hạng mục</dt><dd>{activityLabels.event}</dd></div>
      <div><dt>Tên sự kiện</dt><dd>{eventName}</dd></div>
      {rounds !== undefined && <div><dt>Số lần tham gia được duyệt</dt><dd>{formatScore(rounds)} lần</dd></div>}
      <div><dt>Điểm sự kiện ghi nhận</dt><dd>{formatScore(points)} điểm</dd></div>
    </dl>;
  }
  return <>
    <p className="notification-detail-body">{notificationCopy(notice).body}</p>
    {notice.kind === "score" && !!notice.changes?.length && <ul className="notification-score-changes">
      {notice.changes.map(({ operation, category, detail, reason, change }, index) => <li key={index}>
        <b>{scoreNoticeOperations[operation]} {scoreDeltaText(change)}</b>
        <span>{category}{detail ? " · " + detail : ""}</span>
        {reason && <span><strong>Lý do</strong> {reason}</span>}
      </li>)}
    </ul>}
  </>;
}

export default function WorkspaceNotifications({ state, pending, onOpenPending, onOpenNotice, onCompose }: {
  state: WorkspaceNotificationState;
  pending: number;
  onOpenPending: () => void;
  onOpenNotice: (notice: InboxNotification) => void;
  onCompose?: () => void;
}) {
  const panelId = useId();
  const center = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { notifications, loadError, loaded, refresh, read, dismiss } = state;
  const unread = notifications.filter(notice => !notice.read).length;
  const bellLabel = ["Thông báo", unread ? unread + " chưa đọc" : "", pending ? pending + " đăng ký chờ xử lý" : ""]
    .filter(Boolean).join(", ");

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !center.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return <div className="notification-center" ref={center}>
    <button type="button" ref={trigger} className="icon-button notification-button"
      aria-label={bellLabel} title="Thông báo" aria-expanded={open} aria-controls={panelId}
      onClick={() => {
        if (!open) void refresh();
        setOpen(!open);
      }}>
      <Bell size={19} aria-hidden="true" />
      {unread > 0 ? <span className="notification-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
        : pending > 0 ? <i aria-hidden="true" /> : null}
    </button>
    {open && <section id={panelId} className="notification-panel" aria-label="Danh sách thông báo">
      <div className="notification-heading">
        <h2>Thông báo</h2>
        <button type="button" className="icon-button" aria-label="Đóng danh sách thông báo" onClick={() => {
          setOpen(false);
          trigger.current?.focus();
        }}><X size={18} aria-hidden="true" /></button>
      </div>
      {(onCompose || notifications.length > 0) && <div className="notification-toolbar">
        {onCompose && <button type="button" className="text-button" onClick={() => {
          setOpen(false);
          onCompose();
        }}><Plus size={16} aria-hidden="true" /> Soạn thông báo</button>}
        {notifications.length > 0 && <button type="button" className="text-button" disabled={!unread}
          onClick={() => void read("all")}><CheckCheck size={16} aria-hidden="true" /> Đánh dấu tất cả đã đọc</button>}
      </div>}
      {pending > 0 && <button type="button" className="notification-pending" onClick={() => {
        setOpen(false);
        onOpenPending();
      }}>{pending} đăng ký chờ xử lý</button>}
      {loadError && <div className="notification-status" role="status">
        Chưa đồng bộ được thông báo <button type="button" className="text-button" onClick={() => void refresh()}>Thử lại</button>
      </div>}
      {notifications.length ? <ul className="notification-items">
        {notifications.map(notice => {
          const { title, body, icon: Icon } = notificationCopy(notice);
          const detailOnly = notice.kind === "score" || (notice.kind === "activity" && notice.target.area === "event");
          const opensDialog = detailOnly || notice.kind === "direct";
          return <li key={notice.id} className="notification-entry" data-unread={!notice.read}>
            <button type="button" className="notification-item" data-unread={!notice.read}
              aria-haspopup={opensDialog ? "dialog" : undefined} aria-description={notice.read ? "Đã đọc" : "Chưa đọc"}
              onClick={() => {
                if (opensDialog) trigger.current?.focus();
                setOpen(false);
                if (!notice.read) void read([notice.id]);
                onOpenNotice(notice);
              }}>
              <span className="notification-item-icon"><Icon size={17} aria-hidden="true" /></span>
              <span className="notification-item-copy">
                <strong>{title}</strong>
                {!detailOnly && <span className="notification-item-detail">{body}</span>}
                <span className="notification-item-meta">
                  {notice.actorId ? <MemberName memberId={notice.actorId} /> : <span>{"feedbackId" in notice ? "Ẩn danh" : "Nhịp Đội"}</span>}
                  <time dateTime={new Date(notice.createdAt).toISOString()}>{notificationClock.format(notice.createdAt)}</time>
                </span>
              </span>
            </button>
            <div className="notification-entry-actions">
              {!notice.read && <button type="button" className="icon-button notification-read-button" title="Đánh dấu đã đọc"
                aria-label={"Đánh dấu đã đọc · " + title} onClick={() => void read([notice.id])}><Check size={16} aria-hidden="true" /></button>}
              <button type="button" className="icon-button notification-delete-button" title="Xóa thông báo"
                aria-label={"Xóa thông báo · " + title} onClick={() => void dismiss(notice.id)}><Trash2 size={16} aria-hidden="true" /></button>
            </div>
          </li>;
        })}
      </ul> : !loadError && <p className="notification-status">{loaded ? "Chưa có thông báo" : "Đang tải thông báo…"}</p>}
    </section>}
  </div>;
}
