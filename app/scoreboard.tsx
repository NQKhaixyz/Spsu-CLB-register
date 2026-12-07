"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { activityLabels, attendanceScoreLabel, visibleActivityKinds } from "../lib/activity";
import { addDays, dateLabel, monthLabel, type ScoreboardRow, type WeeklyScore } from "../lib/club";
import { committeeKinds, committeeScoreLabel, type CommitteeKind } from "../lib/committees";
import { isRatedActivityKind, ratedActivityKinds, retiredScoreCriteriaKey, retiredScoreCriteriaLabel, type RatedActivityKind, type ScoreCriterion } from "../lib/score-criteria";
import { scoreCriterionColumnLabels } from "../lib/score-criterion-labels";
import { formatBoardScore, formatScore, formatSignedBoardScore, roundBoardScore } from "../lib/score-format";
import { monthlyAdjustmentLabel } from "../lib/monthly-score-import";
import { monthlyScoreTier, rankScoreRows } from "../lib/score-ranks";
import { Avatar, Button, Empty, PanelHead } from "./ui";
import { displayMessage } from "../lib/display-message";
import { MemberName, useMemberIdentity } from "./member-identity";
import { sharingKinds, sharingScoreLabels, type SharingAmounts } from "../lib/sharing-types";
import { ScoreDetailsDialog } from "./score-details-dialog";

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
type ScoreTableRow = ScoreboardRow & { studentId?: string; avatarId?: string; lateDeduction?: number };
type RankedScoreRow = ScoreTableRow & { rank?: number; tier?: ScoreTier };

const attendanceMetrics = {
  completed: { label: "Trực đủ", unit: "ca" },
  dutyMissed: { label: "Vắng trực không phép", unit: "ca" },
  attended: { label: "Có mặt tại họp", unit: "buổi" },
  meetingMissed: { label: "Vắng họp không phép", unit: "buổi" },
  passed: { label: "Tham gia họp", unit: "buổi" },
  lateCount: { label: "Đi muộn", unit: "lượt" },
} as const;
const weekDetailOrder = ["completed", "dutyMissed", "attended", "meetingMissed", "passed", "lateCount"] as const;
const monthDetailOrder = ["completed", "dutyMissed", "lateCount", "attended", "meetingMissed", "passed"] as const;

const weeklyColumns = [
  { key: "completed", label: "Trực đủ" },
  { key: "dutyMissed", label: "Vắng trực" },
  { key: "meetingMissed", label: "Vắng họp" },
  { key: "passed", label: "Tham gia họp" },
  { key: "lateCount", label: "Đi muộn" },
] as const;
const monthlyColumns = [
  { key: "completed", label: "Trực đủ", start: true },
  { key: "dutyMissed", label: "Vắng trực không phép" },
  { key: "lateCount", label: "Đi muộn" },
  { key: "lateDeduction", label: "Trừ đi muộn" },
  { key: "meetingMissed", label: "Vắng họp không phép", start: true },
  { key: "passed", label: "Tham gia họp" },
] as const;

const reservedScoreHeadings = [
  "Hạng", "Thành viên", "Tổng điểm tuần", "Tổng điểm tháng", "MSSV",
  ...weeklyColumns.map(column => column.label),
  ...monthlyColumns.map(column => column.label),
  ...Object.values(attendanceMetrics).map(metric => metric.label),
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
  row: Pick<WeeklyScore, "activityCounts" | "activityPoints" | "criterionPoints" | "creditPoints" | "assignmentActivityPoints" | "committeePoints"> | undefined,
  column: ActivityScoreColumn,
) {
  if (column.kind === "criterion") return row?.criterionPoints?.[column.criterionId] ?? 0;
  if (column.kind === "attendance") return (row?.creditPoints ?? 0) + (row?.assignmentActivityPoints ?? 0);
  if (column.kind === "committeeDetail") return row?.committeePoints?.[column.committee] ?? 0;
  if (column.kind === "event") return row?.activityPoints.event ?? 0;
  return row?.activityCounts[column.kind] ?? 0;
}

export function formatActivityScoreColumnValue(
  row: Parameters<typeof activityScoreColumnValue>[0],
  column: ActivityScoreColumn,
) {
  const value = activityScoreColumnValue(row, column);
  return column.kind === "initiative" || column.kind === "ddv" || column.kind === "committeeDetail" ? formatScore(value) : formatBoardScore(value);
}

function ScoreMetric({ label, count, unit, points, exact }: {
  label: string; count?: number; unit?: string; points?: number; exact?: boolean;
}) {
  const shown = exact ? points ?? 0 : roundBoardScore(points ?? 0);
  return <div className="score-metric">
    <dt>{label}{points !== undefined && count !== undefined && <small>{formatScore(count)} {unit}</small>}</dt>
    <dd className={shown < 0 ? "score-negative" : shown > 0 ? "score-positive" : undefined}>
      {points !== undefined ? `${shown > 0 ? "+" : ""}${formatScore(shown)} điểm` : count !== undefined ? `${formatScore(count)} ${unit}` : "—"}
    </dd>
  </div>;
}

