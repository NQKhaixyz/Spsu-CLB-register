"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { monthLabel, today, type Club } from "../lib/club";
import { semesterMonthLimit, semesterScores, validSemesterScoreRange, type publishedSemesterScores, type SemesterScoreRange } from "../lib/semester-scores";
import { formatBoardScore, roundBoardScore } from "../lib/score-format";
import { RankNumber, ScorePageHeader } from "./scoreboard";
import { orderedScoreColumns } from "../lib/score-columns";
import { ScoreColumnOrderButton, type ScoreColumnOrderProps } from "./score-column-order";
import { MemberName } from "./member-identity";
import type { SharingScoreIndex } from "../lib/sharing-scores";
import { sharingKinds, sharingScoreLabels } from "../lib/sharing-types";
import type { ScoreDetailPeriod } from "../lib/score-details";
import { ScoreDetailsDialog, type SaveScoreDetail } from "./score-details-dialog";
import { Button, Empty, Field } from "./ui";

const monthChoiceLabel = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;
const rangeLabel = (range: SemesterScoreRange) => `${monthChoiceLabel(range.from)} – ${monthChoiceLabel(range.through)}`;

export default function SemesterScoreboard({ club, monthChoices, initialMonth, busy, onSave, onUnpublish, sharingIndex,
  columnOrder, orderBusy, onColumnOrderChange, onEditPoints }: ScoreColumnOrderProps & {
  club: Club; monthChoices: string[]; initialMonth: string; busy: boolean;
  onSave: (range: SemesterScoreRange) => Promise<boolean>;
  onUnpublish: (range: SemesterScoreRange) => Promise<boolean>;
  sharingIndex: SharingScoreIndex;
  onEditPoints?: SaveScoreDetail;
}) {
  const [draft, setDraft] = useState<SemesterScoreRange>();
  const published = club.semesterScoreRange;
  const { from, through } = draft ?? published ?? club.semesterScoreDraft ?? { from: initialMonth, through: initialMonth };
  const choices = [...new Set([...monthChoices, from, through])].sort();
  const valid = validSemesterScoreRange(from, through);
  const current = published?.from === from && published.through === through;
  const publicationStatus = published ? `Đang công bố ${rangeLabel(published)}`
    : club.semesterScoreDraft ? `Đã hủy công bố ${rangeLabel(club.semesterScoreDraft)}`
    : "Thành viên xem được khoảng tháng sau khi BĐH công bố";
  const result = useMemo(() => semesterScores(club, from, through, today(), sharingIndex), [club, from, through, sharingIndex]);
  const columns = semesterScoreColumns(result, columnOrder);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid && await onSave({ from, through })) setDraft(undefined);
  }

  return <>
    <ScorePageHeader title="Tổng kết học kỳ" actions={onColumnOrderChange &&
      <ScoreColumnOrderButton columns={columns} busy={orderBusy} onSave={onColumnOrderChange} />}>
      <form className="semester-score-filters" onSubmit={save}>
        <div className="semester-score-range">
          <Field label="Từ tháng">
            <select disabled={busy} value={from} onChange={event => {
              const next = event.target.value;
              setDraft({ from: next, through: through < next ? next : through });
            }}>
              {choices.map(month => <option key={month} value={month}>{monthChoiceLabel(month)}</option>)}
            </select>
          </Field>
          <Field label="Đến tháng">
            <select disabled={busy} value={through} onChange={event => setDraft({ from, through: event.target.value })}>
              {choices.filter(month => month >= from).map(month => <option key={month} value={month}>{monthChoiceLabel(month)}</option>)}
            </select>
          </Field>
        </div>
        <div className="semester-score-actions">
          <Button type="submit" disabled={busy || current || !valid}>Công bố kỳ tổng kết</Button>
          {published && <Button variant="secondary" disabled={busy} onClick={() => onUnpublish(published)}>Hủy công bố</Button>}
        </div>
        <p className="hint semester-score-status" role="status">{valid ? publicationStatus : `Chọn tối đa ${semesterMonthLimit} tháng`}</p>
      </form>
    </ScorePageHeader>
    <section className="panel score-panel">
      <SemesterResults key={`${from}:${through}`} rows={result.rows} columns={columns} range={{ from, through }} onEditPoints={onEditPoints} />
    </section>
  </>;
}

export function MemberSemesterScoreboard({ columnOrder }: Pick<ScoreColumnOrderProps, "columnOrder">) {
  const [report, setReport] = useState<ReturnType<typeof publishedSemesterScores>>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch("/api/scores/semester", { signal: controller.signal });
        if (!response.ok) throw new Error("Không tải được bảng điểm học kỳ");
        const data = await response.json() as { report: ReturnType<typeof publishedSemesterScores> };
        if (controller.signal.aborted) return;
        setReport(data.report);
        setError("");
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Không tải được bảng điểm học kỳ");
      }
    }
    function refreshIfVisible() {
      if (!document.hidden) void load();
    }
    void load();
    const timer = window.setInterval(refreshIfVisible, 30_000);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      request?.abort();
    };
  }, [retry]);
  return <>
    <ScorePageHeader title="Tổng kết học kỳ">
      {report && <p className="activity-action-hint">Kỳ tổng kết {rangeLabel(report.range)}</p>}
    </ScorePageHeader>
    <section className="panel score-panel">
      {report ? <SemesterResults key={rangeLabel(report.range)} rows={report.rows} range={report.range} columns={semesterScoreColumns(report, columnOrder)} />
        : error ? <Empty title={error}><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Thử lại</Button></Empty>
        : report === null ? <Empty title="BĐH chưa công bố bảng điểm học kỳ" />
        : <p className="hint semester-loading" role="status">Đang tải bảng điểm học kỳ…</p>}
    </section>
  </>;
}

