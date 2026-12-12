import { addDays, isRosterMember, reportMembers, syncWeeks, weekId } from "../../../../lib/club";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { scoreDetails, type ScoreDetailPeriod } from "../../../../lib/score-details";
import { isDesignatedAdministrator } from "../../../../lib/access";
import { semesterMonths, validSemesterScoreRange } from "../../../../lib/semester-scores";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function readPeriod(params: URLSearchParams): ScoreDetailPeriod | undefined {
  const month = params.get("month"), week = params.get("week");
  const from = params.get("from"), through = params.get("through");
  if (from || through) return !month && !week && from && through && validSemesterScoreRange(from, through) ? { from, through } : undefined;
  if (month && !week && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { month };
  if (week && !month && /^\d{4}-\d{2}-\d{2}$/.test(week) && Number.isFinite(Date.parse(week)) &&
      weekId(week) === week) return { week };
}

export async function GET(request: Request) {
  try {
    const user = await getNativeUserWithClub(request);
    if (!user?.member.active) return json({ error: "Vui lòng đăng nhập để xem điểm." }, 401);
    const params = new URL(request.url).searchParams;
    const period = readPeriod(params);
    if (!period) return json({ error: "Chọn kỳ xem điểm hợp lệ." }, 400);
    const { club } = user;
    const admin = isDesignatedAdministrator(club, user.member);
    if ("from" in period && !admin && (club.semesterScoreRange?.from !== period.from || club.semesterScoreRange?.through !== period.through))
      return json({ error: "Kỳ tổng kết này chưa công bố." }, 403);
    syncWeeks(club);
    const id = params.get("member");
    const member = club.members.find(item => item.id === id && isRosterMember(item));
    const eligible = member && ("week" in period
      ? club.weeks.some(item => item.id === period.week) && member.joined <= addDays(period.week, 6)
      : ("month" in period ? [period.month] : semesterMonths(period.from, period.through)).some(month =>
        reportMembers(club, month).some(item => item.id === id)));
    if (!member || !eligible) return json({ error: "Thành viên không có trong kỳ điểm này." }, 404);
    return json(scoreDetails(club, member, period, admin));
  } catch (error) {
    console.error("scores:detail", error);
    return json({ error: "Không tải được chi tiết điểm. Vui lòng thử lại." }, 500);
  }
}
