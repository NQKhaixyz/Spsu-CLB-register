"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { activityLabels, attendanceScoreLabel, attendanceScorePoints, visibleActivityKinds } from "../lib/activity";
import { addDays, dateLabel, monthLabel, type ScoreboardRow, type WeeklyScore } from "../lib/club";
import { committeeKinds, committeeScoreLabel, type CommitteeKind } from "../lib/committees";
import { isRatedActivityKind, ratedActivityKinds, retiredScoreCriteriaKey, retiredScoreCriteriaLabel, type RatedActivityKind, type ScoreCriterion } from "../lib/score-criteria";
import { scoreCriterionColumnLabels } from "../lib/score-criterion-labels";
import { attendanceColumnLabels, orderedScoreColumns } from "../lib/score-columns";
import { formatBoardScore, formatScore, formatSignedBoardScore, roundBoardScore } from "../lib/score-format";
import { monthlyAdjustmentLabel } from "../lib/monthly-score-import";
import { monthlyScoreTier, rankScoreRows } from "../lib/score-ranks";
import { Avatar, Button, Empty, PanelHead } from "./ui";
import { displayMessage } from "../lib/display-message";
import { MemberName, useMemberIdentity } from "./member-identity";
import { sharingKinds, sharingScoreLabels } from "../lib/sharing-types";
import { ScoreDetailsDialog } from "./score-details-dialog";
import { ScoreColumnOrderButton, type ScoreColumnOrderProps } from "./score-column-order";

