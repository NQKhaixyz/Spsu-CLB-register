"use client";

import { TimeInput } from "./time-input";
import { CalendarDays, Check, ChevronDown, ListOrdered, MapPin, MoreHorizontal, Paperclip, Pencil, Plus, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, canEditWeeklyScore, dateLabel, today, uid, weekday, weekId, type Club, type Member, type WeeklyScore } from "../lib/club";
import { pastedMarkdownEmphasis } from "../lib/bulletin-format";
import type { BulletinBody } from "../lib/bulletin";
import {
  activeScoreCommittee, activityLabels, activityName, activityPointsFor, allowsMultipleEventRounds, canAttendEvent, canChangeEventScores, compareEventEnd, defaultEventPoints,
  editableManualActivities, eventDescriptionLimit, eventEndsAt, eventForActivity, eventLocationLimit, eventMemberResultVersion, eventQuantityPoints, eventRoundRegistration, eventSupportDeduction,
  eventScheduleLabel, hasEventCorrectionEvidence, isEventOpen, isEventRoundQuantity, isPointAmount, recordedEventQuantity, registrationStatusLabel,
  type ActivityRegistration, type ClubEvent, type EventRoster, type ManualActivity, type ManualActivityKind, type PointDeduction,
} from "../lib/activity";
import { committeeKinds, committeeLabels, committeeScoreLabel, committeesInScores, isCommitteeKind, memberCommittees, memberCommitteeNames, matchesCommittee, type CommitteeFilter, type CommitteeKind } from "../lib/committees";
import { eventEvidenceView } from "../lib/event-evidence";
import { activeRatedActivities, activeScoreCriteria, retiredScoreCriteriaKey, visibleScoreCriteriaForRange, type ScoreCriterion } from "../lib/score-criteria";
import { scoreChangeDays, scoreChangeThrough } from "../lib/score-deadlines";
import { formatBoardScore, formatScore, parseScoreInput } from "../lib/score-format";
import { sharingKinds, sharingScoreLabels } from "../lib/sharing-types";
import { EvidencePanel, EvidenceSubmittedTime } from "./duty-evidence";
import { Avatar, Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";
import { MemberName, MemberOption } from "./member-identity";
import { ScoreInput } from "./score-input";
import { activityScoreColumns, formatActivityScoreColumnValue } from "./scoreboard";
import { EventRoundField } from "./event-round-field";
import { EventDescription } from "./event-description";
import { TitleField } from "./title-field";

const BulletinRichEditor = lazy(() => import("./bulletin-rich-editor"));
type ActivityProps = {club:Club;me:Member;isAdmin:boolean;week:string;busy:boolean;onAction:Act};
type Act = (action: string, data: Record<string, unknown>, message: string, close?: boolean) => Promise<boolean>;
type EventChange = "cancel" | "restore" | "delete";
type EventDialog = { mode: "create" } | { mode: "edit"; event: ClubEvent } | { mode: EventChange; event: ClubEvent };
type ParticipantTab = "pending" | "processed" | "support";
type EventProof = { row: ActivityRegistration; event: ClubEvent };
type ParticipantResult = {
  row: ActivityRegistration;
  group: ActivityRegistration[];
  evidence?: ReturnType<typeof eventEvidenceView>;
  proofs: { row: ActivityRegistration; view: ReturnType<typeof eventEvidenceView> }[];
  pending?: ActivityRegistration;
  ready: boolean;
  scoringOpen: boolean;
};
const formData = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)); };
const shortWeekdays = ["CN", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7"];

function EventEndDate({ date }: { date: string }) {
  return <time className="event-end-date" dateTime={date} title={`Kết thúc ngày ${dateLabel(date, true)}`}>
    <span>Kết thúc</span>
    <b>{dateLabel(date)}</b>
    <span>{shortWeekdays[weekday(date)]}</span>
  </time>;
}

function eventPointsLabel(event: ClubEvent) {
  if (event.dailyQuestEvent) return `${formatScore(event.points)} điểm mỗi ngày hoàn thành đủ nhiệm vụ`;
  if (event.scoringMode === "contribution") return "BĐH chấm điểm theo đóng góp từng thành viên";
  if (event.scoringMode === "perRound") return `${formatScore(event.points)} điểm × số lượt đã duyệt`;
  if (event.participationMultiplier !== undefined) return `${formatScore(event.points)} điểm lượt đầu · Hệ số ×${formatScore(event.participationMultiplier)}`;
  return `${formatScore(event.points)} điểm mỗi thành viên được duyệt`;
}

function ContributionField({ initial }: { initial?: number }) {
  return <Field label="Điểm đóng góp">
    <ScoreInput name="contributionPoints" defaultValue={initial} required />
  </Field>;
}

function eventRegistrationGroups(event: ClubEvent, rows: ActivityRegistration[]) {
  if (event.scoringMode !== "perRound") return rows.filter(row => !row.supersededBy).map(row => [row]);
  const groups = new Map<string, ActivityRegistration[]>();
  for (const row of rows) {
    const group = groups.get(row.memberId);
    if (group) group.push(row);
    else groups.set(row.memberId, [row]);
  }
  return [...groups.values()];
}

function PublicEventRoster({ event, rows, members, onClose }: {
  event: ClubEvent; rows: EventRoster[string]; members: Member[]; onClose: () => void;
}) {
  const byId = new Map(members.map(member => [member.id, member]));
  const ordered = rows.flatMap(row => {
    const member = byId.get(row.memberId);
    return member ? [{ member, statuses: row.statuses }] : [];
  }).sort((a, b) => a.member.name.localeCompare(b.member.name, "vi"));
  return <Dialog title="Danh sách đăng ký" description={event.name} onClose={onClose}>
    {ordered.length ? <ul className="event-public-roster">
      {ordered.map(({ member, statuses }) => <li key={member.id}>
        <div className="score-person">
          <Avatar memberId={member.id} photoId={member.avatarId} name={member.name} size="small" />
          <MemberName as="strong" memberId={member.id} name={member.name} />
        </div>
        <div className="event-public-statuses">{statuses.map(status =>
          <Badge key={status} status={status === "confirmed" ? "attending" : status === "pending" ? "pending" : "absent"}>
            {status === "confirmed" ? "Đã duyệt" : status === "pending" ? "Chờ duyệt" : "Không được duyệt"}
          </Badge>)}</div>
      </li>)}
    </ul> : <p className="hint">Chưa có thành viên đăng ký</p>}
  </Dialog>;
}

export default function Activities({ club, me, isAdmin, busy, onAction, onEvidenceSaved, focusEvent, onViewEvent, onOpenQuests, eventRoster }: Omit<ActivityProps, "week"> & {
  onEvidenceSaved: () => void;
  focusEvent?: { id: string };
  onViewEvent?: (eventId: string) => void;
  onOpenQuests?: () => void;
  eventRoster?: EventRoster;
}) {
  const [eventDialog, setEventDialog] = useState<EventDialog | null>(null);
  const [rosterEvent, setRosterEvent] = useState<ClubEvent>();
  const [showHistory, setShowHistory] = useState(false);
  const [eventFilter, setEventFilter] = useState("");
  const [manager, setManager] = useState<{ eventId: string; tab: ParticipantTab }>();
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState<{ row: ActivityRegistration; action: "approve" | "decline" | "rounds" | "correct" }>();
  const [proof, setProof] = useState<EventProof | null>(null);
  const [proofQueue, setProofQueue] = useState<{ entries: EventProof[][]; index: number }>();
  const requestsByEvent = useRef(new Map<string, string>());
  const results = useRef<HTMLElement>(null);
  const managerOpener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    setReview(undefined); setEventDialog(null); setProof(null); setProofQueue(undefined); setAdding(false);
  }, []);
  const closeManager = useCallback(() => {
    setManager(undefined);
    close();
    requestAnimationFrame(() => managerOpener.current?.focus({ preventScroll: true }));
  }, [close]);
  const now = Date.now();
  const currentTime = new Date(now);
  const currentDay = today(currentTime);
  const events = [...(club.events ?? [])].sort(compareEventEnd);
  const visibleEvents = events.filter(event => showHistory || isEventOpen(event, currentTime));
  const nextEventEnd = events.reduce((next, event) => {
    const end = eventEndsAt(event);
    return !event.cancelledAt && end > now ? Math.min(next, end) : next;
  }, Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextEventEnd)) return;
    const timer = window.setTimeout(onEvidenceSaved, Math.min(2_147_000_000, Math.max(0, nextEventEnd - Date.now() + 100)));
    return () => window.clearTimeout(timer);
  }, [nextEventEnd, onEvidenceSaved]);
  const visibleEventIds = new Set(visibleEvents.map(event => event.id));
  const focusExists = !!focusEvent && events.some(event => event.id === focusEvent.id);
  const focusVisible = !!focusEvent && visibleEventIds.has(focusEvent.id);
  const lastFocus = useRef<typeof focusEvent>(undefined);
  useEffect(() => {
    if (!focusEvent || !focusExists || lastFocus.current === focusEvent) return;
    if (!focusVisible) {
      setShowHistory(true);
      return;
    }
    const card = document.getElementById("event-card-" + focusEvent.id);
    if (!(card instanceof HTMLDetailsElement)) return;
    lastFocus.current = focusEvent;
    setEventFilter(focusEvent.id);
    card.open = true;
    card.querySelector("summary")?.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
  }, [focusEvent, focusExists, focusVisible]);
  const selectedEvent = visibleEventIds.has(eventFilter) ? eventFilter : "";
  const registrations = (club.activityRegistrations ?? []).filter(r => r.kind === "event" && (isAdmin || r.memberId === me.id));
  const reviewableMemberIds = new Set(club.members.filter(member => member.role === "member").map(member => member.id));
  const allCards = events.map(event => {
    const eventRows = registrations.filter(row => row.eventId === event.id);
    const groups = eventRegistrationGroups(event, eventRows);
    const ownRows = eventRows.filter(row => row.memberId === me.id && !row.supersededBy && row.status !== "withdrawn");
    const proofRows = (isAdmin ? eventRows : ownRows).filter(row => {
      const evidence = eventEvidenceView(row, event, me, now);
      return isAdmin ? reviewableMemberIds.has(row.memberId) && evidence.canReview
        : evidence.canUpload && (!evidence.evidence || row.status === "declined");
    });
    const scoringOpen = canChangeEventScores(event, currentTime);
    const awaitingRegistration = isAdmin && !event.cancelledAt && scoringOpen && !event.requiresEvidence
      ? groups.filter(group => group.some(row => reviewableMemberIds.has(row.memberId) && !row.supersededBy && row.status === "pending")).length : 0;
    return { event, eventRows, groups, ownRows, proofRows, awaitingRegistration, scoringOpen };
  });
  const cards = allCards.filter(({ event }) => visibleEventIds.has(event.id));
  const endedToReview = isAdmin && !showHistory ? allCards.filter(({ event, awaitingRegistration, proofRows }) =>
    !visibleEventIds.has(event.id) && (awaitingRegistration > 0 || proofRows.length > 0)) : [];
  const resultGroups = (isAdmin ? allCards.filter(({event}) => event.id === manager?.eventId)
    : cards.filter(({ event }) => !selectedEvent || event.id === selectedEvent))
    .map(({ event, groups, scoringOpen }) => ({ event, scoringOpen, rows: groups.flatMap(group => {
      const perRound = event.scoringMode === "perRound";
      const row = perRound ? eventRoundRegistration(group) : group[0];
      if (!row) return [];
      const evidence = event.requiresEvidence || row.evidence ? eventEvidenceView(row, event, me, now) : undefined;
      const proofs = group.flatMap(item => {
        if (item.status === "withdrawn" || (!item.evidence && item !== row)) return [];
        const rawView = eventEvidenceView(item, event, me, now);
        const view = isAdmin && !reviewableMemberIds.has(item.memberId) ? { ...rawView, canReview: false } : rawView;
        return view.evidence || view.canUpload ? [{ row: item, view }] : [];
      });
      const pending = group.find(item => !item.supersededBy && item.status === "pending");
      const ready = !!pending && !event.cancelledAt && scoringOpen && (!event.requiresEvidence || proofs.some(item => item.view.canReview));
      return [{ row, event, group, evidence, proofs, pending, ready, scoringOpen }];
    }).sort((a, b) => Number(b.ready) - Number(a.ready) || b.row.submittedAt.localeCompare(a.row.submittedAt)) }));
  const editingEvent = eventDialog?.mode === "edit" ? eventDialog.event : undefined;
  const reviewEvent = review && eventForActivity(club, review.row);
  const participantResults = isAdmin ? resultGroups[0] : undefined;
  const canManageParticipants = !!participantResults && participantResults.scoringOpen && !participantResults.event.cancelledAt;
  const addingParticipant = adding && canManageParticipants;
  const editingResult = review && reviewEvent && participantResults?.event.id === reviewEvent.id && canManageParticipants;
  const eventChange = eventDialog && (eventDialog.mode === "cancel" || eventDialog.mode === "restore" || eventDialog.mode === "delete") &&
    canChangeEventScores(eventDialog.event, currentTime) ? eventDialog : null;
  const roundNumber = (row: ActivityRegistration) => registrations
    .filter(item => item.eventId === row.eventId && item.memberId === row.memberId)
    .findIndex(item => item.id === row.id) + 1;

  function showRegistrations(eventId: string) {
    onViewEvent?.(eventId);
    if (isAdmin) {
      close();
      managerOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const card = allCards.find(item => item.event.id === eventId);
      const hasPending = card?.groups.some(group => group.some(row => !row.supersededBy && row.status === "pending"));
      setManager({ eventId, tab: hasPending || !card?.eventRows.length ? "pending" : "processed" });
      return;
    }
    setEventFilter(eventId);
    requestAnimationFrame(() => {
      results.current?.focus({ preventScroll: true });
      results.current?.scrollIntoView({ block: "start" });
    });
  }

  function openParticipantProof(result: ParticipantResult) {
    if (!participantResults) return;
    const { event, rows } = participantResults;
    const toProofs = (item: ParticipantResult, actionable: boolean) => item.proofs
      .filter(entry => actionable ? entry.view.canReview : !!entry.view.evidence)
      .map(entry => ({ row: entry.row, event }));
    const ready = toProofs(result, true);
    const entries = ready.length ? [ready, ...rows.filter(item => item !== result)
      .map(item => toProofs(item, true)).filter(group => group.length)] : [toProofs(result, false)];
    if (!entries[0].length) return;
    setProofQueue({ entries, index: 0 });
    setProof(entries[0][0]);
  }

  function advanceEvidence(status: "approved" | "rejected") {
    if (!proofQueue || !proof) return;
    if (status === "rejected") {
      const remaining = proofQueue.entries[proofQueue.index].filter(item => item.row.id !== proof.row.id);
      if (remaining.length) {
        const entries = proofQueue.entries.map((group, index) => index === proofQueue.index ? remaining : group);
        setProofQueue({ ...proofQueue, entries });
        setProof(remaining[0]);
        return;
      }
    }
    const index = proofQueue.index + 1;
    if (index < proofQueue.entries.length) {
      setProofQueue({ ...proofQueue, index });
      setProof(proofQueue.entries[index][0]);
    } else close();
  }

  async function register(event: ClubEvent) {
    const requests = requestsByEvent.current;
    const registrationId = allowsMultipleEventRounds(event) ? requests.get(event.id) ?? uid() : undefined;
    if (registrationId) requests.set(event.id, registrationId);
    const message = event.requiresEvidence ? "Đã đăng ký, gửi ảnh hoặc link minh chứng để BĐH duyệt" : "Đã đăng ký sự kiện, chờ BĐH duyệt";
    if (await onAction("registerEvent", { eventId: event.id, registrationId }, message, false)) requests.delete(event.id);
  }

  return <div className="activity-sections event-sections">
    {rosterEvent && <PublicEventRoster event={rosterEvent} rows={eventRoster?.[rosterEvent.id] ?? []}
      members={club.members} onClose={() => setRosterEvent(undefined)} />}
    <section className="panel activity-panel event-index">
      <div className="event-toolbar">
        <h1>Sự kiện của Đội</h1>
        {isAdmin && <Button disabled={busy} onClick={() => setEventDialog({ mode: "create" })}>
          <Plus size={17} aria-hidden="true" /> Tạo sự kiện
        </Button>}
        <label className="event-history">
          <input type="checkbox" checked={showHistory} onChange={e => setShowHistory(e.target.checked)} />
          Hiện cả sự kiện đã kết thúc hoặc đã hủy
        </label>
      </div>
      {endedToReview.length > 0 && <Button className="event-ended-review" variant="secondary" onClick={() => {
        setShowHistory(true);
        showRegistrations(endedToReview[0].event.id);
      }}>
        Duyệt sự kiện đã kết thúc <span className="activity-count">{endedToReview.length}</span>
      </Button>}
      {cards.length ? <div className="activity-list">{cards.map(({ event, eventRows, ownRows, proofRows, awaitingRegistration, scoringOpen }) => {
        const perRound = event.scoringMode === "perRound";
        const own = perRound ? eventRoundRegistration(ownRows) : ownRows[0];
        const multiple = allowsMultipleEventRounds(event);
        const ended = now >= eventEndsAt(event);
        const cancelled = !!event.cancelledAt;
        const evidence = own && event.requiresEvidence ? eventEvidenceView(own, event, me, now) : null;
        const startsLater = event.startDate > currentDay ||
          (event.startTime && now < Date.parse(`${event.startDate}T${event.startTime}:00+07:00`));
        const status = cancelled ? "Đã hủy" : ended ? "Đã kết thúc" :
          startsLater ? "Sắp diễn ra" : "Đang diễn ra";
        const actionableProof = proofRows[0];
        return <details className="activity-item event-card" key={event.id} name="team-events" id={"event-card-" + event.id}
          onToggle={change => { if (change.currentTarget.open) onViewEvent?.(event.id); }}>
          <summary className="event-card-summary">
            <EventEndDate date={event.endDate} />
            <span className="event-card-title">
              <strong>{event.name}</strong>
              <span className="event-card-schedule">
                <span><CalendarDays size={16} aria-hidden="true" /> {eventScheduleLabel(event)}</span>
                {event.location && <span><MapPin size={16} aria-hidden="true" /> {event.location}</span>}
              </span>
            </span>
            <ChevronDown size={18} className="event-card-chevron" aria-hidden="true" />
          </summary>
          <div className="event-card-details">
            <header className="event-card-header">
              {!event.location && <div className="activity-meta"><span>Chưa cập nhật địa điểm</span></div>}
              <Badge status={cancelled ? "absent" : "neutral"}>{status}</Badge>
            </header>
            {event.description && <EventDescription content={event.description} contentFormat={event.descriptionFormat}
              richContent={event.richDescription} />}
            <div className="activity-actions event-card-actions">
              {actionableProof && <Button disabled={busy} onClick={() => {
                if (isAdmin || multiple) showRegistrations(event.id);
                else setProof({ row: actionableProof, event });
              }}>
                <Paperclip size={16} aria-hidden="true" />
                {isAdmin ? "Duyệt minh chứng" : actionableProof.status === "declined" ? "Gửi lại minh chứng" : "Gửi minh chứng"}
                {(isAdmin || multiple) && <span className="activity-count">{perRound ? new Set(proofRows.map(row => row.memberId)).size : proofRows.length}</span>}
              </Button>}
              {awaitingRegistration > 0 && <Button disabled={busy} onClick={() => showRegistrations(event.id)}>
                Duyệt đăng ký <span className="activity-count">{awaitingRegistration}</span>
              </Button>}
              {!isAdmin && event.dailyQuestEvent && !cancelled && !ended && onOpenQuests &&
                <Button onClick={onOpenQuests}>Mở Trò chơi</Button>}
              {!isAdmin && !event.dailyQuestEvent && !cancelled && !ended && (!own || multiple) && <Button disabled={busy}
                variant={actionableProof || awaitingRegistration ? "secondary" : "primary"} onClick={() => void register(event)}>
                {own && multiple ? "Đăng ký thêm lượt" : "Đăng ký tham gia"}
              </Button>}
              {!multiple && !cancelled && own && evidence?.evidence && !actionableProof && <Button variant="secondary"
                disabled={busy} onClick={() => setProof({ row: own, event })}>Xem minh chứng</Button>}
              {multiple && ownRows.length > 0 && !actionableProof && <Button variant="secondary" onClick={() => showRegistrations(event.id)}>Xem lượt của tôi</Button>}
              {!multiple && !cancelled && scoringOpen && own?.status==="pending" ? <Button variant="secondary" disabled={busy} onClick={()=>onAction("withdrawActivity",{id:own.id},"Đã rút đăng ký",false)}>Rút đăng ký</Button> : null}
              {!event.dailyQuestEvent && <Button variant="secondary" onClick={() => setRosterEvent(event)}>
                Danh sách đăng ký <span className="activity-count">{eventRoster?.[event.id]?.length ?? 0}</span>
              </Button>}
              {isAdmin && <details className="event-management">
                <summary className="btn secondary">Quản lý <ChevronDown size={15} aria-hidden="true" /></summary>
                <div className="event-management-menu">
                  <Button variant="secondary" onClick={() => showRegistrations(event.id)}>
                    {event.dailyQuestEvent ? "Kết quả nhiệm vụ" : "Người tham gia"}
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setEventDialog({ mode: "edit", event })}>
                    {scoringOpen && !cancelled && !event.dailyQuestEvent ? "Sửa sự kiện" : "Sửa thông tin"}
                  </Button>
                  {cancelled ? scoringOpen && <Button variant="secondary" disabled={busy}
                    onClick={() => setEventDialog({ mode: "restore", event })}>Khôi phục sự kiện</Button> : <>
                    {scoringOpen && <Button variant="danger" disabled={busy} onClick={() => setEventDialog({ mode: "cancel", event })}>Hủy sự kiện</Button>}
                  </>}
                  {scoringOpen && <Button variant="danger" disabled={busy} onClick={() => setEventDialog({ mode: "delete", event })}>Xóa sự kiện</Button>}
                </div>
              </details>}
            </div>
            <div className="event-card-meta">
              {!cancelled && <span className="event-points">{eventPointsLabel(event)}</span>}
              {!cancelled && ended && !event.dailyQuestEvent && <span>{scoringOpen
                ? `Hạn duyệt và chỉnh điểm đến hết ${dateLabel(scoreChangeThrough(event.endDate), true)}` : "Đã chốt điểm"}</span>}
              {!cancelled && event.requiresEvidence && (multiple || isAdmin || !own?.confirmedDirectly) && <span>Cần ảnh hoặc link minh chứng</span>}
              {!isAdmin && !cancelled && event.supportMemberIds?.includes(me.id) &&
                <Badge status="neutral">{eventSupportDeduction(club, event.id, me.id) ? "Vắng hỗ trợ" : "Được chọn hỗ trợ"}</Badge>}
              {own && !event.dailyQuestEvent && !multiple && !cancelled && <Badge status={own.status === "confirmed" ? "attending" : own.status === "pending" ? "pending" : "neutral"}>
                {eventRegistrationLabel(own, evidence, now, scoringOpen)}
              </Badge>}
              {!cancelled && !multiple && evidence?.evidence && <EvidenceSubmittedTime submittedAt={evidence.evidence.submittedAt} />}
              {multiple && ownRows.length > 0 && !cancelled && <span>{ownRows.length} lượt của bạn</span>}
              {perRound && !isAdmin && !cancelled && own?.status === "confirmed" &&
                <span>{recordedEventQuantity(ownRows)} {event.dailyQuestEvent ? "ngày đã hoàn thành" : "lượt đã ghi nhận"}</span>}
              {isAdmin && !cancelled && <span>{recordedEventQuantity(eventRows)} {event.dailyQuestEvent ? "lượt hoàn thành nhiệm vụ ngày" : "lượt đã duyệt"}</span>}
            </div>
          </div>
        </details>;
      })}</div> : <Empty title="Chưa có sự kiện đang mở">{isAdmin ? "Bấm Tạo sự kiện để nhập tên, điểm và khoảng ngày diễn ra" : "Sự kiện do BĐH tạo sẽ xuất hiện ở đây để bạn đăng ký"}</Empty>}
    </section>
    {!isAdmin && <section className="panel activity-panel event-results" ref={results} tabIndex={-1}>
      <PanelHead title="Kết quả tham gia của tôi" description="Điểm nhiệm vụ ghi theo ngày hoàn thành. Lượt do BĐH duyệt tính vào tuần kết thúc sự kiện" />
      <div className="activity-search"><Field label="Lọc theo sự kiện"><select value={selectedEvent} onChange={e=>setEventFilter(e.target.value)}><option value="">Tất cả sự kiện</option>{visibleEvents.map(event=><option key={event.id} value={event.id}>{event.name}{event.cancelledAt ? " (đã hủy)" : ""}</option>)}</select></Field></div>
      {!resultGroups.some(group => group.rows.length) ? <Empty title="Chưa có kết quả tham gia" />
        : <div className="activity-list">{resultGroups.flatMap(({ rows }) => rows).map(({ row: r, event, group, evidence, proofs, pending, scoringOpen }) => {
        const cancelled = !!event.cancelledAt;
        const perRound = event.scoringMode === "perRound";
        const recorded = recordedEventQuantity(group);
        const participant = club.members.find(m => m.id === r.memberId);
        const points = cancelled || r.status !== "confirmed" ? 0
          : perRound ? eventQuantityPoints(event.points, recorded) : activityPointsFor(club, r);
        const proofButton = ({ row, view }: (typeof proofs)[number], index?: number) => <div className="event-proof-entry" key={row.id}>
          <Button variant={view.canReview || (view.canUpload && (!view.evidence || row.status === "declined")) ? "primary" : "secondary"}
            disabled={busy} onClick={() => setProof({ row, event })}>
            {eventEvidenceButton(row, view)}{index !== undefined && ` · ${index + 1}`}
          </Button>
          {view.evidence && <EvidenceSubmittedTime submittedAt={view.evidence.submittedAt} />}
        </div>;
        return <article className="activity-item" key={r.id}>
        <div><strong>{activityName(club,r)}{allowsMultipleEventRounds(event) && ` · Lượt ${roundNumber(r)}`}</strong>
        <p className="event-participant">
          {participant && <Avatar memberId={participant.id} name={participant.name} photoId={participant.avatarId} size="small" />}
          <span><MemberName memberId={r.memberId} /> · {event.dailyQuestEvent
            ? `Hoàn thành ${group.filter(row => row.status === "confirmed").map(row => dateLabel(row.date)).sort().join(", ")}`
            : `${cancelled ? "Ngày kết thúc dự kiến" : "Ngày tính điểm"}: ${dateLabel(r.date, true)}`}</span>
        </p>{r.note && !event.dailyQuestEvent ? <p>{r.note}</p> : null}
        <Badge status={cancelled ? "absent" : r.status==="confirmed"?"attending":r.status==="pending"?"pending":"neutral"}>{cancelled ? "Sự kiện đã hủy" : event.dailyQuestEvent ? "Đã ghi điểm tự động" : eventRegistrationLabel(r, evidence, now, scoringOpen)}</Badge>
        {perRound && !cancelled && r.status === "confirmed" && <p className="hint">
          {recorded} {event.dailyQuestEvent ? "ngày hoàn thành" : "lượt đã ghi nhận"}{participant?.role === "member" && ` · ${formatScore(points)} điểm`}{r.decision && ` · ${r.decision}`}
        </p>}
        {!perRound && participant?.role !== "admin" && <p className="hint">{formatScore(points)} điểm đã ghi nhận{r.decision?` · ${r.decision}`:""}</p>}
        {perRound && !cancelled && r.status === "declined" && r.decision && <p className="hint">{r.decision}</p>}</div>
        <div className="activity-actions">
        {!cancelled && proofs.length === 1 && proofButton(proofs[0])}
        {!cancelled && proofs.length > 1 && <details className="event-manage">
          <summary>Minh chứng · {proofs.length} mục</summary>
          <div className="activity-actions">{proofs.map(proofButton)}</div>
        </details>}
        {!cancelled && scoringOpen && pending?.memberId === me.id && <Button variant="secondary" disabled={busy}
          onClick={() => onAction("withdrawActivity", { id: pending.id }, "Đã rút đăng ký", false)}>Rút đăng ký</Button>}</div>
      </article>;
      })}</div>}
    </section>}
    {(eventDialog?.mode === "create" || editingEvent) && (
      <EventForm key={editingEvent?.id ?? "new"} event={editingEvent} busy={busy} onAction={onAction} onClose={close} />
    )}
    {eventChange && (
      <EventChangeDialog mode={eventChange.mode} event={eventChange.event} busy={busy} onAction={onAction} onClose={close} />
    )}
    {manager && participantResults && !addingParticipant && !editingResult && !proof &&
      <EventParticipantDialog key={participantResults.event.id} {...participantResults} tab={manager.tab} club={club} busy={busy} onAction={onAction}
        setTab={tab => setManager({ ...manager, tab })} onClose={closeManager} now={now}
        onAdd={() => setAdding(true)} onProof={openParticipantProof} onReview={(row, action) => setReview({ row, action })}
        onQuickApprove={row => void onAction("reviewActivity", { id: row.id, confirmed: true },
          "Đã duyệt tham gia và tính điểm", false)} />}
    {addingParticipant && participantResults &&
      <AddParticipantDialog key={participantResults.event.id} event={participantResults.event} members={club.members}
        registrations={registrations} busy={busy} onAction={onAction} onClose={close} />}
    {editingResult && review && reviewEvent &&
      <ParticipantResultDialog key={review.row.id} club={club} event={reviewEvent} row={review.row}
        action={review.action} busy={busy} onAction={onAction} onClose={close} />}
    {proof ? <Dialog title="Minh chứng sự kiện"
      description={<>{proof.event.name} · <MemberName memberId={proof.row.memberId} />
        {allowsMultipleEventRounds(proof.event) && ` · Lượt ${roundNumber(proof.row)}`}</>} onClose={close}>
      {proofQueue && (proofQueue.entries.length > 1 || proofQueue.entries[proofQueue.index].length > 1) &&
        <div className="event-proof-navigation">
          {proofQueue.entries.length > 1 && <span>Minh chứng {proofQueue.index + 1}/{proofQueue.entries.length}</span>}
          {proofQueue.entries[proofQueue.index].length > 1 && <Field label="Chọn minh chứng">
            <select value={proof.row.id} onChange={change => setProof(
              proofQueue.entries[proofQueue.index].find(item => item.row.id === change.currentTarget.value) ?? proof)}>
              {proofQueue.entries[proofQueue.index].map((item, index) =>
                <option key={item.row.id} value={item.row.id}>Minh chứng {index + 1}</option>)}
            </select>
          </Field>}
        </div>}
      <EvidencePanel key={proof.row.id} endpoint={"/api/event-evidence?" + new URLSearchParams({ registrationId: proof.row.id })}
        event showRoundPoints={club.members.find(member => member.id === proof.row.memberId)?.role === "member"}
        onSaved={onEvidenceSaved} onReviewSaved={advanceEvidence} />
      {proofQueue && <div className="form-footer"><Button variant="secondary" onClick={close}>Về danh sách</Button></div>}
    </Dialog> : null}
  </div>;
}

