"use client";

import { TimeInput } from "./time-input";
import { CalendarDays, Check, ChevronDown, MapPin, Paperclip, Pencil, Plus, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, dateLabel, isMemberOnDate, monthDays, monthLabel, today, uid, usesFixedAttendancePenalties, weekday, weekId, type Club, type Member } from "../lib/club";
import { pastedMarkdownEmphasis } from "../lib/bulletin-format";
import type { BulletinBody } from "../lib/bulletin";
import {
  activeScoreCommittee, activityLabels, activityName, activityPointsFor, activityStatusLabels, allowsMultipleEventRounds, canAttendEvent, canChangeEventScores, canEditEventAbsenceRounds, canSetEventLate, compareEventEnd, criterionPointScope, defaultEventPoints,
  dailyQuestEventPointLimit, editableManualActivities, eventAbsenceDeduction, eventAbsenceRate, eventDescriptionLimit, eventEndsAt, eventForActivity, eventLatePenalty, eventLateRounds, eventLocationLimit, eventMemberResultVersion, eventPointsForRounds, eventQuantityPoints, eventRoundRegistration,
  eventRoundQuantityLimit, eventScheduleLabel, eventStartsAt, hasEventCorrectionEvidence, isEventOpen, isEventRoundQuantity, isPointAmount, isRatedPointScope, memberEventRegistrations, monthlyPointScope, monthlyPointsFor, recordedEventQuantity, registrationStatusLabel,
  type ActivityRegistration, type ClubEvent, type EventRoster, type ManualActivity, type MonthlyPointScope, type PointDeduction,
} from "../lib/activity";
import { committeeKinds, committeeLabels, committeeScoreLabel, memberCommitteeNames, matchesCommittee, type CommitteeFilter } from "../lib/committees";
import { eventEvidenceView } from "../lib/event-evidence";
import { activeRatedActivities, activeScoreCriteria, isPeerSupportBeforeRestoration, isRatedActivityKind, type RatedActivityKind, type ScoreCriterion } from "../lib/score-criteria";
import { scoreChangeCutoff, scoreChangeDays, scoreChangeThrough } from "../lib/score-deadlines";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { vietnamInputTime } from "../lib/vietnam-date-time";
import { EvidencePanel, EvidenceSubmittedTime } from "./duty-evidence";
import { Avatar, Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";
import { MemberName, MemberOption } from "./member-identity";
import { ScoreInput } from "./score-input";
import { EventRoundField } from "./event-round-field";
import { EventDescription } from "./event-description";

const BulletinRichEditor = lazy(() => import("./bulletin-rich-editor"));
type ActivityProps = {club:Club;me:Member;isAdmin:boolean;week:string;busy:boolean;onAction:Act};
type Act = (action: string, data: Record<string, unknown>, message: string, close?: boolean) => Promise<boolean>;
type EventChange = "restore" | "delete";
type EventDialog = { mode: "create" } | { mode: "edit"; event: ClubEvent } | { mode: EventChange; event: ClubEvent };
type ParticipantTab = "pending" | "processed";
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
  if (event.dailyQuestEvent) return `${formatScore(event.points)} điểm mỗi ngày hoàn thành đủ nhiệm vụ · Tối đa ${dailyQuestEventPointLimit} điểm/người`;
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

function eventRegistrationsByMember(rows: ActivityRegistration[]) {
  const groups = new Map<string, ActivityRegistration[]>();
  for (const row of rows) {
    const group = groups.get(row.memberId);
    if (group) group.push(row);
    else groups.set(row.memberId, [row]);
  }
  return groups;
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
            {activityStatusLabels[status]}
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
  const [onlyEditable, setOnlyEditable] = useState(false);
  const [dateFilter, setDateFilter] = useState({ from: "", through: "" });
  const [eventFilter, setEventFilter] = useState("");
  const [manager, setManager] = useState<{ eventId: string; tab: ParticipantTab }>();
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState<{ row: ActivityRegistration; action: ParticipantAction }>();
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
  const events = [...(club.events ?? [])].sort(compareEventEnd);
  const scoringOpenIds = new Set(events.filter(event => canChangeEventScores(event, currentTime)).map(event => event.id));
  const isEditable = (event: ClubEvent) => scoringOpenIds.has(event.id) && !event.cancelledAt && !event.dailyQuestEvent;
  const { from, through } = dateFilter;
  const editableFilter = isAdmin && onlyEditable;
  const hasFilters = !!(from || through || editableFilter);
  const invalidDateRange = !!from && !!through && from > through;
  const matchesDateRange = (event: ClubEvent) =>
    !invalidDateRange && (!from || event.endDate >= from) && (!through || event.startDate <= through);
  const matchesEditFilter = (event: ClubEvent) => !editableFilter || isEditable(event);
  const visibleEvents = events.filter(event =>
    matchesDateRange(event) && matchesEditFilter(event) && (showHistory || isEventOpen(event, currentTime)));
  const nextEventUpdate = events.reduce((next, event) => {
    if (event.cancelledAt) return next;
    const end = eventEndsAt(event);
    const cutoff = isAdmin && !event.dailyQuestEvent ? scoreChangeCutoff(event.endDate) : Infinity;
    return Math.min(next, end > now ? end : Infinity, cutoff > now ? cutoff : Infinity);
  }, Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextEventUpdate)) return;
    const timer = window.setTimeout(onEvidenceSaved, Math.min(2_147_000_000, Math.max(0, nextEventUpdate - Date.now() + 100)));
    return () => window.clearTimeout(timer);
  }, [nextEventUpdate, onEvidenceSaved]);
  const visibleEventIds = new Set(visibleEvents.map(event => event.id));
  const focusedEvent = events.find(event => event.id === focusEvent?.id);
  const focusInRange = !!focusedEvent && matchesDateRange(focusedEvent);
  const focusPassesEditFilter = !!focusedEvent && matchesEditFilter(focusedEvent);
  const focusVisible = !!focusEvent && visibleEventIds.has(focusEvent.id);
  const lastFocus = useRef<typeof focusEvent>(undefined);
  useEffect(() => {
    if (!focusEvent || !focusedEvent || lastFocus.current === focusEvent) return;
    if (!focusVisible) {
      if (!focusInRange) setDateFilter({ from: focusedEvent.startDate, through: focusedEvent.endDate });
      if (!focusPassesEditFilter) setOnlyEditable(false);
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
  }, [focusEvent, focusedEvent, focusInRange, focusPassesEditFilter, focusVisible]);
  const selectedEvent = visibleEventIds.has(eventFilter) ? eventFilter : "";
  const registrations = (club.activityRegistrations ?? []).filter(r => r.kind === "event" && (isAdmin || r.memberId === me.id));
  const reviewableMemberIds = new Set(club.members.filter(member => member.role === "member").map(member => member.id));
  const allCards = events.map(event => {
    const eventRows = registrations.filter(row => row.eventId === event.id);
    const byMember = eventRegistrationsByMember(eventRows);
    const groups = event.scoringMode === "perRound" ? [...byMember.values()]
      : eventRows.filter(row => !row.supersededBy).map(row => [row]);
    const ownRows = eventRows.filter(row => row.memberId === me.id && !row.supersededBy && row.status !== "withdrawn");
    const proofRows = (isAdmin ? eventRows : ownRows).filter(row => {
      const evidence = eventEvidenceView(row, event, me, now);
      return isAdmin ? reviewableMemberIds.has(row.memberId) && evidence.canReview
        : evidence.canUpload && (!evidence.evidence || row.status === "declined");
    });
    const scoringOpen = scoringOpenIds.has(event.id);
    const awaitingRegistration = isAdmin && !event.cancelledAt && scoringOpen && !event.requiresEvidence
      ? groups.filter(group => group.some(row => reviewableMemberIds.has(row.memberId) && !row.supersededBy && row.status === "pending")).length : 0;
    return { event, eventRows, groups, ownRows, proofRows, awaitingRegistration, scoringOpen };
  });
  const cards = allCards.filter(({ event }) => visibleEventIds.has(event.id));
  const endedToReview = isAdmin && !showHistory ? allCards.filter(({ event, awaitingRegistration, proofRows }) =>
    matchesDateRange(event) && matchesEditFilter(event) && !visibleEventIds.has(event.id) &&
    (awaitingRegistration > 0 || proofRows.length > 0)) : [];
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
  const eventChange = eventDialog && (eventDialog.mode === "restore" || eventDialog.mode === "delete") &&
    canChangeEventScores(eventDialog.event, currentTime) ? eventDialog : null;
  const roundNumber = (row: ActivityRegistration) => registrations
    .filter(item => item.eventId === row.eventId && item.memberId === row.memberId)
    .findIndex(item => item.id === row.id) + 1;

  function updateDateFilter(next: typeof dateFilter) {
    setDateFilter(next);
    setEventFilter("");
    if (next.from || next.through) setShowHistory(true);
  }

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

  function chooseParticipantResult(row: ActivityRegistration, action: ParticipantAction) {
    const event = participantResults?.event;
    if (!event) return;
    const needsContribution = event.scoringMode === "contribution" && (row.status !== "confirmed" || row.quantity <= 0);
    if (action === "lateRounds" && event.scoringMode !== "perRound" && !allowsMultipleEventRounds(event) && !needsContribution) {
      const rows = memberEventRegistrations(club, event.id, row.memberId);
      void onAction("setEventAttendanceDetails", { id: row.id, late: true, previousResult: eventMemberResultVersion(event, rows) },
        "Đã ghi 1 lượt đi muộn", false);
      return;
    }
    setReview({ row, action });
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
        <div className="event-filters">
          <Field label="Từ ngày">
            <input type="date" value={from} aria-invalid={invalidDateRange || undefined}
              onChange={event => updateDateFilter({ ...dateFilter, from: event.currentTarget.value })} />
          </Field>
          <Field label="Đến ngày">
            <input type="date" value={through} aria-invalid={invalidDateRange || undefined}
              onChange={event => updateDateFilter({ ...dateFilter, through: event.currentTarget.value })} />
          </Field>
          {hasFilters && <Button variant="secondary" onClick={() => {
            updateDateFilter({ from: "", through: "" });
            setOnlyEditable(false);
          }}>Xóa lọc</Button>}
          <div className="event-filter-options">
            <label className="event-history">
              <input type="checkbox" checked={showHistory} onChange={event => setShowHistory(event.currentTarget.checked)} />
              Hiện cả sự kiện đã kết thúc
            </label>
            {isAdmin && <label className="event-history">
              <input type="checkbox" checked={onlyEditable} onChange={event => {
                const checked = event.currentTarget.checked;
                setOnlyEditable(checked);
                if (checked) setShowHistory(true);
              }} />
              Chỉ hiện sự kiện còn hạn chỉnh sửa
            </label>}
          </div>
          {invalidDateRange && <p className="form-error" role="status">Ngày bắt đầu lọc phải trước hoặc trùng ngày kết thúc lọc.</p>}
        </div>
      </div>
      {endedToReview.length > 0 && <Button className="event-ended-review" variant="secondary" onClick={() => {
        const first = endedToReview[0];
        setShowHistory(true);
        showRegistrations(first.event.id);
      }}>
        Xử lý sự kiện đã kết thúc <span className="activity-count">{endedToReview.length}</span>
      </Button>}
      {cards.length ? <div className="activity-list">{cards.map(({ event, eventRows, ownRows, proofRows, awaitingRegistration, scoringOpen }) => {
        const perRound = event.scoringMode === "perRound";
        const own = perRound ? eventRoundRegistration(ownRows) : ownRows[0];
        const multiple = allowsMultipleEventRounds(event);
        const ended = now >= eventEndsAt(event);
        const cancelled = !!event.cancelledAt;
        const absent = !isAdmin && !cancelled && eventAbsenceDeduction(club, event.id, me.id);
        const evidence = own && event.requiresEvidence ? eventEvidenceView(own, event, me, now) : null;
        const startsLater = now < eventStartsAt(event);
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
              {!multiple && !cancelled && !ended && scoringOpen && own?.status==="pending" ? <Button variant="secondary" disabled={busy} onClick={()=>onAction("withdrawActivity",{id:own.id},"Đã rút đăng ký",false)}>Rút đăng ký</Button> : null}
              {!event.dailyQuestEvent && <Button variant="secondary" onClick={() => isAdmin ? showRegistrations(event.id) : setRosterEvent(event)}>
                Danh sách đăng ký <span className="activity-count">{eventRoster?.[event.id]?.length ?? 0}</span>
              </Button>}
              {isAdmin && <details className="event-management">
                <summary className="btn secondary">Quản lý <ChevronDown size={15} aria-hidden="true" /></summary>
                <div className="event-management-menu">
                  <Button variant="secondary" onClick={() => showRegistrations(event.id)}>
                    {event.dailyQuestEvent ? "Kết quả nhiệm vụ" : "Người tham gia"}
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setEventDialog({ mode: "edit", event })}>
                    {isEditable(event) ? "Sửa sự kiện" : "Sửa thông tin"}
                  </Button>
                  {cancelled && scoringOpen && <Button variant="secondary" disabled={busy}
                    onClick={() => setEventDialog({ mode: "restore", event })}>Khôi phục sự kiện</Button>}
                  {scoringOpen && <Button variant="danger" disabled={busy} onClick={() => setEventDialog({ mode: "delete", event })}>Xóa sự kiện</Button>}
                </div>
              </details>}
            </div>
            <div className="event-card-meta">
              {!cancelled && <span className="event-points">{eventPointsLabel(event)}</span>}
              {!cancelled && ended && !event.dailyQuestEvent && <span>{scoringOpen
                ? `Hạn duyệt và chỉnh điểm đến hết ${dateLabel(scoreChangeThrough(event.endDate), true)}` : "Đã chốt điểm"}</span>}
              {!cancelled && event.requiresEvidence && (multiple || isAdmin || !own?.confirmedDirectly) && <span>Cần ảnh hoặc link minh chứng</span>}
              {absent && <Badge status="absent">Vắng {absent.absenceRounds ?? 1} lượt</Badge>}
              {!cancelled && own && eventLateRounds(own) > 0 && <span>Đi muộn {eventLateRounds(own)} lượt · −{formatScore(eventLatePenalty(club, own))} điểm</span>}
              {!absent && own && !event.dailyQuestEvent && !multiple && !cancelled && <Badge status={own.status === "confirmed" ? "attending" : own.status === "pending" ? "pending" : "neutral"}>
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
      })}</div> : hasFilters || showHistory ? <Empty title="Không có sự kiện phù hợp" />
        : <Empty title="Chưa có sự kiện đang mở">{isAdmin ? "Bấm Tạo sự kiện để nhập tên, điểm và khoảng ngày diễn ra" : "Sự kiện do BĐH tạo sẽ xuất hiện ở đây để bạn đăng ký"}</Empty>}
    </section>
    {!isAdmin && <section className="panel activity-panel event-results" ref={results} tabIndex={-1}>
      <PanelHead title="Kết quả tham gia của tôi" description="Điểm nhiệm vụ ghi theo ngày hoàn thành. Lượt do BĐH duyệt tính vào tuần kết thúc sự kiện" />
      <div className="activity-search"><Field label="Lọc theo sự kiện"><select value={selectedEvent} onChange={e=>setEventFilter(e.target.value)}><option value="">Tất cả sự kiện</option>{visibleEvents.map(event=><option key={event.id} value={event.id}>{event.name}{event.cancelledAt ? " (đã hủy)" : ""}</option>)}</select></Field></div>
      {!resultGroups.some(group => group.rows.length) ? <Empty title="Chưa có kết quả tham gia" />
        : <div className="activity-list">{resultGroups.flatMap(({ rows }) => rows).map(({ row: r, event, group, evidence, proofs, pending, scoringOpen }) => {
        const cancelled = !!event.cancelledAt;
        const absent = !cancelled && eventAbsenceDeduction(club, event.id, r.memberId);
        const perRound = event.scoringMode === "perRound";
        const recorded = recordedEventQuantity(group);
        const participant = club.members.find(m => m.id === r.memberId);
        const points = cancelled || r.status !== "confirmed" ? 0
          : perRound ? eventPointsForRounds(event, recorded) : activityPointsFor(club, r);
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
        <Badge status={cancelled || absent ? "absent" : r.status==="confirmed"?"attending":r.status==="pending"?"pending":"neutral"}>{cancelled ? "Sự kiện đã hủy" : absent ? "Vắng" : event.dailyQuestEvent ? "Đã ghi điểm tự động" : eventRegistrationLabel(r, evidence, now, scoringOpen)}</Badge>
        {perRound && !cancelled && !absent && r.status === "confirmed" && <p className="hint">
          {recorded} {event.dailyQuestEvent ? "ngày hoàn thành" : "lượt đã ghi nhận"}{participant?.role === "member" && ` · ${formatScore(points)} điểm`}{r.decision && ` · ${r.decision}`}
        </p>}
        {!perRound && !absent && participant?.role !== "admin" && <p className="hint">{formatScore(points)} điểm đã ghi nhận{r.decision?` · ${r.decision}`:""}</p>}
        {perRound && !cancelled && !absent && r.status === "declined" && r.decision && <p className="hint">{r.decision}</p>}</div>
        <div className="activity-actions">
        {!cancelled && proofs.length === 1 && proofButton(proofs[0])}
        {!cancelled && proofs.length > 1 && <details className="event-manage">
          <summary>Minh chứng · {proofs.length} mục</summary>
          <div className="activity-actions">{proofs.map(proofButton)}</div>
        </details>}
        {!cancelled && now < eventEndsAt(event) && scoringOpen && pending?.memberId === me.id && <Button variant="secondary" disabled={busy}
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
      <EventParticipantDialog key={participantResults.event.id} {...participantResults} tab={manager.tab} club={club} busy={busy}
        setTab={tab => setManager({ ...manager, tab })} onClose={closeManager} now={now}
        onAdd={() => setAdding(true)} onProof={openParticipantProof} onReview={chooseParticipantResult} />}
    {addingParticipant && participantResults &&
      <AddParticipantDialog key={participantResults.event.id} event={participantResults.event} members={club.members}
        registrations={registrations} busy={busy} onAction={onAction} onClose={close} />}
    {editingResult && review && reviewEvent && (review.action === "absenceRounds" || review.action === "lateRounds"
      ? <EventAttendanceRoundsDialog key={review.row.id + review.action} club={club} event={reviewEvent} row={review.row} mode={review.action}
          busy={busy} onAction={onAction} onClose={close} />
      : <ParticipantResultDialog key={review.row.id} club={club} event={reviewEvent} row={review.row}
          action={review.action} busy={busy} onAction={onAction} onClose={close} />)}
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

type ApprovalAction = "approve" | "decline" | "rounds" | "contribution";
type AttendanceRoundsAction = "absenceRounds" | "lateRounds";
type ParticipantAction = ApprovalAction | AttendanceRoundsAction;

function canCorrectAttendance(event: ClubEvent, row: ActivityRegistration, rows: ActivityRegistration[]) {
  return row.status === "confirmed" || (row.status === "declined" && (!event.requiresEvidence ||
    (row.autoDeclinedAt === undefined && hasEventCorrectionEvidence(event.scoringMode === "perRound" ? rows : [row]))));
}

function EventParticipantDialog({ event, rows, scoringOpen, now, tab, setTab, club, busy, onClose, onAdd, onProof, onReview }: {
  event: ClubEvent; rows: ParticipantResult[]; scoringOpen: boolean; now: number; tab: ParticipantTab;
  setTab: (tab: ParticipantTab) => void; club: Club; busy: boolean; onClose: () => void; onAdd: () => void;
  onProof: (result: ParticipantResult) => void;
  onReview: (row: ActivityRegistration, action: ParticipantAction) => void;
}) {
  const editable = scoringOpen && !event.cancelledAt && !event.dailyQuestEvent;
  const currentTab = editable ? tab : "processed";
  const pendingRows = rows.filter(result => result.row.status === "pending");
  const processedRows = editable ? rows.filter(result => result.row.status !== "pending") : rows;
  const currentRows = currentTab === "pending" ? pendingRows : processedRows;
  const perRound = event.scoringMode === "perRound";
  const legacy = allowsMultipleEventRounds(event);
  const members = new Map(club.members.map(member => [member.id, member]));
  return <Dialog title={event.dailyQuestEvent ? "Kết quả nhiệm vụ" : "Danh sách đăng ký"} description={event.name} className="event-participants-dialog" onClose={onClose} busy={busy} focusDialog>
    <div className="event-participant-toolbar">
      <div className="event-participant-tabs" role="group" aria-label="Lọc người tham gia">
        {editable && <Button variant={currentTab === "pending" ? "primary" : "secondary"} aria-pressed={currentTab === "pending"} onClick={() => setTab("pending")}>
          Chờ xử lý <span>{pendingRows.length}</span>
        </Button>}
        <Button variant={currentTab === "processed" ? "primary" : "secondary"} aria-pressed={currentTab === "processed"} onClick={() => setTab("processed")}>
          Đã xử lý <span>{processedRows.length}</span>
        </Button>
      </div>
      {editable && <Button variant="secondary" onClick={onAdd} disabled={busy}><Plus size={16} aria-hidden="true" /> Thêm người</Button>}
    </div>
    {!editable && <p className="hint">{event.cancelledAt ? "Sự kiện đã hủy" : event.dailyQuestEvent ? "Ghi điểm tự động theo ngày hoàn thành" : "Đã chốt điểm"}</p>}
    {!currentRows.length ? <Empty title={currentTab === "pending" ? "Không có đăng ký chờ xử lý" : "Chưa có kết quả"} /> :
      <ul className="event-approval-list">
        {currentRows.map(result => {
          const { row, group, evidence, proofs } = result;
          const member = members.get(row.memberId);
          const name = member?.name ?? "Thành viên";
          const memberRows = perRound ? group : memberEventRegistrations(club, event.id, row.memberId);
          const round = legacy ? memberRows.findIndex(item => item.id === row.id) + 1 : 0;
          const label = legacy ? `${name} · Lượt ${round}` : name;
          const recorded = recordedEventQuantity(group);
          const proofAvailable = member?.role === "member" && !event.cancelledAt && proofs.some(item => !!item.view.evidence);
          const proofPending = proofs.some(item => item.view.canReview);
          const mayChange = editable && member?.role === "member" && row.status !== "withdrawn";
          const absenceRow = !legacy || eventRoundRegistration(memberRows)?.id === row.id;
          const absence = absenceRow && !event.cancelledAt ? eventAbsenceDeduction(club, event.id, row.memberId) : undefined;
          const canSetAbsence = mayChange && absenceRow && (!!absence || canEditEventAbsenceRounds(event, row, memberRows, now));
          const absencePoints = absence ? activityPointsFor(club, { ...absence, kind: "deduction", quantity: absence.points }) : 0;
          const canParticipate = canCorrectAttendance(event, row, memberRows) || row.status === "pending" && !event.requiresEvidence;
          const canSetLate = canSetEventLate(event, row);
          const lateRounds = eventLateRounds(row);
          const status = row.status === "confirmed" && perRound && recorded > 0
            ? event.dailyQuestEvent ? `${recorded} ngày hoàn thành` : `${activityStatusLabels.confirmed} · ${recorded} lượt`
            : eventRegistrationLabel(row, evidence, now, scoringOpen);
          const points = row.status === "confirmed" && !event.cancelledAt && recorded > 0
            ? perRound ? eventPointsForRounds(event, recorded) : activityPointsFor(club, row)
            : row.status === "declined" && !absence && !event.cancelledAt ? 0 : undefined;
          const showStatus = !!absence || currentTab !== "pending" || (event.requiresEvidence && !proofPending);
          const approve = perRound ? "rounds" : event.scoringMode === "contribution" && row.status === "confirmed" ? "contribution" : "approve";
          return <li className="event-approval-row" key={row.id}>
            <div className="event-approval-person">
              {member && <Avatar memberId={member.id} name={name} photoId={member.avatarId} size="small" />}
              <div className="event-approval-name">
                <MemberName memberId={row.memberId} />
                {(round > 0 || showStatus) &&
                  <small>{[round > 0 && `Lượt ${round}`, showStatus && (!absence || recorded > 0) && status, points !== undefined && `${formatScore(points)} điểm`,
                    absence && `Vắng ${absence.absenceRounds ?? 1} lượt (${formatScore(absencePoints)} điểm)`,
                    lateRounds > 0 && `Đi muộn ${lateRounds} lượt (−${formatScore(eventLatePenalty(club, row))} điểm)`]
                    .filter(Boolean).join(" · ")}</small>}
              </div>
            </div>
            <div className="event-approval-actions">
              {mayChange && <span className="event-result-control">
                <select className="event-result-select" aria-label={`Kết quả · ${label}`} value="" disabled={busy}
                  onChange={change => onReview(row, change.currentTarget.value as ParticipantAction)}>
                  <option value="" disabled>Chỉnh kết quả</option>
                  <option value="decline">{activityStatusLabels.declined}</option>
                  <option value="lateRounds" disabled={!canSetLate}>Đi muộn</option>
                  <option value="absenceRounds" disabled={!canSetAbsence}>Vắng</option>
                  <option value={approve} disabled={!canParticipate}>{activityStatusLabels.confirmed}</option>
                </select>
                <ChevronDown className="event-result-chevron" size={15} aria-hidden="true" />
              </span>}
              {proofAvailable && <Button className="event-approval-icon" aria-label={`${proofPending ? "Duyệt" : "Xem"} minh chứng · ${label}`}
                title={proofPending ? "Duyệt minh chứng" : "Xem minh chứng"} variant={proofPending ? "primary" : "secondary"}
                disabled={busy} onClick={() => onProof(result)}>
                <Paperclip size={17} aria-hidden="true" />
              </Button>}
            </div>
          </li>;
        })}
      </ul>}
  </Dialog>;
}

function ParticipantResultDialog({ club, event, row, action: choice, busy, onAction, onClose }: {
  club: Club; event: ClubEvent; row: ActivityRegistration; action: Exclude<ParticipantAction, AttendanceRoundsAction>;
  busy: boolean; onAction: Act; onClose: () => void;
}) {
  const perRound = event.scoringMode === "perRound";
  const perPerson = event.scoringMode === "contribution";
  const correction = row.status !== "pending";
  const rows = memberEventRegistrations(club, event.id, row.memberId);
  const knownCount = recordedEventQuantity(rows);
  const [previousResult] = useState(() => eventMemberResultVersion(event, rows));
  const [previousQuantity] = useState(knownCount);
  const [count, setCount] = useState(row.status === "confirmed" ? String(previousQuantity) : "");
  const [contribution, setContribution] = useState(row.contributionPoints === undefined ? "" : String(row.contributionPoints));
  const numberOfRounds = Number(count);
  const contributionPoints = parseScoreInput(contribution);
  const needsPoints = choice === "contribution" || (choice === "approve" && perPerson);
  const minRounds = 1;
  const valid = choice === "rounds" ? count !== "" && isEventRoundQuantity(numberOfRounds) && numberOfRounds >= minRounds
    : !!choice && (!needsPoints || isPointAmount(contributionPoints));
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
  const title = choice === "rounds" ? "Nhập số lượt tham gia"
    : choice === "decline" ? "Không duyệt tham gia" : "Ghi nhận tham gia";
  const submitLabel = !correction && choice === "rounds" ? "Lưu số lượt" : !correction && choice === "approve" ? "Duyệt và tính điểm" : "Lưu kết quả";
  return <Dialog title={title} description={<>{event.name} · <MemberName memberId={row.memberId} /></>} onClose={onClose} busy={busy}>
    <form onSubmit={async e => {
      const fields = formData(e);
      if (!valid || busy) return;
      const memberData = { eventId: event.id, memberId: row.memberId, previousResult, reason: fields.reason };
      const resultData = { id: row.id, previousResult, reason: fields.reason, onTime: choice !== "decline" };
      const request = choice === "rounds" ? { name: "saveEventRounds", data: { ...memberData, quantity: numberOfRounds, previousQuantity } }
        : choice === "contribution" ? { name: "saveEventContribution", data: { ...resultData, contributionPoints } }
        : choice === "decline" && perRound ? { name: "declineEventParticipant", data: memberData }
        : { name: "reviewActivity", data: { ...resultData, confirmed: choice === "approve", contributionPoints: needsPoints ? contributionPoints : undefined } };
      if (await onAction(request.name, request.data, "Đã cập nhật kết quả duyệt", false)) onClose();
    }}>
      {choice === "rounds" && <EventRoundField value={count} onChange={setCount} min={minRounds} />}
      {needsPoints && <Field label="Điểm đóng góp"><ScoreInput value={contribution}
        onChange={e => setContribution(e.currentTarget.value)} required /></Field>}
      {newPoints !== undefined && <p className="event-result-points">
        {correction ? <>Điểm sự kiện <strong>{formatScore(oldPoints)} → {formatScore(newPoints)}</strong></>
          : <>Điểm sự kiện <strong>{formatScore(newPoints)}</strong></>}
      </p>}
      <Field label={correction ? "Lý do điều chỉnh (không bắt buộc)" : "Ghi chú (không bắt buộc)"}>
        <textarea name="reason" rows={2} maxLength={500} />
      </Field>
      <FormFooter label={submitLabel} onCancel={onClose} busy={busy} disabled={!valid} />
    </form>
  </Dialog>;
}

function EventAttendanceRoundsDialog({ club, event, row, mode, busy, onAction, onClose }: {
  club: Club; event: ClubEvent; row: ActivityRegistration; mode: AttendanceRoundsAction; busy: boolean; onAction: Act; onClose: () => void;
}) {
  const late = mode === "lateRounds";
  const participating = row.status === "confirmed" && row.quantity > 0;
  const countLate = event.scoringMode === "perRound" && usesFixedAttendancePenalties(event.endDate);
  const oneLateRound = late && event.scoringMode !== "perRound" && !allowsMultipleEventRounds(event);
  const contribution = late && !participating && event.scoringMode === "contribution";
  const [version] = useState(() => eventMemberResultVersion(event, memberEventRegistrations(club, event.id, row.memberId)));
  const [count, setCount] = useState(() => String(late ? eventLateRounds(row) || 1
    : eventAbsenceDeduction(club, event.id, row.memberId)?.absenceRounds ?? row.absenceRounds ??
      (participating && event.scoringMode === "perRound" ? 0 : 1)));
  const title = oneLateRound ? "Ghi đi muộn" : late ? "Sửa lượt đi muộn" : "Sửa lượt vắng";
  const minimum = late && !participating ? 1 : 0;
  const maximum = late ? countLate ? participating ? row.quantity : eventRoundQuantityLimit : 1
    : !allowsMultipleEventRounds(event) && event.scoringMode !== "perRound" ? 1 : eventRoundQuantityLimit;
  const rounds = oneLateRound ? 1 : Number(count);
  const valid = oneLateRound || count !== "" && isEventRoundQuantity(rounds) && rounds >= minimum && rounds <= maximum;
  const rate = eventAbsenceRate(event);
  const penalty = late ? -eventLatePenalty(club, { ...row, status: "confirmed", quantity: Math.max(rounds, row.quantity), lateRounds: rounds })
    : activityPointsFor(club, { kind: "deduction", eventId: event.id, date: event.endDate, memberId: row.memberId,
      quantity: eventQuantityPoints(rate, rounds), absenceRounds: rounds });
  return <Dialog title={title} description={<>{event.name} · <MemberName memberId={row.memberId} /></>} busy={busy} onClose={onClose}>
    <form onSubmit={async event => {
      const fields = formData(event);
      if (valid && await onAction("setEventAttendanceDetails", { id: row.id, [mode]: rounds, previousResult: version, reason: fields.reason,
        ...(contribution ? { contributionPoints: parseScoreInput(fields.contributionPoints) } : {}) },
        late ? "Đã cập nhật lượt đi muộn" : "Đã cập nhật lượt vắng", false)) onClose();
    }}>
      {!oneLateRound && <Field label={late ? "Số lượt đi muộn" : "Số lượt vắng"} hint={late
        ? participating ? `Tối đa ${maximum} lượt đã tham gia. Nhập 0 để bỏ ghi muộn.` : "Ghi các lượt này là tham gia và đi muộn."
        : `Mức trừ ${formatScore(rate)} điểm mỗi lượt. Nhập 0 để bỏ ghi vắng.`}>
        <input type="number" required min={minimum} max={maximum} step={1} value={count} onChange={event => setCount(event.currentTarget.value)} />
      </Field>}
      {contribution && <Field label="Điểm đóng góp"><ScoreInput name="contributionPoints" required /></Field>}
      {valid && <p className="event-result-points">Điểm trừ <strong>{formatScore(penalty)} điểm</strong></p>}
      {(!late || !participating && row.status !== "pending") && <Field label="Lý do điều chỉnh (không bắt buộc)">
        <textarea name="reason" rows={2} maxLength={500} />
      </Field>}
      <FormFooter label={oneLateRound ? "Ghi đi muộn" : "Lưu số lượt"} onCancel={onClose} busy={busy} disabled={!valid} />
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
      {previous?.status === "declined" && <Field label="Lý do thay đổi kết quả (không bắt buộc)"><textarea key={memberId} name="reason" maxLength={500} /></Field>}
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
        const data = mode === "restore" ? { id: event.id, cancelledAt: event.cancelledAt } : { id: event.id, confirm: event.id };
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
export const pointEntryLabels = { add: "Cộng điểm", deduct: "Trừ điểm" } as const;
export type PointEntryMode = keyof typeof pointEntryLabels;

export function PointEntryMembers({ club, month, pointMode, roster, committeeFilter, canEdit, busy, onAction, lockedManualKeys }: {
  club: Club; month: string; roster: Member[]; committeeFilter: CommitteeFilter; canEdit: boolean;
  pointMode: PointEntryMode; busy: boolean; onAction: Act; lockedManualKeys?: string[];
}) {
  const [selection, setSelection] = useState<Member>();
  const [search, setSearch] = useState("");
  const close = useCallback(() => setSelection(undefined), []);
  const grouped = roster.filter(member => matchesCommittee(member, committeeFilter));
  const query = search.trim().toLocaleLowerCase("vi");
  const members = grouped.filter(m => `${m.name} ${m.studentId}`.toLocaleLowerCase("vi").includes(query));
  const label = pointEntryLabels[pointMode];
  return <div className="activity-sections">
    <section className="panel">
      <PanelHead title="Thành viên" />
      <div className="activity-search"><input type="search" aria-label="Tìm thành viên" placeholder="Tìm tên hoặc MSSV"
        value={search} onChange={event => setSearch(event.target.value)} /></div>
      <ul className="point-entry-members activity-list" role="list">
        {members.map(m => <li key={m.id}>
          <div><MemberName as="strong" memberId={m.id} /><small className="score-committee">{memberCommitteeNames(m)}</small></div>
          {canEdit && <div className="member-point-actions">
            <Button variant={pointMode === "add" ? "secondary" : "danger"} aria-label={`${label} · ${m.name}`} disabled={busy}
              onClick={() => setSelection(m)}>{label}</Button>
          </div>}
        </li>)}
      </ul>
      {!members.length && <p className="activity-search" role="status">Không có thành viên phù hợp trong tháng này</p>}
    </section>
    {canEdit && selection ? <Dialog title={<>{label} · <MemberName memberId={selection.id} /></>}
      description={monthLabel(month)} onClose={close} busy={busy} portal>
      <PointAdjustmentForm club={club} member={selection} month={month} pointMode={pointMode} busy={busy} onAction={onAction} onClose={close} />
      <div className="point-entry-options">
        <PointHistory club={club} member={selection} month={month} pointMode={pointMode} busy={busy}
          onAction={onAction} lockedManualKeys={lockedManualKeys} />
      </div>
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
          <Field label="Tên sự kiện">
            <input name="name" value={name} onChange={event => setName(event.currentTarget.value)} required minLength={2}
              maxLength={160} placeholder="Ví dụ: Hỗ trợ ngày hội sinh viên" autoFocus />
          </Field>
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
        {usesFixedAttendancePenalties(endDate) && <p className="hint">
          Vắng không báo trừ 1 điểm mỗi lượt. Muộn quá 30 phút áp dụng mức trừ trong Cài đặt Đội.
        </p>}
        <p className="hint">Khi sự kiện kết thúc, lượt đang chờ chuyển thành Không duyệt và tính 0 điểm.</p>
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
type PointFormProps = { member: Member; month: string; busy: boolean; onAction: Act; onClose: () => void };

function manualEntryDates(member: Member, month: string, criterion?: ScoreCriterion) {
  const day = today();
  const eligible = monthDays(month).filter(date => isMemberOnDate(member, date) &&
    (!criterion || (criterion.startsOn <= date && date <= day)));
  return { min: eligible[0], max: eligible.at(-1), initial: eligible.findLast(date => date <= day) ?? eligible[0] };
}

function PointAdjustmentForm({ club, member, month, pointMode, busy, onAction, onClose }: PointFormProps & {
  club: Club; pointMode: PointEntryMode;
}) {
  const adding = pointMode === "add";
  const entryFor = (scope: MonthlyPointScope) => {
    const saved = monthlyPointsFor(club, member.id, month, pointMode, scope);
    const countBased = adding && isRatedPointScope(scope);
    const amount = countBased ? saved.quantity : saved.points;
    return { ...saved, scope, countBased, operationId: uid(), value: saved.hasSaved ? formatScore(amount) : "" };
  };
  const [pointScope, setPointScope] = useState<"common" | "committee" | "personal">("common");
  const [entry, setEntry] = useState<ReturnType<typeof entryFor> | undefined>(() => adding ? undefined : entryFor(""));
  const byCommittee = pointScope === "committee";
  const amount = parseScoreInput(entry?.value);
  const clearing = !!entry?.hasSaved && !entry.value.trim();
  const valid = !!entry && (clearing || (entry.countBased ? isEventRoundQuantity(amount) : isPointAmount(amount)));
  const clearHint = entry?.hasSaved ? "Để trống rồi lưu để xóa tổng đã nhập." : undefined;
  const recorded = Date.parse(entry?.recordedAt ?? "");
  const recordedAt = Number.isFinite(recorded) ? vietnamInputTime(recorded) : "";
  const builtIn = activeRatedActivities(club).filter(kind => !isPeerSupportBeforeRestoration(club, kind, month + "-01"));
  const criteria = activeScoreCriteria(club).filter(criterion => manualEntryDates(member, month, criterion).min);
  const setValue = (value: string) => setEntry(current => current && { ...current, value });
  if (!manualEntryDates(member, month).min) return <p className="hint">Thành viên không có ngày hoạt động trong tháng này.</p>;
  return <form onSubmit={async event => {
    const fields = formData(event);
    if (!entry || !valid || busy) return;
    const update = clearing ? { clear: true } : {
      reason: fields.reason,
      ...(entry.countBased ? { quantity: amount } : { points: amount }),
    };
    const saved = await onAction("saveMonthlyPoints", {
      memberId: member.id, month, scope: entry.scope, mode: pointMode, ...update,
      expectedRevision: entry.revision, operationId: entry.operationId,
    }, clearing ? "Đã xóa tổng điểm đã nhập" : adding ? "Đã lưu tổng điểm cộng của tháng" : "Đã lưu tổng điểm trừ của tháng", false);
    if (saved) onClose();
  }}>
    <Field label="Phạm vi điểm">
      <select name="pointScope" value={pointScope} onChange={event => {
        const selected = event.currentTarget.value as typeof pointScope;
        setPointScope(selected);
        setEntry(selected === "personal" ? entryFor("personal") : selected === "common" && !adding ? entryFor("") : undefined);
      }}>
        <option value="common">Điểm chung</option>
        <option value="committee">Điểm theo ban</option>
        <option value="personal">{activityLabels.special}</option>
      </select>
    </Field>
    {(byCommittee || pointScope === "common" && adding) && <Field label={byCommittee ? "Ban" : "Tiêu chí"}>
      <select name={byCommittee ? "committee" : "criterion"} required value={entry?.scope ?? ""} onChange={event => {
        const selected = event.currentTarget.value;
        setEntry(selected ? entryFor(selected as MonthlyPointScope) : undefined);
      }}>
        <option value="">{byCommittee ? "Chọn ban" : "Chọn tiêu chí"}</option>
        {byCommittee ? committeeKinds.map(committee => <option key={committee} value={committee}>{committeeLabels[committee]}</option>) : <>
          {builtIn.map(kind => <option key={kind} value={kind}>{activityLabels[kind]}</option>)}
          {criteria.map(criterion => <option key={criterion.id} value={criterionPointScope(criterion.id)}>{criterion.name}</option>)}
        </>}
      </select>
    </Field>}
    {entry && <>
      {entry.countBased ? <Field label="Tổng số lượt trong tháng" hint={clearHint ?? "Điểm tính theo hệ số của tiêu chí đã chọn."}>
        <input name="quantity" type="number" min={0} max={10000} step={1} required={!clearing} value={entry.value}
          onChange={event => setValue(event.currentTarget.value)} />
      </Field> : <Field label={adding ? "Tổng điểm cộng của tháng" : "Tổng điểm trừ của tháng"} hint={clearHint}>
        <ScoreInput name="points" required={!clearing} value={entry.value} onChange={event => setValue(event.currentTarget.value)} />
      </Field>}
      {recordedAt && <p className="hint">Cập nhật gần nhất {dateLabel(recordedAt.slice(0, 10), true)} · {recordedAt.slice(11)}</p>}
      <Field label={adding ? "Lý do cộng điểm" : "Lý do trừ điểm"}>
        <textarea key={entry.scope} name="reason" required={!clearing && !entry.countBased} minLength={clearing || entry.countBased ? undefined : 3}
          maxLength={500} defaultValue={entry.reason} />
      </Field>
    </>}
    <FormFooter label={clearing ? "Xóa tổng đã nhập" : adding ? "Lưu điểm cộng" : "Lưu điểm trừ"} onCancel={onClose} busy={busy} disabled={!valid} />
  </form>;
}

function ManualEntryForm({ member, month, kind, busy, onAction, onClose, criterion, old: initialEntry }: PointFormProps & {
  kind: RatedActivityKind | "criterion"; criterion?: ScoreCriterion; old?: ManualActivity;
}) {
  const [entryId] = useState(uid);
  const [old] = useState(initialEntry);
  const dates = manualEntryDates(member, month, criterion);
  if (!dates.min) return <p className="hint">Thành viên không có ngày hoạt động trong tháng này.</p>;
  const quantityLabel = criterion ? `Số lượt ${criterion.name}`
    : kind === "initiative" ? "Số sáng kiến" : "Số lượt hỗ trợ đồng đẳng";
  return <form onSubmit={async e => {
    const f = formData(e);
    if (await onAction("saveManualActivity", { ...f, quantity: Number(f.quantity), kind, criterionId: criterion?.id, memberId: member.id, month, entryId,
      previousEntryId: old?.id ?? null, expectedUpdatedAt: old?.updatedAt }, "Đã lưu điểm", false)) onClose();
  }}>
    <Field label={quantityLabel}><input name="quantity" type="number" min={0} max={10000} step={1} defaultValue={old?.quantity ?? 0} required /></Field>
    <Field label="Ngày ghi nhận hoạt động"><input name="date" type="date" min={dates.min} max={dates.max} defaultValue={old?.date ?? dates.initial} required /></Field>
    <Field label="Giờ thực tế"><TimeInput name="time" defaultValue={old?.time} /></Field>
    <Field label="Lý do ghi điểm"><textarea name="note" defaultValue={old?.note ?? ""} maxLength={500}/></Field>
    {criterion && <p className="hint">Mỗi lượt {formatScore(criterion.pointsPerOccurrence)} điểm</p>}
    {old && <p className="hint">Nhập 0 để bỏ điểm của khoản đang chọn</p>}
    <FormFooter label="Lưu điểm" onCancel={onClose} busy={busy}/>
  </form>;
}

function PointHistory({ club, member, month, pointMode, busy, onAction, lockedManualKeys }: Omit<PointFormProps, "onClose"> & {
  club: Club; pointMode: PointEntryMode; lockedManualKeys?: string[];
}) {
  const [editing, setEditing] = useState<{ key: string; action: "edit" | "cancel" }>();
  const matchesPeriod = (row: ManualActivity | PointDeduction) => row.memberId === member.id &&
    row.date.startsWith(month + "-") && !row.monthlyPointEdits;
  const rows = (pointMode === "add"
    ? (club.manualActivities ?? []).filter(row => matchesPeriod(row) && !row.individual)
      .map(row => ({ type: "manual" as const, row, at: row.updatedAt }))
    : (club.pointDeductions ?? []).filter(row => matchesPeriod(row) && row.points > 0)
      .map(row => ({ type: "deduction" as const, row, at: row.createdAt })))
    .sort((a, b) => b.row.date.localeCompare(a.row.date) || b.at.localeCompare(a.at));
  if (!rows.length) return null;

  const statements = new Set((pointMode === "add" ? club.manualActivities ?? [] : club.pointDeductions ?? [])
    .filter(row => row.memberId === member.id && row.date.startsWith(month + "-") && row.monthlyPointEdits)
    .map(monthlyPointScope));
  const criteria = activeScoreCriteria(club).filter(criterion => manualEntryDates(member, month, criterion).min);
  const allowedKinds = activeRatedActivities(club);
  const locked = new Set(lockedManualKeys);
  const editableRows = new Set([
    ...allowedKinds.flatMap(kind => editableManualActivities(club, member.id, { month }, kind, locked)),
    ...criteria.flatMap(criterion => editableManualActivities(club, member.id, { month }, "criterion", locked, criterion.id)),
  ].map(row => row.id));
  const close = () => setEditing(undefined);
  const form = { member, month, busy, onAction, onClose: close };
  return <details className="advanced-form-settings">
    <summary>{pointMode === "add" ? "Lịch sử cộng điểm" : "Lịch sử trừ điểm"}</summary>
    <ul className="point-history-list" role="list">
      {rows.map(entry => {
        const { row } = entry;
        const key = `${entry.type}:${row.id}`;
        const manual = entry.type === "manual" ? entry.row : undefined;
        const deduction = entry.type === "deduction" ? entry.row : undefined;
        const committee = activeScoreCommittee(row.committee);
        const points = deduction ? activityPointsFor(club, { ...deduction, kind: "deduction", quantity: deduction.points })
          : manual ? activityPointsFor(club, manual) : 0;
        const category = committee ? committeeScoreLabel(committee) : manual && manual.kind !== "special" ? activityName(club, manual) : undefined;
        const actor = manual?.updatedBy ?? deduction?.createdBy;
        const cancelled = !!deduction?.cancelledAt;
        const scope = monthlyPointScope(row);
        const replaced = scope !== undefined && statements.has(scope);
        const canEdit = !replaced && !!manual && editableRows.has(row.id);
        const canCancel = !!deduction && !cancelled && scope === undefined;
        const mode = editing?.key === key ? editing.action : undefined;
        return <li key={key}>
          <strong className={points < 0 ? "score-negative" : points > 0 ? "score-positive" : undefined}>
            {points !== 0 && (points > 0 ? "Điểm cộng · +" : "Điểm trừ · ")}{formatScore(points)} điểm
          </strong>
          {cancelled && " · Đã hủy"}{replaced && !cancelled && " · Trước khi ghi tổng tháng"}
          {scope === "personal" ? ` · ${activityLabels.special}` : category && ` · ${category}`}
          <p>{dateLabel(row.date, true)}{row.time && ` · ${row.time}`}
            {(manual?.note || deduction?.reason) && ` · ${manual?.note || deduction?.reason}`}</p>
          {actor && <p className="hint">Người ghi nhận <MemberName memberId={actor} /></p>}
          {deduction?.cancelReason && <p className="hint">{deduction.cancelReason}</p>}
          {mode === "edit" && canEdit && manual && (manual.kind === "criterion" || isRatedActivityKind(manual.kind)) && <ManualEntryForm
            {...form} kind={manual.kind} old={manual}
            criterion={criteria.find(item => item.id === manual.criterionId)} />}
          {mode === "cancel" && canCancel && <form onSubmit={async event => {
            const fields = formData(event);
            if (await onAction("cancelPointDeduction", { id: row.id, reason: fields.reason, month }, "Đã hủy khoản điểm", false)) close();
          }}>
            <Field label="Lý do hủy khoản điểm"><textarea name="reason" minLength={3} maxLength={500} required /></Field>
            <FormFooter label="Xác nhận hủy" onCancel={close} busy={busy} />
          </form>}
          {!mode && (canEdit || canCancel) && <div className="member-point-actions">
            {canEdit && <Button variant="secondary" disabled={busy} onClick={() => setEditing({ key, action: "edit" })}>Sửa</Button>}
            {canCancel && <Button variant="secondary" disabled={busy}
              onClick={() => setEditing({ key, action: "cancel" })}>Hủy khoản điểm</Button>}
          </div>}
        </li>;
      })}
    </ul>
  </details>;
}
