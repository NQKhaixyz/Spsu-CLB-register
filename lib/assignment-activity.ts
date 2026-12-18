import { AuthError } from "./password";
import { today, weekId } from "./club";

export type AssignmentActivityRule = {
  month: string;
  perError: number;
  maxDeduction: number;
  bonus: number;
  missingPenalty: number;
  latePenalty: number;
  lateExempt: string[];
  missingExempt: string[];
  resubmit?: string[];
};

export const cbhtActivityRule = {
  month: "2026-12", perError: 0.25, maxDeduction: 2.5, bonus: 0.5, missingPenalty: 2.5, latePenalty: 2.5,
} as const;

export type AssignmentActivityResult = {
  points: number;
  reason: "reviewed" | "late" | "missing" | "excusedMissing";
  errors?: number;
  deduct?: boolean;
};

export type AssignmentActivityChange = AssignmentActivityResult & {
  feedback: string;
  submissionId?: string;
  at: number;
  reviewerId: string;
  delta: number;
  rateChange?: true;
};

export type AssignmentActivityRecord = {
  assignmentId: string;
  memberId: string;
  month: string;
  title: string;
  history: AssignmentActivityChange[];
};

export type AssignmentActivitySummary = AssignmentActivityChange & { memberId: string; version: number; history?: AssignmentActivityChange[] };

export const assignmentActivityScoreLabel = "Điểm bài tập";
export const assignmentActivityReason = {
  reviewed: "Chấm theo số lỗi",
  late: "Nộp muộn chưa được miễn phạt",
  missing: "Không nộp bài",
  excusedMissing: "Được miễn phạt không nộp",
};

export function previewAssignmentActivity(rule: AssignmentActivityRule, memberId: string, options: {
  submitted: boolean; late?: boolean; errors?: number; deduct?: boolean;
}): AssignmentActivityResult {
  const { submitted, late, errors = 0, deduct = false } = options;
  if (!submitted) return rule.missingExempt.includes(memberId)
    ? { points: 0, deduct, reason: "excusedMissing" }
    : { points: deduct ? -rule.missingPenalty || 0 : 0, deduct, reason: "missing" };
  if (deduct && late && !rule.lateExempt.includes(memberId)) return { points: -rule.latePenalty || 0, errors, deduct, reason: "late" };
  return {
    points: !errors ? rule.bonus : deduct ? -Math.min(Math.round(rule.perError * 100) * errors, Math.round(rule.maxDeduction * 100)) / 100 || 0 : 0,
    errors, deduct, reason: "reviewed",
  };
}

export function readAssignmentActivityRule(value: unknown, recipients: readonly string[]): AssignmentActivityRule | undefined {
  if (value === null || value === undefined) return;
  const invalid = new AuthError("Kiểm tra tháng, mức điểm và danh sách ngoại lệ của bài tập.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid;
  const raw = value as Record<string, unknown>;
  if (typeof raw.month !== "string" || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(raw.month)) throw invalid;
  const point = (key: string) => {
    const amount = raw[key];
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 10_000 ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) throw invalid;
    return Math.round(amount * 100) / 100;
  };
  const people = (key: string): string[] => {
    const ids = raw[key] ?? [];
    if (!Array.isArray(ids) || !ids.every((id: unknown) => typeof id === "string" && recipients.includes(id))) throw invalid;
    return [...new Set(ids)].sort();
  };
  return {
    month: raw.month, perError: point("perError"), maxDeduction: point("maxDeduction"), bonus: point("bonus"),
    missingPenalty: point("missingPenalty"), latePenalty: point("latePenalty"),
    lateExempt: people("lateExempt"), missingExempt: people("missingExempt"),
    ...(raw.resubmit === undefined ? {} : { resubmit: people("resubmit") }),
  };
}

export function assignmentActivityInWeek(record: AssignmentActivityRecord, week: string) {
  const first = record.history[0];
  return !!first && weekId(today(new Date(first.at))) === week;
}

export function assignmentActivityTotal(records: readonly AssignmentActivityRecord[] | undefined, memberId: string,
  period: { month: string } | { week: string }) {
  let cents = 0;
  let found = false;
  for (const record of records ?? []) {
    if (record.memberId !== memberId || ("month" in period ? record.month !== period.month : !assignmentActivityInWeek(record, period.week))) continue;
    const latest = record.history.at(-1);
    if (!latest) continue;
    found = true;
    cents += Math.round(latest.points * 100);
  }
  return found ? cents / 100 : undefined;
}