type PendingResultAction = "approve" | "decline" | "rounds";
type Correction = PendingResultAction | "contribution";

function EventParticipantDialog({ event, rows, scoringOpen, now, tab, setTab, club, busy, onClose, onAdd, onProof, onReview, onQuickApprove, onAction }: {
  event: ClubEvent; rows: ParticipantResult[]; scoringOpen: boolean; now: number; tab: ParticipantTab;
  setTab: (tab: ParticipantTab) => void; club: Club; busy: boolean; onClose: () => void; onAdd: () => void;
  onProof: (result: ParticipantResult) => void;
  onReview: (row: ActivityRegistration, action: PendingResultAction | "correct") => void;
  onQuickApprove: (row: ActivityRegistration) => void;
  onAction: Act;
}) {
  const editable = scoringOpen && !event.cancelledAt && !event.dailyQuestEvent;
  const [supportEdit, setSupportEdit] = useState<{ member: Member; deduction?: PointDeduction; refund?: boolean }>();
  const currentTab = tab === "support" && !event.dailyQuestEvent ? tab : editable ? tab : "processed";
  const pendingRows = rows.filter(result => result.row.status === "pending");
  const processedRows = editable ? rows.filter(result => result.row.status !== "pending") : rows;
  const currentRows = currentTab === "pending" ? pendingRows : processedRows;
  const perRound = event.scoringMode === "perRound";
  const legacy = allowsMultipleEventRounds(event);
  const members = new Map(club.members.map(member => [member.id, member]));
  if (supportEdit && editable) return <SupportAbsenceDialog event={event} club={club} {...supportEdit}
    busy={busy} onClose={() => setSupportEdit(undefined)} onAction={onAction} />;
  return <Dialog title={event.dailyQuestEvent ? "Kết quả nhiệm vụ" : "Người tham gia"} description={event.name} className="event-participants-dialog" onClose={onClose} busy={busy} focusDialog>
    <div className="event-participant-toolbar">
      <div className="event-participant-tabs" role="group" aria-label="Lọc người tham gia">
        {editable && <Button variant={currentTab === "pending" ? "primary" : "secondary"} aria-pressed={currentTab === "pending"} onClick={() => setTab("pending")}>
          Chờ xử lý <span>{pendingRows.length}</span>
        </Button>}
        <Button variant={currentTab === "processed" ? "primary" : "secondary"} aria-pressed={currentTab === "processed"} onClick={() => setTab("processed")}>
          Đã xử lý <span>{processedRows.length}</span>
        </Button>
        {!event.dailyQuestEvent && <Button variant={currentTab === "support" ? "primary" : "secondary"}
          aria-pressed={currentTab === "support"} onClick={() => setTab("support")}>Hỗ trợ <span>{event.supportMemberIds?.length ?? 0}</span></Button>}
      </div>
      {editable && currentTab !== "support" && <Button variant="secondary" onClick={onAdd} disabled={busy}><Plus size={16} aria-hidden="true" /> Thêm người</Button>}
    </div>
    {!editable && <p className="hint">{event.cancelledAt ? "Sự kiện đã hủy" : event.dailyQuestEvent ? "Ghi điểm tự động theo ngày hoàn thành" : "Đã chốt điểm"}</p>}
    {currentTab === "support" ? <EventSupportList event={event} rows={rows} members={members} club={club}
      editable={editable} busy={busy} ended={now >= eventEndsAt(event)} onAction={onAction} onEdit={setSupportEdit} /> :
    !currentRows.length ? <Empty title={currentTab === "pending" ? "Không có đăng ký chờ xử lý" : "Chưa có kết quả"} /> :
      <ul className="event-approval-list">
        {currentRows.map(result => {
          const { row, group, evidence, proofs } = result;
          const member = members.get(row.memberId);
          const name = member?.name ?? "Thành viên";
          const round = legacy ? memberEventRows(club, event, row).findIndex(item => item.id === row.id) + 1 : 0;
          const label = legacy ? `${name} · Lượt ${round}` : name;
          const recorded = recordedEventQuantity(group);
          const proofAvailable = member?.role === "member" && !event.cancelledAt && proofs.some(item => !!item.view.evidence);
          const proofPending = proofs.some(item => item.view.canReview);
          const mayChange = editable && member?.role === "member" && row.status !== "withdrawn";
          const mayReapprove = !event.requiresEvidence ||
            (row.autoDeclinedAt === undefined && hasEventCorrectionEvidence(perRound ? group : [row]));
          const showCorrection = mayChange && (row.status === "confirmed" || (row.status === "declined" && mayReapprove));
          const status = row.status === "confirmed" && perRound ? `${recorded} ${event.dailyQuestEvent ? "ngày hoàn thành" : "lượt"}` : eventRegistrationLabel(row, evidence, now, scoringOpen);
          const points = row.status === "confirmed" && !event.cancelledAt
            ? perRound ? eventQuantityPoints(event.points, recorded) : activityPointsFor(club, row) : undefined;
          const showStatus = currentTab === "processed" || (event.requiresEvidence && !proofPending);
          const approveLabel = perRound ? "Nhập số lượt" : "Duyệt tham gia";
          return <li className="event-approval-row" key={row.id}>
            <div className="event-approval-person">
              {member && <Avatar memberId={member.id} name={name} photoId={member.avatarId} size="small" />}
              <div className="event-approval-name">
                <MemberName memberId={row.memberId} />
                {(round > 0 || showStatus) &&
                  <small>{[round > 0 && `Lượt ${round}`, showStatus && status, points !== undefined && `${formatScore(points)} điểm`]
                    .filter(Boolean).join(" · ")}</small>}
              </div>
            </div>
            <div className="event-approval-actions">
              {proofAvailable && <Button className="event-approval-icon" aria-label={`${proofPending ? "Duyệt" : "Xem"} minh chứng · ${label}`}
                title={proofPending ? "Duyệt minh chứng" : "Xem minh chứng"} variant={proofPending ? "primary" : "secondary"}
                disabled={busy} onClick={() => onProof(result)}>
                <Paperclip size={17} aria-hidden="true" />
              </Button>}
              {currentTab === "pending" && mayChange && !event.requiresEvidence && <>
                <Button className="event-approval-icon" aria-label={`${approveLabel} · ${label}`} title={approveLabel}
                  disabled={busy} onClick={() => {
                    if (perRound) onReview(row, "rounds");
                    else if (event.scoringMode === "contribution") onReview(row, "approve");
                    else onQuickApprove(row);
                  }}>
                  {perRound ? <ListOrdered size={18} aria-hidden="true" /> : <Check size={19} aria-hidden="true" />}
                </Button>
                <Button className="event-approval-icon" variant="secondary" aria-label={`Không duyệt · ${label}`}
                  title="Không duyệt" disabled={busy} onClick={() => onReview(row, "decline")}><X size={18} aria-hidden="true" /></Button>
              </>}
              {showCorrection && <Button className="event-approval-icon" variant="secondary" aria-label={`Chỉnh kết quả · ${label}`}
                title="Chỉnh kết quả" disabled={busy} onClick={() => onReview(row, "correct")}><MoreHorizontal size={19} aria-hidden="true" /></Button>}
            </div>
          </li>;
        })}
      </ul>}
  </Dialog>;
}