export function ScorePageHeader({ title, actions, children }: {
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const titleId = useId();
  return <section className="panel activity-panel page-header-panel" aria-labelledby={titleId}>
    <div className="activity-panel-title">
      <h1 id={titleId}>{title}</h1>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
    {children}
  </section>;
}

const scopes = [
  { id: "mine", label: "Điểm của tôi" },
  { id: "team", label: "Toàn Đội" },
] as const;
export type ScoreScope = (typeof scopes)[number]["id"];
type ScopeProps = { memberId?: string; scope: ScoreScope; onScopeChange: (scope: ScoreScope) => void };
type ScoreCriteriaProps = {
  criteria?: readonly Pick<ScoreCriterion, "id" | "name" | "startsOn">[];
  rated?: readonly RatedActivityKind[];
};
type ScorePeriod = "tuần" | "tháng";
type ScoreTier = NonNullable<ReturnType<typeof monthlyScoreTier>>;
type ScoreTableRow = ScoreboardRow & { studentId?: string; avatarId?: string };
type RankedScoreRow = ScoreTableRow & { rank?: number; tier?: ScoreTier };
type ScoreValueColumn = {
  key: string;
  label: string;
  value: (row: ScoreTableRow) => number | undefined;
};
const attendanceColumns = (Object.keys(attendanceColumnLabels) as (keyof typeof attendanceColumnLabels)[])
  .map((key): ScoreValueColumn => ({
    key, label: attendanceColumnLabels[key], value: row => row.attendancePoints?.[key] ?? 0,
  }));

const reservedScoreHeadings = [
  "Hạng", "Thành viên", "Tổng điểm tuần", "Tổng điểm tháng", "MSSV",
  ...Object.values(attendanceColumnLabels),
  ...visibleActivityKinds.filter(kind => !isRatedActivityKind(kind)).map(kind => activityLabels[kind]),
  ...Object.values(sharingScoreLabels),
  monthlyAdjustmentLabel,
  retiredScoreCriteriaLabel,
  attendanceScoreLabel,
  "Điểm tích cực",
  "Điểm bài tập",
  ...committeeKinds.map(committeeScoreLabel),
];

type BuiltInActivity = (typeof visibleActivityKinds)[number];
type ActivityScoreColumn = { key: string; label: string } &
  ({ kind: BuiltInActivity | "attendance" } | { kind: "criterion"; criterionId: string } | { kind: "committeeDetail"; committee: CommitteeKind });

export function activityScoreColumns(
  criteria: ScoreCriteriaProps["criteria"] = [], includeRetired = false, rated: readonly RatedActivityKind[] = ratedActivityKinds,
  committees: readonly CommitteeKind[] = [], includeAttendance = false,
): ActivityScoreColumn[] {
  const columnFor = (kind: BuiltInActivity) => ({ key: kind, label: activityLabels[kind], kind });
  const labels = scoreCriterionColumnLabels(criteria, [...reservedScoreHeadings, ...rated.map(kind => activityLabels[kind])]);
  const criterionColumns = criteria.map(({ id, name }) => ({
    key: `criterion:${id}`, label: labels.get(id) ?? name, kind: "criterion" as const, criterionId: id,
  }));
  if (includeRetired) criterionColumns.push({
    key: `criterion:${retiredScoreCriteriaKey}`, label: retiredScoreCriteriaLabel, kind: "criterion", criterionId: retiredScoreCriteriaKey,
  });
  return [
    ...rated.map(columnFor),
    columnFor("event"),
    columnFor("committee"),
    ...committees.map(committee => ({ key: "committee:" + committee, label: committeeScoreLabel(committee), kind: "committeeDetail" as const, committee })),
    ...criterionColumns,
    ...(includeAttendance ? [{ key: "attendance", label: attendanceScoreLabel, kind: "attendance" as const }] : []),
    columnFor("special"),
    columnFor("deduction"),
  ];
}

export function activityScoreColumnValue(
  row: Pick<WeeklyScore, "activityPoints" | "criterionPoints" | "creditPoints" | "bulletinBonusPoints" |
    "assignmentActivityPoints" | "attendanceCapAdjustment" | "committeePoints"> | undefined,
  column: ActivityScoreColumn,
) {
  if (column.kind === "criterion") return row?.criterionPoints?.[column.criterionId] ?? 0;
  if (column.kind === "attendance") return attendanceScorePoints(row);
  if (column.kind === "committeeDetail") return row?.committeePoints?.[column.committee] ?? 0;
  return row?.activityPoints[column.kind] ?? 0;
}

export function formatActivityScoreColumnValue(
  row: Parameters<typeof activityScoreColumnValue>[0],
  column: ActivityScoreColumn,
) {
  const value = activityScoreColumnValue(row, column);
  return column.kind === "committeeDetail" ? formatScore(value) : formatBoardScore(value);
}

function ScoreMetric({ label, points }: { label: string; points?: number }) {
  const shown = roundBoardScore(points ?? 0);
  return <div className="score-metric">
    <dt>{label}</dt>
    <dd className={shown < 0 ? "score-negative" : shown > 0 ? "score-positive" : undefined}>
      {points === undefined ? "—" : `${formatSignedBoardScore(points)} điểm`}
    </dd>
  </div>;
}

function RankTitle({ tier }: { tier: ScoreTier }) {
  return <span className="score-rank-title" data-tier={tier.id}>{tier.label}</span>;
}

export function RankNumber({ rank }: { rank: number }) {
  return <span className="score-rank-number" title={`Hạng ${rank}`}>{rank}</span>;
}

function ScoreRank({ tier, rank }: { tier?: ScoreTier; rank?: number }) {
  if (tier) return <RankTitle tier={tier} />;
  return rank === undefined ? <span className="muted" aria-hidden="true">—</span> : <RankNumber rank={rank} />;
}

function ScoreAvatar({ row, index, showNumber = false }: {
  row: RankedScoreRow; index: number; showNumber?: boolean;
}) {
  return <span className="score-avatar">
    <Avatar memberId={row.memberId} name={row.name} photoId={row.avatarId} index={index} />
    {showNumber && row.rank !== undefined && <RankNumber rank={row.rank} />}
  </span>;
}

function MobileScoreList({ rows, memberId, period, columns, onDetails }: {
  rows: RankedScoreRow[]; memberId?: string; period: ScorePeriod; columns: ScoreValueColumn[];
  onDetails: (row: RankedScoreRow) => void;
}) {
  const group = useId();
  return <ul className="mobile-score-list ranked-score-list" role="list" aria-label={`Bảng điểm ${period}`}>
    {rows.map((row, index) => (
      <li key={row.memberId}>
        <details name={group}>
          <summary>
            <ScoreAvatar row={row} index={index} showNumber />
            <span className="mobile-score-name">
              <MemberName as="strong" memberId={row.memberId} name={row.name} showGameTitle />
              {memberId === row.memberId && <small className="score-self">Bạn</small>}
              {row.tier && <RankTitle tier={row.tier} />}
              {row.committeeNames && <small className="score-committee">{row.committeeNames}</small>}
            </span>
            <strong className={`mobile-score-total${roundBoardScore(row.points) < 0 ? " score-negative" : ""}`}>
              {formatBoardScore(row.points)}<span> điểm</span>
            </strong>
            <ChevronDown className="mobile-score-chevron" size={16} aria-hidden="true" />
          </summary>
          <dl className="mobile-score-details">
            {columns.map(column => <ScoreMetric key={column.key} label={column.label} points={column.value(row)} />)}
          </dl>
          <Button className="score-detail-mobile" variant="secondary" onClick={() => onDetails(row)}>
            Xem chi tiết điểm
          </Button>
        </details>
      </li>
    ))}
  </ul>;
}

export function Scoreboard({ title, period, scoreWeek, reportMonth, rows, memberId, scope, onScopeChange, criteria,
  rated = ratedActivityKinds, adminReport = false, columnOrder, orderBusy, onColumnOrderChange }: ScopeProps & ScoreCriteriaProps & ScoreColumnOrderProps & {
  title: string; period: ScorePeriod; rows: ScoreTableRow[];
  scoreWeek?: string; reportMonth?: string; adminReport?: boolean;
}) {
  const identity = useMemberIdentity();
  const [detail, setDetail] = useState<Pick<ScoreTableRow, "memberId" | "name">>();
  const detailPeriod = scoreWeek ? { week: scoreWeek } : reportMonth ? { month: reportMonth } : undefined;
  const weekly = period === "tuần";
  const onlyMine = !!memberId && scope === "mine";
  const frameMonth = identity?.rankMonth;
  const ranked = rankScoreRows(rows).map(({ rank, ...row }) => {
    const rankForLabel = weekly ? identity?.monthlyRanks.get(row.memberId) ?? 0 : rank;
    const tier = monthlyScoreTier(rankForLabel);
    return { ...row, tier, rank: tier ? undefined : rank };
  });
  const visible = onlyMine ? ranked.filter(row => row.memberId === memberId) : ranked;
  const sharingColumns = sharingKinds.filter(kind => visible.some(row => row.sharingAdjustment?.[kind]));
  const imported = visible.some(row => row.monthlyAdjustment !== undefined);
  const activityColumns = activityScoreColumns(
    criteria, visible.some(row => !!row.criterionPoints?.[retiredScoreCriteriaKey]), rated, [], true,
  );
  const columns = orderedScoreColumns<ScoreValueColumn>([
    { key: "total", label: `Tổng điểm ${period}`, value: row => row.points },
    ...attendanceColumns,
    ...activityColumns.map(column => ({ ...column, value: (row: ScoreTableRow) => activityScoreColumnValue(row, column) })),
    ...sharingColumns.map(kind => ({ key: kind, label: sharingScoreLabels[kind], value: (row: ScoreTableRow) => row.sharingAdjustment?.[kind] ?? 0 })),
    ...(imported ? [{ key: "monthlyAdjustment", label: monthlyAdjustmentLabel, value: (row: ScoreTableRow) => row.monthlyAdjustment }] : []),
  ], columnOrder);
  const detailsColumns = columns.filter(column => column.key !== "total");
  return (
    <section className={`panel score-panel${adminReport ? "" : " score-panel-standard"}`}>
      <PanelHead title={title}
        description={adminReport ? "Điểm họp và điểm trực tính theo ngày thực tế. Sự kiện hiển thị điểm đã duyệt" : undefined}
        action={onColumnOrderChange ? <ScoreColumnOrderButton columns={columns} busy={orderBusy} onSave={onColumnOrderChange} /> : memberId && (
          <div className="table-tabs score-scope" role="group" aria-label="Phạm vi bảng điểm">
            {scopes.map(item => (
              <button key={item.id} type="button" aria-pressed={scope === item.id}
                className={scope === item.id ? "selected" : ""} onClick={() => onScopeChange(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        )}
      />
      {frameMonth && (weekly || reportMonth !== frameMonth) &&
        <div className="score-frame-source">Khung avatar theo {monthLabel(frameMonth).toLowerCase()}</div>}
      {memberId && !onlyMine && rows.length > 0 && (
        <p className="score-tally"><strong>Tổng điểm toàn Đội</strong> {formatBoardScore(Number(rows.reduce((sum, row) => sum + row.points, 0).toFixed(10)))} · {rows.length} thành viên</p>
      )}
      {visible.length ? (
        <>
        <MobileScoreList key={`${title}:${onlyMine}`} rows={visible} period={period} columns={detailsColumns}
          memberId={onlyMine ? undefined : memberId} onDetails={setDetail} />
        <div className="table-scroll score-desktop-table">
          <table className="scoreboard-table" aria-label={`Bảng điểm ${period}`}>
            <thead><tr>
              <th className="score-rank-column" scope="col">Hạng</th>
              <th scope="col">Thành viên</th>
              {adminReport && <th scope="col">MSSV</th>}
              {columns.map(column => <th scope="col" key={column.key}
                className="score-numeric" aria-sort={column.key === "total" ? "descending" : undefined}>{column.label}</th>)}
            </tr></thead>
            <tbody>{visible.map((row, index) => {
              const name = <span className="score-name">
                <MemberName as="strong" memberId={row.memberId} name={row.name} showGameTitle />
                {memberId === row.memberId && !onlyMine && <small className="score-self">Bạn</small>}
                {row.committeeNames && <small className="score-committee">{row.committeeNames}</small>}
              </span>;
              return <tr key={row.memberId}>
                <td className="score-rank-column"><ScoreRank tier={row.tier} rank={row.rank} /></td>
                <td><div className="score-person">
                  <ScoreAvatar row={row} index={index} />{name}
                </div></td>
                {adminReport && <td className="muted mono">{row.studentId}</td>}
                {columns.map(column => {
                  const points = column.value(row);
                  const negative = roundBoardScore(points ?? 0) < 0;
                  return <td key={column.key} className={`score-numeric${negative ? " score-negative" : ""}`}>
                    {column.key === "total"
                      ? <button type="button" className={`score-detail-trigger${negative ? " score-negative" : ""}`}
                          onClick={() => setDetail(row)} aria-label={`Chi tiết điểm · ${row.name}`}>
                          {adminReport ? formatSignedBoardScore(row.points) : formatBoardScore(row.points)}
                        </button>
                      : points === undefined ? "—" : formatSignedBoardScore(points)}
                  </td>;
                })}
              </tr>;
            })}</tbody>
          </table>
        </div>
        </>
      ) : <Empty title={onlyMine ? `Bạn chưa có trong bảng điểm ${period} này` : `Chưa có thành viên trong ${period} này`} />}
      {detail && detailPeriod && <ScoreDetailsDialog member={detail} period={detailPeriod} onClose={() => setDetail(undefined)} />}
    </section>
  );
}

type MonthlyScores = { rows: ScoreboardRow[] } | { error: string };

function useMonthlyScores(month: string) {
  const [request, setRequest] = useState<{ month: string; result: MonthlyScores } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/scores/monthly?month=${encodeURIComponent(month)}`, {
          cache: "no-store", signal: controller.signal,
        });
        const data = await response.json() as { month?: string; rows?: ScoreboardRow[]; error?: string };
        if (!response.ok || data.month !== month || !Array.isArray(data.rows))
          throw new Error(data.error || "Không tải được bảng điểm tháng");
        if (!controller.signal.aborted) setRequest({ month, result: { rows: data.rows } });
      } catch (error) {
        if (!controller.signal.aborted) setRequest({ month, result: { error: error instanceof Error ? error.message : "Không tải được bảng điểm tháng" } });
      }
    }
    void load();
    return () => controller.abort();
  }, [month, attempt]);
  const result = request?.month === month ? request.result : null;
  const retry = () => { setRequest(null); setAttempt(value => value + 1); };
  return { result, retry };
}

export function WeeklyScoreboard({ week, rows, ...scopeProps }: ScopeProps & ScoreCriteriaProps & ScoreColumnOrderProps & {
  week: string; rows: ScoreTableRow[];
}) {
  return <Scoreboard title={`Tuần ${dateLabel(week)} – ${dateLabel(addDays(week, 6))}`}
    period="tuần" scoreWeek={week} rows={rows} {...scopeProps} />;
}

export function MemberMonthlyScoreboard({ month, avatarForMember, ...scopeProps }: ScopeProps & ScoreCriteriaProps & ScoreColumnOrderProps & {
  month: string; avatarForMember: (memberId: string) => string | undefined;
}) {
  const { result, retry } = useMonthlyScores(month);
  if (!result) return <p className="notice neutral" role="status">Đang tải bảng điểm tháng…</p>;
  if ("error" in result) return (
    <div className="notice amber" role="alert">{displayMessage(result.error)}
      <Button variant="secondary" onClick={retry}>Thử lại</Button>
    </div>
  );
  const rows = result.rows.map(row => ({ ...row, avatarId: avatarForMember(row.memberId) }));
  return <Scoreboard title={monthLabel(month)} period="tháng" reportMonth={month} rows={rows} {...scopeProps} />;
}
