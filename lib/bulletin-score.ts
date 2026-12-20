import { addDays, isMemberOnDate, isRosterMember, monthDays, today, weekId, type Club } from "./club";
import {
  bulletinArchivedAt, bulletinAuthorId, bulletinConfirmationMatches,
  type BulletinConfirmationMode, type BulletinPost,
} from "./bulletin";

type BulletinMonthResult = {
  memberId: string;
  required: number;
  confirmed: number;
  points: number;
  consecutive?: number;
  provisional?: true;
};

export type BulletinMonthScores = Record<string, BulletinMonthResult[]>;

export const bulletinScoreLabel = "Điểm bảng tin";
export const bulletinScorePolicy = "Xác nhận đủ bài theo yêu cầu trong tháng được cộng 1 điểm. Thiếu 1–2 bài tính 0 điểm. Thiếu từ 3 bài trừ 0,25 điểm cho mỗi bài thiếu. Chốt điểm vào cuối tháng.";
const confirmationPublishMonthFrom = "2026-12";

function confirmationMonths(club: Club, now: number, include: (month: string) => boolean) {
  const months = new Map<string, { post: BulletinPost; date: string; mode: BulletinConfirmationMode; required: boolean }[]>();
  for (const post of club.bulletinPosts ?? []) {
    const confirmation = post.confirmation;
    if (!confirmation || confirmation.startsAt > now) continue;
    const { startsAt, mode } = confirmation;
    const publishedAt = Math.max(post.createdAt ?? 0, post.publishAt ?? 0) || startsAt;
    if (publishedAt > now) continue;
    const startsOn = today(new Date(startsAt));
    const postedOn = today(new Date(publishedAt));
    const startsMonth = startsOn.slice(0, 7);
    const legacy = startsMonth < confirmationPublishMonthFrom && postedOn.slice(0, 7) < confirmationPublishMonthFrom;
    const date = legacy ? startsOn : postedOn;
    const month = date.slice(0, 7);
    if (startsMonth > month || !include(month)) continue;

    const posts = months.get(month) ?? [];
    months.set(month, posts);
    const archivedAt = bulletinArchivedAt(post, now);
    posts.push({ post, date, mode, required: archivedAt === undefined || archivedAt > Math.max(publishedAt, startsAt) });
  }
  return months;
}

function gradeConfirmationMonths(club: Club, months: ReturnType<typeof confirmationMonths>, now: number, provisional = false) {
  const members = club.members.filter(member => isRosterMember(member) && !!member.userId && (member.active || member.left) &&
    !(club.testAccountsDisabled && member.userId === "native:test-member"));
  const results: BulletinMonthScores = {};
  for (const [month, posts] of months) {
    const lastDay = monthDays(month).at(-1)!;
    const cutoff = provisional ? now + 1 : Date.parse(addDays(lastDay, 1) + "T00:00:00+07:00");
    const confirmations = posts.map(({ post, date, mode, required }) => ({
      date,
      mode,
      required,
      authorId: bulletinAuthorId(club, post),
      likers: new Set(post.likedBy),
      commenters: new Set(post.comments?.filter(comment => comment.createdAt < cutoff &&
        (comment.deletedAt === undefined || comment.deletedAt >= cutoff)).map(comment => comment.memberId)),
    }));
    const adjustments: BulletinMonthResult[] = [];
    for (const member of members) {
      let required = 0;
      let confirmed = 0;
      for (const item of confirmations) {
        if (item.authorId === member.id || !isMemberOnDate(member, item.date)) continue;
        const complete = bulletinConfirmationMatches(item.mode, item.likers.has(member.id), item.commenters.has(member.id));
        if (item.required || complete) required++;
        if (complete) confirmed++;
      }
      if (!required) continue;
      const missing = required - confirmed;
      const points = missing === 0 ? 1 : missing >= 3 ? -0.25 * missing : 0;
      adjustments.push({ memberId: member.id, required, confirmed, points, ...(provisional ? { provisional: true } : {}) });
    }
    results[month] = adjustments;
  }
  return results;
}

export function settleBulletinMonthScores(club: Club, now = Date.now()) {
  const current = today(new Date(now)).slice(0, 7);
  const months = confirmationMonths(club, now, month => month < current && !Object.hasOwn(club.bulletinMonthScores ?? {}, month));
  if (!months.size) return false;
  Object.assign(club.bulletinMonthScores ??= {}, gradeConfirmationMonths(club, months, now));
  return true;
}

export function bulletinScoresForReport(club: Club, now = Date.now()) {
  const current = today(new Date(now)).slice(0, 7);
  if (!club.bulletinPosts || Object.hasOwn(club.bulletinMonthScores ?? {}, current)) return club.bulletinMonthScores;
  const months = confirmationMonths(club, now, month => month === current);
  return months.size ? { ...club.bulletinMonthScores, ...gradeConfirmationMonths(club, months, now, true) } : club.bulletinMonthScores;
}

export function bulletinScoreActivities(club: Club) {
  return Object.entries(bulletinScoresForReport(club) ?? {}).flatMap(([month, results]) => {
    if (!results.length) return [];
    const date = monthDays(month).at(-1)!;
    const week = weekId(date);
    return results.map(({ memberId, confirmed, required, points, provisional, consecutive }) => ({
      id: `bulletin-${month}-${memberId}`,
      memberId,
      date,
      week,
      source: "bulletin" as const,
      provisional,
      kind: points > 0 ? "special" as const : "deduction" as const,
      individual: true as const,
      points: Math.abs(points),
      quantity: Math.abs(points),
      reason: consecutive !== undefined ? `Đã xác nhận ${consecutive} bài liên tiếp`
        : points > 0 ? `Đã xác nhận đủ ${required}/${required} bài`
        : `Đã xác nhận ${confirmed}/${required} bài · Còn thiếu ${required - confirmed} bài`,
    }));
  });
}