function semesterScoreColumns({ months, rows }: ReturnType<typeof semesterScores>, columnOrder?: readonly string[]) {
  const sharingColumns = sharingKinds.filter(kind => rows.some(row => row.sharingAdjustment?.[kind]));
  type Row = (typeof rows)[number];
  return orderedScoreColumns([
    { key: "total", label: "Tổng điểm học kỳ", value: (row: Row) => row.points },
    ...months.map(month => ({ key: `month:${month}`, label: monthLabel(month), value: (row: Row) => row.byMonth[month] })),
    ...sharingColumns.map(kind => ({ key: kind, label: sharingScoreLabels[kind], value: (row: Row) => row.sharingAdjustment?.[kind] ?? 0 })),
  ], columnOrder);
}

type SemesterRow = ReturnType<typeof semesterScores>["rows"][number];
function SemesterResults({ rows, columns, range, onEditPoints }: {
  rows: SemesterRow[]; columns: ReturnType<typeof semesterScoreColumns>; range: SemesterScoreRange; onEditPoints?: SaveScoreDetail;
}) {
  const accordion = useId();
  const [detail, setDetail] = useState<{ row: SemesterRow; period: ScoreDetailPeriod }>();
  const teamTotal = Number(rows.reduce((sum, row) => sum + row.points, 0).toFixed(10));
  const detailsColumns = columns.filter(column => column.key !== "total");
  function pointButton(row: SemesterRow, points: number, column: string, mobile = false) {
    const period = column === "total" ? range : { month: column.slice("month:".length) };
    const label = "month" in period ? `Chi tiết điểm ${monthLabel(period.month)}` : "Chi tiết điểm học kỳ";
    return <button type="button" className={`score-detail-trigger${mobile ? " mobile-score-total" : ""}${roundBoardScore(points) < 0 ? " score-negative" : ""}`}
      aria-label={`${label} · ${row.name}`} onClick={event => { event.preventDefault(); event.stopPropagation(); setDetail({ row, period }); }}>
      {formatBoardScore(points)}{mobile && <span> điểm</span>}
    </button>;
  }
  return rows.length > 0 ? <>
        <p className="score-tally semester-score-summary"><strong>Tổng điểm toàn Đội</strong> {formatBoardScore(teamTotal)} · {rows.length} thành viên</p>
        <ul className="mobile-score-list" role="list" aria-label="Tổng kết học kỳ">
          {rows.map(row => <li key={row.memberId}>
            <details name={accordion}>
              <summary>
                <RankNumber rank={row.rank} />
                <span className="mobile-score-name">
                  <MemberName as="strong" memberId={row.memberId} name={row.name} showGameTitle />
                  <small className="score-committee">{row.committeeNames}</small>
                </span>
                {pointButton(row, row.points, "total", true)}
                <ChevronDown className="mobile-score-chevron" size={16} aria-hidden="true" />
              </summary>
              <dl className="mobile-score-details">
                {detailsColumns.map(column => {
                  const points = column.value(row);
                  return <div key={column.key} className="score-metric">
                    <dt>{column.label}</dt>
                    <dd>{points === undefined ? "—" : column.key.startsWith("month:") ? pointButton(row, points, column.key) : `${formatBoardScore(points)} điểm`}</dd>
                  </div>;
                })}
              </dl>
            </details>
          </li>)}
        </ul>
        <div className="table-scroll score-desktop-table">
          <table className="scoreboard-table" aria-label="Tổng kết học kỳ">
            <thead><tr>
              <th scope="col" className="score-rank-column">Hạng</th>
              <th scope="col">Thành viên</th>
              {columns.map(column => <th key={column.key} scope="col" className="score-numeric"
                aria-sort={column.key === "total" ? "descending" : undefined}>{column.label}</th>)}
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.memberId}>
              <td className="score-rank-column"><RankNumber rank={row.rank} /></td>
              <td><MemberName as="strong" memberId={row.memberId} name={row.name} showGameTitle /><small className="score-committee">{row.committeeNames}</small></td>
              {columns.map(column => {
                const points = column.value(row);
                return <td key={column.key} className="score-numeric">
                  {points === undefined ? "—" : column.key === "total" || column.key.startsWith("month:")
                    ? pointButton(row, points, column.key) : formatBoardScore(points)}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
        {detail && <ScoreDetailsDialog member={detail.row} period={detail.period} onEdit={onEditPoints} onClose={() => setDetail(undefined)} />}
  </> : <Empty title="Chưa có thành viên trong khoảng tháng này" />;
}
