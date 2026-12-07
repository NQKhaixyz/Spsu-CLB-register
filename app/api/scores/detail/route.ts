import { addDays, isRosterMember, reportMembers, syncWeeks, weekId } from "../../../../lib/club";
import { getNativeUserWithClub } from "../../../../lib/native-auth";
import { scoreDetails, type ScoreDetailPeriod } from "../../../../lib/score-details";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

function readPeriod(params: URLSearchParams): ScoreDetailPeriod | undefined {
  const month = params.get("month"), week = params.get("week");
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
    syncWeeks(club);
    const id = params.get("member");
    const member = club.members.find(item => item.id === id && isRosterMember(item));
    const eligible = member && ("month" in period ? reportMembers(club, period.month).some(item => item.id === id) :
      club.weeks.some(item => item.id === period.week) && member.joined <= addDays(period.week, 6));
    if (!member || !eligible) return json({ error: "Thành viên không có trong kỳ điểm này." }, 404);
    return json(scoreDetails(club, member, period));
  } catch (error) {
    console.error("scores:detail", error);
    return json({ error: "Không tải được chi tiết điểm. Vui lòng thử lại." }, 500);
  }
}