function EventSupportList({ event, rows, club, members, editable, busy, ended, onAction, onEdit }: {
  event: ClubEvent; rows: ParticipantResult[]; club: Club; members: ReadonlyMap<string, Member>;
  editable: boolean; busy: boolean; ended: boolean; onAction: Act;
  onEdit: (edit: { member: Member; deduction?: PointDeduction; refund?: boolean }) => void;
}) {
  const selected = new Set(event.supportMemberIds);
  const counts = new Map<string, number>();
  for (const { row, group } of rows) {
    if (row.status !== "withdrawn") counts.set(row.memberId, (counts.get(row.memberId) ?? 0) + recordedEventQuantity(group));
  }
  const people = [...counts.keys()].flatMap(id => {
    const member = members.get(id);
    return member?.role === "member" ? [member] : [];
  }).sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)) || a.name.localeCompare(b.name, "vi"));
  if (!people.length) return <Empty title="Chưa có thành viên đăng ký" />;
  return <ul className="event-approval-list">
    {people.map(member => {
      const supporting = selected.has(member.id);
      const attending = (counts.get(member.id) ?? 0) > 0;
      const deduction = eventSupportDeduction(club, event.id, member.id);
      const charged = deduction ? activityPointsFor(club, { ...deduction, kind: "deduction", quantity: deduction.points }) : 0;
      return <li className="event-approval-row event-support-row" key={member.id}>
        <div className="event-approval-person">
          <Avatar memberId={member.id} name={member.name} photoId={member.avatarId} size="small" />
          <div className="event-approval-name">
            <MemberName memberId={member.id} />
            <small>{deduction ? `Vắng hỗ trợ · ${formatScore(charged)} điểm`
              : supporting ? attending ? "Đã tham gia hỗ trợ" : "Đã chọn hỗ trợ" : "Chưa chọn"}</small>
          </div>
        </div>
        {editable && <div className="event-approval-actions">
          {deduction ? <>
            <Button variant="secondary" disabled={busy} onClick={() => onEdit({ member, deduction })}
              aria-label={`Sửa điểm trừ · ${member.name}`}>Sửa</Button>
            <Button variant="secondary" disabled={busy} onClick={() => onEdit({ member, deduction, refund: true })}
              aria-label={`Hủy khoản trừ · ${member.name}`}>Hủy trừ</Button>
          </> : <>
            <Button variant="secondary" disabled={busy} aria-label={`${supporting ? "Bỏ chọn" : "Chọn"} hỗ trợ · ${member.name}`}
              onClick={() => void onAction("setEventSupport", { eventId: event.id, memberId: member.id, selected: !supporting },
                supporting ? "Đã bỏ chọn hỗ trợ" : "Đã chọn người hỗ trợ", false)}>
              {supporting ? "Bỏ chọn" : "Chọn"}
            </Button>
            {supporting && ended && !attending && <Button disabled={busy} onClick={() => onEdit({ member })}
              aria-label={`Ghi vắng hỗ trợ · ${member.name}`}>Ghi vắng</Button>}
          </>}
        </div>}
      </li>;
    })}
  </ul>;
}