export function SharingScoreMetrics({ amounts }: { amounts?: SharingAmounts }) {
  return sharingKinds.map(kind => amounts?.[kind]
    ? <ScoreMetric key={kind} label={sharingScoreLabels[kind]} points={amounts[kind]} /> : null);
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

function MobileScoreList({ rows, memberId, period, activityColumns, onDetails }: {
  rows: RankedScoreRow[]; memberId?: string; period: ScorePeriod; activityColumns: ActivityScoreColumn[];
  onDetails: (row: RankedScoreRow) => void;
}) {
  const group = useId();
  const metrics = period === "tuần" ? weekDetailOrder : monthDetailOrder;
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
            {metrics.map(key => <ScoreMetric key={key} {...attendanceMetrics[key]}
              count={row[key]} points={key !== "attended" ? row.attendancePoints?.[key] : undefined} />)}
            {activityColumns.map(column => {
              const { kind, key, label } = column;
              if (kind === "committeeDetail") {
                const points = row.committeePoints?.[column.committee];
                return points === undefined ? null : <ScoreMetric key={key} label={label} points={points} exact />;
              }
              return kind === "criterion"
                ? <ScoreMetric key={key} label={label} count={column.criterionId === retiredScoreCriteriaKey
                    ? undefined : row.criterionCounts?.[column.criterionId] ?? 0}
                    unit="lượt" points={activityScoreColumnValue(row, column)} />
                : <ScoreMetric key={key} label={label}
                    count={kind === "initiative" || kind === "ddv" ? row.activityCounts[kind] : undefined}
                    unit="lượt" points={kind === "attendance" ? activityScoreColumnValue(row, column) : row.activityPoints?.[kind]} />;
            })}
            <SharingScoreMetrics amounts={row.sharingAdjustment} />
            {row.monthlyAdjustment !== undefined && <ScoreMetric label={monthlyAdjustmentLabel} points={row.monthlyAdjustment} />}
          </dl>
          <Button className="score-detail-mobile" variant="secondary" onClick={() => onDetails(row)}>
            Xem chi tiết điểm
          </Button>
        </details>
      </li>
    ))}
  </ul>;
}

export function Scoreboard({ title, period, scoreWeek, reportMonth, rows, memberId, scope, onScopeChange, criteria, rated = ratedActivityKinds, adminReport = false }: ScopeProps & ScoreCriteriaProps & {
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
  const columns = weekly ? weeklyColumns : monthlyColumns.filter(column => adminReport || column.key !== "lateDeduction");
  const activityColumns = activityScoreColumns(
    criteria, visible.some(row => !!row.criterionPoints?.[retiredScoreCriteriaKey]), rated, [], true,
  );
  return (
    <section className={`panel score-panel${adminReport ? "" : " score-panel-standard"}`}>
      <PanelHead title={title}
        description={adminReport
          ? "Điểm họp theo ngày họp, điểm trực theo ngày trực. Sự kiện hiển thị điểm đã duyệt"
          : `${rated.length ? rated.map(kind => activityLabels[kind]).join(", ") + " hiển thị số lượt. " : ""}Sự kiện, điểm theo ban, điểm riêng và điểm trừ hiển thị số điểm`}
        action={memberId && (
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
        <MobileScoreList key={`${title}:${onlyMine}`} rows={visible} period={period} activityColumns={activityColumns}
          memberId={onlyMine ? undefined : memberId} onDetails={setDetail} />
        <div className="table-scroll score-desktop-table">
          <table className="scoreboard-table" aria-label={`Bảng điểm ${period}`}>
            <thead><tr>
              <th className="score-rank-column" scope="col">Hạng</th>
              <th scope="col">Thành viên</th>
              <th scope="col" className="score-numeric" aria-sort="descending">Tổng điểm {period}</th>
              {adminReport && <th scope="col">MSSV</th>}
              {columns.map(column => <th scope="col" key={column.key}
                className={`score-numeric${"start" in column ? " score-column-group-start" : ""}`}>{column.label}</th>)}
              {activityColumns.map(column => <th scope="col" key={column.key}
                className={`score-numeric${!weekly && (column.kind === "initiative" || column.kind === "committee") ? " score-column-group-start" : ""}`}>
                {column.label}
              </th>)}
              {sharingColumns.map(kind => <th scope="col" key={kind} className="score-numeric">{sharingScoreLabels[kind]}</th>)}
              {imported && <th scope="col" className="score-numeric">{monthlyAdjustmentLabel}</th>}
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
                <td className="score-numeric"><button type="button" className={`score-detail-trigger${roundBoardScore(row.points) < 0 ? " score-negative" : ""}`}
                  onClick={() => setDetail(row)} aria-label={`Chi tiết điểm · ${row.name}`}>
                  {adminReport ? formatSignedBoardScore(row.points) : formatBoardScore(row.points)}
                </button></td>
                {adminReport && <td className="muted mono">{row.studentId}</td>}
                {columns.map(column => <td key={column.key} className={`score-numeric${"start" in column ? " score-column-group-start" : ""}`}>
                  {column.key === "lateDeduction" ? formatSignedBoardScore(-(row.lateDeduction ?? 0)) : row[column.key]}
                </td>)}
                {activityColumns.map(column => <td key={column.key}
                  className={`score-numeric${!weekly && (column.kind === "initiative" || column.kind === "committee") ? " score-column-group-start" : ""}`}>
                  {formatActivityScoreColumnValue(row, column)}
                </td>)}
                {sharingColumns.map(kind => <td key={kind} className="score-numeric">{formatSignedBoardScore(row.sharingAdjustment?.[kind] ?? 0)}</td>)}
                {imported && <td className="score-numeric">{row.monthlyAdjustment === undefined ? "—" : formatSignedBoardScore(row.monthlyAdjustment)}</td>}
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

export function WeeklyScoreboard({ week, rows, ...scopeProps }: ScopeProps & ScoreCriteriaProps & {
  week: string; rows: ScoreTableRow[];
}) {
  return <Scoreboard title={`Tuần ${dateLabel(week)} – ${dateLabel(addDays(week, 6))}`}
    period="tuần" scoreWeek={week} rows={rows} {...scopeProps} />;
}

export function MemberMonthlyScoreboard({ month, avatarForMember, ...scopeProps }: ScopeProps & ScoreCriteriaProps & {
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
