import type { ClubEvent } from "./activity";
import { isMemberOnDate, weekId, type Club } from "./club";
import { allDailyQuestsCompleted, vietnamDayKey, type StoredDailyQuestState } from "./daily-quests";

const eventId = "nhiem-vu-hang-ngay-2026-12-01";
const startDate = "2026-12-01";
const endDate = "2026-12-04";
const pointsPerDay = 1;

function eligibleMember(club: Club, memberId: string, day: string) {
  return club.members.some(member => member.id === memberId &&
    member.role === "member" && member.active && isMemberOnDate(member, day));
}

export function awardDailyQuestEventPoint(club: Club, memberId: string, bucket: StoredDailyQuestState, now: number) {
  const event = club.events?.find(candidate => candidate.dailyQuestEvent && !candidate.cancelledAt);
  const day = bucket.day;
  if (!event || day < event.startDate || day > event.endDate || day > vietnamDayKey(now)) return;
  if (!eligibleMember(club, memberId, day)) return;
  const rows = club.activityRegistrations ??= [];
  if (rows.some(row => row.eventId === event.id && row.memberId === memberId && row.date === day)) return;
  if (!allDailyQuestsCompleted(bucket)) return;

  const recordedAt = new Date(now).toISOString();
  rows.push({
    id: crypto.randomUUID(),
    kind: "event",
    eventId: event.id,
    memberId,
    date: day,
    week: weekId(day),
    quantity: 1,
    note: "Đã hoàn thành toàn bộ nhiệm vụ hằng ngày",
    status: "confirmed",
    submittedAt: recordedAt,
    reviewedAt: recordedAt,
  });
}

export function publishDailyQuestEvent(club: Club, now: number) {
  const day = vietnamDayKey(now);
  if (day < startDate || day > endDate || club.publishedDailyQuestEventId === eventId || club.demo) return false;
  const admin = club.members.find(member => member.role === "admin" && member.active && member.userId === club.ownerId)
    ?? club.members.find(member => member.role === "admin" && member.active);
  if (!admin) return false;

  const event: ClubEvent = {
    id: eventId,
    name: "Thử thách Nhiệm vụ hằng ngày",
    description: "Hoàn thành đủ 12 nhiệm vụ trong mục Trò chơi để tự nhận 1 điểm sự kiện cho ngày đó. Mỗi ngày tính riêng theo giờ Việt Nam. Sự kiện diễn ra từ 01 đến hết 04/12, tối đa 4 điểm",
    location: "Trò chơi trên Nhịp Đội",
    startDate,
    endDate,
    scoringMode: "perRound",
    dailyQuestEvent: true,
    points: pointsPerDay,
    createdAt: new Date(now).toISOString(),
    createdBy: admin.id,
  };
  (club.events ??= []).push(event);
  (club.eventAnnouncements ??= []).push({ id: crypto.randomUUID(), eventId, createdAt: now });
  club.publishedDailyQuestEventId = eventId;

  // Initial publication includes any progress already recorded in the first day.
  for (const [memberId, bucket] of Object.entries(club.games?.dailyQuests ?? {})) {
    awardDailyQuestEventPoint(club, memberId, bucket, now);
  }
  return true;
}

export function dailyQuestEventView(club: Club, memberId: string, day: string) {
  const event = club.events?.find(candidate => candidate.dailyQuestEvent && !candidate.cancelledAt &&
    candidate.startDate <= day && day <= candidate.endDate);
  if (!event || !eligibleMember(club, memberId, day)) return undefined;
  const earnedDays = new Set((club.activityRegistrations ?? [])
    .filter(row => row.eventId === event.id && row.memberId === memberId && row.status === "confirmed")
    .map(row => row.date));
  const days = (Date.parse(event.endDate) - Date.parse(event.startDate)) / 86_400_000 + 1;
  return {
    name: event.name,
    startDate: event.startDate,
    endDate: event.endDate,
    pointsPerDay: event.points,
    maxPoints: days * event.points,
    earnedPoints: earnedDays.size * event.points,
    awardedToday: earnedDays.has(day),
  };
}