function SupportAbsenceDialog({ event, club, member, deduction, refund, busy, onAction, onClose }: {
  event: ClubEvent; club: Club; member: Member; deduction?: PointDeduction; refund?: boolean; busy: boolean; onAction: Act; onClose: () => void;
}) {
  const [amount, setAmount] = useState(deduction ? String(deduction.points) : "");
  const [id] = useState(uid);
  const points = parseScoreInput(amount);
  const valid = isPointAmount(points) && points > 0;
  const charge = valid ? activityPointsFor(club, { kind: "deduction", date: event.endDate, memberId: member.id, quantity: points }) : 0;
  const label = refund ? "Hủy khoản trừ" : deduction ? "Lưu điểm trừ" : "Ghi vắng và trừ điểm";
  return <Dialog title={refund ? "Hủy điểm trừ vắng hỗ trợ" : "Vắng hỗ trợ"} description={<>{event.name} · <MemberName memberId={member.id} /></>}
    onClose={onClose} busy={busy}>
    <form onSubmit={async e => {
      const fields = formData(e);
      if (busy) return;
      if (refund && deduction) {
        if (await onAction("cancelPointDeduction", { id: deduction.id, reason: fields.reason }, "Đã hoàn lại điểm", false)) onClose();
      } else if (valid && await onAction("deductPoints", { id, eventId: event.id, memberId: member.id,
        points, reason: fields.reason, replacesId: deduction?.id }, "Đã ghi điểm trừ vắng hỗ trợ", false)) onClose();
    }}>
      {!refund && <>
        <Field label="Số điểm trừ"><ScoreInput value={amount} onChange={e => setAmount(e.currentTarget.value)} required /></Field>
        {valid && <p className="event-result-points">Tính vào Điểm trừ <strong>{formatScore(charge)} điểm</strong></p>}
      </>}
      <Field label={refund ? "Lý do hủy khoản trừ" : "Ghi chú (không bắt buộc)"}>
        <textarea name="reason" rows={2} required={refund} minLength={refund ? 3 : undefined} maxLength={300} />
      </Field>
      <FormFooter label={label} busy={busy} disabled={!refund && !valid} onCancel={onClose} />
    </form>
  </Dialog>;
}

