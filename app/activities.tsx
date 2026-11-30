"use client";
import { CalendarDays, Check, ChevronDown, ListOrdered, MapPin, Paperclip, Pencil, Plus, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, canEditWeeklyScore, dateLabel, today, uid, weekday, weekId, type Club, type Member, type WeeklyScore } from "../lib/club";
import { pastedMarkdownEmphasis } from "../lib/bulletin-format";
import type { BulletinBody } from "../lib/bulletin";
import {
  activeScoreCommittee, activityLabels, activityName, activityPointsFor, allowsMultipleEventRounds, canAttendEvent, canChangeEventScores, compareEventEnd, defaultEventPoints,
  editableManualActivities, eventDescriptionLimit, eventForActivity, eventLocationLimit, eventQuantityPoints, eventRoundRegistration,
  eventScheduleLabel, isEventOpen, manualKinds, recordedEventQuantity, registrationStatusLabel,
  type ActivityRegistration, type ClubEvent, type ManualActivity, type ManualActivityKind,
} from "../lib/activity";
import { committeeKinds, committeeLabels, isCommitteeKind, memberCommittees, memberCommitteeNames, matchesCommittee, type CommitteeFilter, type CommitteeKind } from "../lib/committees";
import { eventEvidenceView } from "../lib/event-evidence";
import { activeScoreCriteria, retiredScoreCriteriaKey, visibleScoreCriteriaForRange, type ScoreCriterion } from "../lib/score-criteria";
import { scoreChangeDays, scoreChangeThrough } from "../lib/score-deadlines";
import { formatScore, parseScoreInput } from "../lib/score-format";
import { sharingKinds, sharingScoreLabels } from "../lib/sharing-types";
import { EvidencePanel, EvidenceSubmittedTime } from "./duty-evidence";
import { Avatar, Badge, Button, Dialog, Empty, Field, FormFooter, PanelHead } from "./ui";
import { MemberName, MemberOption } from "./member-identity";
import { ScoreInput } from "./score-input";
import { activityScoreColumns, activityScoreColumnValue } from "./scoreboard";
import { EventRoundField } from "./event-round-field";
import { EventDescription } from "./event-description";
import { TitleField } from "./title-field";

const BulletinRichEditor = lazy(() => import("./bulletin-rich-editor"));
type ActivityProps = {club:Club;me:Member;isAdmin:boolean;week:string;busy:boolean;onAction:Act};
type Act = (action: string, data: Record<string, unknown>, message: string, close?: boolean) => Promise<boolean>;
type EventChange = "cancel" | "restore" | "delete";
type EventDialog = { mode: "create" } | { mode: "edit"; event: ClubEvent } | { mode: "participant"; eventId: string } | { mode: EventChange; event: ClubEvent };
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

