"use client";

import { dateLabel, weekId, type Club, type Shift } from "../lib/club";
import { dutyShiftLabel } from "../lib/duty-slots";
import { MemberName } from "./member-identity";
import { Badge, Button, PanelHead } from "./ui";

const statusLabels = {
  pending: "Chờ phản hồi",
  accepted: "Đã đổi kíp",
  declined: "Đã từ chối",
  withdrawn: "Đã rút yêu cầu",
  expired: "Hết hiệu lực",
};

export function dutySwapShiftLabel(shift: Shift) {
  return [dateLabel(shift.date, true), dutyShiftLabel(shift), [shift.startTime, shift.endTime].filter(Boolean).join("–")]
    .filter(Boolean).join(" · ");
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
      const shift = shifts.get(id);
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
      return <div key={request.id} className="duty-action-row">
        <div>
          <h3>{incoming ? "Yêu cầu từ" : "Đã gửi cho"} <MemberName memberId={incoming ? request.fromMemberId : request.toMemberId} /></h3>
          <p className="hint"><strong>Kíp bạn giao</strong> · {describe(incoming ? request.toShiftId : request.fromShiftId)}</p>
          <p className="hint"><strong>Kíp bạn nhận</strong> · {describe(incoming ? request.fromShiftId : request.toShiftId)}</p>
        </div>
        <div className="duty-action-controls">
          <Badge status={request.status === "pending" ? "pending" : request.status === "accepted" ? "attending" : "neutral"}>
            {statusLabels[request.status]}
          </Badge>
          {request.status === "pending" && (incoming ? <>
            <Button variant="secondary" disabled={busy} onClick={() => { void onDecide(request.id, "declined"); }}>Từ chối</Button>
            <Button disabled={busy} onClick={() => { void onDecide(request.id, "accepted"); }}>Đồng ý đổi kíp</Button>
          </> : <Button variant="secondary" disabled={busy} onClick={() => { void onDecide(request.id, "withdrawn"); }}>
            Rút yêu cầu
          </Button>)}
        </div>
      </div>;
    })}
  </section>;
}