function memberEventRows(club: Club, event: ClubEvent, row: ActivityRegistration) {
  return (club.activityRegistrations ?? []).filter(item => item.eventId === event.id && item.memberId === row.memberId);
}

function ParticipantResultDialog({ club, event, row, action, busy, onAction, onClose }: {
  club: Club; event: ClubEvent; row: ActivityRegistration; action: PendingResultAction | "correct";
  busy: boolean; onAction: Act; onClose: () => void;
}) {
  const perRound = event.scoringMode === "perRound";
  const perPerson = event.scoringMode === "contribution";
  const correction = action === "correct";
  const rows = memberEventRows(club, event, row);
  const knownCount = recordedEventQuantity(rows);
  const [previousResult] = useState(() => eventMemberResultVersion(event, rows));
  const [previousQuantity] = useState(knownCount);
  const [choice, setChoice] = useState<Correction>(action !== "correct" ? action : perRound ? "rounds"
    : row.status === "declined" ? "approve" : perPerson ? "contribution" : "decline");
  const [count, setCount] = useState(row.status === "confirmed" ? String(previousQuantity) : "");
  const [contribution, setContribution] = useState(row.contributionPoints === undefined ? "" : String(row.contributionPoints));
  const numberOfRounds = Number(count);
  const contributionPoints = parseScoreInput(contribution);
  const needsPoints = choice === "contribution" || (choice === "approve" && perPerson);
  const minRounds = row.status === "declined" ? 1 : 0;
  const valid = choice === "rounds" ? count !== "" && isEventRoundQuantity(numberOfRounds) && numberOfRounds >= minRounds
    : !needsPoints || isPointAmount(contributionPoints);
  const memberPoints = (memberRows: ActivityRegistration[]) => {
    const projected = { ...club, activityRegistrations: memberRows };
    return memberRows.reduce((sum, item) => sum + (item.status === "confirmed" && !item.supersededBy
      ? Math.round(100 * activityPointsFor(projected, item)) : 0), 0) / 100;
  };
  const oldPoints = perRound ? eventQuantityPoints(event.points, knownCount) : memberPoints(rows);
  const newPoints = !valid ? undefined : perRound
    ? eventQuantityPoints(event.points, choice === "decline" ? 0 : numberOfRounds)
    : memberPoints(rows.map(item => item.id !== row.id ? item : {
      ...item, status: choice === "decline" ? "declined" : "confirmed",
      contributionPoints: needsPoints ? contributionPoints : undefined,
    }));
  const title = correction ? "Chỉnh kết quả" : choice === "rounds" ? "Nhập số lượt tham gia"
    : choice === "approve" ? "Duyệt tham gia sự kiện" : "Không duyệt tham gia";
  return <Dialog title={title} description={<>{event.name} · <MemberName memberId={row.memberId} /></>} onClose={onClose} busy={busy}>
    <form onSubmit={async e => {
      const fields = formData(e);
      if (!valid || busy) return;
      const memberData = { eventId: event.id, memberId: row.memberId, previousResult, reason: fields.reason };
      const resultData = { id: row.id, previousResult, reason: fields.reason };
      const request = choice === "rounds" ? { name: "saveEventRounds", data: { ...memberData, quantity: numberOfRounds, previousQuantity } }
        : choice === "contribution" ? { name: "saveEventContribution", data: { ...resultData, contributionPoints } }
        : choice === "decline" && perRound ? { name: "declineEventParticipant", data: memberData }
        : { name: "reviewActivity", data: { ...resultData, confirmed: choice === "approve", contributionPoints: needsPoints ? contributionPoints : undefined } };
      if (await onAction(request.name, request.data, "Đã cập nhật kết quả duyệt", false)) onClose();
    }}>
      {correction && <Field label="Cách chỉnh kết quả">
        <select value={choice} onChange={e => setChoice(e.currentTarget.value as Correction)}>
          {perRound && <option value="rounds">{row.status === "declined" ? "Duyệt lại và nhập số lượt" : "Đổi số lượt"}</option>}
          {!perRound && row.status === "declined" && <option value="approve">Duyệt lại</option>}
          {perPerson && row.status === "confirmed" && <option value="contribution">Đổi điểm đóng góp</option>}
          {row.status === "confirmed" && <option value="decline">Đổi sang từ chối</option>}
        </select>
      </Field>}
      {choice === "rounds" && <EventRoundField value={count} onChange={setCount} min={minRounds} />}
      {needsPoints && <Field label="Điểm đóng góp"><ScoreInput value={contribution}
        onChange={e => setContribution(e.currentTarget.value)} required /></Field>}
      {newPoints !== undefined && <p className="event-result-points">
        {correction ? <>Điểm sự kiện <strong>{formatScore(oldPoints)} → {formatScore(newPoints)}</strong></>
          : <>Điểm sự kiện <strong>{formatScore(newPoints)}</strong></>}
      </p>}
      <Field label={correction ? "Lý do điều chỉnh" : "Ghi chú (không bắt buộc)"}>
        <textarea name="reason" rows={2} required={correction} minLength={correction ? 3 : undefined} maxLength={500} />
      </Field>
      <FormFooter label={correction ? "Lưu kết quả" : choice === "rounds" ? "Lưu số lượt" : choice === "approve" ? "Duyệt và tính điểm" : "Lưu kết quả"}
        onCancel={onClose} busy={busy} disabled={!valid} />
    </form>
  </Dialog>;
}

