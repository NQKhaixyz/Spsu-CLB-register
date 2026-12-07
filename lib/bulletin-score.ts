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
};

export type BulletinMonthScores = Record<string, BulletinMonthResult[]>;

export const bulletinScoreLabel = "Điểm bảng tin";
export const bulletinScorePolicy = "Xác nhận đủ các thông báo theo yêu cầu được cộng 1 điểm mỗi tháng. Thiếu 1–2 bài được 0 điểm. Thiếu từ 3 bài bị trừ 0,25 điểm cho mỗi bài thiếu.";

export function settleBulletinMonthScores(club: Club, now = Date.now()) {
  const currentMonth = today(new Date(now)).slice(0, 7);
  const currentMonthStart = Date.parse(currentMonth + "-01T00:00:00+07:00");
  const closed = club.bulletinMonthScores;
  const months = new Map<string, { post: BulletinPost; date: string; mode: BulletinConfirmationMode }[]>();
  for (const post of club.bulletinPosts ?? []) {
    const confirmation = post.confirmation;
    if (!confirmation || confirmation.startsAt >= currentMonthStart) continue;
    const { startsAt, mode } = confirmation;
    const date = today(new Date(startsAt));
    const month = date.slice(0, 7);
    if (closed && Object.hasOwn(closed, month)) continue;

    const posts = months.get(month) ?? [];
    months.set(month, posts);
    const archivedAt = bulletinArchivedAt(post, now);
    if (archivedAt === undefined || archivedAt > startsAt) posts.push({ post, date, mode });
  }
  if (!months.size) return false;

  const members = club.members.filter(member => isRosterMember(member) && !!member.userId && (member.active || member.left) &&
    !(club.testAccountsDisabled && member.userId === "native:test-member"));
  const results = club.bulletinMonthScores ??= {};
  for (const [month, posts] of months) {
    const lastDay = monthDays(month).at(-1)!;
    const cutoff = Date.parse(addDays(lastDay, 1) + "T00:00:00+07:00");
    const confirmations = posts.map(({ post, date, mode }) => ({
      date,
      mode,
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
        required++;
        if (bulletinConfirmationMatches(item.mode, item.likers.has(member.id), item.commenters.has(member.id))) confirmed++;
      }
      if (!required) continue;
      const missing = required - confirmed;
      const points = missing === 0 ? 1 : missing >= 3 ? -0.25 * missing : 0;
      if (points) adjustments.push({ memberId: member.id, required, confirmed, points });
    }
    results[month] = adjustments;
  }
  return true;
}

export function bulletinScoreActivities(club: Pick<Club, "bulletinMonthScores">) {
  return Object.entries(club.bulletinMonthScores ?? {}).flatMap(([month, results]) => {
    if (!results.length) return [];
    const date = monthDays(month).at(-1)!;
    const week = weekId(date);
    return results.map(({ memberId, confirmed, required, points }) => ({
      id: `bulletin-${month}-${memberId}`,
      memberId,
      date,
      week,
      source: "bulletin" as const,
      kind: points > 0 ? "special" as const : "deduction" as const,
      individual: true as const,
      points: Math.abs(points),
      quantity: Math.abs(points),
      reason: points > 0 ? `Đã xác nhận đủ ${required}/${required} thông báo` :
        `Đã xác nhận ${confirmed}/${required} thông báo · Thiếu ${required - confirmed}`,
    }));
  });
}
