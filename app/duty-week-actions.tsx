"use client";

import { CalendarDays, MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { dateLabel, dutyLocationLabel, dutyNames, isShiftPublished, today, type Club, type Member, type Schedule, type Shift } from "../lib/club";
import { displayMessage } from "../lib/display-message";
import { evidenceExpiry, evidenceSubmissionOpen, type DutyEvidenceSummary } from "../lib/duty-evidence";
import { missedDutySubmissionLabels } from "../lib/duty-submissions";
import { canSwapDutyAssignment, dutySwapPending } from "../lib/duty-registration";
import { dutyShiftLabel } from "../lib/duty-slots";
import { canEditDutySupport } from "../lib/duty-support";
import DutyEvidenceAction, { EvidenceSubmittedTime } from "./duty-evidence";
import DutyRecap, { type SaveDutyRecap } from "./duty-recap";
import { Badge, Button } from "./ui";

type DutyEntry = { schedule: Schedule; shift: Shift };
type DutyEvidenceResult = DutyEvidenceSummary | { week: string; error: string };

function shiftTime(shift: Shift) {
  const period = dutyShiftLabel(shift);
  if (!shift.startTime) return period;
  return `${period} · ${shift.startTime}${shift.endTime ? ` – ${shift.endTime}` : ""}`;
}

export default function DutyWeekActions({ week, entries, club, me, focusShift, saveRecap, onSupport, onSwap }: {
  week: string; entries: DutyEntry[]; club: Club; me: Member;
  focusShift?: { id: string };
  saveRecap: SaveDutyRecap;
  onSupport: (shiftId: string) => void;
  onSwap: (shift: Shift, published: boolean) => void;
}) {
  const [result, setResult] = useState<DutyEvidenceResult>();
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const focused = useRef<typeof focusShift>(undefined);
  const day = today(now);
  const expired = now.getTime() >= evidenceExpiry(week);
  const current = result?.week === week ? result : undefined;
  const loaded = current && "rows" in current ? current : undefined;
  const proofRows = loaded && !expired ? loaded.rows : [];
  const hasPublishedAssignments = entries.some(({ schedule, shift }) =>
    isShiftPublished(schedule, shift) && shift.assignments.some(row => row.memberId === me.id));
  const refresh = () => setAttempt(value => value + 1);

  useEffect(() => {
    if (!hasPublishedAssignments) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/duty-evidence/summary?" + new URLSearchParams({ week }), {
          cache: "no-store", signal: controller.signal,
        });
        const value = await response.json() as DutyEvidenceSummary & { error?: string };
        if (!response.ok || value.week !== week || !Array.isArray(value.rows))
          throw new Error(value.error || "Chưa tải được trạng thái minh chứng");
        if (!controller.signal.aborted) setResult(value);
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ week, error: displayMessage(error instanceof Error ? error.message : "Chưa tải được trạng thái minh chứng") });
      }
    }
    void load();
    return () => controller.abort();
  }, [week, club, me.id, attempt, hasPublishedAssignments]);

  useEffect(() => {
    function onFocus() {
      setNow(new Date());
      setAttempt(value => value + 1);
    }
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const priority = (date: string) => date === day ? 0 : date > day ? 1 : 2;
  const ordered = [...entries]
    .sort((a, b) => priority(a.shift.date) - priority(b.shift.date) ||
      a.shift.date.localeCompare(b.shift.date) || (a.shift.startTime ?? a.shift.period).localeCompare(b.shift.startTime ?? b.shift.period));
  const myShifts = ordered.filter(({ shift }) => shift.assignments.some(row => row.memberId === me.id));
  const pendingTransfers = new Set(club.dutySwapRequests?.filter(request => request.fromMemberId === me.id &&
    !request.toShiftId && dutySwapPending(request)).map(request => request.fromShiftId));
  const canFocusShift = !!focusShift && myShifts.some(({ shift }) => shift.id === focusShift.id);
  useEffect(() => {
    if (!focusShift || !canFocusShift || focused.current === focusShift) return;
    const row = document.getElementById("own-duty-" + focusShift.id);
    if (!row) return;
    focused.current = focusShift;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  }, [focusShift, canFocusShift]);
  return <section className="panel activity-panel duty-week-actions" aria-label="Kíp trực của tôi">
    <div className="activity-panel-title">
      <h2>Kíp trực của tôi</h2>
    </div>
    {hasPublishedAssignments && !expired && !current && <p className="activity-panel-message" role="status">Đang tải trạng thái minh chứng…</p>}
    {hasPublishedAssignments && current && "error" in current && !expired && <div className="activity-panel-message" role="alert">
      <span>{current.error}</span><Button variant="secondary" onClick={refresh}>Thử lại</Button>
    </div>}
    {myShifts.length === 0 && <p className="activity-panel-message">Bạn chưa có kíp trực trong tuần này</p>}
    {myShifts.map(({ schedule, shift }) => {
        const assignment = shift.assignments.find(row => row.memberId === me.id);
        const location = dutyLocationLabel(shift, club);
        const cancelled = shift.cancelled || assignment?.result === "cancelled";
        const published = isShiftPublished(schedule, shift);
        const evidence = published ? proofRows.find(row => row.shiftId === shift.id && row.month === schedule.month && row.memberId === me.id) : undefined;
        const submittedAt = assignment?.firstEvidenceSubmittedAt ?? evidence?.submittedAt;
        const status = evidence?.status;
        const canSend = published && !!loaded && !!assignment && !cancelled && status !== "approved" && evidenceSubmissionOpen(shift, now);
        const showEvidence = !cancelled && (!!status || canSend);
        const label = status === "rejected" && canSend ? "Gửi lại minh chứng"
          : status ? "Xem minh chứng" : "Gửi minh chứng";
        return <div className="duty-action-row" key={shift.id} id={"own-duty-" + shift.id} tabIndex={-1}>
          <div>
            <h3>{shift.date === day ? "Hôm nay · " : ""}{dateLabel(shift.date, true)}</h3>
            <div className="activity-meta">
              <span><CalendarDays size={15} aria-hidden="true" /> {shiftTime(shift)}</span>
              <span><MapPin size={15} aria-hidden="true" /> {location}</span>
              {!cancelled && submittedAt !== undefined && <EvidenceSubmittedTime submittedAt={submittedAt}
                first={submittedAt !== evidence?.submittedAt} />}
            </div>
            {!cancelled && assignment?.result === "unexcused" && assignment.missedDutySubmissions &&
              <p className="hint">{missedDutySubmissionLabels[assignment.missedDutySubmissions]}</p>}
          </div>
          <div className="duty-action-controls">
            {cancelled && <Badge status="neutral">Kíp đã hủy</Badge>}
            {!cancelled && !published && <Badge status="pending">Bản nháp</Badge>}
            {!cancelled && status === "pending" && <Badge status="pending">Ảnh chờ duyệt</Badge>}
            {!cancelled && status === "approved" && <Badge status="attending">Ảnh đã duyệt</Badge>}
            {!cancelled && status === "rejected" && <Badge status="absent">Ảnh bị từ chối</Badge>}
            {!cancelled && (!status || assignment?.result === "unexcused") && assignment?.result && assignment.result !== "unverified" &&
              <Badge status={assignment.result === "unexcused" ? "absent" : "neutral"}>{dutyNames[assignment.result]}</Badge>}
            {showEvidence && <DutyEvidenceAction target={{ month: schedule.month, shiftId: shift.id, memberId: me.id }}
              canSend={canSend} isAdmin={false} label={label} variant={label === "Xem minh chứng" ? "secondary" : "primary"}
              onSaved={refresh} />}
            {!cancelled && published && assignment && <DutyRecap month={schedule.month} shift={shift} recap={assignment.recap} memberId={me.id}
              description={`${dateLabel(shift.date, true)} · ${shiftTime(shift)} · ${location}`}
              save={saveRecap} />}
            {canEditDutySupport(schedule, shift, me, false, now) && <Button variant="secondary" aria-haspopup="dialog"
              onClick={() => onSupport(shift.id)}>{shift.support ? "Sửa số ca hỗ trợ" : "Nhập số ca hỗ trợ"}</Button>}
            {!evidence && assignment && !pendingTransfers.has(shift.id) && canSwapDutyAssignment(shift, assignment, now) &&
              <Button variant="secondary" onClick={() => onSwap(shift, published)}>Đổi người trực</Button>}
          </div>
        </div>;
      })}
  </section>;
}