export default function Activities({ club, me, isAdmin, busy, onAction, onEvidenceSaved, focusEvent, onViewEvent }: Omit<ActivityProps, "week"> & {
  onEvidenceSaved: () => void;
  focusEvent?: { id: string };
  onViewEvent?: (eventId: string) => void;
}) {
  const [eventDialog, setEventDialog] = useState<EventDialog | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [eventFilter, setEventFilter] = useState("");
  const [review, setReview] = useState<{row:ActivityRegistration; confirmed:boolean} | null>(null);
  const [roundEdit, setRoundEdit] = useState<{ event: ClubEvent; member: Member; row: ActivityRegistration; previousQuantity: number }>();
  const [contributionId, setContributionId] = useState<string>();
  const [proof, setProof] = useState<{ row: ActivityRegistration; event: ClubEvent } | null>(null);
  const requestsByEvent = useRef(new Map<string, string>());
  const results = useRef<HTMLElement>(null);
  const close = useCallback(() => { setReview(null); setEventDialog(null); setProof(null); setContributionId(undefined); setRoundEdit(undefined); }, []);
  const now = Date.now();
  const currentTime = new Date(now);
  const currentDay = today(currentTime);
  const events = [...(club.events ?? [])].sort(compareEventEnd);
  const visibleEvents = events.filter(event => showHistory || isEventOpen(event, currentDay));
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
  const allCards = events.map(event => {
    const eventRows = registrations.filter(row => row.eventId === event.id);
    const groups = eventRegistrationGroups(event, eventRows);
    const ownRows = eventRows.filter(row => row.memberId === me.id && !row.supersededBy && row.status !== "withdrawn");
    const proofRows = (isAdmin ? eventRows : ownRows).filter(row => {
      const evidence = eventEvidenceView(row, event, me, now);
      return isAdmin ? evidence.canReview : evidence.canUpload && (!evidence.evidence || row.status === "declined");
    });
    const scoringOpen = canChangeEventScores(event, currentTime);
    const awaitingRegistration = isAdmin && !event.cancelledAt && scoringOpen && !event.requiresEvidence
      ? groups.filter(group => group.some(row => !row.supersededBy && row.status === "pending")).length : 0;
    return { event, eventRows, groups, ownRows, proofRows, awaitingRegistration, scoringOpen };
  });
  const cards = allCards.filter(({ event }) => visibleEventIds.has(event.id));
  const endedToReview = isAdmin && !showHistory ? allCards.filter(({ event, awaitingRegistration, proofRows }) =>
    !visibleEventIds.has(event.id) && (awaitingRegistration > 0 || proofRows.length > 0)) : [];
  const resultGroups = cards.filter(({ event }) => !selectedEvent || event.id === selectedEvent)
    .map(({ event, groups, scoringOpen }) => ({ event, scoringOpen, rows: groups.flatMap(group => {
      const perRound = event.scoringMode === "perRound";
      const row = perRound ? eventRoundRegistration(group) : group[0];
      if (!row) return [];
      const evidence = event.requiresEvidence || row.evidence ? eventEvidenceView(row, event, me, now) : undefined;
      const proofs = group.flatMap(item => {
        if (item.status === "withdrawn" || (!item.evidence && item !== row)) return [];
        const view = eventEvidenceView(item, event, me, now);
        return view.evidence || view.canUpload ? [{ row: item, view }] : [];
      });
      const pending = group.find(item => !item.supersededBy && item.status === "pending");
      const ready = !!pending && !event.cancelledAt && scoringOpen && (!event.requiresEvidence || proofs.some(item => item.view.canReview));
      return [{ row, event, group, evidence, proofs, pending, ready, scoringOpen }];
    }).sort((a, b) => Number(b.ready) - Number(a.ready) || b.row.submittedAt.localeCompare(a.row.submittedAt)) }))
    .filter(item => item.rows.length > 0);
  const editingEvent = eventDialog?.mode === "edit" ? eventDialog.event : undefined;
  const contributionRow = registrations.find(row => {
    if (row.id !== contributionId || row.status !== "confirmed") return false;
    const event = eventForActivity(club, row);
    return event && !event.cancelledAt && canChangeEventScores(event, currentTime);
  });
  const reviewEvent = review && eventForActivity(club, review.row);
  const reviewContribution = review?.confirmed && reviewEvent?.scoringMode === "contribution";
  const participantEvent = eventDialog?.mode === "participant" ? events.find(event =>
    event.id === eventDialog.eventId && !event.cancelledAt && canChangeEventScores(event, currentTime)) : undefined;
  const eventChange = eventDialog && (eventDialog.mode === "cancel" || eventDialog.mode === "restore" || eventDialog.mode === "delete") &&
    canChangeEventScores(eventDialog.event, currentTime) ? eventDialog : null;
  const roundNumber = (row: ActivityRegistration) => registrations
    .filter(item => item.eventId === row.eventId && item.memberId === row.memberId)
    .findIndex(item => item.id === row.id) + 1;

  function showRegistrations(eventId: string) {
    setEventFilter(eventId);
    onViewEvent?.(eventId);
    requestAnimationFrame(() => {
      results.current?.focus({ preventScroll: true });
      results.current?.scrollIntoView({ block: "start" });
    });
  }

  async function register(event: ClubEvent) {
    const requests = requestsByEvent.current;
    const registrationId = allowsMultipleEventRounds(event) ? requests.get(event.id) ?? uid() : undefined;
    if (registrationId) requests.set(event.id, registrationId);
    const message = event.requiresEvidence ? "Đã đăng ký, gửi ảnh hoặc link minh chứng để BĐH duyệt" : "Đã đăng ký sự kiện, chờ BĐH duyệt";
    if (await onAction("registerEvent", { eventId: event.id, registrationId }, message, false)) requests.delete(event.id);
  }

  return <div className="activity-sections event-sections">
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
        const ended = event.endDate < currentDay;
        const cancelled = !!event.cancelledAt;
        const evidence = own && event.requiresEvidence ? eventEvidenceView(own, event, me, now) : null;
        const startsLater = event.startDate > currentDay ||
          (event.startTime && now < Date.parse(`${event.startDate}T${event.startTime}:00+07:00`));
        const afterSchedule = event.endTime && now >= Date.parse(`${event.endDate}T${event.endTime}:00+07:00`);
        const status = cancelled ? "Đã hủy" : ended ? "Đã kết thúc" :
          startsLater ? "Sắp diễn ra" : afterSchedule ? "Đang mở đăng ký" : "Đang diễn ra";
        const actionableProof = proofRows[0];
        return <details className="activity-item event-card" key={event.id} name="team-events" id={"event-card-" + event.id}
          onToggle={change => { if (change.currentTarget.open) onViewEvent?.(event.id); }}>
          <summary className="event-card-summary">
            <EventEndDate date={event.endDate} />
            <span className="event-card-title">
              <strong>{event.name}</strong>
              <span><CalendarDays size={16} aria-hidden="true" /> {eventScheduleLabel(event)}</span>
            </span>
            <ChevronDown size={18} className="event-card-chevron" aria-hidden="true" />
          </summary>
          <div className="event-card-details">
            <header className="event-card-header">
              <div className="activity-meta">
                <span><MapPin size={16} aria-hidden="true" /> {event.location || "Chưa cập nhật địa điểm"}</span>
              </div>
              <Badge status={cancelled ? "absent" : "neutral"}>{status}</Badge>
            </header>
            {event.description && <EventDescription content={event.description} contentFormat={event.descriptionFormat}
              richContent={event.richDescription} />}
            <div className="activity-actions event-card-actions">
              {actionableProof && <Button disabled={busy} onClick={() => {
                if (multiple || (isAdmin && proofRows.length > 1)) showRegistrations(event.id);
                else setProof({ row: actionableProof, event });
              }}>
                <Paperclip size={16} aria-hidden="true" />
                {isAdmin ? "Duyệt minh chứng" : actionableProof.status === "declined" ? "Gửi lại minh chứng" : "Gửi minh chứng"}
                {(isAdmin || multiple) && <span className="activity-count">{perRound ? new Set(proofRows.map(row => row.memberId)).size : proofRows.length}</span>}
              </Button>}
              {awaitingRegistration > 0 && <Button disabled={busy} onClick={() => showRegistrations(event.id)}>
                Duyệt đăng ký <span className="activity-count">{awaitingRegistration}</span>
              </Button>}
              {!isAdmin && !cancelled && !ended && (!own || multiple) && <Button disabled={busy}
                variant={actionableProof || awaitingRegistration ? "secondary" : "primary"} onClick={() => void register(event)}>
                {own && multiple ? "Đăng ký thêm lượt" : "Đăng ký tham gia"}
              </Button>}
              {!multiple && !cancelled && own && evidence?.evidence && !actionableProof && <Button variant="secondary"
                disabled={busy} onClick={() => setProof({ row: own, event })}>Xem minh chứng</Button>}
              {multiple && ownRows.length > 0 && !actionableProof && <Button variant="secondary" onClick={() => showRegistrations(event.id)}>Xem lượt của tôi</Button>}
              {!multiple && !cancelled && scoringOpen && own?.status==="pending" ? <Button variant="secondary" disabled={busy} onClick={()=>onAction("withdrawActivity",{id:own.id},"Đã rút đăng ký",false)}>Rút đăng ký</Button> : null}
              {isAdmin && <details className="event-management">
                <summary className="btn secondary">Quản lý <ChevronDown size={15} aria-hidden="true" /></summary>
                <div className="event-management-menu">
                  <Button variant="secondary" onClick={() => showRegistrations(event.id)}>Xem đăng ký</Button>
                  {cancelled ? scoringOpen && <Button variant="secondary" disabled={busy}
                    onClick={() => setEventDialog({ mode: "restore", event })}>Khôi phục sự kiện</Button> : <>
                    {scoringOpen && <Button variant="secondary" disabled={busy} onClick={() => setEventDialog({ mode: "participant", eventId: event.id })}>Thêm người đã tham gia</Button>}
                    <Button variant="secondary" disabled={busy} onClick={() => setEventDialog({ mode: "edit", event })}>{scoringOpen ? "Sửa sự kiện" : "Sửa thông tin"}</Button>
                    {scoringOpen && <Button variant="danger" disabled={busy} onClick={() => setEventDialog({ mode: "cancel", event })}>Hủy sự kiện</Button>}
                  </>}
                  {scoringOpen && <Button variant="danger" disabled={busy} onClick={() => setEventDialog({ mode: "delete", event })}>Xóa sự kiện</Button>}
                </div>
              </details>}
            </div>
            <div className="event-card-meta">
              {!cancelled && <span className="event-points">{eventPointsLabel(event)}</span>}
              {!cancelled && ended && <span>{scoringOpen
                ? `Hạn duyệt và chỉnh điểm đến hết ${dateLabel(scoreChangeThrough(event.endDate), true)}` : "Đã chốt điểm"}</span>}
              {!cancelled && event.requiresEvidence && (multiple || isAdmin || !own?.confirmedDirectly) && <span>Cần ảnh hoặc link minh chứng</span>}
              {own && !multiple && !cancelled && <Badge status={own.status === "confirmed" ? "attending" : own.status === "pending" ? "pending" : "neutral"}>
                {eventRegistrationLabel(own, evidence, now, scoringOpen)}
              </Badge>}
              {!cancelled && !multiple && evidence?.evidence && <EvidenceSubmittedTime submittedAt={evidence.evidence.submittedAt} />}
              {multiple && ownRows.length > 0 && !cancelled && <span>{ownRows.length} lượt của bạn</span>}
              {perRound && !isAdmin && !cancelled && own?.status === "confirmed" &&
                <span>{recordedEventQuantity(ownRows)} lượt đã ghi nhận</span>}
              {isAdmin && !cancelled && <span>{recordedEventQuantity(eventRows)} lượt đã duyệt</span>}
            </div>
          </div>
        </details>;
      })}</div> : <Empty title="Chưa có sự kiện đang mở">{isAdmin ? "Bấm Tạo sự kiện để nhập tên, điểm và khoảng ngày diễn ra" : "Sự kiện do BĐH tạo sẽ xuất hiện ở đây để bạn đăng ký"}</Empty>}
    </section>
    <section className="panel activity-panel event-results" ref={results} tabIndex={-1}>
      <PanelHead title={isAdmin ? "Duyệt đăng ký sự kiện" : "Kết quả tham gia của tôi"} description="Lượt được BĐH duyệt tính điểm vào tuần kết thúc sự kiện" />
      <div className="activity-search"><Field label="Lọc theo sự kiện"><select value={selectedEvent} onChange={e=>setEventFilter(e.target.value)}><option value="">Tất cả sự kiện</option>{visibleEvents.map(event=><option key={event.id} value={event.id}>{event.name}{event.cancelledAt ? " (đã hủy)" : ""}</option>)}</select></Field></div>
      {!resultGroups.length ? <Empty title="Chưa có người tham gia">Danh sách sẽ hiển thị khi có thành viên đăng ký hoặc được BĐH thêm vào sự kiện</Empty>
        : isAdmin ? <div className="activity-list">
          {resultGroups.map(({ event, scoringOpen, rows }) => (
            <section className="event-approval-group" key={event.id} aria-labelledby={`event-approval-${event.id}`}>
              <header className="event-approval-heading">
                <div>
                  <h2 id={`event-approval-${event.id}`}>{event.name}</h2>
                  <p>{eventScheduleLabel(event)}</p>
                </div>
                {event.cancelledAt ? <Badge status="absent">Đã hủy</Badge>
                  : !scoringOpen ? <Badge status="neutral">Đã chốt điểm</Badge>
                  : event.endDate < currentDay ? <small>Hạn duyệt {dateLabel(scoreChangeThrough(event.endDate), true)}</small> : null}
              </header>
              <ul className="event-approval-list">
                {rows.map(({ row, group, evidence, proofs }) => {
                  const participant = club.members.find(member => member.id === row.memberId);
                  const person = participant?.name ?? "Thành viên";
                  const legacyRound = allowsMultipleEventRounds(event) ? roundNumber(row) : undefined;
                  const accessiblePerson = legacyRound === undefined ? person : `${person} · Lượt ${legacyRound}`;
                  const perRound = event.scoringMode === "perRound";
                  const recorded = recordedEventQuantity(group);
                  const mayChange = !event.cancelledAt && scoringOpen && participant?.role === "member" && row.status !== "withdrawn";
                  const mayApprove = mayChange && !perRound && !event.requiresEvidence && row.status !== "confirmed";
                  const mayReject = mayChange && !perRound && (row.status === "confirmed" || (!event.requiresEvidence && row.status !== "declined"));
                  const status = event.cancelledAt || (row.status === "pending" && scoringOpen && (!event.requiresEvidence || proofs.length))
                    ? undefined : perRound && row.status === "confirmed" ? `${recorded} lượt đã ghi nhận` : eventRegistrationLabel(row, evidence, now, scoringOpen);
                  const proofControl = (item: (typeof proofs)[number], index?: number) => {
                    const label = eventEvidenceButton(item.row, item.view);
                    return <Button key={item.row.id} className={index === undefined ? "event-approval-icon" : ""}
                      aria-label={`${label} · ${accessiblePerson}${index === undefined ? "" : ` · ${index + 1}`}`}
                      title={label} variant={item.view.canReview ? "primary" : "secondary"} disabled={busy}
                      onClick={() => setProof({ row: item.row, event })}>
                      <Paperclip size={17} aria-hidden="true" />{index !== undefined && <span>{label} {index + 1}</span>}
                    </Button>;
                  };
                  const declineLabel = row.status === "confirmed" ? "Hủy duyệt" : "Không duyệt";
                  const roundLabel = row.status === "confirmed" ? "Chỉnh số lượt" : "Nhập số lượt";
                  return <li className="event-approval-row" key={row.id}>
                    <div className="event-approval-person">
                      {participant && <Avatar memberId={participant.id} name={person} photoId={participant.avatarId} size="small" />}
                      <div className="event-approval-name">
                        <MemberName memberId={row.memberId} />
                        {(legacyRound !== undefined || status) && <small>
                          {legacyRound !== undefined && `Lượt ${legacyRound}`}{legacyRound !== undefined && status && " · "}{status}
                        </small>}
                      </div>
                    </div>
                    <div className="event-approval-actions">
                      {!event.cancelledAt && proofs.length === 1 && proofControl(proofs[0])}
                      {!event.cancelledAt && proofs.length > 1 && <details className="event-approval-proof-list">
                        <summary className="btn secondary event-approval-icon" aria-label={`Minh chứng · ${accessiblePerson}`} title="Minh chứng">
                          <Paperclip size={17} aria-hidden="true" /><span>{proofs.length}</span>
                        </summary>
                        <div className="event-approval-proof-options">{proofs.map(proofControl)}</div>
                      </details>}
                      {mayChange && perRound && participant && (!event.requiresEvidence || row.status === "confirmed") &&
                        <Button className="event-approval-icon" aria-label={`${roundLabel} · ${accessiblePerson}`} title={roundLabel}
                          variant={row.status === "confirmed" ? "secondary" : "primary"} disabled={busy}
                          onClick={() => setRoundEdit({ event, member: participant, row, previousQuantity: recorded })}>
                          <ListOrdered size={18} aria-hidden="true" />
                        </Button>}
                      {mayChange && event.scoringMode === "contribution" && row.status === "confirmed" &&
                        <Button className="event-approval-icon" aria-label={`Chỉnh điểm đóng góp · ${accessiblePerson}`} title="Chỉnh điểm đóng góp"
                          variant="secondary" disabled={busy} onClick={() => setContributionId(row.id)}><Pencil size={17} aria-hidden="true" /></Button>}
                      {mayApprove && <Button className="event-approval-icon" aria-label={`Duyệt tham gia · ${accessiblePerson}`} title="Duyệt tham gia"
                        disabled={busy} onClick={() => {
                          if (event.scoringMode === "contribution" || row.status !== "pending") setReview({ row, confirmed: true });
                          else void onAction("reviewActivity", { id: row.id, confirmed: true }, "Đã duyệt tham gia và tính điểm", false);
                        }}><Check size={19} aria-hidden="true" /></Button>}
                      {mayReject && <Button className="event-approval-icon" aria-label={`${declineLabel} · ${accessiblePerson}`} title={declineLabel}
                        variant="secondary" disabled={busy} onClick={() => setReview({ row, confirmed: false })}><X size={18} aria-hidden="true" /></Button>}
                    </div>
                  </li>;
                })}
              </ul>
            </section>
          ))}
        </div> : <div className="activity-list">{resultGroups.flatMap(({ rows }) => rows).map(({ row: r, event, group, evidence, proofs, pending, scoringOpen }) => {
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
          <span><MemberName memberId={r.memberId} /> · {cancelled ? "Ngày kết thúc dự kiến" : "Ngày tính điểm"}: {dateLabel(r.date,true)}</span>
        </p>{r.note?<p>{r.note}</p>:null}
        <Badge status={cancelled ? "absent" : r.status==="confirmed"?"attending":r.status==="pending"?"pending":"neutral"}>{cancelled ? "Sự kiện đã hủy" : eventRegistrationLabel(r, evidence, now, scoringOpen)}</Badge>
        {perRound && !cancelled && r.status === "confirmed" && <p className="hint">
          {recorded} lượt đã ghi nhận{participant?.role === "member" && ` · ${formatScore(points)} điểm`}{r.decision && ` · ${r.decision}`}
        </p>}
        {!perRound && participant?.role !== "admin" && <p className="hint">{formatScore(points)} điểm đã ghi nhận{r.decision?` · ${r.decision}`:""}</p>}</div>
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
    </section>
    {(eventDialog?.mode === "create" || editingEvent) && (
      <EventForm key={editingEvent?.id ?? "new"} event={editingEvent} busy={busy} onAction={onAction} onClose={close} />
    )}
    {eventChange && (
      <EventChangeDialog mode={eventChange.mode} event={eventChange.event} busy={busy} onAction={onAction} onClose={close} />
    )}
    {isAdmin && participantEvent && (
      <AddParticipantDialog key={participantEvent.id} event={participantEvent} members={club.members} registrations={registrations} busy={busy} onAction={onAction} onClose={close} />
    )}
    {isAdmin && roundEdit && canChangeEventScores(roundEdit.event, currentTime) &&
      <RoundCountDialog {...roundEdit} busy={busy} onAction={onAction} onClose={close} />}
    {isAdmin && contributionRow && <Dialog title="Chỉnh điểm đóng góp"
      description={<>{activityName(club, contributionRow)} · <MemberName memberId={contributionRow.memberId} /></>} onClose={close} busy={busy}>
      <form onSubmit={async e => {
        const fields = formData(e);
        if (await onAction("saveEventContribution", { id: contributionRow.id, contributionPoints: parseScoreInput(fields.contributionPoints) },
          "Đã cập nhật điểm đóng góp", false)) close();
      }}>
        <ContributionField initial={contributionRow.contributionPoints} />
        <FormFooter label="Lưu điểm" onCancel={close} busy={busy} />
      </form>
    </Dialog>}
    {review && reviewEvent && canChangeEventScores(reviewEvent, currentTime) ? <Dialog title={review.confirmed?"Duyệt tham gia sự kiện":"Không duyệt tham gia"}
      description={<>{activityName(club,review.row)} · <MemberName memberId={review.row.memberId} /></>} onClose={close} busy={busy}>
      <form onSubmit={async e => {
        const fields = formData(e);
        if (await onAction("reviewActivity", { id: review.row.id, confirmed: review.confirmed, reason: fields.reason,
          contributionPoints: reviewContribution ? parseScoreInput(fields.contributionPoints) : undefined },
          "Đã cập nhật kết quả duyệt", false)) close();
      }}>
        <p className="dialog-copy">{review.confirmed
          ? `${reviewContribution ? "Cộng số điểm bạn nhập" : reviewEvent?.participationMultiplier !== undefined
            ? "Cộng điểm theo thứ tự lượt đã duyệt" : `Cộng ${formatScore(activityPointsFor(club, review.row))} điểm`} vào tuần ${dateLabel(review.row.week)} – ${dateLabel(addDays(review.row.week, 6))}`
          : "Đăng ký này không được cộng điểm và không bị trừ điểm"}</p>
        {reviewContribution && <ContributionField />}
        <Field label={review.row.status==="pending"?"Ghi chú (không bắt buộc)":"Lý do điều chỉnh"}><textarea name="reason" required={review.row.status!=="pending"} minLength={review.row.status!=="pending"?3:undefined} maxLength={500}/></Field>
        <FormFooter label={review.confirmed?"Duyệt và tính điểm":"Lưu kết quả"} onCancel={close} busy={busy}/>
      </form>
    </Dialog>:null}
    {proof ? <Dialog title="Minh chứng sự kiện"
      description={<>{proof.event.name} · <MemberName memberId={proof.row.memberId} />
        {allowsMultipleEventRounds(proof.event) && ` · Lượt ${roundNumber(proof.row)}`}</>} onClose={close}>
      <EvidencePanel key={proof.row.id} endpoint={"/api/event-evidence?" + new URLSearchParams({ registrationId: proof.row.id })}
        event showRoundPoints={club.members.find(member => member.id === proof.row.memberId)?.role === "member"} onSaved={onEvidenceSaved} />
    </Dialog> : null}
  </div>;
}

function RoundCountDialog({ event, member, row, previousQuantity, busy, onAction, onClose }: {
  event: ClubEvent; member: Member; row: ActivityRegistration; previousQuantity: number;
  busy: boolean; onAction: Act; onClose: () => void;
}) {
  const [count, setCount] = useState(row.status === "confirmed" ? String(previousQuantity) : "");
  return <Dialog title={row.status === "confirmed" ? "Chỉnh số lượt tham gia" : "Nhập số lượt tham gia"}
    description={<>{event.name} · <MemberName memberId={member.id} /></>} onClose={onClose} busy={busy}>
    <form onSubmit={async e => {
      const fields = formData(e);
      if (await onAction("saveEventRounds", { eventId: event.id, memberId: member.id,
        quantity: Number(count), previousQuantity, reason: fields.reason }, "Đã lưu số lượt tham gia", false)) onClose();
    }}>
      <EventRoundField value={count} onChange={setCount} pointsPerRound={member.role === "member" ? event.points : undefined} />
      {row.status === "declined" && Number(count) > 0 &&
        <Field label="Lý do điều chỉnh"><textarea name="reason" required minLength={3} maxLength={500} /></Field>}
      <p className="hint">Nhập tổng số lượt thực tế. Nhập 0 để bỏ điểm sự kiện của người này</p>
      <FormFooter label="Lưu số lượt" onCancel={onClose} busy={busy} />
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
export function WeeklyActivityPoints({club,me,isAdmin,week,weeklyScores,committeeFilter="all",busy,onAction,lockedManualKeys}:ActivityProps & {
  weeklyScores: WeeklyScore[]; committeeFilter?: CommitteeFilter; lockedManualKeys?: string[];
}) {
  const [member,setMember]=useState<Member|null>(null);
  const [deducting,setDeducting]=useState(false);
  const [search,setSearch]=useState("");
  const close=useCallback(()=>{setMember(null);setDeducting(false);},[]);
  const canEditPoints = isAdmin && canEditWeeklyScore(week);
  const scoresByMember = new Map(weeklyScores.map(score => [score.memberId, score]));
  const roster = club.members.filter(m => scoresByMember.has(m.id) && (isAdmin || m.id === me.id) && matchesCommittee(m, committeeFilter));
  const rosterIds = new Set(roster.map(m => m.id));
  const deductions = (club.pointDeductions ?? []).filter(r => r.week === week && rosterIds.has(r.memberId));
  const query = search.trim().toLocaleLowerCase("vi");
  const members = roster.filter(m => (m.name+" "+m.studentId).toLocaleLowerCase("vi").includes(query));
  const sharingColumns = sharingKinds.filter(kind => members.some(member => scoresByMember.get(member.id)?.sharingAdjustment?.[kind]));
  const includeRetired = members.some(member => !!scoresByMember.get(member.id)?.criterionPoints?.[retiredScoreCriteriaKey]);
  const activityColumns = activityScoreColumns(visibleScoreCriteriaForRange(club, week, addDays(week, 6)), includeRetired);
  return <div className="activity-sections">
    <section className="panel"><PanelHead title={canEditPoints ? "Ghi nhận điểm trong tuần" : isAdmin ? "Chi tiết điểm trong tuần" : "Điểm của tôi trong tuần"} description={`Tuần ${dateLabel(week)} – ${dateLabel(addDays(week,6))}. Sáng kiến và đồng đẳng viên hiển thị số lượt. Sự kiện, điểm theo ban, điểm riêng và điểm trừ hiển thị số điểm`} />
      {isAdmin?<div className="activity-search"><input aria-label="Tìm thành viên" placeholder="Tìm tên hoặc MSSV" value={search} onChange={e=>setSearch(e.target.value)}/></div>:null}
      <div className="table-scroll"><table><thead><tr><th>Thành viên</th><th>Đạt phiếu điểm danh</th>{activityColumns.map(column => <th key={column.key}>{column.label}</th>)}
        {sharingColumns.map(kind => <th key={kind}>{sharingScoreLabels[kind]}</th>)}</tr></thead><tbody>
        {members.map(m => {
          const score = scoresByMember.get(m.id);
          return <tr key={m.id}>
            <td><MemberName as="strong" memberId={m.id} /><small className="score-committee">{memberCommitteeNames(m)}</small>{canEditPoints ? <div className="member-point-actions">
              <Button variant="secondary" aria-label={`Nhập điểm · ${m.name}`} disabled={busy} onClick={() => {setDeducting(false); setMember(m);}}>Nhập điểm</Button>
              <Button variant="secondary" aria-label={`Trừ điểm · ${m.name}`} disabled={busy} onClick={() => {setDeducting(true); setMember(m);}}>Trừ điểm</Button>
            </div> : null}</td>
            <td className="center">{score?.passed ?? 0}</td>
            {activityColumns.map(column => <td className="center" key={column.key}>{formatScore(activityScoreColumnValue(score, column))}</td>)}
            {sharingColumns.map(kind => <td className="center" key={kind}>{formatScore(score?.sharingAdjustment?.[kind] ?? 0)}</td>)}
          </tr>;
        })}
      </tbody></table></div>
      {isAdmin && !members.length && <p className="activity-search" role="status">Không có thành viên phù hợp trong tuần này</p>}
    </section>
    {deductions.length ? <section className="panel"><PanelHead title={isAdmin?"Các khoản trừ điểm trong tuần":"Các khoản trừ điểm của tôi"} description="Điểm được trừ trực tiếp, lý do chỉ hiển thị cho BĐH và thành viên liên quan" />
      <div className="activity-list">{deductions.map(r=><article className="activity-item" key={r.id}><div><strong><MemberName memberId={r.memberId} /> · {r.cancelledAt?"Đã hủy khoản trừ":`−${formatScore(-activityPointsFor(club, { ...r, kind: "deduction", quantity: r.points }))} điểm`}</strong><p>{dateLabel(r.date,true)} · {r.reason}</p>{r.cancelReason?<p className="hint">Lý do hủy: {r.cancelReason}</p>:null}</div></article>)}</div>
    </section> : null}
    {canEditPoints && member ? <Dialog title={<>{deducting ? "Trừ điểm" : "Điểm BĐH nhập"} · <MemberName memberId={member.id} /></>}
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
  const scoringLocked = !!event && !canChangeEventScores(event);
  const [startDate, setStartDate] = useState(event?.startDate ?? currentDay);
  const [endDate, setEndDate] = useState(event?.endDate ?? currentDay);
  const [startTime, setStartTime] = useState(event?.startTime ?? "");
  const [endTime, setEndTime] = useState(event?.endTime ?? "");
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
        <div className="form-grid event-schedule-fields">
          <Field label="Ngày bắt đầu"><input name="startDate" type="date" required disabled={scoringLocked} value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
          <Field label="Giờ bắt đầu"><input name="startTime" type="time" disabled={scoringLocked} value={startTime} onChange={e => setStartTime(e.target.value)} /></Field>
          <Field label="Ngày kết thúc"><input name="endDate" type="date" required min={minEndDate} disabled={scoringLocked} value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
          <Field label="Giờ kết thúc"><input name="endTime" type="time" min={(startDate === endDate && startTime) || undefined}
            disabled={scoringLocked} value={endTime} onChange={e => setEndTime(e.currentTarget.value)} /></Field>
        </div>
        <p className="hint event-schedule-hint">Giờ Việt Nam · Có thể để trống</p>
        {scoringLocked && <p className="notice">Đã chốt điểm. Bạn có thể sửa tên, địa điểm và mô tả</p>}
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
        <p className="hint">Thành viên gửi ảnh hoặc link đến hết ngày thứ 2 sau khi sự kiện kết thúc. BĐH duyệt và chỉnh điểm đến hết ngày thứ {scoreChangeDays}, theo giờ Việt Nam</p>
        <p className="hint">Các lượt đã duyệt được tính vào tuần kết thúc sự kiện</p>
      </div>
      </div>
      <section className="event-compose-preview" aria-label="Xem trước sự kiện">
        <h3>Xem trước sự kiện</h3>
        <article className="event-compose-card">
          <div className="event-compose-card-header">
            {endDate && <EventEndDate date={endDate} />}
            <div className="event-card-title">
              <strong>{name.trim() || "Tên sự kiện"}</strong>
              <span><CalendarDays size={16} aria-hidden="true" />
                {startDate && endDate ? eventScheduleLabel({ startDate, startTime, endDate, endTime }) : "Chưa chọn đủ ngày"}
              </span>
              <span><MapPin size={16} aria-hidden="true" /> {location.trim() || "Chưa cập nhật địa điểm"}</span>
            </div>
          </div>
          <div className="event-card-details">
            {draft?.content.trim() ? <EventDescription {...draft} /> :
              <p className="hint">Mô tả sẽ hiện ở đây</p>}
          </div>
        </article>
      </section>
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
  const [selection, setSelection] = useState<string>(manualKinds[0]);
  const criteria = activeScoreCriteria(props.club).filter(criterion => {
    const { min, max } = manualEntryDateLimits(props.member, props.week, criterion);
    return min <= max;
  });
  const criterion = criteria.find(item => criterionSelection(item.id) === selection);
  const kind = criterion ? "criterion" : manualKinds.find(item => item === selection) ?? manualKinds[0];
  const key = criterion ? criterionSelection(criterion.id) : kind;
  const rows = editableManualActivities(props.club, props.member.id, props.week, kind, new Set(props.lockedManualKeys), criterion?.id);
  return <>
    <Field label="Mục điểm">
      <select value={key} onChange={event => setSelection(event.target.value)}>
        {manualKinds.map(item => <option key={item} value={item}>{activityLabels[item]}</option>)}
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
      <Field label={byCommittee ? "Số điểm BĐH chấm" : "Điểm riêng trong tuần"}>
        <ScoreInput name="points"
          defaultValue={old ? activityPointsFor(club, old) : direct ? 0 : undefined} required />
      </Field>
    ) : null}
    {!direct && !byCommittee ? <Field label={quantityLabel}><input name="quantity" type="number" min={0} max={10000} step={1} defaultValue={old?.quantity??0} required /></Field> : null}
    <Field label="Ngày ghi nhận hoạt động"><input name="date" type="date" min={dates.min} max={dates.max} value={date} onChange={e=>setDate(e.target.value)} required /></Field>
    <Field label="Giờ thực tế"><input name="time" type="time" defaultValue={old?.time} /></Field>
    <Field label="Ghi chú"><textarea name="note" defaultValue={old?.note??""} maxLength={500}/></Field>
    <p className="hint">{direct ? "Nhập trực tiếp số điểm riêng của tuần này. Giá trị mới thay thế số cũ, nhập 0 để bỏ điểm"
      : byCommittee ? "Điểm được lưu riêng cho từng ban trong tuần. Nhập 0 để bỏ điểm của ban đang chọn"
      : criterion ? `Mỗi lượt ${formatScore(criterion.pointsPerOccurrence)} điểm. Lưu số lượt mới để thay số cũ trong tuần, nhập 0 để bỏ điểm`
      : "Lưu số lượt mới thay thế số cũ của mục này trong tuần, nhập 0 để bỏ điểm, điểm = số lượt × điểm/lượt trong cài đặt"}</p>
    <FormFooter onCancel={onClose} busy={busy}/>
  </form>;
}

function DeductionForm({club,member,week,busy,onAction,onClose}:{club:Club;member:Member;week:string;busy:boolean;onAction:Act;onClose:()=>void}) {
  const [id,setId] = useState(uid);
  const [cancelId,setCancelId] = useState<string|null>(null);
  const rows = (club.pointDeductions ?? []).filter(r=>r.memberId===member.id && r.week===week);
  return <>
    <form onSubmit={async e=>{const f=formData(e);const form=e.currentTarget;if(await onAction("deductPoints",{...f,id,memberId:member.id,week,points:parseScoreInput(f.points)},"Đã ghi nhận điểm trừ và lý do",false)){setId(uid());form.reset();}}}>
      <Field label="Số điểm trừ cơ bản"><ScoreInput name="points" required placeholder="Nhập số điểm cần trừ" /></Field>
      <Field label="Ngày ghi nhận khoản trừ"><input name="date" type="date" min={week>member.joined?week:member.joined} max={addDays(week,6)} defaultValue={week===weekId()?today():addDays(week,6)} required /></Field>
      <Field label="Giờ thực tế"><input type="time" name="time" /></Field>
      <Field label="Lý do trừ điểm (bắt buộc)"><textarea name="reason" minLength={3} maxLength={500} required placeholder="Ghi rõ lý do trừ điểm" /></Field>
      <p className="hint">Từ 01/12/2026, khoản trừ của thành viên thuộc ban Điều hành được nhân đôi. Mỗi lần lưu tạo một khoản trừ riêng</p>
      <FormFooter label="Trừ điểm" onCancel={onClose} busy={busy}/>
    </form>
    {rows.length ? <div className="deduction-history"><h3>Lịch sử trừ điểm trong tuần</h3>{rows.map(row=><div className="deduction-row" key={row.id}>
      <strong>{row.cancelledAt?"Đã hủy":`−${formatScore(-activityPointsFor(club, { ...row, kind: "deduction", quantity: row.points }))} điểm`} · {dateLabel(row.date)}</strong><p>{row.reason}</p>
      {row.cancelledAt ? <p className="hint">Lý do hủy: {row.cancelReason}</p> : cancelId===row.id ? <form onSubmit={async e=>{const f=formData(e);if(await onAction("cancelPointDeduction",{id:row.id,reason:f.reason},"Đã hủy khoản trừ, điểm được tính lại",false))setCancelId(null);}}>
        <Field label="Lý do hủy khoản trừ"><textarea name="reason" minLength={3} maxLength={500} required /></Field>
        <FormFooter label="Xác nhận hủy khoản trừ" onCancel={()=>setCancelId(null)} busy={busy}/>
      </form> : <Button variant="secondary" disabled={busy} onClick={()=>setCancelId(row.id)}>Hủy khoản trừ</Button>}
    </div>)}</div> : null}
  </>;
}
