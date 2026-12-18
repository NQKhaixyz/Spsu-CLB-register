import type { AssignmentGradingPolicy } from "../lib/club-assignments";
import { monthLabel } from "../lib/club";
import { formatScore } from "../lib/score-format";

function signedPoints(points: number) {
  return `${points > 0 ? "+" : points < 0 ? "−" : ""}${formatScore(Math.abs(points))} điểm`;
}

export default function AssignmentGradingRules({ policy }: { policy: AssignmentGradingPolicy }) {
  return <section className="assignment-grading-rules" aria-label="Quy định tính điểm">
    <h3>Quy định tính điểm</h3>
    {policy.mode === "numeric" ? <p>Chấm từ 0 đến <strong>{formatScore(policy.maxPoints)} điểm</strong>.</p> : <>
      <p className="hint">Ghi vào điểm chuyên cần · {monthLabel(policy.month)}</p>
      <dl>
        <div><dt>Bài không lỗi</dt><dd>{signedPoints(policy.bonus)}</dd></div>
        <div><dt>Trừ mỗi lỗi</dt><dd>{signedPoints(-policy.perError)}</dd></div>
        <div><dt>Trừ tối đa theo lỗi</dt><dd>{signedPoints(-policy.maxDeduction)}</dd></div>
        <div><dt>Nộp muộn</dt><dd>{policy.lateExempt ? "Được miễn trừ" : signedPoints(-policy.latePenalty)}</dd></div>
        <div><dt>Không nộp</dt><dd>{policy.missingExempt ? "Được miễn trừ" : signedPoints(-policy.missingPenalty)}</dd></div>
      </dl>
      <p className="hint">Tính lần nộp {policy.firstSubmissionCounts ? "đầu tiên" : "gần nhất"}. Mức trừ áp dụng khi người chấm chọn trừ điểm.</p>
    </>}
  </section>;
}
