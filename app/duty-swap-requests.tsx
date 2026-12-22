"use client";

import { ArrowRight, CalendarDays, ChevronDown, History, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { personKey } from "../lib/availability";
import { dateLabel, weekId, type Club, type Shift } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import { dutySwapPending, type DutySwapCandidate, type DutySwapDecision, type DutySwapRequest } from "../lib/duty-registration";
import { dutyShiftLabel } from "../lib/duty-slots";
import { MemberName, useMemberIdentity } from "./member-identity";
import { Avatar, Badge, Button, Field, FormFooter } from "./ui";

const statusLabels = {
  pending: "Chờ người nhận",
  awaitingAdmin: "Chờ BĐH duyệt",
  accepted: "Đã đổi người trực",
  declined: "Đã từ chối",
  rejected: "BĐH đã từ chối",
  withdrawn: "Đã rút yêu cầu",
  expired: "Hết hiệu lực",
};
const searchKey = (value: string) => personKey(value).normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

function TransferShift({ shift }: { shift: Shift | undefined }) {
  const hours = shift && [shift.startTime, shift.endTime].filter(Boolean).join("–");
  return <div className="duty-transfer-shift">
    <span className="duty-transfer-icon"><CalendarDays size={18} aria-hidden="true" /></span>
    <div>
      <strong>{shift ? dutyShiftLabel(shift) : "Kíp đã thay đổi"}</strong>
      {shift && <small><time dateTime={shift.date}>{dateLabel(shift.date, true)}</time>{hours && ` · ${hours}`}</small>}
    </div>
  </div>;
}

export function DutySwapForm({ shift, published, onCancel, onSend }: {
  shift: Shift; published: boolean; onCancel: () => void;
  onSend: (recipient: string, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [candidates, setCandidates] = useState<DutySwapCandidate[]>();
  const [recipientId, setRecipientId] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const identity = useMemberIdentity();
  const selected = candidates?.find(item => item.memberId === recipientId && !item.unavailableReason);
  const term = searchKey(query);
  const people = (candidates ?? []).map(candidate => ({
    ...candidate,
    member: identity?.members.get(candidate.memberId),
  })).filter(({ member }) => !term || (!!member && searchKey(`${member.name} ${member.studentId}`).includes(term)));

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const url = "/api/workspace?" + new URLSearchParams({ dutySwapFor: shift.id });
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const data = await response.json() as { candidates?: DutySwapCandidate[]; error?: string };
        if (!response.ok || !Array.isArray(data.candidates))
          throw new Error(data.error || "Chưa tải được danh sách thành viên.");
        if (!controller.signal.aborted) setCandidates(data.candidates);
      } catch (reason) {
        if (!controller.signal.aborted) setError(displayMessage(reason instanceof Error ? reason.message : "Chưa tải được danh sách."));
      }
    }
    void load();
    return () => controller.abort();
  }, [shift.id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selected) return;
    setBusy(true);
    setError("");
    try {
      await onSend(selected.memberId, setError);
    } finally {
      setBusy(false);
    }
  }

  return <form className="duty-transfer-form" onSubmit={submit}>
    <div className="duty-transfer-context">
      <TransferShift shift={shift} />
      <p>{published ? "Kíp được chuyển khi người nhận đồng ý và BĐH duyệt."
        : "Kíp được chuyển khi người nhận đồng ý."}</p>
    </div>
    <fieldset className="duty-transfer-picker" disabled={busy}>
      <legend>Người nhận kíp{!!candidates?.length && <small> · {candidates.length} người rảnh</small>}</legend>
      {!candidates && !error && <p className="hint" role="status">Đang tải danh sách thành viên rảnh…</p>}
      {!!candidates?.length && <>
        <Field label="Tìm thành viên">
          <span className="duty-transfer-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" value={query} placeholder="Tên hoặc MSSV"
              onChange={event => setQuery(event.currentTarget.value)} />
          </span>
        </Field>
        {people.length > 0 ? <div className="duty-transfer-people">
          {people.map(({ memberId, member, unavailableReason }, index) => {
            const name = member?.name ?? "Thành viên";
            return <label key={memberId} className="duty-transfer-option"
              data-selected={recipientId === memberId || undefined} data-unavailable={!!unavailableReason || undefined}>
              <Avatar name={name} photoId={member?.avatarId} index={index} profileLink={false} />
              <span>
                <strong>{name}</strong>
                {(unavailableReason || member?.studentId) && <small>{unavailableReason || member?.studentId}</small>}
              </span>
              <input type="radio" name="recipient" value={memberId} checked={recipientId === memberId}
                disabled={!!unavailableReason} onChange={() => { setRecipientId(memberId); setError(""); }} />
            </label>;
          })}
        </div> : <p className="hint" role="status">Không tìm thấy thành viên.</p>}
      </>}
      {candidates?.length === 0 && <p className="hint" role="status">Chưa có thành viên rảnh vào giờ của kíp này.</p>}
    </fieldset>
    {selected && <p className="duty-transfer-selected">Người nhận đã chọn <MemberName memberId={selected.memberId} as="strong" /></p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <FormFooter label="Gửi yêu cầu" onCancel={onCancel} busy={busy} disabled={!selected} />
  </form>;
}

