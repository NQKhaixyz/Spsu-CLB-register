"use client";

import { useEffect, useState } from "react";
import { addDays, dateLabel, monthLabel } from "../lib/club";
import { formatBoardScore, formatScore } from "../lib/score-format";
import type { ScoreDetail, ScoreDetailPeriod } from "../lib/score-details";
import { Button, Dialog, Empty } from "./ui";

export function ScoreDetailsDialog({ member, period, onClose }: {
  member: { memberId: string; name: string }; period: ScoreDetailPeriod; onClose: () => void;
}) {
  const [result, setResult] = useState<ScoreDetail | { error: string }>();
  const [attempt, setAttempt] = useState(0);
  const query = new URLSearchParams({ member: member.memberId, ...period }).toString();
  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/scores/detail?${query}`, { cache: "no-store", signal: abort.signal })
      .then(async response => {
        const data = await response.json() as ScoreDetail | { error: string };
        if (!abort.signal.aborted) setResult(data);
      })
      .catch(() => { if (!abort.signal.aborted) setResult({ error: "Không tải được chi tiết điểm." }); });
    return () => abort.abort();
  }, [query, attempt]);

  const label = "week" in period ? `Tuần ${dateLabel(period.week)} – ${dateLabel(addDays(period.week, 6), true)}`
    : "month" in period ? monthLabel(period.month) : `${monthLabel(period.from)} đến ${monthLabel(period.through)}`;
  return <Dialog title={`Chi tiết điểm · ${member.name}`} description={label} onClose={onClose} portal>
    {!result ? <p className="hint" role="status">Đang tải chi tiết điểm…</p> : "error" in result ?
      <div className="notice amber" role="alert">{result.error}
        <Button variant="secondary" onClick={() => { setResult(undefined); setAttempt(value => value + 1); }}>Thử lại</Button>
      </div> : <>
        <p className="score-detail-total"><strong>Tổng điểm {formatBoardScore(result.points)}</strong></p>
        {result.lines.length ? <ul className="score-detail-lines">
          {result.lines.map((line, index) => <li key={`${line.month ?? ""}:${line.date ?? ""}:${line.label}:${index}`}>
            <div>
              <strong>{line.label}</strong>
              {(line.month || line.date || line.reason) && <small>{[line.month && monthLabel(line.month),
                line.date && dateLabel(line.date, true), line.reason].filter(Boolean).join(" · ")}</small>}
            </div>
            <b className={line.points < 0 ? "score-negative" : undefined}>{line.points > 0 ? "+" : ""}{formatScore(line.points)}</b>
          </li>)}
        </ul> : <Empty title="Chưa có khoản điểm trong kỳ này" />}
      </>}
  </Dialog>;
}
