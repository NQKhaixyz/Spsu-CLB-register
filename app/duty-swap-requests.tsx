"use client";

import { useEffect, useState, type FormEvent } from "react";
import { dateLabel, weekId, type Club, type Shift } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import type { DutySwapCandidate, DutySwapShift } from "../lib/duty-registration";
import { dutyShiftLabel } from "../lib/duty-slots";
import { MemberName, MemberOption } from "./member-identity";
import { Badge, Button, Field, FormFooter, PanelHead } from "./ui";

const statusLabels = {
  pending: "Chờ phản hồi",
  accepted: "Đã đổi kíp",
  declined: "Đã từ chối",
  withdrawn: "Đã rút yêu cầu",
  expired: "Hết hiệu lực",
};

export function dutySwapShiftLabel(shift: DutySwapShift) {
  return [dateLabel(shift.date, true), dutyShiftLabel(shift), [shift.startTime, shift.endTime].filter(Boolean).join("–")]
    .filter(Boolean).join(" · ");
}

export function DutySwapForm({ shiftId, onCancel, onSend }: {
  shiftId: string; onCancel: () => void;
  onSend: (recipient: string, otherShiftId: string | undefined, onError: (message: string) => void) => Promise<boolean>;
}) {
  const [candidates, setCandidates] = useState<DutySwapCandidate[]>();
  const [recipientId, setRecipientId] = useState("");
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const recipient = candidates?.find(member => member.memberId === recipientId);
  const choices = recipient ? [
    ...(recipient.canCover ? [{ id: "cover", label: "Nhờ trực thay" }] : []),
    ...recipient.shifts.map(shift => ({ id: shift.id, label: dutySwapShiftLabel(shift) })),
  ] : [];
  const onlyChoice = choices.length === 1 ? choices[0] : undefined;
  const selectedChoice = onlyChoice ?? choices.find(item => item.id === choice);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const url = "/api/workspace?" + new URLSearchParams({ dutySwapFor: shiftId });
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const data = await response.json() as { candidates?: DutySwapCandidate[]; error?: string };
        if (!response.ok || !Array.isArray(data.candidates))
          throw new Error(data.error || "Chưa tải được danh sách người có thể nhận kíp.");
        if (!controller.signal.aborted) setCandidates(data.candidates);
      } catch (reason) {
        if (!controller.signal.aborted) setError(displayMessage(reason instanceof Error ? reason.message : "Chưa tải được danh sách."));
      }
    }
    void load();
    return () => controller.abort();
  }, [shiftId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !recipient || !selectedChoice) return;
    setBusy(true);
    setError("");
    try {
      await onSend(recipient.memberId, selectedChoice.id === "cover" ? undefined : selectedChoice.id, setError);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit}>
    {!candidates && !error && <p className="hint" role="status">Đang tìm người rảnh cho kíp này…</p>}
    {candidates?.length === 0 && <p className="dialog-copy">Chưa có thành viên rảnh và phù hợp để nhận kíp này.</p>}
    {!!candidates?.length && <Field label="Người nhận kíp">
      <select value={recipientId} required disabled={busy} onChange={event => {
        setRecipientId(event.currentTarget.value);
        setChoice("");
        setError("");
      }}>
        <option value="" disabled>Chọn thành viên</option>
        {candidates.map(member => <MemberOption key={member.memberId} memberId={member.memberId} />)}
      </select>
    </Field>}
    {choices.length > 1 && <Field label="Cách đổi kíp">
      <select value={choice} required disabled={busy} onChange={event => setChoice(event.currentTarget.value)}>
        <option value="" disabled>Chọn cách đổi kíp</option>
        {choices.map(item => <option key={item.id} value={item.id}>{item.id === "cover" ? item.label : `Đổi lấy ${item.label}`}</option>)}
      </select>
    </Field>}
    {onlyChoice && onlyChoice.id !== "cover" && <p className="hint">Kíp bạn sẽ nhận · {onlyChoice.label}</p>}
    {recipient && <p className="hint">Lịch trực cập nhật khi người nhận đồng ý.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <FormFooter label={selectedChoice?.id === "cover" ? "Gửi yêu cầu trực thay" : "Gửi yêu cầu"}
      onCancel={onCancel} busy={busy} disabled={!recipient || !selectedChoice} />
  </form>;
}

export default function DutySwapRequests({ club, memberId, week, busy, onDecide }: {
  club: Club; memberId: string; week: string; busy: boolean;
  onDecide: (id: string, decision: "accepted" | "declined" | "withdrawn") => Promise<boolean>;
}) {
  if (!club.dutySwapRequests?.length) return null;
  const shifts = new Map(club.schedules.flatMap(schedule => schedule.shifts).map(shift => [shift.id, shift]));
  const requests = club.dutySwapRequests.filter(request => {
    if (request.fromMemberId !== memberId && request.toMemberId !== memberId) return false;
    if (request.status === "pending") return true;
    return [request.fromShiftId, request.toShiftId].some(id => {
      const shift = id ? shifts.get(id) : undefined;
      return shift && weekId(shift.date) === week;
    });
  });
  if (!requests.length) return null;
  function describe(id: string) {
    const shift = shifts.get(id);
    return shift ? dutySwapShiftLabel(shift) : "Kíp đã thay đổi";
  }
  return <section className="panel duty-swap-requests" aria-label="Yêu cầu đổi kíp">
    <PanelHead title="Yêu cầu đổi kíp" />
    {requests.map(request => {
      const incoming = request.toMemberId === memberId;
      const otherShiftId = request.toShiftId;
      return <div key={request.id} className="duty-action-row">
        <div>
          <h3>{incoming ? "Yêu cầu từ" : "Đã gửi cho"} <MemberName memberId={incoming ? request.fromMemberId : request.toMemberId} /></h3>
          {otherShiftId ? <>
            <p className="hint"><strong>Kíp bạn giao</strong> · {describe(incoming ? otherShiftId : request.fromShiftId)}</p>
            <p className="hint"><strong>Kíp bạn nhận</strong> · {describe(incoming ? request.fromShiftId : otherShiftId)}</p>
          </> : <p className="hint"><strong>Kíp nhờ trực thay</strong> · {describe(request.fromShiftId)}</p>}
        </div>
        <div className="duty-action-controls">
          <Badge status={request.status === "pending" ? "pending" : request.status === "accepted" ? "attending" : "neutral"}>
            {request.status === "accepted" && !otherShiftId ? "Đã nhận trực thay" : statusLabels[request.status]}
          </Badge>
          {request.status === "pending" && (incoming ? <>
            <Button variant="secondary" disabled={busy} onClick={() => { void onDecide(request.id, "declined"); }}>Từ chối</Button>
            <Button disabled={busy} onClick={() => { void onDecide(request.id, "accepted"); }}>
              {otherShiftId ? "Đồng ý đổi kíp" : "Nhận trực thay"}
            </Button>
          </> : <Button variant="secondary" disabled={busy} onClick={() => { void onDecide(request.id, "withdrawn"); }}>
            Rút yêu cầu
          </Button>)}
        </div>
      </div>;
    })}
  </section>;
}