function DutySwapHistory({ requests, shifts, title }: {
  requests: DutySwapRequest[]; shifts: ReadonlyMap<string, Shift>; title: string;
}) {
  if (!requests.length) return null;
  return <details className="duty-transfer-history">
    <summary>
      <History size={17} aria-hidden="true" />
      <span id="duty-transfer-history-heading">{title}</span>
      <span className="duty-transfer-history-count" aria-label={`${requests.length} yêu cầu`}>{requests.length}</span>
      <ChevronDown size={16} className="duty-transfer-history-chevron" aria-hidden="true" />
    </summary>
    <ul className="duty-transfer-history-list">
      {requests.map(request => <li key={request.id}>
        <div className="duty-transfer-history-row">
          <div className="duty-transfer-history-people">
            <MemberName memberId={request.fromMemberId} as="strong" />
            <ArrowRight size={14} aria-label="chuyển cho" />
            <MemberName memberId={request.toMemberId} as="strong" />
          </div>
          <Badge status={request.status === "accepted" ? "attending" : "neutral"}>
            {request.toShiftId && request.status === "accepted" ? "Đã đổi hai kíp" : statusLabels[request.status]}
          </Badge>
        </div>
        {[request.fromShiftId, request.toShiftId].map(id => {
          if (!id) return null;
          const shift = shifts.get(id);
          if (!shift) return <small key={id}>Kíp đã thay đổi</small>;
          const hours = [shift.startTime, shift.endTime].filter(Boolean).join("–");
          return <small className="duty-transfer-history-shift" key={id}>
            <CalendarDays size={14} aria-hidden="true" />
            <span>{dutyShiftLabel(shift)} · <time dateTime={shift.date}>{dateLabel(shift.date, true)}</time>{hours && ` · ${hours}`}</span>
          </small>;
        })}
      </li>)}
    </ul>
  </details>;
}

export default function DutySwapRequests({ club, memberId, isAdmin, week, busy, onDecide }: {
  club: Club; memberId: string; isAdmin: boolean; week: string; busy: boolean;
  onDecide: (request: DutySwapRequest, decision: DutySwapDecision) => Promise<boolean>;
}) {
  if (!club.dutySwapRequests?.length) return null;
  const shifts = new Map(club.schedules.flatMap(schedule => schedule.shifts).map(shift => [shift.id, shift]));
  const requests = club.dutySwapRequests.filter(request => {
    if (isAdmin ? !request.published : request.fromMemberId !== memberId && request.toMemberId !== memberId) return false;
    if (dutySwapPending(request)) return true;
    return [shifts.get(request.fromShiftId), request.toShiftId && shifts.get(request.toShiftId)]
      .some(shift => shift && weekId(shift.date) === week);
  });
  if (!requests.length) return null;
  const pending = requests.filter(dutySwapPending);
  const processed = requests.filter(request => !dutySwapPending(request));
  if (!pending.length) return <section className="panel activity-panel duty-transfer-panel duty-transfer-history-only"
    aria-labelledby="duty-transfer-history-heading">
    <DutySwapHistory key={week} requests={processed} shifts={shifts} title="Lịch sử đổi người trực" />
  </section>;
  const forReview = pending.filter(request => request.status === "awaitingAdmin" && !request.toShiftId).length;
  return <section className="panel activity-panel duty-transfer-panel" aria-labelledby="duty-transfer-heading">
    <div className="activity-panel-title">
      <h2 id="duty-transfer-heading">Yêu cầu đổi người trực</h2>
      {isAdmin && forReview > 0 && <Badge status="pending">{forReview} chờ duyệt</Badge>}
    </div>
    <ul className="duty-transfer-list">
      {pending.map(request => {
        const incoming = request.toMemberId === memberId;
        const oldExchange = !!request.toShiftId;
        const canReview = isAdmin && request.status === "awaitingAdmin";
        const canReply = !isAdmin && incoming && request.status === "pending";
        const canWithdraw = !isAdmin && (!incoming || request.status === "awaitingAdmin");
        return <li key={request.id} className="duty-transfer-card">
          <div className="duty-transfer-card-head">
            <div className="duty-transfer-participants">
              <span><small>Người gửi</small><MemberName memberId={request.fromMemberId} as="strong" /></span>
              <ArrowRight size={16} aria-hidden="true" />
              <span><small>Người nhận</small><MemberName memberId={request.toMemberId} as="strong" /></span>
            </div>
            <Badge status="pending">{statusLabels[request.status]}</Badge>
          </div>
          <div className="duty-transfer-shifts">
            <TransferShift shift={shifts.get(request.fromShiftId)} />
            {request.toShiftId && <TransferShift shift={shifts.get(request.toShiftId)} />}
          </div>
          {!oldExchange && (canReview || canReply || canWithdraw) && <div className="duty-transfer-actions">
            {(canReview || canReply) && <Button variant="secondary" disabled={busy}
              onClick={() => void onDecide(request, canReview ? "rejected" : "declined")}>Từ chối</Button>}
            {(canReview || canReply) && <Button disabled={busy}
              onClick={() => void onDecide(request, canReview ? "approved" : "accepted")}>
              {canReview ? "Xác nhận" : "Nhận trực thay"}
            </Button>}
            {canWithdraw && <Button variant="secondary" disabled={busy}
              onClick={() => void onDecide(request, incoming ? "declined" : "withdrawn")}>
              {incoming ? "Rút đồng ý" : "Rút yêu cầu"}
            </Button>}
          </div>}
        </li>;
      })}
    </ul>
    <DutySwapHistory key={week} requests={processed} shifts={shifts} title="Đã xử lý" />
  </section>;
}