function AddParticipantDialog({ event, members, registrations, busy, onAction, onClose }: {
  event: ClubEvent; members: Member[]; registrations: ActivityRegistration[];
  busy: boolean; onAction: Act; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [memberId, setMemberId] = useState("");
  const [roundId, setRoundId] = useState<string>();
  const [roundQuantity, setRoundQuantity] = useState("1");
  const [requestId] = useState(uid);
  const multiple = allowsMultipleEventRounds(event);
  const perRound = event.scoringMode === "perRound";
  const contribution = event.scoringMode === "contribution";
  const eventRows = registrations.filter(row => row.eventId === event.id);
  const singleRound = (id: string) => {
    const rows = eventRows.filter(row => row.memberId === id && !row.supersededBy);
    return perRound ? eventRoundRegistration(rows) : rows.find(row => row.status !== "withdrawn") ?? rows[0];
  };
  const candidates = members.filter(member => member.role !== "admin" && canAttendEvent(member, event) &&
    (multiple || singleRound(member.id)?.status !== "confirmed"));
  const search = query.trim().toLocaleLowerCase("vi");
  const matches = candidates.filter(member => (member.name + " " + member.studentId).toLocaleLowerCase("vi").includes(search))
    .sort((a, b) => a.name.localeCompare(b.name, "vi") || a.studentId.localeCompare(b.studentId));
  const selected = matches.find(member => member.id === memberId);
  const memberRows = eventRows.filter(row => row.memberId === memberId);
  const eligibleRounds = memberRows.filter(row => row.status !== "confirmed");
  const chosenRound = roundId ?? eligibleRounds.find(row => row.status === "pending")?.id ?? "";
  const previous = multiple ? eligibleRounds.find(row => row.id === chosenRound) : selected && singleRound(selected.id);
  return <Dialog title="Thêm người đã tham gia" description={event.name} onClose={onClose} busy={busy}>
    {candidates.length ? <form onSubmit={async e => {
      const fields = formData(e);
      if (!selected) return;
      const ok = await onAction("addEventParticipant", {
        eventId: event.id, memberId: selected.id, reason: fields.reason,
        registrationId: multiple ? previous?.id ?? requestId : undefined,
        previousStatus: previous?.status, previousDecisionAt: previous?.reviewedAt ?? previous?.submittedAt,
        previousResult: eventMemberResultVersion(event, memberRows),
        contributionPoints: contribution ? parseScoreInput(fields.contributionPoints) : undefined,
        ...(perRound ? { quantity: Number(roundQuantity), previousQuantity: recordedEventQuantity(memberRows) } : {}),
      }, `Đã ghi nhận ${selected.name} tham gia sự kiện`, false);
      if (ok) onClose();
    }}>
      <Field label="Tìm theo tên hoặc MSSV">
        <input type="search" value={query} onChange={e => { setQuery(e.target.value); setMemberId(""); setRoundId(undefined); setRoundQuantity("1"); }} />
      </Field>
      <Field label="Thành viên">
        <select required name="memberId" value={selected?.id ?? ""} onChange={e => { setMemberId(e.target.value); setRoundId(undefined); setRoundQuantity("1"); }}>
          <option value="" disabled>{matches.length ? "Chọn thành viên" : "Không tìm thấy thành viên phù hợp"}</option>
          {matches.map(member => {
            const row = multiple ? undefined : singleRound(member.id);
            return <MemberOption memberId={member.id} key={member.id}>{member.studentId && ` · ${member.studentId}`}{row && ` · ${registrationStatusLabel(row)}`}</MemberOption>;
          })}
        </select>
      </Field>
      {multiple && selected && <Field label="Lượt xác nhận">
        <select value={chosenRound} onChange={e => setRoundId(e.target.value)}>
          <option value="">Thêm lượt mới</option>
          {eligibleRounds.map(row => <option key={row.id} value={row.id}>Lượt {memberRows.indexOf(row) + 1} · {registrationStatusLabel(row)}</option>)}
        </select>
      </Field>}
      {previous?.status === "declined" && <Field label="Lý do thay đổi kết quả"><textarea key={memberId} name="reason" required minLength={3} maxLength={500} /></Field>}
      {contribution && selected && <ContributionField key={selected.id} />}
      {perRound && selected && <EventRoundField value={roundQuantity} onChange={setRoundQuantity} min={1} pointsPerRound={event.points} />}
      <p className="hint">Xác nhận sẽ ghi {perRound ? "tổng số lượt và điểm tương ứng" : contribution ? "số điểm bạn nhập" : event.participationMultiplier !== undefined
        ? "điểm theo thứ tự lượt đã duyệt" : `${formatScore(event.points)} điểm`} vào tuần {dateLabel(weekId(event.endDate))} – {dateLabel(addDays(weekId(event.endDate), 6), true)}{event.requiresEvidence ? " · Lượt được BĐH xác nhận trực tiếp được miễn gửi minh chứng" : ""}</p>
      <div className="form-footer">
        <Button variant="secondary" onClick={onClose} disabled={busy}>Quay lại</Button>
        <Button type="submit" disabled={busy || !selected}>Xác nhận tham gia</Button>
      </div>
    </form> : <p className="dialog-copy">Không còn thành viên nào có thể thêm vào sự kiện này</p>}
  </Dialog>;
}

const eventChangeCopy = {
  cancel: {
    action: "cancelEvent", title: "Hủy sự kiện", label: "Xác nhận hủy sự kiện", message: "Đã hủy sự kiện",
    description: "Sự kiện sẽ ngừng nhận đăng ký và tạm ngừng tính điểm, BĐH có thể khôi phục sự kiện trong lịch sử",
  },
  restore: {
    action: "restoreEvent", title: "Khôi phục sự kiện", label: "Xác nhận khôi phục", message: "Đã khôi phục sự kiện",
    description: "Điểm của các đăng ký đã duyệt sẽ được tính lại, thành viên có thể đăng ký nếu sự kiện còn hạn",
  },
  delete: {
    action: "deleteEvent", title: "Xóa sự kiện", label: "Xóa vĩnh viễn", message: "Đã xóa sự kiện",
    description: "Sự kiện, đăng ký, điểm và minh chứng liên quan sẽ bị xóa, thao tác này không thể hoàn tác",
  },
};

function EventChangeDialog({ mode, event, busy, onAction, onClose }: {
  mode: EventChange;
  event: ClubEvent;
  busy: boolean;
  onAction: Act;
  onClose: () => void;
}) {
  const copy = eventChangeCopy[mode];
  return (
    <Dialog title={copy.title} description={event.name} onClose={onClose} busy={busy}>
      <form onSubmit={async e => {
        e.preventDefault();
        const data: Record<string, unknown> = { id: event.id };
        if (mode === "restore") data.cancelledAt = event.cancelledAt;
        if (mode === "delete") data.confirm = event.id;
        if (await onAction(copy.action, data, copy.message, false)) onClose();
      }}>
        <p className="dialog-copy">{copy.description}</p>
        <div className="form-footer">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Quay lại</Button>
          <Button variant={mode === "restore" ? "primary" : "danger"} type="submit" disabled={busy}>{copy.label}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function eventRegistrationLabel(
  row: ActivityRegistration, evidence: ReturnType<typeof eventEvidenceView> | null | undefined, now: number, scoringOpen: boolean,
) {
  if (row.status === "pending" && !scoringOpen) return "Đã hết hạn duyệt";
  if (row.status === "pending" && evidence) {
    if (evidence.evidence) return "Minh chứng đang chờ duyệt";
    return now >= evidence.uploadExpiresAt ? "Hết hạn gửi minh chứng" : "Chưa gửi minh chứng";
  }
  return registrationStatusLabel(row);
}

function eventEvidenceButton(row: ActivityRegistration, evidence: ReturnType<typeof eventEvidenceView>) {
  if (evidence.canReview) return "Duyệt minh chứng";
  if (row.status === "declined" && evidence.canUpload) return "Gửi lại minh chứng";
  return evidence.evidence ? "Xem minh chứng" : "Gửi minh chứng";
}
export function WeeklyActivityPoints({ club, me, isAdmin, week, weeklyScores, committeeFilter = "all", busy,
  onAction, lockedManualKeys, mode }: ActivityProps & {
  weeklyScores: WeeklyScore[]; committeeFilter?: CommitteeFilter; lockedManualKeys?: string[]; mode?: "add" | "deduct";
}) {
  const [member, setMember] = useState<Member | null>(null);
  const [search, setSearch] = useState("");
  const close = useCallback(() => setMember(null), []);
  const canEditPoints = isAdmin && !!mode && canEditWeeklyScore(week);
  const deducting = mode === "deduct";
  const actionLabel = deducting ? "Trừ điểm" : "Cộng điểm";
  const scoresByMember = new Map(weeklyScores.map(score => [score.memberId, score]));
  const roster = club.members.filter(m => scoresByMember.has(m.id) && (isAdmin || m.id === me.id) && matchesCommittee(m, committeeFilter));
  const rosterIds = new Set(roster.map(m => m.id));
  const deductions = (club.pointDeductions ?? []).filter(r => r.week === week && rosterIds.has(r.memberId));
  const query = search.trim().toLocaleLowerCase("vi");
  const members = roster.filter(m => (m.name+" "+m.studentId).toLocaleLowerCase("vi").includes(query));
  const sharingColumns = sharingKinds.filter(kind => members.some(member => scoresByMember.get(member.id)?.sharingAdjustment?.[kind]));
  const includeRetired = members.some(member => !!scoresByMember.get(member.id)?.criterionPoints?.[retiredScoreCriteriaKey]);
  const rated = activeRatedActivities(club);
  const activityColumns = activityScoreColumns(visibleScoreCriteriaForRange(club, week, addDays(week, 6)), includeRetired, rated,
    committeesInScores(members.map(member => scoresByMember.get(member.id))));
  const ratedDescription = rated.length ? rated.map(kind => activityLabels[kind]).join(", ") + " hiển thị số lượt. " : "";
  return <div className="activity-sections">
    <section className="panel"><PanelHead title={canEditPoints ? actionLabel + " trong tuần" : isAdmin ? "Chi tiết điểm trong tuần" : "Điểm của tôi trong tuần"} description={`Tuần ${dateLabel(week)} – ${dateLabel(addDays(week,6))}. ${ratedDescription}Sự kiện, điểm theo ban, điểm riêng và điểm trừ hiển thị số điểm`} />
      {isAdmin?<div className="activity-search"><input aria-label="Tìm thành viên" placeholder="Tìm tên hoặc MSSV" value={search} onChange={e=>setSearch(e.target.value)}/></div>:null}
      <div className="table-scroll"><table><thead><tr><th>Thành viên</th><th>Đạt phiếu điểm danh</th>{activityColumns.map(column => <th key={column.key}>{column.label}</th>)}
        {sharingColumns.map(kind => <th key={kind}>{sharingScoreLabels[kind]}</th>)}</tr></thead><tbody>
        {members.map(m => {
          const score = scoresByMember.get(m.id);
          return <tr key={m.id}>
            <td><MemberName as="strong" memberId={m.id} /><small className="score-committee">{memberCommitteeNames(m)}</small>{canEditPoints ? <div className="member-point-actions">
              <Button variant={deducting ? "danger" : "secondary"} aria-label={`${actionLabel} · ${m.name}`}
                disabled={busy} onClick={() => setMember(m)}>{actionLabel}</Button>
            </div> : null}</td>
            <td className="center">{score?.passed ?? 0}</td>
            {activityColumns.map(column => <td className="center" key={column.key}>{formatActivityScoreColumnValue(score, column)}</td>)}
            {sharingColumns.map(kind => <td className="center" key={kind}>{formatBoardScore(score?.sharingAdjustment?.[kind] ?? 0)}</td>)}
          </tr>;
        })}
      </tbody></table></div>
      {isAdmin && !members.length && <p className="activity-search" role="status">Không có thành viên phù hợp trong tuần này</p>}
    </section>
    {mode !== "add" && deductions.length > 0 ? <section className="panel"><PanelHead title={isAdmin?"Các khoản trừ điểm trong tuần":"Các khoản trừ điểm của tôi"} description="Điểm được trừ trực tiếp, lý do chỉ hiển thị cho BĐH và thành viên liên quan" />
      <div className="activity-list">{deductions.map(row => <article className="activity-item" key={row.id}>
        <div><MemberName as="strong" memberId={row.memberId} /><DeductionDetails club={club} row={row} /></div>
      </article>)}</div>
    </section> : null}
    {canEditPoints && member ? <Dialog title={<>{actionLabel} · <MemberName memberId={member.id} /></>}
      description={`Tuần ${dateLabel(week)} – ${dateLabel(addDays(week,6))}`} onClose={close} busy={busy}>
      {deducting ? <DeductionForm club={club} member={member} week={week} busy={busy} onAction={onAction} onClose={close}/> :
        <ManualForm club={club} member={member} committeeFilter={committeeFilter} week={week} busy={busy} onAction={onAction}
          onClose={close} lockedManualKeys={lockedManualKeys} />}
    </Dialog>:null}
  </div>;
}
function EventForm({ event, busy, onAction, onClose }: { event?: ClubEvent; busy: boolean; onAction: Act; onClose: () => void }) {
  const [id] = useState(uid);
  const [name, setName] = useState(event?.name ?? "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [initialBody] = useState<BulletinBody>(() => {
    const content = event?.description ?? "";
    const contentFormat = event?.descriptionFormat;
    const richContent = event?.richDescription;
    const imported = contentFormat || richContent ? undefined : pastedMarkdownEmphasis(content);
    return { content: imported ?? content, contentFormat: imported ? "emphasis" : contentFormat, richContent };
  });
  const [draft, setDraft] = useState<BulletinBody | undefined>(initialBody);
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [scoreSource, setScoreSource] = useState<"shared" | "individual" | "legacy">(
    event?.scoringMode === "contribution" ? "individual" : event && !event.scoringMode ? "legacy" : "shared");
  const [participation, setParticipation] = useState<"single" | "perRound">(event?.scoringMode === "perRound" ? "perRound" : "single");
  const [sharedPoints, setSharedPoints] = useState(String(event && event.scoringMode !== "contribution" ? event.points : defaultEventPoints));
  const currentDay = today();
  const [startDate, setStartDate] = useState(event?.startDate ?? currentDay);
  const [endDate, setEndDate] = useState(event?.endDate ?? currentDay);
  const [startTime, setStartTime] = useState(event?.startTime ?? "");
  const [endTime, setEndTime] = useState(event?.endTime ?? "");
  const questEvent = event?.dailyQuestEvent === true;
  const scoringLocked = !!event && (questEvent || !!event.cancelledAt || !endDate || !canChangeEventScores({ endDate }));
  const minEndDate = event || startDate > currentDay ? startDate : currentDay;
  return <Dialog title={event ? scoringLocked ? "Sửa thông tin sự kiện" : "Sửa sự kiện" : "Tạo sự kiện"} onClose={onClose} busy={busy} wide
    className={editorExpanded ? "event-composer-dialog bulletin-editor-expanded" : "event-composer-dialog"}>
  <form onSubmit={async e => {
    const fields = formData(e);
    if (!draft || busy) return;
    const body = !event || draft !== initialBody
      ? { description: draft.content, descriptionFormat: draft.contentFormat, richDescription: draft.richContent ?? null } : {};
    const action = event ? "editEvent" : "createEvent";
    const message = event ? "Đã cập nhật sự kiện" : "Đã tạo sự kiện và mở đăng ký";
    const scoring = scoringLocked ? {} : {
      requiresEvidence: fields.requiresEvidence === "on",
      scoringMode: scoreSource === "legacy" ? undefined : scoreSource === "individual" ? "contribution" : participation,
      points: scoreSource === "shared" ? parseScoreInput(sharedPoints) : undefined,
    };
    if (await onAction(action, { ...fields, ...body, ...scoring, id: event?.id ?? id }, message, false)) onClose();
  }}>
    <div className="event-compose-layout">
      <div className="event-compose-details">
        <div className="event-compose-overview">
          <TitleField label="Tên sự kiện" name="name" value={name} onChange={setName} minLength={2} maxLength={160}
            placeholder="Ví dụ: Hỗ trợ ngày hội sinh viên" autoFocus busy={busy} />
          <Field label="Địa điểm (không bắt buộc)"><input name="location" value={location} maxLength={eventLocationLimit}
            onChange={e => setLocation(e.currentTarget.value)} /></Field>
        </div>
        {questEvent ? <p className="hint">{eventScheduleLabel(event!)}</p> : <>
        <div className="form-grid event-schedule-fields">
          <Field label="Ngày bắt đầu"><input name="startDate" type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
          <Field label="Giờ bắt đầu"><TimeInput name="startTime" value={startTime} onChange={e => setStartTime(e.currentTarget.value)} /></Field>
          <Field label="Ngày kết thúc"><input name="endDate" type="date" required min={minEndDate} value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
          <Field label="Giờ kết thúc"><TimeInput name="endTime" min={(startDate === endDate && startTime) || undefined}
            value={endTime} onChange={e => setEndTime(e.currentTarget.value)} /></Field>
        </div>
        <p className="hint event-schedule-hint">Giờ Việt Nam · Có thể để trống</p>
        </>}
        {scoringLocked && !questEvent && <p className="notice">
          {event?.cancelledAt ? "Sự kiện đã hủy. Bạn vẫn có thể sửa thông tin và ngày giờ" :
            "Đã chốt điểm theo ngày kết thúc đang chọn. Bạn vẫn có thể sửa thông tin và ngày giờ"}
        </p>}
      </div>
      <div className="event-compose-writing">
      <div className="event-compose-description">
        <Suspense fallback={<p className="hint" role="status">Đang mở trình soạn mô tả…</p>}>
          <BulletinRichEditor label="Mô tả sự kiện (không bắt buộc)" contentLimit={eventDescriptionLimit}
            initial={initialBody} busy={busy} expanded={editorExpanded} onExpand={() => setEditorExpanded(value => !value)}
            onDraftChange={setDraft} />
        </Suspense>
        {!draft && <p className="form-error" role="alert">
          Rút gọn mô tả hoặc giảm định dạng. Mô tả tối đa {eventDescriptionLimit} ký tự
        </p>}
      </div>
      <div className="event-compose-settings">
        {questEvent ? <p className="hint">{eventPointsLabel(event!)}</p> : <>
        <Field label="Cách nhập điểm">
          <select disabled={scoringLocked} value={scoreSource} onChange={e => setScoreSource(e.target.value as typeof scoreSource)}>
            {event && !event.scoringMode && <option value="legacy">Giữ cách tính hiện tại</option>}
            <option value="shared">Điểm chung cho sự kiện</option>
            <option value="individual">Điểm riêng từng người</option>
          </select>
        </Field>
        {scoreSource === "shared" && <>
          <Field label="Mức điểm">
            <ScoreInput value={sharedPoints} onChange={e => setSharedPoints(e.currentTarget.value)} required disabled={scoringLocked} />
          </Field>
          <Field label="Cách tính theo lượt">
            <select disabled={scoringLocked} value={participation} onChange={e => setParticipation(e.target.value as typeof participation)}>
              <option value="single">Tính một lần</option>
              <option value="perRound">Tính theo số lượt</option>
            </select>
          </Field>
          <p className="hint">{participation === "perRound"
            ? "BĐH nhập tổng số lượt thực tế. Điểm bằng mức điểm nhân với số lượt"
            : "Mỗi thành viên được duyệt nhận mức điểm đã nhập một lần"}</p>
        </>}
        {scoreSource === "legacy" && event && <p className="hint">{eventPointsLabel(event)}</p>}
        {scoreSource === "individual" && <p className="hint">BĐH nhập số điểm riêng cho từng thành viên khi xác nhận tham gia</p>}
        <label className="event-history"><input type="checkbox" name="requiresEvidence" disabled={scoringLocked} defaultChecked={event?.requiresEvidence} /> Yêu cầu minh chứng</label>
        <p className="hint">Thành viên gửi ảnh hoặc link đến hết ngày thứ 2 sau khi sự kiện kết thúc. BĐH duyệt và chỉnh điểm đến hết ngày thứ {scoreChangeDays}, theo giờ Việt Nam
          {endDate && !scoringLocked && ` · Hạn duyệt ${dateLabel(scoreChangeThrough(endDate), true)}`}
        </p>
        <p className="hint">Các lượt đã duyệt được tính vào tuần kết thúc sự kiện</p>
        </>}
      </div>
      </div>
    </div>
    <FormFooter label={event ? "Lưu thay đổi" : "Tạo và mở đăng ký"} onCancel={onClose} busy={busy} disabled={!draft} />
  </form>
  </Dialog>;
}
type ManualFormProps = { club: Club; member: Member; committeeFilter: CommitteeFilter; week: string; busy: boolean; onAction: Act;
  onClose: () => void; lockedManualKeys?: string[] };

const criterionSelection = (id: string) => `criterion:${id}`;

function manualEntryDateLimits(member: Member, week: string, criterion?: ScoreCriterion) {
  const first = member.joined > week ? member.joined : week;
  const last = addDays(week, 6);
  if (!criterion) return { min: first, max: last };
  const min = criterion.startsOn > first ? criterion.startsOn : first;
  const day = today();
  const eligibleThrough = member.left && member.left < day ? member.left : day;
  const max = eligibleThrough < last ? eligibleThrough : last;
  return { min, max };
}

function ManualForm(props: ManualFormProps) {
  const [selection, setSelection] = useState<string>("special");
  const builtInKinds = ["special", "committee", ...activeRatedActivities(props.club)] as const;
  const criteria = activeScoreCriteria(props.club).filter(criterion => {
    const { min, max } = manualEntryDateLimits(props.member, props.week, criterion);
    return min <= max;
  });
  const criterion = criteria.find(item => criterionSelection(item.id) === selection);
  const kind = criterion ? "criterion" : builtInKinds.find(item => item === selection) ?? "special";
  const key = criterion ? criterionSelection(criterion.id) : kind;
  const rows = editableManualActivities(props.club, props.member.id, props.week, kind, new Set(props.lockedManualKeys), criterion?.id);
  return <>
    <Field label="Mục cộng điểm">
      <select value={key} onChange={event => setSelection(event.target.value)}>
        {builtInKinds.map(item => <option key={item} value={item}>{item === "special" ? "Điểm cộng chung" : activityLabels[item]}</option>)}
        {criteria.map(item => <option key={item.id} value={criterionSelection(item.id)}>{item.name}</option>)}
      </select>
    </Field>
    {kind === "committee" ? <CommitteeEntryForm {...props} rows={rows} /> :
      <ManualEntryForm key={key} {...props} kind={kind} criterion={criterion} old={rows[0]} />}
  </>;
}

function CommitteeEntryForm(props: ManualFormProps & { rows: ManualActivity[] }) {
  const options = committeeKinds.map(committee => ({
    committee, row: props.rows.find(row => activeScoreCommittee(row.committee) === committee),
  }));
  const [committee, setCommittee] = useState<CommitteeKind | "">(() => {
    const assigned = memberCommittees(props.member);
    if (isCommitteeKind(props.committeeFilter) && assigned.includes(props.committeeFilter)) return props.committeeFilter;
    const saved = options.filter(option => option.row);
    if (saved.length === 1) return saved[0].committee;
    return assigned.length === 1 ? assigned[0] : "";
  });
  const selected = options.find(option => option.committee === committee);
  return <>
    <Field label="Ban">
      <select name="committee" value={committee} onChange={event => setCommittee(event.target.value as CommitteeKind)}>
        <option value="" disabled>Chọn ban để ghi điểm</option>
        {options.map(({ committee: option, row }) => <option key={option} value={option}>
          {committeeLabels[option]}{row ? ` · ${formatScore(activityPointsFor(props.club, row))} điểm` : ""}
        </option>)}
      </select>
    </Field>
    {selected && <ManualEntryForm key={selected.committee} {...props} kind="committee" committee={selected.committee} old={selected.row} />}
  </>;
}

function ManualEntryForm({club,member,week,kind,busy,onAction,onClose,committee,criterion,old}:ManualFormProps & {
  kind: ManualActivityKind; committee?: CommitteeKind; criterion?: ScoreCriterion; old?: ManualActivity;
}) {
  const [entryId] = useState(uid);
  const dates = manualEntryDateLimits(member, week, criterion);
  const [date, setDate] = useState(() => {
    const initial = old?.date ?? (week === weekId() ? today() : dates.max);
    if (!criterion) return initial;
    return initial < dates.min ? dates.min : initial > dates.max ? dates.max : initial;
  });
  const direct = kind === "special", byCommittee = kind === "committee";
  const quantityLabel = criterion ? `Số lượt ${criterion.name} trong tuần`
    : kind === "initiative" ? "Số sáng kiến trong tuần" : "Số lượt đồng đẳng viên trong tuần";
  return <form onSubmit={async e => {
    const f = formData(e);
    const value = direct || byCommittee
      ? { points: parseScoreInput(f.points) }
      : { quantity: Number(f.quantity) };
    if (await onAction("saveManualActivity", { ...f, ...value, kind, committee, criterionId: criterion?.id, memberId: member.id, week, entryId,
      previousEntryId: old?.id ?? null }, "Đã lưu điểm trong tuần", false)) onClose();
  }}>
    {direct || byCommittee ? (
      <Field label="Số điểm cộng">
        <ScoreInput name="points"
          defaultValue={old ? activityPointsFor(club, old) : direct ? 0 : undefined} required />
      </Field>
    ) : null}
    {!direct && !byCommittee ? <Field label={quantityLabel}><input name="quantity" type="number" min={0} max={10000} step={1} defaultValue={old?.quantity??0} required /></Field> : null}
    <Field label="Ngày ghi nhận hoạt động"><input name="date" type="date" min={dates.min} max={dates.max} value={date} onChange={e=>setDate(e.target.value)} required /></Field>
    <Field label="Giờ thực tế"><TimeInput name="time" defaultValue={old?.time} /></Field>
    <Field label="Ghi chú"><textarea name="note" defaultValue={old?.note??""} maxLength={500}/></Field>
    <p className="hint">{direct ? "Điểm cộng chung ghi vào cột Điểm riêng. Số điểm mới thay thế số đã lưu trong tuần. Nhập 0 để bỏ điểm"
      : byCommittee ? "Điểm được lưu riêng cho từng ban trong tuần. Nhập 0 để bỏ điểm của ban đang chọn"
      : criterion ? `Mỗi lượt ${formatScore(criterion.pointsPerOccurrence)} điểm. Lưu số lượt mới để thay số cũ trong tuần, nhập 0 để bỏ điểm`
      : "Lưu số lượt mới thay thế số cũ của mục này trong tuần, nhập 0 để bỏ điểm, điểm = số lượt × điểm/lượt trong cài đặt"}</p>
    <FormFooter label="Lưu điểm cộng" onCancel={onClose} busy={busy}/>
  </form>;
}

function DeductionDetails({ club, row }: { club: Club; row: PointDeduction }) {
  const amount = -activityPointsFor(club, { ...row, kind: "deduction", quantity: row.points });
  return <>
    <p><strong>{row.committee ? committeeScoreLabel(row.committee) : "Điểm trừ chung"} · −{formatScore(amount)} điểm</strong>
      {row.cancelledAt && " · Đã hủy"}</p>
    <p>{dateLabel(row.date, true)}{row.time && ` · ${row.time}`} · {row.reason}</p>
    {row.cancelReason && <p className="hint">{row.cancelReason}</p>}
  </>;
}

function DeductionForm({ club, member, week, busy, onAction, onClose }: {
  club: Club; member: Member; week: string; busy: boolean; onAction: Act; onClose: () => void;
}) {
  const [id, setId] = useState(uid);
  const [editing, setEditing] = useState<PointDeduction>();
  const [cancelId, setCancelId] = useState<string>();
  const committees = memberCommittees(club.members.find(item => item.id === member.id) ?? member);
  const rows = (club.pointDeductions ?? []).filter(row => row.memberId === member.id && row.week === week).reverse();
  const dates = manualEntryDateLimits(member, week);
  const entryForm = useRef<HTMLFormElement>(null);
  const reset = () => {
    setId(uid());
    setEditing(undefined);
  };
  const edit = (row: PointDeduction) => {
    setCancelId(undefined);
    setId(uid());
    setEditing(row);
    requestAnimationFrame(() => {
      entryForm.current?.scrollIntoView({ block: "nearest" });
      entryForm.current?.querySelector("select")?.focus({ preventScroll: true });
    });
  };

  return <>
    <form key={id} ref={entryForm} onSubmit={async event => {
      const fields = formData(event);
      if (await onAction("deductPoints", {
        ...fields, id, memberId: member.id, week, points: parseScoreInput(fields.points), replacesId: editing?.id,
      }, editing ? "Đã lưu điều chỉnh khoản trừ" : "Đã ghi nhận khoản trừ điểm", false)) reset();
    }}>
      {committees.length > 0 && <Field label="Mục trừ điểm">
        <select name="committee" required={!!editing} defaultValue={editing?.committee && committees.includes(editing.committee) ? editing.committee : ""}>
          <option value="" disabled={!!editing}>{editing ? "Chọn ban" : "Điểm trừ chung"}</option>
          {committees.map(committee => <option key={committee} value={committee}>{committeeScoreLabel(committee)}</option>)}
        </select>
      </Field>}
      <Field label="Số điểm trừ cơ bản"><ScoreInput name="points" defaultValue={editing?.points} required placeholder="Nhập số điểm cần trừ" /></Field>
      <Field label="Ngày ghi nhận khoản trừ"><input name="date" type="date" min={dates.min} max={dates.max}
        defaultValue={editing?.date ?? (week === weekId() ? today() : dates.max)} required /></Field>
      <Field label="Giờ thực tế"><TimeInput name="time" defaultValue={editing?.time} /></Field>
      <Field label="Lý do trừ điểm (bắt buộc)"><textarea name="reason" defaultValue={editing?.reason} minLength={3} maxLength={500} required /></Field>
      <p className="hint">Hệ số trừ điểm được áp dụng theo cài đặt của tháng ghi nhận</p>
      <FormFooter label={editing ? "Lưu điều chỉnh" : "Trừ điểm"} onCancel={editing ? reset : onClose} busy={busy} />
    </form>
    {rows.length > 0 && <div className="deduction-history"><h3>Lịch sử trừ điểm trong tuần</h3>
      {rows.map(row => <div className="deduction-row" key={row.id}>
        <DeductionDetails club={club} row={row} />
        <p className="hint">Người ghi nhận <MemberName memberId={row.createdBy} /></p>
        {!row.cancelledAt && (cancelId === row.id
          ? <form onSubmit={async event => {
            const fields = formData(event);
            if (await onAction("cancelPointDeduction", { id: row.id, reason: fields.reason }, "Đã hủy khoản trừ, điểm được tính lại", false)) setCancelId(undefined);
          }}>
            <Field label="Lý do hủy khoản trừ"><textarea name="reason" minLength={3} maxLength={500} required /></Field>
            <FormFooter label="Xác nhận hủy khoản trừ" onCancel={() => setCancelId(undefined)} busy={busy} />
          </form>
          : <div className="member-point-actions">
            {row.committee && committees.length > 0 && <Button variant="secondary" disabled={busy || editing?.id === row.id}
              onClick={() => edit(row)}>Sửa khoản trừ</Button>}
            <Button variant="secondary" disabled={busy || editing?.id === row.id}
              onClick={() => setCancelId(row.id)}>Hủy khoản trừ</Button>
          </div>)}
      </div>)}
    </div>}
  </>;
}
